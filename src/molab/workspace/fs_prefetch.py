"""Eager prefetch of a workspace's records into a :class:`~molab.workspace.fs_cached.CachedRemoteFS`.

:func:`prefetch_workspace_indices` walks the workspace by ``ls -A`` plus each
level's ``index.md`` record and every ``execution.json`` through
:meth:`read_text`, so the navigation tree is populated as a side effect of
caching. Those records are the sole truth source. Reads run in parallel
(:func:`_parallel_map`); a node that fails becomes a
:class:`~molab.workspace.fs_cached.PrefetchWarning`, never an exception.
"""

from __future__ import annotations

import contextlib
import os
import threading
from collections.abc import Callable, Sequence
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from typing import TYPE_CHECKING

from .entity_record import ENTITY_FILENAME
from .execution_dirs import execution_dir_names
from .fs import FileSystem
from .fs_cached import CachedRemoteFS, PrefetchWarning
from .naming import EXPERIMENT_CONTAINER, PROJECT_CONTAINER, RUN_CONTAINER

if TYPE_CHECKING:  # pragma: no cover - typing only
    from .workspace import Workspace


# Outside-in parallel prefetch: concurrent SSH ops per level. Override with
# ``MOLAB_PREFETCH_WORKERS`` (1 = serial, useful in tests).
_DEFAULT_PREFETCH_WORKERS = 8


@dataclass
class _PrefetchState:
    prefetched: dict[str, bytes | Exception] = field(default_factory=dict)
    warnings: list[PrefetchWarning] = field(default_factory=list)
    lock: threading.Lock = field(default_factory=threading.Lock)

    def add_warning(self, path: str, reason: str) -> None:
        with self.lock:
            self.warnings.append(PrefetchWarning(path=path, reason=reason))


def _prefetch_workers(explicit: int | None) -> int:
    if explicit is not None:
        return max(1, explicit)
    raw = os.environ.get("MOLAB_PREFETCH_WORKERS", "").strip()
    if raw:
        with contextlib.suppress(ValueError):
            return max(1, int(raw))
    return _DEFAULT_PREFETCH_WORKERS


def _parallel_map[T, R](
    fn: Callable[[T], R],
    items: Sequence[T],
    *,
    max_workers: int,
    force_fetch_fs: CachedRemoteFS | None = None,
    prepare: Callable[[Sequence[T]], None] | None = None,
) -> list[R]:
    """Map *fn* over *items*, parallel when ``max_workers > 1`` and |items| > 1.

    Preserves input order (submit all, collect in order).  When *force_fetch_fs*
    is set, every worker thread inherits ``force_fetch`` so active refreshes
    re-pull remote bytes (``threading.local`` is not inherited otherwise).
    """
    if not items:
        return []
    if prepare is not None:
        result: list[R] = []
        for start in range(0, len(items), 128):
            chunk = items[start : start + 128]
            prepare(chunk)
            result.extend(
                _parallel_map(fn, chunk, max_workers=max_workers, force_fetch_fs=force_fetch_fs)
            )
        return result
    if max_workers <= 1 or len(items) == 1:
        return [fn(item) for item in items]
    workers = min(max_workers, len(items))

    def _init() -> None:
        if force_fetch_fs is not None:
            force_fetch_fs._tls.force_fetch = True

    with ThreadPoolExecutor(max_workers=workers, initializer=_init) as pool:
        futures = [pool.submit(fn, item) for item in items]
        return [fut.result() for fut in futures]


def prefetch_workspace_indices(
    workspace: Workspace,
    *,
    max_workers: int | None = None,
    on_file: Callable[[str], None] | None = None,
) -> list[PrefetchWarning]:
    """Outside-in parallel walk of entity metadata through ``workspace.fs``.

    Levels (each level fully completes before the next — outer → inner):

    1. **Workspace** — the root ``index.md`` + the project container listing.
    2. **Projects** — every project ``index.md`` in parallel, then each
       project's experiment container.
    3. **Experiments** — every experiment ``index.md`` in parallel, then each
       experiment's run container.
    4. **Runs** — every run ``index.md`` in parallel, then each attempt's
       ``execution.json``.

    Concurrency is per level (default 8 workers; ``MOLAB_PREFETCH_WORKERS``
    or *max_workers*).  When the FS is a :class:`CachedRemoteFS`,
    call under :meth:`~CachedRemoteFS.force_fetch` so an **active**
    refresh re-pulls remote bytes instead of replaying the pin.

    *on_file* is invoked once per successfully force-fetched file path
    (progress bar ticks).

    Missing or unreadable nodes become :class:`PrefetchWarning` entries;
    the walk continues so one bad project does not blank the tree.

    Returns:
        Warnings collected during the walk (order not guaranteed under
        parallel execution).
    """
    state = _PrefetchState()
    fs = workspace.fs
    root = str(workspace.root)
    workers = _prefetch_workers(max_workers)
    # Propagate active-refresh force_fetch into worker threads (TLS is not
    # inherited by ThreadPoolExecutor workers).
    force_fs: CachedRemoteFS | None = None
    if isinstance(fs, CachedRemoteFS) and getattr(fs._tls, "force_fetch", False):
        force_fs = fs

    batch = (
        fs.batched()  # ty: ignore[call-non-callable]
        if hasattr(fs, "batched")
        else contextlib.nullcontext()
    )

    # Callers that already entered force_fetch (index/refresh) keep it;
    # bare prefetch still benefits from parallel structure on any FS.
    def prime(paths: list[str]) -> None:
        read_many = getattr(fs, "read_many", None)
        if callable(read_many) and paths:
            state.prefetched.update(read_many(paths))

    with batch:
        # ── L0: workspace root (serial — tiny) ──────────────────────────
        _safe_read(fs, fs.join(root, ENTITY_FILENAME), state, on_file=on_file)
        projects_dir = fs.join(root, PROJECT_CONTAINER)
        try:
            project_names = list(fs.ls(projects_dir, A=True))
        except FileNotFoundError:
            return list(state.warnings)
        except Exception as exc:
            state.add_warning(projects_dir, str(exc))
            return list(state.warnings)

        # ── L1: project index.md in parallel ────────────────────────────
        def _load_project(name: str) -> str | None:
            project_dir = fs.join(projects_dir, name)
            meta = fs.join(project_dir, ENTITY_FILENAME)
            ok = _safe_read(fs, meta, state, on_file=on_file) is not None
            if ok:
                # Generic Folder mounts on the project (dirs carrying an index.md).
                _prefetch_meta_mounts(
                    fs,
                    project_dir,
                    state,
                    on_file=on_file,
                    skip={EXPERIMENT_CONTAINER, "assets", "cache"},
                )
            return name if ok else None

        healthy_projects = [
            n
            for n in _parallel_map(
                _load_project,
                project_names,
                prepare=lambda names: prime(
                    [fs.join(projects_dir, name, ENTITY_FILENAME) for name in names]
                ),
                max_workers=workers,
                force_fetch_fs=force_fs,
            )
            if n
        ]

        # ── L1b: ls experiments/ per project (parallel) ─────────────────
        def _list_experiments(project_name: str) -> list[tuple[str, str]]:
            project_dir = fs.join(projects_dir, project_name)
            experiments_dir = fs.join(project_dir, EXPERIMENT_CONTAINER)
            try:
                names = fs.ls(experiments_dir, A=True)
            except FileNotFoundError:
                return []
            except Exception as exc:
                state.add_warning(experiments_dir, str(exc))
                return []
            return [(project_name, n) for n in names]

        exp_pairs: list[tuple[str, str]] = []
        for pairs in _parallel_map(
            _list_experiments,
            healthy_projects,
            max_workers=workers,
            force_fetch_fs=force_fs,
        ):
            exp_pairs.extend(pairs)

        # ── L2: experiment index.md in parallel ─────────────────────────
        def _load_experiment(pair: tuple[str, str]) -> tuple[str, str] | None:
            project_name, exp_name = pair
            experiment_dir = fs.join(projects_dir, project_name, EXPERIMENT_CONTAINER, exp_name)
            meta = fs.join(experiment_dir, ENTITY_FILENAME)
            ok = _safe_read(fs, meta, state, on_file=on_file) is not None
            if ok:
                _prefetch_meta_mounts(
                    fs,
                    experiment_dir,
                    state,
                    on_file=on_file,
                    skip={RUN_CONTAINER, "assets", "cache"},
                )
            return pair if ok else None

        healthy_exps = [
            p
            for p in _parallel_map(
                _load_experiment,
                exp_pairs,
                prepare=lambda pairs: prime(
                    [
                        fs.join(projects_dir, p, EXPERIMENT_CONTAINER, e, ENTITY_FILENAME)
                        for p, e in pairs
                    ]
                ),
                max_workers=workers,
                force_fetch_fs=force_fs,
            )
            if p
        ]

        # ── L2b: ls runs/ per experiment (parallel) ─────────────────────
        def _list_runs(pair: tuple[str, str]) -> list[tuple[str, str, str]]:
            project_name, exp_name = pair
            experiment_dir = fs.join(projects_dir, project_name, EXPERIMENT_CONTAINER, exp_name)
            runs_dir = fs.join(experiment_dir, RUN_CONTAINER)
            try:
                names = fs.ls(runs_dir, A=True)
            except FileNotFoundError:
                return []
            except Exception as exc:
                state.add_warning(runs_dir, str(exc))
                return []
            return [(project_name, exp_name, n) for n in names]

        run_triples: list[tuple[str, str, str]] = []
        for triples in _parallel_map(
            _list_runs, healthy_exps, max_workers=workers, force_fetch_fs=force_fs
        ):
            run_triples.extend(triples)

        # ── L3: run index.md in parallel (innermost — usually the bulk) ─

        def _load_run(triple: tuple[str, str, str]) -> list[str]:
            project_name, exp_name, run_name = triple
            run_dir = fs.join(
                projects_dir,
                project_name,
                EXPERIMENT_CONTAINER,
                exp_name,
                RUN_CONTAINER,
                run_name,
            )
            meta = fs.join(run_dir, ENTITY_FILENAME)
            if _safe_read(fs, meta, state, on_file=on_file) is not None:
                executions = fs.join(run_dir, "executions")
                try:
                    entries = fs.ls(executions, A=True, l=True)
                except FileNotFoundError:
                    return []
                except Exception as exc:
                    state.add_warning(executions, str(exc))
                    return []
                return [
                    fs.join(executions, entry.name, "execution.json")
                    for entry in entries
                    if entry.is_dir
                ]
            return []

        execution_paths = [
            path
            for paths in _parallel_map(
                _load_run,
                run_triples,
                max_workers=workers,
                force_fetch_fs=force_fs,
                prepare=lambda triples: prime(
                    [
                        fs.join(
                            projects_dir,
                            p,
                            EXPERIMENT_CONTAINER,
                            e,
                            RUN_CONTAINER,
                            r,
                            ENTITY_FILENAME,
                        )
                        for p, e, r in triples
                    ]
                ),
            )
            for path in paths
        ]
        for start in range(0, len(execution_paths), 128):
            chunk = execution_paths[start : start + 128]
            prime(chunk)
            for path in chunk:
                _safe_read(fs, path, state, warn_on_missing=False, on_file=on_file)

    return list(state.warnings)


# Fixed container names. Declared execution directories are read at call time.
_META_MOUNT_FIXED = frozenset(
    {
        PROJECT_CONTAINER,
        EXPERIMENT_CONTAINER,
        RUN_CONTAINER,
        "assets",
        "cache",
        "executions",
        "source",
        "alive",
    }
)


def _meta_mount_skip() -> frozenset[str]:
    """Container names plus the execution directories registered right now."""
    return execution_dir_names() | _META_MOUNT_FIXED


def _prefetch_concept_files(
    fs: FileSystem,
    concept_dir: str,
    state: _PrefetchState,
    *,
    on_file: Callable[[str], None] | None = None,
) -> None:
    """Pull a mount's record + narrative (its ``index.md``)."""
    _safe_read(
        fs,
        fs.join(concept_dir, ENTITY_FILENAME),
        state,
        warn_on_missing=False,
        on_file=on_file,
    )


def _prefetch_meta_mounts(
    fs: FileSystem,
    parent_dir: str,
    state: _PrefetchState,
    *,
    on_file: Callable[[str], None] | None = None,
    skip: set[str] | frozenset[str] | None = None,
) -> None:
    """Prefetch ``index.md`` Concept mounts under *parent_dir*.

    A mount (a directory at the project or experiment level) is a sibling dir
    carrying an ``index.md`` record. Without this, a pin-cached
    remote walk never sees those mounts and the tree stays empty.
    """
    skip_names = set(_meta_mount_skip())
    if skip:
        skip_names |= set(skip)
    try:
        names = list(fs.ls(parent_dir, A=True))
    except FileNotFoundError:
        return
    except Exception as exc:
        state.add_warning(parent_dir, str(exc))
        return
    for name in names:
        if name in skip_names or name.startswith("."):
            continue
        child = fs.join(parent_dir, name)
        try:
            if not fs.is_dir(child):
                continue
        except Exception as exc:
            state.add_warning(child, str(exc))
            continue
        _prefetch_concept_files(fs, child, state, on_file=on_file)


def _safe_read(
    fs: FileSystem,
    path: str,
    state: _PrefetchState,
    *,
    warn_on_missing: bool = True,
    on_file: Callable[[str], None] | None = None,
) -> str | None:
    try:
        if path in state.prefetched:
            value = state.prefetched.pop(path)
            if isinstance(value, Exception):
                raise value
            text = value.decode("utf-8")
        else:
            text = fs.read_text(path)
    except FileNotFoundError as exc:
        if warn_on_missing:
            state.add_warning(path, f"not found: {exc}")
        return None
    except Exception as exc:
        state.add_warning(path, str(exc))
        return None
    if on_file is not None:
        try:
            on_file(path)
        except Exception as exc:  # an observer never fails the read
            state.add_warning(path, f"on_file: {exc}")
    return text


__all__ = [
    "prefetch_workspace_indices",
]

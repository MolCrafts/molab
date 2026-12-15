"""``molab check`` — the one home of the agent-facing rules (D91).

Coding agents (Claude Code, Codex) write files into a workspace directly. A
hook in ``molcrafts-harness`` forwards each write here and each stop to
:mod:`molab.services.session_check`; it holds no rule of its own. This service composes the
workspace layout law and the knowledge document law (neither may name the
other) and answers these questions:

* :func:`check_workspace` — the whole report: the workspace validator with
  the knowledge container declared at every host level, plus the knowledge
  validator's issues.
* :func:`molab.services.path_check.check_path` / ``check_command`` — would
  one write, or the files one shell command writes, keep the tree legal?
  They live in :mod:`molab.services.path_check` and answer with the
  :class:`Verdict` defined here.
* :func:`check_tree` — the tree, whole or against a snapshot (``--snapshot``
  records the errors, ``--since`` reports the ones that snapshot did not
  have); ``--new-only`` asks against the workspace's persistent baseline.
  This is a tool for a person or a script. No hook calls it: the list of a
  tree's errors also changes with molab's rules and with other writers, so
  it cannot say what one session owes. That question is
  :func:`molab.services.session_check.check_session`.

The snapshot and baseline comparisons must stay cheap on a large workspace.
Both compare errors only, so neither runs the
rules that can only warn (``scratch.stale``): it reads every file under every
``scratch/``. ``--since`` then checks only the
experiments and projects whose level changed after the snapshot
(:func:`changed_scope`, a walk of the record levels by mtime that never
descends into ``scratch/`` or an attempt's task directories).

Every answer is a :class:`Verdict`, whose JSON is the harness contract::

    {
        "in_workspace": bool,
        "allowed": bool,
        "rule": str | null,
        "reason": str,
        "command": str | null,
        "path": str | null,
        "root": str | null,
        "issues": [{"rule", "severity", "path", "hint"}, ...],
    }

``root`` is the workspace directory with symlinks resolved, so a hook can
tell two paths belong to one workspace. It is null outside a workspace.

Machine state (snapshots, the baseline) lives under the workspace's
``.molab/``; snapshots older than :data:`SNAPSHOT_TTL` are dropped whenever
one is written.
"""

from __future__ import annotations

import json
import os
import posixpath
import re
from collections.abc import Iterable, Iterator, Mapping, Sequence
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import TYPE_CHECKING, Final

from pydantic import BaseModel, ConfigDict

if TYPE_CHECKING:
    from molab.workspace import Workspace
    from molab.workspace.domain import Execution
    from molab.workspace.fs import DirEntry, FileSystem
    from molab.workspace.validate import ValidationReport, Violation

__all__ = [
    "SNAPSHOT_TTL",
    "CheckIssue",
    "Verdict",
    "baseline_path",
    "changed_scope",
    "check_tree",
    "check_workspace",
    "error_keys",
    "host_extra",
    "new_errors",
    "read_error_keys",
    "since",
    "snapshot",
    "snapshot_name",
    "write_baseline",
]

#: A snapshot older than this is deleted when another is written.
SNAPSHOT_TTL: Final = timedelta(days=30)

_NAME_UNSAFE = re.compile(r"[^A-Za-z0-9_-]")
_NO_SNAPSHOT = "no snapshot; cannot tell what is new"


class CheckIssue(BaseModel):
    """One finding as the harness reads it."""

    model_config = ConfigDict(frozen=True)

    rule: str
    severity: str
    path: str
    hint: str
    detail: str = ""


class Verdict(BaseModel):
    """molab's answer to a hook: may this change (or this tree) stand?

    ``in_workspace`` is False when the path is not inside a molab workspace;
    such a path is always allowed. A refusal names the ``rule`` it breaks,
    the ``reason`` in words, and the molab ``command`` to use instead.
    """

    model_config = ConfigDict(frozen=True)

    in_workspace: bool
    allowed: bool
    rule: str | None = None
    reason: str = ""
    command: str | None = None
    path: str | None = None
    root: str | None = None
    issues: tuple[CheckIssue, ...] = ()


# ── the composed report ──────────────────────────────────────────────────────


def host_extra() -> Mapping[str, frozenset[str]]:
    """The knowledge container, declared legal at every host level."""
    from molab.knowledge.naming import KNOWLEDGE_CONTAINER
    from molab.workspace.layout_names import HOST_LEVELS

    return {level: frozenset({KNOWLEDGE_CONTAINER}) for level in HOST_LEVELS}


def check_workspace(
    ws: Workspace,
    *,
    now: datetime | None = None,
    errors_only: bool = False,
    scope: Iterable[str] | None = None,
) -> ValidationReport:
    """The workspace report with the knowledge issues folded in. Writes nothing.

    Args:
        ws: The workspace.
        now: The reference time for age rules; the current time when omitted.
        errors_only: Skip the rules that can only warn; see
            :func:`~molab.workspace.validate.validate_workspace`.
        scope: Workspace-relative project / experiment directories to check;
            ``None`` checks the whole tree.

    Returns:
        A :class:`~molab.workspace.validate.ValidationReport` whose
        ``to_dict()`` is the report's JSON shape.
    """
    from molab.knowledge.validate import validate_knowledge
    from molab.workspace.validate import ValidationReport, Violation, validate_workspace

    wanted = None if scope is None else frozenset(scope)
    report = validate_workspace(
        ws.resolve(), fs=ws.fs, extra=host_extra(), now=now, errors_only=errors_only, scope=wanted
    )
    knowledge = validate_knowledge(ws, fs=ws.fs, errors_only=errors_only, scope=wanted)
    folded = tuple(Violation.model_validate(item) for item in knowledge)
    hygiene = (
        *_guide_issues(ws, wanted),
        *_machine_issues(ws, wanted),
        *_asset_issues(ws, wanted),
    )
    compared = () if errors_only else _workflow_issues(ws, wanted)
    return ValidationReport(
        root=report.root, violations=(*report.violations, *folded, *hygiene, *compared)
    )


_HYGIENE_HINTS: dict[str, str] = {
    "agents.missing": (
        "Every level has an AGENTS.md that leads an agent down the tree. "
        "Run `molab workspace agents sync`."
    ),
    "agents.stale": (
        "This AGENTS.md teaches a layout molab no longer writes. Run `molab workspace agents sync`."
    ),
    "machine.undeclared": (
        "`.molab/` holds only what molab can rebuild or its own running state "
        "(`molab.workspace.machine.MACHINE_ENTRIES`); deleting it must change no experiment "
        "fact. Move a decision this holds out of `.molab/`, then delete the entry."
    ),
    "asset.slot": (
        "Each asset lives in its slot: `<run>--<title>` for a run's product, `<title>` for "
        "an import. Re-register it."
    ),
    "asset.evidence": (
        "Logs are evidence and stay in the attempt's out/. Delete this asset directory."
    ),
    "asset.format": (
        "An older molab wrote this record. Before 1.0 there is no migration: re-register the asset."
    ),
}


def _hygiene(path: str, rule: str, detail: str) -> Violation:
    from molab.workspace.validate import Violation

    return Violation(
        path=path, rule=rule, detail=detail, severity="error", hint=_HYGIENE_HINTS[rule]
    )


#: ``(container, record type, guide kind)`` of each level below the workspace.
_GUIDED_LEVELS: Final = (
    ("projects", "workspace.project", "project"),
    ("experiments", "workspace.experiment", "experiment"),
    ("runs", "workspace.run", "run"),
)


def _levels(root: Path, scope: frozenset[str] | None) -> Iterator[tuple[str, str]]:
    """``(relative path, kind)`` of every level below the workspace, by directory.

    Discovery is a record's ``type`` only: a record that does not validate is
    the layout validator's to report, and still has a guide.
    """
    from molab.workspace.entity_record import read_type
    from molab.workspace.fs_local import LocalFS

    fs = LocalFS()

    def walk(directory: Path, depth: int) -> Iterator[tuple[str, str]]:
        if depth == len(_GUIDED_LEVELS):
            return
        container, record_type, kind = _GUIDED_LEVELS[depth]
        if not (directory / container).is_dir():
            return
        for child in sorted((directory / container).iterdir()):
            if not child.is_dir() or read_type(fs, str(child)) != record_type:
                continue
            rel = child.relative_to(root).as_posix()
            if _in_scope(rel, scope):
                yield rel, kind
            yield from walk(child, depth + 1)

    yield from walk(root, 0)


def _machine_issues(ws: Workspace, scope: frozenset[str] | None) -> list[Violation]:
    """``machine.undeclared`` for each entry of a level's ``.molab/`` the declaration lacks."""
    from molab.workspace.fs_local import LocalFS
    from molab.workspace.machine import machine_dir, machine_entry
    from molab.workspace.naming import MOLAB_DIR

    if not isinstance(ws.fs, LocalFS):
        return []
    root = Path(str(ws.resolve()))
    issues: list[Violation] = []
    for rel, kind in [("", "workspace"), *_levels(root, scope)]:
        directory = machine_dir(root / rel)
        if not directory.is_dir():
            continue
        for entry in sorted(directory.iterdir()):
            declared = machine_entry(entry.name)
            if declared is not None and kind in declared.levels:
                continue
            path = "/".join(part for part in (rel, MOLAB_DIR, entry.name) if part)
            detail = (
                f"{entry.name!r} is not declared"
                if declared is None
                else f"{entry.name!r} is not declared at a {kind}"
            )
            issues.append(_hygiene(path, "machine.undeclared", detail))
    return issues


def _guide_issues(ws: Workspace, scope: frozenset[str] | None) -> list[Violation]:
    """``agents.missing`` / ``agents.stale`` for each level whose guide is not today's."""
    from molab.workspace.fs_local import LocalFS
    from molab.workspace.naming import AGENT_GUIDE_FILENAME

    from .agent_guide import managed_block, render_agent_guide, render_guide_at

    if not isinstance(ws.fs, LocalFS):
        return []
    root = Path(str(ws.resolve()))
    levels = [("", render_agent_guide(ws))]
    levels += [
        (rel, render_guide_at(ws.fs, str(root / rel), kind)) for rel, kind in _levels(root, scope)
    ]
    issues: list[Violation] = []
    for rel, expected in levels:
        path = f"{rel}/{AGENT_GUIDE_FILENAME}" if rel else AGENT_GUIDE_FILENAME
        try:
            text = (root / path).read_text(encoding="utf-8")
        except FileNotFoundError:
            issues.append(_hygiene(path, "agents.missing", "this level has no guide"))
            continue
        if managed_block(text) != expected:
            issues.append(_hygiene(path, "agents.stale", "the managed block is out of date"))
    return issues


def _in_scope(rel: str, scope: frozenset[str] | None) -> bool:
    """Whether the directory *rel* is one *scope* names, holds, or lies under."""
    return scope is None or any(
        rel == item or item.startswith(rel + "/") or rel.startswith(item + "/") for item in scope
    )


_MIXED_WORKFLOW_HINT: Final = (
    "Runs of one experiment are compared with each other, so the code that ran them "
    "must not be one of the differences. Re-run the older runs with the current workflow "
    "(`molab run WORKFLOW --rerun`), or state in the Report which runs each version "
    "executed and why the comparison still holds."
)


_ADOPTED_RESULTS_HINT: Final = (
    "molab did not see an adopted job run: its record holds the files that were handed "
    "over. Produce the results with `molab run WORKFLOW --rerun`, or say in the Report "
    "which results come from adopted jobs. No Milestone check is measured from them."
)
#: How many run names an ``experiment.adopted_results`` detail spells out.
_ADOPTED_SHOWN: Final = 5


def _workflow_issues(ws: Workspace, scope: frozenset[str] | None) -> list[Violation]:
    """What stands between the runs of one experiment and a fair comparison.

    ``experiment.mixed_workflow``: its runs ran different code. Each run
    counts once, by the hash of the latest succeeded attempt that recorded
    one, so an adopted attempt on top does not hide the workflow that built
    the run. A run no workflow ever executed is a version of its own.

    ``experiment.adopted_results``: runs whose latest succeeded attempt was
    adopted, so their results are files molab was handed, not ones it saw
    made.

    Both are warnings, so the errors-only report never computes them.
    """
    root = str(ws.resolve()).rstrip("/") + "/"
    found: list[Violation] = []
    try:
        experiments = [
            item for project in ws.list_projects() for item in project.list_experiments()
        ]
    except (RuntimeError, ValueError, OSError):
        # A tree in an older format, or unreadable: the layout rules report it.
        return found
    for experiment in experiments:
        rel = str(experiment.resolve())[len(root) :]
        if not _in_scope(rel, scope):
            continue
        try:
            attempts = [
                (posixpath.basename(str(run.resolve())), run.executions)
                for run in experiment.list_runs()
            ]
        except (RuntimeError, ValueError, OSError):
            continue
        found.extend(_comparison_issues(rel, attempts))
    return found


def _comparison_issues(
    rel: str, attempts: Sequence[tuple[str, Sequence[Execution]]]
) -> list[Violation]:
    """The two findings of :func:`_workflow_issues` for one experiment at *rel*.

    *attempts* holds each run's directory name and its attempts.
    """
    from molab.workspace.domain import ExecutionStatus
    from molab.workspace.validate import Violation

    found: list[Violation] = []
    versions: dict[str | None, int] = {}
    adopted: list[str] = []
    settled = 0
    for name, executions in attempts:
        succeeded = sorted(
            (attempt for attempt in executions if attempt.status == ExecutionStatus.SUCCEEDED),
            key=lambda attempt: attempt.seq,
        )
        if not succeeded:
            continue
        settled += 1
        hashed = [item.workflow_hash for item in succeeded if item.workflow_hash]
        version = hashed[-1] if hashed else None
        versions[version] = versions.get(version, 0) + 1
        if not succeeded[-1].observed:
            adopted.append(name)
    if len(versions) > 1:
        listed = ", ".join(
            f"{_version_label(digest)} ({count} run{'' if count == 1 else 's'})"
            for digest, count in sorted(versions.items(), key=lambda item: item[0] or "")
        )
        found.append(
            Violation(
                path=rel,
                rule="experiment.mixed_workflow",
                detail=f"its runs were executed by {len(versions)} workflow versions: {listed}",
                severity="warning",
                hint=_MIXED_WORKFLOW_HINT,
            )
        )
    if adopted:
        shown = ", ".join(sorted(adopted)[:_ADOPTED_SHOWN])
        more = len(adopted) - _ADOPTED_SHOWN
        found.append(
            Violation(
                path=rel,
                rule="experiment.adopted_results",
                detail=f"{len(adopted)} of {settled} runs take their results from an "
                f"adopted attempt: {shown}{f' and {more} more' if more > 0 else ''}",
                severity="warning",
                hint=_ADOPTED_RESULTS_HINT,
            )
        )
    return found


def _version_label(digest: str | None) -> str:
    return "no recorded workflow" if digest is None else digest.rsplit(":", 1)[-1][:8]


def _asset_issues(ws: Workspace, scope: frozenset[str] | None) -> list[Violation]:
    """``asset.slot`` / ``asset.evidence`` / ``asset.format`` for every asset host in scope."""
    from molab.workspace.asset_repository import scan_asset_repositories
    from molab.workspace.errors import WorkspaceFormatError

    root = str(ws.resolve()).rstrip("/") + "/"
    found: list[Violation] = []
    for repository in scan_asset_repositories(ws):
        rel = repository.scope_dir[len(root) :] if repository.scope_dir.startswith(root) else ""
        if rel and not _in_scope(rel, scope):
            continue
        try:
            assets = repository.list()
        except WorkspaceFormatError as exc:
            found.append(_hygiene(rel or ".", "asset.format", str(exc)))
            continue
        for asset in assets:
            slug = repository.find_slug(asset.id) or ""
            path = posixpath.join(rel, "assets", slug) if rel else posixpath.join("assets", slug)
            if (asset.file or "").endswith(".log") or asset.title.lower().endswith(".log"):
                found.append(_hygiene(path, "asset.evidence", f"{asset.title!r} is a log"))
                continue
            expected = repository.slot_slug(asset)
            if slug != expected:
                found.append(
                    _hygiene(path, "asset.slot", f"{asset.title!r} belongs in assets/{expected}")
                )
    return found


def error_keys(report: ValidationReport) -> set[tuple[str, str]]:
    """The ``(rule, path)`` key of every error in *report*."""
    return {(item.rule, item.path) for item in report.errors}


def new_errors(report: ValidationReport, keys: Iterable[tuple[str, str]]) -> list[Violation]:
    """The errors of *report* whose ``(rule, path)`` is not in *keys*."""
    known = set(keys)
    return [item for item in report.errors if (item.rule, item.path) not in known]


# ── snapshots and the baseline ───────────────────────────────────────────────


def snapshot_name(name: str) -> str:
    """*name* with every character outside ``[A-Za-z0-9_-]`` replaced by ``_``."""
    cleaned = _NAME_UNSAFE.sub("_", name)[:128]
    return cleaned or "default"


def _snapshot_path(ws: Workspace, name: str) -> Path:
    from molab.workspace.machine import CHECK_SNAPSHOTS, machine_path

    return machine_path(ws.resolve(), CHECK_SNAPSHOTS, f"{snapshot_name(name)}.json")


def baseline_path(ws: Workspace) -> Path:
    """Where *ws*'s persistent baseline lives (``.molab/validate-baseline.json``)."""
    from molab.workspace.machine import CHECK_BASELINE, machine_path

    return machine_path(ws.resolve(), CHECK_BASELINE)


def _write_keys(path: Path, name: str, report: ValidationReport) -> None:
    from molab.atomicio import atomic_write_json

    path.parent.mkdir(parents=True, exist_ok=True)
    rows = [{"rule": rule, "path": rel} for rule, rel in sorted(error_keys(report))]
    atomic_write_json(
        path,
        {"name": name, "taken_at": datetime.now(UTC).isoformat(), "errors": rows},
    )


def read_error_keys(path: Path) -> set[tuple[str, str]] | None:
    """The error keys a snapshot or baseline file holds; ``None`` when unreadable."""
    read = _read_keys(path)
    return None if read is None else read[0]


def _read_keys(path: Path) -> tuple[set[tuple[str, str]], float] | None:
    """The error keys of a snapshot or baseline file and when it was taken (epoch seconds).

    ``taken_at`` falls back to the file's mtime when it is missing or unreadable.
    """
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        keys = {(str(row["rule"]), str(row["path"])) for row in data["errors"]}
    except (OSError, ValueError, KeyError, TypeError):
        return None
    try:
        taken = datetime.fromisoformat(str(data["taken_at"])).timestamp()
    except (KeyError, ValueError, TypeError):
        try:
            taken = path.stat().st_mtime
        except OSError:
            taken = 0.0
    return keys, taken


def _drop_old_snapshots(directory: Path, keep: Path) -> None:
    cutoff = datetime.now(UTC).timestamp() - SNAPSHOT_TTL.total_seconds()
    for old in directory.glob("*.json"):
        if old == keep:
            continue
        try:
            if old.stat().st_mtime < cutoff:
                old.unlink()
        except OSError:
            continue


def snapshot(ws: Workspace, name: str, *, report: ValidationReport | None = None) -> Path:
    """Record the errors of *ws* right now as snapshot *name*; return its file.

    Snapshots older than :data:`SNAPSHOT_TTL` are deleted on the way.
    """
    return _take_snapshot(ws, name, report=report)


def _take_snapshot(ws: Workspace, name: str, *, report: ValidationReport | None = None) -> Path:
    path = _snapshot_path(ws, name)
    _write_keys(path, snapshot_name(name), report or check_workspace(ws, errors_only=True))
    _drop_old_snapshots(path.parent, path)
    return path


def write_baseline(ws: Workspace, *, report: ValidationReport | None = None) -> Path:
    """Record the errors of *ws* right now as its persistent baseline; return its file."""
    path = baseline_path(ws)
    _write_keys(path, path.name, report or check_workspace(ws, errors_only=True))
    return path


def _issues(items: Iterable[Violation]) -> tuple[CheckIssue, ...]:
    return tuple(
        CheckIssue(
            rule=item.rule,
            severity=item.severity,
            path=item.path,
            hint=item.hint,
            detail=item.detail,
        )
        for item in items
    )


def since(ws: Workspace, name: str | None) -> Verdict:
    """The errors of *ws* that snapshot *name* did not have.

    A missing snapshot (or ``name=None``) falls back to the persistent
    baseline; with neither, nothing can be called new and the tree is
    allowed.
    """
    return _since(ws, name)


def _since(ws: Workspace, name: str | None) -> Verdict:
    root = _root_id(ws.resolve())
    read: tuple[set[tuple[str, str]], float] | None = None
    source = ""
    if name is not None:
        read = _read_keys(_snapshot_path(ws, name))
        source = f"snapshot {snapshot_name(name)!r}"
    if read is None:
        read = _read_keys(baseline_path(ws))
        source = "the workspace baseline"
    if read is None:
        return Verdict(in_workspace=True, allowed=True, reason=_NO_SNAPSHOT, root=root)
    keys, taken = read
    scope = changed_scope(ws, taken - MTIME_SLACK)
    fresh = new_errors(check_workspace(ws, errors_only=True, scope=scope), keys)
    if not fresh:
        return Verdict(
            in_workspace=True,
            allowed=True,
            reason=f"no new layout errors since {source}",
            root=root,
        )
    return Verdict(
        in_workspace=True,
        allowed=False,
        rule=fresh[0].rule,
        reason=f"{len(fresh)} new layout error(s) since {source}; fix them before finishing.",
        command="molab check tree",
        root=root,
        issues=_issues(fresh),
    )


# ── what changed ─────────────────────────────────────────────────────────────

#: Seconds subtracted from a snapshot's time before comparing mtimes, for a
#: network filesystem whose clock runs a little behind the client's.
MTIME_SLACK: Final = 5.0


def changed_scope(ws: Workspace, since: float) -> frozenset[str]:
    """Project and experiment directories whose level changed at or after *since*.

    A level changed when its directory gained or lost an entry (the
    directory's own mtime) or one of its files was written (``index.md``, a
    stray, an attempt's ``execution.json``, a knowledge document). An
    experiment is reported for a change anywhere in it or its runs and
    attempts; a project for a change at its own level. The workspace level is
    not reported: :func:`check_workspace` always checks it.

    The walk lists only record levels and their containers; it never descends
    into ``scratch/`` or an attempt's ``out/``, ``work/``, ``jobs/``, whose
    contents no error rule reads.

    Returns:
        Workspace-relative POSIX paths, as ``check_workspace(scope=...)`` takes.
    """
    from molab.knowledge.naming import KNOWLEDGE_CONTAINER
    from molab.workspace.naming import (
        EXECUTION_CONTAINER,
        EXPERIMENT_CONTAINER,
        PROJECT_CONTAINER,
        RUN_CONTAINER,
    )

    fs = ws.fs
    found: set[str] = set()

    def entries(path: str) -> list[DirEntry]:
        try:
            return fs.ls(path, A=True, l=True)
        except OSError:
            return []

    def child(rows: list[DirEntry], name: str) -> DirEntry | None:
        return next((row for row in rows if row.name == name and row.is_dir), None)

    def files_fresh(rows: list[DirEntry]) -> bool:
        return any(row.is_file and row.mtime >= since for row in rows)

    def level_fresh(path: str, own: DirEntry) -> tuple[bool, list[DirEntry]]:
        """A host level: its own mtime, its files, its knowledge documents."""
        rows = entries(path)
        fresh = own.mtime >= since or files_fresh(rows)
        docs = child(rows, KNOWLEDGE_CONTAINER)
        if not fresh and docs is not None:
            fresh = docs.mtime >= since or files_fresh(entries(fs.join(path, docs.name)))
        return fresh, rows

    def container(path: str, rows: list[DirEntry], name: str) -> list[tuple[str, DirEntry]]:
        """The child directories of container *name*; a changed container counts as fresh."""
        box = child(rows, name)
        if box is None:
            return []
        inner = fs.join(path, name)
        kids = [(fs.join(inner, row.name), row) for row in entries(inner) if row.is_dir]
        if box.mtime >= since:
            kids.append(("", box))  # the container itself gained or lost an entry
        return kids

    def experiment_fresh(path: str, own: DirEntry) -> bool:
        fresh, rows = level_fresh(path, own)
        if fresh:
            return True
        for run, run_row in container(path, rows, RUN_CONTAINER):
            if not run:
                return True
            fresh, run_rows = level_fresh(run, run_row)
            if fresh:
                return True
            for attempt, attempt_row in container(run, run_rows, EXECUTION_CONTAINER):
                if not attempt or attempt_row.mtime >= since or files_fresh(entries(attempt)):
                    return True
        return False

    root = str(ws.resolve())
    prefix = root.rstrip("/") + "/"
    for project, project_row in container(root, entries(root), PROJECT_CONTAINER):
        if not project:
            continue  # a new or removed project shows at the workspace level
        fresh, rows = level_fresh(project, project_row)
        if fresh:
            found.add(project[len(prefix) :])
        for experiment, experiment_row in container(project, rows, EXPERIMENT_CONTAINER):
            if not experiment:
                found.add(project[len(prefix) :])
            elif experiment_fresh(experiment, experiment_row):
                found.add(experiment[len(prefix) :])
    return frozenset(found)


# ── the tree ─────────────────────────────────────────────────────────────────


def _absolute(path: str | os.PathLike[str]) -> str:
    """*path* made absolute against the cwd, lexically: symlinks keep their spelling."""
    return posixpath.normpath(posixpath.join(str(Path.cwd()), os.fspath(path)))


def _root_id(path: str | os.PathLike[str]) -> str:
    """The workspace directory with symlinks resolved, for a hook's identity key."""
    try:
        return os.path.realpath(os.fspath(path))
    except OSError:
        return os.fspath(path)


def _open(directory: str, fs: FileSystem) -> Workspace | None:
    from molab.workspace import Workspace

    root = Workspace.enclosing_root(directory, fs=fs)
    if root is None:
        return None
    return Workspace.load(str(root), fs=fs)


def check_tree(
    directory: str | os.PathLike[str] = ".",
    *,
    since: str | None = None,
    snapshot: str | None = None,
    new_only: bool = False,
    update_baseline: bool = False,
) -> Verdict:
    """Check the workspace enclosing *directory*.

    Args:
        directory: Any directory inside the workspace.
        since: Report only errors that snapshot *since* did not have.
        snapshot: Record the current errors as snapshot *snapshot* (always
            allowed).
        new_only: Report only errors the persistent baseline did not have.
        update_baseline: Record the current errors as the persistent baseline
            (always allowed).

    Returns:
        The verdict. Outside a workspace, ``in_workspace=False`` and allowed.
    """
    from molab.workspace.fs_local import LocalFS

    fs = LocalFS()
    ws = _open(_absolute(directory), fs)
    if ws is None:
        return Verdict(in_workspace=False, allowed=True, reason="not inside a molab workspace")
    root = _root_id(ws.resolve())
    if snapshot is not None:
        report = check_workspace(ws, errors_only=True)
        written = _take_snapshot(ws, snapshot, report=report)
        rel = os.path.relpath(written, str(ws.resolve()))
        return Verdict(
            in_workspace=True,
            allowed=True,
            reason=f"snapshot {snapshot_name(snapshot)!r}: {report.error_count} error(s) recorded",
            path=rel,
            root=root,
        )
    if update_baseline:
        report = check_workspace(ws, errors_only=True)
        written = write_baseline(ws, report=report)
        return Verdict(
            in_workspace=True,
            allowed=True,
            reason=f"baseline: {report.error_count} error(s) recorded",
            path=os.path.relpath(written, str(ws.resolve())),
            root=root,
        )
    if since is not None:
        return _since(ws, since)
    if new_only:
        return _since(ws, None)
    report = check_workspace(ws)
    return Verdict(
        in_workspace=True,
        allowed=report.ok,
        rule=report.errors[0].rule if report.errors else None,
        reason=report.summary(),
        command=None if report.ok else "molab check tree",
        root=root,
        issues=_issues((*report.errors, *report.warnings)),
    )

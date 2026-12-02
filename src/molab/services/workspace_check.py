"""``molab check`` / ``molab validate`` — the one home of the agent-facing rules (D91).

Coding agents (Claude Code, Codex) write files into a workspace directly. A
hook in ``molcrafts-harness`` forwards each write here and each stop to
:mod:`molab.services.session_check`; it holds no rule of its own. This service composes the
workspace layout law and the knowledge document law (neither may name the
other) and answers these questions:

* :func:`check_workspace` — the whole report: the workspace validator with
  the knowledge container declared at every host level, plus the knowledge
  validator's issues.
* :func:`check_path` — would this one write keep the tree legal? It refuses a
  write that molab owns (a record's frontmatter, an attempt's record and
  evidence, machine state) or that adds a new stray, and says which molab
  command does the job instead. An edit to a stray that already exists is
  allowed: that is old debt, not a new mess.
* :func:`check_command` — which files would this shell command write, and
  would each of those writes keep the tree legal? The grammar lives in
  :mod:`molab.services.command_paths`. A command it cannot read is allowed.
* :func:`check_tree` — the tree, whole or against a snapshot (``--snapshot``
  records the errors, ``--since`` reports the ones that snapshot did not
  have); ``--new-only`` asks against the workspace's persistent baseline.
  This is a tool for a person or a script. No hook calls it: the list of a
  tree's errors also changes with molab's rules and with other writers, so
  it cannot say what one session owes. That question is
  :func:`molab.services.session_check.check_session`.

The snapshot and baseline comparisons must stay cheap on a large workspace.
Both compare errors only, so neither runs the
rules that can only warn (``index.drift``, ``scratch.stale``,
``knowledge.section_drift``): those read every child record, every file under
every ``scratch/`` and every host record. ``--since`` then checks only the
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
from collections.abc import Iterable, Mapping, Sequence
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
    "BASELINE_FILENAME",
    "SNAPSHOT_DIRNAME",
    "SNAPSHOT_TTL",
    "CheckIssue",
    "Verdict",
    "baseline_path",
    "changed_scope",
    "check_command",
    "check_path",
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

#: Directory under the workspace's ``.molab/`` that holds session snapshots.
SNAPSHOT_DIRNAME: Final = "check"
#: The workspace's persistent baseline, under ``.molab/``.
BASELINE_FILENAME: Final = "validate-baseline.json"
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
    from molab.workspace.validate import HOST_LEVELS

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
        ``to_dict()`` keeps the keys ``molab validate --json`` always had.
    """
    from molab.knowledge.validate import validate_knowledge
    from molab.workspace.validate import ValidationReport, Violation, validate_workspace

    wanted = None if scope is None else frozenset(scope)
    report = validate_workspace(
        ws.resolve(), fs=ws.fs, extra=host_extra(), now=now, errors_only=errors_only, scope=wanted
    )
    knowledge = validate_knowledge(ws, fs=ws.fs, errors_only=errors_only, scope=wanted)
    folded = tuple(Violation.model_validate(item) for item in knowledge)
    hygiene = (*_guide_issues(ws), *_asset_issues(ws, wanted))
    compared = () if errors_only else _workflow_issues(ws, wanted)
    return ValidationReport(
        root=report.root, violations=(*report.violations, *folded, *hygiene, *compared)
    )


_HYGIENE_HINTS: dict[str, str] = {
    "layout.guide_stale": (
        "AGENTS.md teaches a layout molab no longer writes. Run `molab agents sync`."
    ),
    "asset.slot": (
        "Each asset lives in its slot: `<run>--<title>` for a run's product, `<title>` for "
        "an import. Re-register it, or run `molab init .` to migrate the workspace."
    ),
    "asset.evidence": (
        "Logs are evidence and stay in the attempt's out/. Delete this asset directory."
    ),
    "asset.legacy": "Migrate the workspace with `molab init .`.",
}


def _hygiene(path: str, rule: str, detail: str) -> Violation:
    from molab.workspace.validate import Violation

    return Violation(
        path=path, rule=rule, detail=detail, severity="error", hint=_HYGIENE_HINTS[rule]
    )


def _guide_issues(ws: Workspace) -> list[Violation]:
    """``layout.guide_stale`` when AGENTS.md's managed block is not today's guide."""
    from molab.workspace.fs_local import LocalFS
    from molab.workspace.naming import AGENT_GUIDE_FILENAME

    from .agent_guide import BEGIN_MARKER, END_MARKER, render_agent_guide

    if not isinstance(ws.fs, LocalFS):
        return []
    try:
        text = (Path(str(ws.resolve())) / AGENT_GUIDE_FILENAME).read_text(encoding="utf-8")
    except FileNotFoundError:
        return []
    start = text.find(BEGIN_MARKER)
    end = text.find(END_MARKER, start + 1) if start >= 0 else -1
    if start < 0 or end < 0:
        return []
    current = text[start : end + len(END_MARKER)] + "\n"
    if current == render_agent_guide(ws):
        return []
    return [
        _hygiene(AGENT_GUIDE_FILENAME, "layout.guide_stale", "the managed block is out of date")
    ]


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
        # An unmigrated or unreadable tree: the layout rules report it.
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
    """``asset.slot`` / ``asset.evidence`` / ``asset.legacy`` for every asset host in scope."""
    from molab.workspace.asset_repository import scan_asset_repositories
    from molab.workspace.errors import UnmigratedAssetError

    root = str(ws.resolve()).rstrip("/") + "/"
    found: list[Violation] = []
    for repository in scan_asset_repositories(ws):
        rel = repository.scope_dir[len(root) :] if repository.scope_dir.startswith(root) else ""
        if rel and not _in_scope(rel, scope):
            continue
        try:
            assets = repository.list()
        except UnmigratedAssetError as exc:
            found.append(_hygiene(rel or ".", "asset.legacy", str(exc)))
            continue
        for asset in assets:
            slug = repository.find_slug(asset.id) or ""
            path = posixpath.join(rel, "assets", slug) if rel else posixpath.join("assets", slug)
            if asset.file.endswith(".log") or asset.title.lower().endswith(".log"):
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


def _machine_dir(ws: Workspace) -> Path:
    from molab.workspace import Workspace

    return Path(str(Workspace.machine_dir(ws.resolve())))


def _snapshot_path(ws: Workspace, name: str) -> Path:
    return _machine_dir(ws) / SNAPSHOT_DIRNAME / f"{snapshot_name(name)}.json"


def baseline_path(ws: Workspace) -> Path:
    """Where *ws*'s persistent baseline lives (``.molab/validate-baseline.json``)."""
    return _machine_dir(ws) / BASELINE_FILENAME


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
    _write_keys(path, BASELINE_FILENAME, report or check_workspace(ws, errors_only=True))
    return path


def _issues(items: Iterable[Violation]) -> tuple[CheckIssue, ...]:
    return tuple(
        CheckIssue(rule=item.rule, severity=item.severity, path=item.path, hint=item.hint)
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
        command="molab validate",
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
) -> Verdict:
    """Check the workspace enclosing *directory*.

    Args:
        directory: Any directory inside the workspace.
        since: Report only errors that snapshot *since* did not have.
        snapshot: Record the current errors as snapshot *snapshot* (always
            allowed).
        new_only: Report only errors the persistent baseline did not have.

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
        command=None if report.ok else "molab validate",
        root=root,
        issues=_issues((*report.errors, *report.warnings)),
    )


# ── one path ─────────────────────────────────────────────────────────────────

#: The container below each host level, and the level below each container.
_NEXT_LEVEL: Final = {
    "workspace": "projects",
    "project": "experiments",
    "experiment": "runs",
    "run": "executions",
    "projects": "project",
    "experiments": "experiment",
    "runs": "run",
    "executions": "execution",
}

_CREATE_COMMAND: Final = {
    "workspace": "molab init",
    "project": "molab project create NAME",
    "experiment": "molab experiment create {project} --name NAME",
    "run": "molab runs create {project} {experiment} --params '{{...}}'",
}

_LEGACY_LEVEL: Final = {
    "workspace.json": "workspace",
    "project.json": "project",
    "experiment.json": "experiment",
    "run.json": "run",
}


class _PathCheck:
    """One walk down a workspace-relative path, level by level."""

    def __init__(
        self, fs: FileSystem, root: str, parts: list[str], exists: bool, content: str | None
    ) -> None:
        self.fs = fs
        self.root = root
        self.parts = parts
        self.exists = exists
        self.content = content
        self.rel = "/".join(parts)
        self.workspace = _root_id(root)
        self.names: dict[str, str] = {}

    # -- answers ----------------------------------------------------------

    def allow(self, reason: str) -> Verdict:
        return Verdict(
            in_workspace=True, allowed=True, reason=reason, path=self.rel, root=self.workspace
        )

    def deny(self, rule: str, reason: str, command: str) -> Verdict:
        return Verdict(
            in_workspace=True,
            allowed=False,
            rule=rule,
            reason=reason,
            command=command,
            path=self.rel,
            root=self.workspace,
        )

    # -- command spellings ------------------------------------------------

    def _fill(self, template: str) -> str:
        return template.format(
            project=self.names.get("project", "PROJECT"),
            experiment=self.names.get("experiment", "EXPERIMENT"),
            run=self.names.get("run", "RUN"),
        )

    def _index_write(self, level: str) -> str:
        flags = []
        if level in ("project", "experiment", "run"):
            flags.append(f"-p {self.names.get('project', 'PROJECT')}")
        if level in ("experiment", "run"):
            flags.append(f"-e {self.names.get('experiment', 'EXPERIMENT')}")
        if level == "run":
            flags.append(f"--run {self.names.get('run', 'RUN')}")
        return " ".join(["molab index write", *flags, "--from FILE"])

    def _asset_command(self, index: int) -> str:
        """Replace when the path is inside an asset slot; otherwise import."""
        if index + 1 < len(self.parts):
            slot = "/".join(self.parts[: index + 2])
            record = self.fs.join(self.root, slot, "asset.json")
            if self.fs.exists(record):
                return f"molab asset replace {slot} SRC"
        return self._fill("molab asset import NAME SRC --project {project}")

    def _sealed(self, record: str) -> bool:
        """Whether the attempt record at *record* is sealed; unreadable reads as not."""
        from molab.workspace.schema_version import read_versioned_json

        try:
            stored = read_versioned_json(record, fs=self.fs)
        except (OSError, ValueError, TypeError, AttributeError):
            return False
        return isinstance(stored, dict) and stored.get("sealed_at") is not None

    def _adopt(self) -> str:
        return self._fill(
            "molab runs adopt {project} {experiment} {run} --product TASK=PATH --log FILE "
            "--source FILE"
        )

    def _scratch_hint(self) -> str:
        if "experiment" in self.names:
            from molab.workspace.naming import (
                EXPERIMENT_CONTAINER,
                PROJECT_CONTAINER,
                SCRATCH_CONTAINER,
            )

            return (
                f"{PROJECT_CONTAINER}/{self.names.get('project')}/{EXPERIMENT_CONTAINER}/"
                f"{self.names['experiment']}/{SCRATCH_CONTAINER}/"
            )
        return "<experiment>/scratch/"

    # -- rules ------------------------------------------------------------

    def _index(self, here: str, level: str) -> Verdict:
        from molab import frontmatter
        from molab.workspace.entity_record import UnmigratedLayoutError, read_record

        try:
            record = read_record(self.fs, here)
        except UnmigratedLayoutError:
            record = None
        if record is None:
            return self.deny(
                "index.create",
                "index.md here would create a record, and records are molab's to create.",
                self._fill(_CREATE_COMMAND[level]),
            )
        if self.content is None:
            return self.deny(
                "index.frontmatter",
                "index.md is this record's file and the new content cannot be seen; "
                "change its body through molab.",
                self._index_write(level),
            )
        current = self.fs.read_text(self.fs.join(here, self.parts[-1]))
        if frontmatter.split(self.content)[0] == frontmatter.split(current)[0]:
            return self.allow("only the body of index.md changes")
        return self.deny(
            "index.frontmatter",
            "The frontmatter of index.md is molab's record (canonical fields and the "
            "derived index: block); only the body may change.",
            self._index_write(level),
        )

    def _legacy(self, name: str, level: str) -> Verdict:
        command = (
            self._fill(_CREATE_COMMAND[_LEGACY_LEVEL[name]])
            if name in _LEGACY_LEVEL
            else self._index_write(level)
        )
        return self.deny(
            "layout.legacy_record",
            f"{name} is not a file in molab: a record is the frontmatter of index.md, "
            "which molab writes.",
            command,
        )

    def _knowledge(self, index: int, host_rel: str) -> Verdict:
        from molab.knowledge.naming import KNOWLEDGE_MEDIA_DIR
        from molab.knowledge.validate import (
            class_problem,
            classify_document,
            duplicate_documents,
        )

        rest = self.parts[index + 1 :]
        on = host_rel or "."
        write = f"molab knowledge write NAME TEXT --on {on} --class CLASS [--format md|html|tex]"
        if rest[0] == KNOWLEDGE_MEDIA_DIR and len(rest) == 2:
            return self.allow("a figure a knowledge document cites")
        rule = classify_document(rest[0], len(rest) > 1)
        if rule is None and len(rest) > 1:
            rule = "knowledge.stray"
        if rule is not None:
            if self.exists:
                return self.allow("an existing entry; old debt, not a new one")
            return self.deny(
                rule,
                "knowledges/ holds documents (<slug>.md or <slug>.html) and figs/ only.",
                write,
            )
        container = self.fs.join(self.root, *self.parts[: index + 1])
        if not self.exists and self.fs.is_dir(container):
            twins = duplicate_documents(self.fs.ls(container, A=True), rest[0])
            if twins:
                return self.deny(
                    "knowledge.duplicate",
                    f"{rest[0]} would be a second file for {twins[0]}; one name, one document.",
                    write,
                )
        text = self.content
        if text is None and self.exists:
            text = self.fs.read_text(self.fs.join(self.root, self.rel))
        problem = class_problem(text or "", path=rest[0])
        if problem is not None:
            return self.deny(
                "knowledge.class",
                f"A knowledge document names one known class in its record: {problem}.",
                write,
            )
        return self.allow("a knowledge document with a known class")

    def _shipped(self, experiment: str) -> frozenset[str]:
        """What an attempt of *experiment* captures once this file is written.

        :func:`~molab.workspace.validate.experiment_source_names` with this
        write pending, the names validation holds legal after it.
        """
        from molab.workspace.entity_record import read_record
        from molab.workspace.validate import experiment_source_names

        record = read_record(self.fs, experiment)
        canonical = record.canonical if record is not None else {}
        target = self.fs.join(self.root, self.rel)
        return experiment_source_names(
            self.fs, experiment, canonical, pending=(target, self.content)
        )

    def run(self) -> Verdict:
        """Walk the path level by level; the first rule that decides, decides."""
        from molab.knowledge.naming import KNOWLEDGE_CONTAINER
        from molab.workspace.entity_record import INDEX_FILENAME, LEGACY_RECORD_FILES
        from molab.workspace.execution_dirs import OUT, WORK, execution_dir_names
        from molab.workspace.execution_repository import ATTEMPT_FILES, EXECUTION_RECORD_FILENAME
        from molab.workspace.history import MOLAB_DIR
        from molab.workspace.naming import (
            AGENT_GUIDE_FILENAME,
            ASSET_CONTAINER,
            CLAUDE_GUIDE_FILENAME,
            PROJECT_WORK_CONTAINER,
            SCRATCH_CONTAINER,
            WORKFLOW_SCRIPT_FILENAME,
        )
        from molab.workspace.validate import HOST_LEVELS, classify_entry

        extra = host_extra()
        level = "workspace"
        for index, name in enumerate(self.parts):
            last = index == len(self.parts) - 1
            here = self.fs.join(self.root, *self.parts[:index]) if index else self.root
            is_dir = not last or self.fs.is_dir(self.fs.join(here, name))
            if level == "workspace" and name in (MOLAB_DIR, ".git"):
                command = "molab history sync" if name == ".git" else "molab validate"
                return self.deny(
                    "path.machine",
                    f"{name}/ is machine state; molab writes it.",
                    command,
                )
            # Places an agent may write, checked before any name-based refusal:
            # a solver's own meta.json / run.json under out/ or scratch/ is
            # science payload, not a record.
            if level == "workspace" and (
                name == ".claude"
                or (last and name in (AGENT_GUIDE_FILENAME, CLAUDE_GUIDE_FILENAME, ".gitignore"))
            ):
                return self.allow(f"{name} is the workspace's own to edit")
            if level == "project" and name == PROJECT_WORK_CONTAINER and not last:
                return self.allow("project work/ holds ordinary project files")
            if level == "experiment" and name == SCRATCH_CONTAINER and not last:
                return self.allow("scratch/ is the place for quick tests")
            if level == "experiment" and last and name == WORKFLOW_SCRIPT_FILENAME:
                return self.allow("the experiment's workflow script")
            if level == "execution" and name in (OUT.name, WORK.name) and not last:
                if self._sealed(self.fs.join(here, EXECUTION_RECORD_FILENAME)):
                    return self.deny(
                        "execution.sealed",
                        f"Attempt {self.names.get('execution')!r} is sealed: its {name}/ is the "
                        "record of what ran, and results are read from it. Write analysis in "
                        f"{self._scratch_hint()}; to produce new output, run a new attempt.",
                        "molab run WORKFLOW --rerun",
                    )
                return self.allow(f"{name}/ is where a task writes")
            if level in HOST_LEVELS:
                if last and name == INDEX_FILENAME:
                    return self._index(here, level)
                if last and name in LEGACY_RECORD_FILES:
                    return self._legacy(name, level)
                if name == KNOWLEDGE_CONTAINER and not last:
                    return self._knowledge(index, "/".join(self.parts[:index]))
                if name == ASSET_CONTAINER and not last:
                    return self.deny(
                        "asset.owned",
                        "assets/ is molab's asset store. molab writes asset.json and the "
                        "payload. New bytes in an existing asset go through "
                        "`molab asset replace`; a new file is `molab asset import`.",
                        self._asset_command(index),
                    )
            if level == "execution" and (
                (last and name in ATTEMPT_FILES) or (not last and name in execution_dir_names())
            ):
                return self.deny(
                    "execution.owned",
                    f"{name} belongs to the attempt's record; molab writes it. Record a job "
                    "that ran outside molab with `molab runs adopt`, or emit through the "
                    "workflow.",
                    self._adopt(),
                )
            shipped = self._shipped(here) if level == "experiment" else frozenset()
            rule = classify_entry(level, name, is_dir, extra=extra, shipped=shipped)
            if rule is not None:
                if self.exists:
                    return self.allow("an existing stray; old debt, not a new one")
                kind = "directory" if is_dir else "file"
                return self.deny(
                    rule,
                    f"{name!r} is not a legal {kind} at the {level} level. Put quick tests in "
                    f"{self._scratch_hint()} and record results with `molab runs adopt`.",
                    self._adopt(),
                )
            if last:
                return self.allow("a legal name at its level")
            following = _NEXT_LEVEL.get(level)
            if level == "executions" and not self.fs.is_file(
                self.fs.join(here, name, EXECUTION_RECORD_FILENAME)
            ):
                return self.deny(
                    "execution.owned",
                    f"There is no attempt {name!r}; attempts are created by molab. Record a job "
                    "that ran outside molab with `molab runs adopt`.",
                    self._adopt(),
                )
            if level in ("projects", "experiments", "runs", "executions"):
                self.names[_NEXT_LEVEL[level]] = name
                level = _NEXT_LEVEL[level]
            elif following is not None and name == following:
                level = following
            else:
                return self.allow("inside a legal directory")
        return self.allow("a legal path")


def check_path(
    path: str | os.PathLike[str], op: str = "write", content: str | None = None
) -> Verdict:
    """Would writing *content* to *path* keep the workspace legal? Reads only.

    Args:
        path: The file the agent is about to write or edit.
        op: ``write`` or ``edit``; the rules are the same, the word is kept
            for the record.
        content: The file's full content after the change, or ``None`` when
            the caller cannot know it.

    Returns:
        The verdict; outside a workspace, ``in_workspace=False`` and allowed.

    Raises:
        ValueError: *op* is not ``write`` or ``edit``.
    """
    from molab.workspace import Workspace
    from molab.workspace.fs_local import LocalFS

    if op not in ("write", "edit"):
        raise ValueError(f"op must be 'write' or 'edit', got {op!r}")
    fs = LocalFS()
    target = _absolute(path)
    root = Workspace.enclosing_root(target, fs=fs)
    if root is None:
        return Verdict(
            in_workspace=False,
            allowed=True,
            reason="not inside a molab workspace",
            path=str(path),
        )
    rel = posixpath.relpath(target, str(root))
    if rel == ".":
        return Verdict(
            in_workspace=True,
            allowed=True,
            reason="the workspace root",
            path=".",
            root=_root_id(root),
        )
    walk = _PathCheck(fs, str(root), rel.split("/"), fs.exists(target), content)
    return walk.run()


def _cwd_workspace(directory: str) -> tuple[bool, str | None]:
    """Whether *directory* sits in a workspace, and that workspace's root id."""
    from molab.workspace import Workspace
    from molab.workspace.fs_local import LocalFS

    root = Workspace.enclosing_root(_absolute(directory), fs=LocalFS())
    if root is None:
        return False, None
    return True, _root_id(root)


def check_command(command: str, cwd: str | os.PathLike[str] = ".") -> Verdict:
    """Would the files *command* writes from *cwd* keep the workspace legal?

    Args:
        command: The shell command, as one string. It is not executed.
        cwd: The directory the command would run in.

    Returns:
        The first refused destination, or an allow. A command the grammar
        cannot read is allowed, with the workspace of *cwd* when it has one.
    """
    from molab.services.command_paths import destinations

    directory = os.fspath(cwd)
    in_workspace, root = _cwd_workspace(directory)
    found = destinations(command, directory)
    if found is None:
        return Verdict(
            in_workspace=in_workspace,
            allowed=True,
            reason="the command could not be parsed; what it writes is not checked",
            path=directory,
            root=root,
        )
    refused: Verdict | None = None
    for path in found:
        verdict = check_path(path, "write")
        if verdict.in_workspace:
            in_workspace = True
            root = root or verdict.root
        if refused is None and not verdict.allowed:
            refused = verdict
    if refused is not None:
        return refused.model_copy(
            update={
                "root": refused.root or root,
                "in_workspace": refused.in_workspace or in_workspace,
            }
        )
    return Verdict(
        in_workspace=in_workspace,
        allowed=True,
        reason="the command's destinations are legal"
        if found
        else "the command names no file to check",
        path=found[0] if found else directory,
        root=root,
    )

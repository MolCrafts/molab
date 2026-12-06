"""What an agent session wrote in a workspace, and whether it left those files legal.

A hook can hold a session only to its own work. Comparing two validations of
a whole tree does not do that: the list of errors also changes when molab's
rules change and when anyone else writes, and the session is then asked to
repair what it never touched. This module keeps the one fact that makes a
session accountable, the files it wrote, and checks those files and nothing
else.

* :func:`check_path` and :func:`check_command` are the checks of
  :mod:`molab.services.workspace_check` with one addition: a write they allow
  inside a workspace is added to the session's write set.
* :func:`mark` and :func:`audit` bracket a shell command. A command can run a
  program, so what it wrote is read from the tree afterwards: an error about
  a file that changed while the command ran is the command's, and that file
  joins the write set.
* :func:`check_session` validates the levels those files sit in and reports
  the errors about a file the session wrote: anchored at that file, under a
  directory it made, or at a level whose ``index.md`` record it wrote when the
  rule is about the record (``validate.RECORD_RULES``). A file the session
  wrote and later removed owes nothing.

The contract is "leave what you wrote legal": an error on a file the session
wrote is the session's to fix, whether or not the file had it before.

The write set is one append-only file per session under
:func:`session_dir` (``~/.molcrafts/.molab/check/``, or ``$MOLAB_SESSION_DIR``). It is a
cache: deleting it only makes the session owe nothing. Files older than
:data:`~molab.services.workspace_check.SNAPSHOT_TTL` are dropped when a new
session starts writing.
"""

from __future__ import annotations

import json
import os
import posixpath
from datetime import UTC, datetime
from pathlib import Path
from typing import Final

from molab.paths import user_dir
from molab.services import path_check, workspace_check
from molab.services.workspace_check import CheckIssue, Verdict

__all__ = [
    "SESSION_DIR_ENV",
    "audit",
    "check_command",
    "check_path",
    "check_session",
    "mark",
    "session_dir",
    "written",
]

#: Environment variable that moves the write sets, for tests and sandboxes.
SESSION_DIR_ENV: Final = "MOLAB_SESSION_DIR"


def session_dir() -> Path:
    """The directory that holds one write set per session."""
    override = os.environ.get(SESSION_DIR_ENV, "").strip()
    return Path(override) if override else user_dir() / "check"


def _session_file(session: str) -> Path:
    return session_dir() / f"{workspace_check.snapshot_name(session)}.jsonl"


def _absolute(path: str | os.PathLike[str], base: str | os.PathLike[str] | None = None) -> str:
    start = str(Path.cwd()) if base is None else posixpath.join(str(Path.cwd()), os.fspath(base))
    return posixpath.normpath(posixpath.join(start, os.fspath(path)))


def _drop_old(directory: Path, keep: Path) -> None:
    cutoff = datetime.now(UTC).timestamp() - workspace_check.SNAPSHOT_TTL.total_seconds()
    for old in directory.glob("*.jsonl"):
        if old == keep:
            continue
        try:
            if old.stat().st_mtime < cutoff:
                old.unlink()
        except OSError:
            continue


def _record(session: str, rows: list[tuple[str, str]]) -> None:
    """Append ``(root, path)`` rows to the session's write set.

    One ``write`` of whole lines in append mode, so two hooks that run at the
    same time both keep their rows.
    """
    known = {(root, path) for root, paths in written(session).items() for path in paths}
    fresh = [row for row in dict.fromkeys(rows) if row not in known]
    if not fresh:
        return
    target = _session_file(session)
    new = not target.exists()
    target.parent.mkdir(parents=True, exist_ok=True)
    text = "".join(json.dumps({"root": root, "path": path}) + "\n" for root, path in fresh)
    with target.open("a", encoding="utf-8") as handle:
        handle.write(text)
    if new:
        _drop_old(target.parent, target)


def _locate(target: str) -> tuple[str, str] | None:
    """The workspace root id and the workspace-relative path of *target*, or None outside one."""
    from molab.workspace import Workspace
    from molab.workspace.fs_local import LocalFS

    root = Workspace.enclosing_root(target, fs=LocalFS())
    if root is None:
        return None
    rel = posixpath.relpath(target, str(root))
    if rel == "." or rel.startswith(".."):
        return None
    return os.path.realpath(str(root)), rel


def written(session: str) -> dict[str, tuple[str, ...]]:
    """The session's write set: workspace root id to workspace-relative paths, in the order written."""
    found: dict[str, dict[str, None]] = {}
    try:
        lines = _session_file(session).read_text(encoding="utf-8").splitlines()
    except OSError:
        return {}
    for line in lines:
        try:
            row = json.loads(line)
            root, path = str(row["root"]), str(row["path"])
        except (ValueError, KeyError, TypeError):
            continue
        found.setdefault(root, {})[path] = None
    return {root: tuple(paths) for root, paths in found.items()}


def check_path(
    session: str, path: str | os.PathLike[str], op: str = "write", content: str | None = None
) -> Verdict:
    """:func:`path_check.check_path`, and an allowed write joins the session's write set.

    Args:
        session: The agent session's name.
        path: The file the agent is about to write or edit.
        op: ``write`` or ``edit``.
        content: The file's full content after the change, when known.

    Returns:
        The verdict of :func:`molab.services.path_check.check_path`, unchanged.
    """
    verdict = path_check.check_path(path, op, content)
    if verdict.allowed and verdict.in_workspace:
        where = _locate(_absolute(path))
        if where is not None:
            _record(session, [where])
    return verdict


def check_command(session: str, command: str, cwd: str | os.PathLike[str] = ".") -> Verdict:
    """:func:`path_check.check_command`, and the files an allowed command names join the write set.

    A command the grammar cannot read adds nothing: what it writes is not
    known before it runs.

    Args:
        session: The agent session's name.
        command: The shell command, as one string. It is not executed.
        cwd: The directory the command would run in.

    Returns:
        The verdict of :func:`molab.services.path_check.check_command`, unchanged.
    """
    from molab.services.command_paths import destinations

    verdict = path_check.check_command(command, cwd)
    if verdict.allowed:
        directory = os.fspath(cwd)
        rows = [
            _locate(_absolute(item, directory)) for item in destinations(command, directory) or []
        ]
        _record(session, [row for row in rows if row is not None])
    return verdict


def _scope(paths: tuple[str, ...]) -> frozenset[str]:
    """The project and experiment directories *paths* lie in, as ``check_workspace(scope=...)`` takes."""
    from molab.workspace.naming import EXPERIMENT_CONTAINER, PROJECT_CONTAINER

    found: set[str] = set()
    for path in paths:
        parts = path.split("/")
        if len(parts) >= 2 and parts[0] == PROJECT_CONTAINER:
            found.add("/".join(parts[:2]))
            if len(parts) >= 4 and parts[2] == EXPERIMENT_CONTAINER:
                found.add("/".join(parts[:4]))
    return frozenset(found)


def _owned(rule: str, path: str, mine: tuple[str, ...]) -> bool:
    """Whether an error is about something the session wrote: that file, or anything under a directory it made."""
    subject = posixpath.normpath(_subject(rule, path))
    return any(item in (path, subject) or path.startswith(item + "/") for item in mine)


def check_session(session: str) -> Verdict:
    """Are the files this session wrote legal as they are now? Writes nothing.

    Args:
        session: The agent session's name, as given to :func:`check_path` and
            :func:`check_command`.

    Returns:
        ``allowed=False`` with one issue per error about a file the session
        wrote (see the module docstring). With one workspace the
        issue paths are workspace-relative and ``root`` names it; with several
        they are absolute and ``root`` is null. A session that wrote nothing
        in a workspace gets ``in_workspace=False`` and is allowed.
    """
    from molab.workspace import Workspace
    from molab.workspace.fs_local import LocalFS

    fs = LocalFS()
    found: list[tuple[str, CheckIssue]] = []
    roots: list[str] = []
    files = 0
    for root, paths in written(session).items():
        if Workspace.enclosing_root(root, fs=fs) is None:
            continue
        present = tuple(path for path in paths if fs.exists(posixpath.join(root, path)))
        if not present:
            continue
        roots.append(root)
        files += len(present)
        ws = Workspace.load(root, fs=fs)
        report = workspace_check.check_workspace(ws, errors_only=True, scope=_scope(present))
        for item in report.errors:
            if _owned(item.rule, item.path, present):
                found.append(
                    (
                        root,
                        CheckIssue(
                            rule=item.rule, severity=item.severity, path=item.path, hint=item.hint
                        ),
                    )
                )
    if not roots:
        return Verdict(
            in_workspace=False,
            allowed=True,
            reason="this session wrote nothing in a molab workspace",
        )
    one = roots[0] if len(roots) == 1 else None
    if not found:
        return Verdict(
            in_workspace=True,
            allowed=True,
            reason=f"the {files} path(s) this session wrote are legal",
            root=one,
        )
    issues = tuple(
        issue
        if one is not None
        else issue.model_copy(update={"path": posixpath.join(root, issue.path)})
        for root, issue in found
    )
    return Verdict(
        in_workspace=True,
        allowed=False,
        rule=issues[0].rule,
        reason=f"{len(issues)} error(s) in files this session wrote; fix them before finishing.",
        root=one,
        issues=issues,
    )


def mark(session: str, key: str, cwd: str | os.PathLike[str] = ".") -> None:
    """Note the time a shell command starts, so :func:`audit` can see what it changed.

    Nothing is written unless the command can touch a workspace this session
    knows: one it already wrote in, or the one *cwd* is in.
    """
    if not written(session) and _locate(posixpath.join(_absolute(cwd), "_")) is None:
        return
    target = _session_file(session)
    target.parent.mkdir(parents=True, exist_ok=True)
    row = {"mark": key, "at": datetime.now(UTC).timestamp(), "cwd": _absolute(cwd)}
    with target.open("a", encoding="utf-8") as handle:
        handle.write(json.dumps(row) + "\n")


def _mark(session: str, key: str) -> tuple[float, str] | None:
    """When the command *key* started and where; the latest mark when *key* is unknown."""
    try:
        lines = _session_file(session).read_text(encoding="utf-8").splitlines()
    except OSError:
        return None
    last: tuple[float, str] | None = None
    for line in lines:
        try:
            row = json.loads(line)
            found = (float(row["at"]), str(row["cwd"]))
            name = row["mark"]
        except (ValueError, KeyError, TypeError):
            continue
        if name == key:
            return found
        last = found
    return last


def _subject(rule: str, path: str) -> str:
    """The file an error is about: the level's record for a record rule, else its own path."""
    from molab.workspace.entity_record import ENTITY_FILENAME
    from molab.workspace.validate import RECORD_RULES

    return posixpath.join(path, ENTITY_FILENAME) if rule in RECORD_RULES else path


def audit(session: str, key: str) -> Verdict:
    """What did the shell command *key* leave illegal? Call it when the command has ended.

    A command can run a program, and what a program writes cannot be read
    from the command line. So this looks at the tree instead: in the
    workspaces the session knows, the levels that changed since :func:`mark`
    are validated, and an error counts when the file it is about changed in
    that time. Those files join the write set, so :func:`check_session` holds
    the session to them.

    Returns:
        ``allowed=False`` with the new errors, shaped as :func:`check_session`
        shapes them; allowed when the command left none or was never marked.
    """
    from molab.workspace import Workspace
    from molab.workspace.fs_local import LocalFS

    started = _mark(session, key)
    if started is None:
        return Verdict(in_workspace=False, allowed=True, reason="no shell command was marked")
    since = started[0] - workspace_check.MTIME_SLACK
    fs = LocalFS()
    roots = list(written(session))
    here = _locate(posixpath.join(started[1], "_"))
    if here is not None and here[0] not in roots:
        roots.append(here[0])
    found: list[tuple[str, CheckIssue]] = []
    for root in roots:
        if Workspace.enclosing_root(root, fs=fs) is None:
            continue
        ws = Workspace.load(root, fs=fs)
        scope = workspace_check.changed_scope(ws, since)
        report = workspace_check.check_workspace(ws, errors_only=True, scope=scope)
        for item in report.errors:
            try:
                changed = Path(root, _subject(item.rule, item.path)).stat().st_ctime
            except OSError:
                continue
            if changed >= since:
                issue = CheckIssue(
                    rule=item.rule, severity=item.severity, path=item.path, hint=item.hint
                )
                found.append((root, issue))
    _record(session, [(root, _subject(issue.rule, issue.path)) for root, issue in found])
    if not found:
        return Verdict(
            in_workspace=bool(roots), allowed=True, reason="the command left no new error"
        )
    one = roots[0] if len(roots) == 1 else None
    issues = tuple(
        issue
        if one is not None
        else issue.model_copy(update={"path": posixpath.join(root, issue.path)})
        for root, issue in found
    )
    return Verdict(
        in_workspace=True,
        allowed=False,
        rule=issues[0].rule,
        reason=f"this command left {len(issues)} error(s) in the workspace; fix them now.",
        root=one,
        issues=issues,
    )

"""Check only errors attributable to this session's surviving writes."""

from __future__ import annotations

import posixpath
from pathlib import Path

from molab.services import workspace_check
from molab.services.transcript import SessionWrites
from molab.services.workspace_check import CheckIssue, Verdict


def _subject(rule: str, path: str) -> str:
    """The file an error is about: the level's record for a record rule, else its own path."""
    from molab.workspace.entity_record import ENTITY_FILENAME
    from molab.workspace.validate import RECORD_RULES

    return posixpath.join(path, ENTITY_FILENAME) if rule in RECORD_RULES else path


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


def check_session(writes: SessionWrites) -> Verdict:
    """Validate each workspace once, attributing shell changes by subject mtime.

    A workspace an older molab wrote cannot be loaded, so it is not checked: the
    verdict names it in ``reason`` and the other workspaces are still held to their
    errors. A shell command that only named such a tree (a ``find`` over it) must
    not make the hook fail.
    """
    from molab.workspace import Workspace
    from molab.workspace.errors import WorkspaceFormatError
    from molab.workspace.fs_local import LocalFS

    fs = LocalFS()
    found: list[tuple[str, CheckIssue]] = []
    explicit: dict[str, set[str]] = {}
    since: dict[str, float] = {}
    for target in writes.files | writes.since.keys():
        path = target.resolve()
        root_path = Workspace.enclosing_root(path, fs=fs)
        if root_path is None:
            continue
        root = str(root_path)
        if target in writes.files and path != root_path and path.exists():
            explicit.setdefault(root, set()).add(str(path.relative_to(root_path)))
        if target in writes.since:
            start = writes.since[target]
            since[root] = min(start, since.get(root, start))

    roots: list[str] = []
    unreadable: list[str] = []
    for root in sorted(explicit.keys() | since.keys()):
        present = tuple(explicit.get(root, ()))
        try:
            ws = Workspace.load(root, fs=fs)
        except WorkspaceFormatError:
            unreadable.append(root)
            continue
        roots.append(root)
        scope = _scope(present)
        start = since.get(root)
        if start is not None:
            scope |= workspace_check.changed_scope(ws, start)
        report = workspace_check.check_workspace(ws, errors_only=True, scope=scope)
        for item in report.errors:
            if not _owned(item.rule, item.path, present):
                if start is None:
                    continue
                try:
                    modified = Path(root, _subject(item.rule, item.path)).stat().st_mtime
                except FileNotFoundError:
                    continue
                if modified < start:
                    continue
            found.append((root, CheckIssue.from_violation(item)))
    skipped = (
        f" Not checked, in an older molab format: {', '.join(unreadable)}." if unreadable else ""
    )
    if not roots:
        return Verdict(
            in_workspace=False,
            allowed=True,
            reason="this session wrote nothing in a molab workspace it can read." + skipped
            if unreadable
            else "this session wrote nothing in a molab workspace",
        )
    one = roots[0] if len(roots) == 1 else None
    if not found:
        return Verdict(
            in_workspace=True,
            allowed=True,
            reason="the files this session wrote are legal" + skipped,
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
        reason=f"{len(issues)} error(s) in files this session wrote; fix them before finishing."
        + skipped,
        root=one,
        issues=issues,
    )

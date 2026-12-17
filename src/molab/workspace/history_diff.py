"""What changed between two versions of a workspace, in molab's terms (G14).

``git diff`` lists files; this reads the records those files are and says
what happened to the science: a run added, an attempt that went from
``running`` to ``succeeded``, an asset whose bytes were replaced. The answer
is computed from the records at both versions, never parsed back out of
commit messages, so it holds for any two commits and for the working tree.

Only record files take part: each level's ``index.md``, each attempt's
``execution.json`` and each asset's ``asset.json``. Everything else in a
diff is payload or narrative-free bulk and is left to ``git diff``.
"""

from __future__ import annotations

import json
import subprocess
from dataclasses import dataclass
from pathlib import Path, PurePosixPath
from typing import TYPE_CHECKING, Literal

from molab.frontmatter import split

from .execution_fields import EXECUTION_RECORD_FILENAME

if TYPE_CHECKING:
    from .fs import PathArg

__all__ = ["Change", "HistoryDiffError", "diff_revisions"]

ChangeKind = Literal["workspace", "project", "experiment", "run", "attempt", "asset"]
_LEVEL_KIND: dict[str, ChangeKind] = {
    "workspace.root": "workspace",
    "workspace.project": "project",
    "workspace.experiment": "experiment",
    "workspace.run": "run",
}


class HistoryDiffError(RuntimeError):
    """git could not compare the two versions (an unknown revision, no repository)."""


@dataclass(frozen=True)
class Change:
    """One change to one record between two versions.

    Attributes:
        kind: What the record is.
        change: ``added``, ``removed``, ``replaced`` (an asset's bytes),
            ``status`` (an attempt's), ``changed`` (other fields) or
            ``narrative`` (only the body of an ``index.md``).
        path: The record's workspace-relative path.
        detail: A short human account (``running → succeeded``,
            ``1.2 MiB → 1.4 MiB``, the changed field names).
        before: The relevant value at the first version, when there is one.
        after: The relevant value at the second version, when there is one.
    """

    kind: ChangeKind
    change: str
    path: str
    detail: str = ""
    before: object = None
    after: object = None


def _git(root: Path, *args: str) -> str:
    proc = subprocess.run(["git", *args], cwd=root, capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        raise HistoryDiffError(proc.stderr.strip() or f"git {args[0]} failed")
    return proc.stdout


def _changed_paths(root: Path, first: str, second: str | None) -> list[tuple[str, str]]:
    """``(status letter, path)`` of every changed file; the working tree when *second* is None."""
    revs = [first] if second is None else [first, second]
    out = _git(root, "diff", "--name-status", "--no-renames", *revs, "--")
    changed = [(line[0], line.split("\t", 1)[1]) for line in out.splitlines() if "\t" in line]
    if second is None:
        untracked = _git(root, "ls-files", "--others", "--exclude-standard")
        changed += [("A", path) for path in untracked.splitlines() if path]
    return changed


def _record_kind(path: str) -> str | None:
    name = PurePosixPath(path).name
    if name == "index.md":
        return "index"
    if name == EXECUTION_RECORD_FILENAME and PurePosixPath(path).parent.parent.name == "executions":
        return "execution"
    if name == "asset.json" and PurePosixPath(path).parent.parent.name == "assets":
        return "asset"
    return None


def _read(root: Path, rev: str | None, path: str) -> str | None:
    """The file *path* at *rev* (``None``: the working tree), or ``None`` if absent."""
    if rev is None:
        file = root / path
        return file.read_text(encoding="utf-8") if file.is_file() else None
    proc = subprocess.run(
        ["git", "show", f"{rev}:{path}"], cwd=root, capture_output=True, text=True, check=False
    )
    return proc.stdout if proc.returncode == 0 else None


def _load(kind: str, text: str | None) -> tuple[dict[str, object], str] | None:
    if text is None:
        return None
    try:
        if kind == "index":
            meta, body = split(text)
            return dict(meta), body
        data = json.loads(text)
    except ValueError:
        return None
    return (data, "") if isinstance(data, dict) else None


def _mib(size: object) -> str:
    return f"{size / 2**20:.1f} MiB" if isinstance(size, int) else "?"


def _compare(kind: str, path: str, old: tuple | None, new: tuple | None) -> Change | None:
    side = new if new is not None else old
    if side is None:
        return None
    meta = side[0]
    if kind == "index":
        level = _LEVEL_KIND.get(str(meta.get("type", "")))
        if level is None:
            return None  # an index.md that is not a level record (a document host's)
        label = str(meta.get("name") or meta.get("id") or "")
    elif kind == "execution":
        level, label = "attempt", str(meta.get("id", ""))
    else:
        level, label = "asset", str(meta.get("title", ""))
    if old is None:
        return Change(level, "added", path, label)
    if new is None:
        return Change(level, "removed", path, label)
    before, after = old[0], new[0]
    if kind == "execution" and before.get("status") != after.get("status"):
        return Change(
            level,
            "status",
            path,
            f"{label}: {before.get('status')} → {after.get('status')}",
            before.get("status"),
            after.get("status"),
        )
    if kind == "asset":
        old_content, new_content = before.get("content") or {}, after.get("content") or {}
        if (
            isinstance(old_content, dict)
            and isinstance(new_content, dict)
            and old_content.get("digest") != new_content.get("digest")
        ):
            return Change(
                level,
                "replaced",
                path,
                f"{label}: {_mib(old_content.get('size'))} → {_mib(new_content.get('size'))}",
                old_content.get("digest"),
                new_content.get("digest"),
            )
    fields = sorted(
        key for key in before.keys() | after.keys() if before.get(key) != after.get(key)
    )
    if fields:
        return Change(level, "changed", path, f"{label}: {', '.join(fields)}")
    if old[1] != new[1]:
        return Change(level, "narrative", path, label)
    return None


def diff_revisions(root: PathArg, first: str, second: str | None = None) -> list[Change]:
    """The changes to molab's records from *first* to *second*.

    Args:
        root: The workspace (a git repository).
        first: The earlier revision (anything ``git`` names: a sha, ``HEAD~3``,
            a tag, a branch).
        second: The later revision; ``None`` compares with the working tree,
            including files git does not track yet.

    Returns:
        One :class:`Change` per record that changed, in path order.

    Raises:
        HistoryDiffError: git could not compare the two versions.
    """
    base = Path(str(root))
    changes: list[Change] = []
    for _status, path in sorted(_changed_paths(base, first, second), key=lambda item: item[1]):
        kind = _record_kind(path)
        if kind is None:
            continue
        old = _load(kind, _read(base, first, path))
        new = _load(kind, _read(base, second, path))
        change = _compare(kind, path, old, new)
        if change is not None:
            changes.append(change)
    return changes

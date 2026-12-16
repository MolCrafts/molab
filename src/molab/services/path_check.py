"""``molab check path`` / ``molab check command`` — would one write keep the tree legal?

* :func:`check_path` — would this one write keep the tree legal? It refuses a
  write that molab owns (a record's frontmatter, an attempt's record and
  evidence, machine state) or that adds a new stray, and says which molab
  command does the job instead. An edit to a stray that already exists is
  allowed: that is old debt, not a new mess.
* :func:`check_command` — which files would this shell command write, and
  would each of those writes keep the tree legal? The grammar lives in
  :mod:`molab.services.command_paths`. A command it cannot read is allowed.

Both answer with :class:`~molab.services.workspace_check.Verdict`, the harness
contract; the tree-wide checks stay in :mod:`molab.services.workspace_check`.
"""

from __future__ import annotations

import os
import posixpath
from typing import TYPE_CHECKING, Final

from molab.services.workspace_check import Verdict, _absolute, _root_id, host_extra

if TYPE_CHECKING:
    from molab.workspace.fs import FileSystem

__all__ = ["check_command", "check_path"]


# ── one path────────────────────────────────────────────────────────────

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
    "experiment": "molab experiment create NAME -p {project}",
    "run": "molab runs create -p {project} -e {experiment} --params '{{...}}'",
}


class _PathCheck:
    """One walk down a workspace-relative path, level by level."""

    def __init__(
        self,
        fs: FileSystem,
        root: str,
        parts: list[str],
        exists: bool,
        content: str | None,
        directory: bool = False,
    ) -> None:
        self.fs = fs
        self.directory = directory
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
        return " ".join(["molab workspace record write", *flags, "--from FILE"])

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
        import json

        try:
            stored = json.loads(self.fs.read_text(record))
        except (OSError, ValueError, TypeError, AttributeError):
            return False
        return isinstance(stored, dict) and stored.get("sealed_at") is not None

    def _adopt(self) -> str:
        return self._fill(
            "molab runs adopt {run} -p {project} -e {experiment} --product TASK=PATH "
            "--log FILE --source FILE"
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
        from molab.workspace.entity_record import read_record
        from molab.workspace.errors import WorkspaceFormatError

        try:
            record = read_record(self.fs, here)
        except WorkspaceFormatError:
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
            "The frontmatter of index.md is molab's record; only the body may change.",
            self._index_write(level),
        )

    def _guide(self, here: str) -> Verdict:
        """``AGENTS.md``: the text outside the markers is the user's; the block is molab's."""
        from .agent_guide import managed_block

        if self.content is None:
            return self.allow("AGENTS.md outside its molab block is yours to edit")
        try:
            current = self.fs.read_text(self.fs.join(here, self.parts[-1]))
        except FileNotFoundError:
            current = ""
        if managed_block(self.content) == managed_block(current):
            return self.allow("the molab block of AGENTS.md is unchanged")
        return self.deny(
            "agents.managed",
            "The block between <!-- molab:begin --> and <!-- molab:end --> is rendered by molab; "
            "edit only the text outside it.",
            "molab workspace agents sync",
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

        :func:`~molab.workspace.layout_names.experiment_source_names` with this
        write pending, the names validation holds legal after it.
        """
        from molab.workspace.entity_record import read_record
        from molab.workspace.layout_names import experiment_source_names

        record = read_record(self.fs, experiment)
        canonical = record.canonical if record is not None else {}
        target = self.fs.join(self.root, self.rel)
        return experiment_source_names(
            self.fs, experiment, canonical, pending=(target, self.content)
        )

    def run(self) -> Verdict:
        """Walk the path level by level; the first rule that decides, decides."""
        from molab.knowledge.naming import KNOWLEDGE_CONTAINER
        from molab.workspace.entity_record import INDEX_FILENAME
        from molab.workspace.execution_dirs import OUT, WORK, execution_dir_names
        from molab.workspace.execution_fields import ATTEMPT_FILES, EXECUTION_RECORD_FILENAME
        from molab.workspace.layout_names import HOST_LEVELS, classify_entry
        from molab.workspace.naming import (
            AGENT_GUIDE_FILENAME,
            ASSET_CONTAINER,
            CLAUDE_GUIDE_FILENAME,
            MOLAB_DIR,
            PROJECT_WORK_CONTAINER,
            SCRATCH_CONTAINER,
            WORKFLOW_SCRIPT_FILENAME,
        )

        extra = host_extra()
        level = "workspace"
        for index, name in enumerate(self.parts):
            last = index == len(self.parts) - 1
            here = self.fs.join(self.root, *self.parts[:index]) if index else self.root
            # A directory about to be made (``mkdir``) does not exist yet, so the
            # filesystem cannot say it is one; the caller does.
            is_dir = not last or self.directory or self.fs.is_dir(self.fs.join(here, name))
            if name == MOLAB_DIR or (level == "workspace" and name == ".git"):
                command = "molab history sync" if name == ".git" else "molab check tree"
                return self.deny(
                    "path.machine",
                    f"{name}/ is machine state; molab writes it.",
                    command,
                )
            # Places an agent may write, checked before any name-based refusal:
            # a solver's own meta.json / run.json under out/ or scratch/ is
            # science payload, not a record.
            if level in HOST_LEVELS and last and name == AGENT_GUIDE_FILENAME:
                return self._guide(here)
            if level == "workspace" and (
                name == ".claude" or (last and name in (CLAUDE_GUIDE_FILENAME, ".gitignore"))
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
    path: str | os.PathLike[str],
    op: str = "write",
    content: str | None = None,
    *,
    directory: bool = False,
) -> Verdict:
    """Would writing *content* to *path* keep the workspace legal? Reads only.

    Args:
        path: The file the agent is about to write or edit.
        op: ``write`` or ``edit``; the rules are the same, the word is kept
            for the record.
        content: The file's full content after the change, or ``None`` when
            the caller cannot know it.
        directory: *path* is a directory about to be made (``mkdir``), so it is
            judged as a directory even before it exists.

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
    walk = _PathCheck(fs, str(root), rel.split("/"), fs.exists(target), content, directory)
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
    from molab.services.command_paths import destinations, directory_destinations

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
    made_dirs = set(directory_destinations(command, directory) or ())
    refused: Verdict | None = None
    for path in found:
        verdict = check_path(path, "write", directory=path in made_dirs)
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

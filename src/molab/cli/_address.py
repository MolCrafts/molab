"""How a command names what it acts on: one spelling for every command.

* A **project** is ``-p/--project`` (its name, directory name or id).
* An **experiment** is ``-e/--experiment``. With ``-p`` it is looked up in
  that project; without, in every project, and it must be unique.
* A **run** is one positional ``RUN``: its id, its ``molab:`` reference, its
  directory (as a path from the current directory), or its directory name
  when one experiment holds it. A run id is unique in the workspace, so a
  run never needs its project and experiment; ``-e`` narrows a directory
  name that several experiments hold.

A miss exits 1 with ``Error:`` on stderr and the names that do exist, so an
agent can correct itself without another lookup.
"""

from __future__ import annotations

from pathlib import Path
from typing import TYPE_CHECKING, Annotated

import typer

from molab.cli._out import fail

if TYPE_CHECKING:
    from molab.workspace import Experiment, Project, Run, Workspace

__all__ = [
    "ExperimentOption",
    "ProjectOption",
    "RunArgument",
    "RunLookupError",
    "experiment_of",
    "find_run",
    "open_ws",
    "project_of",
    "rel_path",
    "run_in",
    "run_of",
]

ProjectOption = Annotated[
    str | None, typer.Option("--project", "-p", help="Project: name, directory or id.")
]
ExperimentOption = Annotated[
    str | None,
    typer.Option("--experiment", "-e", help="Experiment: name, directory or id."),
]
RunArgument = Annotated[
    str, typer.Argument(help="Run: its id, molab: reference, or directory.", show_default=False)
]


def open_ws(target_spec: str) -> Workspace:
    """Open the workspace *target_spec* names (local, ``cluster:path`` or ``@target``)."""
    from molab.cli._target import open_workspace

    try:
        _target, _fs, ws = open_workspace(target_spec, prefetch=True)
    except FileNotFoundError as exc:
        fail(str(exc), hint="Run `molab init` to create one.")
    return ws


def rel_path(ws: Workspace, path: object) -> str:
    """*path* relative to the workspace root, as ``--json`` prints every path."""
    try:
        return Path(str(path)).relative_to(Path(str(ws.root))).as_posix()
    except ValueError:
        return str(path)


def _names(folders: list) -> str:
    return ", ".join(sorted(f.name for f in folders)) or "none"


def project_of(ws: Workspace, spec: str) -> Project:
    """The project *spec* names."""
    from molab.workspace import ProjectNotFoundError

    try:
        return ws.get_project(spec)
    except ProjectNotFoundError:
        fail(f"no project {spec!r}", hint=f"Projects: {_names(ws.list_projects())}")


def experiment_of(ws: Workspace, project: str | None, experiment: str) -> Experiment:
    """The experiment *experiment* names, in *project* or, without it, in any project."""
    from molab.workspace import ExperimentNotFoundError

    owners = [project_of(ws, project)] if project is not None else ws.list_projects()
    found = []
    for owner in owners:
        try:
            found.append(owner.get_experiment(experiment))
        except ExperimentNotFoundError:
            continue
    if len(found) != 1:
        _experiment_miss(experiment, owners, found, scoped=project is not None)
    return found[0]


def _experiment_miss(experiment: str, owners: list, found: list, *, scoped: bool) -> None:
    if found:
        names = ", ".join(sorted(e.project.name for e in found))
        fail(
            f"experiment {experiment!r} is in more than one project ({names})",
            hint="Name the project with -p.",
        )
    if scoped:
        fail(
            f"no experiment {experiment!r} in project {owners[0].name!r}",
            hint=f"Experiments: {_names(owners[0].list_experiments())}",
        )
    fail(f"no experiment {experiment!r} in any project")


_RUN_HINT = "A run is named by its id (`molab runs list`), ref or directory."


class RunLookupError(LookupError):
    """*spec* names no run, or more than one."""


def run_of(ws: Workspace, spec: str) -> Run:
    """The run *spec* names: an id, a ``molab:`` reference, a run directory or its name."""
    try:
        return find_run(ws, spec)
    except RunLookupError as exc:
        fail(str(exc), hint=_RUN_HINT)


def run_in(ws: Workspace, spec: str, project: str | None, experiment: str | None) -> Run:
    """:func:`run_of`, with a directory name looked up in ``-e`` when it is given."""
    if experiment is None:
        return run_of(ws, spec)
    from molab.workspace import RunNotFoundError

    owner = experiment_of(ws, project, experiment)
    try:
        return owner.get_run(spec)
    except RunNotFoundError:
        pass
    found = run_of(ws, spec)
    if found.experiment.id != owner.id:
        fail(f"run {spec!r} is not in experiment {owner.name!r}", hint=_RUN_HINT)
    return found


def find_run(ws: Workspace, spec: str) -> Run:
    """The run *spec* names, as :func:`run_of` resolves it, without exiting.

    A bare word is a run id first and, when no run has that id, the name of
    a run directory (``seed=1``) that exactly one experiment holds.

    Raises:
        RunLookupError: Nothing, or more than one run, matches.
    """
    from molab.workspace import Run
    from molab.workspace.errors import (
        AmbiguousRefError,
        RefNotFoundError,
        WorkspaceFormatError,
    )
    from molab.workspace.refs import InvalidRefError, qualify_run_id

    bare = not spec.startswith("molab:") and _is_bare(spec)
    try:
        if spec.startswith("molab:"):
            found = ws.find(spec)
        else:
            found = ws.find(qualify_run_id(ws, _run_id_of_directory(ws, spec) or spec))
    except RefNotFoundError as exc:
        if not bare:
            raise RunLookupError(str(exc)) from None
        found = _run_by_directory_name(ws, spec, exc)
    except (AmbiguousRefError, InvalidRefError, WorkspaceFormatError) as exc:
        raise RunLookupError(str(exc)) from None
    if not isinstance(found, Run):
        raise RunLookupError(f"{spec!r} is a {type(found).__name__.lower()}, not a run")
    return found


def _is_bare(spec: str) -> bool:
    return "/" not in spec and not Path(spec).is_absolute() and spec not in (".", "..")


def _run_by_directory_name(ws: Workspace, name: str, miss: Exception) -> Run:
    """The one run whose directory is *name*, in any experiment."""
    from molab.workspace import Run
    from molab.workspace.entity_record import ENTITY_FILENAME

    fs = ws.fs
    found: list[Run] = []
    for project in ws.list_projects():
        for experiment in project.list_experiments():
            directory = Run.child_dir(experiment, name)
            if fs.is_file(fs.join(str(directory), ENTITY_FILENAME)):
                found.append(experiment.get_run(name))
    if not found:
        raise RunLookupError(str(miss)) from None
    if len(found) > 1:
        where = ", ".join(sorted(rel_path(ws, run.resolve()) for run in found))
        raise RunLookupError(
            f"run directory {name!r} is in more than one experiment ({where}); "
            "name the experiment with -e, or give the run's id or path"
        )
    return found[0]


def _run_id_of_directory(ws: Workspace, spec: str) -> str | None:
    """The id in a run directory's record, when *spec* is a path to one.

    The path is taken from the current directory and, failing that, from the
    workspace root: the form ``--json`` prints.
    """
    if _is_bare(spec):
        return (
            None  # a bare word is an id or a run's name, even if a directory of that name is here
        )
    from molab.fs import FileSystem, LocalFS
    from molab.workspace.entity_record import read_canonical, read_type

    candidates: list[tuple[FileSystem, str]] = [(LocalFS(), spec)]
    if not Path(spec).is_absolute():
        candidates.append((ws.fs, ws.fs.join(str(ws.root), spec)))
    for fs, path in candidates:
        if not fs.is_file(fs.join(path, "index.md")):
            continue
        if read_type(fs, path) != "workspace.run":
            raise RunLookupError(f"{spec} is not a run directory")
        record = read_canonical(fs, path) or {}
        run_id = record.get("id")
        return str(run_id) if run_id else None
    return None

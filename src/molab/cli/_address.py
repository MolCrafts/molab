"""How a command names what it acts on: one spelling for every command.

* A **project** is ``-p/--project`` (its name, directory name or id).
* An **experiment** is ``-e/--experiment``. With ``-p`` it is looked up in
  that project; without, in every project, and it must be unique.
* A **run** is one positional ``RUN``: its id, its ``molab:`` reference, or
  its directory (as a path from the current directory). A run id is
  unique in the workspace, so a run never needs its project and experiment.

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
    "experiment_of",
    "open_ws",
    "project_of",
    "rel_path",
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


def run_of(ws: Workspace, spec: str) -> Run:
    """The run *spec* names: an id, a ``molab:`` reference or a run directory."""
    from molab.workspace import Run
    from molab.workspace.errors import (
        AmbiguousRefError,
        RefNotFoundError,
        WorkspaceFormatError,
    )
    from molab.workspace.refs import InvalidRefError, qualify_run_id

    try:
        if spec.startswith("molab:"):
            found = ws.find(spec)
        else:
            found = ws.find(qualify_run_id(ws, _run_id_of_directory(spec) or spec))
    except (AmbiguousRefError, InvalidRefError, RefNotFoundError, WorkspaceFormatError) as exc:
        fail(str(exc), hint="A run is named by its id (`molab runs list`), ref or directory.")
    if not isinstance(found, Run):
        fail(f"{spec!r} is a {type(found).__name__.lower()}, not a run")
    return found


def _run_id_of_directory(spec: str) -> str | None:
    """The id in a run directory's record, when *spec* is a path to one."""
    path = Path(spec)
    if "/" not in spec and not path.is_absolute() and spec not in (".", ".."):
        return None  # a bare word is an id, even if a directory of that name is here
    if not (path / "index.md").is_file():
        return None
    from molab.fs import LocalFS
    from molab.workspace.entity_record import read_canonical, read_type

    fs = LocalFS()
    if read_type(fs, path) != "workspace.run":
        fail(f"{spec} is not a run directory")
    record = read_canonical(fs, path) or {}
    run_id = record.get("id")
    return str(run_id) if run_id else None

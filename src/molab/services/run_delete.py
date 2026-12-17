"""Delete one run — the one path ``molab runs delete`` takes.

The workspace core (:func:`molab.workspace.lifecycle_ops.delete_run`) refuses
a run with an active attempt, and a run with registered products unless they
go too. This layer adds what the workspace cannot see: a knowledge document
that cites the run, or one of the products that would go with it, refuses the
delete, as ``molab asset delete`` refuses a cited asset. A document hosted
under the run itself goes with the run and is no citation.

It composes ``knowledge`` (the citation scan) with ``workspace``, so it lives
in the service layer above both.
"""

from __future__ import annotations

import posixpath
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from molab.workspace import Run, Workspace
    from molab.workspace.domain import Asset
    from molab.workspace.history import AgentRef
    from molab.workspace.lifecycle_ops import DeletedRun

__all__ = ["RunCitedError", "delete_run", "plan_run_delete", "run_citations"]


class RunCitedError(RuntimeError):
    """The run, or a product that would go with it, is still cited."""

    def __init__(self, run_name: str, citations: tuple[str, ...]) -> None:
        listed = "; ".join(citations)
        super().__init__(f"run {run_name} is still cited by {listed}")
        self.run_name = run_name
        self.citations = citations


def _relative(ws: Workspace, path: str) -> str:
    return posixpath.relpath(posixpath.normpath(str(path)), posixpath.normpath(str(ws.root)))


def _inside(path: str, directory: str) -> bool:
    return posixpath.normpath(path).startswith(posixpath.normpath(directory) + "/")


def run_citations(
    ws: Workspace, run: Run, products: tuple[tuple[str, Asset], ...] = ()
) -> tuple[str, ...]:
    """Every place outside *run* that cites it or one of *products*, workspace-relative."""
    from molab.knowledge import Knowledge

    run_dir = str(run.resolve())
    names = (run.id, *(asset.id for _slot, asset in products))
    found: list[str] = []
    for item in Knowledge(ws.root, fs=ws.fs).walk():
        path = str(item.path)
        if _inside(path, run_dir):
            continue
        text = ws.fs.read_text(path)
        if any(name in text for name in names):
            found.append(f"document {_relative(ws, path)}")
    if products:
        ids = {asset.id for _slot, asset in products}
        for project in ws.list_projects():
            for experiment in project.list_experiments():
                for other in experiment.list_runs():
                    if other.id != run.id and ids & set(other.inputs):
                        found.append(f"run {_relative(ws, str(other.resolve()))} (input)")
    return tuple(found)


def plan_run_delete(
    ws: Workspace, run: Run, *, with_assets: bool = False
) -> tuple[tuple[str, Asset], ...]:
    """Refuse a delete of *run* that would lose something; return the products that go with it.

    Raises:
        RunDeleteRefusedError: An attempt is active, or the run has products
            and *with_assets* is false.
        AttemptNotHomeError: An attempt is still away on a compute target.
        RunCitedError: A knowledge document cites the run, or a document or
            another run cites a product that would go with it.
    """
    from molab.workspace.lifecycle_ops import check_run_delete

    products = check_run_delete(run, with_assets=with_assets)
    citations = run_citations(ws, run, products)
    if citations:
        raise RunCitedError(run._name, citations)
    return products


def delete_run(
    ws: Workspace, run: Run, *, with_assets: bool = False, agent: AgentRef | None = None
) -> DeletedRun:
    """Delete *run* unless something would be lost; one ``RunDeleted`` history commit.

    Raises:
        RunDeleteRefusedError: See :func:`plan_run_delete`; nothing is removed.
        AttemptNotHomeError: See :func:`plan_run_delete`; nothing is removed.
        RunCitedError: See :func:`plan_run_delete`; nothing is removed.
    """
    from molab.workspace import lifecycle_ops

    plan_run_delete(ws, run, with_assets=with_assets)
    return lifecycle_ops.delete_run(run, with_assets=with_assets, agent=agent)

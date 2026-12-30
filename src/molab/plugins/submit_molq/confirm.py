"""One attempt, one job: a submission whose answer was lost is asked for again, never repeated.

SSH can drop while the scheduler takes a job. molq then cannot say whether the
job exists. Each submission therefore carries a key of its own, and the request
is kept in the attempt's ``jobs/`` until the job's id is recorded. Sending the
same request with the same key makes molq look for the job the first one made;
it never submits a second (molq's ``request_key``).
"""

from __future__ import annotations

import json
import time
from typing import TYPE_CHECKING, Any
from uuid import uuid4

from molab.workspace.execution_dirs import JOBS
from molab.workspace.file_store import FileStore

if TYPE_CHECKING:
    from molq import JobSpec, Molq

    from molab.workspace.domain import Execution
    from molab.workspace.run import Run

SUBMISSION_FILE = f"{JOBS.name}/submission.json"
"""The request of a submission whose job id is not recorded yet."""
ABANDONED_AFTER = 600.0
"""Seconds a submission may take before the process that made it counts as gone."""
SUBMISSION_OUTCOME = "submission_outcome"
"""``executor`` key: ``"unknown"`` while molq cannot say whether the job exists."""


def submit_once(
    client: Molq, mol_run: Run, execution_id: str, *, cluster: str, spec: JobSpec, project_root: str
) -> Any:  # noqa: ANN401 — a molq ``Job``; molq ships no protocol for it
    """Submit an attempt's job under a new key, keeping the request for :func:`ask_again`."""
    request = {
        "cluster": cluster,
        "spec": spec.to_wire(),
        "project_root": project_root,
        "request_key": uuid4().hex,
    }
    store = FileStore(
        mol_run.execution_dir(execution_id), fs=mol_run.experiment.project.workspace.fs
    )
    store.put(SUBMISSION_FILE, json.dumps(request).encode())
    return client.cluster(cluster).submit(
        spec, project_root=project_root, request_key=request["request_key"]
    )


def ask_again(client: Molq, mol_run: Run, execution_id: str) -> dict[str, Any] | None:
    """The job an unconfirmed submission made; ``None`` when no request is kept.

    Raises:
        MolqError: The scheduler refused the job (``outcome`` is
            ``not_applied``), or molq still cannot say (``unknown``).
    """
    fs = mol_run.experiment.project.workspace.fs
    path = _path(mol_run, execution_id)
    if not fs.exists(path):
        return None
    return dict(client.rpc("jobs.submit", **json.loads(fs.read_text(path)))["ref"])


def submission_unconfirmed(record: Execution) -> bool:
    """Whether molq could not say if this open attempt's job exists."""
    executor = record.executor
    return (
        not record.sealed
        and executor.get(SUBMISSION_OUTCOME) == "unknown"
        and not executor.get("job_id")
    )


def abandoned(mol_run: Run, execution_id: str) -> bool:
    """Whether a submission was cut off with its process: its request is kept, and old."""
    fs = mol_run.experiment.project.workspace.fs
    path = _path(mol_run, execution_id)
    return fs.exists(path) and time.time() - fs.stat(path).mtime > ABANDONED_AFTER


def forget(mol_run: Run, execution_id: str) -> None:
    """Drop the kept request: the job's id is recorded, or there is no job."""
    fs = mol_run.experiment.project.workspace.fs
    path = _path(mol_run, execution_id)
    if fs.exists(path):
        fs.rm(path)


def _path(mol_run: Run, execution_id: str) -> str:
    return f"{mol_run.execution_dir(execution_id)}/{SUBMISSION_FILE}"

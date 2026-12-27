"""Compute-target routes: what a target's jobs ask for can be changed later."""

from __future__ import annotations

from collections.abc import Callable
from pathlib import Path

from fastapi.testclient import TestClient

from molab.workspace import Workspace

ServedFactory = Callable[..., TestClient]

_HPC = {"name": "hpc", "scratchRoot": "/scratch", "registryId": "reg", "clusterId": "c1"}


def _workspace(tmp_path: Path) -> Workspace:
    ws = Workspace(tmp_path / "ws", name="lab")
    ws.materialize()
    return ws


def test_the_options_of_a_targets_jobs_are_kept_and_replaced(
    tmp_path: Path, served: ServedFactory
) -> None:
    ws = _workspace(tmp_path)
    client = served(ws)
    first = client.post("/api/targets", json={**_HPC, "job": {"time": "2h", "partition": "cpu"}})
    changed = client.put("/api/targets/hpc", json={**_HPC, "job": {"time": "12h"}})

    assert (first.status_code, changed.status_code) == (201, 200)
    kept = Workspace.load(ws.root).get_target("hpc").job
    assert (kept.time, kept.partition) == ("12h", None)


def test_a_change_that_cannot_be_kept_changes_nothing(
    tmp_path: Path, served: ServedFactory
) -> None:
    ws = _workspace(tmp_path)
    client = served(ws)
    client.post("/api/targets", json={**_HPC, "job": {"time": "2h"}})

    unreadable = client.put("/api/targets/hpc", json={**_HPC, "job": {"time": "half a day"}})
    renamed = client.put("/api/targets/hpc", json={**_HPC, "name": "other"})
    unknown = client.put("/api/targets/other", json={**_HPC, "name": "other"})

    assert (unreadable.status_code, renamed.status_code, unknown.status_code) == (422, 422, 404)
    assert Workspace.load(ws.root).get_target("hpc").job.time == "2h"

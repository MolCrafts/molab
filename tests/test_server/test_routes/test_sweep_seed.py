"""POST …/experiments/{id}/sweep seeds a grid and does not dispatch it."""

from __future__ import annotations

from pathlib import Path

from molab.workspace import Experiment, Workspace


def _experiment(tmp_path: Path) -> tuple[Workspace, Experiment, str]:
    ws = Workspace(tmp_path / "ws", name="lab")
    ws.materialize()
    experiment = ws.add_project("p").add_experiment("e")
    url = f"/api/projects/{experiment.project.id}/experiments/{experiment.id}/sweep"
    return ws, experiment, url


def test_sweep_seed_is_idempotent(tmp_path: Path, served) -> None:
    ws, experiment, url = _experiment(tmp_path)
    body = {"axes": {"lr": [0.1, 0.2], "batch": [16, 32]}}

    with served(ws) as client:
        first = client.post(url, json=body)
        second = client.post(url, json=body)

    assert first.status_code == 200, first.text
    assert first.json()["cells"] == 4
    assert first.json()["skipped"] == 0
    assert len(first.json()["created"]) == 4
    assert second.status_code == 200, second.text
    assert second.json()["created"] == []
    assert second.json()["skipped"] == 4
    assert len(experiment.list_runs()) == 4


def test_sweep_seed_rejects_an_empty_axis(tmp_path: Path, served) -> None:
    ws, experiment, url = _experiment(tmp_path)

    with served(ws, raise_server_exceptions=False) as client:
        response = client.post(url, json={"axes": {"lr": []}})

    assert response.status_code == 422
    assert experiment.list_runs() == []

"""A running attempt's files are read fresh through a pinned remote mirror.

A monitor appends to ``metrics.mlp.jsonl`` while the attempt runs; the web UI
polls the text route. A pin taken on the first read must not answer the next
one while the attempt is live, or the charts freeze.
"""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from molq import Molq

from molab.server.app import create_app
from molab.server.dependencies import get_workspace
from molab.workspace import Workspace
from molab.workspace.fs_cached import CachedRemoteFS
from molab.workspace.fs_remote import RemoteFS

pytestmark = pytest.mark.integration

LINE_1 = '{"t":"scalar","k":"train/loss","s":1,"v":1.0}\n'
LINE_2 = '{"t":"scalar","k":"train/loss","s":2,"v":0.5}\n'


@pytest.fixture
def live_attempt(tmp_path, monkeypatch):
    root = tmp_path / "remote"
    local = Workspace(root)
    local.materialize()
    exp = local.add_project("p").add_experiment("e")
    run = exp.add_run(params={"x": 1})
    with Molq(registry=tmp_path / "registry.db") as molq:
        cluster = molq.clusters.register(name="files", scheduler="shell")
        inner = RemoteFS(molq, cluster.name, str(root))
        fs = CachedRemoteFS(inner, mirror_root=tmp_path / "mirror")
        remote = Workspace(str(root), fs=fs)
        monkeypatch.setattr("molab.workspace.connection.get_client", lambda _registry=None: molq)
        app = create_app(serve_static=False)
        app.dependency_overrides[get_workspace] = lambda: remote
        with run.start() as ctx, TestClient(app) as client:
            metrics = ctx.execution_dir / "metrics.mlp.jsonl"
            yield client, exp, run, ctx, metrics


def _url(exp, run, execution_id: str) -> str:
    return (
        f"/api/projects/{exp.project.id}/experiments/{exp.id}/runs/{run.id}"
        f"/executions/{execution_id}/file/text"
    )


def test_a_live_attempt_file_is_never_served_from_the_pin(live_attempt) -> None:
    client, exp, run, ctx, metrics = live_attempt
    metrics.write_text(LINE_1)
    url = _url(exp, run, ctx.id)

    first = client.get(url, params={"path": "metrics.mlp.jsonl"})
    assert first.status_code == 200, first.text
    assert first.json()["content"] == LINE_1

    with metrics.open("a") as handle:
        handle.write(LINE_2)
    second = client.get(url, params={"path": "metrics.mlp.jsonl"})
    assert second.status_code == 200, second.text
    assert second.json()["content"] == LINE_1 + LINE_2
    assert second.json()["size"] == len(LINE_1 + LINE_2)

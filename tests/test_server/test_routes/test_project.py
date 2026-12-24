"""Project asset routes: list, get, import, and download via payload_path."""

from __future__ import annotations

import shutil
from pathlib import Path

HELLO = b"hello\n"


def _project_of(exp):
    return exp.project


class TestGetProject:
    def test_found_and_unknown(self, served, fresh_run) -> None:
        ws, exp, _run = fresh_run
        project = _project_of(exp)
        with served(ws) as client:
            found = client.get(f"/api/projects/{project.id}")
            missing = client.get("/api/projects/missing")
        assert found.status_code == 200, found.text
        assert (found.json()["id"], found.json()["experimentCount"]) == (project.id, 1)
        assert missing.status_code == 404, missing.text
        error = missing.json()["error"]
        assert error["code"] == "NOT_FOUND"
        assert error["details"] == {"resource": "Project", "identifier": "missing"}


class TestListAndGetProjectAssets:
    def test_lists_and_gets_an_imported_asset(self, served, fresh_run, tmp_path: Path) -> None:
        ws, exp, _run = fresh_run
        project = _project_of(exp)
        src = tmp_path / "hello.txt"
        src.write_bytes(HELLO)
        asset = project.assets.import_asset("raw", src)
        with served(ws) as client:
            listed = client.get(f"/api/projects/{project.id}/assets")
            got = client.get(f"/api/projects/{project.id}/assets/{asset.id}")
        assert listed.status_code == 200, listed.text
        assert any(item["id"] == asset.id and item["title"] == "raw" for item in listed.json())
        assert got.status_code == 200, got.text
        assert got.json()["title"] == "raw"

    def test_lists_what_its_experiments_registered_newest_first(
        self, served, fresh_run, tmp_path: Path
    ) -> None:
        ws, exp, run = fresh_run
        project = _project_of(exp)
        src = tmp_path / "hello.txt"
        src.write_bytes(HELLO)
        imported = project.assets.import_asset("raw", src)
        with run.start() as ctx:
            produced = ctx.register(b"produced", title="hello.txt")
        with served(ws) as client:
            listed = client.get(f"/api/projects/{project.id}/assets").json()
        assert [item["id"] for item in listed] == [produced.id, imported.id]
        assert listed[0]["runId"] == run.id


class TestDownloadProjectAsset:
    def test_imported_asset_returns_hello(self, served, fresh_run, tmp_path: Path) -> None:
        ws, exp, _run = fresh_run
        project = _project_of(exp)
        src = tmp_path / "hello.txt"
        src.write_bytes(HELLO)
        copied = project.assets.import_asset("raw", src)
        with served(ws) as client:
            copied_body = client.get(f"/api/projects/{project.id}/assets/{copied.id}/download")
        assert copied_body.status_code == 200, copied_body.text
        assert copied_body.content == HELLO

    def test_unknown_asset_is_404(self, served, fresh_run) -> None:
        ws, exp, _run = fresh_run
        project = _project_of(exp)
        with served(ws) as client:
            response = client.get(f"/api/projects/{project.id}/assets/missing/download")
        assert response.status_code == 404

    def test_duplicated_experiment_id_is_not_downloaded(self, served, fresh_run) -> None:
        ws, exp, run = fresh_run
        with run.start() as ctx:
            asset = ctx.register(HELLO, title="hello.txt")
        other = ws.add_project("other")
        src = Path(exp.experiment_dir)
        dest = Path(other.project_dir) / "experiments" / src.name
        shutil.copytree(src, dest)
        with served(ws, raise_server_exceptions=False) as client:
            response = client.get(
                f"/api/projects/{exp.project.id}/experiments/{exp.id}/runs/{run.id}"
                f"/executions/e01/assets/{asset.id}/content"
            )
        assert response.status_code == 404, response.text
        assert "more than one scope" in response.text


class TestLegacyProjectAsset:
    def test_unmigrated_record_is_409(self, served, fresh_run, tmp_path: Path) -> None:
        from tests.support.legacy_assets import LEGACY_ID, write_legacy_data_asset

        ws, exp, _run = fresh_run
        project = _project_of(exp)
        write_legacy_data_asset(
            Path(project.project_dir),
            asset_id=LEGACY_ID,
            name="legacy-data",
            scope_kind="project",
            scope_ids=(project.id,),
            action="copy",
            payload=HELLO,
            source_path="/data/hello.bin",
        )
        with served(ws, raise_server_exceptions=False) as client:
            listed = client.get(f"/api/projects/{project.id}/assets")
            got = client.get(f"/api/projects/{project.id}/assets/{LEGACY_ID}")
            downloaded = client.get(f"/api/projects/{project.id}/assets/{LEGACY_ID}/download")
        assert listed.status_code == 409, listed.text
        assert got.status_code == 409, got.text
        assert downloaded.status_code == 409, downloaded.text
        assert listed.json()["error"]["code"] == "WORKSPACE_FORMAT"
        assert got.json()["error"]["code"] == "WORKSPACE_FORMAT"
        assert downloaded.json()["error"]["code"] == "WORKSPACE_FORMAT"
        assert "molab migrate" not in listed.json()["error"]["message"]


def test_asset_download_reads_bounded_ranges(served, fresh_run, tmp_path, monkeypatch):
    ws, exp, run = fresh_run
    project_payload = b"\xff\x00" * 400000
    produced_payload = b"\x00\xff" * 400000
    source = tmp_path / "binary.dat"
    source.write_bytes(project_payload)
    asset = exp.project.assets.import_asset("binary", source)
    with run.start() as ctx:
        produced = ctx.register(produced_payload, title="binary.dat")
    ranges = []
    original = ws.fs.read_range

    def bounded(path, offset, length):
        assert length <= 262144
        ranges.append(length)
        return original(path, offset, length)

    monkeypatch.setattr(type(ws.fs), "read_range", staticmethod(bounded))
    with served(ws) as client:
        urls = [
            (
                f"/api/projects/{exp.project.id}/assets/{asset.id}/download",
                project_payload,
            ),
            (
                f"/api/projects/{exp.project.id}/experiments/{exp.id}/runs/{run.id}"
                f"/executions/e01/assets/{produced.id}/content",
                produced_payload,
            ),
        ]
        for url, payload in urls:
            response = client.get(url)
            assert response.status_code == 200, response.text
            assert response.content == payload
    assert len(ranges) >= 8


class TestImportProjectAsset:
    """``POST /projects/{p}/assets`` — the HTTP twin of ``molab asset import``."""

    def test_registers_a_workspace_file(self, served, tmp_path) -> None:
        from molab.workspace import Workspace

        ws = Workspace(tmp_path / "lab", name="lab")
        ws.materialize()
        project = ws.add_project("p")
        (tmp_path / "lab" / "pbix-br.pdb").write_text("ATOM\n")
        with served(ws) as client:
            created = client.post(
                f"/api/projects/{project.id}/assets",
                json={"name": "pbix-br", "path": "pbix-br.pdb"},
            )
        assert created.status_code == 201, created.text
        body = created.json()
        assert body["title"] == "pbix-br"
        assert body["ref"].startswith("molab:asset/")
        assert body["digest"].startswith("sha256:")
        assert body["file"].endswith("payload.pdb")
        assert body["originKind"] == "import"
        assert body["uri"].endswith("pbix-br.pdb")
        assert "mediaType" in body

    def test_refuses_a_path_outside_the_served_directory(self, served, tmp_path) -> None:
        from molab.workspace import Workspace

        ws = Workspace(tmp_path / "lab", name="lab")
        ws.materialize()
        project = ws.add_project("p")
        (tmp_path / "outside.txt").write_text("x")
        with served(ws) as client:
            response = client.post(
                f"/api/projects/{project.id}/assets", json={"name": "x", "path": "../outside.txt"}
            )
        assert response.status_code == 422, response.text


def test_external_project_asset(served, fresh_run, tmp_path: Path) -> None:
    ws, exp, _run = fresh_run
    path = tmp_path / "external"
    path.write_bytes(HELLO)
    url = f"/api/projects/{exp.project.id}/assets"
    with served(ws) as client:
        assert (
            client.post(f"{url}/link", json={"name": "raw", "path": "relative"}).status_code == 422
        )
        response = client.post(f"{url}/link", json={"name": "raw", "path": str(path)})
        assert response.status_code == 201, response.text
        asset = response.json()
        assert asset["location"] == str(path) and asset["drift"] == "ok"
        assert asset["originKind"] == "external" and asset["file"] is None
        for base in (url, "/api/assets"):
            assert client.get(f"{base}/{asset['id']}/download").content == HELLO
        catalog = client.get("/api/catalog/by-path", params={"path": str(path)})
        assert catalog.json()["assetId"] == asset["id"]
        path.unlink()
        for base in (url, "/api/assets"):
            assert client.get(f"{base}/{asset['id']}").json()["drift"] == "missing"
            failure = client.get(f"{base}/{asset['id']}/download")
            assert failure.status_code == 409 and str(path) in failure.text


class TestProjectReaders:
    """``/projects/{id}/readers``: the same core as ``molab project readers``."""

    def test_add_list_test_remove(self, served, fresh_run) -> None:
        from tests.test_plugins.test_metrics_ingest.test_project_readers import READER

        ws, exp, run = fresh_run
        with run.start() as ctx:
            task = ctx.task_workdir("train")
            task.mkdir(parents=True, exist_ok=True)
            (task / "train.log").write_text("# train\n0 2.0\n", encoding="utf-8")
            ctx.mark_succeeded()
        project = _project_of(exp)
        readers = Path(str(project.path)) / "work" / "readers"
        readers.mkdir(parents=True)
        (readers / "train_log.py").write_text(READER, encoding="utf-8")
        base = f"/api/projects/{project.id}/readers"
        body = {
            "name": "train",
            "source": "work/readers/train_log.py:TrainLogReader",
            "patterns": ["**/train.log"],
        }

        with served(ws) as client:
            dry = client.post(f"{base}/test", json=body)
            before = client.get(base)
            added = client.post(base, json=body)
            twice = client.post(base, json=body)
            listed = client.get(base)
            tried = client.post(f"{base}/train/test")
            unknown = client.post(f"{base}/nope/test")
            removed = client.delete(f"{base}/train")
            gone = client.delete(f"{base}/train")

        assert dry.json()["read"] == 1, dry.text
        assert "train" not in {row["name"] for row in before.json()["readers"]}
        assert added.status_code == 201, added.text
        assert (added.json()["format"], added.json()["matched"]) == ("train_log", 1)
        assert twice.status_code == 422
        rows = {row["name"]: row for row in listed.json()["readers"]}
        assert rows["train"]["kind"] == "project"
        assert tried.json()["series"] == ["loss"]
        assert tried.json()["read"] == 1
        assert unknown.status_code == 404
        assert removed.status_code == 204
        assert gone.status_code == 404


class TestProjectMetricsViews:
    """``/projects/{id}/metrics-views``: the views live in ``config.metrics_views``."""

    def test_put_list_and_refuse_duplicates(self, served, fresh_run) -> None:
        ws, exp, _run = fresh_run
        project = _project_of(exp)
        base = f"/api/projects/{project.id}/metrics-views"
        view = {
            "name": "PEO size scan",
            "rowsBy": "system",
            "experiments": ["peo-gen0"],
            "overlay": {"metric": "eval/F_RMSE", "unit": "meV/Å"},
            "panels": [
                {
                    "metric": "rho",
                    "title": "density",
                    "unit": "g/cm³",
                    "source": "teacher-md",
                    "xTitle": "time (ps)",
                    "xPerStep": 0.001,
                },
                {"metric": "F_RMSE", "title": "F RMSE", "source": "train-monitor"},
            ],
            "sharedX": False,
            "planned": ["peo_dp25_n10"],
        }
        with served(ws) as client:
            empty = client.get(base)
            put = client.put(base, json={"views": [view]})
            listed = client.get(base)
            dup = client.put(base, json={"views": [view, view]})
            cleared = client.put(base, json={"views": []})

        assert empty.json() == {"views": []}
        assert put.status_code == 200, put.text
        assert listed.json()["views"][0]["panels"][1]["title"] == "F RMSE"
        assert listed.json()["views"][0]["planned"] == ["peo_dp25_n10"]
        assert listed.json()["views"][0]["panels"][0]["xPerStep"] == 0.001
        assert listed.json()["views"][0]["overlay"]["unit"] == "meV/Å"
        assert dup.status_code == 422
        assert cleared.json() == {"views": []}
        assert "metrics_views" not in ws.get_project(project.id).config

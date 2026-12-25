"""``/api/workspace/context`` consumes the services knowledge projection."""

from __future__ import annotations

import inspect
from pathlib import Path

from molab.knowledge import Note
from molab.server.routes import workspace as workspace_routes
from molab.workspace import Workspace

_IDEA_GOLDEN = {"path": "knowledges/idea.md", "cls": "Note", "title": "Idea"}


def _workspace(tmp_path: Path) -> Workspace:
    ws = Workspace(tmp_path / "ws", name="lab")
    ws.materialize()
    return ws


def _workspace_files(ws: Workspace) -> set[str]:
    """Every workspace file, git internals excluded (they are not user writes)."""
    root = Path(str(ws.root))
    return {
        p.relative_to(root).as_posix()
        for p in root.rglob("*")
        if p.is_file() and ".git/" not in p.relative_to(root).as_posix()
    }


class TestContextConsumesProjection:
    def test_consumes_services_projection(self) -> None:
        src = inspect.getsource(workspace_routes.get_workspace_context)
        assert "context_with_knowledge" in src
        assert "molab.services.knowledge_context" in src
        module_src = inspect.getsource(workspace_routes)
        assert "_knowledge_refs" not in module_src
        assert "model_copy" not in module_src
        assert not hasattr(workspace_routes, "_knowledge_refs")

    def test_context_projects_the_note_file(self, served, tmp_path: Path) -> None:
        ws = _workspace(tmp_path)
        Note(Path(str(ws.root)) / "knowledges" / "idea").write("# Idea\n")
        with served(ws) as client:
            response = client.get("/api/workspace/context")
        assert response.status_code == 200, response.text
        body = response.json()
        assert set(body) == {
            "workspace",
            "focus",
            "projects",
            "experiments",
            "workflows",
            "recentRuns",
            "failedRuns",
            "runningRuns",
            "assets",
            "knowledge",
            "staleOrMissing",
        }
        assert body["knowledge"] == [_IDEA_GOLDEN]

    def test_focus_writes_nothing(self, served, tmp_path: Path) -> None:
        ws = _workspace(tmp_path)
        exp = ws.add_project("p").add_experiment("e")
        run = exp.add_run(params={"x": 1})
        before = _workspace_files(ws)
        with served(ws) as client:
            response = client.get(
                "/api/workspace/context",
                params={
                    "projectId": exp.project.id,
                    "experimentId": exp.id,
                    "runId": run.id,
                },
            )
        assert response.status_code == 200, response.text
        assert response.json()["focus"]["runId"] == run.id
        assert _workspace_files(ws) == before


class TestWorkspaceCacheRoutesRemoved:
    """arch-own-01-cleanup: the two routes that only read the never-written
    ``<root>/cache/`` are gone; the remote-mirror cache status route stays."""

    def test_only_remote_cache_status_remains(self, openapi_schema) -> None:
        paths = openapi_schema["paths"]
        assert "/api/workspace/cache/stats" not in paths
        assert "delete" not in paths.get("/api/workspace/cache", {})
        assert "/api/workspace/cache/status" in paths


def _find_file(nodes: list[dict[str, object]], name: str) -> dict[str, object] | None:
    for node in nodes:
        if node.get("name") == name:
            return node
        children = node.get("children")
        if isinstance(children, list):
            found = _find_file(children, name)
            if found is not None:
                return found
    return None


class TestListWorkspaceFiles:
    def test_catalog_annotates_registered_payload(self, served, tmp_path: Path) -> None:
        ws = Workspace(tmp_path / "ws", name="lab")
        experiment = ws.add_project("p").add_experiment("e")
        run = experiment.add_run()
        with run.start() as ctx:
            asset = ctx.register(b'{"t": 1}\n', title="result.json", mime="application/json")
        payload = Path(experiment.assets.payload_path(asset.id)).resolve()
        parent = payload.relative_to(Path(str(ws.root)).resolve()).parent
        with served(ws) as client:
            response = client.get(
                "/api/workspace/files",
                params={"path": parent.as_posix(), "include": "catalog", "max_depth": 2},
            )
        assert response.status_code == 200, response.text
        node = _find_file(response.json()["children"], payload.name)
        assert node is not None
        assert node["assetId"] == asset.id
        assert node["producerRunId"] == run.id
        assert node["assetKind"] == "application/json"

    def test_catalog_annotates_imported_payload(self, served, tmp_path: Path) -> None:
        ws = Workspace(tmp_path / "ws", name="lab")
        source = tmp_path / "hello.txt"
        source.write_bytes(b"hello\n")
        asset = ws.assets.import_asset("greeting", source)
        payload = Path(ws.assets.payload_path(asset.id))
        parent = payload.resolve().relative_to(Path(str(ws.root)).resolve())
        with served(ws) as client:
            response = client.get(
                "/api/workspace/files",
                params={"path": parent.parent.as_posix(), "include": "catalog", "max_depth": 2},
            )
        assert response.status_code == 200, response.text
        node = _find_file(response.json()["children"], payload.name)
        assert node is not None
        assert node["assetId"] == asset.id
        assert node["assetKind"] == "text/plain"
        assert node["hasPreviewSidecar"] is False

    def test_info_counts_one_workspace_import(self, served, tmp_path: Path) -> None:
        ws = Workspace(tmp_path / "ws", name="lab")
        source = tmp_path / "hello.txt"
        source.write_bytes(b"hello\n")
        ws.assets.import_asset("greeting", source)
        with served(ws) as client:
            response = client.get("/api/workspace/info")
        assert response.status_code == 200, response.text
        assert response.json()["assetCount"] == 1


class TestWorkspaceInfo:
    def test_unmigrated_legacy_asset_409(self, served, tmp_path: Path) -> None:
        from tests.support.legacy_assets import HELLO, LEGACY_ID, write_legacy_data_asset

        ws = _workspace(tmp_path)
        write_legacy_data_asset(
            Path(ws.root),
            asset_id=LEGACY_ID,
            name="legacy-data",
            scope_kind="workspace",
            action="copy",
            payload=HELLO,
            source_path="/data/hello.bin",
        )
        with served(ws, raise_server_exceptions=False) as client:
            blocked = client.get("/api/workspace/info")
        assert blocked.status_code == 409, blocked.text
        assert blocked.json()["error"]["code"] == "WORKSPACE_FORMAT"
        assert "molab migrate" not in blocked.json()["error"]["message"]


class TestReadWorkspaceFileBlob:
    """``/file/blob`` streams what a browser draws itself, and nothing that can script."""

    def _blob(self, served, tmp_path: Path, name: str, data: bytes) -> tuple[int, bytes, str]:
        ws = _workspace(tmp_path)
        (tmp_path / "ws" / name).write_bytes(data)
        with served(ws) as client:
            response = client.get("/api/workspace/file/blob", params={"path": name})
        return response.status_code, response.content, response.headers.get("content-type", "")

    def test_streams_a_pdf(self, served, tmp_path: Path) -> None:
        status, body, media = self._blob(served, tmp_path, "fig.pdf", b"%PDF-1.5\n")
        assert status == 200
        assert body == b"%PDF-1.5\n"
        assert media == "application/pdf"

    def test_refuses_svg(self, served, tmp_path: Path) -> None:
        status, _, _ = self._blob(served, tmp_path, "fig.svg", b"<svg/>")
        assert status == 400


class TestListFilesUnreadable:
    """A folder the server may not read answers 403, not an empty listing."""

    def test_unreadable_folder_is_forbidden_and_siblings_still_list(self, tmp_path: Path) -> None:
        import os

        import pytest
        from fastapi.testclient import TestClient

        from molab.server.app import create_app
        from molab.server.dependencies import get_workspace

        if os.geteuid() == 0:
            pytest.skip("root reads every folder")
        ws = _workspace(tmp_path)
        root = Path(str(ws.root))
        (root / "locked").mkdir()
        (root / "open").mkdir()
        (root / "open" / "a.txt").write_text("a")
        (root / "locked").chmod(0)
        app = create_app(serve_static=False)
        app.dependency_overrides[get_workspace] = lambda: ws
        try:
            with TestClient(app) as client:
                locked = client.get("/api/workspace/files", params={"path": "locked"})
                assert locked.status_code == 403
                assert locked.json()["detail"] == "Permission denied"
                listed = client.get("/api/workspace/files", params={"path": "open"})
                assert listed.status_code == 200
                assert [child["name"] for child in listed.json()["children"]] == ["a.txt"]
        finally:
            (root / "locked").chmod(0o755)

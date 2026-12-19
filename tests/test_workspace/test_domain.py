"""Unit tests for ``molab.workspace.domain`` record shapes.

Only the behavior these models add on top of pydantic is pinned here: the
naive-timestamp conversion, the keys an older molab wrote being refused, the
nested source round trip, and the derived (never dumped) asset fields.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

import pytest
from pydantic import ValidationError

from molab.workspace.domain import Execution

_DIGEST = "sha256:" + "a" * 64


def _legacy_execution_dict() -> dict[str, Any]:
    return {
        "id": "e01",
        "seq": 1,
        "run_id": "r",
        "project_id": "p",
        "mode": "initial",
        "created_at": "2026-01-01T00:00:00Z",
        "created_by": {"id": "t", "type": "system"},
    }


class TestSourceManifest:
    def test_naive_captured_at_is_read_as_local_time(self) -> None:
        from molab.workspace.domain import SourceManifest

        manifest = SourceManifest(
            entrypoint="wf.py",
            locator="/abs/wf.py",
            captured_at=datetime(2026, 1, 1),  # naive on purpose
        )
        # A naive stamp was written by datetime.now(): local time, converted.
        assert manifest.captured_at.tzinfo is UTC
        assert manifest.captured_at == datetime(2026, 1, 1).astimezone(UTC)

    def test_dir_key_is_rejected(self) -> None:
        from molab.workspace.domain import SourceManifest

        with pytest.raises(ValidationError):
            SourceManifest.model_validate(
                {
                    "entrypoint": "wf.py",
                    "locator": "/abs/wf.py",
                    "captured_at": "2026-01-01T00:00:00Z",
                    "dir": "source",
                }
            )


class TestExecution:
    def test_source_round_trips_through_json(self) -> None:
        data = _legacy_execution_dict()
        data["source"] = {
            "entrypoint": "wf.py",
            "locator": "/abs/wf.py",
            "files": [{"name": "wf.py", "sha256": _DIGEST}],
            "vcs_commit": "abc123",
            "vcs_dirty": False,
            "captured_at": "2026-01-01T00:00:00Z",
        }
        data["bypass_cache"] = True
        data["workflow_hash"] = "sha256:d"
        ex = Execution.model_validate(data)
        again = Execution.model_validate(ex.model_dump(mode="json"))
        assert again == ex
        assert again.source is not None
        assert again.source.files[0].name == "wf.py"

    @pytest.mark.parametrize(
        "key",
        ["fresh", "artifacts", "checkpoint_artifact_id", "observed_input_ids", "workflow_digest"],
    )
    def test_a_key_an_older_molab_wrote_is_refused(self, key: str) -> None:
        data = _legacy_execution_dict()
        data[key] = "x"
        with pytest.raises(ValidationError):
            Execution.model_validate(data)


def _agent() -> Any:
    from molab.workspace.history import AgentRef

    return AgentRef(id="t", type="system")


def _when() -> datetime:
    return datetime(2026, 1, 1, tzinfo=UTC)


def _asset(**overrides: Any):
    from molab.workspace.domain import Asset, AssetScope, ContentRef, ExecutionOrigin

    fields: dict[str, Any] = {
        "id": "a",
        "scope": AssetScope(kind="project", ids=("p1",)),
        "title": "t",
        "content": ContentRef(digest="sha256:" + "ab" * 32, size=1),
        "origin": ExecutionOrigin(
            project_id="p1",
            experiment_id="e1",
            run_id="r1",
            execution_id="e01",
        ),
        "file": "payload.bin",
        "created_at": _when(),
        "created_by": _agent(),
    }
    fields.update(overrides)
    return Asset(**fields)


class TestAsset:
    def test_scope_kind_and_ref_are_derived_never_dumped(self) -> None:
        asset = _asset()
        assert asset.ref == "molab:asset/a"
        assert not hasattr(asset, "kind")
        assert {"scope", "kind", "ref"}.isdisjoint(asset.model_dump())

    def test_project_id_follows_scope(self) -> None:
        from molab.workspace.domain import AssetScope

        project = _asset()
        experiment = project.model_copy(
            update={"scope": AssetScope(kind="experiment", ids=("p2", "e1"))}
        )
        workspace = project.model_copy(update={"scope": AssetScope(kind="workspace")})
        assert project.project_id == "p1"
        assert experiment.project_id == "p2"
        assert workspace.project_id is None

    def test_persisted_project_id_is_rejected(self) -> None:
        from molab.workspace.domain import Asset, AssetScope, ContentRef, ExecutionOrigin

        with pytest.raises(ValidationError):
            Asset.model_validate(
                {
                    "id": "a",
                    "scope": AssetScope(kind="project", ids=("p1",)),
                    "title": "t",
                    "content": ContentRef(digest="sha256:" + "ab" * 32, size=1).model_dump(),
                    "origin": ExecutionOrigin(
                        project_id="p1",
                        experiment_id="e1",
                        run_id="r1",
                        execution_id="e01",
                    ).model_dump(),
                    "file": "payload.bin",
                    "created_at": "2026-01-01T00:00:00Z",
                    "created_by": {"id": "t", "type": "system"},
                    "project_id": "p1",
                }
            )


def test_the_origin_union_dispatches_each_kind() -> None:
    from pydantic import TypeAdapter

    from molab.workspace.domain import AssetOrigin, ExecutionOrigin, ImportOrigin

    adapter = TypeAdapter(AssetOrigin)
    produced = ExecutionOrigin(
        project_id="p1", experiment_id="e1", run_id="r1", execution_id="e01", task="train"
    )
    imported = ImportOrigin(uri="/data/qm9")
    assert adapter.validate_python(produced.model_dump()) == produced
    assert adapter.validate_python(imported.model_dump()) == imported

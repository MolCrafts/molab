"""Unit tests for molab.workspace.refs."""

from __future__ import annotations

import pydantic
import pytest

from molab.workspace import Experiment, Project, Workspace
from molab.workspace.refs import (
    AmbiguousRefError,
    InvalidRefError,
    MolabRef,
    RefNotFoundError,
    is_ref,
    parse_ref,
    qualify_run_id,
    ref_of,
)

_FIVE_GOLDENS: tuple[tuple[str, MolabRef], ...] = (
    ("molab:project/P", MolabRef(project_id="P")),
    ("molab:experiment/E", MolabRef(experiment_id="E")),
    ("molab:experiment/E/run/r1", MolabRef(experiment_id="E", run_id="r1")),
    (
        "molab:experiment/E/run/r1/execution/e01",
        MolabRef(experiment_id="E", run_id="r1", execution_id="e01"),
    ),
    ("molab:asset/A", MolabRef(asset_id="A")),
)


class TestIsRef:
    def test_the_scheme_prefix_alone_decides(self) -> None:
        assert is_ref("molab:experiment/E") is True
        assert is_ref("molab:garbage") is True
        assert is_ref("molab://x") is False
        assert is_ref("r1") is False
        assert is_ref("") is False


class TestMolabRef:
    def test_five_shapes_report_kind(self) -> None:
        kinds = [ref.kind for _, ref in _FIVE_GOLDENS]
        assert kinds == ["project", "experiment", "run", "execution", "asset"]

    @pytest.mark.parametrize(
        "segments",
        [
            {"project_id": "P", "experiment_id": "E"},
            {"run_id": "r1"},
            {"asset_id": "x", "experiment_id": "e"},
            {"project_id": "a/b"},
            {"project_id": ".."},
        ],
    )
    def test_an_illegal_combination_or_segment_is_rejected(self, segments: dict) -> None:
        with pytest.raises(pydantic.ValidationError):
            MolabRef(**segments)


class TestParseRef:
    @pytest.mark.parametrize(("golden", "ref"), _FIVE_GOLDENS)
    def test_round_trip(self, golden: str, ref: MolabRef) -> None:
        assert parse_ref(golden) == ref
        assert str(ref) == golden

    @pytest.mark.parametrize(
        "bad",
        [
            "molab://projects/x",
            "project/P",
            "molab:project/P/experiment/E",
            "molab:experiment/E/artifact/A",
            "molab:experiment/E/run/r1/",
            "molab:experiment//run/r1",
            "molab:experiment/E/asset/X",
            "molab:asset/",
        ],
    )
    def test_invalid_ref(self, bad: str) -> None:
        with pytest.raises(InvalidRefError):
            parse_ref(bad)

    def test_kind_run_selects_run_id(self) -> None:
        parsed = parse_ref("molab:experiment/E/run/r1", kind="run")
        assert parsed.run_id == "r1"

    def test_kind_run_on_experiment_ref_rejected(self) -> None:
        with pytest.raises(InvalidRefError, match="expected a run reference"):
            parse_ref("molab:experiment/E", kind="run")


class TestRefOf:
    def test_project_experiment_and_run(
        self, project: Project, experiment: Experiment, run
    ) -> None:
        assert ref_of(project) == MolabRef(project_id=project.id)
        assert ref_of(experiment) == MolabRef(experiment_id=experiment.id)
        assert str(ref_of(run)) == f"molab:experiment/{experiment.id}/run/{run.id}"

    def test_asset(self, experiment: Experiment, tmp_path) -> None:
        source = tmp_path / "input.txt"
        source.write_text("payload")
        asset = experiment.assets.import_asset("mydata", source)
        assert ref_of(asset).kind == "asset"
        assert str(ref_of(asset)) == f"molab:asset/{asset.id}"

    def test_foreign_object_and_extra_kwarg(self, project: Project) -> None:
        with pytest.raises(TypeError):
            ref_of(object())
        with pytest.raises(TypeError):
            ref_of(project, asset_id="A")  # type: ignore[call-arg]


class TestQualifyRunId:
    def test_unique_run_id(self, workspace: Workspace, experiment: Experiment) -> None:
        experiment.add_run(id="r1")
        ref = qualify_run_id(workspace, "r1")
        assert ref == MolabRef(experiment_id=experiment.id, run_id="r1")

    def test_same_id_in_two_experiments_is_ambiguous(
        self, workspace: Workspace, project: Project
    ) -> None:
        exp_a = project.add_experiment("Alpha")
        exp_b = project.add_experiment("Beta")
        exp_a.add_run(id="r1")
        exp_b.add_run(id="r1")
        with pytest.raises(AmbiguousRefError) as exc_info:
            qualify_run_id(workspace, "r1")
        err = exc_info.value
        assert len(err.candidates) == 2
        experiment_ids = {candidate.experiment_id for candidate in err.candidates}
        assert len(experiment_ids) == 2

    def test_missing_run_id(self, workspace: Workspace) -> None:
        with pytest.raises(RefNotFoundError) as exc_info:
            qualify_run_id(workspace, "r1")
        err = exc_info.value
        assert err.segment == "run"
        assert err.ref is None
        assert "run 'r1' not found" in str(err)

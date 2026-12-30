"""CLI run and asset commands: the harvest gate, the run readers, the asset verbs."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest
from rich.console import Console
from typer.testing import CliRunner

from molab.cli import app
from molab.cli.workspace import asset_cmd, runs_cancel, runs_cmd
from molab.knowledge import Finding, Observation, Report
from molab.profile import ProfileConfig
from molab.workspace import Workspace
from molab.workspace.run import Run
from tests.support.records import read_record


def _failed_run(tmp_path: Path):
    ws = Workspace(tmp_path / "ws", name="lab")
    ws.materialize()
    exp = ws.add_project("p").add_experiment("e")
    run = exp.add_run(params={"x": 1}, id="aabbccdd")
    with run.start() as ctx:
        ctx.mark_failed("oom")
    return ws, exp, run


class TestRunHarvest:
    def test_note_exits_with_the_harvest_gate_and_never_calls_the_verb(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        ws, _exp, run = _failed_run(tmp_path)
        calls: list[Any] = []

        def probe(*args: Any, **_kwargs: Any) -> Any:
            calls.append(args)
            return SimpleNamespace(name="probe")

        for cls in (Finding, Observation, Report):
            monkeypatch.setattr(cls, "harvest", probe)

        result = CliRunner().invoke(
            runs_cmd.run_app,
            [
                "harvest",
                run.id,
                "narrative body",
                "--of",
                "Note",
                "--workspace",
                str(ws.root),
            ],
        )
        assert result.exit_code == 1, result.output
        assert "harvest --of must be one of Finding, Observation, Report" in result.stderr
        assert calls == []
        assert not hasattr(runs_cmd, "run_analyze_failure")


class TestRunHarvestRedirect:
    """The CLI harvests through ``Finding.harvest`` (or Observation / Report).

    The workspace ``Run`` has no harvest method. The class is the verb.
    """

    def test_calls_the_knowledge_verb_with_the_run(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        ws, _exp, run = _failed_run(tmp_path)

        calls: list[dict[str, Any]] = []

        def probe_for(of: type) -> Any:
            def probe(target: Any, **kwargs: Any) -> Any:
                calls.append({"target": target, "of": of, **kwargs})
                return SimpleNamespace(name="probe")

            return probe

        assert not hasattr(Run, "harvest")
        for cls in (Finding, Observation, Report):
            monkeypatch.setattr(cls, "harvest", probe_for(cls))

        result = CliRunner().invoke(
            runs_cmd.run_app,
            [
                "harvest",
                run.id,
                "the narrative",
                "--of",
                "Finding",
                "--workspace",
                str(ws.root),
            ],
        )

        assert result.exit_code == 0, result.output
        assert len(calls) == 1
        call = calls[0]
        assert isinstance(call["target"], Run)
        assert call["target"].id == run.id
        assert call["of"] is Finding
        assert call["narrative"] == "the narrative"
        assert call["created_by"] == "cli"


# ----------------------------------------------------------------------
# Run readers read the latest Execution (spec arch-own-02e-readers)

# Independent of ProfileConfig: sha256 over ``json.dumps({"nodes": 2},
# sort_keys=True)`` (default separators ``", "`` / ``": "``).
EXPECTED_HASH = hashlib.sha256(b'{"nodes": 2}').hexdigest()

_RUN_LEVEL_PROVENANCE = ("profile", "config_hash", "script", "executor_info")


def _run_with_record(tmp_path: Path) -> tuple[Workspace, Run]:
    """A run whose only provenance is the QUEUED e01 execution record."""
    ws = Workspace(tmp_path / "lab", name="Lab")
    ws.materialize()
    run = ws.add_project("p").add_experiment("e").add_run(params={"x": 1})
    run._create_execution(
        profile_config=ProfileConfig({"nodes": 2}, name="cpu"),
        environment={"script": "/lab/s.py"},
        executor={"backend": "molq", "scheduler": "slurm", "scheduler_job_id": "4242"},
    )
    raw = read_record(run.run_dir)
    assert not any(key in raw for key in _RUN_LEVEL_PROVENANCE)
    return ws, run


def _wide_tables(monkeypatch: pytest.MonkeyPatch) -> None:
    """Render the run tables 200 columns wide so no cell is wrapped."""
    monkeypatch.setattr(runs_cmd, "console", Console(width=200))
    monkeypatch.setattr(runs_cancel, "_console", Console(width=200))


class TestRunList:
    def test_shows_latest_status_and_profile(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        ws, _run = _run_with_record(tmp_path)
        _wide_tables(monkeypatch)

        result = CliRunner().invoke(
            app, ["runs", "list", "-p", "p", "-e", "e", "--workspace", str(ws.root)]
        )

        assert result.exit_code == 0, result.output
        assert "cpu" in result.output
        assert "queued" in result.output

    @pytest.mark.parametrize("command", ["list", "info"])
    def test_an_ended_molq_job_is_reconciled_before_the_status_shows(
        self, command: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        from molab.plugins.submit_molq.metadata import encode_job_ref

        ws = Workspace(tmp_path / "ws", name="lab")
        ws.materialize()
        run = ws.add_project("p").add_experiment("e").add_run(params={"x": 1})
        ref = {"cluster_id": "c", "incarnation": "1", "native_id": "7", "registry_id": "r"}
        run._create_execution(executor={"backend": "molq", "job_id": encode_job_ref(ref)})

        class _EndedJobs:
            def status(self, **_kw: object) -> dict[str, object]:
                return {"snapshots": [{"ref": ref, "state": "cancelled", "terminal": True}]}

        class _EndedJob:
            def logs(self, *, stream: str, offset: int) -> dict[str, object]:
                return {"text": "", "next_offset": offset, "bytes_read": 0}

        class _Client:
            def job(self, _ref: object) -> _EndedJob:
                return _EndedJob()

            def jobs(self, _refs: object) -> _EndedJobs:
                return _EndedJobs()

        monkeypatch.setattr("molab.workspace.connection.get_client", lambda _r=None: _Client())
        _wide_tables(monkeypatch)

        target = ["-p", "p", "-e", "e"] if command == "list" else [run.id]
        result = CliRunner().invoke(app, ["runs", command, *target, "--workspace", str(ws.root)])

        assert result.exit_code == 0, result.output
        assert "cancelled" in result.output and "queued" not in result.output


class TestRunInfo:
    def test_shows_provenance_and_attempt_ids(self, tmp_path: Path) -> None:
        ws, run = _run_with_record(tmp_path)

        result = CliRunner().invoke(app, ["runs", "info", run.id, "--workspace", str(ws.root)])

        assert result.exit_code == 0, result.output
        assert "Profile: cpu" in result.output
        assert f"Config hash: {EXPECTED_HASH[:12]}" in result.output
        assert "e01" in result.output

    def test_failed_run_shows_execution_error(self, tmp_path: Path) -> None:
        ws = Workspace(tmp_path / "ws", name="lab")
        ws.materialize()
        run = ws.add_project("p").add_experiment("e").add_run()
        try:
            with run.start():
                raise RuntimeError("boom")
        except RuntimeError:
            pass

        result = CliRunner().invoke(app, ["runs", "info", run.id, "--workspace", str(ws.root)])

        assert result.exit_code == 0, result.output
        assert "Error: RuntimeError: boom" in result.output


class TestRunCancel:
    def test_all_lists_latest_executor_then_refuses_non_interactive(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        ws, _run = _run_with_record(tmp_path)
        _wide_tables(monkeypatch)

        result = CliRunner().invoke(
            app,
            [
                "runs",
                "cancel",
                "--project",
                "p",
                "--experiment",
                "e",
                "--all",
                "--workspace",
                str(ws.root),
            ],
        )

        assert result.exit_code == 1, result.output
        assert "slurm" in result.output
        assert "4242" in result.output
        assert "non-interactive" in result.output

    def test_status_filter_matches_latest_attempt_status(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        ws, _run = _run_with_record(tmp_path)
        _wide_tables(monkeypatch)

        result = CliRunner().invoke(
            app,
            [
                "runs",
                "cancel",
                "--project",
                "p",
                "--experiment",
                "e",
                "--status",
                "queued",
                "--workspace",
                str(ws.root),
            ],
        )

        assert result.exit_code == 1, result.output
        assert "4242" in result.output
        assert "non-interactive" in result.output


class TestRunCreate:
    def test_new_run_reports_pending(self, tmp_path: Path) -> None:
        ws = Workspace(tmp_path / "lab", name="Lab")
        ws.materialize()
        ws.add_project("p").add_experiment("e")

        result = CliRunner().invoke(
            app, ["runs", "create", "-p", "p", "-e", "e", "--json", "--workspace", str(ws.root)]
        )

        assert result.exit_code == 0, result.output
        assert json.loads(result.stdout)["status"] == "pending"


def _greeting(tmp_path: Path) -> tuple[Workspace, str]:
    ws = Workspace(tmp_path / "ws", name="lab")
    ws.materialize()
    source = tmp_path / "hello.txt"
    source.write_bytes(b"hello\n")
    asset = ws.assets.import_asset("greeting", source)
    return ws, asset.id


class TestAssetList:
    @pytest.mark.parametrize("width", [64, 120])  # compact (< 100) and wide layouts
    def test_shows_title_and_kind(self, tmp_path: Path, monkeypatch, width: int) -> None:
        monkeypatch.setattr(asset_cmd, "_console", Console(width=width))
        ws, asset_id = _greeting(tmp_path)
        result = CliRunner().invoke(asset_cmd.asset_app, ["list", "-ws", str(ws.root)])
        assert result.exit_code == 0, result.output
        assert "greeting" in result.output
        assert "text/plain" in result.output
        assert asset_id in result.output


class TestAssetInfo:
    def test_shows_ref_media_type_digest_and_origin(self, tmp_path: Path) -> None:
        ws, asset_id = _greeting(tmp_path)
        result = CliRunner().invoke(asset_cmd.asset_app, ["info", asset_id, "-ws", str(ws.root)])
        assert result.exit_code == 0, result.output
        assert f"molab:asset/{asset_id}" in result.output
        assert "text/plain" in result.output
        assert "sha256:" in result.output
        assert "import" in result.output
        assert "greeting" in result.output

    def test_unknown_id_exits_1(self, tmp_path: Path) -> None:
        ws, _asset_id = _greeting(tmp_path)
        result = CliRunner().invoke(asset_cmd.asset_app, ["info", "missing", "-ws", str(ws.root)])
        assert result.exit_code == 1


class TestAssetLineage:
    def test_produced_asset_points_at_the_run_input(self, tmp_path: Path) -> None:
        ws = Workspace(tmp_path / "ws", name="lab")
        ws.materialize()
        source = tmp_path / "hello.txt"
        source.write_bytes(b"hello\n")
        upstream = ws.add_project("p").assets.import_asset("raw", source)
        experiment = ws.project("p").add_experiment("e")
        run = experiment.add_run(inputs=(upstream.id,))
        with run.start() as ctx:
            produced = ctx.register(b"done\n", title="result.txt")
        result = CliRunner().invoke(
            asset_cmd.asset_app, ["lineage", produced.id, "-ws", str(ws.root)]
        )
        assert result.exit_code == 0, result.output
        assert f"<- {upstream.id}" in result.output


class TestAssetDelete:
    """The shell of ``asset delete``: output line, exit codes, refusal message.

    Resolution by id / ref / directory and the citation refusal are owned by
    ``tests/test_services/test_asset_delete.py``.
    """

    def _delete(self, ws: Workspace, spec: str):
        return CliRunner().invoke(asset_cmd.asset_app, ["delete", spec, "-ws", str(ws.root)])

    def test_by_id(self, tmp_path: Path) -> None:
        ws, asset_id = _greeting(tmp_path)
        result = self._delete(ws, asset_id)
        assert result.exit_code == 0, result.output
        assert result.output.startswith(f"deleted\tgreeting\t{asset_id}\t")

    def test_refuses_when_cited_and_names_the_document(self, tmp_path: Path) -> None:
        from molab.knowledge import Note
        from molab.knowledge.write import write_knowledge

        ws, asset_id = _greeting(tmp_path)
        write_knowledge(
            ws.root,
            name="greeting-notes",
            of=Note,
            created_by="test",
            text=f"See [greeting](molab:asset/{asset_id}).\n",
        )
        result = self._delete(ws, asset_id)
        assert result.exit_code == 1
        assert "greeting-notes" in " ".join(result.output.split())

    def test_unknown_id_exits_1(self, tmp_path: Path) -> None:
        ws, _asset_id = _greeting(tmp_path)
        result = self._delete(ws, "missing")
        assert result.exit_code == 1
        assert "not found" in result.output


def _two_experiments(tmp_path: Path) -> tuple[Workspace, Run, Run]:
    """``seed=1`` in experiment ``e`` and in experiment ``f``: one name, two runs."""
    ws = Workspace(tmp_path / "lab", name="Lab")
    ws.materialize()
    project = ws.add_project("p")
    first = project.add_experiment("e").add_run(params={"seed": 1})
    second = project.add_experiment("f").add_run(params={"seed": 1})
    return ws, first, second


class TestRunAddress:
    """A run is its id, ref, directory path, or directory name (``_address.run_of``)."""

    def test_a_unique_directory_name_is_a_run_and_a_shared_one_asks_for_e(
        self, tmp_path: Path
    ) -> None:
        ws, first, second = _two_experiments(tmp_path)
        second.experiment.remove_run(second.id)

        unique = CliRunner().invoke(app, ["runs", "info", "seed=1", "--json", "-ws", str(ws.root)])
        assert unique.exit_code == 0, unique.output
        assert json.loads(unique.stdout)["id"] == first.id

        ws.project("p").experiment("f").add_run(params={"seed": 1})
        shared = CliRunner().invoke(app, ["runs", "info", "seed=1", "-ws", str(ws.root)])
        assert shared.exit_code == 1
        assert "-e" in shared.stderr

    def test_cancel_resolves_a_directory_path_and_a_name_in_e(self, tmp_path: Path) -> None:
        """Regression: ``runs cancel <run directory>`` printed "No runs matched"."""
        ws, first, second = _two_experiments(tmp_path)
        path = Path(str(first.resolve())).relative_to(Path(str(ws.root))).as_posix()

        by_path = CliRunner().invoke(app, ["runs", "cancel", path, "--yes", "-ws", str(ws.root)])
        by_name = CliRunner().invoke(
            app, ["runs", "cancel", "seed=1", "-e", "f", "--yes", "-ws", str(ws.root)]
        )

        assert by_path.exit_code == 0, by_path.output
        assert f"Cancelled {first.id}" in by_path.output
        assert by_name.exit_code == 0, by_name.output
        assert f"Cancelled {second.id}" in by_name.output


class TestRunDelete:
    def test_a_non_interactive_delete_needs_yes(self, tmp_path: Path) -> None:
        ws, first, _second = _two_experiments(tmp_path)

        refused = CliRunner().invoke(app, ["runs", "delete", first.id, "-ws", str(ws.root)])
        assert refused.exit_code == 1
        assert "--yes" in refused.stderr
        assert Path(str(first.resolve())).is_dir()

        done = CliRunner().invoke(
            app, ["runs", "delete", "seed=1", "-e", "e", "--yes", "-ws", str(ws.root)]
        )
        assert done.exit_code == 0, done.output
        assert "deleted projects/p/experiments/e/runs/seed=1" in done.output
        assert not Path(str(first.resolve())).exists()

    def test_a_refusal_deletes_none_of_the_named_runs(self, tmp_path: Path) -> None:
        ws, first, second = _two_experiments(tmp_path)
        with second.start() as ctx:
            ctx.register(b"structure", title="final.pdb")

        result = CliRunner().invoke(
            app, ["runs", "delete", first.id, second.id, "--yes", "-ws", str(ws.root)]
        )

        assert result.exit_code == 1
        assert "--with-assets" in result.stderr
        assert "Nothing was deleted" in result.stderr
        assert Path(str(first.resolve())).is_dir() and Path(str(second.resolve())).is_dir()

    def test_runs_and_a_selection_together_are_a_usage_error(self, tmp_path: Path) -> None:
        ws, first, _second = _two_experiments(tmp_path)
        result = CliRunner().invoke(
            app, ["runs", "delete", first.id, "-e", "e", "--all", "--yes", "-ws", str(ws.root)]
        )
        assert result.exit_code == 2

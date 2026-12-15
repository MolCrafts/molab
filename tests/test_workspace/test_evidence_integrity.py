"""The seal's evidence stays verifiable after the seal (G2).

A seal hashes each evidence file's first ``size`` bytes. Another process may
seal an attempt while its body still prints (a ``cancel``, the reaper), so the
owner's stdio watches the seal like an attached child does, and
``Run.check_evidence`` tells a sealed prefix with output after it apart from
evidence that was rewritten.
"""

from __future__ import annotations

import contextvars
import warnings
from unittest.mock import patch

import pytest

from molab.workspace import tracking_staging
from molab.workspace.domain import ExecutionStatus
from molab.workspace.execution_context import ExecutionContext
from molab.workspace.execution_repository import ExecutionRepository
from molab.workspace.tracking_staging import AttachedTracker


def _states(run, execution_id: str) -> dict[str, str]:
    return {check.rel_path: check.state for check in run.check_evidence(execution_id)}


class TestOwnerStdioAfterAnExternalSeal:
    def test_a_print_after_another_process_seals_is_dropped_with_one_warning(
        self, run, monkeypatch
    ) -> None:
        monkeypatch.setattr(tracking_staging, "SEAL_CHECK_SECONDS", 0.0)
        repository: ExecutionRepository = run._execution_repository()
        with warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always")
            with run.start() as ctx:
                ctx.write_stdio("stdout", "before\n", flush=True)
                # As a cancel from another process would: seal under the body.
                repository.seal(ctx.id, ExecutionStatus.CANCELLED)
                ctx.write_stdio("stdout", "after one\n")
                ctx.write_stdio("stdout", "after two\n")
        assert [w.category for w in caught if "is sealed" in str(w.message)] == [RuntimeWarning]
        assert (ctx.execution_dir / "stdout.log").read_text() == "before\n"
        assert _states(run, ctx.id)["stdout.log"] == "intact"

    def test_the_external_seal_stands(self, run, monkeypatch) -> None:
        monkeypatch.setattr(tracking_staging, "SEAL_CHECK_SECONDS", 0.0)
        repository: ExecutionRepository = run._execution_repository()
        with run.start() as ctx:
            repository.seal(ctx.id, ExecutionStatus.CANCELLED)
        assert run.execution(ctx.id).status is ExecutionStatus.CANCELLED
        assert all(check.state == "intact" for check in run.check_evidence(ctx.id))


class TestOwnerWritesAfterAnExternalSeal:
    """Metrics, checkpoints and registrations obey the seal, as stdio does."""

    def test_nothing_more_lands_in_an_attempt_another_process_sealed(
        self, run, monkeypatch
    ) -> None:
        from molab.workspace.asset_repository import assets_produced_by

        monkeypatch.setattr(tracking_staging, "SEAL_CHECK_SECONDS", 0.0)
        repository: ExecutionRepository = run._execution_repository()
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", RuntimeWarning)
            with run.start() as ctx:
                ctx.metrics.scalar("loss", 1.0, step=0)
                ctx.metrics.flush()
                repository.seal(ctx.id, ExecutionStatus.CANCELLED)
                ctx.metrics.scalar("loss", 0.5, step=1)
                ctx.metrics.flush()
                with pytest.raises(RuntimeError, match="sealed"):
                    ctx.checkpoint("late", data={"step": 1})
                with pytest.raises(RuntimeError, match="sealed"):
                    ctx.register(b"late", title="late.bin")
        wal = (ctx.execution_dir / "metrics.mlp.jsonl").read_text().splitlines()
        assert len(wal) == 1
        assert not (ctx.execution_dir / "checkpoints" / "late.json").exists()
        assert assets_produced_by(run.experiment.workspace, ctx.id, run_id=run.id) == []


class TestCheckEvidence:
    @pytest.fixture
    def sealed(self, run):
        with run.start() as ctx:
            ctx.write_stdio("stdout", "hello\n")
        return ctx

    def test_a_fresh_seal_is_intact(self, run, sealed) -> None:
        checks = run.check_evidence(sealed.id)
        assert {c.rel_path for c in checks} >= {"run.log", "stdout.log"}
        assert {c.state for c in checks} == {"intact"}

    def test_bytes_after_the_sealed_prefix_are_late_output(self, run, sealed) -> None:
        with (sealed.execution_dir / "stdout.log").open("a") as handle:
            handle.write("late\n")
        (check,) = [c for c in run.check_evidence(sealed.id) if c.rel_path == "stdout.log"]
        assert (check.state, check.late_bytes) == ("late_output", 5)

    def test_a_rewritten_prefix_is_changed(self, run, sealed) -> None:
        (sealed.execution_dir / "stdout.log").write_text("HELLO\n")
        assert _states(run, sealed.id)["stdout.log"] == "changed"

    @pytest.mark.parametrize("content", [None, "he"])
    def test_a_gone_or_truncated_file_is_missing(self, run, sealed, content) -> None:
        path = sealed.execution_dir / "stdout.log"
        if content is None:
            path.unlink()
        else:
            path.write_text(content)
        assert _states(run, sealed.id)["stdout.log"] == "missing"

    def test_an_open_attempt_has_no_sealed_evidence(self, run) -> None:
        with run.start() as ctx:
            assert run.check_evidence(ctx.id) == []

    def test_an_unknown_attempt_raises(self, run) -> None:
        with pytest.raises(KeyError):
            run.check_evidence("e99")


class TestAChildAroundTheSeal:
    def test_register_rereads_the_seal_inside_the_check_window(self, run) -> None:
        # The default 5 s window: prints trust the last read, a register does not.
        with run.start() as ctx:
            child = contextvars.Context().run(AttachedTracker, ctx.execution_dir)
            run._execution_repository().seal(ctx.id, ExecutionStatus.CANCELLED)
            with (
                pytest.warns(RuntimeWarning, match="is sealed"),
                pytest.raises(RuntimeError, match="sealed"),
            ):
                child.register(b"x", title="late.bin")
        child.close()

    def test_a_file_staged_between_fold_and_seal_is_named(self, run, monkeypatch) -> None:
        real_fold = ExecutionContext._fold_staged

        def fold_then_stage(ctx: ExecutionContext) -> None:
            real_fold(ctx)
            child = contextvars.Context().run(AttachedTracker, ctx.execution_dir)
            child.register(b"x", title="too-late.bin")
            child.close()

        monkeypatch.setattr(ExecutionContext, "_fold_staged", fold_then_stage)
        with patch("molab.workspace.execution_context._logger.warning") as warning, run.start():
            pass
        assert "staged after the fold, not recorded: too-late.bin" in warning.call_args.args[0]

    def test_a_child_on_another_host_is_refused(self, run, monkeypatch) -> None:
        with run.start() as ctx:
            monkeypatch.setattr(tracking_staging.platform, "node", lambda: "elsewhere")
            with pytest.raises(RuntimeError, match=r"owner runs on .* this is 'elsewhere'"):
                contextvars.Context().run(AttachedTracker, ctx.execution_dir)
            monkeypatch.undo()

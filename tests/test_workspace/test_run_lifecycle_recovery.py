"""Execution-level recovery semantics (run-recovery bugs 1-3, v2).

A Run has no scalar status; every physical Execution is sealed independently
as SUCCEEDED / FAILED / INTERRUPTED / CANCELLED and is immutable once sealed.
Recovery is a *new* Execution (RERUN, based on a terminal predecessor). It
never mutates the failed attempt.

Bug 1 (v2) — a failed Execution is immutable: a subsequent attempt is a new
Execution and never flips the failed one back to ``succeeded``. There is no
``"aborted"`` status in v2.

Bug 2 (v2) — a new (retry) Execution is born with no error; the stale error
stays attached only to the failed Execution that produced it.

Bug 3 — the common failure path (engine swallows the task exception and
resolves the Execution to FAILED via ``mark_failed``; nothing propagates out
of the ``with`` block) must still persist failure evidence under
``executions/<exec_id>/`` (the Execution's ``error``).
"""

from __future__ import annotations

from pathlib import Path

import pytest

from molab.workspace import Workspace
from molab.workspace.domain import ExecutionMode, ExecutionStatus


@pytest.fixture
def run(tmp_path):
    ws = Workspace(root=tmp_path / "lab", name="lab")
    exp = ws.add_project("p").add_experiment("e")
    return exp.add_run(params={"i": 0})


def _fail_once(run) -> str:
    """Drive *run* to one FAILED Execution through the real exception path."""
    with pytest.raises(RuntimeError), run.start() as ctx:
        failed_id = ctx.id
        raise RuntimeError("boom")
    assert run.executions[-1].status is ExecutionStatus.FAILED
    return failed_id


# ── Bug 1: failed Executions are immutable; recovery is a new Execution ─────


class TestNoOpAttemptKeepsPriorStatus:
    def test_a_retry_is_a_new_execution_and_the_failed_one_is_untouched(self, run):
        failed_id = _fail_once(run)

        with run.start(mode=ExecutionMode.RERUN, predecessor=failed_id):
            pass  # clean retry — a NEW Execution, must not flip the failed one

        states = {s.id: s for s in run.executions}
        assert len(states) == 2
        assert states[failed_id].status is ExecutionStatus.FAILED
        assert states[failed_id].error is not None
        assert states[failed_id].error["type"] == "RuntimeError"
        assert states[failed_id].error["message"] == "boom"
        assert run.executions[-1].status is ExecutionStatus.SUCCEEDED  # v2 has no "aborted"

    def test_mark_failed_wins_over_mark_succeeded(self, run):
        with run.start() as ctx:
            ctx.mark_failed("task X blew up")
            ctx.mark_succeeded()  # must not override a recorded failure

        assert run.executions[-1].status is ExecutionStatus.FAILED


# ── Bug 2: a retry Execution is born with no error ──────────────────────────


class TestSuccessClearsStaleError:
    def test_retry_execution_has_no_error_on_disk(self, run):
        failed_id = _fail_once(run)

        with run.start(mode=ExecutionMode.RERUN, predecessor=failed_id) as ctx:
            ctx.mark_succeeded()
            retry_id = ctx.id

        # Reload from disk through the parent experiment.
        reloaded = run.experiment.get_run(run.id)
        states = {s.id: s for s in reloaded.executions}
        assert states[retry_id].error is None
        assert states[retry_id].status is ExecutionStatus.SUCCEEDED


# ── Bug 3: engine-swallowed failures still write failure evidence ───────────


class TestErrorTxtOnSwallowedFailure:
    def test_mark_failed_records_error_and_traceback(self, run):
        """The engine catches task exceptions and resolves the Execution to
        FAILED via mark_failed — no exception reaches the ``with`` exit.
        The error lands on the Execution record (not an ``exception.json``
        sidecar), and the forwarded ``traceback_text`` lands in traceback.txt
        instead of being dropped."""
        tb = (
            "Traceback (most recent call last):\n"
            '  File "wf.py", line 3, in explode\n'
            "    raise ZeroDivisionError('division by zero')\n"
            "ZeroDivisionError: division by zero\n"
        )
        with run.start() as ctx:
            ctx.mark_failed("ZeroDivisionError: division by zero", traceback_text=tb)
            exec_id = ctx.id

        assert run.executions[-1].status is ExecutionStatus.FAILED
        err = run.executions[-1].error
        assert err is not None
        assert err["message"] == "ZeroDivisionError: division by zero"
        assert not (run.execution_dir(exec_id) / "exception.json").exists()
        traceback_txt = Path(str(run.run_dir)) / "executions" / exec_id / "traceback.txt"
        content = traceback_txt.read_text()
        assert "Traceback (most recent call last):" in content
        assert "raise ZeroDivisionError" in content
        assert "No Python traceback was captured" not in content


class TestMarkStopped:
    def test_mark_stopped_seals_stopped_with_its_reason(self, run):
        with run.start() as ctx:
            ctx.mark_stopped("step limit 500000 reached before the stop rule")
            ctx.mark_succeeded()  # the engine's clean finish does not override it

        last = run.executions[-1]
        assert last.status is ExecutionStatus.STOPPED
        assert last.outcome_reason == "step limit 500000 reached before the stop rule"

    def test_a_failure_wins_over_mark_stopped(self, run):
        with run.start() as ctx:
            ctx.mark_stopped("step limit")
            ctx.mark_failed("diverged")

        last = run.executions[-1]
        assert last.status is ExecutionStatus.FAILED
        assert last.outcome_reason is None

    def test_an_empty_reason_is_refused(self, run):
        with run.start() as ctx:
            with pytest.raises(ValueError):
                ctx.mark_stopped("  ")
            ctx.mark_succeeded()

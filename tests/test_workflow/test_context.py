"""Tests for the dataflow-by-name :class:`molab.workflow.context.TaskContext`.

``ctx.inputs`` / ``ctx.config`` / ``ctx.state`` and the old workspace-plumbing
surface are gone: a task body receives its inputs as typed parameters bound
by name, and the only data surface left on ``ctx`` is ``workdir``.
"""

from __future__ import annotations

from molab.workflow.context import TaskContext


class TestTaskContext:
    def test_workspace_plumbing_surface_is_absent(self):
        """The pre-refactor data/capability surface is gone from ``ctx``."""
        ctx = TaskContext(inputs=None)
        for name in (
            "inputs",
            "config",
            "state",
            "artifact",
            "log",
            "find_asset",
            "checkpoint",
            "set_result",
            "get_result",
            # The engine drives the run through a private channel; a task body
            # never sees the run context (the engine builds this same class).
            "run_context",
        ):
            assert not hasattr(ctx, name), (
                f"TaskContext.{name} must be absent; inputs bind to parameters and "
                f"capabilities flow via the engine's materialization layer."
            )


class TestMarkStopped:
    """A task body ends its attempt as ``stopped`` through ``ctx.mark_stopped``."""

    async def test_the_attempt_seals_stopped_with_the_reason(self, tmp_path):
        from molab.workflow import Workflow, WorkflowRuntime
        from molab.workspace import Workspace
        from molab.workspace.domain import ExecutionStatus

        wf = Workflow(name="monitor")

        @wf.task
        def watch(ctx: TaskContext) -> int:
            ctx.mark_stopped("step limit 100000 reached before the stop rule")
            return 1

        run = Workspace(tmp_path / "lab").add_project("p").add_experiment("e").add_run(params={})
        with run.start() as ctx:
            result = await WorkflowRuntime().execute(wf.compile(), run_context=ctx)

        assert result.status == "succeeded"
        last = run.executions[-1]
        assert last.status is ExecutionStatus.STOPPED
        assert last.outcome_reason == "step limit 100000 reached before the stop rule"

    def test_outside_molab_it_does_nothing(self):
        TaskContext(inputs=None).mark_stopped("step limit")

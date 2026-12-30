"""Sync task bodies are first-class workflow citizens (runset-api sub-task 3).

A pure-computation task should be writable as a plain ``def`` — the engine
dispatches sync bodies to a worker thread (``asyncio.to_thread``) so blocking
bodies never stall same-level siblings, and awaits async bodies as before.
A sync body that raises fails the run (owned by
``test_execute_run::test_task_failure_raises_and_persists_failed_run``).
"""

from __future__ import annotations

import asyncio
import threading

from molab.workflow import Workflow, WorkflowRuntime


class TestSyncDecoratorTask:
    def test_blocking_sync_siblings_run_concurrently(self) -> None:
        """Two same-level sync bodies block on one barrier: each passes only if
        the other is running at the same time, so serial dispatch on the event
        loop would break the barrier and fail the run."""
        barrier = threading.Barrier(2, timeout=10)
        wf = Workflow(name="sync-siblings")

        @wf.task
        def left() -> str:
            barrier.wait()
            return "left"

        @wf.task
        def right() -> str:
            barrier.wait()
            return "right"

        result = asyncio.run(WorkflowRuntime().execute((wf).compile()))
        assert result.status == "succeeded"
        assert result.outputs == {"left": "left", "right": "right"}

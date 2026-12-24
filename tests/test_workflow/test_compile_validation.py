"""Compile-time validation: control-edge shape, entry, and reachability.

Each test locks one distinct ``Workflow.compile`` rejection rule
(a distinct error type + trigger), including the data-graph DAG invariant
(§1: a ``depends_on`` cycle is rejected even when control edges legitimately
form a loop); structural deadlock lives in ``test_deadlock_guard``.
Spec: .claude/specs/03-molab-workflow-cycles.md.
"""

from __future__ import annotations

import pytest

from molab.workflow import (
    CycleError,
    EdgeShapeError,
    EntryAmbiguousError,
    UnknownTaskError,
    UnreachableTaskError,
    Workflow,
)


class TestCompileValidation:
    def test_mixed_unconditional_and_branch_out_edges_rejected(self) -> None:
        """Mixing an unconditional control edge and a branch out-edge on the same
        node fails with ``EdgeShapeError`` naming the node."""
        wf = Workflow(name="mixed", entry="src")

        @wf.task
        async def src(ctx) -> int:
            return 1

        @wf.task
        async def a(ctx) -> int:
            return 2

        @wf.task
        async def b(ctx) -> int:
            return 3

        wf.control("src", "a")  # unconditional
        wf.branch("src", "x", "b")  # branch on the same node

        with pytest.raises(EdgeShapeError) as exc_info:
            (wf).compile()
        assert "src" in str(exc_info.value)

    def test_control_edges_without_entry_declaration_rejected(self) -> None:
        """Control edges but no ``wf.entry(...)`` ⇒ ``EntryAmbiguousError`` that
        names the remedy and the candidate entries."""
        wf = Workflow(name="no-entry")

        @wf.task
        async def a(ctx) -> int:
            return 1

        @wf.task
        async def b(ctx) -> int:
            return 2

        wf.control("a", "b")

        with pytest.raises(EntryAmbiguousError) as exc_info:
            (wf).compile()
        msg = str(exc_info.value)
        assert "wf.entry" in msg
        assert "a" in msg  # candidate list reported

    def test_entry_referencing_unknown_task_rejected(self) -> None:
        """``wf.entry("ghost")`` referencing an unregistered task ⇒ ``UnknownTaskError``."""
        wf = Workflow(name="bad-entry")

        @wf.task
        async def real_task(ctx) -> int:
            return 1

        wf.entry("ghost")

        with pytest.raises(UnknownTaskError) as exc_info:
            (wf).compile()
        assert "ghost" in str(exc_info.value)

    def test_task_unreachable_from_entry_rejected(self) -> None:
        """A registered task with no control path from any entry ⇒ ``UnreachableTaskError``."""
        wf = Workflow(name="unreachable", entry="a")

        @wf.task
        async def a(ctx) -> int:
            return 1

        @wf.task
        async def b(ctx) -> int:
            return 2

        @wf.task
        async def orphan(ctx) -> int:
            return 99

        wf.control("a", "b")

        with pytest.raises(UnreachableTaskError) as exc_info:
            (wf).compile()
        assert "orphan" in str(exc_info.value)

    def test_depends_on_cycle_rejected_even_with_control_loop(self) -> None:
        """A ``depends_on`` cycle raises ``CycleError`` naming the *data graph*
        (and hinting at control edges) even when control edges form a valid
        loop — the control loop must not save the build."""
        wf = Workflow(name="bad-data-cycle", entry="a")

        @wf.task
        async def a(ctx) -> int:
            return 1

        @wf.task(depends_on=["a", "b"])  # data dep on b
        async def x(ctx) -> int:
            return 2

        @wf.task(depends_on=["x"])  # data dep on x — closes a cycle (a → x → b → x …)
        async def b(ctx) -> int:
            return 3

        # A legitimate control loop must NOT save the build.
        wf.control("a", "x")
        wf.branch("x", "loop", "a")

        with pytest.raises(CycleError) as exc_info:
            (wf).compile()
        msg = str(exc_info.value).lower()
        assert "data graph" in msg
        assert "control" in msg, "the error must hint at using control edges"

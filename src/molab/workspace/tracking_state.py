"""The current execution and task of this process (D92).

While an :class:`~molab.workspace.execution_context.ExecutionContext` is
entered it is the *current* execution: a :class:`~contextvars.ContextVar`
holds it, so a workflow task body — an asyncio task or an
``asyncio.to_thread`` call, each with its own copy of the context — sees the
execution that started it, and two executions in one process
(``RunSet.execute``, two threads) never see each other. A process-wide
fallback holds the tracker :func:`molab.track` bound for a plain script.

The engine layers the running task's name on top with :func:`task_scope`, so
:func:`current_task` answers "which task is this" under parallelism.

The bottom of the tracking modules: stdlib only, imports none of them.
"""

from __future__ import annotations

import threading
from collections.abc import Generator
from contextlib import contextmanager
from contextvars import ContextVar, Token
from pathlib import Path
from typing import TYPE_CHECKING, Literal, Protocol, runtime_checkable

if TYPE_CHECKING:
    from .tracked_metrics import TrackedMetrics


#: A stdio stream of one execution.
Stream = Literal["stdout", "stderr"]


@runtime_checkable
class Tracker(Protocol):
    """What the current execution offers to code running inside it.

    :class:`~molab.workspace.execution_context.ExecutionContext` satisfies it.
    """

    @property
    def execution_dir(self) -> Path:
        """The attempt's directory, ``executions/eNN``."""
        ...

    @property
    def metrics(self) -> TrackedMetrics:
        """The attempt's one metrics writer (D93)."""
        ...

    def write_stdio(self, stream: Stream, text: str, *, flush: bool = False) -> None:
        """Append *text* verbatim to the attempt's *stream* file."""
        ...

    def register(
        self,
        data: object,
        *,
        title: str,
        media_type: str | None = None,
        tags: dict[str, str] | None = None,
    ) -> object:
        """Register *data* as an asset of the attempt.

        The owning process mints the asset at once. A child or an offline
        script stages the bytes for the owner (:class:`StagedFile`).
        """
        ...

    def child_env(self) -> dict[str, str]:
        """The environment a subprocess needs to attach to this attempt (D94).

        ``MOLAB_EXECUTION_DIR`` (absolute) and ``MOLAB_TASK`` (the current
        task, or empty). Merge it over ``os.environ`` for the child.
        """
        ...


_CURRENT: ContextVar[Tracker | None] = ContextVar("molab_current_execution", default=None)


_TASK: ContextVar[str | None] = ContextVar("molab_current_task", default=None)


_PROCESS: Tracker | None = None


_process_lock = threading.Lock()


def current() -> Tracker | None:
    """The current execution, or ``None`` outside one.

    The execution entered in this context wins; otherwise the tracker
    :func:`track` bound for this process (an attached child, an offline
    script).
    """
    tracker = _CURRENT.get()
    return tracker if tracker is not None else _PROCESS


def current_task() -> str | None:
    """The name of the workflow task running in this context, or ``None``."""
    return _TASK.get()


def bind(tracker: Tracker) -> Token[Tracker | None]:
    """Make *tracker* the current execution of this context.

    Returns:
        The token :func:`unbind` takes to restore the previous one, so a
        context entered inside another restores the outer one on exit.
    """
    return _CURRENT.set(tracker)


def unbind(token: Token[Tracker | None]) -> None:
    """Restore the execution that was current before the matching :func:`bind`."""
    _CURRENT.reset(token)


def enter_task(name: str | None) -> Token[str | None]:
    """Make *name* the current task of this context (``None``: no task).

    An execution enters ``None`` when it becomes current, so a run started
    inside another execution's task does not inherit that task's name.

    Returns:
        The token :func:`exit_task` takes to restore the previous task.
    """
    return _TASK.set(name)


def exit_task(token: Token[str | None]) -> None:
    """Restore the task that was current before the matching :func:`enter_task`."""
    _TASK.reset(token)


@contextmanager
def task_scope(name: str) -> Generator[None]:
    """Mark the code inside as the body of workflow task *name*."""
    token = enter_task(name)
    try:
        yield
    finally:
        exit_task(token)


def _bind_process(tracker: Tracker) -> None:
    global _PROCESS
    with _process_lock:
        _PROCESS = tracker


def _unbind_process(tracker: Tracker) -> None:
    global _PROCESS
    with _process_lock:
        if _PROCESS is tracker:
            _PROCESS = None


__all__ = [
    "Stream",
    "Tracker",
    "bind",
    "current",
    "current_task",
    "enter_task",
    "exit_task",
    "task_scope",
    "unbind",
]

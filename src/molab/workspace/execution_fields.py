"""The field law of one attempt's record, ``executions/eNN/execution.json``, and the files beside it.

Immutable fields. ``_IMMUTABLE_FIELDS`` is the union of three named sets:
``_IDENTITY_FIELDS`` (what the attempt is), ``_POST_SEAL_FIELDS`` (the prune
stamp, written only by ``mark_pruned``) and ``_PROVENANCE_FIELDS`` (the
creation-time and start-time facts). The union is composed, not copied, so a
field added to any one set is refused automatically. The transition kernel
refuses all of them in an update. ``start`` is the way into RUNNING and the
only caller that hands start-time provenance to the kernel.
``update_operational`` writes ``executor`` and nothing else, add-only and
never a start-time key. Lifecycle fields (status, seal, evidence) change only
through their own verbs, in :class:`~molab.workspace.execution_repository.ExecutionRepository`,
the one writer of the record.

The status moves only along ``_ALLOWED_TRANSITIONS``. An attempt directory
holds the declared attempt directories plus exactly :data:`ATTEMPT_FILES`.
"""

from __future__ import annotations

from collections.abc import Mapping
from pathlib import PurePosixPath
from types import MappingProxyType

from .domain import (
    TERMINAL_EXECUTION_STATUSES,
    ExecutionStatus,
)
from .execution_dirs import execution_dir_names

JOB_STARTED = "job_started_at"
"""``executor`` key: when the attempt's scheduler job left the queue.

The worker of a remote attempt writes its record on the target, so the record
here stays QUEUED until the attempt comes home. This key is what says before
then that the job is running."""

_ALLOWED_TRANSITIONS: dict[ExecutionStatus, frozenset[ExecutionStatus]] = {
    ExecutionStatus.QUEUED: frozenset({ExecutionStatus.RUNNING}),
    ExecutionStatus.RUNNING: frozenset({ExecutionStatus.FINALIZING}),
    # A terminal status is written only by ``seal`` (and by ``adopt`` /
    # ``merge_remote``). Those writers set
    # ``sealed_at`` in the same update.
    ExecutionStatus.FINALIZING: frozenset(),
    ExecutionStatus.SUCCEEDED: frozenset(),
    ExecutionStatus.FAILED: frozenset(),
    ExecutionStatus.CANCELLED: frozenset(),
    ExecutionStatus.INTERRUPTED: frozenset(),
    ExecutionStatus.STOPPED: frozenset(),
}


_POST_SEAL_FIELDS: frozenset[str] = frozenset({"pruned_at", "pruned_dirs"})


#: The one correction a sealed record takes: an *adopted* attempt's job times.
#: ``adopt`` reads them from file mtimes, and a wrong rule (a directory's own
#: mtime, a script edited after the job) left adopted attempts ending at the
#: moment of adoption. ``ExecutionRepository.retime_adopted`` rewrites these two
#: fields, and only on an attempt whose evidence says ``adopt`` moved it in; an
#: attempt molab ran itself keeps the times it observed.
_ADOPTED_TIME_FIELDS: frozenset[str] = frozenset({"started_at", "finished_at"})


_IDENTITY_FIELDS: frozenset[str] = frozenset(
    {"id", "seq", "run_id", "project_id", "mode", "created_at", "created_by"}
)


_CREATION_PROVENANCE_FIELDS: frozenset[str] = frozenset(
    {
        "based_on_execution_id",
        "bypass_cache",
        "selected_tasks",
        "source",
    }
)


_START_PROVENANCE_FIELDS: frozenset[str] = frozenset(
    {"environment", "workflow_hash", "started_at", "inputs"}
)


_PROVENANCE_FIELDS: frozenset[str] = _CREATION_PROVENANCE_FIELDS | _START_PROVENANCE_FIELDS


_IMMUTABLE_FIELDS: frozenset[str] = _IDENTITY_FIELDS | _POST_SEAL_FIELDS | _PROVENANCE_FIELDS


_OPERATIONAL_FIELDS: frozenset[str] = frozenset({"executor"})


_START_TIME_KEYS: frozenset[str] = frozenset({"host", "pid", "python", "platform"})


_CREATION_FIELDS: frozenset[str] = _IDENTITY_FIELDS | _CREATION_PROVENANCE_FIELDS


_LIFECYCLE_RANK: dict[ExecutionStatus, int] = {
    ExecutionStatus.QUEUED: 0,
    ExecutionStatus.RUNNING: 1,
    ExecutionStatus.FINALIZING: 1,
    **dict.fromkeys(TERMINAL_EXECUTION_STATUSES, 2),
}


_EVIDENCE_FILES = {
    "runtime": "run.log",
    "workflow": "workflow.json",
    "stdout": "stdout.log",
    "stderr": "stderr.log",
    "traceback": "traceback.txt",
}


#: The text logs of one attempt, by the name a reader asks for them with
#: (``molab runs logs --stream``): the attempt's log, its stdio, and the
#: traceback a failure leaves. A view of ``_EVIDENCE_FILES``.
ATTEMPT_LOGS: Mapping[str, str] = MappingProxyType(
    {
        "run": _EVIDENCE_FILES["runtime"],
        "stdout": _EVIDENCE_FILES["stdout"],
        "stderr": _EVIDENCE_FILES["stderr"],
        "traceback": _EVIDENCE_FILES["traceback"],
    }
)


#: The two stdio evidence files of one attempt, by stream: what
#: ``molab.print`` and ``ctx.log("stdout" | "stderr")`` append to through the
#: current execution (D92). A view of ``_EVIDENCE_FILES``, so the names have
#: one home and seal hashes exactly the files that were written.
STDIO_FILES: Mapping[str, str] = MappingProxyType(
    {stream: _EVIDENCE_FILES[stream] for stream in ("stdout", "stderr")}
)


#: The attempt's own log, ``executions/eNN/run.log`` (``ctx.log("run")``).
RUN_LOG_FILENAME: str = _EVIDENCE_FILES["runtime"]


#: The record file of one attempt, ``executions/eNN/execution.json``.
EXECUTION_RECORD_FILENAME = "execution.json"


#: Every file molab writes directly inside an attempt directory: the record
#: and the evidence files (the owner heartbeat is the directory's own mtime). Beside the declared attempt
#: directories (``execution_dirs``) these are the only names an attempt holds.
ATTEMPT_FILES: frozenset[str] = frozenset(
    {
        EXECUTION_RECORD_FILENAME,
        "metrics.mlp.jsonl",
        *_EVIDENCE_FILES.values(),
    }
)


def _adopted_destination(dest: str) -> str:
    """Normalize an adopted path's attempt-relative destination, or refuse it.

    Raises:
        ValueError: *dest* is absolute, escapes the attempt, or does not start
            with a declared attempt directory or an evidence file name.
    """
    rel = PurePosixPath(dest)
    if rel.is_absolute() or ".." in rel.parts or not rel.parts:
        raise ValueError(f"adopted destination must be attempt-relative: {dest!r}")
    head = rel.parts[0]
    if len(rel.parts) == 1 and head in {*_EVIDENCE_FILES.values(), "metrics.mlp.jsonl"}:
        return rel.as_posix()
    if len(rel.parts) > 1 and head in execution_dir_names():
        return rel.as_posix()
    raise ValueError(
        f"adopted destination {dest!r} is neither inside a declared attempt directory "
        f"({sorted(execution_dir_names())}) nor an evidence file ({sorted(_EVIDENCE_FILES.values())})"
    )


def _refuse_immutable_updates(updates: Mapping[str, object]) -> None:
    """Refuse a transition update that names an immutable field.

    Raises:
        ValueError: ``updates`` names a post-seal field, or an identity or
            provenance field.
    """
    post_seal = sorted(_POST_SEAL_FIELDS.intersection(updates))
    if post_seal:
        raise ValueError(f"cannot write post-seal fields in a transition: {post_seal}")
    protected = sorted(_IMMUTABLE_FIELDS.intersection(updates))
    if protected:
        raise ValueError(
            f"cannot write identity or provenance fields in a transition: {protected}; "
            "only create() and start() write them"
        )


__all__ = [
    "ATTEMPT_FILES",
    "ATTEMPT_LOGS",
    "EXECUTION_RECORD_FILENAME",
    "RUN_LOG_FILENAME",
    "STDIO_FILES",
]

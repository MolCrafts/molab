"""What an ended job printed: kept flat in the attempt's ``jobs/``, then molq's own files go."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from mollog import get_logger
from molq import MolqError

from molab.workspace.execution_dirs import JOBS
from molab.workspace.file_store import FileStore

from .staging import MOLQ_JOB_FILES

if TYPE_CHECKING:
    from molab.workspace.fs import FileSystem
    from molab.workspace.run import Run

logger = get_logger(__name__)

STREAMS = (("stdout", "out"), ("stderr", "err"))
"""A job's streams, and the endings of the flat files that keep them."""


def keep_scheduler_output(
    job: Any,  # noqa: ANN401 — a molq ``Job`` handle; molq ships no protocol for it
    mol_run: Run,
    execution_id: str,
    ref: dict[str, str],
) -> bool:
    """Copy an ended job's own stdout / stderr into the attempt's ``jobs/``; whether both are kept.

    molq leaves a job's logs in its files under the attempt's ``jobs/`` on
    the target (``staging.MOLQ_JOB_FILES``), and nothing else holds what the
    job printed before the worker started (a missing interpreter, a failing
    preamble) or what the scheduler said when it ended it (a time limit). The
    attempt keeps them as scheduler evidence, flat as every reader expects:
    ``jobs/<native id>.out`` and ``.err``, read through molq's ``logs.read``
    rather than its file layout. An output molq cannot read (a job the
    scheduler has forgotten) is logged, and :func:`keep_job_files` takes it
    from the files instead; it never stops the seal.
    """
    store = FileStore(
        mol_run.execution_dir(execution_id), fs=mol_run.experiment.project.workspace.fs
    )
    name = ref.get("native_id") or "job"
    kept = True
    for stream, suffix in STREAMS:
        chunks: list[str] = []
        offset = 0
        try:
            while True:
                chunk = job.logs(stream=stream, offset=offset)
                if not chunk["bytes_read"]:
                    break
                chunks.append(chunk["text"])
                offset = chunk["next_offset"]
        except MolqError as exc:
            logger.warning(
                f"run {mol_run.id} attempt {execution_id}: scheduler {stream} of job "
                f"{name} cannot be read through molq: {exc}"
            )
            kept = False
            continue
        store.put(f"{JOBS.name}/{name}.{suffix}", "".join(chunks).encode())
    return kept


def keep_job_files(fs: FileSystem, attempt_dir: str, ref: dict[str, str]) -> None:
    """Keep the output molq could not read from the job's own files, which are home by now."""
    name = ref.get("native_id") or "job"
    for stream, suffix in STREAMS:
        flat = f"{attempt_dir}/{JOBS.name}/{name}.{suffix}"
        if fs.exists(flat):
            continue
        for path in fs.glob(f"{attempt_dir}/{JOBS.name}/{MOLQ_JOB_FILES}", f"jobs/*/{stream}"):
            fs.cp(path, flat)


def release_job_files(fs: FileSystem, jobs_dir: str, mol_run: Run, execution_id: str) -> None:
    """Remove molq's files for an ended job once what molab keeps from them is home.

    They sit in the attempt's ``jobs/`` on the filesystem the job ran on
    (:data:`~molab.plugins.submit_molq.staging.MOLQ_JOB_FILES`); the job's
    stdout / stderr were already kept flat by :func:`keep_scheduler_output`,
    and the attempt is sealed, so nothing reads them again. A removal that
    fails is logged and retried by nothing: the files stay with the attempt.
    """
    path = f"{jobs_dir}/{MOLQ_JOB_FILES}"
    if not fs.exists(path):  # released by an earlier reconcile
        return
    try:
        fs.rm(path, recursive=True)
    except (MolqError, OSError) as exc:
        logger.warning(
            f"run {mol_run.id} attempt {execution_id}: molq job files at {path} "
            f"are not removed: {exc}"
        )

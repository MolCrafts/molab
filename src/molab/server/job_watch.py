"""Follow the scheduler jobs of the attempts this server has shown.

A remote attempt's record stays QUEUED here until its job has ended and its
files are home. Bringing it home takes SSH round trips and may take minutes,
so no request does it: a route that reads a run hands it to :meth:`JobWatch.note`
and answers from the record on disk, and one thread checks every noted attempt
each :data:`POLL_SECONDS`. The thread mirrors what running jobs have written
and drops an attempt once it is sealed.

The thread belongs to the application's lifespan. Without it ``note`` only
collects.
"""

from __future__ import annotations

import threading

from mollog import get_logger
from molq import MolqError

from molab.plugins.submit_molq.submit import (
    job_ref,
    observe_jobs,
    queued_submission,
    reconcile_latest,
)
from molab.workspace.connection import own_client
from molab.workspace.run import Run

logger = get_logger(__name__)

POLL_SECONDS = 15.0


class JobWatch:
    """The attempts away on a scheduler, and the thread that follows them."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._runs: dict[str, Run] = {}
        self._errors: dict[str, str] = {}
        self._wake = threading.Event()
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None

    def note(self, run: Run) -> None:
        """Follow *run* when its newest attempt is a submission not home yet."""
        key = str(run.run_dir)
        if key in self._runs or queued_submission(run) is None:
            return
        with self._lock:
            self._runs = {**self._runs, key: run}
        self._wake.set()

    def tick(self) -> None:
        """Check every noted attempt once."""
        with self._lock:
            runs = dict(self._runs)
        self._ask_together(list(runs.values()))
        for key, run in runs.items():
            if self._stop.is_set():
                return
            if not self._check(key, run):
                self._drop(key)

    def _ask_together(self, runs: list[Run]) -> None:
        """Ask the schedulers of every job in one query; each check then reuses the answer."""
        refs = []
        for run in runs:
            try:
                latest = queued_submission(run)
                ref = None if latest is None else job_ref(latest)
            except Exception:  # broad-ok: the run's own check reports it
                continue
            if ref is not None:
                refs.append(ref)
        if not refs:
            return
        try:
            observe_jobs(refs)
        except MolqError as exc:
            logger.warning(f"the schedulers of {len(refs)} jobs could not be asked: {exc}")

    def _check(self, key: str, run: Run) -> bool:
        """Reconcile one attempt; whether it is still away."""
        try:
            outcome = reconcile_latest(run, follow=True)
        except (KeyError, FileNotFoundError):
            return False  # the run was deleted
        except Exception as exc:
            self._report(key, f"could not check {key}: {type(exc).__name__}: {exc}")
            return True
        if outcome is None:
            return False
        self._report(key, outcome.error)
        return not outcome.record.sealed

    def _report(self, key: str, error: str | None) -> None:
        """Log a run's error once: a target that is out of reach fails every tick."""
        if error is not None and error != self._errors.get(key):
            logger.warning(error)
        kept = {k: v for k, v in self._errors.items() if k != key}
        self._errors = kept if error is None else {**kept, key: error}

    def _drop(self, key: str) -> None:
        with self._lock:
            self._runs = {k: v for k, v in self._runs.items() if k != key}
        self._errors = {k: v for k, v in self._errors.items() if k != key}

    def start(self) -> None:
        """Start the thread (once per application)."""
        self._stop.clear()
        self._thread = threading.Thread(target=self._loop, name="molab-job-watch", daemon=True)
        self._thread.start()

    def stop(self, timeout: float = 2.0) -> None:
        """Ask the thread to end; a check in progress is repeatable, so it is not awaited long."""
        self._stop.set()
        self._wake.set()
        if self._thread is not None:
            self._thread.join(timeout)
        self._thread = None
        with self._lock:
            self._runs = {}
        self._errors = {}

    def _loop(self) -> None:
        with own_client():
            self._follow()

    def _follow(self) -> None:
        while not self._stop.is_set():
            self._wake.clear()
            try:
                self.tick()
            except Exception:
                logger.exception("job watch tick failed")
            # Nothing to follow: sleep until a route notes an attempt.
            self._wake.wait(POLL_SECONDS if self._runs else None)


job_watch = JobWatch()
"""The application's one watch; routes note runs on it, the lifespan runs it."""

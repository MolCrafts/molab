"""The job watch: one run's trouble is its own."""

from __future__ import annotations

from types import SimpleNamespace

import pytest

from molab.server import job_watch
from molab.workspace.errors import WorkspaceFormatError


def test_an_unreadable_run_does_not_stop_the_others(monkeypatch: pytest.MonkeyPatch) -> None:
    checked: list[str] = []

    def reconcile(run: SimpleNamespace, *, follow: bool) -> None:
        del follow
        if run.run_dir == "a":
            raise WorkspaceFormatError("execution.json is not readable")
        checked.append(run.run_dir)

    monkeypatch.setattr(job_watch, "queued_submission", lambda _run: SimpleNamespace())
    monkeypatch.setattr(job_watch, "job_ref", lambda _record: None)
    monkeypatch.setattr(job_watch, "reconcile_latest", reconcile)
    watch = job_watch.JobWatch()
    for name in ("a", "b"):
        watch.note(SimpleNamespace(run_dir=name))

    watch.tick()

    assert checked == ["b"]

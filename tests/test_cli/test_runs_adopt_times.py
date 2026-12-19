"""``molab runs adopt`` times an attempt from what the job wrote.

The research workspace adopted 39 cooling runs whose files all ended on
11 Dec; each attempt still ended at the moment of adoption (18 Dec), and
the project read "307 d" of wall time. Two inputs lied: the product
directory's own mtime (moving files in or out stamps it) and the source
scripts (written or edited after the job). Neither may set the end.
"""

from __future__ import annotations

import json
import os
from datetime import UTC, datetime
from pathlib import Path

from typer.testing import CliRunner

from molab.cli import app
from molab.workspace import Workspace

runner = CliRunner()

STARTED = datetime(2026, 12, 10, 23, 11, tzinfo=UTC).timestamp()
ENDED = datetime(2026, 12, 11, 18, 13, tzinfo=UTC).timestamp()
LATER = datetime(2026, 12, 18, 20, 41, tzinfo=UTC).timestamp()


def _touch(path: Path, when: float, text: str = "x") -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    if not path.is_dir():
        path.write_text(text, encoding="utf-8")
    os.utime(path, (when, when))
    return path


def _lab(tmp_path: Path) -> Path:
    ws = Workspace(tmp_path / "lab")
    ws.materialize()
    ws.add_project("alpha").add_experiment("cool")
    return Path(str(ws.resolve()))


def _adopt(lab: Path, *args: str) -> dict:
    result = runner.invoke(
        app,
        ["runs", "adopt", "seed=1", "-p", "alpha", "-e", "cool", "--params", '{"seed": 1}',
         "--json", "-ws", str(lab), *args],
    )  # fmt: skip
    assert result.exit_code == 0, result.output
    return json.loads(result.stdout)


def test_the_end_is_the_newest_file_the_job_wrote(tmp_path: Path) -> None:
    lab = _lab(tmp_path)
    job = tmp_path / "job"
    _touch(job / "cool" / "input.lmp", STARTED)
    _touch(job / "cool" / "artifacts" / "lammps.log", ENDED)
    # The directories were touched later (an entry pruned), and so was the script.
    os.utime(job / "cool" / "artifacts", (LATER, LATER))
    os.utime(job / "cool", (LATER, LATER))
    script = _touch(tmp_path / "setup.py", LATER, "print('setup')")
    payload = _adopt(lab, "--product", f"cool={job / 'cool'}", "--source", str(script))
    assert datetime.fromisoformat(payload["finished_at"]).timestamp() == ENDED


def test_a_script_older_than_the_products_still_sets_the_start(tmp_path: Path) -> None:
    lab = _lab(tmp_path)
    product = _touch(tmp_path / "out" / "result.txt", ENDED)
    script = _touch(tmp_path / "run.sbatch", STARTED, "#!/bin/bash")
    payload = _adopt(lab, "--product", f"run={product}", "--source", str(script))
    assert datetime.fromisoformat(payload["started_at"]).timestamp() == STARTED
    assert datetime.fromisoformat(payload["finished_at"]).timestamp() == ENDED


def test_the_end_is_never_before_the_start(tmp_path: Path) -> None:
    lab = _lab(tmp_path)
    # The only product predates the script that is said to have made it.
    product = _touch(tmp_path / "out" / "result.txt", STARTED)
    script = _touch(tmp_path / "run.sbatch", STARTED - 3600, "#!/bin/bash")
    payload = _adopt(lab, "--product", f"run={product}", "--source", str(script))
    started = datetime.fromisoformat(payload["started_at"]).timestamp()
    finished = datetime.fromisoformat(payload["finished_at"]).timestamp()
    assert finished >= started


def _adopted(tmp_path: Path, *extra: str) -> tuple[Path, Path]:
    lab = _lab(tmp_path)
    job = tmp_path / "job"
    _touch(job / "cool" / "input.lmp", STARTED)
    _touch(job / "cool" / "artifacts" / "lammps.log", ENDED)
    _touch(tmp_path / "run.sbatch", STARTED)
    payload = _adopt(
        lab, "--product", f"cool={job / 'cool'}", "--source", str(tmp_path / "run.sbatch"), *extra
    )
    return lab, lab / payload["path"]


def _wrongly_adopted(tmp_path: Path) -> tuple[Path, Path]:
    """An attempt as the old rule left it: ending at the moment of adoption (its seal)."""
    lab, attempt = _adopted(tmp_path)
    path = attempt / "execution.json"
    record = json.loads(path.read_text(encoding="utf-8"))
    record["finished_at"] = record["sealed_at"]
    path.write_text(json.dumps(record), encoding="utf-8")
    return lab, attempt


def _record(attempt: Path) -> dict:
    return json.loads((attempt / "execution.json").read_text(encoding="utf-8"))


def _retime(lab: Path, *args: str) -> dict:
    result = runner.invoke(
        app,
        ["runs", "retime", "-p", "alpha", "-e", "cool", "--all", "--json", "-ws", str(lab), *args],
    )
    assert result.exit_code == 0, result.output
    return json.loads(result.stdout)


def test_retime_corrects_an_adopted_end_and_nothing_else(tmp_path: Path) -> None:
    lab, attempt = _wrongly_adopted(tmp_path)
    before = _record(attempt)
    assert before["finished_at"] == before["sealed_at"]

    preview = _retime(lab, "--dry-run")
    assert [row["outcome"] for row in preview["attempts"]] == ["would retime"]
    assert _record(attempt) == before

    out = _retime(lab)
    assert [row["outcome"] for row in out["attempts"]] == ["retimed"]
    after = _record(attempt)
    assert datetime.fromisoformat(after["finished_at"]).timestamp() == ENDED
    assert datetime.fromisoformat(after["started_at"]).timestamp() == STARTED
    changed = {key for key in before if before[key] != after[key]}
    assert changed == {"finished_at"}

    # Running it again changes nothing.
    assert [row["outcome"] for row in _retime(lab)["attempts"]] == ["unchanged"]


def test_retime_ignores_a_file_changed_after_the_seal(tmp_path: Path) -> None:
    lab, attempt = _wrongly_adopted(tmp_path)
    # Someone appended to a product after adoption: not the job's time.
    future = datetime.now(UTC).timestamp() + 3600
    os.utime(attempt / "out" / "cool" / "input.lmp", (future, future))
    _retime(lab)
    assert datetime.fromisoformat(_record(attempt)["finished_at"]).timestamp() == ENDED


def test_observed_times_are_never_rewritten(tmp_path: Path) -> None:
    import pytest

    from molab.workspace.domain import EvidenceRef

    lab, _attempt = _wrongly_adopted(tmp_path)
    ws = Workspace(lab)
    run = ws.get_project("alpha").get_experiment("cool").list_runs()[0]
    repo = run._execution_repository()
    execution = repo.get("e01")
    # The same record without adopted evidence: an attempt molab ran itself.
    repo._write_state(
        execution.model_copy(
            update={
                "evidence": tuple(
                    EvidenceRef(**{**ref.model_dump(), "kind": "file"})
                    for ref in execution.evidence
                )
            }
        )
    )
    when = datetime.fromtimestamp(ENDED, UTC)
    with pytest.raises(ValueError, match="not adopted"):
        repo.retime_adopted("e01", started_at=when, finished_at=when)
    with pytest.raises(ValueError, match="before it starts"):
        repo.retime_adopted(
            "e01", started_at=when, finished_at=datetime.fromtimestamp(STARTED, UTC)
        )


def test_an_end_given_with_finished_is_kept(tmp_path: Path) -> None:
    # Copied files carry the copy's time; the caller read the end from the job's log.
    lab, attempt = _adopted(tmp_path, "--finished", datetime.fromtimestamp(LATER, UTC).isoformat())
    before = _record(attempt)
    assert [row["outcome"] for row in _retime(lab)["attempts"]] == ["kept"]
    assert _record(attempt) == before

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

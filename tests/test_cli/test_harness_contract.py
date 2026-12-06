"""Cross-repo contract: the molcrafts-harness hooks, run against the real ``molab``.

``../molcrafts-harness/hooks/hooks.json`` holds no code. Each hook is one shell
command that hands the agent's event to ``molab check hook`` and prints what
molab says. This test runs those commands with real PreToolUse / PostToolUse /
Stop events and this checkout's ``molab`` first on ``PATH``, so a change to the
event handling or the answer JSON that breaks an agent fails here.

Skipped when the sibling checkout is absent or ``molab`` cannot start in this
environment. The subprocess inherits ``os.environ`` (``PYTHONPATH`` included).
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

import pytest

from molab import frontmatter
from molab.workspace import Workspace

pytestmark = pytest.mark.integration

HOOKS = Path(__file__).resolve().parents[2].parent / "molcrafts-harness" / "hooks" / "hooks.json"
MOLAB = Path(sys.executable).parent / "molab"


def _env() -> dict[str, str]:
    return {**os.environ, "PATH": f"{MOLAB.parent}{os.pathsep}{os.environ.get('PATH', '')}"}


@pytest.fixture(scope="module")
def hooks() -> dict[str, str]:
    """The command hooks.json runs for each event."""
    if not HOOKS.is_file():
        pytest.skip(f"sibling harness checkout absent: {HOOKS}")
    if not MOLAB.is_file():
        pytest.skip(f"no molab executable beside {sys.executable}")
    probe = subprocess.run(
        [str(MOLAB), "--version"], capture_output=True, text=True, env=_env(), check=False
    )
    if probe.returncode != 0:
        pytest.skip(f"molab cannot start here: {probe.stderr.strip()[-200:]}")
    declared = json.loads(HOOKS.read_text(encoding="utf-8"))["hooks"]
    return {name: groups[0]["hooks"][0]["command"] for name, groups in declared.items()}


def _hook(hooks: dict[str, str], event: dict[str, Any]) -> dict[str, Any] | None:
    done = subprocess.run(
        ["sh", "-c", hooks[event["hook_event_name"]]],
        input=json.dumps(event),
        capture_output=True,
        text=True,
        env=_env(),
        check=True,
        timeout=120,
    )
    return json.loads(done.stdout) if done.stdout.strip() else None


@pytest.fixture(autouse=True)
def _isolated_sessions(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """molab keeps each session's write set under ``~/.molab/check``; keep the test's out of it."""
    monkeypatch.setenv("MOLAB_SESSION_DIR", str(tmp_path / "sessions"))


@pytest.fixture
def lab(tmp_path: Path) -> Path:
    ws = Workspace(tmp_path / "lab")
    ws.materialize()
    run = ws.add_project("p").add_experiment("e").add_run(params={"t": 1})
    run_dir = Path(str(run.resolve()))
    run_dir.rename(run_dir.parent / "x")
    return Path(str(ws.resolve()))


def _event(name: str, cwd: Path, **more: Any) -> dict[str, Any]:
    return {"hook_event_name": name, "session_id": "contract", "cwd": str(cwd), **more}


def _write(path: Path, content: str, cwd: Path) -> dict[str, Any]:
    tool_input = {"file_path": str(path), "content": content}
    return _event("PreToolUse", cwd, tool_name="Write", tool_input=tool_input)


def test_an_edited_record_frontmatter_is_denied(hooks: dict[str, str], lab: Path) -> None:
    index = lab / "projects" / "p" / "experiments" / "e" / "runs" / "x" / "index.md"
    meta, body = frontmatter.split(index.read_text(encoding="utf-8"))
    meta["parameters"] = {"t": 2}

    answer = _hook(hooks, _write(index, frontmatter.dump(meta, body), lab))

    assert answer is not None
    out = answer["hookSpecificOutput"]
    assert out["hookEventName"] == "PreToolUse"
    assert out["permissionDecision"] == "deny"
    assert "molab workspace record write -p p -e e --run x" in out["permissionDecisionReason"]


def test_a_session_is_held_to_the_files_it_wrote(hooks: dict[str, str], lab: Path) -> None:
    stop = _event("Stop", lab)
    (lab / "projects" / "p" / "old.txt").write_text("someone else's debt", encoding="utf-8")
    note = lab / "projects" / "p" / "knowledges" / "n.md"
    good = "---\nclass: Note\nname: n\n---\nbody\n"
    bad = "---\nclass: Note\nname: n\nbogus: 1\n---\nbody\n"

    assert _hook(hooks, stop) is None  # nothing written yet: nothing owed

    # The gate lets the write through; what it leaves on disk is the session's to keep legal.
    assert _hook(hooks, _write(note, bad, lab)) is None
    note.parent.mkdir(exist_ok=True)
    note.write_text(bad, encoding="utf-8")
    answer = _hook(hooks, stop)

    assert answer is not None and answer["decision"] == "block"
    assert "knowledge.fields" in answer["reason"]
    assert "projects/p/knowledges/n.md" in answer["reason"]
    assert "old.txt" not in answer["reason"]
    again = _hook(hooks, {**stop, "stop_hook_active": True})
    assert again is not None and again["decision"] == "block"

    note.write_text(good, encoding="utf-8")
    assert _hook(hooks, stop) is None


def test_what_a_program_wrote_is_reported_after_the_command(
    hooks: dict[str, str], lab: Path
) -> None:
    exp = lab / "projects" / "p" / "experiments" / "e"
    shell = {"tool_name": "Bash", "tool_input": {"command": "python make.py"}, "tool_use_id": "t1"}

    assert _hook(hooks, _event("PreToolUse", exp, **shell)) is None
    time.sleep(0.05)
    (exp / "plot.png").write_text("x", encoding="utf-8")
    answer = _hook(hooks, _event("PostToolUse", exp, **shell))

    assert answer is not None and answer["decision"] == "block"
    assert "layout.stray" in answer["reason"] and "plot.png" in answer["reason"]
    held = _hook(hooks, _event("Stop", exp))
    assert held is not None and "plot.png" in held["reason"]
    (exp / "plot.png").unlink()
    assert _hook(hooks, _event("Stop", exp)) is None

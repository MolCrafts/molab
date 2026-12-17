"""Exercise the actual sibling harness stop command with molab on PATH."""

from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path
from typing import Any

import pytest

from molab.workspace import Workspace

pytestmark = pytest.mark.integration

HOOKS = Path(__file__).resolve().parents[2].parent / "molcrafts-harness" / "hooks" / "hooks.json"


@pytest.fixture(scope="module")
def hooks() -> dict[str, str]:
    """The command hooks.json runs for each event."""
    if not HOOKS.is_file():
        pytest.skip(f"sibling harness checkout absent: {HOOKS}")
    if not shutil.which("molab"):
        pytest.skip("molab is not on PATH")
    declared = json.loads(HOOKS.read_text(encoding="utf-8"))["hooks"]
    return {name: groups[0]["hooks"][0]["command"] for name, groups in declared.items()}


def _hook(hooks: dict[str, str], event: dict[str, Any]) -> dict[str, Any] | None:
    done = subprocess.run(
        ["sh", "-c", hooks[event["hook_event_name"]]],
        input=json.dumps(event),
        capture_output=True,
        text=True,
        check=True,
        timeout=120,
    )
    return json.loads(done.stdout) if done.stdout.strip() else None


def test_stop(hooks: dict[str, str], tmp_path: Path) -> None:
    assert set(hooks) == {"Stop"}
    ws = Workspace(tmp_path / "lab")
    ws.materialize()
    cwd = Path(str(ws.add_project("p").add_experiment("e").resolve()))
    data = Path(__file__).parents[1] / "data/hooks"
    event = json.loads((data / "claude.json").read_text())
    event.update(cwd=str(cwd), transcript_path=str(data / "claude.jsonl"))
    subprocess.run(["sh", "-c", "touch shell.py"], cwd=cwd, check=True)
    block = _hook(hooks, event)
    assert block and block["decision"] == "block" and "shell.py" in block["reason"]
    (cwd / "shell.py").unlink()
    assert _hook(hooks, event) is None

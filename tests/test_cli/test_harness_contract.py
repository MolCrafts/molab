"""Exercise the actual sibling harness stop commands with molab on PATH."""

from __future__ import annotations

import json
import os
import shutil
import subprocess
from pathlib import Path
from typing import Any

import pytest

from molab.workspace import Workspace

pytestmark = pytest.mark.integration

HOOKS = Path(__file__).resolve().parents[2].parent / "molcrafts-harness/hooks/hooks.json"
DATA = Path(__file__).parents[1] / "data/hooks"


def _missing(reason: str) -> None:
    """CI checks the harness out (.github/ci.toml), so there a skip would hide the contract."""
    if os.environ.get("CI"):
        pytest.fail(reason)
    pytest.skip(reason)


@pytest.fixture(params=["claude", "codex"])
def host(request: pytest.FixtureRequest) -> str:
    if not HOOKS.is_file():
        _missing(f"sibling harness checkout absent: {HOOKS}")
    if not shutil.which("molab"):
        _missing("molab is not on PATH")
    return request.param


def _hook(event: dict[str, Any]) -> dict[str, Any] | None:
    """What the command the harness registers for this event answers."""
    groups = json.loads(HOOKS.read_text(encoding="utf-8"))["hooks"][event["hook_event_name"]]
    done = subprocess.run(
        ["sh", "-c", groups[0]["hooks"][0]["command"]],
        input=json.dumps(event),
        capture_output=True,
        text=True,
        check=True,
        timeout=120,
    )
    return json.loads(done.stdout) if done.stdout.strip() else None


@pytest.mark.parametrize("name", ["Stop", "SubagentStop"])
def test_stop(host: str, name: str, tmp_path: Path) -> None:
    ws = Workspace(tmp_path / "lab")
    ws.materialize()
    cwd = Path(str(ws.add_project("p").add_experiment("e").resolve()))
    record = tmp_path / "session.jsonl"
    record.write_text((DATA / f"{host}.jsonl").read_text().replace("CWD", str(cwd)))
    event = json.loads((DATA / f"{host}.json").read_text())
    event.update(cwd=str(cwd), hook_event_name=name, transcript_path=str(record))
    if name == "SubagentStop":
        event["agent_transcript_path"] = str(record)
    (cwd / "shell.py").touch()
    block = _hook(event)
    assert block and block["decision"] == "block" and "shell.py" in block["reason"]
    (cwd / "shell.py").unlink()
    assert _hook(event) is None

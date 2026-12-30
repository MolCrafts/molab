"""Stop fixtures exercise the records each host actually supplies."""

import json
import os
from pathlib import Path

import pytest

from molab.services.agent_hook import answer
from molab.workspace import Workspace

DATA = Path(__file__).parents[1] / "data/hooks"
START = 1767225602


@pytest.mark.parametrize("host", ["claude", "claude-child", "codex", "codex-child", "dsh"])
def test_stop(host: str, tmp_path: Path) -> None:
    ws = Workspace(tmp_path / "lab")
    ws.materialize()
    exp = ws.add_project("p").add_experiment("e")
    cwd = Path(str(exp.resolve()))
    source, _, child = host.partition("-")
    event = json.loads((DATA / f"{source}.json").read_text())
    event["cwd"] = str(cwd)
    if host == "dsh":
        event["cwd"] = str(tmp_path)
        event["dsh_events"][0]["data"]["cwd"] = str(cwd)
    if host != "dsh":
        record = tmp_path / "session.jsonl"
        record.write_text((DATA / f"{source}.jsonl").read_text().replace("CWD", str(cwd)))
        if child:
            parent = tmp_path / "parent.jsonl"
            parent.touch()
            event.update(
                hook_event_name="SubagentStop",
                transcript_path=str(parent),
                agent_transcript_path=str(record),
            )
        else:
            event["transcript_path"] = str(record)
    debt = cwd / "debt.py"
    debt.touch()
    os.utime(debt, (START - 1, START - 1))
    for name in ("new.py", "edited.py", "shell.py"):
        target = cwd / name
        target.touch()
        stamp = START if name == "shell.py" else START - 1
        os.utime(target, (stamp, stamp))
    result = answer(event)
    assert result and result["decision"] == "block"
    reason = result["reason"]
    assert "Fix" in reason and "molab runs adopt" in reason
    assert "debt.py" not in reason
    assert answer({**event, "stop_hook_active": True}) == result
    for name in ("new.py", "edited.py", "shell.py"):
        assert name in reason
        (cwd / name).unlink()
    assert answer(event) is None
    (cwd / "scratch").mkdir(exist_ok=True)
    (cwd / "scratch" / "new.py").touch()
    event["cwd"] = str(cwd / "scratch")
    if host == "dsh":
        event["dsh_events"][0]["data"]["cwd"] = event["cwd"]
    assert answer(event) is None


def test_notebook_and_multiedit_are_checked_without_a_shell(tmp_path: Path) -> None:
    ws = Workspace(tmp_path / "lab")
    ws.materialize()
    cwd = Path(str(ws.add_project("p").resolve()))
    (cwd / "plot.ipynb").touch()
    (cwd / "other.ipynb").touch()
    (cwd / "knowledges" / "notes.md").write_text("missing class")
    event = json.loads((DATA / "claude.json").read_text())
    event.update(cwd=str(cwd), transcript_path=str(DATA / "edits.jsonl"))
    result = answer(event)
    assert result
    assert "plot.ipynb" in result["reason"]
    assert "notes.md" in result["reason"]
    assert "molab knowledge write" in result["reason"]
    assert "other.ipynb" not in result["reason"]

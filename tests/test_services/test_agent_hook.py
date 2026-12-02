"""``services.agent_hook`` — an agent's hook event in, the hook's answer out."""

from __future__ import annotations

import time
from pathlib import Path
from typing import Any

import pytest

from molab.services import session_check
from molab.services.agent_hook import answer
from molab.workspace import Workspace


@pytest.fixture(autouse=True)
def _sessions(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv(session_check.SESSION_DIR_ENV, str(tmp_path / "sessions"))


@pytest.fixture
def exp(tmp_path: Path) -> Path:
    ws = Workspace(tmp_path / "lab")
    ws.materialize()
    ws.add_project("alpha").add_experiment("sweep").add_run(params={"t": 1})
    return Path(str(ws.resolve())) / "projects" / "alpha" / "experiments" / "sweep"


def _tool(name: str, tool_input: dict[str, Any], cwd: Path, **more: Any) -> dict[str, Any]:
    return {
        "hook_event_name": "PreToolUse",
        "session_id": "s1",
        "cwd": str(cwd),
        "tool_name": name,
        "tool_input": tool_input,
        "tool_use_id": "t1",
        **more,
    }


def _denied(said: dict[str, Any] | None) -> str:
    assert said is not None
    out = said["hookSpecificOutput"]
    assert (out["hookEventName"], out["permissionDecision"]) == ("PreToolUse", "deny")
    return out["permissionDecisionReason"]


class TestBeforeAWrite:
    def test_a_stray_write_is_denied_with_the_command_to_use(self, exp: Path) -> None:
        said = answer(_tool("Write", {"file_path": str(exp / "plot.py"), "content": "x"}, exp))
        assert "molab runs adopt" in _denied(said)

    def test_a_legal_write_is_let_through_and_remembered(self, exp: Path) -> None:
        target = exp / "scratch" / "plot.py"
        assert answer(_tool("Write", {"file_path": str(target), "content": "x"}, exp)) is None
        assert any(
            path.endswith("scratch/plot.py")
            for paths in session_check.written("s1").values()
            for path in paths
        )

    def test_an_edit_is_judged_by_the_content_it_leaves(self, exp: Path) -> None:
        index = exp / "index.md"
        line = next(row for row in index.read_text().splitlines() if row.startswith("id:"))
        event = _tool(
            "Edit", {"file_path": str(index), "old_string": line, "new_string": "id: other"}, exp
        )
        assert "index.md" in _denied(answer(event))

    def test_grok_names_and_keys_are_read(self, exp: Path) -> None:
        event = {
            "hookEventName": "PreToolUse",
            "sessionId": "s1",
            "toolName": "write",
            "toolInput": {"path": str(exp / "plot.py"), "contents": "x"},
        }
        assert "molab runs adopt" in _denied(answer(event))

    def test_a_write_molab_cannot_read_is_denied(self, exp: Path) -> None:
        assert "no file path" in _denied(answer(_tool("Write", {"content": "x"}, exp)))
        cut = _tool(
            "Write", {"file_path": str(exp / "scratch" / "a.py")}, exp, tool_input_truncated=True
        )
        assert "truncated" in _denied(answer(cut))

    def test_a_shell_command_is_judged_by_what_it_names(self, exp: Path) -> None:
        assert "molab runs adopt" in _denied(
            answer(_tool("Bash", {"command": "cp /tmp/a.py plot.py"}, exp))
        )
        assert answer(_tool("Bash", {"command": "mkdir -p scratch/a"}, exp)) is None
        assert answer(_tool("Bash", {"command": "  "}, exp)) is None
        cut = _tool("Bash", {"command": "mv a b"}, exp, tool_input_truncated=True)
        assert "truncated" in _denied(answer(cut))

    def test_other_tools_and_other_events_get_no_answer(self, exp: Path) -> None:
        assert answer(_tool("Read", {"file_path": str(exp / "plot.py")}, exp)) is None
        assert (
            answer({"hook_event_name": "SessionStart", "session_id": "s1", "cwd": str(exp)}) is None
        )

    def test_outside_a_workspace_nothing_is_denied_or_remembered(self, tmp_path: Path) -> None:
        assert (
            answer(
                _tool("Write", {"file_path": str(tmp_path / "a.json"), "content": "{}"}, tmp_path)
            )
            is None
        )
        assert answer(_tool("Bash", {"command": "python make.py > out.txt"}, tmp_path)) is None
        assert not session_check.session_dir().exists()


class TestAfterAShellCommand:
    def _run(self, exp: Path, command: str, effect: Any) -> dict[str, Any] | None:
        assert answer(_tool("Bash", {"command": command}, exp)) is None
        time.sleep(0.05)  # a file's timestamp comes from a coarser clock than the mark's
        effect()
        return answer(
            {**_tool("Bash", {"command": command}, exp), "hook_event_name": "PostToolUse"}
        )

    def test_what_a_program_left_in_the_wrong_place_comes_back_at_once(
        self, exp: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        # The slack that covers a network filesystem's clock would reach back to old.txt here.
        monkeypatch.setattr("molab.services.workspace_check.MTIME_SLACK", 0.0)
        (exp / "old.txt").write_text("someone else's, from before")
        time.sleep(0.05)
        said = self._run(exp, "python make.py", lambda: (exp / "plot.png").write_text("x"))
        assert said is not None and said["decision"] == "block"
        assert "plot.png" in said["reason"] and "old.txt" not in said["reason"]

    def test_and_the_session_stays_held_to_it_until_it_is_gone(self, exp: Path) -> None:
        self._run(exp, "python make.py", lambda: (exp / "plot.png").write_text("x"))
        stop = {"hook_event_name": "Stop", "session_id": "s1", "cwd": str(exp)}
        held = answer(stop)
        assert held is not None and held["decision"] == "block" and "plot.png" in held["reason"]
        assert answer({**stop, "stop_hook_active": True}) is not None
        (exp / "plot.png").unlink()
        assert answer(stop) is None

    def test_a_command_that_leaves_the_workspace_legal_gets_no_answer(self, exp: Path) -> None:
        def effect() -> None:
            (exp / "scratch").mkdir(exist_ok=True)
            (exp / "scratch" / "out.txt").write_text("x")

        assert self._run(exp, "python make.py", effect) is None

    def test_a_command_outside_any_workspace_is_not_audited(self, tmp_path: Path) -> None:
        assert self._run(tmp_path, "python make.py", lambda: None) is None
        assert not session_check.session_dir().exists()


class TestStop:
    def test_a_session_that_wrote_nothing_stops(self, exp: Path) -> None:
        (exp / "old.txt").write_text("x")
        assert answer({"hook_event_name": "Stop", "session_id": "s1", "cwd": str(exp)}) is None

    def test_an_event_without_a_session_owes_nothing(self, exp: Path) -> None:
        assert answer({"hook_event_name": "Stop", "cwd": str(exp)}) is None
        assert "molab runs adopt" in _denied(
            answer(
                {
                    **_tool("Write", {"file_path": str(exp / "plot.py"), "content": "x"}, exp),
                    "session_id": "",
                }
            )
        )

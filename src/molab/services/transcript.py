"""Read host records at stop. Never execute commands or replay patches."""

from __future__ import annotations

import json
import shlex
from collections.abc import Iterable, Mapping
from datetime import datetime
from pathlib import Path
from typing import Any
from urllib.parse import unquote, urlsplit

from molab.services.command_paths import named_paths

Row = Mapping[str, Any]


class SessionWrites:
    """Explicit targets and the earliest shell start for each named location."""

    def __init__(self) -> None:
        self.files: set[Path] = set()
        self.since: dict[Path, float] = {}

    def shell(self, command: str, cwd: Path, start: float) -> None:
        self.since[cwd] = min(start, self.since.get(cwd, start))
        for name in named_paths(command, str(cwd)):
            location = _directory(Path(name))
            if location is not None and location != cwd:
                self.since[location] = min(start, self.since.get(location, start))


def _directory(path: Path) -> Path | None:
    """The directory an operand names: itself, or a removed file's surviving parent.

    An argument can be arbitrary text, such as an inline script. Text the
    filesystem cannot even look up (too long, an embedded NUL) names no
    location.
    """
    try:
        if path.is_dir():
            return path
        return path.parent if path.parent.is_dir() else None
    except (OSError, ValueError):
        return None


def _claude(rows: Iterable[Row], cwd: Path) -> SessionWrites:
    writes = SessionWrites()
    edits: dict[str, Path] = {}
    for row in rows:
        if row.get("type") not in {"assistant", "user"}:
            continue
        base = cwd / row.get("cwd", ".")
        content = row["message"]["content"]
        if isinstance(content, str):
            continue
        for block in content:
            if block["type"] == "tool_result" and block.get("is_error"):
                edits.pop(block["tool_use_id"], None)
            if block["type"] != "tool_use":
                continue
            tool = block["name"]
            data = block["input"]
            if tool in {"Write", "Edit", "MultiEdit", "NotebookEdit"}:
                key = "notebook_path" if tool == "NotebookEdit" else "file_path"
                edits[block["id"]] = base / data[key]
            elif tool == "Bash":
                start = datetime.fromisoformat(row["timestamp"]).timestamp()
                writes.shell(data["command"], base / data.get("cwd", "."), start)
    writes.files.update(edits.values())
    return writes


def _codex(rows: Iterable[Row], cwd: Path) -> SessionWrites:
    writes = SessionWrites()
    for row in rows:
        if row["type"] != "event_msg":
            continue
        payload = row["payload"]
        if payload["type"] != "item_completed":
            continue
        item = payload["item"]
        if item["type"] == "FileChange" and item["status"] == "completed":
            for path, change in item["changes"].items():
                if change["type"] != "delete":
                    writes.files.add(cwd / (change.get("move_path") or path))
        elif item["type"] == "CommandExecution":
            location = urlsplit(item["cwd"])
            if location.scheme and location.scheme != "file":
                continue
            base = Path(unquote(location.path) if location.scheme else location.path)
            argv = item["command"]
            # The launcher stores [shell, -lc, script] for a shell invocation.
            command = argv[-1] if len(argv) == 3 and argv[1] in {"-lc", "-c"} else shlex.join(argv)
            writes.shell(command, base, payload["started_at_ms"] / 1000)
    return writes


def _dsh(rows: Iterable[Row], cwd: Path | None) -> SessionWrites:
    writes = SessionWrites()
    edits: dict[str, Path] = {}
    for row in rows:
        data = row["data"]
        kind = row["type"]
        if kind == "working-directory/change":
            cwd = Path(data["cwd"])
        elif kind == "tool/result":
            message = data["message"]
            if message.get("isError"):
                edits.pop(message["source"]["callId"], None)
        elif kind == "tool/ptc-dispatch" and data["isError"]:
            edits.pop(data["subCallId"], None)
        elif kind in {"tool/call", "tool/ptc-dispatch-start"}:
            name = data["name"]
            if name not in {"write", "edit", "bash"}:
                continue
            if cwd is None:
                raise ValueError("DSH tool call has no working directory")
            native = kind == "tool/call"
            args = json.loads(data["arguments"]) if native else data["arguments"]
            if name == "bash":
                writes.shell(args["command"], cwd / args.get("workdir", "."), row["time"] / 1000)
            else:
                edits[data["callId" if native else "subCallId"]] = cwd / args["file_path"]
    writes.files.update(edits.values())
    return writes


def read_stop(event: Row) -> SessionWrites:
    """Read the stopping agent's own log, excluding the parent's transcript."""
    if "dsh_events" in event:
        return _dsh(event["dsh_events"], Path(event["cwd"]) if event.get("cwd") else None)
    cwd = Path(event["cwd"])
    child = event["hook_event_name"] == "SubagentStop"
    path = event["agent_transcript_path" if child else "transcript_path"]
    reader = _codex if child or "turn_id" in event else _claude
    with Path(path).open(encoding="utf-8") as stream:
        return reader((json.loads(line) for line in stream if line.strip()), cwd)

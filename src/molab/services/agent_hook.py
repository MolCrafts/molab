"""An agent hook event in, the hook's answer out (``molab check hook``).

A coding agent's hook hands its event to molab and prints what molab says.
Everything the hook would otherwise have to know lives here: which tools
write files and which run a shell, where each tool keeps the path and the new
content, and the JSON the agent expects back. The rules themselves are not
here; they are :mod:`molab.services.workspace_check`, and what a session owes
is :mod:`molab.services.session_check`.

* ``PreToolUse``: a file edit is checked with the content the file would have,
  a shell command with what it names. A refusal denies the call.
* ``PostToolUse`` of a shell command: what the command left illegal is handed
  back to the agent at once.
* ``Stop``: the stop is blocked while a file this session wrote is illegal.

The event and answer shapes are Claude Code's; Grok's tool names and its
camelCase keys are read too.
"""

from __future__ import annotations

import posixpath
from collections.abc import Mapping
from pathlib import Path
from typing import Any, Final

from molab.services import session_check, workspace_check
from molab.services.workspace_check import Verdict

__all__ = ["answer"]

_WRITE_TOOLS: Final = frozenset({"Write", "write"})
_EDIT_TOOLS: Final = frozenset(
    {"Edit", "MultiEdit", "search_replace", "hashline_edit", "StrReplace"}
)
_NOTEBOOK_TOOLS: Final = frozenset({"NotebookEdit", "EditNotebook"})
_SHELL_TOOLS: Final = frozenset({"Bash", "run_terminal_command", "Shell"})
_PATH_KEYS: Final = (
    "file_path",
    "filePath",
    "path",
    "notebook_path",
    "notebookPath",
    "target_notebook",
    "targetNotebook",
)
_CONTENT_KEYS: Final = ("content", "contents")
#: How many issues a block spells out.
_SHOWN: Final = 20


def _get(event: Mapping[str, Any], snake: str, camel: str, default: object = None) -> object:
    if snake in event:
        return event[snake]
    return event.get(camel, default)


def _text(data: Mapping[str, Any], keys: tuple[str, ...]) -> str | None:
    for key in keys:
        value = data.get(key)
        if isinstance(value, str) and (value.strip() or keys is _CONTENT_KEYS):
            return value
    return None


def _proposed(tool: str, data: Mapping[str, Any], path: str) -> str | None:
    """The file's full content after the edit, or None when it cannot be known."""
    given = _text(data, _CONTENT_KEYS)
    if tool not in _EDIT_TOOLS:
        return given
    edits = data.get("edits") if tool == "MultiEdit" else [data]
    if not isinstance(edits, list) or not all(isinstance(edit, Mapping) for edit in edits):
        return None
    try:
        text = Path(path).read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError):
        return given
    for edit in edits:
        if "old_string" not in edit:
            return None
        old, new = str(edit.get("old_string", "")), str(edit.get("new_string", ""))
        text = text.replace(old, new) if edit.get("replace_all") else text.replace(old, new, 1)
    return text


def _words(verdict: Verdict) -> str:
    lines = [verdict.reason or "molab refused this change."]
    if verdict.command:
        lines.append(f"Use: {verdict.command}")
    lines.extend(
        f"- [{issue.rule}] {issue.path}: {issue.hint}" for issue in verdict.issues[:_SHOWN]
    )
    return "\n".join(lines)


def _deny(text: str) -> dict[str, Any]:
    return {
        "hookSpecificOutput": {
            "hookEventName": "PreToolUse",
            "permissionDecision": "deny",
            "permissionDecisionReason": text,
        }
    }


def _block(verdict: Verdict) -> dict[str, Any] | None:
    return None if verdict.allowed else {"decision": "block", "reason": _words(verdict)}


def _cwd(event: Mapping[str, Any], data: Mapping[str, Any]) -> str:
    base = str(_get(event, "cwd", "cwd") or Path.cwd())
    own = data.get("cwd")
    chosen = str(Path(own).expanduser()) if isinstance(own, str) and own else base
    return posixpath.normpath(posixpath.join(base, chosen))


def _before(event: Mapping[str, Any], session: str | None) -> dict[str, Any] | None:
    tool = str(_get(event, "tool_name", "toolName", "") or "")
    raw = _get(event, "tool_input", "toolInput", {})
    data: Mapping[str, Any] = raw if isinstance(raw, Mapping) else {}
    cut = bool(_get(event, "tool_input_truncated", "toolInputTruncated", False))
    if tool in _SHELL_TOOLS:
        command = data.get("command")
        if not isinstance(command, str) or not command.strip():
            return None
        if cut:
            return _deny("This command was truncated, so molab cannot check its paths.")
        cwd = _cwd(event, data)
        if session is None:
            verdict = workspace_check.check_command(command, cwd)
        else:
            verdict = session_check.check_command(session, command, cwd)
            session_check.mark(session, str(_get(event, "tool_use_id", "toolUseId", "")), cwd)
        return None if verdict.allowed else _deny(_words(verdict))
    if tool in _WRITE_TOOLS | _EDIT_TOOLS | _NOTEBOOK_TOOLS:
        if cut:
            return _deny("This edit was truncated, so molab cannot check it.")
        path = _text(data, _PATH_KEYS)
        if path is None:
            return _deny("This edit has no file path molab can check.")
        op = "write" if tool in _WRITE_TOOLS else "edit"
        content = _proposed(tool, data, path)
        if session is None:
            verdict = workspace_check.check_path(path, op, content)
        else:
            verdict = session_check.check_path(session, path, op, content)
        return None if verdict.allowed else _deny(_words(verdict))
    return None


def answer(event: Mapping[str, Any]) -> dict[str, Any] | None:
    """The hook's answer to *event*, or None when there is nothing to say.

    Args:
        event: The hook event as the agent sent it (``hook_event_name``,
            ``session_id``, ``cwd``, and for a tool event ``tool_name`` /
            ``tool_input`` / ``tool_use_id``).

    Returns:
        For ``PreToolUse`` a deny, for ``PostToolUse`` and ``Stop`` a block
        with molab's reason and issues, else None. An event with no session id
        is still checked before a write, and owes nothing afterwards.
    """
    name = str(_get(event, "hook_event_name", "hookEventName", "") or "")
    raw = _get(event, "session_id", "sessionId")
    session = raw if isinstance(raw, str) and raw.strip() else None
    if name == "PreToolUse":
        return _before(event, session)
    if session is None:
        return None
    if name == "PostToolUse":
        if str(_get(event, "tool_name", "toolName", "") or "") not in _SHELL_TOOLS:
            return None
        key = str(_get(event, "tool_use_id", "toolUseId", ""))
        return _block(session_check.audit(session, key))
    if name == "Stop":
        return _block(session_check.check_session(session))
    return None

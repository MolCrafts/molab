"""Translate a stop event into repair instructions for the agent."""

from collections.abc import Mapping
from typing import Any, Final

from molab.services.session_check import check_session
from molab.services.transcript import read_stop

_SHOWN: Final = 20


def answer(event: Mapping[str, Any]) -> dict[str, str] | None:
    """Block every attempted stop until the session's files are legal."""
    if event["hook_event_name"] not in {"Stop", "SubagentStop"}:
        return None
    verdict = check_session(read_stop(event))
    if verdict.allowed:
        return None
    lines = [
        "Fix these workspace errors before finishing. Follow the repair instructions for each file."
    ]
    if verdict.root:
        lines.append(f"Workspace: {verdict.root}")
    for issue in verdict.issues[:_SHOWN]:
        lines.append(f"- [{issue.rule}] {issue.path}: {issue.detail} {issue.hint}".rstrip())
    if len(verdict.issues) > _SHOWN:
        lines.append(f"{len(verdict.issues) - _SHOWN} more errors remain.")
    return {"decision": "block", "reason": "\n".join(lines)}

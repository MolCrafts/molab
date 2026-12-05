"""The writers an :class:`~molab.workspace.execution_context.ExecutionContext` hands out.

``ctx.register(data)`` writes in-memory *data* to a file first
(:func:`write_payload`); ``ctx.log(name)`` appends to one evidence log of the attempt (``run.log``,
``stdout.log``, ``stderr.log``); ``ctx.checkpoint(name, data=…)`` writes a
resumable payload under ``checkpoints/``. Neither is an asset. Every write
respects the attempt's seal.
"""

from __future__ import annotations

import json
import re
from datetime import UTC, datetime
from pathlib import Path, PurePosixPath
from typing import TYPE_CHECKING

from molab._typing import JSONValue

from .execution_dirs import (
    CHECKPOINTS,
)
from .tracking import StdioFiles
from .tracking_staging import (
    SealWatch,
)
from .tracking_state import (
    Stream,
)

if TYPE_CHECKING:
    from .execution_context import ExecutionContext


class _BoundEvidenceLog:
    """One evidence log of an attempt: ``run.log``, ``stdout.log`` or ``stderr.log``.

    ``stdout`` / ``stderr`` append through the attempt's :class:`StdioFiles`,
    the same handles and locks ``molab.print`` uses, so a line appended here
    never splits a printed line (D92). ``run`` keeps its own file.
    """

    def __init__(
        self,
        path: Path,
        *,
        stdio: StdioFiles | None = None,
        stream: Stream | None = None,
        watch: SealWatch | None = None,
    ) -> None:
        self.path = path
        self._stdio = stdio
        self._stream = stream
        self._watch = watch

    def append(self, line: str) -> None:
        """Append one line; dropped (one warning) once the attempt is sealed."""
        payload = line if line.endswith("\n") else line + "\n"
        if self._stdio is not None and self._stream is not None:
            self._stdio.write(self._stream, payload, flush=True)
            return
        if self._watch is not None and not self._watch.open():
            return
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.path.open("a", encoding="utf-8") as handle:
            handle.write(payload)

    def tail(self, n: int = 100) -> list[str]:
        if self._stdio is not None and self._stream is not None:
            self._stdio.flush(self._stream)
        if not self.path.exists():
            return []
        return self.path.read_text(encoding="utf-8", errors="replace").splitlines()[-n:]


class _ExecutionLogs:
    """Execution evidence streams; these are deliberately not Artifacts."""

    def __init__(
        self,
        execution_dir: Path,
        stdio: StdioFiles | None = None,
        watch: SealWatch | None = None,
    ) -> None:
        self._execution_dir = execution_dir
        self._stdio = stdio
        self._watch = watch

    def __call__(self, name: str = "run") -> _BoundEvidenceLog:
        if name not in {"run", "stdout", "stderr"}:
            raise ValueError("Execution log name must be run, stdout, or stderr")
        if name == "run" or self._stdio is None:
            return _BoundEvidenceLog(self._execution_dir / f"{name}.log", watch=self._watch)
        stream: Stream = "stdout" if name == "stdout" else "stderr"
        return _BoundEvidenceLog(self._stdio.path(stream), stdio=self._stdio, stream=stream)


class _CheckpointWriter:
    """Write a resumable payload under ``checkpoints/``. It is not an asset."""

    def __init__(self, context: ExecutionContext) -> None:
        self._context = context

    def __call__(
        self,
        name: str | None = None,
        *,
        data: dict[str, JSONValue] | None = None,
        tags: dict[str, str] | None = None,
    ) -> Path:
        del tags
        if not self._context.is_open(fresh=True):
            raise RuntimeError(f"cannot checkpoint: Execution {self._context.id} is sealed")
        label = name or f"checkpoint-{datetime.now(UTC).strftime('%Y%m%dT%H%M%S%f')}"
        path = self._context.get_dir(CHECKPOINTS.name) / f"{label}.json"
        if path.exists():
            raise ValueError(f"checkpoint label {label!r} already exists")
        path.write_text(
            json.dumps(
                {
                    "name": label,
                    "created_at": datetime.now(UTC).isoformat(),
                    "data": data or {},
                },
                indent=2,
                sort_keys=True,
            ),
            encoding="utf-8",
        )
        return path


_TITLE_SUFFIX = re.compile(r"\.[A-Za-z0-9]+")


def _title_suffix(title: str) -> str:
    """The title's last extension, when it is one file suffix.

    In-memory bytes have no path of their own. The payload is named
    ``payload`` plus this suffix, so a plugin can claim ``network.data``.
    """
    suffix = PurePosixPath(title.strip()).suffix
    if _TITLE_SUFFIX.fullmatch(suffix):
        return suffix.lower()
    return ""


def _register_filename(title: str, data: object) -> str:
    """A filename for in-memory bytes registered under *title*."""
    from .naming import entity_slug

    slug = entity_slug(title, fallback="asset")
    if isinstance(data, (bytes, bytearray)):
        return f"{slug}{_title_suffix(title)}"
    if isinstance(data, (dict, list)):
        return f"{slug}.json"
    return f"{slug}.txt"


def write_payload(directory: Path, title: str, data: object) -> Path:
    """Write in-memory *data* registered under *title* as a file in *directory*.

    Bytes are written as they are, a dict or list as JSON, anything else as
    its ``str``; the name comes from :func:`_register_filename`.

    Returns:
        The file written.
    """
    path = directory / _register_filename(title, data)
    path.parent.mkdir(parents=True, exist_ok=True)
    if isinstance(data, (bytes, bytearray)):
        path.write_bytes(bytes(data))
    elif isinstance(data, (dict, list)):
        path.write_text(json.dumps(data, indent=2, default=str), encoding="utf-8")
    else:
        path.write_text(str(data), encoding="utf-8")
    return path

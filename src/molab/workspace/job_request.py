"""What one attempt asks of a scheduler: its resources, its queue, its environment.

One :class:`JobRequest` is written in three places: a compute target's
defaults, the overrides of one submission, and the attempt's own record
(``executor["job"]``), where the next attempt on the same target finds it.
Sizes and times are kept as they were written (``8GB``, ``12:00:00``) and
checked on the way in, so a limit molab cannot read is refused before a job
exists instead of running under the scheduler's default.
"""

from __future__ import annotations

import re

from pydantic import BaseModel, ConfigDict, Field, field_validator

from molab._typing import JSONValue

__all__ = ["JobRequest", "duration_seconds", "memory_bytes"]

_MEM_RE = re.compile(r"^(\d+(?:\.\d+)?)\s*([kmgt]i?b?|b)?$", re.IGNORECASE)
_MEM_SCALE = {
    "b": 1,
    "k": 1000,
    "ki": 1024,
    "m": 1000**2,
    "mi": 1024**2,
    "g": 1000**3,
    "gi": 1024**3,
    "t": 1000**4,
    "ti": 1024**4,
}
_DUR_RE = re.compile(
    r"^(?:(\d+)d)?(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$",
    re.IGNORECASE,
)
_CLOCK_RE = re.compile(r"^(?:(\d+)-)?(\d+):(\d{2}):(\d{2})$")


def memory_bytes(value: str) -> int:
    """Read a size such as ``8GB`` / ``1024MB`` / ``8GiB`` in bytes.

    Raises:
        ValueError: *value* is not such a size.
    """
    match = _MEM_RE.match(value.strip())
    if match is None:
        raise ValueError(f"cannot read memory {value!r}: write a size such as 8GB, 512MB or 8GiB")
    unit = (match.group(2) or "b").lower()
    return int(float(match.group(1)) * _MEM_SCALE[unit if unit == "b" else unit.rstrip("b")])


def duration_seconds(value: str) -> int:
    """Read a time limit in seconds.

    Read are ``90s`` / ``30m`` / ``1h`` / ``2d`` / ``1h30m``, the clock form
    ``HH:MM:SS`` / ``D-HH:MM:SS``, and bare seconds.

    Raises:
        ValueError: *value* is none of these.
    """
    stripped = value.strip()
    if stripped.isdigit():
        return int(stripped)
    match = _CLOCK_RE.match(stripped) or _DUR_RE.match(stripped)
    if match is None or not any(match.groups()):
        raise ValueError(
            f"cannot read time limit {value!r}: write 12:00:00, 1-12:00:00, 12h, 1h30m or 3600"
        )
    days, hours, minutes, seconds = (int(part or 0) for part in match.groups())
    return days * 86400 + hours * 3600 + minutes * 60 + seconds


class JobRequest(BaseModel, frozen=True):
    """The options of one scheduler job; an option left out is the scheduler's own choice."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    cpus: int | None = Field(default=None, ge=1, description="CPUs per task")
    mem: str | None = Field(default=None, description="Memory, such as 8GB")
    gpus: int | None = Field(default=None, ge=0, description="GPUs")
    gpu_type: str | None = Field(default=None, description="GPU model")
    time: str | None = Field(default=None, description="Time limit, such as 12:00:00 or 12h")
    partition: str | None = Field(default=None, description="Partition or queue")
    account: str | None = Field(default=None, description="Account to charge")
    qos: str | None = Field(default=None, description="Quality of service")
    python: str | None = Field(
        default=None, description="Interpreter that runs the worker on the compute node"
    )
    preamble: tuple[str, ...] = Field(
        default=(), description="Shell lines the job runs before the worker"
    )

    @field_validator("mem")
    @classmethod
    def _readable_memory(cls, value: str | None) -> str | None:
        if value is not None:
            memory_bytes(value)
        return value

    @field_validator("time")
    @classmethod
    def _readable_time(cls, value: str | None) -> str | None:
        if value is not None:
            duration_seconds(value)
        return value

    def overridden_by(self, other: JobRequest) -> JobRequest:
        """This request with every option *other* was given; an explicit ``None`` clears one."""
        return JobRequest.model_validate(
            {**self.model_dump(), **other.model_dump(exclude_unset=True)}
        )

    def written(self) -> dict[str, JSONValue]:
        """The options that are set, as a record or a form shows them."""
        return self.model_dump(mode="json", exclude_defaults=True)

"""Helpers for molq-backed run metadata."""

from __future__ import annotations

import json
from typing import Any

#: Schedulers molq 0.9 registers on a cluster. ``shell`` is the local backend.
SUPPORTED_SCHEDULERS = ("shell", "slurm", "pbs", "lsf")


def supported_schedulers() -> tuple[str, ...]:
    """Return scheduler backends supported by the installed ``molq``."""
    return SUPPORTED_SCHEDULERS


def build_executor_info(
    *,
    scheduler: str,
    cluster_name: str,
    job_id: str | None,
    scheduler_job_id: str | None,
) -> dict[str, str]:
    """Build normalized executor metadata persisted on the attempt record."""
    info = {
        "backend": "molq",
        "scheduler": scheduler,
        "cluster_name": cluster_name,
    }
    if job_id:
        info["job_id"] = job_id
    if scheduler_job_id:
        info["scheduler_job_id"] = scheduler_job_id
    return info


def normalize_executor_info(
    raw: dict[str, Any] | None,
    labels: dict[str, str] | None = None,
) -> dict[str, str]:
    """Coerce executor metadata to ``dict[str, str]`` and fill from labels.

    Unrecognized keys are preserved; ``None`` values are dropped.  Missing
    ``scheduler`` / ``cluster_name`` / ``job_id`` / ``scheduler_job_id``
    fall back to matching entries in *labels* when present.  Presence of
    any scheduler-related field implies ``backend == "molq"``.
    """
    info: dict[str, str] = {}

    if raw:
        for key, value in raw.items():
            if value is not None:
                info[str(key)] = str(value)

    label_map = labels or {}
    for key in ("scheduler", "cluster_name", "job_id", "scheduler_job_id"):
        if key not in info and label_map.get(key):
            info[key] = label_map[key]

    if "backend" not in info and (
        "job_id" in info or "scheduler_job_id" in info or "scheduler" in info
    ):
        info["backend"] = "molq"

    return info


_REF_KEYS = ("cluster_id", "incarnation", "native_id", "registry_id")
"""The keys every molq ``JobRef`` carries; ``project_root`` / ``run_id`` are optional."""
_OPTIONAL_REF_KEYS = ("project_root", "run_id")


def encode_job_ref(ref: dict[str, Any]) -> str:
    """Serialize a molq ``JobRef`` for ``executor["job_id"]``, every key it carries.

    A Shell job is found again only through its ``project_root`` and
    ``run_id``, so nothing molq put in the reference is dropped.
    """
    payload = {key: str(ref[key]) for key in (*_REF_KEYS, *_OPTIONAL_REF_KEYS) if key in ref}
    return json.dumps(payload, sort_keys=True, separators=(",", ":"))


def decode_job_ref(text: str | None) -> dict[str, str] | None:
    """Parse an ``executor["job_id"]`` back into a molq ``JobRef``."""
    if not text:
        return None
    try:
        value = json.loads(text)
    except (TypeError, json.JSONDecodeError):
        return None
    if not isinstance(value, dict):
        return None
    if any(not isinstance(value.get(key), str) or not value[key] for key in _REF_KEYS):
        return None
    optional = [key for key in _OPTIONAL_REF_KEYS if isinstance(value.get(key), str)]
    return {key: value[key] for key in (*_REF_KEYS, *optional)}

"""Hand-written legacy asset records. JSON literals only — no asset package."""

from __future__ import annotations

import json
from pathlib import Path

HELLO = b"hello\n"
LEGACY_ID = "3f2b8c1e-9d4a-4e6b-8f0a-1c2d3e4f5a6b"
CREATED = "2026-01-02T03:04:05"


def write_legacy_data_asset(
    scope_dir: Path,
    *,
    asset_id: str,
    name: str,
    scope_kind: str,
    scope_ids: tuple[str, ...] = (),
    action: str,
    payload: bytes | None,
    source_path: str,
    external_uri: str | None = None,
    rel_path: str | None = None,
    inputs: tuple[str, ...] = (),
    content_hash: str | None = None,
    created_at: str = CREATED,
) -> Path:
    """Write one pre-unified ``asset_id`` record and, when given, its payload."""
    relative = rel_path if rel_path is not None else f"assets/{asset_id}/payload"
    record = {
        "kind": "data",
        "id": asset_id,
        "asset_id": asset_id,
        "name": name,
        "scope": {"kind": scope_kind, "ids": list(scope_ids)},
        "path": relative,
        "created_at": created_at,
        "updated_at": created_at,
        "producer": {"inputs": list(inputs)},
        "tags": {},
        "content_hash": content_hash,
        "external_uri": external_uri,
        "source_path": source_path,
        "import_action": action,
    }
    directory = Path(scope_dir) / "assets" / asset_id
    directory.mkdir(parents=True, exist_ok=True)
    (directory / "asset.json").write_text(json.dumps(record), encoding="utf-8")
    if payload is not None and not external_uri:
        target = Path(scope_dir) / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(payload)
    return directory

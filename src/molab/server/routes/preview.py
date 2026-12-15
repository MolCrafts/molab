"""Preview route — render a sidecar-backed dataset under ``/api/assets``.

A dataset asset whose on-disk file has a same-stem ``.py`` sidecar naming its
reader (see :mod:`molab.server.preview`) can be previewed without the client
knowing anything about the format. The sidecar's reader runs **only** on this explicit
request — never during listing or indexing.
"""

from __future__ import annotations

import io
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse

from molab.fs.window import iter_file_chunks
from molab.workspace import Asset, ExternalOrigin, Workspace
from molab.workspace.refs import InvalidRefError, MolabRef

from ..dependencies import get_workspace
from ..exceptions import AssetNotFoundError
from ..preview import (
    DEFAULT_PREVIEW_LIMIT,
    frames_to_extxyz,
    preview_frames,
    snapshot_reader,
)
from ..schemas import ManagedAssetResponse

router = APIRouter(prefix="/assets", tags=["assets"])


@router.get("/{asset_id}", response_model=ManagedAssetResponse)
def get_asset(
    asset_id: str,
    workspace=Depends(get_workspace),  # noqa: ANN001
) -> ManagedAssetResponse:
    """Read an asset by canonical id, across scopes inside the served boundary."""
    asset = workspace.find(MolabRef(asset_id=asset_id))
    return ManagedAssetResponse.from_model(asset, workspace.fs)


@router.get("/{asset_id}/download")
def download_asset(
    asset_id: str,
    workspace=Depends(get_workspace),  # noqa: ANN001
) -> StreamingResponse:
    """Stream verified asset bytes through their owning scope's repository."""
    asset = workspace.find(MolabRef(asset_id=asset_id))
    return stream_asset(workspace, asset)


def stream_asset(workspace: Workspace, asset: Asset) -> StreamingResponse:
    """Serve the same checked file through either asset download route."""
    asset_id = asset.id
    try:
        payload = workspace.assets_at(asset.scope).payload_path(asset.id)
    except InvalidRefError:
        raise
    except (KeyError, ValueError, OSError) as exc:
        if isinstance(asset.origin, ExternalOrigin):
            raise HTTPException(409, str(exc)) from exc
        raise AssetNotFoundError(asset_id) from exc
    if not workspace.fs.is_file(payload):
        if isinstance(asset.origin, ExternalOrigin):
            raise HTTPException(422, f"asset {asset_id} requires a downloadable file at {payload}")
        raise AssetNotFoundError(asset_id)
    return StreamingResponse(
        iter_file_chunks(workspace.fs, payload, size=workspace.fs.getsize(payload)),
        media_type=asset.media_type or "application/octet-stream",
        headers={"Content-Disposition": f'attachment; filename="{asset.id}"'},
    )


def _resolve_dataset_path(workspace, asset_id: str) -> Path:  # noqa: ANN001
    """Resolve the asset's on-disk path, raising a typed 404 if the bytes are gone.

    An unknown or ambiguous id is not caught here. Lookup failures propagate
    to the process-wide handlers.
    """
    asset = workspace.find(MolabRef(asset_id=asset_id))
    try:
        path = workspace.assets_at(asset.scope).payload_path(asset.id)
    except KeyError as exc:
        raise AssetNotFoundError(asset_id) from exc
    except ValueError as exc:
        if isinstance(asset.origin, ExternalOrigin):
            raise HTTPException(409, str(exc)) from exc
        raise
    return Path(path)


@router.get("/{asset_id}/preview")
def preview_asset(
    asset_id: str,
    format: Literal["frames", "png"] = "frames",
    limit: int = DEFAULT_PREVIEW_LIMIT,
    workspace=Depends(get_workspace),  # noqa: ANN001
) -> StreamingResponse:
    """Render a preview of a sidecar-backed dataset asset.

    Args:
        asset_id: Catalog id of the dataset asset.
        format: ``frames`` (extended-XYZ bytes for the JS trajectory viewer)
            or ``png`` (headless molvis snapshot).
        limit: Host-owned cap on the number of frames previewed.

    Returns:
        A streaming response — ``chemical/x-xyz`` for ``frames``,
        ``image/png`` for ``png``.

    Raises:
        AssetNotFoundError: The asset resolved, but its payload is missing (404).
        PreviewSidecarNotFoundError: No sidecar next to the dataset (404).
        NoReaderInSidecarError / PreviewReaderError: The sidecar names no
            reader, or reading through it failed (422).
    """
    dataset_path = _resolve_dataset_path(workspace, asset_id)

    if format == "png":
        png = snapshot_reader(dataset_path, limit=limit)
        return StreamingResponse(io.BytesIO(png), media_type="image/png")

    extxyz = frames_to_extxyz(preview_frames(dataset_path, limit=limit))
    return StreamingResponse(io.BytesIO(extxyz), media_type="chemical/x-xyz")

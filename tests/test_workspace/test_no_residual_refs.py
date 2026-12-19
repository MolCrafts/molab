"""The asset manifest family is gone: an asset is its own record (arch-own-05d).

One home per fact — no manifest, no ``assets.json`` index, no per-kind asset
classes.
"""

from __future__ import annotations

from pathlib import Path

SRC = Path(__file__).resolve().parents[2] / "src"
MOLAB = SRC / "molab"
ASSETS = MOLAB / "workspace" / "assets"

_DELETED_ASSET_MODULES = (
    "manifest",
    "scan",
    "view",
    "accessors",
    "data",
    "artifact",
    "log",
    "checkpoint",
    "error",
    "_adapter",
    "base",
)
_DELETED_ASSET_SYMBOLS = (
    "ArtifactAsset",
    "AssetManifest",
    "AssetsView",
    "CheckpointAsset",
    "DataAsset",
    "DataAssetLibrary",
    "ErrorTraceAsset",
    "LogAsset",
    "Producer",
)


def test_manifest_family_is_gone() -> None:
    import molab.ids as ids
    import molab.workflow.protocols as protocols
    import molab.workspace as workspace
    import molab.workspace.assets as assets

    assert assets.__all__ == ["lineage"]
    for name in _DELETED_ASSET_SYMBOLS:
        assert not hasattr(workspace, name), name
    for module in _DELETED_ASSET_MODULES:
        assert not (ASSETS / f"{module}.py").exists(), module
    assert not hasattr(protocols, "AssetsViewLike")
    assert "assets" not in protocols.UpstreamViewLike.__annotations__
    assert not hasattr(ids, "generate_asset_id")
    assert "generate_asset_id" not in getattr(ids, "__all__", ())

    quoted = '"assets.json"'
    hits = sorted(
        path.relative_to(MOLAB).as_posix()
        for path in MOLAB.rglob("*.py")
        if "__pycache__" not in path.parts and quoted in path.read_text(encoding="utf-8")
    )
    assert hits == []

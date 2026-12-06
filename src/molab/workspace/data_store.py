"""A content-addressed store for asset bytes: the workspace's data remote (G14).

Git holds an asset's record, whose ``content`` is the digest of its bytes,
the way a DVC pointer file does. Bytes too big for git live here, addressed by
that digest, so a clone can fetch exactly the bytes its records name and a
replaced version survives once it was pushed.

Layout (the same shape as DVC's ``files/md5/``)::

    <root>/sha256/<first 2 hex>/<other 62 hex>         one file's bytes
    <root>/sha256/<first 2 hex>/<other 62 hex>.dir     a directory's manifest

A directory asset is stored as one object per file plus a manifest that lists
``(path, digest, size)`` for each file. The manifest is written last, so its
presence means the whole directory is there. Identical bytes are stored once.

The store's filesystem is local (a path, a mount) or a molq destination
(``cluster:/path``); the asset bytes it exchanges with are always on this
machine. Every object is written under a temporary name and renamed into
place, and every byte fetched is checked against its digest before it is put
where the record says it belongs.
"""

from __future__ import annotations

import json
import re
import shutil
import uuid
from pathlib import Path
from typing import TYPE_CHECKING, Final

from .asset_repository import content_ref
from .fs_local import LocalFS

if TYPE_CHECKING:
    from .domain import ContentRef
    from .fs import FileSystem

__all__ = ["OBJECT_CONTAINER", "DataStore", "DataStoreError"]

#: The top-level directory of the store, named after the digest algorithm.
OBJECT_CONTAINER: Final = "sha256"
_MANIFEST_SUFFIX: Final = ".dir"
_MANIFEST_KIND: Final = "molab.tree"
_DIGEST = re.compile(r"^sha256:([0-9a-f]{64})$")


_LOCAL: Final = LocalFS()


class DataStoreError(RuntimeError):
    """The store refused an object, or bytes did not match their digest."""


def _hex(digest: str) -> str:
    match = _DIGEST.match(digest)
    if match is None:
        raise DataStoreError(f"not a sha256 digest: {digest!r}")
    return match.group(1)


def _file_digest(path: Path) -> tuple[str, int]:
    ref = content_ref(_LOCAL, path)
    return ref.digest, ref.size


def _tree_files(root: Path) -> list[tuple[str, Path]]:
    """``(posix relative path, file)`` for every file under *root*, sorted."""
    return sorted(
        (entry.relative_to(root).as_posix(), entry) for entry in root.rglob("*") if entry.is_file()
    )


def _tree_digest(root: Path) -> str:
    """The digest the asset record holds for a directory (the one hash, ``content_ref``)."""
    return content_ref(_LOCAL, root).digest


def _safe_relative(rel: str) -> str:
    """*rel* as a relative path that stays inside its directory."""
    parts = Path(rel).parts
    if not rel or Path(rel).is_absolute() or any(part in {"..", ""} for part in parts):
        raise DataStoreError(f"manifest names a path outside its directory: {rel!r}")
    return rel


class DataStore:
    """A content-addressed directory of asset bytes on *fs* at *root*."""

    def __init__(self, fs: FileSystem, root: str) -> None:
        self.fs = fs
        self.root = root.rstrip("/") or "/"

    # ── addresses ────────────────────────────────────────────────────────

    def object_path(self, digest: str) -> str:
        """Where the bytes of *digest* live in the store."""
        hexdigest = _hex(digest)
        return self.fs.join(self.root, OBJECT_CONTAINER, hexdigest[:2], hexdigest[2:])

    def manifest_path(self, digest: str) -> str:
        """Where the manifest of directory digest *digest* lives."""
        return self.object_path(digest) + _MANIFEST_SUFFIX

    def has(self, ref: ContentRef) -> bool:
        """Whether the whole of *ref* is in the store."""
        if ref.kind == "directory":
            return self.fs.exists(self.manifest_path(ref.digest))
        return self.fs.exists(self.object_path(ref.digest))

    # ── push ─────────────────────────────────────────────────────────────

    def push(self, local: Path, ref: ContentRef) -> int:
        """Put the bytes at *local*, which must be *ref*, into the store.

        Returns:
            The number of bytes sent; ``0`` when the store already held them.

        Raises:
            DataStoreError: The bytes at *local* are not *ref*.
        """
        if self.has(ref):
            return 0
        if ref.kind == "directory":
            return self._push_tree(local, ref)
        digest, size = _file_digest(local)
        if digest != ref.digest:
            raise DataStoreError(f"{local} is {digest}, its record says {ref.digest}")
        self._put(local, self.object_path(digest))
        return size

    def _push_tree(self, local: Path, ref: ContentRef) -> int:
        if _tree_digest(local) != ref.digest:
            raise DataStoreError(f"{local} no longer matches its record {ref.digest}")
        sent = 0
        files = []
        for rel, entry in _tree_files(local):
            digest, size = _file_digest(entry)
            files.append({"path": rel, "digest": digest, "size": size})
            if not self.fs.exists(self.object_path(digest)):
                self._put(entry, self.object_path(digest))
                sent += size
        manifest = {"kind": _MANIFEST_KIND, "files": files}
        self._put_text(json.dumps(manifest, sort_keys=True) + "\n", self.manifest_path(ref.digest))
        return sent

    def _put(self, local: Path, dest: str) -> None:
        tmp = f"{dest}.tmp-{uuid.uuid4().hex}"
        self.fs.mkdir(self.fs.dirname(dest), parents=True, exist_ok=True)
        try:
            if isinstance(self.fs, LocalFS):
                shutil.copyfile(local, tmp)
            else:
                self.fs.upload(str(local), tmp)  # ty: ignore[unresolved-attribute]
            self.fs.mv(tmp, dest)
        finally:
            if self.fs.exists(tmp):
                self.fs.rm(tmp)

    def _put_text(self, text: str, dest: str) -> None:
        self.fs.mkdir(self.fs.dirname(dest), parents=True, exist_ok=True)
        self.fs.atomic_write_text(dest, text)

    # ── fetch ────────────────────────────────────────────────────────────

    def fetch(self, ref: ContentRef, dest: Path) -> int:
        """Put the bytes of *ref* at *dest*, replacing what is there.

        The bytes are fetched beside *dest*, checked against *ref*, and only
        then renamed into place, so *dest* is never left half-written.

        Returns:
            The number of bytes received.

        Raises:
            DataStoreError: The store lacks *ref*, or what it holds is not *ref*.
        """
        if not self.has(ref):
            raise DataStoreError(f"the data remote has no {ref.digest}")
        dest.parent.mkdir(parents=True, exist_ok=True)
        staging = dest.parent / f".{dest.name}.fetch-{uuid.uuid4().hex}"
        try:
            if ref.kind == "directory":
                received = self._fetch_tree(ref, staging)
            else:
                received = self._get(ref.digest, staging)
            if dest.is_dir() and not dest.is_symlink():
                shutil.rmtree(dest)
            Path(staging).replace(dest)
            return received
        finally:
            if staging.is_dir():
                shutil.rmtree(staging)
            elif staging.exists():
                staging.unlink()

    def _get(self, digest: str, local: Path) -> int:
        source = self.object_path(digest)
        if isinstance(self.fs, LocalFS):
            shutil.copyfile(source, local)
        else:
            self.fs.download(source, str(local))  # ty: ignore[unresolved-attribute]
        got, size = _file_digest(local)
        if got != digest:
            raise DataStoreError(f"the data remote's {digest} holds {got}")
        return size

    def _fetch_tree(self, ref: ContentRef, staging: Path) -> int:
        try:
            manifest = json.loads(self.fs.read_text(self.manifest_path(ref.digest)))
            files = manifest["files"] if manifest.get("kind") == _MANIFEST_KIND else None
        except (ValueError, KeyError, TypeError, AttributeError) as exc:
            raise DataStoreError(f"the manifest of {ref.digest} is unreadable") from exc
        if not isinstance(files, list):
            raise DataStoreError(f"the manifest of {ref.digest} is not a {_MANIFEST_KIND}")
        staging.mkdir()
        received = 0
        for item in files:
            target = staging / _safe_relative(str(item["path"]))
            target.parent.mkdir(parents=True, exist_ok=True)
            received += self._get(str(item["digest"]), target)
        if _tree_digest(staging) != ref.digest:
            raise DataStoreError(f"the files of {ref.digest} do not make that directory")
        return received

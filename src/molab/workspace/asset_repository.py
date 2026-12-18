"""Scope-level assets: one registered file, one id, one ref.

Records live at ``<scope>/assets/<slug>/asset.json``. Managed bytes sit beside
the record (``payload`` plus the source suffix). A second registration of
the same digest returns the existing asset.

One asset per slot. A slot is the title within its scope, and, for bytes an
attempt produced, the run as well: ``<run>--<title>``. Registering a slot
again with other bytes replaces it in place and keeps its id, so a citation
names "this run's network.data", never a stale attempt's copy. Slugs never
grow ``-2`` suffixes. Logs are not products and are refused.
"""

from __future__ import annotations

import builtins
import contextlib
import hashlib
import json
import os
import re
import shutil
import stat
from contextlib import AbstractContextManager
from datetime import UTC, datetime
from pathlib import Path, PurePosixPath
from typing import TYPE_CHECKING, Any, Literal

from pydantic import ValidationError

from molab.atomicio import file_lock
from molab.ids import generate_uuid7

from .domain import (
    Asset,
    AssetOrigin,
    AssetScope,
    ContentRef,
    ExecutionOrigin,
    ExternalFile,
    ExternalOrigin,
    ImportOrigin,
)
from .errors import WorkspaceFormatError
from .fs import FileSystem, PathArg
from .fs_local import LocalFS
from .history import AgentRef
from .machine import ASSET_REPLACEMENTS, lock_path, machine_path
from .naming import ASSET_CONTAINER

if TYPE_CHECKING:
    from .workspace import Workspace


def content_ref(fs: FileSystem, path: PathArg) -> ContentRef:
    """Stream one file or a sorted tree, framing each member with its relative name."""
    target = str(path)
    directory = fs.is_dir(target)
    entries = (
        sorted(item for item in fs.rglob(target, "*") if fs.is_file(item))
        if directory
        else [target]
    )
    hasher = hashlib.sha256()
    size = 0
    for entry in entries:
        if directory:
            rel = PurePosixPath(entry).relative_to(target).as_posix()
            hasher.update(rel.encode() + b"\0")
        with fs.open(entry, "rb") as handle:
            while chunk := handle.read(4 * 1024 * 1024):
                hasher.update(chunk)
                size += len(chunk)
        if directory:
            hasher.update(b"\0")
    return ContentRef(
        digest=f"sha256:{hasher.hexdigest()}", size=size, kind="directory" if directory else "file"
    )


def _snapshot(path: Path) -> dict[str, ExternalFile]:
    """Collect metadata without reading file contents or suppressing traversal errors."""
    files = {}

    def visit(member: Path) -> None:
        info = member.stat()
        if stat.S_ISDIR(info.st_mode):
            if member != path and member.is_symlink():
                raise ValueError(f"cannot link a directory symlink: {member}")
            for child in sorted(member.iterdir()):
                visit(child)
        elif stat.S_ISREG(info.st_mode):
            if not os.access(member, os.R_OK):
                raise PermissionError(13, "Cannot read external file", str(member))
            files[member.relative_to(path).as_posix()] = ExternalFile(
                size=info.st_size, mtime_ns=info.st_mtime_ns
            )
        else:
            raise ValueError(f"expected a regular file or directory: {member}")

    visit(path)
    return files


Drift = Literal["ok", "missing", "changed"]


def external_status(origin: ExternalOrigin, fs: FileSystem) -> tuple[Drift, str]:
    """Return the cheap drift state and first differing absolute path."""
    root = Path(origin.location)
    if not isinstance(fs, LocalFS):
        return "missing", f"{root} (external location unavailable on this filesystem)"
    try:
        current = _snapshot(root)
    except OSError as exc:
        return "missing", str(exc.filename or root)
    except ValueError as exc:
        return "changed", str(exc)
    for name in sorted(current.keys() | origin.files.keys()):
        if current.get(name) != origin.files.get(name):
            return ("missing" if name not in current else "changed"), str(root / name)
    return "ok", str(root)


def check_external(asset: Asset, fs: FileSystem) -> None:
    """Refuse a drifted input before starting an attempt or serving its bytes."""
    if isinstance(asset.origin, ExternalOrigin):
        state, path = external_status(asset.origin, fs)
        if state != "ok":
            raise ValueError(f"external asset {asset.title!r} ({asset.id}) {state}: {path}")


_EVIDENCE_SUFFIXES = frozenset({".log"})


def _slug_part(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def run_slot_prefix(run_name: str) -> str:
    """Slug prefix every product slot of run *run_name* starts with: ``<run>--``."""
    run_part = _slug_part(run_name)
    if not run_part:
        raise ValueError(f"run name {run_name!r} has no slug characters")
    return f"{run_part}--"


def asset_slug(title: str, run_name: str | None = None) -> str:
    """Directory name of an asset slot: ``<title>``, or ``<run>--<title>`` for a run's product."""
    title_part = _slug_part(title) or "asset"
    if run_name is None:
        return title_part
    return f"{run_slot_prefix(run_name)}{title_part}"


def scan_asset_repositories(workspace: Workspace) -> builtins.list[AssetRepository]:
    """Every asset host in *workspace*, in tree order.

    Workspace first, then each project, then each of that project's
    experiments. Runs are not hosts. A directory with no ``index.md`` record
    is skipped.
    """
    from molab import frontmatter

    from .entity_record import ENTITY_FILENAME
    from .folder import WORKSPACE_EXPERIMENT_KIND, WORKSPACE_PROJECT_KIND
    from .naming import EXPERIMENT_CONTAINER, PROJECT_CONTAINER, RUN_CONTAINER
    from .workspace import Workspace as WorkspaceCls

    def _entity_id(directory: str, kind: str) -> str | None:
        head = frontmatter.read_head(workspace.fs, workspace.fs.join(directory, ENTITY_FILENAME))
        if not head or head.get("type") != kind:
            return None
        found = head.get("id")
        return found if isinstance(found, str) else None

    repos: list[AssetRepository] = []
    root = str(workspace.root)
    for host in WorkspaceCls.list_hosts(workspace.root, fs=workspace.fs):
        host_s = str(host)
        if host_s == root:
            # A served run is not an asset host. Its products live on the experiment.
            if PurePosixPath(host_s).parent.name == RUN_CONTAINER:
                continue
            repos.append(workspace.assets)
            continue
        parent_name = PurePosixPath(host_s).parent.name
        if parent_name == RUN_CONTAINER:
            continue
        if parent_name == PROJECT_CONTAINER:
            project_id = _entity_id(host_s, WORKSPACE_PROJECT_KIND)
            if project_id is None:
                continue
            repos.append(
                AssetRepository(
                    workspace,
                    AssetScope(kind="project", ids=(project_id,)),
                    host_s,
                )
            )
            continue
        if parent_name == EXPERIMENT_CONTAINER:
            experiment_id = _entity_id(host_s, WORKSPACE_EXPERIMENT_KIND)
            project_dir = str(PurePosixPath(host_s).parent.parent)
            project_id = _entity_id(project_dir, WORKSPACE_PROJECT_KIND)
            if experiment_id is None or project_id is None:
                continue
            repos.append(
                AssetRepository(
                    workspace,
                    AssetScope(kind="experiment", ids=(project_id, experiment_id)),
                    host_s,
                )
            )
    return repos


def _asset_record(asset: Asset) -> dict[str, Any]:
    """*asset* as ``asset.json`` stores it: ``replaced_at`` only when set."""
    record = asset.model_dump(mode="json")
    if asset.file is None:
        del record["file"]
    if asset.replaced_at is None:
        del record["replaced_at"]
    return record


def asset_by_digest(workspace: Workspace, digest: str) -> Asset | None:
    """The one asset in *workspace* whose content digest is *digest*."""
    found: list[Asset] = []
    for repository in scan_asset_repositories(workspace):
        found.extend(repository.matching_digest(digest))
    if not found:
        return None
    if len(found) > 1:
        ids = ", ".join(asset.id for asset in found)
        raise ValueError(f"content digest {digest} is stored as more than one asset ({ids})")
    return found[0]


def assets_produced_by(
    workspace: Workspace, execution_id: str, *, run_id: str
) -> builtins.list[Asset]:
    """Assets registered by attempt *execution_id* of run *run_id*.

    Execution labels such as ``e01`` are run-local, so the run is required:
    ``(run_id, execution_id)`` is the attempt's global handle.
    """
    found: list[Asset] = []
    for repository in scan_asset_repositories(workspace):
        for asset in repository.list():
            origin = asset.origin
            if (
                isinstance(origin, ExecutionOrigin)
                and origin.execution_id == execution_id
                and origin.run_id == run_id
            ):
                found.append(asset)
    return found


def asset_by_id(workspace: Workspace, asset_id: str) -> Asset | None:
    """The one asset in *workspace* with id *asset_id*."""
    found: list[Asset] = []
    for repository in scan_asset_repositories(workspace):
        try:
            found.append(repository.get(asset_id))
        except KeyError:
            continue
    if not found:
        return None
    if len(found) > 1:
        places = ", ".join(asset.scope.urn for asset in found)
        raise ValueError(f"asset id {asset_id} exists in more than one scope ({places})")
    return found[0]


def payload_path_for(workspace: Workspace, asset_id: str) -> str:
    """Resolve asset *asset_id* after checking managed bytes or external file metadata.

    Raises:
        KeyError: No asset has that id.
    """
    asset = asset_by_id(workspace, asset_id)
    if asset is None:
        raise KeyError(asset_id)
    return workspace.assets_at(asset.scope).payload_path(asset.id)


class AssetRepository:
    """Assets owned by one workspace, project, or experiment."""

    def __init__(
        self,
        workspace: Workspace,
        scope: AssetScope,
        scope_dir: PathArg,
    ) -> None:
        self.workspace = workspace
        self.root = str(workspace.resolve())
        self.scope = scope
        self.scope_dir = str(scope_dir)
        self.fs = workspace.fs

    @property
    def assets_dir(self) -> str:
        return self.fs.join(self.scope_dir, ASSET_CONTAINER)

    def register(
        self,
        source: str | Path,
        *,
        title: str,
        created_by: AgentRef,
        origin: AssetOrigin,
        media_type: str | None = None,
        tags: dict[str, str] | None = None,
    ) -> Asset:
        """Register *source* in its slot, or return the asset that already holds those bytes.

        The slot is *title* in this scope, plus the run's directory name when
        *origin* is an attempt. New bytes in an occupied slot replace the old ones in place
        and keep the asset id. Bytes already stored anywhere in the workspace
        return that asset, and a stale asset in this slot is removed.

        Raises:
            FileNotFoundError: *source* does not exist.
            ValueError: *source* is a log, or another slot already owns the slug.
            WorkspaceFormatError: An asset record in this scope is not in the
                current format.
        """
        asset, _ = self._register(
            source,
            title=title,
            created_by=created_by,
            origin=origin,
            media_type=media_type,
            tags=tags,
            replace_existing=True,
        )
        return asset

    def _register(
        self,
        source: str | Path,
        *,
        title: str,
        created_by: AgentRef,
        origin: AssetOrigin,
        media_type: str | None,
        tags: dict[str, str] | None,
        replace_existing: bool,
    ) -> tuple[Asset, bool]:
        path = Path(source)
        if not path.exists():
            raise FileNotFoundError(f"Source path does not exist: {source}")
        if path.is_file() and path.suffix.lower() in _EVIDENCE_SUFFIXES:
            raise ValueError(
                f"{path.name} is a log: logs are evidence and stay in the attempt's out/, not assets"
            )
        slug = asset_slug(
            title, self._run_name(origin.run_id) if isinstance(origin, ExecutionOrigin) else None
        )
        if isinstance(origin, ExternalOrigin) and (
            not isinstance(self.fs, LocalFS) or str(path) != origin.location
        ):
            raise ValueError(
                f"cannot access external location {origin.location} from this workspace"
            )
        if isinstance(origin, ExternalOrigin):
            slot = Path(self.assets_dir, slug).resolve()
            source_path = path.resolve()
            if source_path.is_relative_to(slot) or slot.is_relative_to(source_path):
                raise ValueError(f"external location {path} overlaps its asset slot {slot}")
        content = content_ref(LocalFS(), path)
        if isinstance(origin, ExternalOrigin):
            state, member = external_status(origin, self.fs)
            if state != "ok":
                raise ValueError(f"external asset {title!r} {state} during registration: {member}")
        with self._lock():
            occupant = self._slot_occupant(title, origin)
            if occupant is not None and not replace_existing:
                if occupant.content.digest != content.digest:
                    raise ValueError(f"asset {title!r} already holds other bytes ({occupant.id}).")
                return occupant, False
            existing = asset_by_digest(self.workspace, content.digest)
            if existing is not None:
                if occupant is not None and occupant.id != existing.id:
                    self.remove(occupant.id)
                if (
                    occupant is not None
                    and occupant.id == existing.id
                    and type(existing.origin) is type(origin)
                    and existing.origin != origin
                ):
                    # Refresh provenance or file stats without changing storage mode.
                    existing = self._restamp(existing, origin=origin, created_by=created_by)
                return existing, False
            if occupant is None and self.fs.exists(self.fs.join(self.assets_dir, slug)):
                raise ValueError(
                    f"asset slug {slug!r} in {self.scope.urn} belongs to another asset; "
                    "give this one a distinct title"
                )
            if occupant is not None:
                self.remove(occupant.id)
            asset = self._write_new(
                path,
                slug=slug,
                asset_id=occupant.id if occupant is not None else generate_uuid7(),
                content=content,
                title=title,
                created_by=created_by,
                origin=origin,
                media_type=media_type,
                tags=tags or {},
            )
            return asset, occupant is None

    def slot_slug(self, asset: Asset) -> str:
        """The directory *asset* belongs in: its run's slot for a product, its title otherwise."""
        if isinstance(asset.origin, ExecutionOrigin):
            return asset_slug(asset.title, self._run_name(asset.origin.run_id))
        return asset_slug(asset.title)

    def _run_name(self, run_id: str) -> str:
        """Directory name of run *run_id* under this scope.

        Raises:
            ValueError: No run directory under this scope records *run_id*.
        """
        from molab import frontmatter

        from .entity_record import ENTITY_FILENAME
        from .naming import RUN_CONTAINER

        runs = self.fs.join(self.scope_dir, RUN_CONTAINER)
        if self.fs.exists(runs):
            for name in sorted(self.fs.ls(runs, A=True)):
                head = frontmatter.read_head(self.fs, self.fs.join(runs, name, ENTITY_FILENAME))
                if head and head.get("id") == run_id:
                    return name
        raise ValueError(f"no run under {self.scope.urn} records id {run_id!r}")

    def _restamp(self, asset: Asset, *, origin: AssetOrigin, created_by: AgentRef) -> Asset:
        slug = self.find_slug(asset.id)
        assert slug is not None
        updated = asset.model_copy(
            update={
                "origin": origin,
                "created_by": created_by,
                "created_at": datetime.now(UTC),
                # The attempt registered these very bytes: they are its own again.
                "replaced_at": None,
            }
        )
        self.fs.atomic_write_json(
            self.fs.join(self.assets_dir, slug, "asset.json"),
            _asset_record(updated),
        )
        return updated

    def _slot_occupant(self, title: str, origin: AssetOrigin) -> Asset | None:
        for asset in self.list():
            if asset.title != title:
                continue
            if isinstance(origin, ExecutionOrigin):
                if (
                    isinstance(asset.origin, ExecutionOrigin)
                    and asset.origin.run_id == origin.run_id
                ):
                    return asset
            elif isinstance(asset.origin, (ImportOrigin, ExternalOrigin)):
                return asset
        return None

    def remove(self, asset_id: str) -> str | None:
        """Delete asset *asset_id*'s directory and return its path; a missing id is a no-op.

        Returns:
            The removed slot directory (for the caller's history commit), or
            ``None`` when this scope holds no asset *asset_id*.
        """
        slug = self.find_slug(asset_id)
        if slug is None:
            return None
        directory = self.fs.join(self.assets_dir, slug)
        if isinstance(self.get(asset_id).origin, ExternalOrigin):
            if self.fs.ls(directory, A=True) != ["asset.json"]:
                raise ValueError(f"unexpected files in external asset slot {directory}")
            self.fs.rm(self.fs.join(directory, "asset.json"))
            self.fs.rm(directory)
        else:
            self.fs.rm(directory, recursive=True)
        return directory

    def list(self) -> builtins.list[Asset]:
        if not self.fs.exists(self.assets_dir):
            return []
        found: list[Asset] = []
        for path in sorted(self.fs.glob(self.assets_dir, "*/asset.json")):
            found.append(self._read_asset(self.fs.dirname(path)))
        return found

    def run_products(self, run_id: str) -> builtins.list[tuple[str, Asset]]:
        """``(slot directory, asset)`` for each asset in this scope that run *run_id* registered."""
        if not self.fs.exists(self.assets_dir):
            return []
        found: list[tuple[str, Asset]] = []
        for path in sorted(self.fs.glob(self.assets_dir, "*/asset.json")):
            directory = self.fs.dirname(path)
            asset = self._read_asset(directory)
            if isinstance(asset.origin, ExecutionOrigin) and asset.origin.run_id == run_id:
                found.append((directory, asset))
        return found

    def matching_digest(self, digest: str) -> builtins.list[Asset]:
        """The assets in this scope whose bytes have *digest*."""
        if not self.fs.exists(self.assets_dir):
            return []
        found = []
        for path in self.fs.glob(self.assets_dir, "*/asset.json"):
            directory = self.fs.dirname(path)
            asset = self._read_asset(directory)
            if asset.content.digest == digest:
                found.append(asset)
        return found

    def get(self, asset_id: str) -> Asset:
        slug = self.find_slug(asset_id)
        if slug is None:
            raise KeyError(f"Asset {asset_id!r} not found in scope {self.scope.urn!r}")
        return self._read_asset(self.fs.join(self.assets_dir, slug))

    def import_asset(
        self,
        title: str,
        source: str | Path,
        *,
        created_by: AgentRef | None = None,
        media_type: str | None = None,
        tags: dict[str, str] | None = None,
    ) -> Asset:
        """Register bytes brought in from outside a run.

        The same bytes, registered again anywhere in the workspace, return the
        existing asset. The same title with new bytes replaces that slot and
        keeps its id.
        """
        from .history import SYSTEM_AGENT

        return self.register(
            source,
            title=title,
            created_by=created_by or SYSTEM_AGENT,
            origin=ImportOrigin(uri=str(source)),
            media_type=media_type,
            tags=tags,
        )

    def link_asset(
        self,
        title: str,
        source: str | Path,
        *,
        created_by: AgentRef | None = None,
        media_type: str | None = None,
        tags: dict[str, str] | None = None,
    ) -> Asset:
        """Register an absolute file or directory in place using the import slot.

        Args:
            title: Slot title in this scope.
            source: Absolute path visible on the execution host.
            created_by: Agent registering the asset.
            media_type: Optional media type.
            tags: Optional labels.

        Returns:
            The existing asset for identical content, or the newly linked asset.
        """
        from .history import SYSTEM_AGENT

        path = Path(source)
        if not path.is_absolute():
            raise ValueError(f"external path must be absolute: {source}")
        if not isinstance(self.fs, LocalFS):
            raise ValueError(f"cannot link {path} on a non-local workspace")
        return self.register(
            path,
            title=title,
            created_by=created_by or SYSTEM_AGENT,
            origin=ExternalOrigin(location=str(path), files=_snapshot(path)),
            media_type=media_type,
            tags=tags,
        )

    def import_asset_once(
        self,
        title: str,
        source: str | Path,
        *,
        media_type: str | None = None,
        tags: dict[str, str] | None = None,
    ) -> tuple[Asset, bool]:
        """Import bytes and report whether an asset was created.

        Reuse identical bytes already registered in the workspace. Raise
        ValueError if this scope's import slot has the same title and different bytes.
        """
        from .history import SYSTEM_AGENT

        return self._register(
            source,
            title=title,
            created_by=SYSTEM_AGENT,
            origin=ImportOrigin(uri=str(source)),
            media_type=media_type,
            tags=tags,
            replace_existing=False,
        )

    def replace_bytes(
        self,
        asset_id: str,
        source: str | Path,
        *,
        media_type: str | None = None,
    ) -> Asset:
        """Put *source* into asset *asset_id*. The id, title, origin, and tags stay.

        ``replaced_at`` is stamped: the origin names who first filled the
        slot, and these bytes are no longer what it produced.

        The same bytes are a no-op. A log is refused. Bytes that already belong
        to a different asset are refused: one digest is one asset.

        Raises:
            KeyError: *asset_id* is not in this scope.
            FileNotFoundError: *source* does not exist.
            ValueError: *source* is a log, or another asset already stores its digest.
        """
        import mimetypes

        path = Path(source)
        if not path.exists():
            raise FileNotFoundError(f"Source path does not exist: {source}")
        if path.is_file() and path.suffix.lower() in _EVIDENCE_SUFFIXES:
            raise ValueError(
                f"{path.name} is a log: logs are evidence and stay in the attempt's out/, not assets"
            )
        content = content_ref(LocalFS(), path)
        with self._lock():
            asset = self.get(asset_id)
            if isinstance(asset.origin, ExternalOrigin):
                raise ValueError(
                    f"external asset {asset.id} at {asset.origin.location} requires asset link"
                )
            if content.digest == asset.content.digest:
                return asset
            other = asset_by_digest(self.workspace, content.digest)
            if other is not None and other.id != asset.id:
                raise ValueError(
                    f"these bytes are already {other.ref} ({other.title}); "
                    "cite that asset instead of copying them into this one"
                )
            slug = self.find_slug(asset_id)
            assert slug is not None
            asset_root = self.fs.join(self.assets_dir, slug)
            filename = f"payload{path.suffix}" if path.is_file() else "payload"
            guessed = media_type
            if guessed is None and path.is_file():
                guessed = mimetypes.guess_type(path.name)[0]
            updated = asset.model_copy(
                update={
                    "content": content,
                    "file": filename,
                    "media_type": guessed if guessed is not None else asset.media_type,
                    "replaced_at": datetime.now(UTC),
                }
            )
            staging = str(machine_path(self.scope_dir, ASSET_REPLACEMENTS, generate_uuid7()))
            prepared = self.fs.join(staging, "new")
            backup = self.fs.join(staging, "previous")
            restore_required = False
            try:
                self.fs.mkdir(prepared, parents=True, exist_ok=False)
                dest = self.fs.join(prepared, filename)
                self._copy_payload(path, dest)
                stored = content_ref(self.fs, dest)
                if stored != content:
                    raise ValueError(
                        f"copied bytes are {stored.digest}, source is {content.digest}"
                    )
                self.fs.atomic_write_json(
                    self.fs.join(prepared, "asset.json"),
                    _asset_record(updated),
                )
                # Switch the complete slot, not the payload and record separately.
                # Keep the old slot until the new one has been installed.
                self.fs.mv(asset_root, backup)
                restore_required = True
                self.fs.mv(prepared, asset_root)
                restore_required = False
            except BaseException:
                if restore_required:
                    self.fs.mv(backup, asset_root)
                    restore_required = False
                raise
            finally:
                # If restoration itself failed, preserve the backup for recovery.
                if not restore_required:
                    with contextlib.suppress(OSError):
                        self.fs.rm(staging, recursive=True)
            return updated

    def adopt(self, directory: str | Path) -> Asset:
        """Install a product slot another copy of this workspace wrote, keeping its id.

        A remote attempt registers into its staged copy of the workspace and
        mints the id there. *directory* is that slot (``asset.json`` plus its
        payload) brought back to this machine. Its record must be an attempt
        product of this scope, named by the slot this scope gives it, with
        bytes matching its digest. The same id already here is replaced in
        place, as a re-registration of the slot would.

        Returns:
            The installed asset.

        Raises:
            ValueError: The record is no product of this scope, its directory
                is not its slot, its bytes do not match its digest, the slot
                belongs to another asset, or another asset stores those bytes.
        """
        source = Path(directory)
        raw = json.loads((source / "asset.json").read_text(encoding="utf-8"))
        asset = Asset.model_validate({**raw, "scope": self.scope})
        origin = asset.origin
        if not isinstance(origin, ExecutionOrigin) or (
            self.scope.kind == "experiment" and origin.experiment_id != self.scope.ids[-1]
        ):
            raise ValueError(f"asset {asset.id} is not a product of {self.scope.urn}")
        slug = self.slot_slug(asset)
        if source.name != slug:
            raise ValueError(f"asset {asset.id} belongs in slot {slug!r}, not {source.name!r}")
        if asset.file is None or content_ref(LocalFS(), source / asset.file) != asset.content:
            raise ValueError(f"asset {asset.id} bytes do not match {asset.content.digest}")
        with self._lock():
            current = self.find_slug(asset.id)
            if current is None and self.fs.exists(self.fs.join(self.assets_dir, slug)):
                raise ValueError(
                    f"asset slug {slug!r} in {self.scope.urn} belongs to another asset; "
                    f"{asset.id} cannot take it"
                )
            other = asset_by_digest(self.workspace, asset.content.digest)
            if other is not None and other.id != asset.id:
                raise ValueError(f"the bytes of {asset.id} are already {other.ref} ({other.title})")
            if current is not None:
                if self.get(asset.id) == asset:
                    return asset
                self.remove(asset.id)
            self._copy_payload(source, self.fs.join(self.assets_dir, slug))
            return self._read_asset(self.fs.join(self.assets_dir, slug))

    def _copy_payload(self, source: Path, dest: str) -> None:
        if source.is_dir():
            if isinstance(self.fs, LocalFS):
                shutil.copytree(source, dest)
            else:
                self.fs.cp(str(source), dest, recursive=True)
            return
        if isinstance(self.fs, LocalFS):
            shutil.copy2(source, dest)
            return
        self.fs.cp(str(source), dest)

    def payload_location(self, asset_id: str) -> str:
        """Where the asset's bytes belong, whether or not they are there.

        Raises:
            KeyError: *asset_id* is not in this scope.
        """
        asset = self.get(asset_id)
        if isinstance(asset.origin, ExternalOrigin):
            return asset.origin.location
        assert asset.file is not None
        slug = self.find_slug(asset_id)
        if slug is None:
            raise KeyError(asset_id)
        return self.fs.join(self.assets_dir, slug, asset.file)

    def payload_path(self, asset_id: str) -> str:
        """Path of the asset's bytes on the workspace filesystem.

        Raises:
            KeyError: *asset_id* is not in this scope.
            ValueError: The bytes are missing or no longer match the digest.
        """
        asset = self.get(asset_id)
        if isinstance(asset.origin, ExternalOrigin):
            check_external(asset, self.fs)
            return asset.origin.location
        path = self.payload_location(asset_id)
        if not self.fs.exists(path):
            raise ValueError(f"asset {asset_id} bytes are missing at {path}")
        self._verify_content(asset, path)
        return path

    def verify(self, asset_id: str) -> ContentRef:
        """Rehash an asset without changing its record, raising on any mismatch."""
        asset = self.get(asset_id)
        path = self.payload_location(asset_id)
        if isinstance(asset.origin, ExternalOrigin):
            if not isinstance(self.fs, LocalFS):
                raise ValueError(f"cannot verify external asset {asset_id} at {path}")
            _snapshot(Path(path))
        return self._verify_content(asset, path)

    def _verify_content(self, asset: Asset, path: str) -> ContentRef:
        current = content_ref(self.fs, path)
        if current != asset.content:
            raise ValueError(
                f"asset {asset.id} bytes are {current.digest}, record has {asset.content.digest} at {path}"
            )
        return current

    def _write_new(
        self,
        source: Path,
        *,
        slug: str,
        asset_id: str,
        content: ContentRef,
        title: str,
        created_by: AgentRef,
        origin: AssetOrigin,
        media_type: str | None,
        tags: dict[str, str],
    ) -> Asset:
        import mimetypes

        asset_root = self.fs.join(self.assets_dir, slug)
        self.fs.mkdir(asset_root, parents=True, exist_ok=True)
        payload_fields: dict[str, str] = {}
        if not isinstance(origin, ExternalOrigin):
            filename = f"payload{source.suffix}" if source.is_file() else "payload"
            self._copy_payload(source, self.fs.join(asset_root, filename))
            payload_fields["file"] = filename
        guessed = media_type or (mimetypes.guess_type(source.name)[0] if source.is_file() else None)
        asset = Asset(
            id=asset_id,
            scope=self.scope,
            title=title,
            content=content,
            media_type=guessed,
            origin=origin,
            **payload_fields,
            created_at=datetime.now(UTC),
            created_by=created_by,
            tags=tags,
        )
        self.fs.atomic_write_json(
            self.fs.join(asset_root, "asset.json"),
            _asset_record(asset),
        )
        return asset

    def _lock(self) -> AbstractContextManager[None]:
        self.fs.mkdir(self.scope_dir, parents=True, exist_ok=True)
        return file_lock(lock_path(self.fs, self.scope_dir, "assets.lock"))

    def _read_asset(self, directory: str) -> Asset:
        path = self.fs.join(directory, "asset.json")
        raw = json.loads(self.fs.read_text(path))
        try:
            return Asset.model_validate({**raw, "scope": self.scope})
        except ValidationError as exc:
            raise WorkspaceFormatError.invalid(path, exc) from exc

    def _slugs(self) -> set[str]:
        if not self.fs.exists(self.assets_dir):
            return set()
        return {
            name
            for name in self.fs.ls(self.assets_dir, A=True)
            if self.fs.is_dir(self.fs.join(self.assets_dir, name))
        }

    def find_slug(self, asset_id: str) -> str | None:
        for slug in sorted(self._slugs()):
            path = self.fs.join(self.assets_dir, slug, "asset.json")
            if not self.fs.exists(path):
                continue
            raw = json.loads(self.fs.read_text(path))
            if raw.get("id") == asset_id:
                return slug
        return None


__all__ = [
    "AssetRepository",
    "asset_by_digest",
    "asset_by_id",
    "asset_slug",
    "assets_produced_by",
    "content_ref",
    "payload_path_for",
    "run_slot_prefix",
    "scan_asset_repositories",
]

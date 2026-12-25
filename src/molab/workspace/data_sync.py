"""Keep asset bytes and their records in step with the data remote (G14).

The workspace record's ``data_remote`` names a content-addressed store
(:class:`~molab.workspace.data_store.DataStore`). Only registered assets
travel: everything else in a workspace is a record git already holds, or bulk
that can be recomputed and was never cited.

* :func:`asset_states` — is each asset's payload here and is it the bytes its
  record names, and is it in the remote.
* :func:`push_assets` — send the remote every payload it lacks.
* :func:`fetch_assets` — make every payload the bytes its record names.

The one safety rule: **molab never destroys bytes that exist nowhere else.**
A payload that differs from its record is ``outdated`` when the remote holds
its bytes (another version of the asset, left by a pull or a ``git
checkout``), and ``fetch`` replaces it. It is ``modified`` when nothing else
holds them (edited by hand), and ``fetch`` keeps it unless ``force``.
* :func:`stale_runs` — runs whose last successful attempt consumed input
  bytes other than the input asset holds now (``Execution.inputs``).
* :func:`push_workspace` / :func:`pull_workspace` — the two verbs that
  carry a workspace to another machine: records through git, bytes through
  the data remote. Bytes go first on a push, so nobody pulls a record whose
  bytes the remote lacks; records come first on a pull, so the bytes fetched
  are the ones the new records name.

Every function here reads the tree and the store; only push and fetch write,
and they write only store objects and asset payloads.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING, Literal

from .asset_repository import asset_by_id, content_ref, scan_asset_repositories
from .data_store import DataStore
from .domain import ExecutionStatus, ExternalOrigin
from .fs_local import LocalFS

if TYPE_CHECKING:
    from .domain import Asset, ContentRef
    from .run import Run
    from .workspace import Workspace

__all__ = [
    "AssetState",
    "ChangedEvidence",
    "FetchReport",
    "PullResult",
    "PushReport",
    "PushResult",
    "StaleInput",
    "asset_states",
    "changed_evidence",
    "data_store_of",
    "fetch_assets",
    "pull_workspace",
    "push_assets",
    "push_workspace",
    "set_data_remote",
    "stale_runs",
]

PayloadState = Literal["ok", "missing", "outdated", "modified"]


@dataclass(frozen=True)
class AssetState:
    """One asset's payload, here and in the remote."""

    asset: Asset
    path: Path
    state: PayloadState
    pushed: bool | None
    """Whether the remote holds the recorded bytes; ``None`` with no remote."""
    current: ContentRef | None
    """The bytes the payload holds now; ``None`` when it is missing."""


@dataclass(frozen=True)
class PushReport:
    objects: int
    bytes: int
    skipped: tuple[AssetState, ...]
    """Assets whose recorded bytes are not here to send."""


@dataclass(frozen=True)
class FetchReport:
    fetched: int
    bytes: int
    kept: tuple[AssetState, ...]
    """Payloads changed here that exist nowhere else, left alone (``force`` replaces them)."""
    absent: tuple[AssetState, ...]
    """Payloads missing here that the remote does not hold either."""


@dataclass(frozen=True)
class PushResult:
    commit: str | None
    """The commit that swept uncommitted files in; ``None`` when there were none."""
    data: PushReport | None
    """What went to the data remote; ``None`` when the record names none."""


@dataclass(frozen=True)
class PullResult:
    data: FetchReport | None
    """What came back from the data remote; ``None`` when the record names none."""


@dataclass(frozen=True)
class StaleInput:
    """A run whose last successful attempt read other bytes than its input holds now."""

    run: Run
    execution_id: str
    asset_id: str
    pinned: str
    current: str | None
    """The input's digest now; ``None`` when the asset is gone."""


def set_data_remote(ws: Workspace, url: str | None) -> None:
    """Name the data remote in the workspace record, or clear it with ``None``.

    Raises:
        ValueError: *url* is not an absolute path or a ``cluster:/path``.
    """
    normalized = None if url is None else _normalized_url(url)
    ws.metadata = ws.metadata.model_copy(update={"data_remote": normalized})
    ws.save()


def _normalized_url(url: str) -> str:
    """*url* checked, with a local path normalized (``a/../b`` → ``b``)."""
    if url.startswith("@"):
        raise ValueError("a data remote is a path or cluster:/path, not a compute target")
    from molq import Path as MolqPath

    parsed = MolqPath(url)
    if parsed.cluster is not None:
        return url
    if not Path(parsed.as_posix()).is_absolute():
        raise ValueError(
            f"a data remote is shared through the workspace record, so it must be absolute: {url!r}"
        )
    return os.path.normpath(parsed.as_posix())


def data_store_of(ws: Workspace) -> DataStore | None:
    """The store the workspace record names, or ``None`` when it names none."""
    url = ws.metadata.data_remote
    if url is None:
        return None
    from .target import resolve_target

    target, fs = resolve_target(url)
    return DataStore(fs, str(target.path))


def asset_states(ws: Workspace, store: DataStore | None = None) -> list[AssetState]:
    """Every managed asset of *ws*, in tree order, with its payload's state.

    Raises:
        ValueError: The workspace is not on this machine.
    """
    _require_local(ws)
    states: list[AssetState] = []
    for repository in scan_asset_repositories(ws):
        for asset in repository.list():
            if asset.file is None:
                continue  # Data sync must never upload or replace external bytes.
            path = Path(repository.payload_location(asset.id))
            current = content_ref(LocalFS(), path) if path.exists() else None
            if current is None:
                state: PayloadState = "missing"
            elif current.digest == asset.content.digest:
                state = "ok"
            elif store is not None and store.has(current):
                state = "outdated"
            else:
                state = "modified"
            pushed = None if store is None else store.has(asset.content)
            states.append(
                AssetState(asset=asset, path=path, state=state, pushed=pushed, current=current)
            )
    return states


def push_assets(ws: Workspace, store: DataStore) -> PushReport:
    """Send *store* every recorded payload it lacks."""
    objects = sent = 0
    skipped: list[AssetState] = []
    for item in asset_states(ws, store):
        if item.pushed:
            continue
        if item.state != "ok":
            skipped.append(item)
            continue
        sent += store.push(item.path, item.asset.content)
        objects += 1
    return PushReport(objects=objects, bytes=sent, skipped=tuple(skipped))


def fetch_assets(
    ws: Workspace,
    store: DataStore,
    *,
    asset_ids: tuple[str, ...] = (),
    force: bool = False,
) -> FetchReport:
    """Bring back each payload that is not the bytes its record names.

    Args:
        ws: The workspace.
        store: The data remote.
        asset_ids: Only these assets; every asset when empty.
        force: Also replace payloads changed here that exist nowhere else.

    Raises:
        KeyError: An id in *asset_ids* names no asset.
    """
    states = asset_states(ws, store)
    if asset_ids:
        known = {item.asset.id for item in states}
        unknown = [asset_id for asset_id in asset_ids if asset_id not in known]
        for asset_id in unknown:
            asset = asset_by_id(ws, asset_id)
            if asset and isinstance(asset.origin, ExternalOrigin):
                raise ValueError(
                    f"cannot fetch external asset {asset_id} at {asset.origin.location}"
                )
        if unknown:
            raise KeyError(f"no asset {', '.join(unknown)}")
        states = [item for item in states if item.asset.id in asset_ids]
    fetched = received = 0
    kept: list[AssetState] = []
    absent: list[AssetState] = []
    for item in states:
        if item.state == "ok":
            continue
        if item.state == "modified" and not force:
            kept.append(item)
            continue
        if not item.pushed:
            absent.append(item)
            continue
        received += store.fetch(item.asset.content, item.path)
        fetched += 1
    return FetchReport(fetched=fetched, bytes=received, kept=tuple(kept), absent=tuple(absent))


def stale_runs(ws: Workspace) -> list[StaleInput]:
    """Runs whose latest succeeded attempt pinned input bytes the input no longer holds."""
    digests = {
        asset.id: asset.content.digest
        for repository in scan_asset_repositories(ws)
        for asset in repository.list()
    }
    stale: list[StaleInput] = []
    for project in ws.list_projects():
        for experiment in project.list_experiments():
            for run in experiment.list_runs():
                succeeded = [e for e in run.executions if e.status is ExecutionStatus.SUCCEEDED]
                if not succeeded:
                    continue
                last = succeeded[-1]
                stale.extend(
                    StaleInput(
                        run=run,
                        execution_id=last.id,
                        asset_id=pin.asset_id,
                        pinned=pin.digest,
                        current=digests.get(pin.asset_id),
                    )
                    for pin in last.inputs
                    if digests.get(pin.asset_id) != pin.digest
                )
    return stale


def _require_local(ws: Workspace) -> None:
    if not isinstance(ws.fs, LocalFS):
        raise ValueError("asset bytes are pushed and fetched where the workspace lives")


def push_workspace(ws: Workspace, git_remote: str | None) -> PushResult:
    """Commit what is outstanding, send the data remote its bytes, then push git.

    Raises:
        HistoryRemoteError: ``git push`` refused.
        DataStoreError: The data remote refused an object.
    """
    from .history import GitHistory, git_exchange

    history = GitHistory(ws.root)
    commit = history.sweep()
    store = data_store_of(ws)
    report = None if store is None else push_assets(ws, store)
    git_exchange(history.root, "push", git_remote)
    return PushResult(commit=commit, data=report)


def pull_workspace(ws: Workspace, git_remote: str | None, *, force: bool = False) -> PullResult:
    """Commit what is outstanding, fast-forward from git, then fetch the bytes.

    Raises:
        HistoryRemoteError: ``git pull --ff-only`` refused.
        DataStoreError: The data remote holds bytes that are not their digest.
    """
    from .history import GitHistory, git_exchange
    from .workspace import Workspace

    history = GitHistory(ws.root)
    history.sweep()
    git_exchange(history.root, "pull", git_remote)
    pulled = Workspace.load(ws.root)  # the pull may have changed the record
    store = data_store_of(pulled)
    report = None if store is None else fetch_assets(pulled, store, force=force)
    return PullResult(data=report)


@dataclass(frozen=True)
class ChangedEvidence:
    """A sealed attempt's evidence file that no longer matches its seal."""

    run: Run
    execution_id: str
    rel_path: str
    state: str


def changed_evidence(ws: Workspace) -> list[ChangedEvidence]:
    """Every sealed evidence file that was rewritten or removed (``Run.check_evidence``)."""
    found: list[ChangedEvidence] = []
    for project in ws.list_projects():
        for experiment in project.list_experiments():
            for run in experiment.list_runs():
                for execution in run.executions:
                    if not execution.sealed or not execution.evidence:
                        continue
                    found.extend(
                        ChangedEvidence(run, execution.id, check.rel_path, check.state)
                        for check in run.check_evidence(execution.id)
                        if check.state in {"changed", "missing"}
                    )
    return found

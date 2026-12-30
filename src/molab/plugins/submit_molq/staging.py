"""Stage-in / stage-out for remote compute targets.

When a Run executes on a non-local :class:`~molab.workspace.ComputeTarget`,
its working directory must exist on the remote filesystem before the worker
starts and its outputs must come back to the local workspace afterwards.
This module chooses which experiment files to transfer using the destination's
file adapter. All authentication, native file operations and transfer execution
belong to molq. No transport implementation is kept in molab.

The local↔remote contract is intentionally narrow:

* **Stage-in** mirrors the local ``run_dir`` (its ``index.md`` record and
  the other run-level files) into ``target_run_dir`` on the transport's filesystem,
  excluding ``executions/`` and Python bytecode, so no other attempt on the
  remote side is overwritten by a stale local copy. It then uploads the one
  attempt being submitted, ``executions/<id>/``, which carries the QUEUED
  ``execution.json`` the remote worker opens. The run's ``values/`` store
  rides the run-dir mirror; for a RESUME or a partial RERUN the predecessor's
  journal (``executions/<based_on>/workflow.json``) and its ``nodes/`` journals
  are uploaded too, so the worker seeds from the same records it would locally.
  The isolated namespace also
  receives the selected ancestor ``index.md`` records and workflow code/document;
  code bindings are rewritten only in a temporary staging copy. An existing
  Execution source snapshot takes precedence over the live entrypoint. Each
  asset the run names in ``inputs`` is uploaded as its whole slot to the same
  place in the namespace, with its host's record, so the worker resolves the
  ``molab:asset`` ref there as it would locally. So is each product an
  earlier attempt of this run registered, so a later attempt re-registers
  into that slot under the same id.
* **Stage-out** pulls the remote ``executions/<id>/`` back **without** its
  ``execution.json``, **without its bulk tiers** (the attempt directories
  declared not ``versioned``: ``out/``, ``work/``) and without molq's own job
  files (:data:`MOLQ_JOB_FILES`), and the run's ``values/``
  store (the content-addressed values the pulled journal cites; rsync adds
  only the new files), then reads the remote ``execution.json`` and hands it
  to
  :meth:`~molab.workspace.execution_repository.ExecutionRepository.merge_remote`.
  The bulk tiers come back only when that record says the attempt
  **succeeded**. That is the whole of what the rest needs from a failed,
  killed or cancelled attempt: reconcile and the reaper read the record, the
  attempt directory's mtime and the scheduler evidence under ``jobs/``; a person
  reads ``run.log`` / ``traceback.txt`` / ``stdout.log`` / ``stderr.log``; a
  resume seeds from the journal (``workflow.json``, ``nodes/``) and
  ``values/``; asset adoption reads the staged experiment's ``assets/``,
  outside the attempt. None of it lives in ``out/`` or ``work/``, whose
  bytes (a killed MD run's 29 GB trajectory) stay on the target.
  Before the merge, every asset the attempt registered in its staged
  experiment comes back with the id the worker minted, installed by the
  experiment's repository (``AssetRepository.adopt``); a product that cannot
  take its slot here (another asset owns the slug or the bytes) raises and
  leaves the local record unmerged.
  The plugin only moves bytes and decodes JSON; the workspace owns the record
  and decides how the worker's state and the local job ids combine. The
  run-level ``index.md`` is never pulled (its record is immutable and was
  uploaded by stage-in; nothing is derived from it).

Both operations are no-ops when the target's working dir resolves to the
local ``run_dir`` (i.e. a local target with no scratch-root override) so the
``--local`` path stays free of needless rsync calls.

Stage-out **must be idempotent** — molq's reconciler may fire the terminal
callback more than once during recovery. rsync makes the file pull
self-deduplicating, and merging into an already-sealed local record is a
no-op.
"""

from __future__ import annotations

import json
import shutil
import tempfile
from collections.abc import Iterable, Mapping, Sequence
from pathlib import Path, PurePosixPath
from typing import TYPE_CHECKING, Protocol, cast

from molq import MolqError

from molab.ids import hash_bytes
from molab.workspace import Workspace
from molab.workspace.asset_repository import asset_by_id
from molab.workspace.domain import Asset, ExecutionMode, ExecutionOrigin, ExecutionStatus
from molab.workspace.entity_record import ENTITY_FILENAME
from molab.workspace.execution_dirs import JOBS, scratch_dirs
from molab.workspace.execution_repository import ExecutionRepository
from molab.workspace.naming import ASSET_CONTAINER, MOLAB_DIR, VALUE_CONTAINER
from molab.workspace.source_snapshot import SourceCaptureError, copy_sources, source_manifest
from molab.workspace.targets import target_run_dir

if TYPE_CHECKING:
    from molab.workspace import ComputeTarget, Run
    from molab.workspace.fs import FileSystem


#: Never staged either way: bytecode, Finder litter, and each level's machine
#: state (``.molab/``: locks and the node cache belong to the host that made them).
_RSYNC_EXCLUDES = ("__pycache__", "*.pyc", "*.pyo", ".DS_Store", MOLAB_DIR)

MOLQ_JOB_FILES = ".molq"
"""Where molq keeps a job's own files under the project root it was given.

molq puts a job's default logs and (Shell) receipts in
``<project_root>/.molq/jobs/<run_id>`` on the target and never deletes them;
the project owner does. molab gives each attempt's job the attempt's ``jobs/``
as its project root, so these files are that attempt's alone. They are molq's
layout, not a molab record: a running job's are mirrored so its output can be
read (:func:`mirror`), stage-out leaves them on the target, molab keeps
what it reads from them through molq (the job's stdout / stderr, flat as
``jobs/<job>.out`` / ``.err``), and then removes them
on both sides (:func:`~molab.plugins.submit_molq.submit.reconcile_submission`)."""


class StagingFiles(Protocol):
    """The file operations stage-in and stage-out use."""

    def mkdir(self, path: str, *, parents: bool = ..., exist_ok: bool = ...) -> None: ...

    def upload(
        self,
        local: str,
        remote: str,
        *,
        recursive: bool = ...,
        exclude: Sequence[str] = ...,
    ) -> None: ...

    def download(
        self,
        remote: str,
        local: str,
        *,
        recursive: bool = ...,
        exclude: Sequence[str] = ...,
    ) -> None: ...

    def read_text(self, path: str) -> str: ...

    def exists(self, path: str) -> bool: ...

    def glob(self, path: str, pattern: str) -> Iterable[str]: ...


def stage_in(
    transport: StagingFiles,
    mol_run: Run,
    target: ComputeTarget,
    execution_id: str,
    *,
    destination: str | None = None,
) -> None:
    """Mirror the local run dir and one attempt's directory to the target.

    The run dir is uploaded without ``executions/`` so no other attempt on the
    remote side is overwritten; then ``executions/<execution_id>/`` is
    uploaded on its own, so the remote worker finds the QUEUED record it is
    told to open. No-op when source and destination are the same path (a
    local target with no scratch override).

    Args:
        transport: The destination's file adapter.
        mol_run: The run being submitted.
        target: The compute target the run executes on.
        execution_id: The attempt being submitted (``e01``); its record must
            already exist locally.
        destination: Immutable run path resolved by the submitting operation.

    Raises:
        TransportError: An upload or mkdir on the target failed.
    """
    src = str(Path(mol_run.run_dir).resolve())
    workspace = mol_run.experiment.project.workspace
    dst = destination if destination is not None else target_run_dir(target, workspace, mol_run)
    if src == dst:
        return

    transport.mkdir(dst, parents=True, exist_ok=True)
    transport.upload(
        src,
        dst,
        recursive=True,
        exclude=(*_RSYNC_EXCLUDES, "executions"),
    )
    remote_exec = f"{dst}/executions/{execution_id}"
    transport.mkdir(remote_exec, parents=True, exist_ok=True)
    transport.upload(
        str(Path(src) / "executions" / execution_id),
        remote_exec,
        recursive=True,
        exclude=_RSYNC_EXCLUDES,
    )
    _stage_predecessor_journal(transport, mol_run, execution_id, src, dst)

    # One private workspace namespace per run: concurrent runs never overwrite
    # each other's workflow binding. Only selected ancestor metadata is staged.
    root = Path(str(workspace.root)).resolve()
    destination_root = _staged_root(dst, mol_run)
    experiment = mol_run.experiment
    project = experiment.project
    records = [
        root / ENTITY_FILENAME,
        Path(str(project.project_dir)) / ENTITY_FILENAME,
        Path(str(experiment.experiment_dir)) / ENTITY_FILENAME,
    ]
    for host in _stage_assets(transport, mol_run, destination_root):
        if host / ENTITY_FILENAME not in records:
            records.append(host / ENTITY_FILENAME)
    with tempfile.TemporaryDirectory(prefix="molab-worker-") as temporary:
        bundle = Path(temporary)
        document = Path(str(experiment.experiment_dir)) / "workflow.ir.json"
        if document.is_file():
            records.append(document)
        for record in records:
            local = bundle / record.resolve().relative_to(root)
            local.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(record, local)
        locator = experiment.entrypoint
        if experiment.workflow_kind == "code" and locator:
            source, qualname = locator.rsplit(":", 1)
            # Use the existing source-capture contract (file + first-party siblings).
            # Directory entrypoints are shipped as their package, without bytecode.
            code_relative = (
                Path(str(experiment.experiment_dir)).resolve().relative_to(root) / "source"
            )
            code_local = bundle / code_relative
            manifest = mol_run.execution(execution_id).source
            if manifest is not None:
                captured = Path(src) / "executions" / execution_id / "source"
                code_local.mkdir(parents=True, exist_ok=True)
                for entry in manifest.files:
                    original = captured / entry.name
                    if not original.resolve().is_relative_to(captured.resolve()):
                        raise SourceCaptureError("Captured source escapes its execution")
                    if hash_bytes(original.read_bytes()) != entry.sha256:
                        raise SourceCaptureError(f"Captured source changed: {entry.name}")
                    shutil.copy2(original, code_local / entry.name)
                code_remote = destination_root / code_relative / manifest.entrypoint
            elif Path(source).is_dir():
                shutil.copytree(
                    source,
                    code_local / Path(source).name,
                    ignore=shutil.ignore_patterns(*_RSYNC_EXCLUDES),
                )
                code_remote = destination_root / code_relative / Path(source).name
            else:
                capture_root = bundle / Path(str(experiment.experiment_dir)).resolve().relative_to(
                    root
                )
                copy_sources(source_manifest(source), capture_root)
                code_remote = destination_root / code_relative / Path(source).name
            staged_experiment = (
                Workspace.load(bundle).get_project(project.id).get_experiment(experiment.id)
            )
            # Only the entrypoint moves; the graph IR ``define`` stored stays.
            staged_experiment.bind_workflow(
                "code",
                entrypoint=f"{code_remote}:{qualname}",
                document=staged_experiment.workflow_document,
            )
            transport.mkdir(str(destination_root / code_relative), parents=True, exist_ok=True)
            transport.upload(
                str(code_local),
                str(destination_root / code_relative),
                recursive=True,
                exclude=_RSYNC_EXCLUDES,
            )
        for record in records:
            relative_record = record.resolve().relative_to(root)
            remote = destination_root / relative_record
            transport.mkdir(str(remote.parent), parents=True, exist_ok=True)
            transport.upload(str(bundle / relative_record), str(remote))


def _staged_root(remote_run: str, mol_run: Run) -> PurePosixPath:
    """The workspace root of *mol_run*'s private namespace, given its remote run dir."""
    workspace = mol_run.experiment.project.workspace
    relative = Path(mol_run.run_dir).resolve().relative_to(Path(str(workspace.root)).resolve())
    staged = PurePosixPath(remote_run)
    for _part in relative.parts:
        staged = staged.parent
    return staged


def _stage_assets(
    transport: StagingFiles, mol_run: Run, destination_root: PurePosixPath
) -> list[Path]:
    """Upload the asset slots the run needs to the same place in the staged workspace.

    These are each asset the run names in ``inputs``, and each product an
    earlier attempt of this run registered: the worker then finds that slot
    occupied and re-registers into it under the same id, as it would here.

    Returns:
        The host directories those slots belong to, whose records the staged
        workspace needs to find them.

    Raises:
        ValueError: An input names no asset of this workspace.
    """
    workspace = mol_run.experiment.project.workspace
    root = Path(str(workspace.root)).resolve()
    needed: list[Asset] = []
    for asset_id in mol_run.inputs:
        asset = asset_by_id(workspace, asset_id)
        if asset is None:
            raise ValueError(f"input asset {asset_id} is not in this workspace")
        needed.append(asset)
    needed.extend(
        asset
        for asset in mol_run.experiment.assets.list()
        if isinstance(asset.origin, ExecutionOrigin) and asset.origin.run_id == mol_run.id
    )
    hosts: list[Path] = []
    for asset in needed:
        repository = workspace.assets_at(asset.scope)
        slug = repository.find_slug(asset.id)
        assert slug is not None
        host = Path(repository.scope_dir).resolve()
        remote = destination_root / host.relative_to(root) / ASSET_CONTAINER / slug
        transport.mkdir(str(remote), parents=True, exist_ok=True)
        transport.upload(
            str(host / ASSET_CONTAINER / slug), str(remote), recursive=True, exclude=_RSYNC_EXCLUDES
        )
        hosts.append(host)
    return hosts


def _stage_predecessor_journal(
    transport: StagingFiles, mol_run: Run, execution_id: str, src: str, dst: str
) -> None:
    """Upload the journal a RESUME / partial RERUN seeds from, when there is one."""
    record = mol_run.execution(execution_id)
    based_on = record.based_on_execution_id
    seeded = record.mode is ExecutionMode.RESUME or (
        record.mode is ExecutionMode.RERUN and bool(record.selected_tasks)
    )
    if not based_on or not seeded:
        return
    journal = Path(src) / "executions" / based_on / "workflow.json"
    if not journal.is_file():
        return
    remote_dir = f"{dst}/executions/{based_on}"
    transport.mkdir(remote_dir, parents=True, exist_ok=True)
    transport.upload(str(journal), f"{remote_dir}/workflow.json")
    nodes = Path(src) / "executions" / based_on / "nodes"
    if nodes.is_dir():
        remote_nodes = f"{remote_dir}/nodes"
        transport.mkdir(remote_nodes, parents=True, exist_ok=True)
        transport.upload(str(nodes), remote_nodes, recursive=True, exclude=_RSYNC_EXCLUDES)


def mirror(
    transport: StagingFiles,
    mol_run: Run,
    target: ComputeTarget,
    execution_id: str,
    *,
    job_files: bool = True,
) -> None:
    """Pull what the attempt has written so far: its logs, metrics, journal and values.

    Left on the target are its record (``execution.json``: only
    :func:`stage_out` merges it) and its bulk tiers. The pull adds what is
    new, so it is repeated while the job runs, and the run's pages read the
    attempt's files here as they read a local one's.

    With *job_files*, molq's files for the job come too: until the job ends
    they alone hold what it printed. The end of the job replaces them with
    the flat ``jobs/<job>.out`` / ``.err``.

    Raises:
        MolqError: The transfer did not complete; what arrived stays.
    """
    remote_run = remote_run_dir(mol_run, target, execution_id)
    local_run = str(Path(mol_run.run_dir).resolve())
    if remote_run == local_run:
        return
    local_exec = Path(local_run) / "executions" / execution_id
    local_exec.mkdir(parents=True, exist_ok=True)
    transport.download(
        f"{remote_run}/executions/{execution_id}",
        str(local_exec),
        recursive=True,
        # ``/name`` is anchored at the attempt directory (rsync semantics).
        exclude=(
            *_RSYNC_EXCLUDES,
            "execution.json",
            *(f"/{directory.name}" for directory in scratch_dirs()),
            *(() if job_files else (f"/{JOBS.name}/{MOLQ_JOB_FILES}",)),
        ),
    )
    _pull_values(transport, remote_run, local_run)


def stage_out(
    transport: StagingFiles,
    mol_run: Run,
    target: ComputeTarget,
    execution_id: str,
    *,
    job_files: bool = False,
) -> bool:
    """Pull one attempt's files back and merge the worker's record locally.

    The remote ``executions/<execution_id>/`` is pulled without its
    ``execution.json`` and, unless the remote record says it succeeded,
    without its bulk tiers (see the module doc for why that is all the rest
    needs); the remote record is then read and merged through
    ``ExecutionRepository.merge_remote``, so the local job ids survive and a
    locally sealed record is never overwritten. Idempotent: a replayed call
    merges into an already-sealed record, which is a no-op.

    Args:
        transport: The destination's file adapter.
        mol_run: The run the attempt belongs to.
        target: The compute target the attempt ran on.
        execution_id: The attempt to pull back (``e01``).
        job_files: Also pull molq's files for the job (:func:`mirror`).

    Returns:
        Whether the local record now reflects the worker's record: ``True``
        when the remote and local directories are the same path or the merge
        succeeded, ``False`` when the attempt directory or the remote
        ``execution.json`` could not be read (the local record is left as it
        was).

    Raises:
        KeyError: No local record ``execution_id`` exists.
        ValueError: The remote record is another attempt or rewrites a
            creation-time environment key.
    """
    workspace = mol_run.experiment.project.workspace
    remote_run = remote_run_dir(mol_run, target, execution_id)
    local_run = str(Path(mol_run.run_dir).resolve())
    if remote_run == local_run:
        return True

    remote_exec = f"{remote_run}/executions/{execution_id}"
    local_exec = str(Path(local_run) / "executions" / execution_id)
    bulk = [directory.name for directory in scratch_dirs()]
    try:
        mirror(transport, mol_run, target, execution_id, job_files=job_files)
        text = transport.read_text(f"{remote_exec}/execution.json")
        if json.loads(text).get("status") == ExecutionStatus.SUCCEEDED.value:
            _pull_bulk(transport, remote_exec, local_exec, bulk)
        _pull_products(transport, mol_run, execution_id, _staged_root(remote_run, mol_run))
    except MolqError as exc:
        if exc.outcome == "unknown":
            raise
        return False
    except OSError:
        # The remote attempt dir or record may not exist yet (the job ended
        # before the worker wrote anything) or the host is unreachable —
        # leave the local record untouched.
        return False

    ExecutionRepository(
        workspace.root,
        mol_run.run_dir,
        run_id=mol_run.id,
        project_id=mol_run.experiment.project.id,
        fs=workspace.fs,
    ).merge_remote(execution_id, json.loads(text))
    return True


def staged_target(executor: Mapping[str, object]) -> ComputeTarget | None:
    """The remote target an attempt's ``executor`` names; ``None`` for a local attempt.

    Raises:
        pydantic.ValidationError: The executor names a target with a broken address.
    """
    from molab.workspace import ComputeTarget

    name = executor.get("target")
    if not isinstance(name, str):
        return None
    target = ComputeTarget.model_validate(
        {
            "name": name,
            "registry_id": executor.get("registry_id"),
            "cluster_id": executor.get("cluster_id"),
            "scratch_root": executor.get("scratch_root"),
        }
    )
    return target if target.is_remote else None


def bring_home_staged_run(mol_run: Run) -> bool:
    """Pull every bulk tier still on a target for *mol_run*, then release its namespace.

    Reconcile leaves a failed attempt's ``out/`` and ``work/`` on the target
    (:func:`stage_out`). This brings them home for every attempt that has a
    local record, except a tier its record says was pruned, and then deletes
    the run's namespace through :func:`release_staged_run`, so nothing of the
    run is left on the target. Nothing happens while an attempt of the run is
    active.

    Returns:
        Whether a namespace was deleted.

    Raises:
        MolqError: The target could not be reached.
        OSError: A transfer failed; the namespace is then kept.
    """
    from molab.workspace import targets
    from molab.workspace.domain import ACTIVE_EXECUTION_STATUSES

    executions = mol_run.executions
    if any(item.status in ACTIVE_EXECUTION_STATUSES for item in executions):
        return False
    by_target: dict[str, tuple[ComputeTarget, list[str]]] = {}
    for item in executions:
        target = staged_target(item.executor)
        if target is not None:
            by_target.setdefault(target.name, (target, []))[1].append(item.id)
    bulk = [directory.name for directory in scratch_dirs()]
    released = False
    for target, execution_ids in by_target.values():
        fs = targets.to_filesystem(target)
        transport = cast("StagingFiles", fs)
        for execution_id in execution_ids:
            record = mol_run.execution(execution_id)
            remote_exec = (
                f"{remote_run_dir(mol_run, target, execution_id)}/executions/{execution_id}"
            )
            names = [name for name in bulk if name not in record.pruned_dirs]
            _pull_bulk(transport, remote_exec, str(mol_run.execution_dir(execution_id)), names)
        released = release_staged_run(fs, mol_run, target, execution_ids[-1]) or released
    return released


def release_staged_run(
    fs: FileSystem, mol_run: Run, target: ComputeTarget, execution_id: str
) -> bool:
    """Delete *mol_run*'s namespace on *target* once attempt *execution_id* is home.

    Call it only after a succeeded attempt was staged out and sealed: its
    files, values and registered assets are then local, so the namespace
    (``<scratch_root>/<workspace>/<project>/<experiment>/<run>``) holds only
    copies, among them every input asset uploaded for the run. Earlier
    attempts of the run staged there go with it, and so do the experiment,
    project and workspace directories above it once they are empty.

    Nothing is deleted, and ``False`` comes back, when another attempt of the
    run is still active (it shares the namespace), when the attempt ran in the
    workspace itself, or when the path is not a run namespace strictly inside
    the target's scratch root. A removal that fails is logged and leaves the
    namespace for a later call.

    Returns:
        Whether the namespace was deleted.
    """
    from mollog import get_logger

    from molab.workspace.domain import ACTIVE_EXECUTION_STATUSES

    logger = get_logger(__name__)
    if any(
        item.id != execution_id and item.status in ACTIVE_EXECUTION_STATUSES
        for item in mol_run.executions
    ):
        return False
    remote_run = remote_run_dir(mol_run, target, execution_id)
    if not target.is_remote or remote_run == str(Path(mol_run.run_dir).resolve()):
        return False
    namespace = _staged_root(remote_run, mol_run)
    root = PurePosixPath(target.scratch_root)
    if namespace.name != mol_run.id or root not in namespace.parents:
        logger.warning(
            f"run {mol_run.id} attempt {execution_id}: {namespace} is not a run namespace "
            f"under {root}; it is not removed"
        )
        return False
    try:
        if not fs.exists(str(namespace)):  # released earlier
            return False
        fs.rm(str(namespace), recursive=True)
    except (MolqError, OSError) as exc:
        logger.warning(
            f"run {mol_run.id} attempt {execution_id}: staged namespace {namespace} "
            f"is not removed: {exc}"
        )
        return False
    # The experiment, project and workspace levels above it go once empty. A
    # non-recursive ``rm`` of a directory is ``rmdir``: one another run is
    # staging into right now is not empty, refuses, and stays.
    for parent in namespace.parents:
        if parent == root:
            break
        try:
            fs.rm(str(parent))
        except (MolqError, OSError):
            break
    return True


def remote_run_dir(mol_run: Run, target: ComputeTarget, execution_id: str) -> str:
    """Where attempt *execution_id* of *mol_run* was staged on *target*.

    The path recorded at submit (``executor["remote_run_dir"]``) wins, so a
    later change of the target's scratch root does not lose the attempt.

    Raises:
        ValueError: The recorded path is not a string.
    """
    record = next((item for item in mol_run.executions if item.id == execution_id), None)
    frozen_path = record.executor.get("remote_run_dir") if record is not None else None
    if frozen_path is not None and not isinstance(frozen_path, str):
        raise ValueError("Execution remote_run_dir must be a path string")
    if frozen_path is not None:
        return frozen_path
    return target_run_dir(target, mol_run.experiment.project.workspace, mol_run)


def _pull_bulk(
    transport: StagingFiles, remote_exec: str, local_exec: str, names: Sequence[str]
) -> None:
    """Pull the bulk tiers *names* of a succeeded attempt; an absent one has nothing to pull."""
    for name in names:
        remote = f"{remote_exec}/{name}"
        if not transport.exists(remote):
            continue
        local = Path(local_exec) / name
        local.mkdir(parents=True, exist_ok=True)
        transport.download(remote, str(local), recursive=True, exclude=_RSYNC_EXCLUDES)


def _pull_products(
    transport: StagingFiles, mol_run: Run, execution_id: str, staged_root: PurePosixPath
) -> None:
    """Bring back every asset attempt *execution_id* registered in its staged experiment.

    Each slot keeps the id the worker minted; the experiment's repository
    installs it (:meth:`~molab.workspace.asset_repository.AssetRepository.adopt`).
    A slot already here with the same bytes and producer is not transferred again.

    Raises:
        ValueError: A product cannot take its slot here (see ``adopt``).
    """
    workspace = mol_run.experiment.project.workspace
    experiment_dir = Path(str(mol_run.experiment.experiment_dir)).resolve()
    relative = experiment_dir.relative_to(Path(str(workspace.root)).resolve())
    remote_assets = staged_root / relative / ASSET_CONTAINER
    if not transport.exists(str(remote_assets)):
        return
    repository = mol_run.experiment.assets
    for record in sorted(transport.glob(str(remote_assets), "*/asset.json")):
        raw = json.loads(transport.read_text(record))
        origin = raw.get("origin") or {}
        if origin.get("run_id") != mol_run.id or origin.get("execution_id") != execution_id:
            continue
        local = asset_by_id(workspace, raw["id"])
        if (
            local is not None
            and local.content.digest == raw["content"]["digest"]
            and local.origin.model_dump(mode="json") == origin
        ):
            continue
        slot = PurePosixPath(record).parent
        with tempfile.TemporaryDirectory(prefix="molab-product-") as temporary:
            pulled = Path(temporary) / slot.name
            pulled.mkdir()
            transport.download(str(slot), str(pulled), recursive=True, exclude=_RSYNC_EXCLUDES)
            repository.adopt(pulled)


def _pull_values(transport: StagingFiles, remote_run: str, local_run: str) -> None:
    """Pull the run's ``values/`` store back; a remote run without one has nothing to pull."""
    remote_values = f"{remote_run}/{VALUE_CONTAINER}"
    if not transport.exists(remote_values):
        return
    local_values = Path(local_run) / VALUE_CONTAINER
    local_values.mkdir(parents=True, exist_ok=True)
    transport.download(remote_values, str(local_values), recursive=True, exclude=_RSYNC_EXCLUDES)


__all__ = ["StagingFiles", "stage_in", "stage_out"]

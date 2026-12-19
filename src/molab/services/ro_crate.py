"""``molab experiment export --format ro-crate`` — an experiment as an RO-Crate 1.1 zip.

The crate is the experiment's directory, less its disposable ``scratch/``
(D90) and each level's machine state (``.molab/``), plus one ``ro-crate-metadata.json`` at the root that says what the
files are:

* every file is a ``File`` (an asset's payload carries its ``molab:asset``
  id, title, media type and sha256; a directory asset is a ``Dataset``);
* every attempt is a ``CreateAction``: its status and times, the run's
  parameters, the assets it was given (``object``) and the ones it registered
  (``result``), and the experiment's ``workflow.py`` as its ``instrument``;
* every knowledge document carries its class (``Finding``, ``Note``, …) as
  ``additionalType``.

Identifiers are the ``molab:`` refs, so a crate unpacked anywhere still names
the same entities. The zip is streamed to a file, never held in memory.
A local workspace only: the export reads the files where they are.
"""

from __future__ import annotations

import json
import os
import tempfile
import zipfile
from collections.abc import Iterable
from datetime import UTC, datetime
from pathlib import Path
from typing import TYPE_CHECKING, Any, Final

if TYPE_CHECKING:
    from molab.workspace import Experiment, Run
    from molab.workspace.domain import Asset, Execution

__all__ = ["METADATA_FILENAME", "RO_CRATE_PROFILE", "build_metadata", "export_ro_crate"]

#: The RO-Crate version this export conforms to.
RO_CRATE_PROFILE: Final = "https://w3id.org/ro/crate/1.1"
#: The metadata file at the crate root.
METADATA_FILENAME: Final = "ro-crate-metadata.json"

_STATUS: Final = {
    "succeeded": "http://schema.org/CompletedActionStatus",
    "failed": "http://schema.org/FailedActionStatus",
    "cancelled": "http://schema.org/FailedActionStatus",
    "interrupted": "http://schema.org/FailedActionStatus",
    # Finished, goal not met: the action completed; whether it converged is
    # the attempt's ``outcome_reason``, not a failure.
    "stopped": "http://schema.org/CompletedActionStatus",
}

Entity = dict[str, Any]


def export_ro_crate(experiment: Experiment, dest: Path) -> Path:
    """Write *experiment* as an RO-Crate zip at *dest*; return the path written (resolved).

    The zip is written beside *dest* and renamed into place, so a failure
    leaves no partial file.

    Raises:
        ValueError: The workspace is not on a local filesystem, or *dest*
            lies inside the experiment it would pack (symlinks resolved).
        OSError: *dest* cannot be written.
    """
    from molab.fs import LocalFS

    if not isinstance(experiment.workspace.fs, LocalFS):
        raise ValueError(
            "export reads a local workspace; on a remote one run it there: "
            "molab target exec -- molab experiment export …"
        )
    root = Path(str(experiment.resolve()))
    # The check and the write use one path, resolved: ``/tmp`` is
    # ``/private/tmp`` on macOS, a path spelled through a symlink must not slip
    # the zip into what it packs, and a symlink *at* dest is written through
    # (its target is checked and replaced), never replaced itself.
    target = dest.resolve()
    if target.is_relative_to(root.resolve()):
        raise ValueError(f"{dest} is inside the experiment it would pack; write it elsewhere")
    files = _files(root)
    metadata = build_metadata(experiment, root, files)
    fd, name = tempfile.mkstemp(prefix=f".{target.name}.", suffix=".partial", dir=target.parent)
    os.close(fd)
    partial = Path(name)
    try:
        with zipfile.ZipFile(partial, "w", compression=zipfile.ZIP_DEFLATED) as archive:
            archive.writestr(METADATA_FILENAME, json.dumps(metadata, indent=2, ensure_ascii=False))
            for path in files:
                archive.write(path, path.relative_to(root).as_posix())
        partial.replace(target)
    except BaseException:
        partial.unlink(missing_ok=True)
        raise
    return target


def build_metadata(experiment: Experiment, root: Path, files: Iterable[Path]) -> dict[str, Any]:
    """The ``ro-crate-metadata.json`` document for *experiment*'s *files*."""
    from molab.workspace.refs import ref_of

    entities: dict[str, Entity] = {}
    for path in files:
        rel = path.relative_to(root).as_posix()
        entities[rel] = {"@id": rel, "@type": "File", "contentSize": str(path.stat().st_size)}
    for asset in experiment.assets.list():
        _describe_asset(entities, root, experiment, asset)
    _describe_knowledge(entities, root)

    by_ref = {
        entity["identifier"]: key for key, entity in entities.items() if "identifier" in entity
    }
    actions: list[Entity] = []
    for run in experiment.list_runs():
        for execution in run.executions:
            actions.extend(_attempt(by_ref, root, experiment, run, execution))

    crate: Entity = {
        "@id": "./",
        "@type": "Dataset",
        "name": experiment.name,
        "description": f"molab experiment {experiment.name!r}: its runs, attempts, assets and knowledge.",
        "identifier": str(ref_of(experiment)),
        "datePublished": datetime.now(UTC).isoformat(timespec="seconds"),
        "hasPart": [{"@id": key} for key in sorted(entities) if not key.startswith("#")],
        "mentions": [
            {"@id": action["@id"]} for action in actions if action["@type"] == "CreateAction"
        ],
    }
    descriptor: Entity = {
        "@id": METADATA_FILENAME,
        "@type": "CreativeWork",
        "conformsTo": {"@id": RO_CRATE_PROFILE},
        "about": {"@id": "./"},
    }
    graph = [descriptor, crate, *(entities[key] for key in sorted(entities)), *actions]
    return {"@context": f"{RO_CRATE_PROFILE}/context", "@graph": graph}


def _files(root: Path) -> list[Path]:
    """Every regular file under *root* but ``scratch/`` and any level's ``.molab/``, sorted.

    A stale metadata file at the root is replaced, not packed.
    """
    from molab.workspace.naming import MOLAB_DIR, SCRATCH_CONTAINER

    scratch = root / SCRATCH_CONTAINER
    return sorted(
        path
        for path in root.rglob("*")
        if path.is_file()
        and not path.is_symlink()
        and path != root / METADATA_FILENAME
        and not path.is_relative_to(scratch)
        and MOLAB_DIR not in path.relative_to(root).parts
    )


def _describe_asset(
    entities: dict[str, Entity], root: Path, experiment: Experiment, asset: Asset
) -> None:
    payload = Path(experiment.assets.payload_path(asset.id))
    rel = payload.as_uri() if asset.file is None else payload.relative_to(root).as_posix()
    facts: Entity = {
        "name": asset.title,
        "identifier": asset.ref,
        "dateCreated": asset.created_at.isoformat(),
    }
    if asset.media_type:
        facts["encodingFormat"] = asset.media_type
    if asset.content.kind == "directory":
        entities[f"{rel}/"] = {"@id": f"{rel}/", "@type": "Dataset", **facts}
        return
    digest = asset.content.digest
    facts["sha256"] = digest.removeprefix("sha256:")
    entities.setdefault(rel, {"@id": rel, "@type": "File"}).update(facts)


def _describe_knowledge(entities: dict[str, Entity], root: Path) -> None:
    from molab.knowledge.concepts import class_of
    from molab.knowledge.frontmatter import split_frontmatter
    from molab.knowledge.naming import KNOWLEDGE_CONTAINER

    for rel, entity in entities.items():
        if f"{KNOWLEDGE_CONTAINER}/" not in f"/{rel}" or not rel.endswith((".md", ".html", ".tex")):
            continue
        path = root / rel
        try:
            meta, _body = split_frontmatter(path.read_text(encoding="utf-8"), path=path)
        except (OSError, UnicodeDecodeError, ValueError):
            continue  # not a document: it stays a plain File
        kind = class_of(meta)
        if kind is not None:
            entity["additionalType"] = kind.__name__
            entity["name"] = str(meta.get("name") or path.stem)


def _attempt(
    by_ref: dict[str, str], root: Path, experiment: Experiment, run: Run, execution: Execution
) -> list[Entity]:
    """The ``CreateAction`` of one attempt, and the parameter values it names."""
    from molab.workspace.asset_repository import assets_produced_by
    from molab.workspace.refs import MolabRef

    action_id = f"#{run.id}/{execution.id}"
    params = [
        {"@id": f"{action_id}/param/{key}", "@type": "PropertyValue", "name": key, "value": value}
        for key, value in sorted(run.parameters.items())
    ]
    ref = MolabRef(experiment_id=experiment.id, run_id=run.id, execution_id=execution.id)
    action: Entity = {
        "@id": action_id,
        "@type": "CreateAction",
        "name": f"{Path(str(run.resolve())).name} {execution.id}",
        "identifier": str(ref),
        "actionStatus": _STATUS.get(execution.status.value, "http://schema.org/ActiveActionStatus"),
        "object": [
            *(_asset_id(by_ref, str(MolabRef(asset_id=asset_id))) for asset_id in run.inputs),
            *({"@id": param["@id"]} for param in params),
        ],
        "result": [
            _asset_id(by_ref, asset.ref)
            for asset in assets_produced_by(experiment.workspace, execution.id, run_id=run.id)
        ],
    }
    if execution.started_at is not None:
        action["startTime"] = execution.started_at.isoformat()
    if execution.finished_at is not None:
        action["endTime"] = execution.finished_at.isoformat()
    if (root / "workflow.py").is_file():
        action["instrument"] = {"@id": "workflow.py"}
    return [action, *params]


def _asset_id(by_ref: dict[str, str], ref: str) -> Entity:
    """The crate entity an asset ref names; a ref outside the crate stays a URI."""
    return {"@id": by_ref.get(ref, ref)}

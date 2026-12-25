"""Typed exceptions for workspace storage operations.

The two families:

* ``*NotFoundError`` (``LookupError`` subclasses) — strict getter
  raised when the requested entity does not exist.
* ``*ExistsError`` (``ValueError`` subclasses) — strict-create
  raised when the entity already exists and the caller asked for
  a brand-new one.

The idempotent ``add_*`` factories (``Workspace.add_project`` /
``Project.add_experiment`` / ``Experiment.add_run``) raise neither —
they return the existing entity if found.

These classes carry the entity identifier in the message so that
upstream layers (``server/exceptions.py``) can format HTTP
responses without re-parsing.

The two abstract bases (``_WorkspaceLookupError`` /
``_WorkspaceConflictError``) exist to give the server layer a
single ``isinstance`` check for the 404 / 409 mapping; they are
intentionally not exported from ``molab.workspace``.
"""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from molab.workspace.refs import MolabRef


class _WorkspaceLookupError(LookupError):
    """Base for ``*NotFoundError`` — strict getter miss."""

    _entity_kind: str = "entity"

    def __init__(self, entity_id: str) -> None:
        super().__init__(f"{self._entity_kind} {entity_id!r} not found")
        self.entity_id = entity_id


class RefNotFoundError(_WorkspaceLookupError):
    """A ``molab:`` reference names an entity that is not in the workspace.

    ``entity_id`` is the id of the first missing segment. ``segment`` is that
    segment's kind (``project``, ``experiment``, ``run``, ``execution``,
    ``artifact``). ``ref`` is the reference that was walked, or ``None`` when
    a bare id missed.
    """

    def __init__(self, ref: MolabRef | None, segment: str, entity_id: str) -> None:
        if ref is None:
            message = f"{segment} {entity_id!r} not found"
        else:
            message = f"{ref}: {segment} {entity_id!r} not found"
        LookupError.__init__(self, message)
        self.ref = ref
        self.segment = segment
        self.entity_id = entity_id


class AmbiguousRefError(LookupError):
    """More than one entity matches an id, so no reference is chosen.

    Attributes:
        entity_id: The id that matched more than once.
        candidates: One reference per match.
        locations: Optional extra locations (asset scope), empty by default.
    """

    def __init__(
        self,
        entity_id: str,
        candidates: tuple[MolabRef, ...],
        *,
        locations: tuple[str, ...] = (),
    ) -> None:
        listed = ", ".join(str(candidate) for candidate in candidates)
        message = f"{entity_id!r} is ambiguous: {listed}"
        if locations:
            message = f"{message} ({', '.join(locations)})"
        super().__init__(message)
        self.entity_id = entity_id
        self.candidates = candidates
        self.locations = locations


class _WorkspaceConflictError(ValueError):
    """Base for ``*ExistsError`` — strict-create collision."""

    _entity_kind: str = "entity"

    def __init__(self, entity_id: str) -> None:
        super().__init__(f"{self._entity_kind} {entity_id!r} already exists")
        self.entity_id = entity_id


class ProjectNotFoundError(_WorkspaceLookupError):
    """Raised by ``Workspace.get_project(id)`` when no such project exists."""

    _entity_kind = "project"


class ExperimentNotFoundError(_WorkspaceLookupError):
    """Raised by ``Project.experiment(id)`` when no such experiment exists."""

    _entity_kind = "experiment"


class RunNotFoundError(_WorkspaceLookupError):
    """Raised by ``Experiment.run(id)`` when no such run exists."""

    _entity_kind = "run"


class ProjectExistsError(_WorkspaceConflictError):
    """Raised by ``Workspace.create_project`` when the project exists."""

    _entity_kind = "project"


class ExperimentExistsError(_WorkspaceConflictError):
    """Raised by ``Project.create_experiment`` when the experiment exists."""

    _entity_kind = "experiment"


class RunExistsError(_WorkspaceConflictError):
    """Raised by ``Experiment.create_run`` when the run exists."""

    _entity_kind = "run"


class FolderMoveCollisionError(ValueError):
    """Raised by ``Folder.move_to`` when the destination already exists.

    Distinct from ``*ExistsError`` because the colliding party is not a
    workspace entity but any pre-existing path at the move destination.
    The message names both source and target paths so the caller can act
    without re-running the operation.
    """

    def __init__(self, src: str, dst: str) -> None:
        super().__init__(f"cannot move {src!r} to {dst!r}: destination exists")
        self.src = src
        self.dst = dst


class AttemptNotHomeError(ValueError):
    """Raised when a folder is deleted while an attempt under it is still away.

    An attempt dispatched to a compute target is open here until its files
    come home; deleting its run then would leave the attempt on the target
    with nothing to bring it back. The message names the run, the attempt
    and the target.
    """


class RunDeleteRefusedError(ValueError):
    """Raised when a run is not deleted, and nothing of it was removed.

    Either an attempt is still active (``active`` names it: cancel it
    first), or the run registered products and the caller did not ask for
    them to go too (``assets`` names their slot directories).
    """

    def __init__(
        self,
        message: str,
        *,
        active: tuple[str, ...] = (),
        assets: tuple[str, ...] = (),
    ) -> None:
        super().__init__(message)
        self.active = active
        self.assets = assets


class WorkspaceFormatError(RuntimeError):
    """A file on disk is not in the format this molab reads.

    Before 1.0 the on-disk format changes without a migration path, so a tree
    an older molab wrote is refused, never upgraded. The message names the
    file and what is wrong with it. The server maps this to HTTP 409
    ``WORKSPACE_FORMAT``.
    """

    def __init__(self, path: str, reason: str) -> None:
        super().__init__(
            f"{path!r} is not in the current molab format ({reason}). An older molab "
            "wrote it; before 1.0 there is no migration path."
        )
        self.path = path
        self.reason = reason

    @classmethod
    def invalid(cls, path: str, exc: Exception) -> WorkspaceFormatError:
        """The error for a record that does not validate, naming its bad keys.

        *exc* is a pydantic ``ValidationError``; an unknown key (``extra``
        forbidden) and a missing one are both named, at most five.
        """
        errors = getattr(exc, "errors", None)
        if not callable(errors):
            return cls(path, str(exc))
        found = errors()
        named = [
            f"{'.'.join(str(part) for part in error.get('loc', ())) or '<root>'}: {error.get('msg', '')}"
            for error in found[:5]
        ]
        more = f" (+{len(found) - 5} more)" if len(found) > 5 else ""
        return cls(path, "; ".join(named) + more)


__all__ = [
    "AmbiguousRefError",
    "AttemptNotHomeError",
    "ExperimentExistsError",
    "ExperimentNotFoundError",
    "FolderMoveCollisionError",
    "ProjectExistsError",
    "ProjectNotFoundError",
    "RefNotFoundError",
    "RunDeleteRefusedError",
    "RunExistsError",
    "RunNotFoundError",
    "WorkspaceFormatError",
]

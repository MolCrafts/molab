"""Record scientific intent — Project, Experiment revision, Run — in history.

The ``index.md`` records are the declarations; this class only commits them so
the workspace's git log reads as a scientific narrative rather than a series
of anonymous file changes.
"""

from __future__ import annotations

from datetime import UTC, datetime

from molab._typing import JSONValue

from .fs import FileSystem, PathArg
from .fs_local import LocalFS
from .history import SYSTEM_AGENT, AgentRef, EntityRef, GitHistory, Relation

__all__ = ["SYSTEM_AGENT", "ScientificRepository"]


def _when(record: dict[str, JSONValue], key: str) -> datetime:
    raw = record.get(key)
    if isinstance(raw, str):
        try:
            return datetime.fromisoformat(raw)
        except ValueError:
            pass
    return datetime.now(UTC)


class ScientificRepository:
    """Commit each declaration with a typed fact in the message trailers."""

    def __init__(
        self,
        workspace_root: PathArg,
        *,
        fs: FileSystem | None = None,
        history: GitHistory | None = None,
    ) -> None:
        self.root = str(workspace_root)
        self.fs = fs or LocalFS()
        self.history = history or GitHistory(self.root)

    def record_project(
        self,
        record: dict[str, JSONValue],
        *,
        workspace_id: str,
        path: PathArg | None = None,
        also: tuple[PathArg, ...] = (),
    ) -> None:
        self.history.record(
            "ProjectCreated",
            subject=EntityRef(id=str(record["id"]), type="project"),
            agent=SYSTEM_AGENT,
            relations=(
                Relation(
                    predicate="wasAttributedTo",
                    object=EntityRef(id=workspace_id, type="workspace"),
                ),
            ),
            summary=str(record.get("name") or record["id"]),
            paths=((path,) if path else ()) + also,
            occurred_at=_when(record, "created_at"),
        )

    def record_experiment(
        self,
        record: dict[str, JSONValue],
        *,
        project_id: str,
        path: PathArg | None = None,
        also: tuple[PathArg, ...] = (),
    ) -> None:
        self.history.record(
            "ExperimentCreated",
            subject=EntityRef(id=str(record["id"]), type="experiment"),
            agent=SYSTEM_AGENT,
            relations=(
                Relation(predicate="partOf", object=EntityRef(id=project_id, type="project")),
                Relation(
                    predicate="hasRevision",
                    object=EntityRef(id=str(record["revision_id"]), type="experiment-revision"),
                ),
            ),
            summary=str(record.get("name") or record["id"]),
            paths=((path,) if path else ()) + also,
            occurred_at=_when(record, "created_at"),
        )

    def record_experiment_revision(
        self,
        record: dict[str, JSONValue],
        *,
        project_id: str,
        path: PathArg | None = None,
        also: tuple[PathArg, ...] = (),
    ) -> None:
        self.history.record(
            "ExperimentRevised",
            subject=EntityRef(id=str(record["revision_id"]), type="experiment-revision"),
            agent=SYSTEM_AGENT,
            relations=(
                Relation(
                    predicate="revisionOf",
                    object=EntityRef(id=str(record["id"]), type="experiment"),
                ),
                Relation(predicate="partOf", object=EntityRef(id=project_id, type="project")),
            ),
            summary=f"{record.get('name') or record['id']} rev {record.get('revision', '?')}",
            paths=((path,) if path else ()) + also,
            occurred_at=_when(record, "revision_created_at"),
        )

    def record_run(
        self,
        record: dict[str, JSONValue],
        *,
        experiment_id: str,
        path: PathArg | None = None,
        also: tuple[PathArg, ...] = (),
    ) -> None:
        relations = [
            Relation(
                predicate="instanceOf",
                object=EntityRef(
                    id=str(record["experiment_revision_id"]), type="experiment-revision"
                ),
            ),
            Relation(predicate="partOf", object=EntityRef(id=experiment_id, type="experiment")),
        ]
        raw_ids = record.get("inputs", [])
        if isinstance(raw_ids, list):
            relations.extend(
                Relation(predicate="uses", object=EntityRef(id=str(value), type="asset"))
                for value in raw_ids
            )
        name = self.fs.basename(str(path)) if path else str(record["id"])
        self.history.record(
            "RunDefined",
            subject=EntityRef(id=str(record["id"]), type="run"),
            agent=SYSTEM_AGENT,
            relations=tuple(relations),
            summary=name,
            paths=((path,) if path else ()) + also,
            occurred_at=_when(record, "created_at"),
        )

    def record_run_deleted(
        self,
        run_id: str,
        *,
        experiment_id: str,
        name: str,
        paths: tuple[PathArg, ...],
        agent: AgentRef = SYSTEM_AGENT,
        summary: str = "",
    ) -> None:
        """Commit a run's removal: its directory and the asset slots that went with it."""
        self.history.record(
            "RunDeleted",
            subject=EntityRef(id=run_id, type="run"),
            agent=agent,
            relations=(
                Relation(predicate="partOf", object=EntityRef(id=experiment_id, type="experiment")),
            ),
            summary=summary or name,
            paths=paths,
        )

    def record_run_resolution(
        self,
        run_id: str,
        *,
        experiment_id: str,
        execution_id: str,
        resolved: bool,
        path: PathArg,
        agent: AgentRef = SYSTEM_AGENT,
        summary: str = "",
    ) -> None:
        """Commit a run's attempt marked resolved (``RunResolved``) or open again (``RunReopened``).

        *path* is the experiment's record, the resolution's one home.
        """
        self.history.record(
            "RunResolved" if resolved else "RunReopened",
            subject=EntityRef(id=run_id, type="run"),
            agent=agent,
            relations=(
                Relation(predicate="partOf", object=EntityRef(id=experiment_id, type="experiment")),
                Relation(
                    predicate="about",
                    object=EntityRef(id=f"{run_id}/{execution_id}", type="execution"),
                ),
            ),
            summary=summary or f"{run_id} {execution_id}",
            paths=(path,),
        )

    def record_project_configured(
        self,
        project_id: str,
        *,
        path: PathArg,
        agent: AgentRef = SYSTEM_AGENT,
        summary: str = "",
    ) -> None:
        """Commit a change to a project record's ``config`` (``ProjectConfigured``)."""
        self.history.record(
            "ProjectConfigured",
            subject=EntityRef(id=project_id, type="project"),
            agent=agent,
            summary=summary or project_id,
            paths=(path,),
        )

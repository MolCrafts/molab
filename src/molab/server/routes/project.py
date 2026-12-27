"""Project routes for Molab API."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import Field

from molab.services.auth import AuthUser
from molab.workspace.errors import AttemptNotHomeError

from ..deps import get_workspace
from ..deps.auth import get_optional_user
from ..deps.served import active_served_key, assert_workspace_writable
from ..exceptions import AssetNotFoundError, ProjectNotFoundError
from ..schemas import (
    ManagedAssetResponse,
    MessageResponse,
    ProjectCreateRequest,
    ProjectResponse,
)
from ..schemas._wire import ApiModel
from .preview import stream_asset

router = APIRouter(prefix="/projects", tags=["projects"])


@router.get("", response_model=list[ProjectResponse])
def list_projects(workspace=Depends(get_workspace)) -> list[ProjectResponse]:  # noqa: ANN001
    # experimentCount is what the UI shows before a project is expanded
    # ("3 exp" vs forever "…"); cheap list_experiments on open is intentional.
    return [
        ProjectResponse.from_model(p, experiment_count=len(p.list_experiments()))
        for p in workspace.list_projects()
    ]


@router.get("/{project_id}", response_model=ProjectResponse)
def get_project(project_id: str, workspace=Depends(get_workspace)) -> ProjectResponse:  # noqa: ANN001
    project = workspace.get_project(project_id)
    return ProjectResponse.from_model(project, experiment_count=len(project.list_experiments()))


@router.post("", response_model=ProjectResponse, status_code=201)
def create_project(
    project: ProjectCreateRequest,
    workspace=Depends(get_workspace),  # noqa: ANN001
) -> ProjectResponse:
    new_project = workspace.add_project(project.name)
    return ProjectResponse.from_model(new_project)


@router.delete("/{project_id}", response_model=MessageResponse)
def delete_project(project_id: str, workspace=Depends(get_workspace)) -> MessageResponse:  # noqa: ANN001
    try:
        workspace.remove_project(project_id)
    except KeyError:
        raise ProjectNotFoundError(project_id)  # noqa: B904
    except AttemptNotHomeError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return MessageResponse(message="Project deleted")


# ── Project Assets ──────────────────────────────────────────────────────────


@router.get("/{project_id}/assets", response_model=list[ManagedAssetResponse])
def list_project_assets(
    project_id: str,
    workspace=Depends(get_workspace),  # noqa: ANN001
) -> list[ManagedAssetResponse]:
    """List the assets a project and its experiments own, newest first."""
    project = workspace.get_project(project_id)
    hosts = [project, *project.list_experiments()]
    assets = [asset for host in hosts for asset in host.assets.list()]
    return [
        ManagedAssetResponse.from_model(asset, workspace.fs)
        for asset in sorted(assets, key=lambda asset: asset.created_at, reverse=True)
    ]


class AssetImportRequest(ApiModel):
    """Import a file already in the served workspace as a project asset."""

    name: str = Field(..., min_length=1, description="Asset title.")
    path: str = Field(..., min_length=1, description="Workspace-relative path of the file.")


def _require_writable(request: Request) -> None:
    """Reject a mutating request against a remote (read-only) served workspace."""
    assert_workspace_writable(active_served_key() or "", request.method)


@router.post(
    "/{project_id}/assets",
    response_model=ManagedAssetResponse,
    status_code=201,
    dependencies=[Depends(_require_writable)],
)
def import_project_asset(
    project_id: str,
    body: AssetImportRequest,
    workspace=Depends(get_workspace),  # noqa: ANN001
) -> ManagedAssetResponse:
    """Import a workspace file as a project asset — the same verb as ``molab asset import``.

    422 when the path is not a file inside the served directory.
    """
    from pathlib import Path as _LocalPath
    from pathlib import PurePosixPath

    pure = PurePosixPath(body.path)
    if pure.is_absolute() or ".." in pure.parts:
        raise HTTPException(422, f"{body.path!r} must be a path inside the served directory")
    root = _LocalPath(str(workspace.root)).resolve()
    source = (root / pure).resolve()
    if not source.is_relative_to(root) or not source.is_file():
        raise HTTPException(422, f"{body.path!r} is not a file in the served directory")
    project = workspace.get_project(project_id)
    try:
        asset = project.import_asset(body.name, source, tags={"role": "import"})
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    return ManagedAssetResponse.from_model(asset, workspace.fs)


class AssetLinkRequest(ApiModel):
    """External path on the server host."""

    name: str = Field(..., min_length=1)
    path: str = Field(..., min_length=1, description="Absolute path of a file or directory.")


@router.post(
    "/{project_id}/assets/link", status_code=201, dependencies=[Depends(_require_writable)]
)
def link_project_asset(
    project_id: str,
    body: AssetLinkRequest,
    workspace=Depends(get_workspace),  # noqa: ANN001
) -> ManagedAssetResponse:
    """Register an external file or directory without copying it."""
    project = workspace.get_project(project_id)
    try:
        asset = project.link_asset(body.name, body.path, tags={"role": "external"})
    except (ValueError, OSError) as exc:
        raise HTTPException(422, str(exc)) from exc
    return ManagedAssetResponse.from_model(asset, workspace.fs)


@router.get("/{project_id}/assets/{asset_id}", response_model=ManagedAssetResponse)
def get_project_asset(
    project_id: str,
    asset_id: str,
    workspace=Depends(get_workspace),  # noqa: ANN001
) -> ManagedAssetResponse:
    project = workspace.get_project(project_id)
    try:
        asset = project.assets.get(asset_id)
    except KeyError:
        raise AssetNotFoundError(asset_id) from None
    return ManagedAssetResponse.from_model(asset, workspace.fs)


@router.get("/{project_id}/assets/{asset_id}/download")
def download_project_asset(project_id: str, asset_id: str, workspace=Depends(get_workspace)):  # noqa: ANN001, ANN201
    project = workspace.get_project(project_id)
    try:
        asset = project.assets.get(asset_id)
    except KeyError:
        raise AssetNotFoundError(asset_id) from None
    return stream_asset(workspace, asset)


# ── Project metric readers (run at ingest) ──────────────────────────────────


class MetricReaderRow(ApiModel):
    """One reader ingest can use in this project: a built-in entry point or the project's own."""

    name: str
    kind: str = Field(description="builtin (a package's entry point) or project.")
    source: str
    format: str | None = None
    patterns: list[str] = Field(default_factory=list)
    matched: int = Field(0, description="Files in the project's attempts a pattern matches.")
    sniffFailed: int = Field(0, description="Matched files the reader's sniff refused.")
    error: str | None = Field(None, description="Why the reader did not load.")


class MetricReadersResponse(ApiModel):
    readers: list[MetricReaderRow]


class MetricReaderAddRequest(ApiModel):
    name: str = Field(..., min_length=1)
    source: str = Field(..., description="FILE:CLASS, the file relative to the project.")
    patterns: list[str] = Field(..., min_length=1)


class UnreadableFile(ApiModel):
    path: str
    reason: str


class MetricReaderTestResponse(ApiModel):
    """A dry run of one reader over the files it matches; nothing is written."""

    name: str
    format: str | None = None
    matched: int = 0
    read: int = 0
    unreadable: int = 0
    unreadableExample: UnreadableFile | None = None
    records: int = 0
    series: list[str] = Field(default_factory=list)
    error: str | None = None


def _reader_row(row) -> MetricReaderRow:  # noqa: ANN001
    return MetricReaderRow(
        name=row.name,
        kind=row.kind,
        source=row.source,
        format=row.format,
        patterns=list(row.patterns),
        matched=row.matched,
        sniffFailed=row.sniff_failed,
        error=row.error,
    )


def _reader_agent(user: AuthUser | None):  # noqa: ANN202
    from molab.workspace.history import AgentRef

    if user is not None:
        return AgentRef(id=user.username, type="person", name=user.username)
    return AgentRef(id="ui", type="person", name="Molab UI")


@router.get("/{project_id}/readers", response_model=MetricReadersResponse)
def list_project_readers(
    project_id: str,
    workspace=Depends(get_workspace),  # noqa: ANN001
) -> MetricReadersResponse:
    """The built-in and project readers, each with how many files it matches here.

    The same listing as ``molab project readers ls``. A reader that does not
    load carries its ``error``; it never fails the list.
    """
    from molab.plugins.metrics_ingest.project_readers import list_readers

    project = workspace.get_project(project_id)
    return MetricReadersResponse(readers=[_reader_row(row) for row in list_readers(project)])


@router.post(
    "/{project_id}/readers",
    response_model=MetricReaderRow,
    status_code=201,
    dependencies=[Depends(_require_writable)],
)
def add_project_reader(
    project_id: str,
    body: MetricReaderAddRequest,
    workspace=Depends(get_workspace),  # noqa: ANN001
    user: Annotated[AuthUser | None, Depends(get_optional_user)] = None,
) -> MetricReaderRow:
    """Register a reader in the project record (``molab project readers add``); 422 if it does not load."""
    from pydantic import ValidationError

    from molab.plugins.metrics_ingest.project_readers import (
        ProjectReaderSpec,
        ReaderError,
        add_reader,
        list_readers,
    )

    project = workspace.get_project(project_id)
    try:
        spec = ProjectReaderSpec(name=body.name, source=body.source, patterns=tuple(body.patterns))
        add_reader(project, spec, agent=_reader_agent(user))
    except ValidationError as exc:
        raise HTTPException(422, "; ".join(e["msg"] for e in exc.errors())) from exc
    except ReaderError as exc:
        raise HTTPException(422, str(exc)) from exc
    project = workspace.get_project(project_id)
    row = next(r for r in list_readers(project) if r.kind == "project" and r.name == body.name)
    return _reader_row(row)


def _test_out(result) -> MetricReaderTestResponse:  # noqa: ANN001
    example = result.unreadable_example
    return MetricReaderTestResponse(
        name=result.name,
        format=result.format,
        matched=result.matched,
        read=result.read,
        unreadable=result.unreadable,
        unreadableExample=None
        if example is None
        else UnreadableFile(path=example[0], reason=example[1]),
        records=result.records,
        series=result.series,
        error=result.error,
    )


@router.post("/{project_id}/readers/test", response_model=MetricReaderTestResponse)
def test_unregistered_reader(
    project_id: str,
    body: MetricReaderAddRequest,
    workspace=Depends(get_workspace),  # noqa: ANN001
) -> MetricReaderTestResponse:
    """Dry-run a reader that is not registered yet (the Add a reader form); nothing is written."""
    from pydantic import ValidationError

    from molab.plugins.metrics_ingest.project_readers import ProjectReaderSpec, try_spec

    project = workspace.get_project(project_id)
    try:
        spec = ProjectReaderSpec(name=body.name, source=body.source, patterns=tuple(body.patterns))
    except ValidationError as exc:
        raise HTTPException(422, "; ".join(e["msg"] for e in exc.errors())) from exc
    return _test_out(try_spec(project, spec))


@router.post("/{project_id}/readers/{name}/test", response_model=MetricReaderTestResponse)
def test_project_reader(
    project_id: str,
    name: str,
    workspace=Depends(get_workspace),  # noqa: ANN001
) -> MetricReaderTestResponse:
    """Dry-run a reader (project name or built-in format) on the files it matches; 404 if unknown."""
    from molab.plugins.metrics_ingest.project_readers import ReaderError, try_reader

    project = workspace.get_project(project_id)
    try:
        result = try_reader(project, name)
    except ReaderError as exc:
        raise HTTPException(404, str(exc)) from exc
    return _test_out(result)


@router.delete(
    "/{project_id}/readers/{name}",
    status_code=204,
    dependencies=[Depends(_require_writable)],
)
def remove_project_reader(
    project_id: str,
    name: str,
    workspace=Depends(get_workspace),  # noqa: ANN001
    user: Annotated[AuthUser | None, Depends(get_optional_user)] = None,
) -> None:
    """Drop a reader's registration (``molab project readers remove``); 404 if unknown."""
    from molab.plugins.metrics_ingest.project_readers import ReaderError, remove_reader

    project = workspace.get_project(project_id)
    try:
        remove_reader(project, name, agent=_reader_agent(user))
    except ReaderError as exc:
        raise HTTPException(404, str(exc)) from exc


# ── Project Metrics views (config.metrics_views) ────────────────────────────


class MetricsPanel(ApiModel):
    metric: str = Field(..., min_length=1)
    title: str | None = None
    unit: str | None = None
    source: str | None = Field(None, description="The run kind the series comes from.")
    xTitle: str | None = None
    xPerStep: float | None = Field(None, gt=0)


class MetricsView(ApiModel):
    """One saved project Metrics view: rows by a parameter, a panel per metric."""

    name: str = Field(..., min_length=1)
    rowsBy: str = Field(..., min_length=1)
    experiments: list[str] = Field(default_factory=list)
    overlay: MetricsPanel | None = None
    panels: list[MetricsPanel] = Field(default_factory=list)
    sharedX: bool = False
    planned: list[str] = Field(default_factory=list)


class MetricsViewsResponse(ApiModel):
    views: list[MetricsView]


def _panel_out(panel) -> MetricsPanel:  # noqa: ANN001
    return MetricsPanel(
        metric=panel.metric,
        title=panel.title,
        unit=panel.unit,
        source=panel.source,
        xTitle=panel.x_title,
        xPerStep=panel.x_per_step,
    )


def _panel_in(panel: MetricsPanel):  # noqa: ANN202
    from molab.plugins.metrics.views import MetricsPanelSpec

    return MetricsPanelSpec(
        metric=panel.metric,
        title=panel.title,
        unit=panel.unit,
        source=panel.source,
        x_title=panel.xTitle,
        x_per_step=panel.xPerStep,
    )


def _view_out(view) -> MetricsView:  # noqa: ANN001
    return MetricsView(
        name=view.name,
        rowsBy=view.rows_by,
        experiments=list(view.experiments),
        overlay=None if view.overlay is None else _panel_out(view.overlay),
        panels=[_panel_out(p) for p in view.panels],
        sharedX=view.shared_x,
        planned=list(view.planned),
    )


@router.get("/{project_id}/metrics-views", response_model=MetricsViewsResponse)
def list_project_metrics_views(
    project_id: str,
    workspace=Depends(get_workspace),  # noqa: ANN001
) -> MetricsViewsResponse:
    """The project's saved Metrics views (``config.metrics_views``), in stored order."""
    from molab.plugins.metrics.views import list_views

    project = workspace.get_project(project_id)
    return MetricsViewsResponse(views=[_view_out(v) for v in list_views(project)])


@router.put(
    "/{project_id}/metrics-views",
    response_model=MetricsViewsResponse,
    dependencies=[Depends(_require_writable)],
)
def put_project_metrics_views(
    project_id: str,
    body: MetricsViewsResponse,
    workspace=Depends(get_workspace),  # noqa: ANN001
    user: Annotated[AuthUser | None, Depends(get_optional_user)] = None,
) -> MetricsViewsResponse:
    """Replace the saved views (one ``ProjectConfigured`` commit); 422 on a duplicate name."""
    from pydantic import ValidationError

    from molab.plugins.metrics.views import MetricsViewSpec, write_views

    project = workspace.get_project(project_id)
    try:
        specs = [
            MetricsViewSpec(
                name=v.name,
                rows_by=v.rowsBy,
                experiments=tuple(v.experiments),
                overlay=None if v.overlay is None else _panel_in(v.overlay),
                panels=tuple(_panel_in(p) for p in v.panels),
                shared_x=v.sharedX,
                planned=tuple(v.planned),
            )
            for v in body.views
        ]
        written = write_views(project, specs, agent=_reader_agent(user))
    except ValidationError as exc:
        raise HTTPException(422, "; ".join(e["msg"] for e in exc.errors())) from exc
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    return MetricsViewsResponse(views=[_view_out(v) for v in written])

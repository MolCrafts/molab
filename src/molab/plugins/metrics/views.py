"""A project's saved Metrics views: what the project Metrics tab lays out.

A view names the parameter that makes its rows (``rows_by: system`` gives one
row per system) and the panels each row draws, one metric each. The views are
the project's own presentation choice, so their one home is the project
record's ``config.metrics_views``; a change is one ``ProjectConfigured``
commit, written by the owner (workspace) like ``config.metric_readers``::

    config:
      metrics_views:
        - name: PEO size scan
          rows_by: system
          experiments: [peo-gen0]
          overlay: {metric: eval/F_RMSE, unit: meV/Å, source: train-monitor}
          panels:
            - {metric: rho, title: density, unit: g/cm³, source: teacher-md,
               x_title: time (ps), x_per_step: 0.001}
            - {metric: F_RMSE, unit: meV/Å, source: train-monitor}
          shared_x: false
"""

from __future__ import annotations

from typing import TYPE_CHECKING

from pydantic import BaseModel, ConfigDict, Field, field_validator

if TYPE_CHECKING:
    from molab.workspace import Project
    from molab.workspace.history import AgentRef

__all__ = ["CONFIG_KEY", "MetricsPanelSpec", "MetricsViewSpec", "list_views", "write_views"]

#: The key of the project record's ``config`` that holds the views.
CONFIG_KEY = "metrics_views"


class MetricsPanelSpec(BaseModel):
    """One panel of a row: a metric, optionally only from runs of one kind."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    metric: str = Field(min_length=1)
    """The series key as readers name it, e.g. ``train/F_RMSE`` or ``density``."""
    title: str | None = None
    """What the panel header says instead of the metric's own name."""
    unit: str | None = None
    """The quantity's unit for the title, ``meV/Å`` (readers often record none)."""
    source: str | None = None
    """The run ``kind`` the series comes from (``teacher-md``); None is any run."""
    x_title: str | None = None
    """The x axis title when it is not ``step`` (``time (ps)``)."""
    x_per_step: float | None = Field(None, gt=0)
    """x per step on that axis (``0.001`` ps per 1 fs step); None keeps steps."""


class MetricsViewSpec(BaseModel):
    """One saved view: rows by a parameter, a panel per metric."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    name: str = Field(min_length=1)
    rows_by: str = Field(min_length=1)
    """The run parameter whose values are the rows (``system``)."""
    experiments: tuple[str, ...] = ()
    """Experiment names whose runs make the rows; empty is every experiment."""
    overlay: MetricsPanelSpec | None = None
    """A panel drawn once above the rows, one line per row value."""
    panels: tuple[MetricsPanelSpec, ...] = ()
    shared_x: bool = False
    """Every panel of a column on one x range; off, each curve fills its plot."""
    planned: tuple[str, ...] = ()
    """Row values with no run yet (a system still to adopt)."""

    @field_validator("name")
    @classmethod
    def _name(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("a view needs a name")
        return stripped


def list_views(project: Project) -> list[MetricsViewSpec]:
    """The project's saved views, in their stored order; a malformed entry is skipped."""
    raw = project.config.get(CONFIG_KEY)
    if not isinstance(raw, list):
        return []
    views: list[MetricsViewSpec] = []
    for item in raw:
        try:
            views.append(MetricsViewSpec.model_validate(item))
        except ValueError:
            continue
    return views


def write_views(
    project: Project, views: list[MetricsViewSpec], *, agent: AgentRef
) -> list[MetricsViewSpec]:
    """Replace the project's views (an empty list removes the key); one commit.

    Raises:
        ValueError: Two views share a name.
    """
    from molab.workspace.scientific_repository import ScientificRepository

    names = [view.name for view in views]
    if len(set(names)) != len(names):
        raise ValueError("two views share a name")
    config = dict(project.config)
    if views:
        config[CONFIG_KEY] = [
            view.model_dump(mode="json", exclude_defaults=False) for view in views
        ]
    else:
        config.pop(CONFIG_KEY, None)
    updated = project.workspace.set_project(project.name, config=config)
    ScientificRepository(
        project.workspace.resolve(), fs=project.workspace.fs
    ).record_project_configured(
        updated.id,
        path=project.workspace.fs.join(str(updated.resolve()), "index.md"),
        agent=agent,
        summary=f"metrics views: {', '.join(names) or 'none'}",
    )
    return views

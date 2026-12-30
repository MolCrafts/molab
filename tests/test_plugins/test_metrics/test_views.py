"""``molab.plugins.metrics.views``: a project's saved Metrics views."""

from __future__ import annotations

import pytest

from molab.plugins.metrics.views import (
    CONFIG_KEY,
    MetricsPanelSpec,
    MetricsViewSpec,
    list_views,
    write_views,
)
from molab.workspace.history import AgentRef

AGENT = AgentRef(id="test", type="person", name="test")


def _reread(project):
    return project.workspace.get_project(project.id)


def test_write_then_list_round_trips_in_the_project_record(workspace) -> None:
    project = workspace.add_project("p")
    view = MetricsViewSpec(
        name="PEO size scan",
        rows_by="system",
        overlay=MetricsPanelSpec(metric="eval/F_RMSE", unit="meV/Å"),
        panels=(MetricsPanelSpec(metric="rho", x_title="time (ps)", x_per_step=0.001),),
    )
    write_views(project, [view], agent=AGENT)
    project = _reread(project)
    assert list_views(project) == [view]
    assert project.config[CONFIG_KEY][0]["rows_by"] == "system"
    write_views(project, [], agent=AGENT)
    assert CONFIG_KEY not in _reread(project).config


def test_a_malformed_entry_is_skipped_and_duplicates_are_refused(workspace) -> None:
    project = workspace.add_project("p")
    workspace.set_project("p", config={CONFIG_KEY: [{"name": "x"}, {"name": "ok", "rows_by": "a"}]})
    assert [view.name for view in list_views(_reread(project))] == ["ok"]
    same = MetricsViewSpec(name="v", rows_by="system")
    with pytest.raises(ValueError, match="share a name"):
        write_views(project, [same, same], agent=AGENT)

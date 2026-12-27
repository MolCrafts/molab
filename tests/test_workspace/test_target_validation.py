"""Target-reference validation (workflow-workspace-hardening P2-4).

``RunMetadata.target`` / ``ExperimentMetadata.default_target`` name a compute
target that must exist in the workspace's ``WorkspaceMetadata.targets``
registry (models.py: "Validated against WorkspaceMetadata.targets at write
time"). ``add_run`` / ``add_experiment`` reject a name the registry does not
hold; the built-in ``local`` needs no registration.
"""

from __future__ import annotations

import pytest

from molab.workspace import Workspace
from molab.workspace.models import ComputeTarget
from molab.workspace.targets import add_target


@pytest.fixture
def ws(tmp_path):
    return Workspace(root=tmp_path / "lab", name="lab")


class TestTargetReferenceValidation:
    def test_add_run_accepts_registered_and_rejects_unregistered_target(self, ws):
        add_target(ws, ComputeTarget(name="laptop", scratch_root="/tmp/molab"))
        exp = ws.add_project("p").add_experiment("e")

        # Registered target is accepted.
        r = exp.add_run(target="laptop")
        assert r.metadata.target == "laptop"

        with pytest.raises(ValueError, match="compute target"):
            exp.add_run(target="cluster")

    def test_add_experiment_rejects_unregistered_default_target(self, ws):
        add_target(ws, ComputeTarget(name="laptop", scratch_root="/tmp/molab"))
        proj = ws.add_project("p")
        with pytest.raises(ValueError, match="compute target"):
            proj.add_experiment("bad", target="ghost")

    def test_an_empty_registry_accepts_only_the_builtin_local(self, ws):
        exp = ws.add_project("p").add_experiment("e")
        assert exp.add_run(target="local").metadata.target == "local"
        with pytest.raises(ValueError, match="compute target"):
            exp.add_run(target="adhoc")

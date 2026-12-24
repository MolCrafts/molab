"""Unit tests for ``molab.workspace.models`` (``ExperimentMetadata``).

arch-own-04a ac-001: ``workflow_kind`` is closed over ``"code"`` /
``"document"`` (both are written by ``test_project.py``). A retired key on an
experiment record is refused on load (``test_record_format.py``).
"""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from molab.workspace.models import ExperimentMetadata

_REQUIRED = {
    "id": "exp-1",
    "name": "demo",
    "revision_id": "rev-1",
    "definition_hash": "sha256:abc",
}


def test_an_unknown_workflow_kind_is_refused() -> None:
    with pytest.raises(ValidationError):
        ExperimentMetadata(**_REQUIRED, workflow_kind="script")  # type: ignore[arg-type]

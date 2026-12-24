"""Strict-getter refusal.

A strict ``get_*`` raises the typed ``*NotFoundError`` (a ``LookupError``,
which the server maps to 404) carrying the entity id in the message.

``add_*`` idempotency/convergence is owned by ``test_crud_convergence.py``;
this module owns only the exception-hierarchy contract and the strict refusal.
"""

from __future__ import annotations

import pytest

from molab.workspace import ProjectNotFoundError, Workspace


class TestStrictGetter:
    def test_get_project_raises_not_found_with_id_in_message(self, tmp_path):
        ws = Workspace(root=tmp_path, name="ws")
        with pytest.raises(ProjectNotFoundError) as exc:
            ws.get_project("never-created")
        assert "never-created" in str(exc.value)

"""Registry-wide operations require unrestricted workspace access."""

from __future__ import annotations

from fastapi.testclient import TestClient

from molab.server.app import create_app
from molab.server.deps.auth import get_optional_user
from molab.services.auth import set_auth_enabled
from molab.services.auth.models import AuthUser


def test_restricted_user_cannot_access_registry_operations() -> None:
    app = create_app(serve_static=False)
    app.dependency_overrides[get_optional_user] = lambda: AuthUser(
        username="limited",
        password_hash="unused",
        role="viewer",
        workspaces=["allowed"],
        created_at="",
        updated_at="",
    )
    set_auth_enabled(True)
    try:
        with TestClient(app) as client:
            status = client.get("/api/plugins/molq/destinations").status_code
    finally:
        set_auth_enabled(False)
    assert status == 403

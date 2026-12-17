"""Registry-wide operations require unrestricted workspace access.

Each test drives its whole table through one app: the app's lifespan, not
the request, is what costs time.
"""

from __future__ import annotations

from contextlib import nullcontext
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from molq import MolqError

from molab.server.app import create_app
from molab.server.deps.auth import get_optional_user
from molab.server.routes import molq
from molab.services.auth import set_auth_enabled
from molab.services.auth.models import AuthUser

_SUFFIXES = ("", "/logs")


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
    paths = (
        "/destinations",
        "/targets",
        "/jobs",
        "/jobs/1?target=private",
        "/jobs/1/logs?target=private",
    )
    set_auth_enabled(True)
    try:
        with TestClient(app) as client:
            statuses = {path: client.get("/api/plugins/molq" + path).status_code for path in paths}
    finally:
        set_auth_enabled(False)
    assert statuses == dict.fromkeys(paths, 403)


def test_job_errors_preserve_classification(monkeypatch: pytest.MonkeyPatch) -> None:
    expected = {"AUTH_REQUIRED": 503, "CONNECTION_TIMEOUT": 504, "NOT_FOUND": 404}
    seen: dict[tuple[str, str], int] = {}
    with TestClient(create_app(serve_static=False)) as client:
        for kind in expected:

            def fail(*_args: object, kind: str = kind) -> None:
                raise MolqError(kind, "test failure")

            monkeypatch.setattr(molq.dashboard, "get_job", fail)
            for suffix in _SUFFIXES:
                response = client.get(
                    "/api/plugins/molq/jobs/1" + suffix, params={"target": "demo"}
                )
                seen[(kind, suffix)] = response.status_code
    assert seen == {(kind, suffix): expected[kind] for kind in expected for suffix in _SUFFIXES}


def test_actual_dashboard_missing_and_partial_queue(monkeypatch: pytest.MonkeyPatch) -> None:
    expected = {False: 404, True: 502}
    seen: dict[tuple[bool, str], int] = {}
    with TestClient(create_app(serve_static=False)) as client:
        for partial in expected:
            mq = SimpleNamespace(
                clusters=SimpleNamespace(list=lambda: [{"name": "demo", "id": "demo-id"}]),
                cluster=lambda _name, partial=partial: SimpleNamespace(
                    list=lambda **_kwargs: {
                        "snapshots": [],
                        "coverage": {"errors": ["down"] if partial else []},
                    }
                ),
            )
            monkeypatch.setattr(
                molq.dashboard, "molq_session", lambda *_args, mq=mq: nullcontext(mq)
            )
            for suffix in _SUFFIXES:
                response = client.get(
                    "/api/plugins/molq/jobs/missing" + suffix, params={"target": "demo"}
                )
                seen[(partial, suffix)] = response.status_code
    assert seen == {
        (partial, suffix): expected[partial] for partial in expected for suffix in _SUFFIXES
    }

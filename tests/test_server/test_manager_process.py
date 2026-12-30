"""``ServerManager`` reads a process it may not signal as alive (G3)."""

from __future__ import annotations

import os

import pytest

from molab.server import manager as manager_module
from molab.server.manager import ServerManager


@pytest.fixture
def plain_manager(tmp_path, monkeypatch) -> ServerManager:
    monkeypatch.setattr(manager_module, "psutil", None)  # the os.kill fallback
    return ServerManager(config_dir=tmp_path)


def test_a_process_of_another_user_is_running(plain_manager, monkeypatch) -> None:
    def denied(pid: int, sig: int) -> None:
        raise PermissionError(1, "Operation not permitted")

    monkeypatch.setattr(os, "kill", denied)
    assert plain_manager._is_process_running(1) is True


def test_a_gone_process_is_not_running(plain_manager, monkeypatch) -> None:
    def gone(pid: int, sig: int) -> None:
        raise ProcessLookupError

    monkeypatch.setattr(os, "kill", gone)
    assert plain_manager._is_process_running(1) is False

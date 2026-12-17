"""A person's own molab files live under one root, ``~/.molcrafts/.molab`` (G13, step 5)."""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from molab.paths import user_dir
from molab.server.workspace_targets import (
    default_remote_cache_dir,
    default_workspace_targets_path,
)

_SRC = Path(__file__).resolve().parents[1] / "src" / "molab"
#: A user-level path spelled anywhere but ``molab.paths``.
_FORMER = re.compile(r'Path\.home\(\)\s*/\s*"\.molab"|~/\.molab\b')


def test_user_dir_is_under_molcrafts_and_does_no_io(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("HOME", str(tmp_path))
    assert user_dir() == tmp_path / ".molcrafts" / ".molab"
    assert not (tmp_path / ".molcrafts").exists()


def test_every_user_file_hangs_off_user_dir(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Imported at module level: ``from molab.paths import user_dir`` binds the
    real function, so the autouse ``user_dir`` redirect in ``tests/conftest.py``
    does not reach it and ``HOME`` decides, whatever ran first."""
    monkeypatch.setenv("HOME", str(tmp_path))
    root = tmp_path / ".molcrafts" / ".molab"
    assert default_workspace_targets_path() == root / "workspace_targets.json"
    assert default_remote_cache_dir("hpc") == root / "remote_cache" / "hpc"


def test_no_source_spells_the_former_user_dir() -> None:
    hits = [
        f"{path.relative_to(_SRC)}:{number}"
        for path in sorted(_SRC.rglob("*.py"))
        for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1)
        if _FORMER.search(line)
    ]
    assert not hits, hits

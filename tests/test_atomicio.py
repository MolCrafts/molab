"""Unit tests for the cross-layer ``molab.atomicio`` primitive module.

``molab.atomicio`` holds the atomic write helpers and the advisory
file lock — promoted out of ``molab.workspace`` (okf-01-01) so the
``molab.knowledge`` bottom layer can cite them without importing
workspace. Its layer-0 import lock is ``tests/test_layer0.py``.
"""

from __future__ import annotations

import errno
import json
import os
import threading
import time
from pathlib import Path

import pytest

import molab.atomicio as atomicio
from molab.atomicio import (
    FileLockTimeoutError,
    atomic_write_json,
    file_lock,
)


def test_atomic_write_json_round_trip(tmp_path: Path) -> None:
    target = tmp_path / "sub" / "data.json"
    atomic_write_json(target, {"a": 1, "b": [2, 3]})
    assert json.loads(target.read_text()) == {"a": 1, "b": [2, 3]}


def test_atomic_write_json_failure_leaves_original_and_no_temp(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    target = tmp_path / "data.json"
    atomic_write_json(target, {"ok": True})
    original = target.read_text()

    def boom(*_a: object, **_k: object) -> None:
        raise RuntimeError("disk full")

    monkeypatch.setattr(atomicio, "dump_canonical_json", boom)
    with pytest.raises(RuntimeError):
        atomic_write_json(target, {"ok": False})

    # Original intact, no leftover temp files in the dir.
    assert target.read_text() == original
    leftovers = [p for p in tmp_path.iterdir() if p.name != "data.json"]
    assert leftovers == []


def test_file_lock_times_out_when_held(tmp_path: Path) -> None:
    lock = tmp_path / "run.json.lock"
    held = threading.Event()
    release = threading.Event()

    def holder() -> None:
        with file_lock(lock):
            held.set()
            release.wait(5)

    t = threading.Thread(target=holder)
    t.start()
    try:
        assert held.wait(5)
        with pytest.raises(FileLockTimeoutError), file_lock(lock, timeout=0.1):
            pass
    finally:
        release.set()
        t.join(5)


class TestLockBackends:
    """Backend selection, and the errno distinction that Lustre depends on."""

    def test_o_excl_backend_acquires_and_releases(self, tmp_path: Path) -> None:
        with file_lock(tmp_path / "a.lock", backend="o_excl"):
            assert (tmp_path / "a.lock.excl").exists()
        assert not (tmp_path / "a.lock.excl").exists()

    def test_none_backend_and_missing_fcntl_are_noops(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        with file_lock(tmp_path / "b.lock", backend="none"):
            pass
        monkeypatch.setattr(atomicio, "_HAS_FCNTL", False)
        with file_lock(tmp_path / "b.lock"):
            pass
        assert list(tmp_path.iterdir()) == []

    def test_o_excl_breaks_an_abandoned_lock(self, tmp_path: Path) -> None:
        marker = tmp_path / "d.lock.excl"
        marker.touch()
        old = time.time() - 3600
        os.utime(marker, (old, old))

        with file_lock(tmp_path / "d.lock", backend="o_excl", timeout=0.1):
            pass  # A crashed holder must not wedge the workspace forever.

    def test_o_excl_does_not_break_a_held_lock_when_it_may_not_wait(self, tmp_path: Path) -> None:
        with (
            file_lock(tmp_path / "e.lock", backend="o_excl", timeout=0),
            pytest.raises(FileLockTimeoutError),
            file_lock(tmp_path / "e.lock", backend="o_excl", timeout=0),
        ):
            pass

    def test_unexpected_errno_propagates(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        import fcntl

        def broken(fd, op):
            raise OSError(errno.EIO, "I/O error")

        monkeypatch.setattr(fcntl, "flock", broken)

        with pytest.raises(OSError, match="I/O error"), file_lock(tmp_path / "g.lock", timeout=0.1):
            pass

    def test_unsupported_flock_falls_back_to_o_excl_without_spinning(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        # Lustre without -o flock raises ENOSYS. Treating that as contention
        # (the old behaviour) burned the whole timeout and then reported a
        # conflict that did not exist. One flock attempt, then O_EXCL — which
        # still serializes.
        import fcntl

        attempts: list[int] = []

        def unsupported(fd, op):
            attempts.append(op)
            raise OSError(errno.ENOSYS, "function not implemented")

        monkeypatch.setattr(fcntl, "flock", unsupported)
        monkeypatch.setattr(atomicio, "_warned_unsupported", False)

        with file_lock(tmp_path / "h.lock", timeout=5.0):
            assert len(attempts) == 1
            assert (tmp_path / "h.lock.excl").exists()
            with (
                pytest.raises(FileLockTimeoutError),
                file_lock(tmp_path / "h.lock", timeout=0.1),
            ):
                pass

"""Unit tests for the cross-layer ``molab.ids`` primitive module.

``molab.ids`` holds the pure id / slug / content-hash helpers promoted
out of ``molab.workspace.utils`` (okf-01-01); its layer-0 import lock is
``tests/test_layer0.py``.
"""

from __future__ import annotations

from pathlib import Path

import pytest

import molab.ids as ids
from molab.ids import (
    compute_content_hash,
    slugify,
)


def test_slugify_lowercases_hyphenates_collapses() -> None:
    assert slugify("Hello   World") == "hello-world"
    assert slugify("My_Cool  Project!!") == "my-cool-project"
    assert slugify("a---b") == "a-b"


class TestHashChunking:
    def test_chunk_size_does_not_change_the_digest(self, tmp_path: Path) -> None:
        # The digest is over the byte stream, so read granularity is free to
        # change — this pins that, since the chunk size was raised for speed.
        import hashlib

        target = tmp_path / "f.bin"
        payload = bytes(range(256)) * 9000
        target.write_bytes(payload)

        assert compute_content_hash(target) == f"sha256:{hashlib.sha256(payload).hexdigest()}"


class TestHashBytes:
    def test_matches_the_hash_of_the_same_bytes_on_disk(self, tmp_path: Path) -> None:
        payload = b"molecule" * 1000
        target = tmp_path / "f.bin"
        target.write_bytes(payload)

        assert ids.hash_bytes(payload) == compute_content_hash(target)


class TestHashCopyFusion:
    def test_copies_into_missing_parents_and_returns_the_copy_digest(self, tmp_path: Path) -> None:
        src = tmp_path / "src.bin"
        src.write_bytes(b"payload" * 5000)
        dst = tmp_path / "a" / "b" / "dst.bin"

        digest = ids.hash_copy(src, dst)

        ids.clear_hash_memo()
        assert dst.read_bytes() == src.read_bytes()
        assert digest == compute_content_hash(dst) == compute_content_hash(src)


class TestHashMemoBounds:
    def test_memo_does_not_grow_without_limit(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setattr(ids, "_HASH_MEMO_MAX", 8)
        ids.clear_hash_memo()
        for i in range(ids._HASH_MEMO_MAX + 5):
            target = tmp_path / f"f{i}.bin"
            target.write_bytes(str(i).encode())
            compute_content_hash(target)

        assert len(ids._hash_memo) == ids._HASH_MEMO_MAX
        ids.clear_hash_memo()
        assert len(ids._hash_memo) == 0

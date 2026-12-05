"""``LocalFS.join`` returns exactly what ``str(pathlib.Path(*parts))`` returns.

The join skips pathlib when ``os.path.join`` is already normal; this pins that
the shortcut never changes a result.
"""

from __future__ import annotations

import os
import random
from pathlib import Path

import pytest

from molab.fs import LocalFS

SEGMENTS = ["a", "b", ".", "..", "", "/", "//", "./", "x/", "/y", "a/./b", "c//d", "e/", ".h", "é"]


def _pathlib(*parts: str | Path) -> str:
    return str(Path(*(os.fspath(p) for p in parts)))


@pytest.mark.parametrize(
    "parts",
    [
        ("/lab/projects", "p", "experiments"),
        ("/lab/", "runs"),
        ("lab", "", "x"),
        ("/lab", "./runs"),
        ("/lab", "/abs"),
        ("//net", "share"),
        ("a/.", "b"),
        (".",),
        ("/",),
        (Path("/lab"), "runs", "e01"),
    ],
)
def test_join_matches_pathlib(parts: tuple[str | Path, ...]) -> None:
    assert LocalFS.join(*parts) == _pathlib(*parts)


def test_join_matches_pathlib_on_random_parts() -> None:
    rng = random.Random(7)
    for _ in range(20_000):
        parts = [rng.choice(SEGMENTS) + rng.choice(SEGMENTS) for _ in range(rng.randint(1, 4))]
        assert LocalFS.join(*parts) == _pathlib(*parts), parts

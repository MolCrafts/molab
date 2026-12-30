"""The golden path runs end to end, as a first user would follow it (G7).

``examples/getting_started/04_golden_path.py``: a sweep, registered evidence,
a Finding pinned to one point of it, and a tree that still conforms. Fast
enough (well under a second) to stay in the default suite.
"""

from __future__ import annotations

import importlib.util
from pathlib import Path
from types import ModuleType

import pytest

from molab import frontmatter

EXAMPLE = Path(__file__).resolve().parents[2] / "examples" / "getting_started" / "04_golden_path.py"


@pytest.fixture(scope="module")
def golden() -> ModuleType:
    spec = importlib.util.spec_from_file_location("golden_path", EXAMPLE)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_the_golden_path_ends_in_an_anchored_finding(golden: ModuleType, tmp_path: Path) -> None:
    out = golden.run_golden_path(tmp_path / "lab")

    records = out["records"]
    assert sorted(row["temperature"] for row in records) == list(golden.TEMPERATURES)
    assert {row["status"] for row in records} == {"succeeded"}
    # Seeded sampling of a chain whose energy is known exactly.
    assert all(row["compare"] < 0.05 for row in records)

    assert sorted(asset.title for asset in out["traces"]) == ["comparison", "energy-trace"]

    meta, body = frontmatter.split(Path(out["finding"].path).read_text(encoding="utf-8"))
    assert meta["class"] == "Finding"
    assert "#/abs_error)" in body  # the claim's number is a point in registered evidence
    assert "molab:experiment/" in body and "/run/" in body

    assert out["allowed"] is True

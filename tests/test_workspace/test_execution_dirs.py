"""The Execution's directories are peers, and their meaning is data."""

from __future__ import annotations

import pytest

from molab.workspace import execution_dirs as mod
from molab.workspace.execution_dirs import (
    WORK,
    ExecutionDir,
    UnknownExecutionDirError,
    list_execution_dirs,
    product_dirs,
    prunable_dirs,
    register_execution_dir,
    resolve_execution_dir,
    scratch_dirs,
)


def test_the_seeded_directories_and_what_they_mean() -> None:
    """name -> (versioned, products, prunable): the declarations every reader queries."""
    declared = {d.name: (d.versioned, d.products, d.prunable) for d in list_execution_dirs()}
    assert declared == {
        "out": (False, True, True),
        "work": (False, False, True),
        "jobs": (True, False, True),
        "checkpoints": (True, False, True),
        "nodes": (True, False, False),
        "source": (True, False, False),
    }
    assert {d.name for d in product_dirs()} == {"out"}
    assert {d.name for d in scratch_dirs()} == {"out", "work"}
    assert {d.name for d in prunable_dirs()} == {"out", "work", "jobs", "checkpoints"}


def test_no_directory_carries_a_rank() -> None:
    assert set(ExecutionDir.__dataclass_fields__) == {
        "name",
        "purpose",
        "versioned",
        "products",
        "prunable",
    }


def test_a_package_can_declare_the_directory_it_writes() -> None:
    register_execution_dir(
        ExecutionDir(
            name="test-plugin-dir",
            purpose="Declared by a test without prunable.",
            versioned=False,
            products=True,
        )
    )
    try:
        assert resolve_execution_dir("test-plugin-dir").products is True
        assert "test-plugin-dir" in {d.name for d in product_dirs()}
        # Undeclared prunability defaults to kept.
        assert "test-plugin-dir" not in {d.name for d in prunable_dirs()}
    finally:
        mod._REGISTRY.pop("test-plugin-dir")
        mod._ORDER.remove("test-plugin-dir")


def test_registering_twice_replaces_rather_than_raises() -> None:
    register_execution_dir(WORK)
    register_execution_dir(WORK)
    assert [d.name for d in list_execution_dirs()].count("work") == 1


def test_resolving_an_unknown_directory_raises() -> None:
    with pytest.raises(UnknownExecutionDirError) as excinfo:
        resolve_execution_dir("outputs")
    assert "out" in str(excinfo.value)

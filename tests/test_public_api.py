"""The ``molab`` top-level surface re-exports mollog's logger, not a copy."""

from __future__ import annotations

import mollog

import molab


def test_the_logger_is_mollogs_own() -> None:
    assert molab.get_logger is mollog.get_logger
    assert molab.Logger is mollog.Logger

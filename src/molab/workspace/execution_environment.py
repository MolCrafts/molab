"""The facts an Execution records about where and how it ran.

Two moments, two sets of facts. At creation, the profile: ``profile``,
``config`` and ``config_hash`` (:func:`profile_config_hash` is the one
``config_hash`` rule, shared with a run's ``definition_hash``), copied from
the predecessor when a non-initial attempt is given no profile. At start, the
process: ``python``, ``platform``, ``host``, ``pid``, of which a local starter
also writes ``host`` and ``pid`` into ``executor``.
"""

from __future__ import annotations

import os
import platform
import sys
from collections.abc import Callable
from typing import TYPE_CHECKING

from molab._typing import JSONValue
from molab.profile import ProfileConfig

from .domain import (
    Execution,
)
from .execution_fields import _START_TIME_KEYS
from .history import AgentRef

if TYPE_CHECKING:
    pass


def _system_agent() -> AgentRef:
    host = platform.node() or "local"
    return AgentRef(
        id=f"process:{host}:{os.getpid()}",
        type="system",
        name=f"Python {platform.python_version()} on {host}",
    )


def profile_config_hash(profile_config: ProfileConfig | None) -> str | None:
    """Hash the effective configuration of a profile, or ``None`` when there is none.

    The one ``config_hash`` rule: an Execution record's
    ``environment.config_hash`` and the ``config_hash`` folded into a run's
    ``definition_hash`` both come from here, so the two always agree for the
    same profile.

    The hash is content-only. It is ``ProfileConfig.content_hash()``, which
    covers the configuration data and not the profile name: the name is a
    label, recorded per attempt as ``environment.profile``, and is not part of
    identity. Two profiles with the same content but different names therefore
    hash the same. A name still marks the profile as present, so a named empty
    profile hashes to the empty content's hash rather than ``None``.

    Args:
        profile_config: The active profile; ``None`` is treated as an empty,
            unnamed one.

    Returns:
        ``profile_config.content_hash()`` when the profile has content or a
        name, otherwise ``None``.
    """
    cfg = profile_config if profile_config is not None else ProfileConfig({}, name=None)
    return cfg.content_hash() if len(cfg) > 0 or cfg.name else None


_PROFILE_FACTS: dict[str, Callable[[ProfileConfig], JSONValue]] = {
    "profile": lambda cfg: cfg.name,
    "config": lambda cfg: cfg.to_dict(),
    "config_hash": profile_config_hash,
}


_PROFILE_KEYS: frozenset[str] = frozenset(_PROFILE_FACTS)


_START_FACTS: dict[str, Callable[[], JSONValue]] = {
    "python": lambda: sys.version,
    "platform": platform.platform,
    "host": platform.node,
    "pid": os.getpid,
}


_EXECUTOR_START_KEYS: frozenset[str] = frozenset({"host", "pid"})


def _creation_environment(
    profile_config: ProfileConfig | None,
    *,
    inherit_from: Execution | None = None,
) -> dict[str, JSONValue]:
    """Build the creation-time environment from the active profile.

    The one home of the profile rule shared by every creator: every key in
    ``_PROFILE_KEYS`` is always written, and ``config_hash`` is set only when
    the profile has content or a name.

    Inheritance (arch-own-03a, D57): with *profile_config* ``None`` and an
    *inherit_from* predecessor, the three keys are copied verbatim from the
    predecessor's recorded environment; a key it lacks is written as
    ``None``. An explicit *profile_config* (even an empty one) always wins.

    Args:
        profile_config: The active profile; ``None`` means an empty, unnamed
            one, or the predecessor's when *inherit_from* is given.
        inherit_from: The predecessor whose recorded config a non-initial
            attempt inherits when no profile is passed.

    Returns:
        A dict whose keys are exactly ``_PROFILE_KEYS``.
    """
    if profile_config is None and inherit_from is not None:
        recorded = inherit_from.environment
        return {key: recorded.get(key) for key in _PROFILE_FACTS}
    cfg = profile_config if profile_config is not None else ProfileConfig({}, name=None)
    return {key: fact(cfg) for key, fact in _PROFILE_FACTS.items()}


def _recorded_config(environment: dict[str, JSONValue]) -> ProfileConfig:
    """The profile an attempt runs with, projected from its recorded environment.

    Args:
        environment: The record's ``environment``.

    Returns:
        A :class:`ProfileConfig` built from the recorded ``config`` and
        ``profile`` (empty and unnamed where they are missing).
    """
    recorded_config = environment.get("config")
    recorded_profile = environment.get("profile")
    return ProfileConfig(
        dict(recorded_config) if isinstance(recorded_config, dict) else {},
        name=recorded_profile if isinstance(recorded_profile, str) else None,
    )


def _start_environment() -> dict[str, JSONValue]:
    """The start-time environment facts of the current process.

    Returns:
        A dict whose keys are exactly ``_START_TIME_KEYS``.
    """
    return {key: _START_FACTS[key]() for key in _START_TIME_KEYS}


def _start_executor(environment: dict[str, JSONValue]) -> dict[str, JSONValue]:
    """The start-time executor facts, taken from the start-time environment.

    Args:
        environment: The result of ``_start_environment``.

    Returns:
        ``kind`` (always ``"local"``) plus ``_EXECUTOR_START_KEYS`` from
        *environment*.
    """
    return {"kind": "local", **{key: environment[key] for key in _EXECUTOR_START_KEYS}}


def _adopt_recorded_profile(state: Execution, requested: ProfileConfig | None) -> ProfileConfig:
    """The profile a preallocated attempt runs with: the one its record holds.

    Args:
        state: The QUEUED record.
        requested: The profile the starter passed, or ``None``.

    Returns:
        The recorded profile (:func:`_recorded_config`).

    Raises:
        ValueError: *requested* differs from the recorded one in ``profile``
            or ``config_hash``: an attempt runs only with the config recorded
            at its creation.
    """
    env = state.environment
    if requested is not None:
        wanted = _creation_environment(requested)
        if (wanted["profile"], wanted["config_hash"]) != (
            env.get("profile"),
            env.get("config_hash"),
        ):
            raise ValueError(
                f"profile_config differs from the one Execution {state.id!r} was "
                f"created with (profile={env.get('profile')!r}, "
                f"config_hash={env.get('config_hash')!r}); an Execution runs only "
                "with the config recorded at its creation"
            )
    return _recorded_config(env)


__all__ = [
    "profile_config_hash",
]

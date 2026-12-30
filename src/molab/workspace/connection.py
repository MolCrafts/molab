"""Application-owned molq connections, explicitly bound to every remote path.

The process shares one. A thread that works in the background asks for its own
(:func:`own_client`): a molq session answers one call at a time, and an hour's
transfer there must not hold up a submit or a cancel here.
"""

from __future__ import annotations

import atexit
import threading
from collections.abc import Generator
from contextlib import contextmanager

from molq import Molq, MolqError

_lock = threading.RLock()
_client: Molq | None = None
_own = threading.local()


def _open() -> Molq:
    return Molq(timeout=3610)


def get_client(registry_id: str | None = None) -> Molq:
    """Return this thread's client, reconnected if its process died, for this destination."""
    global _client
    client = getattr(_own, "client", None)
    if client is None:
        with _lock:
            _client = client = _client or _open()
    if registry_id not in (None, _registry_of(client)):
        raise MolqError("REGISTRY_MISMATCH", "Destination belongs to another molq registry")
    return client


def _registry_of(client: Molq) -> str:
    try:
        return client.rpc("molq.hello")["registry_id"]
    except MolqError:
        # A session whose process ended refuses every call until it is closed.
        with _lock:
            client.close()
            return client.rpc("molq.hello")["registry_id"]


@contextmanager
def own_client() -> Generator[None]:
    """Give this thread a molq session of its own for the ``with`` body."""
    client = _open()
    _own.client = client
    try:
        yield
    finally:
        del _own.client
        client.close()


def close_client() -> None:
    """Release the shared connection without cancelling accepted jobs."""
    global _client
    with _lock:
        if _client is not None:
            _client.close()
        _client = None


atexit.register(close_client)

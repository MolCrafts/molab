"""Run the API on a real socket for sharing tests that cross process boundaries."""

from __future__ import annotations

import contextlib
import socket
import threading

import httpx
import uvicorn


def free_port() -> int:
    """An ephemeral port, so concurrent test runs never collide."""
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


class LiveServer:
    """A uvicorn server in a background thread, stopped cleanly on exit."""

    def __init__(self, app, port: int | None = None) -> None:
        self.port = port or free_port()
        self.base = f"http://127.0.0.1:{self.port}"
        self._server = uvicorn.Server(
            uvicorn.Config(app, host="127.0.0.1", port=self.port, log_level="error")
        )
        self._thread = threading.Thread(target=self._server.run, daemon=True)

    def __enter__(self) -> LiveServer:
        self._thread.start()
        waited, step, deadline = 0.0, 0.05, 30.0
        while waited < deadline:
            with contextlib.suppress(Exception):
                if httpx.get(f"{self.base}/api/health", timeout=1.0).status_code == 200:
                    return self
            threading.Event().wait(step)
            waited += step
        raise RuntimeError("live server did not become ready")

    def __exit__(self, *exc: object) -> None:
        self._server.should_exit = True
        self._thread.join(timeout=15.0)

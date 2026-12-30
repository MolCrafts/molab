#!/usr/bin/env bash
# The integration tests. Sharing is tested with two real Linux UIDs, so it runs on
# its own, as root.
set -euo pipefail
cd "$(dirname "$0")/.."
sharing=tests/test_server/test_sharing_linux.py
uv run --no-sync pytest tests/ -q -m integration --durations=15 --ignore="$sharing"
if [ "$(uname)" = Linux ]; then
    # A home is 0750 on Ubuntu: a probe that dropped to another UID must still
    # traverse it to import molab from the checkout.
    if [ -n "${GITHUB_ACTIONS:-}" ]; then chmod o+x "$HOME"; fi
    sudo -E "$PWD/.venv/bin/python" -m pytest "$sharing" -q -m integration
fi

#!/usr/bin/env bash
# What the checks of .github/ci.toml need, from the partner checkouts next to this
# repository. GitHub runs it before a check; run it once to get the same here.
#
#   scripts/ci-setup.sh python   .venv with molpy and molq built from their checkouts
#   scripts/ci-setup.sh web      molwasm, the molvis packages and node_modules
#
# Needs Rust and Go (python); Rust, Node, wasm-pack and wasm-opt (web).
set -euo pipefail
cd "$(dirname "$0")/.."

npm_install() { (cd "$1" && if [ -f package-lock.json ]; then npm ci; else npm install; fi); }

case "${1:-}" in
python)
    # GitHub's macOS runners come without Go.
    if [ -n "${GITHUB_ACTIONS:-}" ] && ! command -v go >/dev/null; then brew install --quiet go; fi
    # The editable molq looks for this binary; uv does not run setup.py's go build.
    mkdir -p ../molq/src/molq/_bin
    (cd ../molq && CGO_ENABLED=0 go build -o src/molq/_bin/molq ./cmd/molq)
    # molpy's release profile (codegen-units 1, LTO) is for the published wheel;
    # these tests need its behaviour, not its speed.
    wheels=$(mktemp -d)
    trap 'rm -rf "$wheels"' EXIT
    CARGO_PROFILE_RELEASE_LTO=false CARGO_PROFILE_RELEASE_CODEGEN_UNITS=16 \
        uv build --wheel ../molpy/molpy --out-dir "$wheels"
    # uv would otherwise build the editable path source again.
    uv sync --extra dev --no-install-package molcrafts-molpy
    uv pip install --python .venv --no-index --find-links "$wheels" --reinstall-package molcrafts-molpy molcrafts-molpy
    ;;
web)
    if [ -n "${GITHUB_ACTIONS:-}" ]; then scripts/ci-setup-wasm.sh; fi
    # molvis/core takes molwasm from ../molpy/molwasm/pkg; its package.json holds
    # the build command.
    (cd ../molvis && npm run build:molwasm)
    npm_install ../molvis
    (cd ../molvis && npm run build:stage)
    npm_install .
    npm_install apps/dsh
    ;;
*)
    sed -n 's/^#   //p' "$0" >&2
    exit 2
    ;;
esac

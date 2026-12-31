#!/usr/bin/env bash
# CLI command tour — molab workspace, project, experiment, run, asset.
#
# Matches ``docs/en/reference/cli.md``.
#
# Creates a temporary workspace, runs key CLI commands against it,
# and cleans up. Self-contained — no setup needed.
#
# Run directly::
#
#     bash examples/cli/commands.sh

set -euo pipefail

# ── Temporary workspace ───────────────────────────────────────────────────────
WS=$(mktemp -d 2>/dev/null || mktemp -d -t molab-cli)
cleanup() { rm -rf "$WS"; }
trap cleanup EXIT

echo "Workspace: $WS"

# ── Init ──────────────────────────────────────────────────────────────────────
molab init "$WS" 2>&1

# ── Info ──────────────────────────────────────────────────────────────────────
echo ""
echo "── molab workspace info ────────────────────────────────────────────"
molab workspace info --workspace "$WS" 2>&1

# ── Project create + list ─────────────────────────────────────────────────────
echo ""
echo "── molab project create ──────────────────────────────────"
molab project create --workspace "$WS" "demo" 2>&1

echo ""
echo "── molab project list ────────────────────────────────────"
molab project list --workspace "$WS" 2>&1

# ── Experiment create + list ──────────────────────────────────────────────────
echo ""
echo "── molab experiment create ───────────────────────────────"
molab experiment create "baseline" -p "demo" --workspace "$WS" 2>&1

echo ""
echo "── molab experiment list ─────────────────────────────────"
molab experiment list -p "demo" --workspace "$WS" 2>&1

# ── Runs ──────────────────────────────────────────────────────────────────────
echo ""
echo "── molab runs list ───────────────────────────────────────"
molab runs list -p "demo" -e "baseline" --workspace "$WS" 2>&1

# ── Asset list ────────────────────────────────────────────────────────────────
echo ""
echo "── molab asset list ──────────────────────────────────────"
molab asset list --workspace "$WS" 2>&1

# ── Final info ────────────────────────────────────────────────────────────────
echo ""
echo "── molab workspace info (summary) ──────────────────────────────────"
molab workspace info --workspace "$WS" 2>&1

echo ""
echo "Done — all CLI commands completed."

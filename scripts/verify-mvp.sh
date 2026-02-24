#!/bin/bash
set -e

echo "=== AI Playwright Recorder MVP Verification ==="
echo ""

echo "Running Node.js tests..."
pnpm -r test

echo ""
echo "=== All tests passed! ==="
echo ""
echo "Note: Rust tests require Rust toolchain to be installed."
echo "Run 'curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh' to install Rust."
echo ""
echo "E2E tests require the dev server to be running on http://localhost:1420"
echo "Run 'pnpm dev' in one terminal, then 'pnpm playwright test' in another."

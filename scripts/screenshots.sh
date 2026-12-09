#!/usr/bin/env bash
# Regenerates the README pictures in docs/screenshots/ from the real extension code running on the test
# pages (headless Google Chrome + Python 3, like the browser tests).
set -euo pipefail
cd "$(dirname "$0")/.."
D=docs/screenshots; mkdir -p "$D"
for m in light dark; do
	tests/run-browser-test.sh "$m" claude "$D/in-chat-$m.png" hud >/dev/null 2>&1 || true
	tests/run-browser-test.sh "$m" claude "$D/panel-$m.png" panel >/dev/null 2>&1 || true
	tests/run-library-test.sh "$m" "$D/library-$m.png" >/dev/null 2>&1 || true
done
tests/run-library-test.sh dark "$D/library-collapsed-dark.png" 1280,820 collapsed >/dev/null 2>&1 || true
tests/run-library-test.sh dark "$D/library-dropdown-dark.png" 1280,820 dropdown >/dev/null 2>&1 || true
ls -la "$D"

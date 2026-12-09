#!/usr/bin/env bash
# Builds dist/zen-<version>.zip: only the files the extension needs (no tests, scripts or dev files).
# The same zip installs in Chrome/Edge (unzipped) and Firefox (as a temporary add-on or for AMO signing).
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION="$(node -p "require('./manifest.json').version")"
npm test --silent >/dev/null || { echo "Unit tests failed - not building"; exit 1; }
OUT="dist/zen-$VERSION.zip"
rm -rf dist && mkdir -p dist
if command -v zip >/dev/null; then
	zip -qr "$OUT" manifest.json LICENSE THIRD_PARTY_NOTICES.md README.md icons/*.png src
else
	python3 - "$OUT" <<'PY'
import sys, zipfile, pathlib
with zipfile.ZipFile(sys.argv[1], "w", zipfile.ZIP_DEFLATED) as z:
    for p in ["manifest.json", "LICENSE", "THIRD_PARTY_NOTICES.md", "README.md", *map(str, pathlib.Path("icons").glob("*.png")), *map(str, pathlib.Path("src").rglob("*"))]:
        if pathlib.Path(p).is_file(): z.write(p)
PY
fi
mkdir -p dist/unpacked && (cd dist/unpacked && unzip -q "../../$OUT")
echo "Built $OUT ($(du -h "$OUT" | cut -f1)); unpacked copy in dist/unpacked/"

#!/usr/bin/env bash
# Renders icons/icon.svg to icons/icon{48,96,128,256}.png and icons/icon-small.svg (a simplified mark that
# stays legible at a few pixels) to icons/icon{16,32}.png, with headless Chrome (transparent background).
# usage: scripts/render-icons.sh [svg] [outdir]
set -euo pipefail
cd "$(dirname "$0")/.."
SVG="$(realpath "${1:-icons/icon.svg}")"; OUT="$(realpath -m "${2:-icons}")"; TMP="$(mktemp -d)"
SMALL="$(dirname "$SVG")/icon-small.svg"; [ -f "$SMALL" ] || SMALL="$SVG"
mkdir -p "$OUT"
for n in 16 32 48 96 128 256; do
	src="$SVG"; [ "$n" -le 32 ] && src="$SMALL"
	printf '<html><body style="margin:0;background:transparent"><img src="file://%s" width="%s" height="%s" style="display:block"></body></html>' "$src" "$n" "$n" > "$TMP/r$n.html"
	google-chrome --headless=new --no-sandbox --disable-gpu --default-background-color=00000000 --hide-scrollbars --window-size="$n,$n" --screenshot="$OUT/icon$n.png" "file://$TMP/r$n.html" >/dev/null 2>&1
done
rm -rf "$TMP"

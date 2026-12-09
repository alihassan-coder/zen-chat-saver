#!/usr/bin/env bash
# Drives the real library page in headless Chrome. usage: tests/run-library-test.sh [light|dark] [screenshot.png] [WxH] [chat|settings|snippets|menu]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MODE="${1:-light}"; SHOT="${2:-}"; SIZE="${3:-1280,820}"; VIEW="${4:-chat}"
SITE="$(mktemp -d)"; ln -s "$ROOT" "$SITE/root"
node "$ROOT/tests/library-harness.js" "$SITE" "$MODE"
PORT=$((20000 + RANDOM % 20000))
( cd "$SITE" && python3 -m http.server "$PORT" --bind 127.0.0.1 >/dev/null 2>&1 ) & SRV=$!
trap 'kill $SRV 2>/dev/null; rm -rf "$SITE" "$PROFILE"' EXIT
# wait until the local server answers (a fixed sleep raced under load and loaded a 404 page)
for _ in $(seq 100); do curl -s -o /dev/null "http://127.0.0.1:$PORT/" && break; sleep 0.1; done
# A throwaway Chrome profile whose downloads land in a temp folder, never in your Downloads.
PROFILE="$(mktemp -d)"; mkdir -p "$PROFILE/Default" "$PROFILE/dl"
printf '{"download":{"default_directory":"%s","prompt_for_download":false}}' "$PROFILE/dl" > "$PROFILE/Default/Preferences"
CH=(google-chrome --user-data-dir="$PROFILE" --headless=new --no-sandbox --disable-gpu --window-size="$SIZE" --virtual-time-budget=90000)
if [ "$MODE" = dark ]; then CH+=(--force-dark-mode --enable-features=WebContentsForceDark); fi
if [ -n "$SHOT" ]; then "${CH[@]}" --screenshot="$SHOT" "http://127.0.0.1:$PORT/lib.html?shot=$VIEW" >/dev/null 2>&1; fi
RESULT=""
for attempt in 1 2 3 4; do  # Chrome occasionally starts without producing output (more often under load)
  RESULT="$("${CH[@]}" --dump-dom "http://127.0.0.1:$PORT/lib.html" 2>/dev/null | grep -o '<pre id="result">.*</pre>' | sed 's/<[^>]*>//g')"
  [ -n "$RESULT" ] && break
done
printf '%s' "$RESULT" | python3 -c '
import sys, json, html
r = json.loads(html.unescape(sys.stdin.read()))
bad = 0
for k, v in r["checks"].items():
    print("PASS" if v else "FAIL", k); bad += (not v)
for n in r["notes"]: print("NOTE", n)
total = len(r["checks"])
print("\n%d/%d library checks passed" % (total - bad, total))
sys.exit(1 if bad or r["notes"] else 0)'

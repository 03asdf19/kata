#!/bin/bash
# 사용: tools/tests/run.sh <테스트.py> [인자...]
# 사이트를 HTML 조각 그대로가 아니라 charset을 붙인 복사본으로 만들어 127.0.0.1:8765 에 띄우고 테스트를 돌린다.
# 스크린샷과 임시 파일은 프로젝트 밖(/home/claude/work)에 둔다. playwright가 필요하다.
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$HERE/../.." && pwd)"; WORK="${CHALNA_WORK:-/home/claude/work}"; SITE="$WORK/site"
rm -rf "$SITE"; mkdir -p "$SITE" "$WORK/shots"; cp -r "$ROOT/core" "$ROOT/games" "$SITE/"; cp "$ROOT/config.js" "$SITE/"
{ printf '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>\n'; cat "$ROOT/index.html"; printf '\n</body></html>\n'; } > "$SITE/index.html"
if ! curl -s -o /dev/null http://127.0.0.1:8765/index.html; then (cd "$SITE" && nohup python3 -m http.server 8765 --bind 127.0.0.1 >/dev/null 2>&1 &); sleep 1; fi
T="$1"; shift
cd "$HERE" && exec python3 -u "$T" "$@"

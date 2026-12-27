#!/usr/bin/env bash
# Fresh Eyes for other people's Windows computers: the app, the apps to try and
# the engine, in one folder.
#
#   tools/fresh-eyes/pack.sh <server address> <out folder>
#
# The apps are the server's; each is packed as it was committed, so one with
# changes is refused. Sign what is in <out>/Fresh Eyes and zip it after this.
set -euo pipefail
[[ $# == 2 ]] || { sed -n '2,8p' "$0"; exit 1; }
SERVER="$1"
mkdir -p "$2"
OUT="$(cd "$2" && pwd)"
cd "$(dirname "$0")/../.."
BRO="${BRO:-../bro}"

ALL="$(curl -sf "http://$SERVER:8765/all")" || { echo "error: nothing answers at $SERVER" >&2; exit 1; }
APPS=() WITH=()
while read -r app; do
    [[ -z "$(git status --porcelain -- "$app")" ]] || { echo "error: $app has changes that are not committed" >&2; exit 1; }
    APPS+=("'$app': '$(git rev-parse --short=12 "HEAD:$app")'")
    WITH+=(--with "$app")
done < <(grep -oE '"app":"[^"]+"' <<< "$ALL" | cut -d'"' -f4 | sort -u)

(cd "$BRO" && scripts/bundle-app.sh "$OLDPWD/tools/fresh-eyes" --name "Fresh Eyes" --out "$OUT" --headless --no-zip "${WITH[@]}")
{
    echo "// Written by pack.sh."
    echo "export const kept = '$SERVER';"
    printf 'export const apps = {'
    [[ ${#APPS[@]} == 0 ]] || printf ' %s,' "${APPS[@]}"
    echo ' };'
} > "$OUT/Fresh Eyes/tools/fresh-eyes/place.js"
cat "$OUT/Fresh Eyes/tools/fresh-eyes/place.js"

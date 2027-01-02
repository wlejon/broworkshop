#!/usr/bin/env bash
# Fresh Eyes for other people's Windows computers: the app, the apps to try and
# the engine, in one folder.
#
#   tools/fresh-eyes/pack.sh <server address> <out folder> [<key file>]
#
# The apps are the server's; each is packed as it was committed, so one with
# changes is refused. With the key that pack-app.sh signs with, the copy also
# installs apps from the server (installed.js) and renews itself from
# apps/fresh-eyes/ there (bro --publish-update, after signing). Sign what is in <out>/Fresh Eyes and zip it after this.
set -euo pipefail
[[ $# == 2 || $# == 3 ]] || { sed -n '2,12p' "$0"; exit 1; }
SERVER="$1"
mkdir -p "$2"
OUT="$(cd "$2" && pwd)"
cd "$(dirname "$0")/../.."
BRO="${BRO:-../bro}"
KEY="${3:-}" SHELF="null" PLAIN=()
if [[ -n "$KEY" ]]; then
    PUBLIC="$("$BRO/build/Release/bro.exe" --update-key "$KEY" | tail -1)"
    SHELF="{ url: 'http://$SERVER:8765/apps/', key: '$PUBLIC', engine: $(git -C "$BRO" rev-list --count HEAD) }"
    PLAIN=(--bro --update "http://$SERVER:8765/apps/fresh-eyes/" "$PUBLIC")
fi

NAMES="$(curl -sf "http://$SERVER:8765/all" | { grep -oE '"app":"[^"]+"' || true; } | cut -d'"' -f4 | sort -u)" || { echo "error: nothing answers at $SERVER" >&2; exit 1; }
APPS=() WITH=()
while read -r app; do
    [[ -n "$app" ]] || continue # (It may have none to try.)
    [[ -z "$(git status --porcelain -- "$app")" ]] || { echo "error: $app has changes that are not committed" >&2; exit 1; }
    APPS+=("'$app': '$(git rev-parse --short=12 "HEAD:$app")'")
    WITH+=(--with "$app")
done <<< "$NAMES"

(cd "$BRO" && scripts/bundle-app.sh "$OLDPWD/tools/fresh-eyes" --name "Fresh Eyes" --out "$OUT" --headless --no-zip ${PLAIN[@]+"${PLAIN[@]}"} ${WITH[@]+"${WITH[@]}"})
PLACE="$(find "$OUT/Fresh Eyes" -path '*/tools/fresh-eyes/place.js')"
{
    echo "// Written by pack.sh."
    echo "export const kept = '$SERVER';"
    printf 'export const apps = {'
    [[ ${#APPS[@]} == 0 ]] || printf ' %s,' "${APPS[@]}"
    echo ' };'
    echo "export const shelf = $SHELF;"
} > "$PLACE"
cat "$PLACE"

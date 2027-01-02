#!/usr/bin/env bash
# One of the workshop's apps, packed and signed for people to install from
# Fresh Eyes (installed.js), and put into the folder it is served from.
#
#   tools/fresh-eyes/pack-app.sh <app, as demos/orrery, or a path to one elsewhere> <address of the apps> <key file> <folder to serve>
#
# It is packed as it was committed, so one with changes is refused.
set -euo pipefail
[[ $# == 4 ]] || { sed -n '2,8p' "$0"; exit 1; }
cd "$(dirname "$0")/../.."
BRO="$(cd "${BRO:-../bro}" && pwd)"
APP="$1" URL="${2%/}/" KEY="$3" TO="$4"
[[ -f "$APP/bro.json" ]] || { echo "error: no app '$APP'" >&2; exit 1; }
APP="$(cd "$APP" && pwd)"
[[ -f "$APP/shelf.jpg" ]] || { echo "error: $APP has no shelf.jpg, its picture" >&2; exit 1; }
[[ -z "$(git -C "$APP" status --porcelain -- .)" ]] || { echo "error: $APP has changes that are not committed" >&2; exit 1; }
ID="$(grep -m1 -oE '"id" *: *"[^"]+"' "$APP/bro.json" | cut -d'"' -f4)"
[[ "$ID" =~ ^[a-z0-9][a-z0-9-]*$ ]] || { echo "error: $APP needs an id of a-z, 0-9 and -" >&2; exit 1; }

PUBLIC="$("$BRO/build/Release/bro.exe" --update-key "$KEY" | tail -1)"
WORK="$(mktemp -d)"
(cd "$BRO" && scripts/bundle-app.sh "$APP" --name "$ID" --out "$WORK" --no-engine --no-zip --update "$URL$ID/" "$PUBLIC")
mkdir -p "$TO/$ID"
"$BRO/build/Release/bro.exe" --publish-update "$(cygpath -m "$WORK/$ID")" --key "$KEY" --to "$(cygpath -m "$TO/$ID")"
cp "$APP/shelf.jpg" "$TO/$ID/picture.jpg"
"$BRO/build/Release/bro-headless.exe" --grant files tools/fresh-eyes tools/fresh-eyes/index-app.js -- "$(cygpath -am "$APP/bro.json")" "$(cygpath -m "$TO")" "$(ls "$WORK/$ID/versions" | grep -E '^[0-9]+$')" "$(git -C "$BRO" rev-list --count HEAD)"

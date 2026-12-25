#!/usr/bin/env bash
# The picture an app has in the launcher (launcher/thumbnails/<name>.png), taken
# headless after clicking to something worth seeing:
#
#   scripts/app-picture.sh apps/plan "Example: A new kitchen"
#   scripts/app-picture.sh apps/house "Outside" "Walk"
#
# Each word is a button's, or an entry's of the menu on the document's name.
# BRO_HEADLESS names the binary; PICTURE_WAIT the ms to wait at the end (1500);
# PICTURE_SIZE the window's size (1200x700); PICTURE_FILE a file to open.
set -euo pipefail
cd "$(dirname "$0")/.."
app=${1:?which app}; shift
bin=${BRO_HEADLESS:-../bro/build/Release/bro-headless.exe}
[ -x "$bin" ] || bin=../bro/build-release/bro-headless
size=${PICTURE_SIZE:-1200x700}
out="$PWD/launcher/thumbnails/$(basename "$app").png"
command -v cygpath > /dev/null && out=$(cygpath -m "$out")
clicks=$(IFS='|'; echo "$*")
BROAUDIO_BACKEND=null "$bin" --width "${size%x*}" --height "${size#*x}" --grant declared,files "$app" scripts/app-picture.js \
    -- ${PICTURE_FILE:+"$PICTURE_FILE"} "--picture=$out" "--clicks=$clicks" "--wait=${PICTURE_WAIT:-1500}" < /dev/null 2>&1 | grep -aE "picture:|rror:" || true

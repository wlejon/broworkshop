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
# A profile of its own: the picture has none of the user's last files in it, and leaves none there.
home=$(mktemp -d "${TMPDIR:-/tmp}/app-picture.XXXXXX")
trap 'rm -rf "${home:?}"' EXIT
export BRO_APP_HOME=$home
# The models and textures on this machine are only read, so it may have those.
case $(uname) in
    Darwin) models="$HOME/Library/Application Support/bro/models" ;;
    Linux) models="${XDG_DATA_HOME:-$HOME/.local/share}/bro/models" ;;
    *) models="${APPDATA:-}\\bro\\models" ;;
esac
export BRO_MODELS=${BRO_MODELS:-$models}
command -v cygpath > /dev/null && BRO_APP_HOME=$(cygpath -m "$home")
said=$home/said.txt code=0
BROAUDIO_BACKEND=null "$bin" --width "${size%x*}" --height "${size#*x}" --grant declared,files "$app" scripts/app-picture.js \
    -- ${PICTURE_FILE:+"$PICTURE_FILE"} "--picture=$out" "--clicks=$clicks" "--wait=${PICTURE_WAIT:-1500}" < /dev/null > "$said" 2>&1 || code=$?
grep -aE "picture:|rror:" "$said" || true
grep -aq "picture:" "$said" || { tail -n 30 "$said"; echo "$app: no picture, exit code $code"; exit 1; }

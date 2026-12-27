#!/usr/bin/env bash
# sit.sh — a game somebody can play who only sees its picture: it runs off the
# screen and without sound, one looks at it, points, drags and presses keys.
#   scripts/sit.sh open  NAME games/hollowstair [minutes]   starts it; ends by itself (default 40)
#   scripts/sit.sh look  NAME picture.png                   what is on the screen now, 1920 by 1080
#   scripts/sit.sh click NAME X Y                           also: rclick NAME X Y (the right button), move NAME X Y
#   scripts/sit.sh drag  NAME X1 Y1 X2 Y2
#   scripts/sit.sh key   NAME up [milliseconds held]        keys as bro-ctl names them
#   scripts/sit.sh type  NAME "text"
#   scripts/sit.sh close NAME
# SIT_KEPT=file.json before "open": what the game had kept from earlier evenings (its data/.storage.json).
# The game goes on by the clock between two commands, as it does for anybody.
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
bin="${BRO_BIN:-$here/../bro/build/Release}"; [ -d "$bin" ] || bin="$here/../bro/build-release"
exe=""; [ -e "$bin/bro-ctl.exe" ] && exe=.exe
verb="$1"; name="$2"; shift 2
ctl() { "$bin/bro-ctl$exe" -s "sit-$name" "$@"; }
native() { if command -v cygpath >/dev/null; then cygpath -am "$1"; else echo "$1"; fi; }
case "$verb" in
open)
    home="$(mktemp -d)"
    [ -z "${SIT_KEPT:-}" ] || { mkdir -p "$home/data"; cp "$SIT_KEPT" "$home/data/.storage.json"; }
    cd "$here"
    BRO_CONTROL="sit-$name" BRO_APP_HOME="$(native "$home")" BROAUDIO_BACKEND=null BRO_WATCH=0 \
        nohup "$bin/bro-headless$exe" --grant declared "$1" "$(native "$here/scripts/sit.js")" -- "${2:-40}" >"$home/log.txt" 2>&1 </dev/null &
    for _ in $(seq 60); do ctl info >/dev/null 2>&1 && { echo "$name sits down ($home/log.txt)"; exit 0; }; sleep 0.25; done
    echo "it did not start:"; tail -5 "$home/log.txt"; exit 1 ;;
look) ctl screenshot "$(native "$1")" ;;
click) ctl click "$1,$2" ;;
rclick) ctl click "$1,$2" --button=right ;;
move) ctl move "$1,$2" ;;
drag) ctl drag "$1,$2" "$3,$4" --ms=350 ;;
key) ctl key "$1" --hold="${2:-60}" ;;
type) ctl type "$1" ;;
close) ctl eval 'globalThis.sitUp = true' ;;
*) sed -n 2,13p "$0"; exit 2 ;;
esac

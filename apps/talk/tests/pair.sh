#!/bin/bash
# apps/talk/tests/pair.sh one|two : Talk between two machines on one network (pair.js).
# Start `one` on the first and `two` on the second; `two` places the call. Nothing real is
# recorded or played, and the settings are kept in a folder of their own.
cd "$(dirname "$0")/../../.." || exit 1
case "$1" in one|two) ;; *) echo "pair.sh one|two" >&2; exit 2 ;; esac
unset SSH_CONNECTION SSH_CLIENT SSH_TTY
export BRO_APP_HOME="${BRO_APP_HOME:-$(mktemp -d "${TMPDIR:-/tmp}/talk-home-XXXXXX")}"
bro="${BRO_HEADLESS:-../bro/build-release/bro-headless}"
run() { "$bro" --no-gpu --grant declared,spawn apps/talk apps/talk/tests/pair.js -- "$1" "$2"; }
run "$1" 1; code=$?
# `one` kills its own program near the end (137 = SIGKILL), and starts anew when it was missed.
if [ "$1" = one ] && [ $code = 137 ]; then sleep 30; run one 2; code=$?; fi
exit $code

#!/bin/bash
# apps/talk/tests/lag.sh one|two [echo] [seconds=20] : how long a voice takes (lag.js).
# Start `one` on the first machine and `two` on the second, or both on one.
cd "$(dirname "$0")/../../.." || exit 1
case "$1" in one|two) ;; *) echo "lag.sh one|two [echo] [seconds=20]" >&2; exit 2 ;; esac
unset SSH_CONNECTION SSH_CLIENT SSH_TTY
export BRO_APP_HOME="${BRO_APP_HOME:-$(mktemp -d "${TMPDIR:-/tmp}/talk-home-XXXXXX")}"
exec "${BRO_HEADLESS:-../bro/build-release/bro-headless}" --no-gpu --grant declared apps/talk apps/talk/tests/lag.js -- "$@"

#!/usr/bin/env bash
# judge-apps.sh — opens each app of launcher/apps.json in turn, brings it into its
# example and its other states, and prints what is wrong with it to look at and to
# use, as a table (lib/judge-app).
#
#   scripts/judge-apps.sh [options] [glob ...]      # apps/* tools/reader; default: all
#
#   --timeout N   seconds for one app (default 240)
#   --notes       print the notes too, and not only errors and warnings
#   --ml          also apps tagged `ml` in tests/app-tags.txt
#   --most N      findings printed for one app (default 12; all are in its log)
#
# An app with states of its own has <app>/tests/judge.js, which is run instead of
# lib/judge-app/run.js and ends in `report(await judgeApp({ states }))`.
# Engine: $BRO_HEADLESS, else the newest ../bro/build*/ one. Every app runs in a
# scratch profile, so nothing of the user's is opened or changed. Logs and the
# table are in tests/out/judge/. Works on bash 3.2.

set -u
cd "$(dirname "${BASH_SOURCE[0]}")/.." || exit 2

TIMEOUT=240 NOTES=0 ML=0 MOST=12 GLOBS=()
while [ $# -gt 0 ]; do
    case "$1" in
        --timeout) TIMEOUT="$2"; shift ;;
        --most) MOST="$2"; shift ;;
        --notes) NOTES=1 ;;
        --ml) ML=1 ;;
        -h|--help) sed -n '2,19p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
        -*) echo "judge-apps.sh: unknown option $1" >&2; exit 2 ;;
        *) GLOBS+=("${1%/}") ;;
    esac
    shift
done

HEADLESS="${BRO_HEADLESS:-}"
if [ -z "$HEADLESS" ]; then
    for c in ../bro/build*/Release/bro-headless.exe ../bro/build*/bro-headless.exe ../bro/build*/bro-headless; do
        { [ -f "$c" ] && [ -x "$c" ]; } || continue
        if [ -z "$HEADLESS" ] || [ "$c" -nt "$HEADLESS" ]; then HEADLESS="$c"; fi
    done
fi
[ -x "$HEADLESS" ] || { echo "judge-apps.sh: no bro-headless found; set BRO_HEADLESS" >&2; exit 2; }
KILLER=""
for c in timeout gtimeout; do
    command -v "$c" > /dev/null 2>&1 && "$c" --version 2>/dev/null | grep -qi coreutils && { KILLER="$c"; break; }
done
[ -n "$KILLER" ] || { echo "judge-apps.sh: needs timeout (coreutils)" >&2; exit 2; }

OUT="tests/out/judge" TABLE="tests/out/judge/table.txt" SUMS="tests/out/judge/sums.tsv"
mkdir -p "$OUT"
export BRO_APP_HOME="$PWD/$OUT/home"
: > "$TABLE"; : > "$SUMS"
say() { printf '%s\n' "$1" | tee -a "$TABLE"; }

wanted() {
    [ ${#GLOBS[@]} = 0 ] && return 0
    local g
    # shellcheck disable=SC2053
    for g in "${GLOBS[@]}"; do [[ "$1" == $g ]] && return 0; done
    return 1
}

for app in $(tr -d '\r' < launcher/apps.json | sed -n 's/.*"dir": *"\([^"]*\)".*/\1/p'); do
    wanted "$app" || continue
    [ -f "$app/index.html" ] || continue
    if [ $ML = 0 ] && tr -d '\r' < tests/app-tags.txt | grep -Eq "^$app +([^ ]+ +)*ml( |$)"; then say "$app: skipped, needs weights (--ml)"; continue; fi
    script="lib/judge-app/run.js"
    [ -f "$app/tests/judge.js" ] && script="$app/tests/judge.js"
    log="$OUT/${app//\//_}.log"
    # What the app before it kept is not this one's start.
    rm -rf "$OUT/home/data" "$OUT/home/config"
    BRO_SCRIPT_SETTLE_MS=$(( TIMEOUT * 1000 )) "$KILLER" -s KILL "$TIMEOUT" "$HEADLESS" --grant declared "$app" "$script" > "$log" 2>&1 < /dev/null
    rc=$?
    lines="$(tr -d '\r' < "$log" | sed -n 's/.*@judge	//p')"
    end="$(printf '%s\n' "$lines" | grep '^done	' | tail -1)"
    if [ -z "$end" ]; then
        why="$(tr -d '\r' < "$log" | grep -m1 -E '\[ERROR\]' | cut -c1-160)"
        [ $rc = 137 ] || [ $rc = 124 ] && why="not done after $TIMEOUT s"
        say ""; say "$app: NOT JUDGED (exit $rc): ${why:-see $log}"
        printf '%s\t-\t-\t-\t-\t-\n' "$app" >> "$SUMS"
        continue
    fi
    IFS='	' read -r _ errors warnings notes states secs <<< "$end"
    printf '%s\t%s\t%s\t%s\t%s\t%s\n' "$app" "$errors" "$warnings" "$notes" "$states" "$secs" >> "$SUMS"
    say ""; say "$app: $errors errors, $warnings warnings, $notes notes ($states states, $secs s)"
    printf '%s\n' "$lines" | awk -F '\t' -v notes=$NOTES -v most="$MOST" '
        $1 == "done" || ($1 == "note" && !notes) { next }
        $1 == "left" { printf "  not seen  %s: %s\n", $3, $4; next }
        ++n <= most { printf "  %-7s %-8s %-34.34s %s  [%s]\n", $1, $2, $3, $4, $5 }
        END { if (n > most) printf "  ... and %d more in the log\n", n - most }' | tee -a "$TABLE"
done

say ""
awk -F '\t' 'BEGIN { printf "%-32s %7s %9s %6s %7s %5s\n", "app", "errors", "warnings", "notes", "states", "s" }
    { printf "%-32s %7s %9s %6s %7s %5s\n", $1, $2, $3, $4, $5, $6; e += $2; w += $3; n += $4 }
    END { printf "%-32s %7d %9d %6d\n", NR " apps", e, w, n }' "$SUMS" | tee -a "$TABLE"
echo "table: $TABLE   logs: $OUT/<app>.log"

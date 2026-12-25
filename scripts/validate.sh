#!/usr/bin/env bash
# validate.sh — boot-smoke and test runner for every broworkshop app.
#
#   scripts/validate.sh [options] [glob ...]
#
# Modes (default: --smoke and --tests):
#   --smoke          boot each app headless, advance frames, fail on uncaught
#                    JS errors or a failed boot (non-zero bro-headless exit)
#   --tests          run each app's test scripts: <app>/tests/test_*.js,
#                    <app>/test*.js and <app>/**/tests/test_*.js (plus
#                    lib/**/test_*.js under lib-tests)
#   --eye            boot each app headless and assert bro.eye.audit().ok
#                    (saves bro.eye.visualize audit PNGs when --shots is set)
#   --verify         boot each app headless and run bro.verify.run() (PUCT MCTS
#                    exploration + 6-pillar eye/a11y/themes/ear/runtime/formal audit;
#                    saves failure contact sheets & spectrograms when --shots is set)
#   --check          run `bronze check` on each app's entry script or given .js
#   --deterministic  add `--deterministic` when running `--check`
#
# Selection:
#   glob ...         app dirs (demos/*-lab, games/snake) or test scripts
#                    (tools/scene-editor/tests/test_arc.js). Default: all.
#   --ml             also run targets tagged `ml` (weights + GPU, slow)
#   --only-ml        run only `ml` targets
#   --net            also run targets tagged `net` (network / API keys)
#   --list           print the selected targets with their tags and exit
#
# Options:
#   --quick          run quick test tier (BRO_TEST_QUICK=1, 20 smoke frames)
#   --timeout N      per-run timeout in seconds (overrides tags/defaults)
#   --frames N       frames the smoke advances (default 60, 16 ms each)
#   --shots          smoke saves tests/out/shots/<app>.png
#   --out DIR        output dir for logs + summary (default tests/out)
#   --compare FILE   mark REGRESSED / FIXED against a baseline (default: the
#                    first of tests/baseline-<os>-<arch>-<profile>.txt and
#                    tests/baseline.txt that exists; --no-compare)
#   --write-baseline FILE   write this run's results in baseline form
#   --regressions    exit 1 only for REGRESSED rows (pre-existing failures pass)
#   -q               only print failures and the summary
#
# Tags live in tests/app-tags.txt; a `needs=bro.x.y` tag skips the target when
# the engine lacks that namespace (compiled out: `{ available: false }`). A
# script that calls skipTest() (exit 77: what it needs is not here, such as
# bro-data) is a SKIP, never a failure or a regression.
# Engine binary: $BRO_HEADLESS, else the most recently built of
# ../bro/build*/Release/bro-headless.exe, ../bro/build*/bro-headless[.exe].
# <os>-<arch>-<profile> is e.g. windows-x64-full or macos-arm64-app; the
# profile is probed from the engine (bro.tensor => full, bro.net => app, else
# minimal). Runs with CWD = repo root (the convention every test script's
# relative paths assume). Every run passes `--grant declared`: the app gets
# the capabilities its bro.json "permissions" declares, as if the user had
# allowed each prompt; a `grant=cap[,cap]` tag adds ones only the test harness
# needs (writing tests/out). Exit 1 when anything failed. Works on bash 3.2.

set -u
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT" || exit 2

ONLY_REG=0 DO_SMOKE=0 DO_TESTS=0 DO_EYE=0 DO_VERIFY=0 DO_CHECK=0 DETERMINISTIC=0
WANT_ML=0 ONLY_ML=0 WANT_NET=0 LIST=0 QUIET=0 SHOTS=0 QUICK=0
FRAMES=60 FRAMES_SET=0 TIMEOUT_OVERRIDE="" OUT="tests/out" COMPARE="" NO_COMPARE=0 WRITE_BASELINE=""
GLOBS=()
while [ $# -gt 0 ]; do
    case "$1" in
        --smoke) DO_SMOKE=1 ;;
        --tests) DO_TESTS=1 ;;
        --eye) DO_EYE=1 ;;
        --verify) DO_VERIFY=1 ;;
        --check) DO_CHECK=1 ;;
        --deterministic) DETERMINISTIC=1 ;;
        --quick) QUICK=1; export BRO_TEST_QUICK=1 ;;
        --ml) WANT_ML=1 ;;
        --only-ml) WANT_ML=1; ONLY_ML=1 ;;
        --net) WANT_NET=1 ;;
        --list) LIST=1 ;;
        --shots) SHOTS=1 ;;
        -q) QUIET=1 ;;
        --timeout) TIMEOUT_OVERRIDE="$2"; shift ;;
        --frames) FRAMES="$2"; FRAMES_SET=1; shift ;;
        --out) OUT="$2"; shift ;;
        --compare) COMPARE="$2"; shift ;;
        --no-compare) NO_COMPARE=1 ;;
        --write-baseline) WRITE_BASELINE="$2"; shift ;;
        --regressions) ONLY_REG=1 ;;
        -h|--help) sed -n '2,43p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
        -*) echo "validate.sh: unknown option $1" >&2; exit 2 ;;
        *) GLOBS+=("${1%/}") ;;
    esac
    shift
done
[ "${BRO_TEST_QUICK:-0}" = 1 ] && QUICK=1
[ $QUICK = 1 ] && [ $FRAMES_SET = 0 ] && FRAMES=20
[ $DO_SMOKE = 0 ] && [ $DO_TESTS = 0 ] && [ $DO_EYE = 0 ] && [ $DO_VERIFY = 0 ] && [ $DO_CHECK = 0 ] && { DO_SMOKE=1; DO_TESTS=1; }

# --- engine binary ----------------------------------------------------------
# The newest build wins, so a fresh build-<whatever>/ is picked up without
# BRO_HEADLESS. A multi-config build's Debug/ is never picked; a single-config
# debug or sanitizer build dir is, when it is the newest (set BRO_HEADLESS).
HEADLESS="${BRO_HEADLESS:-}"
if [ -z "$HEADLESS" ]; then
    for c in ../bro/build*/Release/bro-headless.exe ../bro/build*/bro-headless.exe ../bro/build*/bro-headless; do
        { [ -f "$c" ] && [ -x "$c" ]; } || continue
        if [ -z "$HEADLESS" ] || [ "$c" -nt "$HEADLESS" ]; then HEADLESS="$c"; fi
    done
fi
if [ $LIST = 0 ] && [ $DO_SMOKE = 1 -o $DO_TESTS = 1 -o $DO_EYE = 1 -o $DO_VERIFY = 1 ] && { [ -z "$HEADLESS" ] || [ ! -x "$HEADLESS" ]; }; then
    echo "validate.sh: no bro-headless found; set BRO_HEADLESS" >&2; exit 2
fi

BRONZE_BIN="${BRONZE:-}"
if [ -z "$BRONZE_BIN" ]; then
    for c in ../bro/build*/Release/bronze.exe ../bro/build*/bronze.exe ../bro/build*/bronze \
             ../bronze/build*/src/cli/Release/bronze.exe ../bronze/build*/src/cli/bronze.exe ../bronze/build*/src/cli/bronze; do
        { [ -f "$c" ] && [ -x "$c" ]; } || continue
        if [ -z "$BRONZE_BIN" ] || [ "$c" -nt "$BRONZE_BIN" ]; then BRONZE_BIN="$c"; fi
    done
fi
if [ $LIST = 0 ] && [ $DO_CHECK = 1 ] && { [ -z "$BRONZE_BIN" ] || [ ! -x "$BRONZE_BIN" ]; }; then
    echo "validate.sh: no bronze binary found; set BRONZE" >&2; exit 2
fi

# --- timeout(1) ---------------------------------------------------------------
# GNU coreutils timeout (Linux, Git Bash), Homebrew's gtimeout, else a perl
# watchdog with the same contract: `run_timeout SIG SECS cmd...`, exit 124 on
# TERM / 137 on KILL when the deadline hits, the command's own status otherwise.
TIMEOUT_BIN=""
for c in timeout gtimeout; do
    if command -v "$c" > /dev/null 2>&1 && "$c" --version 2>/dev/null | grep -qi coreutils; then
        TIMEOUT_BIN="$c"; break
    fi
done
run_timeout() {   # run_timeout <signal> <secs> cmd args...
    if [ -n "$TIMEOUT_BIN" ]; then "$TIMEOUT_BIN" -s "$1" "$2" "${@:3}"; return; fi
    perl -e '
        use POSIX ();
        my ($sig, $secs, @cmd) = @ARGV;
        my $pid = fork();
        die "fork: $!" unless defined $pid;
        if ($pid == 0) { setpgrp(0, 0); exec { $cmd[0] } @cmd; exit 127; }
        my $timed = 0;
        local $SIG{ALRM} = sub { $timed = 1; kill $sig, -$pid; };
        alarm $secs;
        while (waitpid($pid, 0) != $pid) {}
        my $st = $?;
        alarm 0;
        exit(128 + 9) if $timed && ($st & 127) == 9;
        exit 124 if $timed;
        exit(128 + ($st & 127)) if $st & 127;
        exit($st >> 8);
    ' "$1" "$2" "${@:3}"
}

# --- tags -------------------------------------------------------------------
TAG_GLOBS=() TAG_VALS=()
while read -r g rest; do
    case "$g" in ''|'#'*) continue ;; esac
    TAG_GLOBS+=("$g"); TAG_VALS+=("$rest")
done < tests/app-tags.txt

# --- engine probe: platform, profile, features named by needs= tags ------------
case "$(uname -s)" in
    Darwin) OS=macos ;; Linux) OS=linux ;; MINGW*|MSYS*|CYGWIN*|Windows*) OS=windows ;;
    *) OS="$(uname -s | tr '[:upper:]' '[:lower:]')" ;;
esac
case "$(uname -m)" in
    arm64|aarch64) ARCH=arm64 ;; x86_64|amd64|AMD64) ARCH=x64 ;; *) ARCH="$(uname -m)" ;;
esac
NEEDS=""   # " bro.tensor bro.ai.game.nn ..."
for v in ${TAG_VALS[*]:-}; do
    case "$v" in needs=*) [[ " $NEEDS " == *" ${v#needs=} "* ]] || NEEDS="$NEEDS ${v#needs=}" ;; esac
done
PROFILE="" MODELS="" FEATURES=""   # FEATURES: " bro.tensor=0 bro.ai.game.nn=1 "
if [ -n "$HEADLESS" ] && [ -x "$HEADLESS" ]; then
    has() { echo "(o => !!o && o.available !== false)(typeof bro === 'undefined' ? undefined : ${1//./?.})"; }
    probe="console.log('BROPROBE profile=' + ($(has bro.tensor) ? 'full' : $(has bro.net) ? 'app' : 'minimal'));"
    for f in $NEEDS; do probe="$probe console.log('BROPROBE $f=' + ($(has "$f") ? 1 : 0));"; done
    probe="$probe console.log('BROPROBE models=' + ((bro.models && bro.models.dirs) || []).join(process.platform === 'win32' ? ';' : ':'));"
    while read -r kv; do
        case "$kv" in profile=*) PROFILE="${kv#profile=}" ;; models=*) MODELS="${kv#models=}" ;; *=*) FEATURES="$FEATURES $kv" ;; esac
    done < <(run_timeout KILL 60 "$HEADLESS" launcher -e "$probe" 2>&1 | tr -d '\r' | sed -n 's/.*BROPROBE //p')
    FEATURES="$FEATURES "
fi
PLATFORM="$OS-$ARCH${PROFILE:+-$PROFILE}"

# A shell that a test opens is no login over ssh, which profiles greet with menus and with the sessions of the user.
unset SSH_CONNECTION SSH_CLIENT SSH_TTY

# --- a profile of its own ------------------------------------------------------
# The apps' preferences and lists of last files are the user's: a run has a
# scratch profile (BRO_APP_HOME, or the one that is set), and in it only the
# user's models, which are read.
if [ $LIST = 0 ] && [ -z "${BRO_APP_HOME:-}" ]; then
    RUN_HOME="$(mktemp -d "${TMPDIR:-/tmp}/broworkshop.XXXXXX")" || exit 2
    trap 'rm -rf "${RUN_HOME:?}"' EXIT
    BRO_APP_HOME="$RUN_HOME"
    command -v cygpath > /dev/null && BRO_APP_HOME="$(cygpath -m "$RUN_HOME")"
    export BRO_APP_HOME
    [ -n "$MODELS" ] && export BRO_MODELS="$MODELS"
fi

if [ -z "$COMPARE" ] && [ $NO_COMPARE = 0 ]; then
    for c in "tests/baseline-$PLATFORM.txt" tests/baseline.txt; do
        [ -f "$c" ] && { COMPARE="$c"; break; }
    done
fi

tags_for() {   # tags_for <app> [script] -> space-separated tags
    local out="" i
    for i in "${!TAG_GLOBS[@]}"; do
        # shellcheck disable=SC2053
        if [[ "$1" == ${TAG_GLOBS[$i]} ]] || { [ -n "${2:-}" ] && [[ "$2" == ${TAG_GLOBS[$i]} ]]; }; then
            out="$out ${TAG_VALS[$i]}"
        fi
    done
    echo "$out"
}
has_tag() { [[ " $1 " == *" $2 "* ]]; }
timeout_for() {   # timeout_for <tags> <kind>
    [ -n "$TIMEOUT_OVERRIDE" ] && { echo "$TIMEOUT_OVERRIDE"; return; }
    local t w
    for w in $1; do case "$w" in timeout=*) t="${w#timeout=}" ;; esac; done
    [ -n "${t:-}" ] && { echo "$t"; return; }
    if has_tag "$1" ml; then echo 900; elif [ "$2" = smoke ]; then echo 60; else echo 300; fi
}
# The run's --grant list. bro grants an app only what it is given: headless
# asks no one, so a capability its bro.json declares but the run does not
# grant is refused. `declared` grants the declared ones, as a user who allowed
# each prompt would, so a test exercises the app as it runs and anything the
# app did not declare stays refused, as it would for the user. A test that
# itself writes outside the app (tests/out under the repo root) adds that
# with a `grant=` tag instead of the app declaring it. One about the asking
# itself is tagged `asks`, and runs with nothing decided.
grants_for() {   # grants_for <tags> -> declared[,cap...], or nothing
    local g=declared w
    has_tag "$1" asks && return
    for w in $1; do case "$w" in grant=*) g="$g,${w#grant=}" ;; esac; done
    echo "$g"
}
# The app's own arguments for a run (`args=a[,b]`), after the script: a
# test of one of the app's modes boots that mode.
args_for() {   # args_for <tags> -> words, one per line
    local w
    for w in $1; do case "$w" in args=*) echo "${w#args=}" | tr ',' '\n' ;; esac; done
}

# --- discovery --------------------------------------------------------------
APPS=()
for d in launcher lib-tests apps/* games/* demos/* tools/* ai/* templates/*; do
    [ -f "$d/index.html" ] && APPS+=("$d")
done

selected() {   # selected <app> [script]
    [ ${#GLOBS[@]} = 0 ] && return 0
    local g
    for g in "${GLOBS[@]}"; do
        # shellcheck disable=SC2053
        if [[ "$g" == *.js ]]; then
            [ -n "${2:-}" ] && [[ "$2" == $g ]] && return 0
        elif [[ "$1" == $g ]]; then
            return 0
        fi
    done
    return 1
}

tests_of() {   # tests_of <app> -> script paths, one per line
    local f
    for f in "$1"/tests/test_*.js "$1"/test*.js; do [ -f "$f" ] && echo "$f"; done
    # And a part's own tests folder inside the app (<app>/<part>/tests).
    [ -d "$1" ] && find "$1" -mindepth 3 -path '*/tests/test_*.js' -not -path '*/node_modules/*' -not -path '*/tests/out/*' | sort
    if [ "$1" = lib-tests ]; then
        find lib -name 'test_*.js' -not -path '*/node_modules/*' | sort
    fi
}

# kind|app|script|tags
TARGETS=()
for app in "${APPS[@]}"; do
    if [ $DO_SMOKE = 1 ] && selected "$app"; then
        TARGETS+=("smoke|$app||$(tags_for "$app")")
    fi
    if [ $DO_EYE = 1 ] && [ "$app" != "lib-tests" ] && selected "$app"; then
        TARGETS+=("eye|$app||$(tags_for "$app")")
    fi
    if [ $DO_VERIFY = 1 ] && [ "$app" != "lib-tests" ] && selected "$app"; then
        TARGETS+=("verify|$app||$(tags_for "$app")")
    fi
    if [ $DO_CHECK = 1 ]; then
        if selected "$app"; then
            entry=""
            for cand in "$app/main.js" "$app/app.js"; do
                [ -f "$cand" ] && { entry="$cand"; break; }
            done
            [ -n "$entry" ] && TARGETS+=("check|$app|$entry|$(tags_for "$app" "$entry")")
        else
            for g in "${GLOBS[@]}"; do
                if [[ "$g" == *.js ]] && [ -f "$g" ] && [[ "$g" == "$app"/* ]]; then
                    TARGETS+=("check|$app|$g|$(tags_for "$app" "$g")")
                fi
            done
        fi
    fi
    if [ $DO_TESTS = 1 ]; then
        while read -r s; do
            [ -n "$s" ] || continue
            selected "$app" "$s" || continue
            # an app glob selects its scripts; a .js glob selects just that one
            TARGETS+=("test|$app|$s|$(tags_for "$app" "$s")")
        done < <(tests_of "$app")
    fi
done
# (also keeps bash 3.2, where "${empty[@]}" trips set -u, off the empty arrays below)
[ ${#TARGETS[@]} = 0 ] && { echo "validate.sh: no targets selected" >&2; exit 2; }

skip_reason() {   # skip_reason <tags> -> reason or empty
    has_tag "$1" skip && { echo "tagged skip"; return; }
    if has_tag "$1" ml; then [ $WANT_ML = 0 ] && { echo "ml (use --ml)"; return; }
    elif [ $ONLY_ML = 1 ]; then echo "not ml"; return; fi
    has_tag "$1" net && [ $WANT_NET = 0 ] && { echo "net (use --net)"; return; }
    local w
    for w in $1; do
        case "$w" in needs=*)
            [[ "$FEATURES" == *" ${w#needs=}=0 "* ]] && { echo "${w#needs=} not in this build"; return; } ;;
        esac
    done
    echo ""
}

if [ $LIST = 1 ]; then
    for t in "${TARGETS[@]}"; do
        IFS='|' read -r kind app script tags <<< "$t"
        r="$(skip_reason "$tags")"
        printf '%-5s %-60s %s%s\n' "$kind" "${script:-$app}" "$tags" "${r:+  [skip: $r]}"
    done
    exit 0
fi

# --- baseline ---------------------------------------------------------------
# One "\n<kind> <target>=<STATUS>\n" string rather than an associative array,
# which bash 3.2 (macOS /bin/bash) does not have.
NL=$'\n' BASE="$NL"
if [ -n "$COMPARE" ] && [ -f "$COMPARE" ]; then
    while read -r st kind tgt _; do
        case "$st" in PASS|FAIL|TIMEOUT) BASE="$BASE$kind $tgt=$st$NL" ;; esac
    done < "$COMPARE"
fi
base_of() {   # base_of <kind> <target> -> STATUS or empty
    local rest="${BASE#*"$NL$1 $2="}"
    [ "$rest" != "$BASE" ] && echo "${rest%%"$NL"*}"
}

# --- run --------------------------------------------------------------------
mkdir -p "$OUT/logs"
[ $SHOTS = 1 ] && mkdir -p "$OUT/shots"
[ $QUIET = 0 ] && echo "engine: $HEADLESS ($PLATFORM)  baseline: ${COMPARE:-none}"
RESULTS=()          # "STATUS kind target note"
NPASS=0 NFAIL=0 NSKIP=0 NREG=0

reason_of() {   # first engine error, else console.error, else last line
    local log="$1" r
    r="$(grep -m1 -E '^\[[0-9:.]+\] \[ERROR\]' "$log" | sed -E 's/^\[[0-9:.]+\] \[ERROR\] //')"
    [ -z "$r" ] && r="$(grep -m1 -E '^\[ERROR\]' "$log" | sed -E 's/^\[ERROR\] +//')"
    [ -z "$r" ] && r="$(grep -v -E '^\[[0-9:.]+\] \[INFO\]' "$log" | tail -n1)"
    r="${r//$'\r'/}"
    echo "${r:0:180}"
}

safe_name() { local s="${1//\//_}"; echo "${s%.js}"; }

smoke_expr() {   # smoke_expr <app>
    local e="for (let i = 0; i < $FRAMES; i++) advanceTime(16); flush();"
    [ $SHOTS = 1 ] && e="$e screenshot('$OUT/shots/$(safe_name "$1").png');"
    e="$e if (!document.body || !document.body.firstElementChild) assert(false, 'empty document after boot');"
    echo "$e"
}

eye_expr() {   # eye_expr <app>
    local e="for (let i = 0; i < $FRAMES; i++) advanceTime(16); flush(); const rep = bro.eye.audit();"
    [ $SHOTS = 1 ] && e="$e bro.eye.visualize(null, { mode: 'audit', path: '$OUT/shots/$(safe_name "$1")-eye.png' });"
    e="$e if (!rep || !rep.ok) { console.error('bro.eye.audit defects:', JSON.stringify(rep && rep.defects ? rep.defects : rep)); assert(false, 'bro.eye.audit failed'); }"
    echo "$e"
}

verify_expr() {   # verify_expr <app>
    local steps=20 states=32 iters=16 budget=10000
    if [ $QUICK = 1 ]; then steps=8; states=12; iters=8; budget=4000; fi
    local opts="strategy: 'mcts', maxSteps: $steps, maxStates: $states, mctsIterations: $iters, budgetMs: $budget, shrink: true"
    if [ $SHOTS = 1 ]; then
        local sn; sn="$(safe_name "$1")"
        opts="$opts, sheetPath: '$OUT/shots/$sn-verify.png', audioSpectrogramPath: '$OUT/shots/$sn-verify-ear.png'"
    fi
    local e="for (let i = 0; i < $FRAMES; i++) advanceTime(16); flush();"
    e="$e if (!bro.verify || !bro.verify.available) { console.log('SKIP: bro.verify unavailable'); bro.app.exit(77); }"
    e="$e const rep = bro.verify.run({ $opts });"
    e="$e console.log('bro.verify summary:', JSON.stringify({ ok: rep && rep.ok, score: rep && rep.score, states: rep && rep.statesVisited, coverage: rep && rep.controlCoverage, errors: rep && rep.errorCount, warnings: rep && rep.warningCount }));"
    e="$e if (!rep || !rep.ok) { console.error('bro.verify issues:', JSON.stringify(rep && rep.issues ? rep.issues.slice(0, 8) : rep)); assert(false, 'bro.verify failed (errors=' + (rep ? rep.errorCount : '?') + ')'); }"
    echo "$e"
}

for t in "${TARGETS[@]}"; do
    IFS='|' read -r kind app script tags <<< "$t"
    target="${script:-$app}"
    r="$(skip_reason "$tags")"
    if [ -n "$r" ]; then
        RESULTS+=("SKIP $kind $target $r"); NSKIP=$((NSKIP + 1))
        [ $QUIET = 0 ] && printf 'SKIP     %-5s %-58s %s\n' "$kind" "$target" "$r"
        continue
    fi
    log="$OUT/logs/$kind-$(safe_name "$target").log"
    to="$(timeout_for "$tags" "$kind")"
    start=$(date +%s)
    grant="$(grants_for "$tags")"
    if [ "$kind" = smoke ]; then
        run_timeout KILL "$to" "$HEADLESS" --grant "$grant" "$app" -e "$(smoke_expr "$app")" > "$log" 2>&1
    elif [ "$kind" = eye ]; then
        run_timeout KILL "$to" "$HEADLESS" --grant "$grant" "$app" -e "$(eye_expr "$app")" > "$log" 2>&1
    elif [ "$kind" = verify ]; then
        vgrant="$grant"
        [ $SHOTS = 1 ] && vgrant="$grant,files"
        run_timeout KILL "$to" "$HEADLESS" --grant "$vgrant" "$app" -e "$(verify_expr "$app")" > "$log" 2>&1
    elif [ "$kind" = check ]; then
        chk_args=(check --module-root "/app=$ROOT/$app" --module-root "/lib=$ROOT/lib")
        [ $DETERMINISTIC = 1 ] && chk_args+=(--deterministic)
        chk_args+=("$ROOT/$script")
        run_timeout KILL "$to" "$BRONZE_BIN" "${chk_args[@]}" > "$log" 2>&1
    else
        extra=()
        while read -r a; do [ -n "$a" ] && extra+=("$a"); done < <(args_for "$tags")
        # (The engine gives a script's top-level await 30 s unless told: a test has
        # the whole of its own timeout, less what it takes to say that it ran out.)
        home="$BRO_APP_HOME"
        [ -z "$grant" ] && home="$(mktemp -d "$BRO_APP_HOME/asks-XXXXXX")"   # (what is allowed is kept in it)
        BRO_APP_HOME="$home" BRO_SCRIPT_SETTLE_MS="${BRO_SCRIPT_SETTLE_MS:-$(( to > 10 ? (to - 5) * 1000 : 5000 ))}" \
            run_timeout KILL "$to" "$HEADLESS" ${grant:+--grant "$grant"} "$app" "$script" ${extra[@]+"${extra[@]}"} > "$log" 2>&1
    fi
    rc=$?
    secs=$(( $(date +%s) - start ))
    if [ $rc = 0 ]; then st=PASS; note=""
    elif [ $rc = 137 ] || [ $rc = 124 ]; then st=TIMEOUT; note="killed after ${to}s"
    elif [ $rc = 77 ]; then st=SKIP; note="skipTest: $(grep -o 'SKIP: .*' "$log" | head -1 | cut -c7-126)"
    else st=FAIL; note="rc=$rc: $(reason_of "$log")"
    fi
    mark=""
    prev="$(base_of "$kind" "$target")"
    if [ -n "$COMPARE" ]; then
        if [ $st = SKIP ]; then mark=""
        elif [ $st != PASS ] && [ "$prev" = PASS ]; then mark="REGRESSED "; NREG=$((NREG + 1))
        elif [ $st = PASS ] && [ -n "$prev" ] && [ "$prev" != PASS ]; then mark="FIXED "
        elif [ $st != PASS ] && [ -n "$prev" ]; then mark="(baseline $prev) "
        fi
    fi
    if [ $st = PASS ]; then NPASS=$((NPASS + 1))
    elif [ $st = SKIP ]; then NSKIP=$((NSKIP + 1))
    else NFAIL=$((NFAIL + 1)); fi
    RESULTS+=("$st $kind $target $mark$note")
    if [ $QUIET = 0 ] || [ $st != PASS ] || [ -n "$mark" ]; then
        printf '%-8s %-5s %-58s %4ss  %s\n' "$st" "$kind" "$target" "$secs" "$mark$note"
    fi
done

# --- summary ----------------------------------------------------------------
{
    echo "# validate.sh $(date '+%Y-%m-%d %H:%M')  engine: $HEADLESS ($PLATFORM)"
    echo "# pass $NPASS  fail $NFAIL  skip $NSKIP${COMPARE:+  regressed $NREG (vs $COMPARE)}"
    printf '%s\n' "${RESULTS[@]}"
} > "$OUT/summary.txt"

if [ -n "$WRITE_BASELINE" ]; then
    {
        echo "# broworkshop validation baseline — scripts/validate.sh --write-baseline"
        echo "# $(date '+%Y-%m-%d')  engine: $HEADLESS ($PLATFORM)"
        echo "# STATUS KIND TARGET [note]. SKIP rows were not run in this baseline."
        printf '%s\n' "${RESULTS[@]}" | sed -E 's/ (REGRESSED|FIXED|\(baseline [A-Z]+\)) / /' | sort -k3,3 -k2,2
    } > "$WRITE_BASELINE"
fi

echo
echo "pass $NPASS  fail $NFAIL  skip $NSKIP${COMPARE:+  regressed $NREG vs $COMPARE}   (logs: $OUT/logs, summary: $OUT/summary.txt)"
if [ $ONLY_REG = 1 ]; then [ $NREG = 0 ]; else [ $NFAIL = 0 ]; fi

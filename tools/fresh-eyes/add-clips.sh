#!/usr/bin/env bash
# Add clips to a study, every one at the same size, rate and compression, so
# that nothing but the picture and the sound tells two of them apart.
#
#   add-clips.sh <study> "<title>" <subject> <from> <file>...
#
# <subject> is what the clips show (heron): clips of one subject are also shown
# side by side. <from> is what made them (creek-41023c9b), or "real" for footage
# of the real thing. The person watching sees neither. Needs ffmpeg; the data
# folder is the app's own, or $FRESH_EYES.
set -euo pipefail
[ $# -ge 5 ] || { sed -n '2,12p' "$0"; exit 2; }
study=$1 title=$2 subject=$3 from=$4; shift 4
case "$(uname)" in
    MINGW*|MSYS*) data="$(cygpath -u "$APPDATA")/fresh-eyes/data" ;;
    Darwin) data="$HOME/Library/Application Support/fresh-eyes/data" ;;
    *) data="${XDG_DATA_HOME:-$HOME/.local/share}/fresh-eyes" ;;
esac
dir="${FRESH_EYES:-$data}/studies/$study"
mkdir -p "$dir"
[ -f "$dir/study.json" ] || printf '{"title": "%s", "clips": [\n]}\n' "$title" > "$dir/study.json"
real=false; [ "$from" = real ] && real=true
for src in "$@"; do
    # The name says nothing about where it came from.
    id=$(printf '%s' "$subject|$from|$src" | sha1sum | cut -c1-10)
    if grep -q "\"$id\"" "$dir/study.json"; then echo "already there: $src"; continue; fi
    ffmpeg -v error -nostdin -y -i "$src" -vf "scale=1920:1080:force_original_aspect_ratio=decrease:force_divisible_by=2" \
        -c:v libvpx-vp9 -b:v 0 -crf 24 -row-mt 1 -cpu-used 4 -threads 8 -g 30 -pix_fmt yuv420p -c:a libopus -b:a 160k -map_metadata -1 "$dir/$id.webm"
    size=$(ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=p=0 "$dir/$id.webm" | tr -d '\r')
    sound=false; [ -n "$(ffprobe -v error -select_streams a -show_entries stream=index -of csv=p=0 "$dir/$id.webm")" ] && sound=true
    line=$(printf '{"id": "%s", "file": "%s.webm", "subject": "%s", "from": "%s", "real": %s, "sound": %s, "w": %s, "h": %s}' \
        "$id" "$id" "$subject" "$from" "$real" "$sound" "${size%,*}" "${size#*,}")
    # Imports running side by side add to the list one at a time.
    until mkdir "$dir/.adding" 2>/dev/null; do sleep 0.1; done
    body=$(sed '$d' "$dir/study.json")
    [[ $body == *'}' ]] && body+=','
    printf '%s\n%s\n]}\n' "$body" "$line" > "$dir/study.json"
    rmdir "$dir/.adding"
    echo "added $subject: $src"
done

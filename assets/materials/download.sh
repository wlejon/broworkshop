#!/usr/bin/env bash
# Fetch the CC0 photoscanned ground and rock sets from ambientCG (Lennart
# Demes) that lib/nature/scans.js and lib/match/swatches.js read. Every
# ambientCG asset is Creative Commons CC0 1.0 (public domain): free to copy,
# modify, redistribute and ship. The extracted files are .gitignored; this
# script is the install path.
#
#   ./download.sh            # 1K PNG, ~125 MB in all
#
# Re-running is a no-op for sets already extracted.

set -euo pipefail
cd "$(dirname "$0")"

ASSETS=(
  Gravel022 Ground037 Ground054 Ground055S Ground068 Ground093C Lava004
  Moss002 Rock030 Rock035 Rock050 Rock051 Rock061 Snow006
)

echo "Fetching ${#ASSETS[@]} CC0 material sets at 1K into $(pwd)"
fail=0
for id in "${ASSETS[@]}"; do
  if [ -f "$id/${id}_1K-PNG_Color.png" ]; then
    echo "  [skip] $id"
    continue
  fi
  tmp="$(mktemp -t "${id}.XXXXXX.zip")"
  echo "  [get ] $id"
  if curl -fsSL -o "$tmp" "https://ambientcg.com/get?file=${id}_1K-PNG.zip" && mkdir -p "$id" && unzip -oq "$tmp" -d "$id"; then
    # Only the maps the workshop reads are kept.
    find "$id" -type f ! -name '*_Color.png' ! -name '*_Displacement.png' ! -name '*_NormalGL.png' ! -name '*_Roughness.png' -delete
  else
    echo "  [FAIL] $id" >&2
    rm -rf "$id"
    fail=1
  fi
  rm -f "$tmp"
done
exit $fail

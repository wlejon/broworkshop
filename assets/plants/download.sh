#!/usr/bin/env bash
# Fetch the CC0 plant textures from ambientCG (Lennart Demes) that the
# workshop reads: a leaf-card atlas, barks and grass. Every ambientCG asset is
# Creative Commons CC0 1.0 (public domain): free to copy, modify, redistribute
# and ship. See README.md. The extracted files are .gitignored; this script is
# the install path.
#
#   ./download.sh            # 1K PNG, ~40 MB in all
#
# Re-running is a no-op for sets already extracted.

set -euo pipefail
cd "$(dirname "$0")"

# kind:AssetID
ASSETS=(
  "leaves:LeafSet013"
  "bark:Bark001"
  "bark:Bark006"
  "bark:Bark012"
  "grass:Grass004"
)

echo "Fetching ${#ASSETS[@]} CC0 plant sets at 1K into $(pwd)"
fail=0
for entry in "${ASSETS[@]}"; do
  dest="${entry%%:*}/${entry##*:}"
  id="${entry##*:}"
  if [ -f "$dest/${id}_1K-PNG_Color.png" ]; then
    echo "  [skip] $dest"
    continue
  fi
  tmp="$(mktemp -t "${id}.XXXXXX.zip")"
  echo "  [get ] $dest"
  if curl -fsSL -o "$tmp" "https://ambientcg.com/get?file=${id}_1K-PNG.zip" && mkdir -p "$dest" && unzip -oq "$tmp" -d "$dest"; then
    # Only the maps the workshop reads are kept.
    find "$dest" -type f ! -name '*_Color.png' ! -name '*_Opacity.png' ! -name '*_Displacement.png' ! -name '*_NormalGL.png' ! -name '*_Roughness.png' -delete
  else
    echo "  [FAIL] $dest" >&2
    rm -rf "$dest"
    fail=1
  fi
  rm -f "$tmp"
done
exit $fail

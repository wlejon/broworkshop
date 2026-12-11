#!/bin/bash
# Join make_video.js's shots into one film, each dissolving into the next:
#   demos/creek/join_video.sh [out.mp4]
# Their order and lengths are film.txt's, which make_video.js writes.
set -e
cd "$(dirname "$0")/../../tests/out/film"
out=${1:-creek_film.mp4}
over=0.5   # s a dissolve takes
in=(); v=""; a=""; i=0; at=0
while read -r name secs loud; do
  in+=(-i "$name.webm" -i "$name.wav")
  v+="[$((2 * i)):v]settb=AVTB,fps=60,format=yuv420p,trim=duration=$secs,setpts=PTS-STARTPTS[v$i];"
  a+="[$((2 * i + 1)):a]volume=$loud,aresample=48000,apad,atrim=duration=$secs,asetpts=PTS-STARTPTS[a$i];"
  if [ $i -gt 0 ]; then
    at=$(awk "BEGIN { print $at - $over }")
    v+="[$last][v$i]xfade=transition=fade:duration=$over:offset=$at[x$i];"
    a+="[$heard][a$i]acrossfade=d=$over:c1=qsin:c2=qsin[y$i];"
    last=x$i; heard=y$i
  else last=v0; heard=a0; fi
  at=$(awk "BEGIN { print $at + $secs }")
  i=$((i + 1))
done < film.txt
end=$(awk "BEGIN { print $at - 1.2 }")
ffmpeg -loglevel error -y "${in[@]}" -filter_complex "$v$a[$last]fade=in:d=0.6,fade=out:st=$end:d=1.2[v];[$heard]volume=7dB,alimiter=limit=0.8:level=false,afade=in:d=0.8,afade=out:st=$end:d=1.2[a]" \
  -map "[v]" -map "[a]" -c:v libx264 -preset medium -crf 19 -pix_fmt yuv420p -color_primaries bt709 -color_trc bt709 -colorspace bt709 -c:a aac -b:a 256k -movflags +faststart "$out"
echo "$out: $at s"

#!/bin/bash
# finish_year.sh: make_year.js's picture and sound as one file, up out of the
# dark and down into it again: tests/out/film/creek_year.mp4. Needs ffmpeg.
set -e
cd "$(dirname "$0")/../../tests/out/film"
ffmpeg -loglevel error -y -i year.webm -i year.wav -filter_complex \
    "[0:v]fade=t=in:d=0.8,fade=t=out:st=59:d=1,format=yuv420p[v];[1:a]volume=5dB,alimiter=limit=0.8:level=0,afade=t=in:d=0.8,afade=t=out:st=58.5:d=1.5[a]" \
    -map "[v]" -map "[a]" -t 60 -c:v libx264 -preset medium -crf 19 -c:a aac -b:a 256k -movflags +faststart creek_year.mp4
ffprobe -v error -show_entries format=duration,size:stream=codec_name,width,height,r_frame_rate -of default=nw=1 creek_year.mp4

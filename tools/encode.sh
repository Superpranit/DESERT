#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
python3 tools/score.py
ffmpeg -loglevel error -y -framerate 12 -i "${1:-frames}/%04d.jpg" -i mix.wav -vf "minterpolate=fps=24:mi_mode=blend,format=yuv420p" -c:v libx264 -preset fast -crf 17 -c:a aac -b:a 160k -movflags +faststart -shortest site/encounter.mp4

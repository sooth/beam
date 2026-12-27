#!/usr/bin/env bash
# LinkPreview at iMessage-bubble size: mid-beat stills scaled to 300 px wide, tiled 3x2.
set -euo pipefail
cd "$(dirname "$0")/.."; mkdir -p out/qa; in=(); fc=""; i=0
for f in 60 145 218 303 385 460; do
  echo "[$SECONDS s] frame $f"
  npx remotion still src/index.ts LinkPreview "out/qa/LP-$f.png" --frame=$f --log=error
  in+=(-i "out/qa/LP-$f.png"); fc="$fc[$i]scale=300:-1:flags=lanczos,pad=iw+12:ih+12:6:6:white[a$i];"; i=$((i+1))
done
ffmpeg -v error -y "${in[@]}" -filter_complex "$fc[a0][a1][a2]hstack=3[t];[a3][a4][a5]hstack=3[b];[t][b]vstack" -frames:v 1 out/qa/LinkPreview-300px.png
echo "out/qa/LinkPreview-300px.png"

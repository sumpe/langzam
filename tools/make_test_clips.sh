#!/bin/sh
# Make one spoken test clip per row of test/sentences.tsv, using the
# built-in macOS voices. Output: test/clips/<lang>.wav (16 kHz mono).
set -e
cd "$(dirname "$0")/.."
mkdir -p test/clips
tail -n +2 test/sentences.tsv | while IFS="$(printf '\t')" read -r lang voice text; do
  say -v "$voice" -o "test/clips/$lang.aiff" "$text"
  afconvert -f WAVE -d LEI16@16000 -c 1 "test/clips/$lang.aiff" "test/clips/$lang.wav"
  rm "test/clips/$lang.aiff"
  echo "made test/clips/$lang.wav ($voice)"
done

#!/usr/bin/env bash
set -euo pipefail
MODEL=/models/ggml-large-v3-turbo-q5_0.bin
if [ ! -f "$MODEL" ]; then
  curl -fL -o "$MODEL.part" "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/$(basename "$MODEL")"
  mv "$MODEL.part" "$MODEL"
fi
(while true; do whisper-server -m "$MODEL" --host 127.0.0.1 --port 8766 -l auto -nf -bo 1 -mc 0 -sns || true; sleep 1; done) &
exec python server.py

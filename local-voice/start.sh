#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

MODEL=models/ggml-large-v3-turbo-q5_0.bin
# Measured: a noisy Telugu mic clip took 13.7 s and ended in garbage without VAD; server.py trims it with Silero first (3.0 s, clean).
STT_FLAGS=(-nf -bo 1 -mc 0 -sns)
LLM="${LOCAL_LLM:-gemma4:e2b}"
INDIC_LLM="${LOCAL_LLM_INDIC:-gemma4:e2b}"

[ -x .venv/bin/python ] || { uv venv --python 3.12 .venv && GIT_LFS_SKIP_SMUDGE=1 uv pip install --python .venv/bin/python -r requirements.txt; }
[ -f "$MODEL" ] || curl -fL -o "$MODEL" "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/$(basename "$MODEL")"
pgrep -x ollama >/dev/null || brew services start ollama
for m in "$LLM" "$INDIC_LLM"; do ollama list | grep -q "^$m" || ollama pull "$m"; done

keep_up() {
  while true; do
    rc=0
    "$@" || rc=$?
    echo "$(date '+%H:%M:%S') $1 on port $7 exited ($rc); restarting" >&2
    sleep 1
  done
}

keep_up whisper-server -m "$MODEL" --host 127.0.0.1 --port 8766 -l auto "${STT_FLAGS[@]}" >>/tmp/voxera-whisper.log 2>&1 &
WHISPER=$!
FAST_MODEL="${LOCAL_STT_FAST_MODEL:-$HOME/.voxera-models/ggml-small.bin}"
FAST=""
if [ -f "$FAST_MODEL" ]; then
  keep_up whisper-server -m "$FAST_MODEL" --host 127.0.0.1 --port 8767 -l en "${STT_FLAGS[@]}" >>/tmp/voxera-whisper-fast.log 2>&1 &
  FAST=$!
  export WHISPER_FAST_URL=http://127.0.0.1:8767
fi
trap 'kill $WHISPER $FAST 2>/dev/null; pkill -f "whisper-server -m .* --port 876[67]" 2>/dev/null' EXIT

LOCAL_LLM="$LLM" LOCAL_LLM_INDIC="$INDIC_LLM" .venv/bin/python server.py

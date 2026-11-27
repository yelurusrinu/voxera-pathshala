#!/usr/bin/env bash
pkill -f "bash ./start.sh" 2>/dev/null
pkill -f "local-voice/start.sh" 2>/dev/null
lsof -nP -tiTCP:8775 -sTCP:LISTEN | xargs kill 2>/dev/null
sleep 2
pkill -f "whisper-server -m .* --port 876[67]" 2>/dev/null
for port in 8775 8766 8767; do lsof -nP -tiTCP:$port -sTCP:LISTEN >/dev/null && echo "port $port still in use"; done
exit 0

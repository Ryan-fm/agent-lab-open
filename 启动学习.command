#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"
base=http://127.0.0.1:41821
label=local.agentlab.41821
home="$HOME/Library/Application Support/AgentLab"
agentlab_is_ready() {
  curl -fsS --max-time 2 "$base/health" 2>/dev/null | grep -q langgraph
}
if ! agentlab_is_ready; then
  if ! launchctl list "$label" >/dev/null 2>&1; then
    ./安装运行环境.sh
    launchctl submit -l "$label" -o "$home/log/web.out" -e "$home/log/web.err" -- "$home/venv/bin/python" -B "$home/app/server.py"
  fi
  for i in {1..60};do
    agentlab_is_ready && break
    sleep 0.5
  done
fi
if agentlab_is_ready; then
  if [[ "${1:-}" != "--no-open" ]]; then open "$base/"; fi
else
  echo "服务尚未就绪，请查看 $home/log/web.err"
  exit 1
fi

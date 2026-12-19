#!/bin/zsh
if launchctl list local.agentlab.41821 >/dev/null 2>&1; then
  launchctl remove local.agentlab.41821 || exit 1
  echo '已停止本次登录的 Agent Lab 后台服务。'
else
  echo '没有由启动脚本管理的 Agent Lab 服务。'
fi

# 在 Codex 云模式打开 Agent Lab

代码公开，数据私有。请在个人环境中选择 Ryan-fm/agent-lab-open 并启动新的云任务。若选择器中没有这个仓库，请给 Codex 的 GitHub 连接单独授权访问该仓库。不要改成公开仓库。保留同一个环境和浏览器，便于后续找回学习进度。

## 可以发给云端 Codex 的任务

> 请在这个仓库中按 CLOUD.md 启动 Agent Lab。先检查环境的个人 HTTP 预览端口和地址，优先用 3000，检查本环境是否有已登录的 Codex CLI 和依赖。仅开启带登录保护的个人预览，保持 Host 和 Origin 限制。完整环境不可用时先开课程模式。验证 /health 并把预览链接发给我。不要打印凭据、读取私人历史或把数据库提交到 Git。

## 启动

- 仅需学习课程时，Python 3.11 以上即可，不需要模型下载。命令为 `python3 cloud.py --study-only --port 3000`。支持课程、视频入口、本地练习、面试题和复习。外部视频取决于浏览器网络。
- 需要个人 HTTPS 预览时在命令末尾加 `--origin https://实际的个人预览域名`，或配置 AGENTLAB_ORIGIN。只允许填写预览根地址。这个服务不提供公网登录，不要使用公开端口或对外共享。若只有云桌面，保留默认回环监听，在云桌面浏览器打开 http://127.0.0.1:3000/ 即可。
- 若有 /run/codex/preview.py，可按环境说明用它启动前台命令，便于环境唤醒后重新启动服务。不要把密钥、临时授权参数或恢复命令写入自动启动项。
- 课程模式的健康检查标记为 study。完整模式标记为 langgraph。完整模式的健康检查不验证 Codex 推理权限。AI 运行需要环境中的 codex 命令能正常执行 codex exec。换机后不会继承旧 Mac 的登录信息。不要上传旧电脑的授权文件。

完整环境使用下列命令。若镜像没有 uv，可用 Python 3.12 的 venv 和 pip。模型文件已存在时 setup 只做摘要校验，首次安装会从官方分发地址获取缺少的文件。

```bash
uv venv --python 3.12 .venv
uv pip install --python .venv/bin/python -r requirements.txt
python3 cloud.py --setup
.venv/bin/python -B -m unittest test_tutor test_memory
.venv/bin/python -B cloud.py --port 3000
```

## 个人迁移包

只在个人可信环境中恢复自己的 .albackup 文件。它包含当前浏览器在备份时的课程进度、评分、笔记、助手聊天和同一学习档案的两个 SQLite 快照。未包含登录凭据。恢复密钥请另存到密码管理器，不要提交或写入终端命令历史。

1. 将自己保存的文件放入当前工作区的 backup/ 文件夹。先在旧版网页中导出任何需要保留的较新进度。
2. 有 uv 时，交互终端运行 `uv run --no-project --with cryptography python recover.py backup/my-backup.albackup`，按提示输入密钥。也可以使用已安装 cryptography 的 Python。非交互模式仅从安全的环境变量 AGENTLAB_RECOVERY_KEY 读取密钥，不要在对话中粘贴密钥。
3. 页面刷新后选择「恢复迁移数据」。新建一个隔离的本机数据目录，原数据库不会被覆盖，当前浏览器里的学习记录将被替换。若旧记录很多，请先完成数据导入再提问。新的空白环境不会自动同步后续的学习数据。
4. 只恢复到受信任的私人环境。待恢复期间仅本人可访问预览。导入确认后中转文件会删除，原加密包仍可用于其他新环境。

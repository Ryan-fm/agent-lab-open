#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"
umask 077
home="$HOME/Library/Application Support/AgentLab"
mkdir -p "$home/app/models" "$home/log"
if [[ ! -x "$home/venv/bin/python" ]] || ! cmp -s requirements.txt "$home/requirements.txt"; then
  uv venv --python 3.12 --allow-existing "$home/venv"
  uv pip install --python "$home/venv/bin/python" -r requirements.txt
  cp requirements.txt "$home/"
fi
"$home/venv/bin/python" -B cloud.py --setup
for f in *.js *.html *.css *.json *.py models/*; do
  if ! cmp -s "$f" "$home/app/$f"; then cp "$f" "$home/app/$f"; fi
done
"$home/venv/bin/python" -B -c 'import learning_graph'

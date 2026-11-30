#!/bin/bash
# 装进本机 headless profile（正式环境慎用；Electron desktop profile 走 GUI 插件管理）。
set -e
PLUGIN_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd ~/.dsh/profiles/headless
cp package.json package.json.bak-loreskill
dsh plugin --profile headless add "link:$PLUGIN_DIR" 2>&1 | tail -5
node "$PLUGIN_DIR/scripts/add-bundle.mjs"
dsh plugin --profile headless install 2>&1 | tail -5

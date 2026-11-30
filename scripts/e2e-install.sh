#!/bin/bash
# 端到端安装验证：把本插件装进隔离的 DSH_HOME 测试环境。
set -e
PLUGIN_DIR="$(cd "$(dirname "$0")/.." && pwd)"
export DSH_HOME=${DSH_HOME:-/tmp/dsh-e2e-dsh}
export PNPM_HOME=$DSH_HOME/pnpm
export npm_config_store_dir=$DSH_HOME/pnpm-store
mkdir -p $PNPM_HOME $npm_config_store_dir
cd $DSH_HOME/profiles/headless
cp package.json package.json.bak-loreskill || true
dsh plugin --profile headless add "link:$PLUGIN_DIR" 2>&1 | tail -5
node "$PLUGIN_DIR/scripts/add-bundle.mjs"
dsh plugin --profile headless install 2>&1 | tail -8
ls -la node_modules/dsh-loreskill 2>/dev/null || echo 'MISSING: node_modules/dsh-loreskill'

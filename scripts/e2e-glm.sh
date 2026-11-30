#!/bin/bash
export DSH_HOME=/tmp/dsh-e2e-dsh
# 切默认模型到 glm-5-3-flash
python3 - <<'PY'
import re
p = '/tmp/dsh-e2e-dsh/profiles/headless/cordis.patch.yml'
s = open(p).read()
s = s.replace('model: deepseek-v4-1-flash', 'model: glm-5-3-flash')
open(p, 'w').write(s)
PY
dsh headless --json '用 loreskill 工具 search 一下 "a股 行情"，把前两名和 score 报给我，不要 load。' 2>&1 | grep -v UNDICI | tail -30

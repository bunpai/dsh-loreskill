#!/bin/bash
export DSH_HOME=/tmp/dsh-e2e-dsh
dsh headless --json '请用 loreskill 工具先 action=search 查 skillhub，再 action=load 加载结果第一名的正文，最后用一句话告诉我这个技能是干什么的。' 2>&1 | grep -v UNDICI | tail -40
echo '=== stats file ==='
cat /tmp/dsh-e2e-dsh/skill_stats.json 2>/dev/null || echo 'NO STATS FILE'

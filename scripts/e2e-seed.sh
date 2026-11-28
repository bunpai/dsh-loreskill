#!/bin/bash
set -e
export DSH_HOME=/tmp/dsh-e2e-dsh
for f in .credentials.yaml settings.yaml; do
  [ -f ~/.dsh/$f ] && cp ~/.dsh/$f $DSH_HOME/ && echo "copied $f"
done
cat > $DSH_HOME/cordis.patch.yml <<'EOF'
# 测试环境：statsFile 指向 /tmp，不写真实 skill_stats.json
- id: dsh-skillclaw
  config:
    statsFile: /tmp/dsh-e2e-dsh/skill_stats.json
EOF
cat $DSH_HOME/cordis.patch.yml
ls $DSH_HOME/

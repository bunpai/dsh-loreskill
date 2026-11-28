import sys, json, collections
types = collections.Counter()
samples = {}
for line in sys.stdin:
    try:
        d = json.loads(line)
        t = d.get('type', '?')
        types[t] += 1
        if t not in samples:
            samples[t] = json.dumps(d, ensure_ascii=False)[:400]
    except Exception:
        pass
print(dict(types))
for t in ('message', 'turn', 'tool_call', 'agent/message', 'event'):
    if t in samples:
        print('\n=== ' + t + ' ===\n' + samples[t])

import sys, json
want = {'user/message': 0, 'assistant/message': 0, 'tool/call': 0, 'tool/result': 0}
for line in sys.stdin:
    try:
        d = json.loads(line)
        t = d.get('type', '?')
        if t in want and want[t] < 1:
            want[t] += 1
            print('=== ' + t + ' ===')
            print(json.dumps(d, ensure_ascii=False)[:900])
    except Exception:
        pass

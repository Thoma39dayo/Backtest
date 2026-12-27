"""Independent recheck of the exported files. Standard library, Python 3.10+."""
import csv, math, sys
from collections import defaultdict
from pathlib import Path

root = Path(sys.argv[1])
def rows(name):
    with (root / (name+'.csv')).open(encoding='utf-8-sig') as f:
        yield from csv.DictReader(f)
def grouped(name):
    g = defaultdict(list)
    for r in rows(name):
        g[(r['id'], r['bps'])].append(r)
    return g
def close(a,b):
    if not math.isclose(float(a),float(b),abs_tol=0.0002):
        raise ValueError((a,b))

day,tx=grouped('daily'),grouped('trades')
assert len(day)==30
for s in rows('rows'):
    k=s['id'],s['bps']
    d=day[k]
    assert len(d)==len(set(x['date'] for x in d))==1005
    assert [x['date'] for x in d]==sorted(x['date'] for x in d)
    peak=100000
    for row in d:
        eq=float(row['equity'])
        peak=max(peak,eq)
        assert 0<=float(row['invested'])<=100 and eq>0
        close((1-eq/peak)*100,row['dd'])
    close(eq,s['final'])
    close(100*((eq/1e5)**(252/len(d))-1),s['cagr'])
    close(100*((float(d[-1]['matched'])/1e5)**(252/len(d))-1),s['fixed'])
    close(max(float(x['dd']) for x in d),s['dd'])
    close(sum(float(x['invested']) for x in d)/len(d),s['util'])
    assert int(s['trades'])==len(tx[k])
    if s['id']=='S':
        close(s['etf'],eq-100000)
    else:
        close(sum(float(x['pnl']) for x in tx[k]),eq-100000)
        close(sum(float(x['cost']) for x in tx[k]),s['cost'])
    for t in tx[k]:
        assert t['signalDate'] < t['entryDate'] <= t['exitDate']
        if t['qty']:close((float(t['exit'])-float(t['entry']))*float(t['qty']),t['pnl'])
for r in rows('attribution'):
    close(sum(float(r[k]) for k in ('extra','lost','resized')),r['delta'])
print('OK: 30 strategy/cost paths, daily drawdowns, fills, benchmarks and attribution')

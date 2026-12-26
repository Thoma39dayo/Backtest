"""Build full quote histories without clipping quotes to the last membership day."""
from pathlib import Path
import sys,json,csv,tempfile
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from prices24 import CACHE, HERE, DIGESTS, source, pa, pc, pq

def build():
    CACHE.mkdir(parents=True,exist_ok=True)
    target=CACHE/'quotes31'
    if target.exists(): raise FileExistsError('Reuse existing quotes31 or create a new cache.')
    names=pa.array(list(json.loads((HERE/'members27.json').read_text())))
    with tempfile.TemporaryDirectory(dir=CACHE) as tmp:
        out=Path(tmp)/'quotes31'
        out.mkdir()
        for i,digest in enumerate(DIGESTS):
            for batch in pq.ParquetFile(source(i,digest)).iter_batches(batch_size=100000):
                day=batch.column('date')
                keep=pc.and_(pc.is_in(batch.column('symbol'),value_set=names),
                         pc.and_(pc.greater_equal(day,'2017-01-01'),pc.less_equal(day,'2024-12-31')))
                groups={}
                for row in batch.filter(keep).to_pylist():groups.setdefault(row['symbol'],[]).append(row)
                for symbol,rows in groups.items():
                    with (out/f'{symbol}.csv').open('a',newline='') as f:
                        w=csv.DictWriter(f,fieldnames=rows[0].keys())
                        if f.tell()==0:w.writeheader()
                        w.writerows(rows)
        out.rename(target)
if __name__=='__main__': build()

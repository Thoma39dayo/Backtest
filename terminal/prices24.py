"""Extract the V2.4 or V2.7 study panel from pinned OHLCV files. No account or upload."""
import argparse
import csv
import hashlib
import json
from pathlib import Path
import shutil
import tempfile
from urllib.request import urlopen

import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.parquet as pq

HERE = Path(__file__).resolve().parent
CACHE = HERE.parent / "backtest-local" / "cache24"
REV = "cc1daf08a01d512aeb0d0e8f4b288bf17c7ff21f"
URL = "https://huggingface.co/datasets/weib08/Stocks-Daily-Price/resolve/" + REV
DIGESTS = [
    "654f0580987bd7061ec76c9f0c772eb3397e08c37e91eb6d2bc02af0463f4814",
    "1ec8812e36f34bb57e32cf6254ff24b4ece6dd5319941a74a5af8cb95bf38fbc",
    "1b12fa190e2fa10788162078d463647f14dbfb570737a975cfc7fe6c981901c9",
    "6185ed4ec6384a23db6931c26da7d3b37317f43f1bf06a9ec7cf75114a5d09d7",
]


def verify(path, digest):
    sha = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            sha.update(chunk)
    if sha.hexdigest() != digest:
        raise ValueError(f"Unexpected SHA-256 for {path}. Refusing unverified data.")


def source(i, digest):
    target = CACHE / f"stock{i}.parquet"
    if target.exists():
        verify(target, digest)
        return target
    print(f"Downloading {i+1}/4 (about 128 MB each)", flush=True)
    with tempfile.TemporaryDirectory(dir=CACHE) as folder:
        tmp = Path(folder) / target.name
        with urlopen(f"{URL}/data/train-0000{i}-of-00004.parquet", timeout=180) as src:
            with tmp.open("wb") as out:
                shutil.copyfileobj(src, out)
        verify(tmp, digest)
        tmp.rename(target)
    return target


def extract(wide=False):
    universe = json.loads((HERE / ("members27.json" if wide else "members-2018-24.json")).read_text())
    names = pa.array(list(universe))
    CACHE.mkdir(parents=True, exist_ok=True)
    dest = CACHE / ("quotes27" if wide else "quotes")
    if dest.exists():
        raise FileExistsError(f"Already prepared: {dest}. Keep it for offline reuse.")
    with tempfile.TemporaryDirectory(dir=CACHE) as folder:
        out = Path(folder) / "quotes"
        out.mkdir()
        for i, digest in enumerate(DIGESTS):
            for batch in pq.ParquetFile(source(i, digest)).iter_batches(batch_size=100000):
                day = batch.column("date")
                keep = pc.and_(pc.is_in(batch.column("symbol"), value_set=names),
                               pc.and_(pc.greater_equal(day, "2017-09-01"), pc.less_equal(day, "2024-12-31")))
                groups = {}
                for row in batch.filter(keep).to_pylist():
                    sym = row["symbol"]
                    if row["date"] <= universe[sym][-1]["to"]:
                        groups.setdefault(sym, []).append(row)
                for sym, records in groups.items():
                    path = out / f"{sym}.csv"
                    with path.open("a", newline="") as f:
                        writer = csv.DictWriter(f, fieldnames=[*records[0], "dataSource", "adjustmentMethod"])
                        if f.tell() == 0:
                            writer.writeheader()
                        for row in records:
                            writer.writerow(dict(row, dataSource="weib08-" + REV, adjustmentMethod="adjusted"))
        out.rename(dest)
    print(f"Prepared {len(list(dest.glob('*.csv')))} files in {dest}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--wide", action="store_true", help="Build V2.7 historical panel")
    extract(parser.parse_args().wide)

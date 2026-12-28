"""Only read the needed columns from a local, hash-checked V33 cache."""

from study import *
import pyarrow.parquet as pq


def main(cache, raw, out):
    f = pd.read_parquet(out / "trades33.parquet")
    wanted = set(f.loc[f.model == "M35", "symbol"]) | {"DFS", "COF", "WBA", "JNPR"}
    pieces = []
    manifest = json.loads((base / "datasets.json").read_bytes())
    for i in range(4):
        path = cache / f"stock{i}.parquet"
        assert sha(path) == manifest[path.name]["sha256"]
        p = pq.ParquetFile(path)
        for j in range(p.num_row_groups):
            stats = p.metadata.row_group(j).column(0).statistics
            if not any(stats.min <= k <= stats.max for k in wanted):
                continue
            cols = ["symbol", "date", "adj_close"]
            if stats.min <= "COF" <= stats.max:
                cols.append("open")
            a = p.read_row_group(j, columns=cols).to_pandas()
            pieces.append(a[a.symbol.isin(wanted) & (a.date >= "2019") & (a.date <= "2025-11-28")])
    marks = pd.concat(pieces)
    assert not marks.duplicated(["symbol", "date"]).any() and set(marks.symbol) == wanted
    marks.to_parquet(raw / "marks.parquet", index=False)


if __name__ == "__main__":
    main(*map(Path, sys.argv[1:]))

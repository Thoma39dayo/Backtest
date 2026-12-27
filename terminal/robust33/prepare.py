"""Audit raw observations and create a research panel. No order placement or price interpolation."""

import hashlib, json, io, sys, zipfile, re
from pathlib import Path
from urllib.request import urlopen, Request
import numpy as np
import pandas as pd
import pyarrow.parquet as pq
import pyarrow.compute as pc
import pyarrow as pa

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import prices24

ETFS = "SPY QQQ XLB XLE XLF XLI XLK XLP XLU XLV XLY XLRE XLC".split()
FF = [
    "F-F_Research_Data_Factors_daily",
    "F-F_Research_Data_5_Factors_2x3_daily",
    "F-F_Momentum_Factor_daily",
]
SOURCES = {
    "members.zip": "https://codeload.github.com/fja05680/sp500/zip/6dbde3d1160add8a45ce407d226929854229f8c9",
    "nd.zip": "https://codeload.github.com/louissll/nasdaq100-historical-constituents/zip/22301adc146351f0acabbbcbf3861f9330530aab",
}
for k in FF:
    SOURCES[k + ".zip"] = (
        "https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/ftp/" + k + "_CSV.zip"
    )
for k in ETFS:
    SOURCES[k + ".json"] = (
        "https://query2.finance.yahoo.com/v8/finance/chart/"
        + k
        + "?period1=915148800&period2=1767225600&interval=1d&events=div%2Csplits"
    )
MAP = {
    "BRK.B": "BRK-B",
    "BF.B": "BF-B",
    "PCLN": "BKNG",
    "FB": "META",
    "KORS": "CPRI",
    "CTL": "LUMN",
    "SYMC": "GEN",
    "NLOK": "GEN",
    "PKI": "RVTY",
    "CDAY": "DAY",
    "WLTW": "WTW",
    "ABC": "COR",
    "BLL": "BALL",
    "ANTM": "ELV",
    "RE": "EG",
}
# Exclude spin-offs and mergers from the additional rename list.
EXTRA = {
    "FLT": "CPAY",
    "HCN": "WELL",
    "CBG": "CBRE",
    "LUK": "JEF",
    "TMK": "GL",
    "BHGE": "BKR",
    "JEC": "J",
}


def digest(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()


def zcsv(path, suffix):
    with zipfile.ZipFile(path) as z:
        return pd.read_csv(
            z.open(next(k for k in z.namelist() if k.endswith(suffix))), keep_default_na=False
        )


def ff(path):
    with zipfile.ZipFile(path) as z:
        lines = z.read(z.namelist()[0]).decode("latin1").splitlines()
        text = (
            next(s for s in lines if s.strip().startswith(","))
            + "\n"
            + "\n".join(s for s in lines if re.match(r"^\d{8},", s))
        )
    a = pd.read_csv(io.StringIO(text), index_col=0, skipinitialspace=True) / 100
    a.index = pd.to_datetime(a.index.astype(str))
    a.columns = a.columns.str.strip()
    return a


def prepare(raw, cache, out, *, new_vintage=False):
    if (out / "panel.npz").exists():
        raise FileExistsError("Use an empty panel directory")
    out.mkdir(parents=True, exist_ok=True)
    raw.mkdir(parents=True, exist_ok=True)
    expected = HERE / "datasets.json"
    lock = json.loads(expected.read_text()) if expected.exists() else {}
    inventory = {}
    for name, url in SOURCES.items():
        file = raw / name
        if not file.exists():
            payload = urlopen(Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=90).read()
            if not payload:
                raise ValueError(name)
            file.write_bytes(payload)
        h = digest(file)
        if (
            lock
            and h != lock[name]["sha256"]
            and (not new_vintage or name in ("nd.zip", "members.zip"))
        ):
            raise ValueError(
                "New data vintage, use original snapshot or register a separate study: " + name
            )
        inventory[name] = {"url": url, "sha256": h}
    funds = {}
    events = []
    for s in ETFS:
        x = json.loads((raw / (s + ".json")).read_bytes())["chart"]["result"][0]
        assert x["meta"]["symbol"] == s and x["meta"]["dataGranularity"] == "1d"
        b = pd.DataFrame(
            x["indicators"]["quote"][0], index=pd.to_datetime(x["timestamp"], unit="s").normalize()
        )
        b["adj_close"] = x["indicators"]["adjclose"][0]["adjclose"]
        assert (
            not b.index.has_duplicates
            and b.index.is_monotonic_increasing
            and (b[["open", "close", "adj_close"]] > 0).all().all()
        )
        funds[s] = b
        events.append(
            dict(
                symbol=s,
                first=b.index.min(),
                last=b.index.max(),
                dividends=len(x.get("events", {}).get("dividends", {})),
                splits=len(x.get("events", {}).get("splits", {})),
            )
        )
    dates = funds["SPY"].index
    f3, f5, mom = [ff(raw / (k + ".zip")) for k in FF]
    factors = f5.join(f3[["SMB", "HML"]].add_suffix("3")).join(mom).reindex(dates)
    assert factors.notna().all().all() and (factors.abs() < 1).all().all()
    factors.to_csv(out / "ff.csv")
    pd.DataFrame(events).to_csv(out / "etf_events.csv", index=False)
    sp = zcsv(raw / "members.zip", "Ticker Intervals.csv")
    nd = zcsv(raw / "nd.zip", "ticker_start_end.csv")
    ch = zcsv(raw / "members.zip", "/sp500_changes.csv")
    roster = json.loads((HERE.parent / "members27.json").read_text())

    def normalize(s, start):
        if s == "FLT" and start < "2000":
            return "FLT_OLD"
        return EXTRA.get(s, MAP.get(s, s))

    symbols = (
        sorted(
            (
                {
                    normalize(x.ticker, x.start_date)
                    for a in [sp, nd]
                    for x in a.itertuples()
                    if x.start_date < "2026" and (not x.end_date or x.end_date > "1999")
                }
                | set(roster)
                | set(EXTRA.values())
            )
            - set(ETFS)
        )
        + ETFS
    )
    pos = {x: i for i, x in enumerate(symbols)}
    shape = len(dates), len(symbols)

    def masks(a):
        v = np.zeros(shape, bool)
        for x in a.itertuples():
            if x.start_date >= "2026" or (x.end_date and x.end_date <= "1999"):
                continue
            k = normalize(x.ticker, x.start_date)
            v[
                dates.searchsorted(x.start_date) : dates.searchsorted(x.end_date or "2030-01-01"),
                pos[k],
            ] = True
        return v

    spm, ndm = masks(sp), masks(nd)
    v32 = np.zeros(shape, bool)
    for s, spans in roster.items():
        for w in spans:
            v32[
                dates.searchsorted(w["from"]) : dates.searchsorted(w["to"], side="right"),
                pos[MAP.get(s, s)],
            ] = True
    col = ["open", "high", "low", "close", "volume", "adj_close"]
    fields = {k: np.full(shape, np.nan) for k in col}

    def insert(df):
        i = dates.get_indexer(pd.to_datetime(df.date))
        j = df.symbol.map(pos).values
        ok = i >= 0
        i, j = i[ok], j[ok]
        if np.isfinite(fields["open"][i, j]).any() or len(np.unique(i * len(symbols) + j)) != len(i):
            raise ValueError("Duplicate symbol-day")
        for k in col:
            fields[k][i, j] = df[k].values[ok]

    pool = pa.array(symbols[: -len(ETFS)])
    cache.mkdir(parents=True, exist_ok=True)
    prices24.CACHE = cache
    for i, h in enumerate(prices24.DIGESTS):
        fp = prices24.source(i, h)
        inventory[fp.name] = {
            "url": prices24.URL + "/data/train-0000%d-of-00004.parquet" % i,
            "sha256": h,
        }
        for block in pq.ParquetFile(fp).iter_batches(batch_size=300000):
            good = pc.and_(
                pc.is_in(block.column("symbol"), value_set=pool),
                pc.greater_equal(block.column("date"), "1999-01-01"),
            )
            frame = block.filter(good).to_pandas()
            if len(frame):
                insert(frame)
    for s, b in funds.items():
        insert(b.assign(symbol=s, date=b.index))
    o, h, l, c, v, ac = fields.values()
    bad = ~(
        (np.minimum.reduce([o, l, h, c, ac]) > 0)
        & (v >= 0)
        & (h >= np.maximum(o, c))
        & (l <= np.minimum(o, c))
        & np.isfinite(o + h + l + c + v + ac)
    )
    invalid = bad & np.isfinite(c)
    # ETF benchmark open and close do not rely on highs and lows.
    bad[:, -len(ETFS) :] = ~np.isfinite(ac[:, -len(ETFS) :])
    # Keep the opening print separately. A later malformed high or low cannot veto a fill.
    openprint = np.where((o > 0) & (c > 0) & (ac > 0) & np.isfinite(o + c + ac), o * (ac / c), np.nan)
    for x in fields.values():
        x[bad] = np.nan
    for x in [o, h, l]:
        x *= ac / c
    valid = np.isfinite(ac)
    years = []
    for name, mask in [("SP", spm), ("NDX", ndm), ("V32", v32)]:
        for year in range(2000, 2026):
            ix = (dates.year == year) & ((dates < "2025-12-01") if year == 2025 else True)
            n = mask[ix].sum()
            if not n:
                continue
            years.append(
                dict(
                    universe=name,
                    year=year,
                    total=n,
                    quoted=(mask[ix] & valid[ix]).sum(),
                    bad=(mask[ix] & invalid[ix]).sum(),
                    coverage=(mask[ix] & valid[ix]).sum() / n,
                )
            )
    pd.DataFrame(years).to_csv(out / "coverage.csv", index=False)
    misses = []
    for j, s in enumerate(symbols):
        n = v32[:, j].sum()
        if not n or (v32[:, j] & valid[:, j]).sum() == n:
            continue
        e = ch[(ch.ticker == s) & (ch.action == "remove") & (ch.date >= "2018") & (ch.date < "2025")]
        k = pos[EXTRA.get(s, s)]
        misses.append(
            dict(
                symbol=s,
                expected=n,
                quoted=(v32[:, j] & valid[:, j]).sum(),
                reason=e.iloc[0].reason if len(e) else "partial",
                notes=e.iloc[0].note if len(e) else "",
                source=e.iloc[0].source if len(e) else "",
                mapped=EXTRA.get(s, ""),
                after=(v32[:, j] & valid[:, k]).sum(),
            )
        )
    pd.DataFrame(misses).to_csv(out / "exceptions.csv", index=False)
    gaps = []
    for j, s in enumerate(symbols):
        for name, mask in [("SP", spm), ("NDX", ndm)]:
            ix = mask[:, j] & (dates >= "2000") & (dates < "2025-12")
            if ix.any():
                gaps.append(
                    dict(
                        universe=name,
                        symbol=s,
                        eligible=ix.sum(),
                        missing=(ix & ~valid[:, j]).sum(),
                        invalid=(ix & invalid[:, j]).sum(),
                        largeMoves=(ix[1:] & (abs(ac[1:, j] / ac[:-1, j] - 1) > 0.5)).sum(),
                    )
                )
    pd.DataFrame(gaps).to_csv(out / "gaps.csv", index=False)
    (out / "datasets.json").write_text(json.dumps(inventory, indent=2))
    np.savez(
        out / "panel.npz",
        date=dates.to_numpy(),
        symbols=symbols,
        SP=spm,
        NDX=ndm,
        V32=v32,
        openprint=openprint,
        **fields
    )
    print("Prepared", shape, flush=True)


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description=__doc__)
    for n in ["raw", "cache", "out"]:
        parser.add_argument(n, type=Path)
    parser.add_argument(
        "--new-vintage",
        action="store_true",
        help="Record a different vintage of the ETF and factor feeds. Not a replication.",
    )
    args = parser.parse_args()
    if args.new_vintage:
        print("Separate research vintage. Do not label as V3.3 replication.")
    prepare(args.raw, args.cache, args.out, new_vintage=args.new_vintage)

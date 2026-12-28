"""Only read archived streams. Report actual values, compare to reviewed tolerances."""

from pathlib import Path
import json, sys, hashlib
import pandas as pd, numpy as np
from core import ROOT, near

sys.path.insert(0, str(ROOT.parent / "robust33"))
from analytics import sr, ann

p = Path(sys.argv[1])
daily = pd.read_parquet(p / "daily33.parquet")
trend = pd.read_parquet(p / "trend.parquet")
f = pd.concat([daily, trend])
f = f[(f.cost == "base") & (f.date <= "2025-11-28")]
c = pd.read_csv(p / "comparison.csv").set_index("model")
out = {}
for name in (
    "B",
    "ETFtrend",
    "Weekly200",
    "Band1",
    "Long_Band1",
    "Mix",
    "SPY",
    "QQQ",
    "M35",
):
    g = f[f.model == name]
    r = g["return"].values
    bills = f[f.model == ("Long_Bills" if name.startswith("Long_") else "Bills")]
    assert list(g.date) == list(bills.date)
    v = np.r_[1, np.cumprod(1 + r)]
    assert np.allclose(v[1:] * 1e5, g.nav, atol=0.001, rtol=1e-8)
    vals = [
        ann(r) * 100,
        max(1 - v / np.maximum.accumulate(v)) * 100,
        sr(r - bills["return"].values),
    ]
    ref = c.loc[name, ["CAGR", "DD", "Sharpe"]].astype(float).values
    assert np.allclose(vals, ref, atol=0.0001), (name, vals, ref)
    out[name] = dict(zip(["CAGR", "DD", "Sharpe"], vals))
    print(name, "%.2f %.2f %.3f" % tuple(vals))
print("HISTORICAL REPLAY in memory, no forward database")
for window in ("2008-10", "2020-03", "2022-06", "2023-11", "2015-06"):
    for model in ("Long_SPY", "Long_ETFtrend", "Long_Band1"):
        g = f[(f.model == model) & (f.date <= window + "-31")]
        w = g[g.date.str.startswith(window)]
        equity = g.iloc[-len(w) - 1].nav
        assert len(w) > 15
        for row in w.to_dict("records"):
            equity *= 1 + row["return"]
            assert abs(equity - row["nav"]) < 0.01
        print(window, model, len(w), "sessions verified")
if "--export" in sys.argv:
    (ROOT / "references.json").write_text(json.dumps(out, indent=2) + "\n")

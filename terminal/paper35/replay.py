"""Reconcile isolated stress windows to separately archived buy/hold marks.
All amounts are historical adjusted units. Never create an OHLC bar from a return.
"""

import pandas as pd
from pathlib import Path
import sys

p = Path(sys.argv[1])


def stream(path):
    f = pd.read_parquet(p / (path + ".parquet"))
    return f[(f.cost == "base") & f.model.str.startswith("Long_")].copy()


daily = stream("daily33")
trades = pd.concat([stream("trades33"), stream("trend_fills")])
trades["fill"] = pd.to_datetime(trades["fill"]).dt.strftime("%Y-%m-%d")


def daily_path(name, source=daily):
    return source[source.model == name].set_index("date")


marks = {}
for k in ("SPY", "QQQ"):
    g = daily_path("Long_" + k)
    t = (
        trades[trades.model == "Long_" + k]
        .groupby("fill")
        .quantity.sum()
        .reindex(g.index, fill_value=0)
        .cumsum()
    )
    marks[k] = g.nav * g.exposure / t
rf = daily_path("Long_Bills")["return"]
for name, source in [("Long_ETFtrend", daily), ("Long_Band1", stream("trend"))]:
    g = daily_path(name, source)
    f = trades[trades.model == name]
    for window in ("2008-10", "2020-03", "2022-06", "2023-11", "2015-06"):
        w = g[g.index.str.startswith(window)]
        prior = g.iloc[g.index.get_loc(w.index[0]) - 1]
        shares = f[f["fill"] < w.index[0]].groupby("symbol").quantity.sum().to_dict()
        cash = prior.nav * (1 - prior.exposure)
        worst = 0
        count = 0
        costs = prior.costs
        for day, r in w.iterrows():
            interest = cash * rf.at[day]
            fees = 0
            for a in f[f["fill"] == day].itertuples():
                assert str(a.signal)[:10] < day
                shares[a.symbol] = shares.get(a.symbol, 0) + a.quantity
                cash -= a.quantity * a.adjOpen + a.fee
                fees += a.fee
                count += 1
            cash += interest
            equity = cash + sum(q * marks[k].at[day] for k, q in shares.items())
            worst = max(worst, abs(equity - r.nav))
            assert (
                cash >= -0.001
                and min(shares.values()) >= -1e-7
                and abs(fees - (r.costs - costs)) < 0.001
            )
            costs = r.costs
        print(window, name, len(w), count, "max USD error", round(worst, 6))
        assert worst < 0.05

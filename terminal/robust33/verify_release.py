"""Audit the exported V3.3 ledgers offline, with no quote provider or network."""

from pathlib import Path
import sys
import numpy as np
import pandas as pd


def verify(root):
    keys = ["model", "cost"]
    runs = pd.read_csv(root / "all_runs.csv").set_index(keys)
    attempts = pd.read_csv(root / "attempts.csv").set_index(keys)
    assert runs.index.is_unique and attempts.index.equals(runs.index)
    data = pd.read_csv(
        root / "daily.csv.gz",
        usecols=keys + ["date", "nav", "return", "exposure", "dd", "costs", "cashInterest"],
    )
    assert not data.duplicated(keys + ["date"]).any()
    sleeves = pd.read_csv(root / "martin.csv").set_index(keys)
    verified_sleeves = 0
    n = 0
    for key, g in data.groupby(keys, sort=False):
        if key[0].startswith("Sleeve_"):
            row = sleeves.loc[(key[0].removeprefix("Sleeve_"), key[1])]
            nav = g.nav.to_numpy()
            assert g.date.is_monotonic_increasing and (nav > 0).all()
            np.testing.assert_allclose(nav / np.r_[1e5, nav[:-1]] - 1, g["return"], atol=1e-10)
            assert abs(100 * ((nav[-1] / 1e5) ** (252 / len(nav)) - 1) - row.CAGR) < 1e-6
            verified_sleeves += 1
            continue
        row = runs.loc[key]
        assert (
            g.date.is_monotonic_increasing
            and len(g) == row.days
            and g.date.iloc[0] == row.start
            and g.date.iloc[-1] == row.end
        )
        nav = g.nav.to_numpy()
        assert (nav > 0).all() and g.exposure.between(0, 1).all()
        np.testing.assert_allclose(nav / np.r_[1e5, nav[:-1]] - 1, g["return"], atol=1e-10)
        dd = 1 - nav / np.maximum.accumulate(np.maximum(1e5, nav))
        np.testing.assert_allclose(dd, g.dd, atol=1e-10)
        np.testing.assert_allclose(
            [
                nav[-1],
                100 * ((nav[-1] / 1e5) ** (252 / len(nav)) - 1),
                dd.max() * 100,
                g.costs.iloc[-1],
                g.cashInterest.iloc[-1],
            ],
            [row.final, row.CAGR, row.DD, row.fees, row.cashIncome],
            atol=1e-7,
            rtol=1e-8,
        )
        n += 1
    assert verified_sleeves == len(sleeves)
    assert n == len(runs)
    pieces = []
    for g in pd.read_csv(root / "trades.csv.gz", chunksize=150000):
        assert (g.signal < g.fill).all() and (g.fee >= 0).all() and (g.adjOpen > 0).all()
        pieces.append(g.groupby(keys).agg(orders=("fee", "size"), fees=("fee", "sum")))
    fills = pd.concat(pieces).groupby(level=[0, 1]).sum()
    assert fills.index.isin(runs.index).all()
    np.testing.assert_allclose(
        fills.reindex(runs.index, fill_value=0), runs[["orders", "fees"]], rtol=1e-8, atol=1e-7
    )
    cmp = pd.read_csv(root / "comparison.csv").set_index("model")
    for name in pd.read_csv(root / "matches.csv").model:
        for mode in [
            "constant_Mix",
            "prior_Mix",
            "vol_Mix",
            "beta_Mix",
            "vol_SPY",
            "vol_QQQ",
            "beta_SPY",
            "beta_QQQ",
        ]:
            col = mode.replace("beta_", "betaSpread_") if mode in ("beta_SPY", "beta_QQQ") else mode
            assert (
                abs(
                    cmp.loc[name, "CAGR"]
                    - cmp.loc["Match_" + name + "_" + mode, "CAGR"]
                    - cmp.loc[name, col]
                )
                < 1e-6
            )
    print(
        "PASS",
        n,
        "paths +",
        verified_sleeves,
        "sleeves,",
        len(data),
        "daily records,",
        int(fills.orders.sum()),
        "fills and 120 matched spreads",
    )


if __name__ == "__main__":
    verify(Path(sys.argv[1]))

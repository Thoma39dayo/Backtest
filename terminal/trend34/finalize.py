"""Consolidate the predeclared family and extend ETF controls using December alone."""

from study import *


def extend(D, out):
    sel = D.old[(D.old.cost == "base") & D.old.model.str.startswith("Long_")]
    f = D.fills[(D.fills.cost == "base") & D.fills.model.isin(sel.model)]
    q0 = f.groupby(["model", "symbol"]).quantity.sum().unstack().fillna(0)
    dates = D.window("2025-12-01", "2025-12-31")
    t = dates[0] - 1
    m = D.c[t] / D.c[t - 126] - 1
    weights = {
        "ETFtrend": 0.5 * D.trend[t],
        "Absolute": 0.5 * (m > 0),
        "Dual": np.eye(2)[np.argmax(m)] * int(m.max() > 0),
    }
    extra = []
    for name, g in sel.groupby("model"):
        last = g.iloc[-1]
        q = q0.loc[name, D.names].values if name in q0.index else np.zeros(2)
        cash = last.nav - q @ D.c[t]
        assert abs(cash - last.nav * (1 - last.exposure)) < 0.001
        for i in dates:
            interest = cash * D.rf[i]
            w = weights.get(name[5:])
            if w is not None and i == dates[0]:
                cur = q * D.o[i]
                target = (cash + cur.sum()) * w
                sales = np.maximum(cur - target, 0)
                buys = np.maximum(target - cur, 0)
                cash += sales.sum() * 0.9995
                buys *= min(1, max(cash, 0) / max(buys.sum() * 1.0005, 1e-12))
                cash -= buys.sum() * 1.0005
                q = (cur + buys - sales) / D.o[i]
            cash += interest
            assert cash > -0.0001
            extra.append(dict(model=name, date=str(D.d[i].date()), nav=cash + q @ D.c[i]))
    n = pd.read_parquet(out / "trend.parquet")
    a = pd.concat(
        [sel, pd.DataFrame(extra), n[n.model.str.startswith("Long_") & (n.cost == "base")]],
        ignore_index=True,
    )
    stats = []
    cycles = []
    for k, g in a.groupby("model"):
        v = g.nav.values
        w = D.window("2000", "2025-12-31")
        assert np.array_equal(g.date.values, D.d[w].strftime("%Y-%m-%d").values)
        r = v / np.r_[100000, v[:-1]] - 1
        stats.append(
            dict(
                model=k,
                end=g.date.iloc[-1],
                December=total(r[-len(dates) :]) * 100,
                **performance(r, D.rf[w], D.d[w], {})
            )
        )
        for start, end in [
            ("2000", "2002"),
            ("2007", "2009"),
            ("2010", "2018"),
            ("2000", "2018"),
            ("2019", "2025"),
        ]:
            ix = (D.d[w].year >= int(start)) & (D.d[w].year <= int(end))
            cycles.append(
                dict(model=k, start=start, end=end, **performance(r[ix], D.rf[w][ix], D.d[w][ix], {}))
            )
    save(stats, out / "through_december.csv")
    save(cycles, out / "cycles.csv")
    save(extra, out / "december_controls.csv")


def main(raw, old, out):
    D = ETFs(raw, out)
    extend(D, out)
    for label in ["costs", "walk", "bootstrap", "regressions", "audit", "summary"]:
        x = pd.concat(
            [pd.read_csv(out / (k + "_" + label + ".csv")) for k in ["trend", "portfolio"]],
            ignore_index=True,
        )
        if label != "summary":
            save(x, out / (label + ".csv"))
    fresh = x.group != "control"
    assert fresh.sum() == 23
    x.loc[fresh, "holm"] = holm(x.loc[fresh, "alphaP"].values)
    x["shortlist"] = x.shortlist.eq(True)
    x["meets2"] = (x.CAGR >= 15) & (x.DD <= 20)
    x["qualifies"] = (
        fresh
        & x.meets2
        & (x.Sharpe >= 1)
        & (x.double > 0)
        & (x.delay > 0)
        & (x.vol_Mix > 0)
        & (x.alpha > 0)
        & (x.holm < 0.05)
    )
    save(x, out / "summary.csv")
    keep = "model group start end CAGR DD Sharpe Sortino Calmar double delay utilization deltaTrend deltaB deltaSR alpha alphaP holm vol_Mix beta_Mix prior_Mix constant_Mix vol_SPY vol_QQQ betaSpread_SPY betaSpread_QQQ whipsaws whipsawSum bullCapture crashDay missedRebound shortlist meets2 qualifies".split()
    save(x[keep].sort_values(["start", "group", "model"]), out / "comparison.csv")
    print(
        x[x.shortlist | x.meets2][["model", "CAGR", "DD", "Sharpe", "holm", "vol_Mix"]]
        .round(4)
        .to_string(index=False)
    )
    hashes = {
        p.name: sha(p)
        for p in [
            old / "comparison.csv",
            old / "daily.csv.gz",
            old / "trades.csv.gz",
            base / "datasets.json",
            base / "engine.py",
            base / "analytics.py",
            HERE / "protocol.json",
            raw / "marks.parquet",
            *raw.glob("*.zip"),
            *raw.glob("*.json"),
        ]
    }
    (out / "inputs.json").write_text(json.dumps(hashes, indent=2))


if __name__ == "__main__":
    main(*map(Path, sys.argv[1:]))

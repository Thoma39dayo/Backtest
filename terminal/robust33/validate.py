"""Separate evaluation phase. Reads only completed backtests, never writes strategy parameters."""

from models import *
import sys


def dump(rows, name):
    pd.DataFrame(rows).to_csv(out / (name + ".csv"), index=False, float_format="%.10g")


def M(D, ix, plan):
    return run(D, ix, plan)["a"][:, 1]


def loadseries(out):
    s = {}
    log = []
    for chunk in pd.read_csv(
        out / "daily.csv.gz",
        chunksize=150000,
        usecols=["model", "cost", "date", "return", "exposure", "nav", "dd"],
    ):
        for k, p in chunk.groupby(["model", "cost"], sort=False):
            if k[1] in ("base", "double"):
                s.setdefault(k, []).append(p[["return", "exposure"]].to_numpy())
    return {k: np.vstack(v) for k, v in s.items()}


def stable(D, ix, series):
    base = momentum(D, ix)
    fixed = series["Match_M35_constant_Mix", "base"][:, 0]
    e = series["M35", "base"][:, 0]
    names = sorted(set().union(*[set(m) for m in base.values()]))
    r = []

    def add(k, item, book):
        a = M(D, ix, scaled(book, 0.35))
        r.append(
            dict(
                kind=k,
                omitted=item,
                cagr=100 * ann(a),
                dd=100
                * max(
                    1
                    - np.exp(
                        np.cumsum(np.log1p(a))
                        - np.maximum.accumulate(np.maximum(0, np.cumsum(np.log1p(a))))
                    )
                ),
                spread=100 * (ann(a) - ann(fixed)),
            )
        )

    for j in names:
        add("symbol", D.names[j], momentum(D, ix, omit={j}))
    for j in D.sectors:
        add("sector", D.names[j], momentum(D, ix, drop=j))
    b = run(D, ix, scaled(base, 0.35))
    top = sorted([x for x in b["closed"] if x[0] > 0], reverse=True)
    for n in (1, 3, 5):
        skip = set()
        for _, _, j, t in top:
            skip.add((t - 1, j))
            if len(skip) >= n:
                break
        add(
            "winningEntry",
            "|".join(D.names[j] + "/" + str(D.d[t].date()) for t, j in sorted(skip)),
            momentum(D, ix, skip=skip),
        )
    dump(r, "omissions")
    days = D.d[ix]
    yearly = []
    for k in selected:
        a = series[k, "base"][:, 0]
        ref = (
            series["Match_" + k + "_constant_Mix", "base"][:, 0]
            if ("Match_" + k + "_constant_Mix", "base") in series
            else series["Mix", "base"][:, 0]
        )
        for y in sorted(set(days.year)):
            take = days.year != y
            yearly.append(
                dict(
                    model=k,
                    removed=y,
                    cagr=ann(a[take]) * 100,
                    spread=100 * (ann(a[take]) - ann(ref[take])),
                    yearSpread=100 * (total(a[~take]) - total(ref[~take])),
                )
            )
    dump(yearly, "by_year")


def walk(D, ix, series):
    base = momentum(D, ix)
    fund = independent(D, ix)
    plans = {"M35": scaled(base, 0.35), "M65": scaled(base, 0.65), "ETFtrend": fund["ETFtrend"]}
    # Fixed combinations: signals reconstructed from the recorded target budgets.
    for k in ("B", "D"):
        current = [{}] * 4
        plan = {}
        for t in sorted(set(base) | set(fund["Revert"])):
            if t not in base and k == "B":
                continue
            m = defaultdict(float)
            for i, p in enumerate([fund["ETFtrend"], base, fund["Sector"], fund["Revert"]]):
                if t in p:
                    current[i] = p[t]
                for j, w in current[i].items():
                    if j >= D.sy or D.univ["SP"][t, j]:
                        m[j] += cfg["portfolios"][k][i] * w
            plan[t] = {j: w for j, w in m.items() if w > 0}
        plans[k] = plan
    rows = []
    paths = []
    d = D.d[ix]
    rf = D.rf[ix]
    for k, v in plans.items():
        if not np.allclose(M(D, ix, v), series[k, "base"][:, 0], atol=1e-11):
            raise ArithmeticError(k)
    for method in ["rolling", "expanding"]:
        for y in range(2022, 2026):
            test = ix[d.year == y]
            mask = np.flatnonzero((d.year < y) & (d.year >= (y - 3 if method == "rolling" else 2019)))[
                :-21
            ]
            scores = {k: sr((series[k, "double"][:, 0] - rf)[mask]) for k in plans}
            k = max(scores, key=scores.get)
            p = {t: m for t, m in plans[k].items() if test[0] - 1 <= t < test[-1]}
            for cost, scale in [("base", 1), ("double", 2)]:
                a = run(D, test, p, scale, trace=True)
                r = a["a"][:, 1]
                rows.append(
                    dict(
                        method=method,
                        year=y,
                        cost=cost,
                        fitStart=d[mask[0]],
                        fitEnd=d[mask[-1]],
                        chosen=k,
                        periodReturn=100 * total(r),
                        spy=100 * total(series["SPY", cost][d.year == y, 0]),
                        qqq=100 * total(series["QQQ", cost][d.year == y, 0]),
                        **scores
                    )
                )
                paths.extend((method, y, cost, k, D.d[t], v[0], v[1]) for t, v in zip(test, a["a"]))
    dump(rows, "walk")
    dump(
        pd.DataFrame(paths, columns=["method", "year", "cost", "model", "date", "nav", "return"]),
        "walk_daily",
    )


def legacy(D, series, ledger):
    w = D.window("2021", "2024-12-31")
    ix = D.window()
    m = pd.read_csv(ledger / "daily.csv")
    days = D.d[w]
    old = m[(m.id == "Momentum") & (m.bps == 5)]
    e = old.equity.values
    v = e / np.r_[100000, e[:-1]] - 1
    ref = old.matched.values
    ref = ref / np.r_[100000, ref[:-1]] - 1
    rr = {}
    rows = []
    daily = []
    tr = []
    for name in ("SPY", "QQQ", "Mix"):
        js = {"SPY": [D.spy], "QQQ": [D.qqq], "Mix": [D.spy, D.qqq]}[name]
        for kind in ["passive", "vol", "beta"] + (["prior"] if name == "Mix" else []):
            if kind == "passive":
                plan = {t: {j: 1 / len(js) for j in js} for t in D.events(w, "annual")}
            else:
                a = (
                    old.invested.to_numpy() / 100
                    if kind == "prior"
                    else risk_targets(v, rr[name], D.rf[w], kind)
                )
                plan = {
                    t: {j: weight / len(js) for j in js}
                    for t, weight in zip(w - 1, np.r_[0.35, a[:-1]])
                }
            res = run(D, w, plan, cash_rate=False, trace=True, impact=False)
            r = res["a"][:, 1]
            if kind == "passive":
                rr[name] = r
            rows.append(
                dict(
                    model=name,
                    match=kind,
                    avg=100 * res["a"][:, 2].mean(),
                    CAGR=100 * ann(r),
                    spread=100 * (ann(v) - ann(r)),
                    vol=r.std() * SQ * 100,
                )
            )
            daily.extend((name, kind, D.d[t], a[0], a[1], a[2]) for t, a in zip(w, res["a"]))
            tr.extend(
                (name, kind, D.d[t], D.d[b], D.names[j], q, px, fee)
                for t, b, j, q, px, fee, *other in res["fills"]
            )
    dump(
        pd.DataFrame(daily, columns=["fund", "match", "date", "nav", "return", "exposure"]),
        "legacy_bench_daily",
    )
    dump(
        pd.DataFrame(
            tr, columns=["fund", "match", "signal", "fill", "symbol", "quantity", "price", "fee"]
        ),
        "legacy_bench_orders",
    )
    reg = regress(v, D.ff.iloc[w], rr["SPY"], rr["QQQ"])
    dump([dict(regression=k, **a) for k, a in reg.items()], "legacy_alpha")
    rows.append(
        dict(
            model="Mix",
            match="v32_constant",
            CAGR=100 * ann(ref),
            spread=100 * (ann(v) - ann(ref)),
            vol=ref.std() * SQ * 100,
        )
    )
    dump(rows, "legacy_matches")
    res = []
    for y in days.year.unique():
        take = days.year != y
        reg = regress(v[take], D.ff.iloc[w[take]], rr["SPY"][take], rr["QQQ"][take])["FF5Mom"]
        res.append(dict(year=y, excess=100 * (ann(v[take]) - ann(ref[take])), **reg))
    dump(res, "legacy_year")
    # Sector attribution to historically correlated ETFs, not issuer sector claims.
    sel = pd.read_csv(ledger / "trades.csv")
    q = sel[(sel.id == "Momentum") & (sel.bps == 5)].copy()
    q["proxy"] = [
        D.names[j] if j >= 0 else "unknown"
        for j in [D.peers(D.d.get_loc(t))[D.names.index(s)] for t, s in zip(q.signalDate, q.symbol)]
    ]
    q["year"] = q.entryDate.str[:4]
    dump(
        q.groupby(["year", "proxy"]).agg(pnl=("pnl", "sum"), n=("symbol", "size")).reset_index(),
        "legacy_sector",
    )
    dump(
        [dict(model="V32", **performance(v, D.rf[w], days, {k: rr[k] for k in ["SPY", "QQQ"]}))],
        "legacy_rf",
    )


def risk(D, ix, series):
    rf = D.rf[ix]
    days = D.d[ix]
    tab = pd.read_csv(out / "comparison.csv")
    ids = tab[
        (tab.days == len(ix))
        & ~tab.model.str.startswith("Match_")
        & ~tab.model.isin(["SPY", "QQQ", "Mix", "Bills"])
    ].model.tolist()
    x = np.column_stack([series[k, "base"][:, 0] - rf for k in ids])
    sigma = np.std([sr(a) / SQ for a in x.T], ddof=1)
    p = pbo(x)
    info = []
    paths = []
    rolls = []
    state = []
    env = pd.read_csv(out / "environment.csv")
    spy = series["SPY", "base"][:, 0]
    qqq = series["QQQ", "base"][:, 0]
    wealth = np.cumprod(1 + spy)
    refhigh = np.maximum.accumulate(wealth)
    trough = 1 - wealth / refhigh
    # Evaluation only. A rebound is a subsequent gain over 5% following a 10% drawdown.
    rebound = (pd.Series(trough).shift(21).values >= 0.1) & (
        pd.Series(wealth).pct_change(21).values >= 0.05
    )
    stress = []
    for k in ids:
        a = series[k, "base"]
        r = a[:, 0]
        for s in ("bull", "mixed", "bear"):
            m = D.regime[ix - 1] == s
            state.append(
                dict(
                    model=k,
                    regime=s,
                    n=m.sum(),
                    meanBp=1e4 * np.mean(r[m]),
                    relativeBp=1e4 * np.mean((r - spy)[m]),
                    Sharpe=sr((r - rf)[m]),
                )
            )
        if k not in selected:
            continue
        match = "Match_" + k + "_constant_Mix"
        ref = match if (match, "base") in series else "Mix"
        b = series[ref, "base"][:, 0]
        c, z, dd = paired(r, b)
        paths.extend((k, i, y, h, g) for i, (y, h, g) in enumerate(zip(c, z, dd)))
        info.append(
            dict(
                model=k,
                benchmark=ref,
                cagr05=np.quantile(c, 0.05),
                cagr95=np.quantile(c, 0.95),
                diff025=np.quantile(z, 0.025),
                diff975=np.quantile(z, 0.975),
                probLoss=np.mean(c < 0),
                DD95=np.quantile(dd, 0.95),
                probDD20=np.mean(dd > 20),
                DSR=dsr(r - rf, len(ids), sigma),
                family=len(ids),
                PBO=p,
            )
        )
        rr = pd.Series(r)
        m = pd.Series(spy)
        beta = rr.rolling(63).cov(m) / m.rolling(63).var()

        def moving(n):
            return np.expm1(np.log1p(rr).rolling(n).sum() * 252 / n) * 100

        t = pd.Series(r - rf)
        rs = t.rolling(252).mean() / t.rolling(252).std() * SQ
        rolls.append(
            pd.DataFrame(
                dict(
                    date=days, model=k, beta63=beta, cagr12=moving(252), cagr36=moving(756), sharpe12=rs
                )
            )
        )
        if k in cfg["dynamic"] + ["M100", "M35", "sectorCap", "clusterCap"]:
            target = series["M100", "base"][:, 0]
            r21 = np.expm1(np.log1p(rr).rolling(21).sum().values)
            starts = [i for i in np.flatnonzero(rebound) if i >= 21 and not rebound[i - 1 : i].any()]
            defensive = []
            missed = []
            for t in D.events(ix):
                i = t - ix[0] + 1
                if i + 21 > len(ix):
                    continue
                if a[i, 1] < 0.8:
                    defensive.append(total(target[i : i + 21]) > total(r[i : i + 21]))
                    missed.append(100 * (total(target[i : i + 21]) - total(r[i : i + 21])))
            stress.append(
                dict(
                    model=k,
                    defensive=len(defensive),
                    falseSignals=sum(defensive),
                    avgOpportunityCost=np.mean(missed) if missed else None,
                    rebounds=len(starts),
                    avgRebound=100 * np.mean(r21[starts]) if starts else None,
                    avgMissed=(
                        100 * np.mean([total(target[i - 20 : i + 1]) - r21[i] for i in starts])
                        if starts
                        else None
                    ),
                )
            )
    dump(info, "validation")
    dump(pd.DataFrame(paths, columns=["model", "seedIndex", "CAGR", "spread", "DD"]), "montecarlo")
    dump(pd.concat(rolls), "rolling")
    dump(state, "regimes")
    dump(stress, "protection")
    damage = []
    for k in ["M35", "M100", "Revert", "Dip", "ETFtrend", "Sector", "B", "D"]:
        a = series[k, "base"][:, 0]
        for label, mask in [
            ("Mom bottom 5%", D.ff.Mom.values[ix] < np.quantile(D.ff.Mom.values[ix], 0.05)),
            ("market down 2%", spy < -0.02),
            ("rebound end", rebound),
            ("SPY recovery", np.r_[0, trough[:-1]] >= 0.1),
        ]:
            damage.append(
                dict(
                    model=k,
                    condition=label,
                    n=mask.sum(),
                    meanBp=10000 * np.mean(a[mask]),
                    spyBp=10000 * np.mean(spy[mask]),
                )
            )
    dump(damage, "crash")


if __name__ == "__main__":
    D = Data(sys.argv[1])
    ix = D.window()
    out = Path(sys.argv[3])
    series = loadseries(out)
    selected = [
        "M35",
        "M65",
        "M100",
        "Top8",
        "NDX35",
        "NDX100",
        "Blend",
        "ETFtrend",
        "Sector",
        "Revert",
        "Dip",
        "B",
        "C",
        "D",
        "E",
        "F",
        "sectorCap",
        "clusterCap",
    ] + cfg["dynamic"]
    legacy(D, series, Path(sys.argv[2]))
    print("legacy complete", flush=True)
    walk(D, ix, series)
    print("walk complete", flush=True)
    risk(D, ix, series)
    print("risk complete", flush=True)
    stable(D, ix, series)
    print("sensitivity complete", flush=True)

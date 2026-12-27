from models import *
import sys, shutil, time


def write(df, name):
    df.to_csv(out / (name + ".csv"), index=False, float_format="%.10g")


def makefile(name, header):
    handle = gzip.open(out / (name + ".csv.gz"), "wt", compresslevel=2, encoding="utf-8", newline="")
    writer = csv.writer(handle)
    writer.writerow(header.split())
    return handle, writer


def init(path, dest):
    global D, out, ix, dates, dayfile, tradefile, sectfile, days, trades, sect, summary, series, regressions, store, attempts
    out = Path(dest)
    out.mkdir(parents=True)
    D = Data(path)
    ix = D.window()
    dates = D.d.strftime("%Y-%m-%d").tolist()
    for f in Path(path).glob("*.csv"):
        shutil.copy(f, out / f.name)
    dayfile, days = makefile(
        "daily",
        "model cost date nav return exposure dd costs cashInterest traded topWeight sectorWeight",
    )
    tradefile, trades = makefile(
        "trades", "model cost signal fill symbol quantity adjOpen fee realized reason"
    )
    sectfile, sect = makefile("exposures", "model cost date proxy weight")
    summary = []
    series = {}
    store = {}
    regressions = []
    attempts = []


def emit(k, s, r, w, detail=True):
    a = r["a"]
    v = a[:, 1]
    ff = D.ff.iloc[w]
    rf = ff.RF.values
    bench = {
        b: series[(("Long_" if k.startswith("Long_") else "") + b, s)][:, 1]
        for b in ["SPY", "QQQ"]
        if (("Long_" if k.startswith("Long_") else "") + b, s) in series
    }
    if k.startswith("Bridge_"):
        bench = {}
    if any(len(b) != len(w) for b in bench.values()):
        raise ValueError("Non-aligned comparison")
    d = performance(v, rf, D.d[w], bench)
    d.update(
        model=k,
        cost=s,
        start=dates[w[0]],
        end=dates[w[-1]],
        days=len(w),
        final=a[-1, 0],
        utilization=100 * a[:, 2].mean(),
        cash=100 * (1 - a[:, 2].mean()),
        cashIncome=a[-1, 5],
        fees=a[-1, 4],
        grossPnL=a[-1, 0] - 1e5 + a[-1, 4] - a[-1, 5],
        turnover=252 * a[-1, 6] / a[:, 0].sum(),
        largest=100 * max(a[:, 7]),
        sectorMax=100 * max(a[:, 8]),
        stale=r["stale"],
        unrealized=r["unreal"],
        orders=len(r["fills"]),
    )
    pnl = np.array([x[0] for x in r["closed"]])
    win = pnl[pnl > 0]
    loss = pnl[pnl < 0]
    if len(pnl):
        d.update(
            closed=len(pnl),
            winRate=100 * len(win) / len(pnl),
            PF=ratio(win.sum(), -loss.sum()),
            ev=pnl.mean(),
            avgWin=win.mean() if len(win) else None,
            avgLoss=loss.mean() if len(loss) else None,
            hold=np.mean([x[1] for x in r["closed"]]),
            top5=sum(sorted(win)[-5:]),
            bottom5=sum(sorted(loss)[:5]),
        )
    if s == "base" and len(bench) == 2 and detail:
        regs = regress(v, ff, bench["SPY"], bench["QQQ"])
        for name, z in regs.items():
            regressions.append(dict(model=k, regression=name, **z))
        d.update(alpha=regs["FF5Mom"]["alpha"], alphaP=regs["FF5Mom"]["p"])
    summary.append(d)
    days.writerows((k, s, dates[t], *row) for t, row in zip(w, a.round(11)))
    trades.writerows((k, s, dates[t], dates[b], D.names[j], *a) for t, b, j, *a in r["fills"])
    sect.writerows(
        (k, s, dates[t], D.names[g] if g >= 0 else "Unclassified", v) for t, g, v in r["groups"]
    )


def simulate(
    k,
    plan,
    w=None,
    u="SP",
    scenarios=True,
    policy=None,
    cash=True,
    full=False,
    impact=True,
    detail=True,
):
    if w is None:
        w = ix
    store[k] = (plan, w, u, policy, cash, full, impact)
    for s, sc, delayed in [
        ("base", 1, 0),
        ("free", 0, 0),
        ("double", 2, 0),
        ("triple", 3, 0),
        ("delay", 1, 1),
    ][: 5 if scenarios else 1]:
        attempts.append((k, s, u, len(plan), len(w)))
        a = run(D, w, plan, sc, delayed, u, cash, True, policy, full, impact)
        series[k, s] = a["a"]
        emit(k, s, a, w, detail)


def benchmarks(k, w=None):
    if w is None:
        w = ix
    a = series[k, "base"]
    sf = D.rf[w]
    t0 = w[0] - 1
    records = {}
    for ctrl in ["Mix", "SPY", "QQQ"]:
        b = series[ctrl, "base"][:, 1]
        js = {"SPY": [D.spy], "QQQ": [D.qqq], "Mix": [D.spy, D.qqq]}[ctrl]
        kinds = ["vol", "beta"]
        if ctrl == "Mix":
            kinds += ["prior", "constant"]
        for kind in kinds:
            z = risk_targets(a[:, 1], b, sf, kind) if kind in ("vol", "beta") else a[:, 2]
            if kind == "constant":
                value = a[:, 2].mean()
                make = lambda v: {t: {j: v / len(js) for j in js} for t in D.events(w, "annual")}
                lo, hi = 0.0, 1.0
                for _ in range(16):
                    mid = (lo + hi) / 2
                    if run(D, w, make(mid))["a"][:, 2].mean() < value:
                        lo = mid
                    else:
                        hi = mid
                plan = make((lo + hi) / 2)
            else:
                plan = {
                    t: {j: v / len(js) for j in js} for t, v in zip([t0, *w[:-1]], np.r_[0.35, z[:-1]])
                }
            label = "Match_" + k + "_" + kind + "_" + ctrl
            simulate(label, plan, w, scenarios=False, detail=False)
            q = series[label, "base"]
            records[kind + "_" + ctrl] = 100 * (ann(a[:, 1]) - ann(q[:, 1]))
    return dict(model=k, **records)


def other_runs():
    for k, w in [("Long_", D.window("2000-01-01", "2025-11-30"))]:
        for name, plan in list(independent(D, w, long=True).items())[:2]:
            for sc, c, de in [
                ("base", 1, 0),
                ("free", 0, 0),
                ("double", 2, 0),
                ("triple", 3, 0),
                ("delay", 1, 1),
            ]:
                series[k + name, sc] = run(D, w, plan, c, de)["a"]
        for name, plan in independent(D, w, long=True).items():
            simulate(k + name, plan, w)
    # Source-frozen 2021–24, independent of the V3.3 execution changes.
    old = Path(sys.argv[2])
    d = pd.read_csv(old / "daily.csv")
    m = pd.read_csv(old / "rows.csv")
    d = d[d.id.isin(["P", "N8", "Momentum", "S", "Original"])]
    write(d, "legacy_daily")
    write(m[m.id.isin(["P", "N8", "Momentum", "S", "Original"])], "legacy")
    write(
        pd.read_csv(old / "trades.csv").query("id in ['P','N8','Momentum','Original']"), "legacy_trades"
    )
    w = D.window("2021", "2024-12-31")
    p = d[(d.id == "P") & (d.bps == 5)].equity.to_numpy()
    assert np.all(d[(d.id == "P") & (d.bps == 5)].date.values == np.array(dates)[w])
    for name, universe, full, cash, impact, lag in [
        ("V32replay", "V32", True, False, False, 0),
        ("Linked", "SP", True, False, False, 0),
        ("NetOnly", "SP", False, False, False, 0),
        ("PlusCarry", "SP", False, True, False, 0),
        ("Modern", "SP", False, True, True, 0),
        ("Wait21", "SP", False, True, True, 21),
        ("Wait63", "SP", False, True, True, 63),
    ]:
        plan = scaled(momentum(D, w, universe, lag=lag), 0.35)
        simulate("Bridge_" + name, plan, w, universe, cash=cash, impact=impact, full=full, detail=False)
    e = d[(d.id == "Momentum") & (d.bps == 5)].equity.to_numpy()
    error = max(abs(e - series["Bridge_V32replay", "base"][:, 0]))
    print("legacy max deviation", error, flush=True)
    if error > 0.001:
        raise ArithmeticError("V32 replication")
    bp = {t: m for t, m in store["B"][0].items() if w[0] - 1 <= t < w[-1]}
    martin = []
    pr = p / np.r_[100000, p[:-1]] - 1
    # Annual earmarked sleeves. Reconstruct P weights and paid fees from the original order ledger.
    for s, bps, sc in [("base", 5, 1), ("double", 10, 2)]:
        pv = d[(d.id == "P") & (d.bps == bps)].equity.to_numpy()
        pr = pv / np.r_[100000, pv[:-1]] - 1
        br = run(D, w, bp, sc)["a"][:, 1]
        rf = D.rf[w]
        for k, x, y in [("P", pr, pr), ("B", br, br), ("B90Cash", br, rf), ("B90P", br, pr)]:
            a, b = 90000, 10000
            r = []
            for i, t in enumerate(w):
                eq = a + b
                if D.d[t].year != D.d[t - 1].year:
                    a, b = 0.9 * eq, 0.1 * eq
                a *= 1 + x[i]
                b *= 1 + y[i]
                r.append((a + b) / eq - 1)
            r = np.array(r)
            martin.append(dict(model=k, cost=s, corrP_B=corr(br, pr), **performance(r, rf, D.d[w], {})))
            days.writerows(
                ("Sleeve_" + k, s, dates[t], nav, ret, *([""] * 7))
                for t, nav, ret in zip(w, 1e5 * np.cumprod(1 + r), r)
            )
    write(pd.DataFrame(martin), "martin")


def pool(base, strategies, diag):
    # At each sleeve signal, recompute all target notionals at the combined book level.
    keys = ["ETFtrend", "M100", "Sector", "Revert"]
    allplans = [strategies["ETFtrend"], base, strategies["Sector"], strategies["Revert"]]
    x = np.column_stack([series[k, "base"][:, 1] for k in keys])
    rf = D.rf[ix]
    shared = []
    mix = {}
    weights = []
    parts = []
    for label in ["B", "C", "D", "E", "F", "D_noTrend", "D_noMom", "D_noSector", "D_noMR"]:
        latest = [{} for _ in keys]
        plan = {}
        alloc = np.zeros(4)
        ids = ["Trend", "Mom", "Sector", "MR"]
        for t in sorted(set().union(*(set(p) for p in allplans))):
            if t in base:
                if label in ["B", "C", "D"]:
                    alloc = np.asarray(cfg["portfolios"][label])
                elif label == "E":
                    n = t - ix[0] + 1
                    alloc = rc_weights(x[n - 126 : n]) if n >= 126 else np.ones(4) * 0.25
                elif label == "F":
                    good = D.trend[t, 0] and diag.loc[t, "breadth"] > 0.5
                    alloc = np.array([0.2, 0.5, 0.2, 0.1] if good else [0.5, 0.1, 0.1, 0.1])
                else:
                    alloc = np.array(cfg["portfolios"]["D"])
                    alloc[ids.index(label[4:])] = 0
            if t not in base and alloc[-1] == 0:
                continue
            m = defaultdict(float)
            for i, p in enumerate(allplans):
                if t in p:
                    latest[i] = p[t]
                for j, v in latest[i].items():
                    if j >= D.sy or D.univ["SP"][t, j]:
                        m[j] += alloc[i] * v
            plan[t] = {j: v for j, v in m.items() if v > 0}
            weight = dict(
                model=label,
                date=dates[t],
                gross=sum(m.values()),
                overlap=len(set(latest[1]) & set(latest[3])) if alloc[-1] > 0 and alloc[1] > 0 else 0,
                **dict(zip(ids, alloc))
            )
            weights.append(weight)
        simulate(label, plan)
        mix[label] = plan
    write(pd.DataFrame(weights), "allocations")
    for i, k in enumerate(keys):
        for j, b in enumerate(keys):
            r = x[:, i]
            z = x[:, j]
            bad = series["SPY", "base"][:, 1] < 0
            ov = (series[k, "base"][:, 3] > 0.05) & (series[b, "base"][:, 3] > 0.05)
            rolling = (
                pd.Series(r)
                .rolling(63)
                .corr(pd.Series(z))
                .replace([np.inf, -np.inf], np.nan)
                .clip(-1, 1)
            )
            parts.append(
                dict(
                    left=k,
                    right=b,
                    corr=corr(r, z),
                    downside=corr(r[bad], z[bad]),
                    bothDD5=100 * ov.mean(),
                    rollMin=rolling.min(),
                    rollMax=rolling.max(),
                )
            )
            shared.extend((dates[t], k, b, a) for t, a in zip(ix, rolling) if np.isfinite(a))
    write(pd.DataFrame(parts), "correlation")
    write(pd.DataFrame(shared, columns=["date", "left", "right", "corr63"]), "rolling_corr")
    rows = []
    for k in ["B", "C", "D", "E", "F"]:
        ww = pd.DataFrame([a for a in weights if a["model"] == k]).set_index("date")[ids]
        ww = ww.reindex([dates[t - 1] for t in ix]).ffill().values
        r = series[k, "base"][:, 1]
        contrib = ww * (x - rf[:, None])
        for j, key in enumerate(keys):
            v = contrib[:, j]
            rows.append(
                dict(
                    model=k,
                    sleeve=key,
                    meanExcess=25200 * v.mean(),
                    riskShare=100 * np.cov(v, r)[0, 1] / r.var(ddof=1),
                    CAGRdelta=(
                        100 * (ann(r) - ann(series["D_no" + ids[j], "base"][:, 1]))
                        if k == "D"
                        else None
                    ),
                    volBenefit=100 * SQ * ((ww.mean(0) * x.std(0)).sum() - r.std()),
                )
            )
        v = r - rf - contrib.sum(1)
        rows.append(
            dict(
                model=k,
                sleeve="netting/drift",
                meanExcess=25200 * v.mean(),
                riskShare=100 * np.cov(v, r)[0, 1] / r.var(ddof=1),
            )
        )
    write(pd.DataFrame(rows), "contributions")


def candidates():
    plans = independent(D, ix)
    # Prepopulate both passive controls for symmetric comparison.
    for name in ("SPY", "QQQ"):
        for sc, c, de in [
            ("base", 1, 0),
            ("free", 0, 0),
            ("double", 2, 0),
            ("triple", 3, 0),
            ("delay", 1, 1),
        ]:
            series[name, sc] = run(D, ix, plans[name], c, de)["a"]
    for name in ["SPY", "QQQ", "Mix", "Bills"]:
        simulate(name, plans[name])
    base = momentum(D, ix)
    simulate("M35", scaled(base, 0.35))
    print("Phase 2", flush=True)
    matches = [benchmarks("M35")]
    print("Phase 3", flush=True)
    tests, factors = build_factors(D, ix, out)
    for name, p in tests.items():
        simulate(name, p)
    fsum = pd.DataFrame(summary).set_index(["model", "cost"])
    for k in factors.index:
        row = lambda k, s: fsum.loc[(k, s), "CAGR"]
        factors.loc[k, "CAGR"] = row("F_" + k, "base")
        factors.loc[k, "costDrag"] = row("F_" + k, "free") - row("F_" + k, "base")
        factors.loc[k, "increment"] = row("Tilt_" + k if k != "m6_1" else "F_m6_1", "base") - row(
            "F_m6_1", "base"
        )
    write(factors.reset_index(), "factors")
    for n in cfg["sizes"]:
        if n != 10:
            simulate("Top" + str(n), scaled(momentum(D, ix, n=n), 0.35))
    for mode in cfg["weights"] + cfg["controls"]:
        simulate(mode, scaled(momentum(D, ix, mode=mode), 0.35))
    for f in cfg["frequency"]:
        simulate(f, scaled(momentum(D, ix, freq=f), 0.35))
    for n in cfg["budget"]:
        if n != 35:
            simulate("M" + str(n), scaled(base, n / 100))
    dyn, diag = overlays(D, base)
    write(diag, "environment")
    for k, p in dyn.items():
        simulate(k, p)
    simulate(
        "drawdown",
        base,
        policy=lambda t, ratio: 0.25 if ratio < 0.85 else (0.5 if ratio < 0.92 else 1.0),
    )
    print("Phase 4", flush=True)
    for k, p in plans.items():
        if k not in ["SPY", "QQQ", "Bills", "Mix"]:
            simulate(k, p)
    simulate("NDX35", scaled(momentum(D, ix, "NDX"), 0.35), u="NDX")
    simulate("NDX100", momentum(D, ix, "NDX"), u="NDX")
    simulate("Nomenclature", scaled(momentum(D, ix, lag=21), 0.35))
    pool(base, plans, diag.set_index("t"))
    for k in [
        "M65",
        "M100",
        "Blend",
        "joint",
        "ETFtrend",
        "Sector",
        "Revert",
        "B",
        "C",
        "D",
        "E",
        "F",
        "NDX35",
        "NDX100",
    ]:
        matches.append(benchmarks(k))
    write(pd.DataFrame(matches), "matches")
    other_runs()
    print("Phase 5", flush=True)


def save():
    for h in (dayfile, tradefile, sectfile):
        h.close()
    write(pd.DataFrame(attempts, columns=["model", "cost", "universe", "targets", "days"]), "attempts")
    s = pd.DataFrame(summary)
    write(s, "all_runs")
    b = s[s.cost == "base"].copy()
    for k in ["free", "double", "triple", "delay"]:
        a = s[s.cost == k].set_index("model")
        b[k] = b.model.map(a.CAGR)
    m = pd.read_csv(out / "matches.csv")
    b = b.merge(m, how="left", on="model")
    family = (
        (b.days == len(ix))
        & ~b.model.str.startswith("Match_")
        & ~b.model.isin(["SPY", "QQQ", "Mix", "Bills"])
    )
    b.loc[family, "holm"] = holm(b.loc[family, "alphaP"].values)
    b["primaryMetrics"] = (
        (b.CAGR >= 15)
        & (b.DD <= 20)
        & (b.Sharpe >= 1)
        & (b.Sortino >= 1.5)
        & (b.Calmar >= 0.8)
        & (b.PF >= 1.5)
    )
    b["stretch"] = (b.CAGR >= 25) & (b.Sharpe >= 1.5)
    b["eligible"] = False
    write(b, "comparison")
    write(pd.DataFrame(regressions), "regressions")
    write(
        s[["model", "cost", "CAGR", "DD", "Sharpe", "fees", "turnover", "utilization", "orders"]],
        "costs",
    )
    print(len(s), "paths", len(b), "policies", flush=True)


if __name__ == "__main__":
    init(sys.argv[1], sys.argv[3])
    candidates()
    save()

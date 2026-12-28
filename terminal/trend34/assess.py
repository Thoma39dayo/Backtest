"""Registered V34 comparisons on common dates. Reuse factor and performance definitions."""

from study import *


def boot(r, b, n):
    x = np.log1p(np.column_stack([r, b]))
    q, h = divmod(len(r), 21)
    p = np.vstack((np.zeros(2), np.cumsum(np.vstack((x, x[:21])), 0)))
    i = np.random.default_rng(cfg["seed"]).integers(len(x), size=(n, q + 1))
    sums = (p[21 : len(x) + 21] - p[: len(x)])[i[:, :q]].sum(1) + p[i[:, -1] + h] - p[i[:, -1]]
    v = np.expm1(sums * 252 / len(x)) * 100
    return np.quantile(v[:, 0] - v[:, 1], [0.025, 0.975])


def matched(D, w, r, exp, ref):
    lo, x = 0.0, 0.0
    hi, y = 1.0, 1.0
    target = exp.mean()
    for _ in range(16):
        z = np.clip(lo + (hi - lo) * (target - x) / max(1e-13, y - x), 0, 1)
        a = run(D, w, {t: {0: z / 2, 1: z / 2} for t in D.events(w, "annual")})["a"]
        m = a[:, 2].mean()
        if abs(m - target) < 1e-6:
            break
        if m > target:
            hi, y = z, m
        else:
            lo, x = z, m
    assert abs(m - target) < 0.0001
    yield "constant_Mix", a
    for sym, legs in [("Mix", [0, 1]), ("SPY", [0]), ("QQQ", [1])]:
        for kind in (["prior", "vol", "beta"] if sym == "Mix" else ["vol", "beta"]):
            z = exp if kind == "prior" else risk_targets(r, ref[sym], D.rf[w], kind)
            p = {t: {j: v / len(legs) for j in legs} for t, v in zip(w - 1, np.r_[0.35, z[:-1]])}
            yield kind + "_" + sym, run(D, w, p)["a"]


def behavior(r, e, s, rf, regime):
    loss = []
    last = -1
    for t in np.flatnonzero(np.diff(np.r_[0, e]) > 0.2):
        if t <= last:
            continue
        z = np.flatnonzero(e[t + 1 : t + 43] <= (e[t - 1] if t else 0) + 0.05)
        if len(z):
            last = t + 1 + z[0]
            v = total(r[t : last + 1]) - total(rf[t : last + 1])
            if v < 0:
                loss.append(v)
    nav = np.cumprod(1 + s)
    dd = 1 - nav / np.maximum.accumulate(np.maximum(1, nav))
    reb = []
    for i in range(21, len(nav)):
        if dd[i - 21] >= 0.1 and nav[i] / nav[i - 21] >= 1.05 and (not reb or i - reb[-1] >= 21):
            reb.append(i)
    bull = regime == "bull"
    return dict(
        whipsaws=len(loss),
        whipsawSum=100 * sum(loss),
        bullCapture=100 * r[bull].mean() / s[bull].mean(),
        crashDay=100 * r[s <= -0.02].mean(),
        bearBp=10000 * r[regime == "bear"].mean(),
        mixedBp=10000 * r[regime == "mixed"].mean(),
        rebounds=len(reb),
        missedRebound=100 * np.mean([total(s[i - 20 : i + 1]) - total(r[i - 20 : i + 1]) for i in reb]),
    )


def assess(D, old, out, section):
    df = pd.read_parquet(out / (section + ".parquet"))
    tx = pd.read_parquet(out / (section + "_fills.parquet"))
    src = pd.concat([D.old, df])
    src = src[src.date <= "2025-11-28"]
    oldtab = pd.read_csv(old / "comparison.csv").set_index("model")
    rows = []
    costs = []
    reg = []
    wf = []
    pairs = []
    rolls = []
    sim = []
    for prefix, start in ([("Long_", "2000"), ("", "2019")] if section == "trend" else [("", "2019")]):
        w = D.window(start)
        dates = D.d[w]
        rf = D.rf[w]
        hist = {
            (k, c): g
            for (k, c), g in src.groupby(["model", "cost"])
            if k.startswith("Long_") == bool(prefix)
        }
        ref = {k[len(prefix) :]: g["return"].values for (k, c), g in hist.items() if c == "base"}
        bench = {k: ref[k] for k in ["SPY", "QQQ"]}
        base = ref["ETFtrend"]
        for k, r in ref.items():
            name = prefix + k
            fresh = name not in oldtab.index
            if not fresh and section != "trend":
                continue
            g = hist[name, "base"]
            assert (g.date.to_numpy() == dates.strftime("%Y-%m-%d").to_numpy()).all()
            item = dict(
                model=name,
                group=section if fresh else "control",
                start=str(dates[0].date()),
                end=str(dates[-1].date()),
            )
            if fresh:
                for c in ["base", "double", "delay"]:
                    h = hist[name, c]
                    v = h["return"].values
                    f = tx[(tx.model == name) & (tx.cost == c) & (tx.fill <= dates[-1])]
                    assert abs(f.fee.sum() - h.costs.iloc[-1]) < 0.0001
                    costs.append(
                        dict(
                            model=name,
                            cost=c,
                            CAGR=ann(v) * 100,
                            DD=h.dd.max() * 100,
                            Sharpe=sr(v - rf),
                            fees=f.fee.sum(),
                            orders=len(f),
                            turnover=252 * (f.quantity * f.adjOpen).abs().sum() / h.nav.sum(),
                        )
                    )
                item.update(
                    performance(r, rf, dates, bench),
                    utilization=g.exposure.mean() * 100,
                    fees=g.costs.iloc[-1],
                    double=costs[-2]["CAGR"],
                    delay=costs[-1]["CAGR"],
                )
                regs = regress(r, D.ff.iloc[w], *bench.values())
                z = regs["FF5Mom"]
                reg.extend([dict(model=name, regression=a, **b) for a, b in regs.items()])
                item.update(alpha=z["alpha"], alphaP=z["p"], alphaLo=z["lo"], alphaHi=z["hi"])
                for mode, b in matched(D, w, r, g.exposure.to_numpy(), ref):
                    pairs.append(
                        pd.DataFrame(
                            dict(
                                date=g.date.values,
                                model="Match_" + name + "_" + mode,
                                ret=b[:, 1],
                                exposure=b[:, 2],
                            )
                        )
                    )
                    item[
                        (
                            mode.replace("beta_", "betaSpread_")
                            if mode in ("beta_SPY", "beta_QQQ")
                            else mode
                        )
                    ] = 100 * (ann(r) - ann(b[:, 1]))
                l = pd.Series(r - rf)
                q = pd.Series(np.log1p(r))
                rolls.append(
                    pd.DataFrame(
                        dict(
                            date=dates,
                            model=name,
                            sharpe12=l.rolling(252).mean() / l.rolling(252).std() * SQ,
                            cagr12=100 * np.expm1(q.rolling(252).sum()),
                            cagr36=100 * np.expm1(q.rolling(756).sum() / 3),
                        )
                    )
                )
                sim.append([name, "ETFtrend", 1000, *boot(r, base, 1000)])
            else:
                item.update(oldtab.loc[name].to_dict())
                item["holm"] = np.nan
            item.update(
                deltaTrend=100 * (ann(r) - ann(base)),
                deltaSR=sr(r - rf) - sr(base - rf),
                deltaB=100 * (ann(r) - ann(ref["B"])) if not prefix else np.nan,
            )
            item.update(behavior(r, g.exposure.values, bench["SPY"], rf, D.regime[w - 1]))
            rows.append(item)
        rank = sorted(
            [
                i
                for i in rows
                if i["group"] == section
                and i["model"].startswith("Long_") == bool(prefix)
                and i["double"] > 0
            ],
            key=lambda a: (a["DD"] <= 20, a["Sharpe"]),
            reverse=True,
        )
        for item in rank[:2]:
            item["shortlist"] = True
            name = item["model"]
            for ctrl in ["ETFtrend"] + (["B"] if section == "portfolio" else []):
                sim.append([name, ctrl, 10000, *boot(ref[name[len(prefix) :]], ref[ctrl], 10000)])
        names = (
            [i["model"] for i in rank]
            + [prefix + "ETFtrend"]
            + (["B"] if section == "portfolio" else [])
        )
        for year in sorted(set(dates.year))[3:]:
            test = dates.year == year
            for method in ["rolling", "expanding"]:
                fit = np.flatnonzero(
                    (dates.year < year) & (dates.year >= (year - 3 if method == "rolling" else 1900))
                )[:-21]
                scores = {k: sr((hist[k, "double"]["return"].values - rf)[fit]) for k in names}
                for k in names:
                    v = hist[k, "base"]["return"].values[test]
                    wf.append(
                        dict(
                            group=section,
                            model=k,
                            method=method,
                            year=year,
                            fitEnd=dates[fit[-1]],
                            selected=k == max(scores, key=scores.get),
                            trainScore=scores[k],
                            returnPct=100 * total(v),
                            lead=100 * (total(v) - total(base[test])),
                        )
                    )
        print(section, start, "complete", flush=True)
    for tag, tab in [
        ("summary", rows),
        ("regressions", reg),
        ("costs", costs),
        ("walk", wf),
        ("bootstrap", pd.DataFrame(sim, columns="model benchmark draws low high".split())),
    ]:
        save(tab, out / (section + "_" + tag + ".csv"))
    for tag, tab in [("rolling", rolls), ("matches", pairs)]:
        pd.concat(tab).to_parquet(out / (section + "_" + tag + ".parquet"), index=False)


if __name__ == "__main__":
    raw, old, out = map(Path, sys.argv[1:4])
    assess(ETFs(raw, out), old, out, sys.argv[4])

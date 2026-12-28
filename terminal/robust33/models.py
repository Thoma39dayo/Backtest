from engine import *
from scipy.stats import rankdata
import warnings

cfg = json.loads((Path(__file__).parent / "protocol.json").read_text())


def normrank(x):
    x = np.array(x, float)
    ok = np.isfinite(x)
    res = np.full_like(x, 0.5)
    if ok.sum() > 1:
        res[ok] = (rankdata(x[ok]) - 1) / (ok.sum() - 1)
    return res


def rc_weights(X):
    cov = np.cov(X.T)
    cov = np.nan_to_num(cov)
    cov = 0.9 * cov + 0.1 * np.diag(np.diag(cov)) + np.eye(len(cov)) * 1e-10
    x = 1 / np.sqrt(np.diag(cov))
    for _ in range(40):
        prior = x.copy()
        for i, row in enumerate(cov):
            b = row @ x - row[i] * x[i]
            x[i] = 2 / (b + np.sqrt(b * b + 4 * row[i]))
        if max(abs(x - prior)) < 1e-8:
            break
    return x / x.sum()


def eligible(D, t, u, n=126):
    return np.flatnonzero(D.univ[u][t] & (D.gap[t] < t - n))


def scores(D, t, j):
    p = D.c[t - 252 : t + 1][:, j]
    r = D.rt[t - 125 : t + 1][:, j]
    market = D.rt[t - 125 : t + 1, D.spy]
    m = lambda k: p[-1] / p[-1 - k] - 1
    m61 = p[-22] / p[-127] - 1
    m121 = p[-22] / p[0] - 1
    vol = r.std(0) + 1e-10
    down = np.minimum(r, 0)
    dv = np.sqrt((down**2).mean(0)) + 1e-10
    tr = (
        np.maximum(D.h[t - 19 : t + 1][:, j], p[-21:-1])
        - np.minimum(D.l[t - 19 : t + 1][:, j], p[-21:-1])
    ) / p[-21:-1]
    beta = ((r - r.mean(0)) * (market - market.mean())[:, None]).sum(0) / np.maximum(
        1e-10, np.sum((market - market.mean()) ** 2)
    )
    res = r - market[:, None] * beta
    z = np.log(p[-127:])
    z -= z.mean(0)
    x = np.arange(-63, 64)
    slope = x @ z / (x @ x)
    fit = 1 - ((z - x[:, None] * slope) ** 2).sum(0) / np.maximum(1e-12, (z * z).sum(0))
    dd = (p[-127:] / np.maximum.accumulate(p[-127:], axis=0) - 1).min(0)
    sec = D.peers(t)[j]
    secvalid = (sec != -1) & (D.gap[t, sec] < t - 126)

    def sm(a, b=0):
        return np.where(secvalid, D.c[t - b, sec] / D.c[t - a, sec] - 1, np.nan)

    s = sm(63)
    v = D.dollar[t - 62 : t + 1][:, j]
    rel = m(63) - s
    leader = np.full(len(j), np.nan)
    for k in np.unique(sec[secvalid]):
        a = sec == k
        leader[a] = normrank(rel[a])
    return dict(
        m1=m(21),
        m3=m(63),
        m6=m(126),
        m12=m(252),
        m12_1=m121,
        m6_1=m61,
        multi=(normrank(m(21)) + normrank(m(63)) + normrank(m(126)) + normrank(m(252))) / 4,
        risk=m61 / vol,
        downRisk=m61 / dv,
        atr=m61 / (tr.mean(0) + 1e-8),
        residual=res[:-21].mean(0) / (res.std(0) + 1e-8),
        efficiency=(p[-1] - p[-127]) / (abs(np.diff(p[-127:], axis=0)).sum(0) + 1e-8),
        slope=slope,
        fit=fit * np.sign(slope),
        positive=(r > 0).mean(0),
        shallow=dd,
        smooth=-np.std(z - x[:, None] * slope, axis=0),
        accel=m(63) - (p[-64] / p[-127] - 1),
        extension=-abs(p[-1] / p[-50:].mean(0) - 1),
        sector=s,
        relative=rel,
        leader=leader,
        persistent=np.minimum(s, sm(126, 63)),
        emerging=s - sm(126, 63),
        lowVol=-vol,
        lowDown=-dv,
        compression=-r[-21:].std(0) / vol,
        dollars=v[-20:].mean(0),
        stable=-v.std(0) / np.maximum(1, v.mean(0)),
        unusual=v[-5:].mean(0) / np.maximum(1, v[:-5].mean(0)),
    )


def ranked(D, t, j, score):
    # Ties resolved by permanent ordering, not subsequent data availability.
    return j[np.argsort(-score, kind="stable")]


def build_factors(D, ix, out):
    book = defaultdict(dict)
    cor = []
    pre = []
    obs = []
    retained = []
    names = cfg["factors"]
    prior = {}
    events = D.events(D.window("2016", D.d[ix[-1]]))
    for t in events:
        j = eligible(D, t, "SP", 252)
        v = scores(D, t, j)
        r = {k: normrank(v[k]) for k in names}
        mat = np.corrcoef(np.array(list(r.values())))
        if t < ix[0] - 1:
            pre.append(mat)
            continue
        if not retained:
            cal = np.nanmean(pre, axis=0)
            for k in ["m6_1", "lowVol", "stable", "fit"]:
                if all(abs(cal[names.index(k), names.index(l)]) < 0.65 for l in retained):
                    retained.append(k)
            pd.DataFrame(cal, index=names, columns=names).to_csv(out / "calibration.csv")
        cor.append(mat)

        def weights(s):
            a = ranked(D, t, j, s)[:10]
            return {int(x): 0.035 for x in a}

        for k in names:
            book["F_" + k][t] = weights(r[k])
            if k != "m6_1":
                book["Tilt_" + k][t] = weights((r[k] + r["m6_1"]) / 2)
        book["Blend"][t] = weights(np.mean([r[k] for k in retained], axis=0))
        # Outcome calculation follows target construction and is never an input.
        finish = t + 21
        if finish > ix[-1]:
            continue
        y = D.c[finish, j] / D.o[t + 1, j] - 1
        valid = (D.gap[finish, j] <= t) & np.isfinite(y)
        for k in names:
            use = valid & np.isfinite(v[k])
            xx, yy = r[k][use], y[use]
            bins = np.minimum((xx * 5).astype(int), 4)
            top = set(book["F_" + k][t])
            obs.append(
                dict(
                    date=D.d[t],
                    factor=k,
                    state=D.regime[t],
                    n=len(xx),
                    excluded=len(y) - len(xx),
                    IC=corr(rankdata(xx), rankdata(yy)),
                    churn=1 - len(top & prior.get(k, top)) / 10,
                    **{
                        "q" + str(i + 1): 100 * yy[bins == i].mean() if (bins == i).any() else np.nan
                        for i in range(5)
                    }
                )
            )
            prior[k] = top
    tab = pd.DataFrame(obs)
    tab.to_csv(out / "factor_months.csv", index=False)
    pd.DataFrame(np.nanmean(cor, axis=0), index=names, columns=names).to_csv(
        out / "factor_correlation.csv"
    )
    tab.groupby(["factor", "state"]).mean(numeric_only=True).to_csv(out / "factor_regime.csv")
    a = tab.groupby("factor")
    f = a.mean(numeric_only=True)
    f["sdIC"] = a.IC.std()
    f["ICIR"] = f.IC / f.sdIC
    f["ICpositive"] = a.IC.apply(lambda x: np.mean(x > 0))
    f["ICpHAC"] = a.IC.apply(lambda x: hac(x.values, np.empty((len(x), 0)), [], 3)["p"])
    f["adjustedICp"] = holm(f.ICpHAC.values)
    f["blend"] = f.index.isin(retained)
    return book, f


def momentum(D, ix, u="SP", n=10, mode="", freq="monthly", omit=None, drop=None, skip=None, lag=0):
    out = {}
    prev = {}
    birth = {}
    omit = omit or set()
    skip = skip or set()
    for t in D.events(ix, freq):
        j = eligible(D, t, u)
        if lag:
            j = j[D.univ[u][t - lag, j]]
        if mode == "liquid":
            j = j[D.adv[t, j] >= 5e7]
        signal = D.c[t - 21, j] / D.c[t - 126, j] - 1
        order = ranked(D, t, j, signal)
        if omit or skip:
            order = np.array([k for k in order if k not in omit and (t, k) not in skip], int)
        if drop is not None:
            order = order[D.peers(t)[order] != drop]
        if mode in ["buffer", "lock", "gradual"]:
            keep = [
                k
                for i, k in enumerate(order)
                if k in prev
                and (
                    (mode == "buffer" and i < 2 * n)
                    or (mode == "lock" and t - birth[k] < 40)
                    or mode == "gradual"
                )
            ]
            if mode == "gradual":
                keep = keep[: n // 2]
            order = keep + [k for k in order if k not in keep]
        selected = []
        if mode in ["clusterCap", "sectorCap", "concentration"]:
            for k in order:
                if (
                    mode == "clusterCap"
                    and sum(
                        corr(D.rt[t - 62 : t + 1, k], D.rt[t - 62 : t + 1, q]) > 0.7 for q in selected
                    )
                    >= 2
                ):
                    continue
                if mode != "clusterCap" and sum(D.peers(t)[q] == D.peers(t)[k] for q in selected) >= (
                    3 if mode == "sectorCap" else 2
                ):
                    continue
                selected.append(k)
                if len(selected) == n:
                    break
        else:
            selected = list(order[:n])
        if not selected:
            out[t] = {}
            continue
        x = D.rt[t - 62 : t + 1][:, selected]
        w = np.ones(len(selected))
        if mode == "inverse":
            w = 1 / np.maximum(1e-6, x.std(0))
        if mode == "erc":
            w = rc_weights(x)
        if mode in ["score", "capScore"]:
            w = np.maximum(0.001, D.c[t - 21, selected] / D.c[t - 126, selected] - 1)
        w = w / w.sum()
        if mode == "capScore":
            for _ in range(20):
                w = np.minimum(0.15, w)
                w += (1 - w.sum()) / len(w)
        if mode == "lineCap":
            w = np.minimum(0.08, w)
        if mode == "threshold" and len(set(selected) & set(prev)) >= 8 and all(k in j for k in prev):
            out[t] = prev
            continue
        birth = {k: birth.get(k, t) for k in selected}
        prev = out[t] = {k: float(a) for k, a in zip(selected, w)}
    return out


def scaled(plan, p):
    return {
        t: {j: w * (p[t] if isinstance(p, dict) else p) for j, w in m.items()} for t, m in plan.items()
    }


def sector_rank(D, t, persist=False):
    j = D.sectors[D.gap[t, D.sectors] < t - 126]
    v = D.c[t, j] / D.c[t - 63, j] - 1
    if persist:
        v = np.minimum(v, D.c[t - 63, j] / D.c[t - 126, j] - 1)
    return ranked(D, t, j, v)


def independent(D, ix, u="SP", long=False):
    plans = defaultdict(dict)
    for t in D.events(ix, "annual"):
        for k, w in [("SPY", [1, 0]), ("QQQ", [0, 1]), ("Mix", [0.5, 0.5]), ("Bills", [0, 0])]:
            plans[k][t] = {j: a for j, a in zip(D.et, w) if a}
    for t in D.events(ix):
        j = D.et[:2]
        good = D.trend[t]
        m = D.c[t, j] / D.c[t - 126, j] - 1
        vol = D.rt[t - 62 : t + 1, j].mean(1).std() * SQ
        plans["ETFtrend"][t] = {k: 0.5 for k, g in zip(j, good) if g}
        for k, g in zip(j, good):
            plans[D.names[k] + "ma"][t] = {k: 1.0} if g else {}
        plans["Absolute"][t] = {k: 0.5 for k, v in zip(j, m) if v > 0}
        plans["Dual"][t] = {j[m.argmax()]: 1.0} if m.max() > 0 else {}
        plans["ETFvol"][t] = {k: 0.5 * min(1, 0.12 / max(vol, 1e-5)) for k in j}
        for k in ["Sector", "Persist"]:
            top = sector_rank(D, t, k == "Persist")[:3]
            plans[k][t] = {x: 1 / 3 for x in top}
        if not long:
            b = eligible(D, t, u)
            b = b[np.isin(D.peers(t)[b], list(plans["Sector"][t]))]
            chosen = ranked(D, t, b, D.c[t - 21, b] / D.c[t - 126, b] - 1)[:10]
            plans["Leaders"][t] = {k: 0.1 for k in chosen}
    for t in D.events(ix, "quarterly"):
        plans["SectorQ"][t] = {k: 1 / 3 for k in sector_rank(D, t)[:3]}
    if not long:
        for t in D.events(ix, "weekly"):
            j = eligible(D, t, u, 200)
            j = j[D.adv[t, j] >= 2e7]
            z = (D.c[t, j] / D.c[t - 5, j] - 1) / (
                np.maximum(1e-6, D.rt[t - 20 : t + 1, j].std(0)) * np.sqrt(5)
            )
            up = D.c[t, j] > D.c[t - 199 : t + 1, j].mean(0)
            for k, ok in [("Dip", (z < -1) & up), ("Revert", z < -1)]:
                sel = ranked(D, t, j[ok], -z[ok])[:10]
                plans[k][t] = {x: 0.1 for x in sel}
    return plans


def overlays(D, base):
    out = defaultdict(dict)
    diag = []
    reentry = 1.0
    for t, m in base.items():
        j = eligible(D, t, "SP")
        breadth = np.mean(D.c[t, j] > D.c[t - 49 : t + 1, j].mean(0))
        strength = np.mean(D.c[t - 21, j] > D.c[t - 126, j])
        z = D.rt[t - 62 : t + 1, list(m)]
        vol = z.mean(1).std() * SQ
        rho = np.corrcoef(z.T)[np.triu_indices(len(m), 1)].mean()
        trend, tech = D.trend[t]
        slump = np.prod(1 + z[-10:].mean(1)) - D.c[t, D.spy] / D.c[t - 10, D.spy] < -0.05
        pro = 0.25 if not trend else 1.0
        reentry = min(pro, reentry + 0.25)
        values = {
            "spyTrend": pro,
            "qqqTrend": 1 if tech else 0.25,
            "breadth": 1 if breadth >= 0.5 else 0.25,
            "strength": 0.35 if strength < 0.5 else 1,
            "correlation": 0.35 if rho > 0.55 else 1,
            "regime": 0.25 + 0.375 * (int(trend) + int(tech)),
            "joint": min(pro, 0.12 / max(vol, 1e-5), 1 if breadth > 0.5 else 0.5),
            "reentry": reentry,
            "reversal": 0.35 if slump else 1,
        }
        for v in (8, 10, 12, 15, 18):
            values["vol" + str(v)] = min(1, v / 100 / max(vol, 1e-5))
        for k, v in values.items():
            out[k][t] = v
        diag.append(
            dict(
                t=t,
                date=D.d[t],
                breadth=breadth,
                strength=strength,
                rho=rho,
                formationVol=vol,
                slump=slump,
                medianADV=np.median(D.adv[t, list(m)]),
                **{k: v for k, v in values.items() if k not in ("strength", "breadth")}
            )
        )
    return {k: scaled(base, v) for k, v in out.items()}, pd.DataFrame(diag)

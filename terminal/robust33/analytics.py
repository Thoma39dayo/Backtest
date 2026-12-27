"""Market, cash and multifactor controls. Percent values only on export of returns."""

import numpy as np
import pandas as pd
from scipy.stats import norm, skew, kurtosis
from itertools import combinations

SQ = np.sqrt(252)


def ratio(x, y):
    return float(x / y) if abs(y) > 1e-13 else np.nan


def sr(x):
    return SQ * ratio(np.mean(x), np.std(x, ddof=1))


def total(x):
    return np.prod(1 + x) - 1


def ann(x):
    return (1 + total(x)) ** (252 / len(x)) - 1


def corr(a, b):
    return ratio(np.mean((a - a.mean()) * (b - b.mean())), a.std() * b.std())


def block_sum(x, codes):
    return np.expm1(np.add.reduceat(np.log1p(x), np.r_[0, np.flatnonzero(codes[1:] != codes[:-1]) + 1]))


def roll(r, n):
    a = np.r_[0, np.cumsum(np.log1p(r))]
    return np.expm1((a[n:] - a[:-n]) * 252 / n)


def performance(r, rf, days, bench):
    excess = r - rf
    wealth = np.r_[1, np.cumprod(1 + r)]
    high = np.maximum.accumulate(wealth)
    dd = 1 - wealth / high
    peaks = np.flatnonzero(dd <= 1e-12)
    trough = dd.argmax()
    recovery = peaks[peaks > trough]
    span = np.diff(np.r_[peaks, len(dd) - 1])
    m = block_sum(r, days.year * 100 + days.month)
    y = block_sum(r, days.year)
    w = block_sum(r, days.to_period("W").asi8)
    bad = np.sqrt(np.mean(np.minimum(0, excess) ** 2)) * SQ
    q = np.quantile(r, 0.05)
    d = dict(
        CAGR=100 * ann(r),
        total=100 * total(r),
        DD=100 * max(dd),
        avgDD=100 * dd[1:].mean(),
        duration=int(span.max()),
        recovery=int(recovery[0] - trough) if len(recovery) else None,
        unrecovered=bool(dd[-1] > 1e-12),
        vol=100 * SQ * r.std(ddof=1),
        downside=100 * bad,
        Sharpe=sr(excess),
        legacySharpe=sr(r),
        Sortino=ratio(excess.mean() * 252, bad),
        Calmar=ratio(ann(r), max(dd)),
        VaR=-100 * q,
        CVaR=-100 * r[r <= q].mean(),
        worstDay=100 * r.min(),
        worstWeek=100 * w.min(),
        worstMonth=100 * m.min(),
        worstYear=100 * y.min(),
        greenMonths=100 * np.mean(m > 0),
    )
    for k, b in bench.items():
        x = r - b
        d["IR_" + k] = sr(x)
        d["TE_" + k] = 100 * x.std(ddof=1) * SQ
        d["beta_" + k] = ratio(np.cov(excess, b - rf)[0, 1], (b - rf).var(ddof=1))
        for n in (252, 756):
            if len(r) >= n:
                d["beat" + str(n) + "_" + k] = 100 * np.mean(roll(r, n) > roll(b, n))
    return d


def hac(y, X, names, lag=21):
    a = np.column_stack([np.ones(len(y)), X])
    b = np.linalg.lstsq(a, y, rcond=None)[0]
    u = y - a @ b
    g = a * u[:, None]
    s = g.T @ g
    for k in range(1, min(len(y), lag + 1)):
        z = g[k:].T @ g[:-k]
        s += (1 - k / (lag + 1)) * (z + z.T)
    inv = np.linalg.pinv(a.T @ a)
    se = np.sqrt(max(0, (inv @ s @ inv)[0, 0])) * 25200
    alpha = b[0] * 25200
    return dict(
        alpha=alpha,
        se=se,
        lo=alpha - 1.96 * se,
        hi=alpha + 1.96 * se,
        p=2 * norm.sf(abs(ratio(alpha, se))),
        R2=1 - ratio(u @ u, (y - y.mean()) @ (y - y.mean())),
        **dict(zip(names, b[1:]))
    )


def regress(r, f, spy, qqq):
    rf = f.RF.values
    out = {}
    for k, X in [("SPY", spy - rf), ("QQQ", qqq - rf)]:
        out[k] = hac(r - rf, X, [k])
    for model, names in {
        "CAPM": ["Mkt-RF"],
        "FF3": ["Mkt-RF", "SMB3", "HML3"],
        "FF5": ["Mkt-RF", "SMB", "HML", "RMW", "CMA"],
        "FF5Mom": ["Mkt-RF", "SMB", "HML", "RMW", "CMA", "Mom"],
    }.items():
        out[model] = hac(r - rf, f[names].values, names)
    return out


def holm(p):
    p = np.nan_to_num(p, nan=1.0)
    ids = p.argsort()
    a = np.empty_like(p)
    a[ids] = np.minimum(1, np.maximum.accumulate(p[ids] * np.arange(len(p), 0, -1)))
    return a


def paired(r, b, seed=33027, paths=1000):
    idx = (
        np.random.default_rng(seed).integers(len(r), size=(paths, (len(r) + 20) // 21, 1))
        + np.arange(21)
    ) % len(r)
    idx = idx.reshape(paths, -1)[:, : len(r)]
    a = np.cumsum(np.log1p(r)[idx], axis=1)
    peak = np.maximum.accumulate(np.maximum(0, a), axis=1)
    mdd = (1 - np.exp((a - peak).min(axis=1))) * 100
    cagr = np.expm1(a[:, -1] * 252 / len(r)) * 100
    diff = cagr - 100 * np.expm1(np.log1p(b)[idx].mean(axis=1) * 252)
    return cagr, diff, mdd


def dsr(r, trials, sigma):
    # Heuristic only: empirical dispersion of daily Sharpe across the registered family.
    n = len(r)
    s = sr(r) / SQ
    target = sigma * (
        0.422784 * norm.ppf(1 - 1 / trials) + 0.577216 * norm.ppf(1 - 1 / (trials * np.e))
    )
    a = 1 - skew(r) * s + (kurtosis(r, fisher=False) - 1) * s * s / 4
    return norm.cdf((s - target) * np.sqrt((n - 1) / a)) if a > 0 else np.nan


def pbo(x):
    parts = np.array_split(np.arange(len(x)), 8)
    vals = []
    for ids in combinations(range(8), 4):
        train = np.concatenate([parts[i] for i in ids])
        test = np.concatenate([parts[i] for i in range(8) if i not in ids])

        def score(ix):
            return x[ix].mean(0) / np.maximum(1e-12, x[ix].std(0))

        best = np.argmax(score(train))
        v = score(test)
        vals.append(float(v[best] < np.median(v)))
    return np.mean(vals)


def risk_targets(r, b, rf, kind):
    """Target decided at each close, to be applied at the next open."""
    a = pd.Series(r - rf)
    x = pd.Series(b - rf)
    if kind == "exposure":
        return np.array(r)
    z = (
        a.rolling(63).std() / x.rolling(63).std()
        if kind == "vol"
        else a.rolling(63).cov(x) / x.rolling(63).var()
    )
    return z.replace([np.inf, -np.inf], np.nan).fillna(0.35).clip(0, 1).values

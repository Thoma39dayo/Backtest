"""V34 incremental research using V33 observations. Never re-screen the stock universe."""

from pathlib import Path
import sys, json, hashlib

HERE = Path(__file__).resolve().parent
base = HERE.parent / "robust33"
sys.path.insert(0, str(base))
from analytics import *
from engine import Data, run
from prepare import ff, FF
from collections import defaultdict

cfg = json.loads((HERE / "protocol.json").read_bytes())


def sha(p):
    return hashlib.sha256(Path(p).read_bytes()).hexdigest()


def save(x, f):
    pd.DataFrame(x).to_csv(f, index=False, float_format="%.12g")


class ETFs(Data):
    def __init__(self, raw, out):
        lock = json.loads((base / "datasets.json").read_bytes())
        self.names = ["SPY", "QQQ"]
        self.et = np.arange(2)
        self.sy = 0
        self.spy, self.qqq = self.et
        daily = pd.read_parquet(out / "daily33.parquet")
        fills = pd.read_parquet(out / "trades33.parquet")
        self.old = daily
        self.fills = fills
        self.audit = []
        fs = []
        for n in FF:
            p = raw / (n + ".zip")
            assert sha(p) == lock[p.name]["sha256"]
            fs.append(ff(p))
        c = []
        o = []
        for j, k in enumerate(self.names):
            p = raw / (k + ".json")
            x = json.loads(p.read_bytes())["chart"]["result"][0]
            assert x["meta"]["symbol"] == k
            d = pd.to_datetime(x["timestamp"], unit="s").normalize()
            if not j:
                self.d = d
            q = pd.DataFrame(x["indicators"]["quote"][0], index=d).reindex(self.d)
            adj = pd.Series(x["indicators"]["adjclose"][0]["adjclose"], index=d).reindex(self.d)
            assert (
                d.is_unique
                and d.is_monotonic_increasing
                and q.loc["2000":, ["open", "close"]].gt(0).all().all()
            )
            # Use the archived passive ledger to retain V33 adjusted closes; only the opening ratio is needed.
            key = "Long_" + k
            g = daily[(daily.model == key) & (daily.cost == "base")].set_index("date")
            tx = fills[(fills.model == key) & (fills.cost == "base")]
            shares = tx.groupby("fill").quantity.sum().reindex(g.index, fill_value=0).cumsum()
            assert shares.min() > 0
            prices = g.nav * g.exposure / shares
            dev = adj.loc[g.index].values / prices.values - 1
            assert max(abs(dev)) < 0.0001
            adj.loc[pd.to_datetime(g.index)] = prices.values
            op = adj * q.open / q.close
            check = fills[(fills.symbol == k) & (fills.fill <= "2025-11-28")]
            err = np.max(np.abs(op.loc[check.fill].values / check.adjOpen.values - 1))
            assert err < 1e-7
            c.append(adj)
            o.append(op)
            self.audit.append(
                dict(
                    fund=k,
                    rawHash=sha(p),
                    sameBytes=sha(p) == lock[p.name]["sha256"],
                    priceDeviation=max(abs(dev)),
                    opens=len(check),
                    maxOpenRelativeError=err,
                )
            )
        save(self.audit, out / "quote_check.csv")
        self.c = np.array(c).T
        self.o = np.array(o).T
        self.valid = np.isfinite(self.c)
        self.univ = {"SP": self.valid}
        self.adv = np.full(self.c.shape, np.nan)
        f3, f5, mom = fs
        self.ff = f5.join(f3[["SMB", "HML"]].add_suffix("3")).join(mom).loc[self.d]
        self.rf = self.ff.RF.values
        self.trend = self.c > pd.DataFrame(self.c).rolling(200).mean().values
        self.regime = np.where(self.trend.all(1), "bull", np.where(~self.trend.any(1), "bear", "mixed"))

    def peers(self, t):
        return self.et


def signals(D, w):
    p = {k: {} for k in cfg["trend"]}
    v = D.c
    sma = {n: pd.DataFrame(v).rolling(n).mean().values for n in (150, 200, 250)}
    m = D.d.to_period("M")
    ends = np.flatnonzero(m[1:] != m[:-1])
    band = grad = np.zeros(2)

    def halves(y):
        return {j: float(z) * 0.5 for j, z in enumerate(y) if z}

    for t in D.events(w):
        y = v[t]
        a = sma[200][t]
        z = ends[ends <= t][-10:]
        assert len(z) == 10 and z[-1] == t
        for n in (150, 250):
            p["SMA" + str(n)][t] = halves(y > sma[n][t])
        p["MA10m"][t] = halves(y > v[z].mean(0))
        p["Abs12"][t] = halves(y > v[t - 252]) if t >= 252 else {}
        band = np.where(y > a * 1.01, 1.0, np.where(y < a * 0.99, 0.0, band))
        grad = grad + np.clip((y > a).astype(float) - grad, -0.5, 0.5)
        p["Band1"][t] = halves(band)
        p["Gradual"][t] = halves(grad)
    for t in D.events(w, "weekly"):
        p["Weekly200"][t] = halves(D.trend[t])
    return p


def allocation(hist, trend):
    b = np.array([0.6, 0.4])
    x = hist[-126:]
    if len(x) < 126:
        return dict(InvVol=b, Regime=b, Target12=b)
    s = x.std(0, ddof=1)
    iv = 1 / np.maximum(s, 1e-10)
    iv /= iv.sum()
    assert abs((iv[0] * s[0]) ** 2 - (iv[1] * s[1]) ** 2) < 1e-10
    return dict(
        InvVol=iv,
        Regime=b if trend.all() else [0.8, 0.1],
        Target12=b * min(1, 0.12 / max(1e-8, (x @ b).std(ddof=1) * SQ)),
    )


def basket(D, w, cost, mult, delay):
    """M35 was fully funded, each post-trade name exactly 3.5%. Preserve signed net executions.
    Use individual daily close marks for unequal post-fee quantities. Infer ADV impact coefficient from actual fee.
    """
    d = D.old
    f = D.fills
    g = d[(d.model == "M35") & (d.cost == cost)]
    a = f[(f.model == "M35") & (f.cost == cost)]
    stock = g.nav.values * g.exposure.values
    q = defaultdict(float)
    events = {}
    for date, z in a.groupby("fill"):
        i = D.d.get_loc(date)
        t = i - 1 - delay
        assert (z.signal == str(D.d[t].date())).all() and (z.reason == "rebalance").all()
        px = {}
        coeff = {}
        for r in z.itertuples():
            k = r.symbol
            px[k] = r.adjOpen
            q[k] += r.quantity
            trade = abs(r.quantity * r.adjOpen)
            bp = r.fee * 1e4 / trade / mult - 5
            assert -1e-7 < bp < 20
            coeff[k] = max(0, bp) / np.sqrt(trade)
        q = defaultdict(float, {k: v for k, v in q.items() if v > 1e-8})
        v = [q[k] * px[k] for k in q]
        assert len(v) == 10 and np.ptp(v) < 1e-6
        events[i] = (t, px, coeff, dict(q), v[0])
    assert set(events) == set(D.events(w) + 1 + delay)
    return stock, events


def shared(D, w, weights, book, mult):
    stock, events = book
    cash = prev = peak = 1e5
    paid = ratio = 0.0
    pos = {}
    records = []
    fills = []
    for idx, t in enumerate(w):
        interest = cash * D.rf[t]
        prices = dict(zip(D.names, D.o[t]))
        if t in events:
            s, px, coeff, targets, nom = events[t]
            prices.update(px)
            gross = cash + sum(prices[k] * q for k, q in pos.items())
            tr, mo = weights[s]
            goal = {k: mo / 10 for k in targets}
            for k, b in zip(D.names, D.trend[s]):
                goal[k] = tr * 0.5 * int(b)
            assert sum(goal.values()) <= 1 + 1e-10
            buys = []
            budget = 0
            for k in sorted(set(pos) | set(goal)):
                price = prices[k]
                delta = gross * goal.get(k, 0) - pos.get(k, 0) * price
                if abs(delta) < 1e-7:
                    continue
                rate = mult * (5 + min(20, coeff.get(k, 0) * np.sqrt(abs(delta)))) / 1e4
                if delta > 0:
                    buys.append((k, delta, rate))
                    budget += delta * (1 + rate)
                else:
                    cash -= delta * (1 - rate)
                    paid -= delta * rate
                    pos[k] += delta / price
                    fills.append((s, t, k, delta / price, price, -delta * rate))
            # Cap aggregate buys after all sells and fees.
            shrink = min(1, cash / budget) if budget else 1.0
            for k, x, rate in buys:
                val = x * shrink
                cash -= val * (1 + rate)
                paid += val * rate
                pos[k] = pos.get(k, 0) + val / prices[k]
                fills.append((s, t, k, val / prices[k], prices[k], val * rate))
            pos = {k: q for k, q in pos.items() if q > 1e-8}
        cash += interest
        assert cash >= -1e-6
        gross = sum(D.marks[k][t] * q for k, q in pos.items())
        nav = cash + gross
        assert np.isfinite(nav) and nav > 0
        peak = max(nav, peak)
        records.append([nav, nav / prev - 1, gross / nav, 1 - nav / peak, paid])
        prev = nav
    return np.array(records), fills


def audit(D, w, a, fills):
    by = defaultdict(list)
    q = defaultdict(float)
    cash = 1e5
    err = 0
    for s, t, k, n, price, fee in fills:
        assert s < t and fee >= 0
        by[t].append((k, n, price, fee))
    for i, t in enumerate(w):
        value = cash * (1 + D.rf[t])
        for k, n, p, h in by[t]:
            value -= n * p + h
            q[k] += n
            assert q[k] > -1e-6
        cash = value
        assert cash >= -0.00001
        mark = cash + sum(n * D.marks[k][t] for k, n in q.items() if abs(n) > 1e-9)
        assert np.isfinite(mark) and abs(mark - a[i, 0]) < 0.0001 and 0 <= a[i, 2] <= 1 + 1e-10
        err = max(err, abs(mark - a[i, 0]))
    return err


def build(D, raw, out, family):
    D.marks = {k: D.c[:, j] for j, k in enumerate(D.names)}
    days = []
    fills = []
    checks = []
    alloc = []

    def emit(k, w, a, tr):
        err = audit(D, w, a, tr)
        checks.append((k, c, len(w), len(tr), err, a[-1, 4]))
        days.append(
            pd.DataFrame(a[:, :5], columns=["nav", "return", "exposure", "dd", "costs"]).assign(
                model=k, cost=c, date=D.d[w].strftime("%Y-%m-%d")
            )
        )
        fills.extend([(k, c, D.d[s], D.d[t], symbol, n, p, h) for s, t, symbol, n, p, h in tr])

    scenarios = [("base", 1, 0), ("double", 2, 0), ("delay", 1, 1)]
    if family == "trend":
        for prefix, w in [("Long_", D.window("2000", "2025-12-31")), ("", D.window())]:
            for name, plan in signals(D, w).items():
                for c, mul, delay in scenarios:
                    a = run(D, w, plan, mul, delay, trace=True)
                    emit(
                        prefix + name,
                        w,
                        a["a"],
                        [(s, t, D.names[j], n, p, h) for s, t, j, n, p, h, *_ in a["fills"]],
                    )
    else:
        x = pd.read_parquet(raw / "marks.parquet")
        x.date = pd.to_datetime(x.date)
        D.marks.update(
            {
                k: v.to_numpy()
                for k, v in x.pivot(index="date", columns="symbol", values="adj_close")
                .reindex(D.d)
                .items()
            }
        )
        w = D.window()
        ref = (
            D.old[D.old.cost == "base"]
            .pivot(index="date", columns="model", values="return")
            .loc[D.d[w].strftime("%Y-%m-%d"), ["ETFtrend", "M100"]]
            .to_numpy()
        )
        plans = defaultdict(dict)
        for t in D.events(w):
            for k, (a, b) in (cfg["fixed"] | allocation(ref[: t - w[0] + 1], D.trend[t])).items():
                plans[k][t] = (a, b)
                alloc.append([D.d[t], k, a, b, 1 - a - b, a * 0.5 * D.trend[t].sum() + b])
        save(
            pd.DataFrame(alloc, columns="signal model trend momentum reserve targetGross".split()),
            out / "allocations.csv",
        )
        for c, mul, delay in scenarios:
            book = basket(D, w, c, mul, delay)
            # Targeted accounting check of archived B on a quarter using independently reconstructed trades.
            b, _ = shared(D, w[:62], {t: (0.6, 0.4) for t in D.events(w[:62])}, book, mul)
            np.testing.assert_allclose(
                b[:, 0],
                D.old.loc[(D.old.model == "B") & (D.old.cost == c), "nav"].values[:62],
                atol=1e-4,
                rtol=0,
            )
            for k, p in plans.items():
                emit(k, w, *shared(D, w, p, book, mul))
    pd.concat(days).to_parquet(out / (family + ".parquet"), index=False)
    pd.DataFrame(fills, columns="model cost signal fill symbol quantity adjOpen fee".split()).to_parquet(
        out / (family + "_fills.parquet"), index=False
    )
    save(
        pd.DataFrame(checks, columns="model cost sessions orders maxCashError fees".split()),
        out / (family + "_audit.csv"),
    )
    print(family, len(checks), len(fills), max(z[-2] for z in checks))


if __name__ == "__main__":
    raw, out = map(Path, sys.argv[1:3])
    D = ETFs(raw, out)
    build(D, raw, out, sys.argv[3])

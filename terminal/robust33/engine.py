"""Single-cash, marked-to-market long-only ledger, in total-return units."""

import numpy as np
import pandas as pd
from pathlib import Path
from collections import defaultdict
from analytics import *
import json, csv, gzip, math
from prepare import ETFS


class Data:
    def __init__(self, path):
        f = np.load(Path(path) / "panel.npz")
        self.d = pd.DatetimeIndex(f["date"])
        self.names = f["symbols"].tolist()
        self.sy = len(self.names) - len(ETFS)
        self.univ = {k: f[k] for k in ("V32", "SP", "NDX")}
        self.c = f["adj_close"]
        self.o = f["openprint"] if "openprint" in f else f["open"]
        self.h = f["high"]
        self.l = f["low"]
        self.dollar = f["close"] * f["volume"]
        self.ff = pd.read_csv(Path(path) / "ff.csv", index_col=0, parse_dates=True).loc[self.d]
        self.rf = self.ff.RF.values
        self.et = np.arange(self.sy, len(self.names))
        self.spy, self.qqq = self.et[:2]
        self.sectors = self.et[2:]
        self.rt = np.vstack([np.full(len(self.names), np.nan), self.c[1:] / self.c[:-1] - 1])
        self.valid = np.isfinite(self.c) & np.isfinite(self.o) & (self.dollar > 0)
        self.gap = np.maximum.accumulate(
            np.where(~self.valid, np.arange(len(self.d))[:, None], -1), axis=0
        )
        self.adv = pd.DataFrame(self.dollar).rolling(20, min_periods=15).mean().to_numpy()
        self.group = {}
        self.trend = (
            self.c[:, self.et[:2]] > pd.DataFrame(self.c[:, self.et[:2]]).rolling(200).mean().values
        )
        self.regime = np.where(
            self.trend.all(axis=1), "bull", np.where(~self.trend.any(axis=1), "bear", "mixed")
        )
        self.last = np.zeros(len(self.names), int)

    def window(self, start="2019-01-01", end="2025-11-30"):
        return np.arange(self.d.searchsorted(start), self.d.searchsorted(end, side="right"))

    def events(self, ix, frequency="monthly"):
        d = self.d
        groups = {
            "monthly": d.year * 12 + d.month,
            "quarterly": d.year * 4 + d.quarter,
            "annual": d.year,
            "weekly": d.to_period("W").asi8,
            "biweekly": d.to_period("W").asi8 // 2,
        }
        g = np.array(groups[frequency])
        return np.unique(np.r_[ix[0] - 1, ix[g[ix] != g[ix - 1]] - 1])

    def peers(self, t):
        if t not in self.group:
            # Last 63 sessions inclusive. No current classifications, only positive residual correlations.
            a = self.rt[t - 62 : t + 1]
            m = a[:, [self.spy]]
            x = a - m
            ok = np.isfinite(x).all(0)
            x = np.nan_to_num(x)
            x -= x.mean(0)
            x /= np.maximum(np.linalg.norm(x, axis=0), 1e-10)
            z = x.T @ x[:, self.sectors]
            z[:, ~ok[self.sectors]] = -1
            k = self.sectors[z.argmax(1)]
            k[(z.max(1) <= 0) | ~ok] = -1
            k[self.et] = self.et
            self.group[t] = k
        return self.group[t]


def fee_rate(adv, notional, scale, stock):
    # Scenario assumptions per side. 0.5 bp commission, 1.5 bp half spread, 3 bp slippage.
    if not scale:
        return 0.0
    impact = (
        min(20, 25 * math.sqrt(abs(notional) / adv))
        if stock and np.isfinite(adv) and adv > 0
        else (20 if stock else 0)
    )
    return (5 + impact) * scale / 10000


def run(
    D,
    ix,
    plan,
    scale=1,
    delay=0,
    u="SP",
    cash_rate=True,
    trace=None,
    policy=None,
    full=False,
    impact=True,
):
    """At close t, plan[t] is final. Missing opens reserve cash, never substitute. Costed weighted-average basis."""
    cash = peak = prev = 100000.0
    qty = {}
    last = {}
    basis = {}
    opened = {}
    force = {}
    sectors = {}
    fills = []
    closed = []
    daily = []
    groups = []
    interest = fees = turn = 0.0
    stale = 0
    maxexp = 0
    signals = {t + 1 + delay: t for t in plan}
    active = D.univ[u]
    names = D.names
    prior_ratios = {}
    for t in ix:
        income = cash * D.rf[t] if cash_rate else 0.0
        interest += income
        sig = signals.get(t)
        todo = {j: s for j, s in force.items() if np.isfinite(D.o[t, j])}
        opening = sum((D.o[t, j] if np.isfinite(D.o[t, j]) else last[j]) * q for j, q in qty.items())
        equity = cash + opening
        if sig is not None or todo:
            wants = {} if sig is None else dict(plan[sig])
            if sig is not None and policy:
                factor = policy(sig, prior_ratios.get(sig, 1.0))
                wants = {j: w * factor for j, w in wants.items()}
            if sum(wants.values()) > 1 + 1e-9 or any(
                not np.isfinite(w) or w < 0 for w in wants.values()
            ):
                raise ValueError("Weight budget")
            targets = {}
            for j in set(qty) | set(wants):
                if not np.isfinite(D.o[t, j]):
                    continue
                if j in todo:
                    targets[j] = 0.0
                elif sig is not None:
                    w = wants.get(j, 0)
                    targets[j] = w * equity if j >= D.sy or active[sig, j] else 0.0
            moves = []
            for j, goal in targets.items():
                cur = qty.get(j, 0.0) * D.o[t, j]
                if sig is not None and full and cur > 0 and goal > 0:
                    moves.extend([(-cur, j), (goal, j)])
                elif abs(goal - cur) > 1e-7:
                    moves.append((goal - cur, j))
            buys = []
            budget = 0.0
            for dollars, j in sorted(moves):
                st = todo.get(j, sig)
                if st is None or st >= t:
                    raise ValueError("Invalid signal")
                rate = fee_rate(D.adv[st, j], dollars, scale, impact and j < D.sy)
                if dollars > 0:
                    buys.append((dollars, j, st, rate))
                    budget += dollars * (1 + rate)
                    continue
                price = D.o[t, j]
                q = -dollars / price
                fee = -dollars * rate
                net = -dollars - fee
                cash += net
                fees += fee
                turn -= dollars
                old = basis[j] * q / qty[j]
                basis[j] -= old
                qty[j] -= q
                pnl = net - old
                closed.append((pnl, t - opened[j], j, opened[j]))
                if trace is not None:
                    fills.append(
                        (
                            st,
                            t,
                            j,
                            -q,
                            price,
                            fee,
                            pnl,
                            ("stale_or_removed" if j in todo else "rebalance"),
                        )
                    )
                if qty[j] * price < 1e-6:
                    del qty[j]
                    del basis[j]
                    del opened[j]
                    force.pop(j, None)
            # V3.2 sizes only after all prior positions have actually been sold.
            shrink = min(1, max(0, cash) / budget) if budget > 0 else 1.0
            if full and budget:
                shrink = min(shrink, cash / equity)
            for dollars, j, st, rate in buys:
                val = dollars * shrink
                if val < 1e-8:
                    continue
                price = D.o[t, j]
                fee = val * rate
                cost = val + fee
                cash -= cost
                fees += fee
                turn += val
                last[j] = price
                qty[j] = qty.get(j, 0) + val / price
                basis[j] = basis.get(j, 0) + cost
                opened.setdefault(j, t)
                if trace is not None:
                    fills.append((st, t, j, val / price, price, fee, None, "rebalance"))
            if sig is not None and trace is not None:
                k = D.peers(sig)
                sectors = {j: int(k[j]) for j in qty}
        gross = 0.0
        largest = 0.0
        by = {}
        for j, q in qty.items():
            if D.valid[t, j]:
                last[j] = D.c[t, j]
            else:
                stale += 1
                force.setdefault(j, t)
            if j < D.sy and not active[t, j]:
                force.setdefault(j, t)
            val = last[j] * q
            gross += val
            largest = max(largest, val)
            if trace is not None:
                g = sectors.get(j, -1)
                by[g] = by.get(g, 0.0) + val
        if full and D.d[t].year != D.d[t + 1].year:
            # Scheduled calendar-year liquidation, determined before trading. Not a close-driven signal.
            for j, q in list(qty.items()):
                px = last[j] if D.valid[t, j] else 0.0
                val = q * px
                fee = val * scale * 0.0005
                pnl = val - fee - basis[j]
                cash += val - fee
                fees += fee
                turn += val
                closed.append((pnl, t - opened[j], j, opened[j]))
                if trace is not None:
                    fills.append((t - 1, t, j, -q, px, fee, pnl, "scheduled_close"))
            qty.clear()
            basis.clear()
            opened.clear()
            force.clear()
            gross = 0
            largest = 0
            by = {}
        cash += income
        if cash < -0.00001 or not np.isfinite(cash + gross) or cash + gross <= 0:
            raise ArithmeticError("cash")
        cash = max(0, cash)
        nav = cash + gross
        peak = max(peak, nav)
        maxexp = max(maxexp, gross / nav)
        prior_ratios[t] = nav / peak
        daily.append(
            (
                nav,
                nav / prev - 1,
                gross / nav,
                1 - nav / peak,
                fees,
                interest,
                turn,
                largest / nav,
                max(by.values(), default=0) / nav,
            )
        )
        if trace is not None and (sig is not None or t == ix[-1]):
            groups.extend((t, g, v / nav) for g, v in by.items())
        prev = nav
    unreal = gross - sum(basis.values())
    if abs(nav - 1e5 - interest - sum(a[0] for a in closed) - unreal) > 1e-4 or maxexp > 1 + 1e-10:
        raise ArithmeticError("ledger")
    return dict(
        a=np.array(daily), fills=fills, closed=closed, groups=groups, stale=stale, unreal=unreal
    )

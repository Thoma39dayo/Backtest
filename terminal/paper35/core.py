"""Frozen close-to-next-open models. No brokerage interfaces."""

import datetime as dt, json, sys, math
from pathlib import Path
from typing import Protocol, TypedDict

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent / "trend34"))
import forward as old
from forward import require, js, sha, NY

V34 = old.config()
RULE = json.loads((ROOT / "rules.json").read_bytes())
NAMES = V34["accounts"] + list(RULE["extra"])
ETF = ("SPY", "QQQ")
UTC = dt.timezone.utc
DAY = dt.timedelta(days=1)
date = dt.date.fromisoformat


class Signal(TypedDict):
    weights: dict[str, float] | None
    exit: list[str]


class Position(TypedDict):
    quantity: float
    basis: float
    price: float


class Portfolio(TypedDict):
    cash: float
    positions: dict[str, Position]


class Order(TypedDict):
    symbol: str
    quantity: float


class Strategy(Protocol):
    def __call__(self, name, prev, x, following) -> Signal: ...
class MarketDataProvider(Protocol):
    def __call__(self, folder: Path, day: str) -> bytes: ...
class ExecutionEngine(Protocol):
    def __call__(self, prev, x, name, scale) -> dict: ...
class RiskMonitor(Protocol):
    def __call__(self, stream, benchmark) -> list: ...
class PerformanceAnalyzer(Protocol):
    def __call__(self, stream, benchmark) -> dict: ...
class ExperimentRegistry(Protocol):
    def __call__(self) -> dict: ...


def close(d):
    t = date(d)
    require(d == t.isoformat() and d[:4] in RULE["closed"], "calendar coverage")
    if t.weekday() >= 5 or t.strftime("%m%d") in RULE["closed"][d[:4]].split():
        return None
    return dt.datetime.combine(t, dt.time(13 if d in RULE["early"] else 16), NY)


def adjacent(d, step=1):
    t = date(d)
    while True:
        t += step * DAY
        if close(t.isoformat()):
            return t.isoformat()


def stamp(s):
    t = dt.datetime.fromisoformat(s)
    require(t.utcoffset() == dt.timedelta(0), "UTC required")
    return t


def number(x):
    return type(x) in (float, int) and math.isfinite(x)


def positive(x):
    return number(x) and x > 0


def near(a, b):
    return math.isclose(a, b, rel_tol=1e-10, abs_tol=1e-6)


def allocate(sleeves):
    """Net long-only sleeve targets before computing a single portfolio order."""
    result = {}
    for budget, w in sleeves:
        require(
            budget >= 0
            and all(v >= 0 for v in w.values())
            and sum(w.values()) <= 1 + 1e-10,
            "sleeve",
        )
        for k, v in w.items():
            result[k] = result.get(k, 0) + budget * v
    require(sum(result.values()) <= 1 + 1e-10, "leverage")
    return result


def trend(x, k):
    h = x["etfHistory"][k]
    require(
        len(h) == 200
        and all(positive(v) for v in h)
        and near(h[-1], x["bars"][k]["adjusted"]),
        "history " + k,
    )
    return h[-1] / (sum(h) / 200)


def decision(name, prev, x, following):
    d = x["session"]
    start = not prev
    annual = start or d[:4] != following[:4]
    monthly = start or d[:7] != following[:7]
    weekly = start or date(d).isocalendar()[:2] != date(following).isocalendar()[:2]
    target = None
    if name in ETF and start:
        target = {name: 1.0}
    if annual and name in ("S", "Mix"):
        target = dict.fromkeys(ETF, 0.3 if name == "S" else 0.5)
    if (name == "Weekly200" and weekly) or (monthly and name in ("ETFtrend", "Band1")):
        target = {}
        for k in ETF:
            z = trend(x, k)
            on = z > 1
            if name == "Band1":
                on = z > 1.01 or (z >= 0.99 and k in prev.get("band", {}))
            if on:
                target[k] = 0.5
    if name in ("B", "M35") and monthly:
        # Reuse V34 ranking and deterministic tie break. M35 needs no ETF prices.
        rows = []
        for k in x["members"]:
            pair = x["formation"][k]
            if pair is None:
                continue
            require(len(pair) == 2 and all(positive(p) for p in pair), "formation " + k)
            rows.append((-(pair[1] / pair[0] - 1), k))
        require(len(rows) >= 10, "eligible universe")
        ranks = {k: 0.1 for _, k in sorted(rows)[:10]}
        if name == "B":
            et = {k: 0.5 for k in ETF if trend(x, k) > 1}
            target = allocate([(0.6, et), (0.4, ranks)])
        else:
            target = allocate([(0.35, ranks)])
    return dict(weights=target, exit=[])


def bar(x, k, previous=None):
    b = x["bars"][k]
    require(
        b["session"] == x["session"]
        and b["complete"] is True
        and b["actionsVerified"] is True,
        "stale/incomplete/actions " + k,
    )
    require(
        b["id"]
        and stamp(b["availableUTC"]) <= stamp(x["capturedUTC"])
        and stamp(b["availableUTC"]) >= close(x["session"]),
        "availability " + k,
    )
    o, h, l, c, v, a, s, div = [
        b[z]
        for z in (
            "open",
            "high",
            "low",
            "close",
            "volume",
            "adjusted",
            "split",
            "dividend",
        )
    ]
    require(
        all(positive(z) for z in (o, h, l, c, v, a, s))
        and number(div)
        and div >= 0
        and l <= min(o, c) <= max(o, c) <= h,
        "invalid OHLCV/action " + k,
    )
    if previous:
        require(
            previous["id"] == b["id"] and near(previous["price"], b["priorClose"]),
            "identity/close mismatch " + k,
        )
        require(
            previous["volume"] != v
            or previous["price"] != c
            or b.get("unchangedVerified") is True,
            "possible stale bar " + k,
        )
    p = b["priorClose"] / s - div
    require(
        positive(p)
        and positive(b["priorAdjusted"])
        and math.isclose(a / b["priorAdjusted"], c / p, rel_tol=0.00005),
        "adjustment/action mismatch " + k,
    )
    require(
        (0.7 < c / p < 1.3 and 0.7 < o / p < 1.3) or b.get("movementEvidence"),
        "unexplained move " + k,
    )
    return b


def rename(prev, x):
    import copy

    p = copy.deepcopy(prev)
    for oldkey, k in x.get("aliases", {}).items():
        if oldkey not in p["positions"] and oldkey not in (
            p["pending"]["weights"] or {}
        ):
            continue
        require(
            oldkey not in ETF
            and k not in ETF
            and x["mappingEvidence"][oldkey]
            and x["bars"][k]["id"] == p["ids"][oldkey],
            "ticker mapping",
        )
        for obj in (
            p["positions"],
            p["pending"]["weights"],
            p["adv"],
            p["ids"],
            p["marks"],
        ):
            if obj and oldkey in obj:
                require(k not in obj, "ticker collision")
                obj[k] = obj.pop(oldkey)
        if oldkey in p["pending"]["exit"]:
            p["pending"]["exit"].remove(oldkey)
            p["pending"]["exit"].append(k)
    return p


def execute(prev, x, name, scale):
    """Use native units and V34 total-return convention. No second dividend credit."""
    p = rename(prev, x)
    cash = p["cash"]
    pos = p["positions"]
    orders = p["pending"]
    w = orders["weights"]
    realized = income = fees = 0.0
    events = []
    fills = []
    buys = []
    prices = {}
    interest = 0 if name == "S" else (cash * x["rf"] if cash > 1e-8 else 0)
    require(orders["session"] == x["session"], "missed open")
    for k in sorted(set(pos) | set(w or {})):
        a = pos.get(k)
        if k in x.get("settlements", {}):
            e = x["settlements"][k]
            require(
                a
                and e["id"] == a["id"]
                and e["evidence"]
                and e["final"] is True
                and e["session"] == x["session"]
                and number(e["cashPerShare"])
                and e["cashPerShare"] >= 0
                and stamp(e["availableUTC"]) <= stamp(x["capturedUTC"]),
                "unsettled " + k,
            )
            value = e["cashPerShare"] * a["quantity"]
            cash += value
            realized += value - a["basis"]
            events.append(dict(symbol=k, settlement=value, pnl=value - a["basis"]))
            del pos[k]
            continue
        b = bar(x, k, a)
        require(b["id"] == p["ids"][k], "changed security " + k)
        prices[k] = b["open"]
        if a:
            a["quantity"] *= b["split"]
            credit = a["quantity"] * b["dividend"]
            if credit or b["split"] != 1:
                basis = b["priorClose"] / b["split"] - b["dividend"]
                a["basis"] += credit
                a["quantity"] += credit / basis
                income += credit
                events.append(
                    dict(
                        symbol=k, split=b["split"], dividend=credit, reinvestPrice=basis
                    )
                )
            a.update(price=b["close"], volume=b["volume"])
    nav = cash + sum(a["quantity"] * prices[k] for k, a in pos.items())

    def trade(k, q, rate):
        nonlocal fees, cash, realized
        if q == 0:
            return
        b = x["bars"][k]
        px = prices[k]
        value = q * px
        fee = abs(value) * rate
        a = pos.setdefault(
            k,
            dict(
                quantity=0.0,
                basis=0.0,
                price=b["close"],
                volume=b["volume"],
                id=b["id"],
            ),
        )
        pnl = None
        if q < 0:
            basis = a["basis"] * (-q / a["quantity"])
            a["basis"] -= basis
            pnl = -value - basis - fee
            realized += pnl
        else:
            a["basis"] += value + fee
        a["quantity"] += q
        cash -= value + fee
        fees += fee
        if abs(a["quantity"]) < 1e-11:
            del pos[k]
        fills.append(
            dict(
                symbol=k,
                quantity=q,
                expected=p["marks"][k],
                simulated=px,
                fee=fee,
                rate=rate,
                pnl=pnl,
                kind="SIMULATED OPEN",
            )
        )

    for k, px in prices.items():
        forced = k in orders["exit"]
        if not forced and w is None:
            continue
        desired = 0 if forced else w.get(k, 0) * nav / px
        if not RULE["fractional"]:
            desired = math.floor(desired)
        q = desired - pos.get(k, {}).get("quantity", 0)
        if abs(q * px) < 1e-7:
            continue
        costs = RULE["costBps"]
        impact = (
            0
            if k in ETF
            else min(
                costs["impactCap"],
                costs["impactCoefficient"] * math.sqrt(abs(q * px) / p["adv"][k]),
            )
        )
        rate = (
            scale
            * (
                sum(costs[key] for key in ("commission", "spread", "slippageAllIn"))
                + impact
            )
            / 1e4
        )
        if q < 0:
            trade(k, q, rate)
        else:
            buys.append((k, q, rate))
    need = sum(q * prices[k] * (1 + r) for k, q, r in buys)
    factor = min(1, max(0, cash) / need) if need else 1
    for k, q, r in buys:
        trade(k, q * factor if RULE["fractional"] else math.floor(q * factor), r)
    require(cash >= -1e-6, "funding")
    cash = max(cash, 0) + interest
    return dict(
        cash=cash,
        positions=pos,
        realized=p["realized"] + realized,
        dividends=p["dividends"] + income,
        interest=p["interest"] + interest,
        fees=p["fees"] + fees,
        fills=fills,
        events=events,
    )


def reconcile(s):
    require(
        s["cash"] >= 0
        and all(
            positive(a["quantity"]) and positive(a["price"]) and a["basis"] >= 0
            for a in s["positions"].values()
        ),
        "negative position",
    )
    mv = sum(v["price"] * v["quantity"] for v in s["positions"].values())
    s["nav"] = s["cash"] + mv
    require(positive(s["nav"]), "insolvent")
    s["unrealized"] = mv - sum(v["basis"] for v in s["positions"].values())
    require(
        near(
            s["nav"],
            V34["notional"]
            + s["realized"]
            + s["unrealized"]
            + s["interest"]
            + s["dividends"],
        ),
        "unexplained P&L",
    )
    s["exposure"] = mv / s["nav"]


def receipt(prev, x, scale):
    r = x["P"][str(scale)]
    require(
        r["basisHash"] == V34["sources"]["../alpha31/freeze.json"]
        and r["session"] == x["session"]
        and r["bps"] == 5 * scale
        and near(r["priorNAV"], prev.get("nav", 1e5)),
        "P source",
    )
    s = r["ledger"].copy()
    require(
        isinstance(s["pending"], dict)
        and isinstance(s["fills"], list)
        and isinstance(s["events"], list),
        "P detail",
    )
    require(
        prev or (not s["fills"] and not s["positions"] and s["cash"] == 1e5), "P start"
    )
    require(
        near(s["fees"] - prev.get("fees", 0), sum(f["fee"] for f in s["fills"])),
        "P fees",
    )
    for f in s["fills"]:
        require(
            positive(f["expected"])
            and positive(f["simulated"])
            and number(f["quantity"])
            and number(f["fee"])
            and f["fee"] >= 0,
            "P fill",
        )
        f["kind"] = "LEGACY SIMULATED"
    require(
        all(
            number(s[k]) for k in ("fees", "interest", "realized", "dividends", "cash")
        ),
        "P accounting",
    )
    reconcile(s)
    require(near(s["nav"], r["nav"]), "P reconciliation")
    return s


def step(prev, x, name, scale, n):
    d = x["session"]
    following = adjacent(d)
    if name == "P":
        s = receipt(prev, x, scale)
    else:
        if name in ("M35", "B"):
            members = x["members"]
            require(
                x["membershipVerified"] is True
                and x["asOf"] == d
                and len(set(members)) == len(members)
                and not set(ETF) & set(members)
                and stamp(x["universeUTC"]) <= close(d),
                "PIT membership",
            )
        if n and name != "S" and prev["cash"] > 1e-8:
            require(
                number(x.get("rf"))
                and abs(x["rf"]) < 0.01
                and x["rfSource"]
                and stamp(x["rfUTC"]) <= stamp(x["capturedUTC"]),
                "daily RF",
            )
        s = (
            execute(prev, {**x, "rf": x.get("rf", 0)}, name, scale)
            if n
            else dict(
                cash=V34["notional"],
                positions={},
                fees=0.0,
                dividends=0.0,
                interest=0.0,
                realized=0.0,
                fills=[],
                events=[],
            )
        )
        reconcile(s)
        order = (
            decision(name, prev, x, following)
            if n < V34["sessions"]
            else dict(weights=None, exit=[])
        )
        if name == "Band1":
            s["band"] = (
                prev.get("band", {}) if order["weights"] is None else order["weights"]
            )
        stocks = set(s["positions"]) | set(order["weights"] or {})
        s["ids"] = {k: bar(x, k)["id"] for k in sorted(stocks)}
        require(len(set(s["ids"].values())) == len(stocks), "duplicate security")
        s["marks"] = {k: x["bars"][k]["close"] for k in stocks}
        s["adv"] = {k: x["adv20"][k] for k in stocks - set(ETF)}
        require(all(positive(v) for v in s["adv"].values()), "ADV")
        if n < 252 and name in ("M35", "B"):
            order["exit"] = sorted(stocks - set(ETF) - set(x["members"]))
        order["session"] = following if n < 252 else None
        s["pending"] = order
    s["peak"] = max(prev.get("peak", 1e5), s["nav"])
    s.update(
        day=d,
        n=n,
        dd=1 - s["nav"] / s["peak"],
        pnl=s["nav"] - prev.get("nav", 1e5),
        ret=s["nav"] / prev.get("nav", 1e5) - 1,
    )
    s["rf"] = None
    if x.get("rfSource") and number(x.get("rf")) and abs(x["rf"]) < 0.01:
        try:
            if stamp(x["rfUTC"]) <= stamp(x["capturedUTC"]):
                s["rf"] = x["rf"]
        except (KeyError, ValueError, TypeError):
            pass
    s["sector"] = {k: x.get("verifiedSectors", {}).get(k) for k in s["positions"]}
    return s

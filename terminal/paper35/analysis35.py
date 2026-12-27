"""Monitoring only. No path from these functions to portfolio weights."""

import statistics as st, random, math
from core import RULE, date, ROOT
import json

mean = st.mean
sd = st.stdev


def div(a, b):
    return a / b if b and abs(b) > 1e-13 else None


def growth(r):
    return math.prod(1 + x for x in r) - 1


def paired(rows, benchmark):
    other = {a["day"]: a for a in benchmark if a["n"]}
    return [
        (a, other[a["day"]])
        for a in rows
        if a["n"] and a["day"] in other and a["origin"] == other[a["day"]]["origin"]
    ]


def risk_contribution(streams, weights):
    keys = list(weights)
    total = [
        sum(weights[k] * v for k, v in zip(keys, row))
        for row in zip(*(streams[k] for k in keys), strict=True)
    ]
    return (
        {
            k: div(weights[k] * st.covariance(streams[k], total), st.variance(total))
            for k in keys
        }
        if len(total) >= 2
        else {}
    )


def metrics(rows, benchmark):
    a = [r for r in rows if r["n"]]
    if not a:
        return {}
    last = a[-1]
    d = date(last["day"])
    n = len(a)
    r = [b["ret"] for b in a]
    p = paired(a, benchmark)
    excess = [b["ret"] - b["rf"] for b in a if b["rf"] is not None]
    fills = [f for b in a for f in b["fills"]]
    exits = [f["pnl"] for f in fills if f.get("pnl") is not None]
    wins = [v for v in exits if v > 0]
    loss = [v for v in exits if v < 0]
    avg = mean(b["exposure"] for b in a)
    m = dict(
        observations=n,
        equity=last["nav"],
        dayPL=last["pnl"],
        weekPL=sum(
            b["pnl"]
            for b in a
            if date(b["day"]).isocalendar()[:2] == d.isocalendar()[:2]
        ),
        monthPL=sum(b["pnl"] for b in a if last["day"][:7] == b["day"][:7]),
        total=growth(r),
        maxDD=max(b["dd"] for b in a),
        turnover=sum(abs(f["quantity"] * f["simulated"]) for f in fills)
        / mean(b["nav"] for b in a),
        avgExposure=avg,
        fees=sum(f["fee"] for f in fills),
        winRate=div(len(wins), len(exits)),
        avgWin=mean(wins) if wins else None,
        avgLoss=mean(loss) if loss else None,
        expectancy=mean(exits) if exits else None,
        profitFactor=div(sum(wins), -sum(loss)),
        paired=len(p),
        realized=last["realized"],
        unrealized=last["unrealized"],
        interest=last["interest"],
        dividends=last["dividends"],
    )
    m["perExposure"] = div(m["total"], avg)
    if len(p) == n:
        x, y = ([pair[i]["ret"] for pair in p] for i in [0, 1])
        m["excess"] = growth(x) - growth(y)
        if n >= 20:
            m["beta"] = div(st.covariance(x, y), st.variance(y))
            if sd(x[-63:]) * sd(y[-63:]) > 0:
                m["corr63"] = st.correlation(x[-63:], y[-63:])
            if len(excess) == n and m["beta"] is not None:
                m["residualDaily"] = mean(excess) - m["beta"] * mean(
                    j - b["rf"] for j, b in zip(y, a)
                )
    if n >= RULE["annualiseAfter"]:
        annual = (1 + m["total"]) ** (252 / n) - 1
        m.update(
            CAGR=annual,
            volatility=sd(r) * math.sqrt(252),
            Calmar=div(annual, m["maxDD"]),
        )
        if len(excess) == n:
            m.update(
                Sharpe=div(mean(excess) * math.sqrt(252), sd(excess)),
                Sortino=div(
                    mean(excess) * math.sqrt(252),
                    math.sqrt(mean(min(0, z) ** 2 for z in excess)),
                ),
            )
    return m


def monitor(rows, benchmark):
    if not rows:
        return []
    a = rows[-1]
    w = RULE["warnings"]
    out = []
    for limit, label in reversed(
        list(zip(w["drawdown"], ["warning", "elevated", "critical"]))
    ):
        if a["dd"] >= limit:
            out.append("drawdown " + label)
            break
    sector = {}
    assets = a["positions"]
    for k, b in assets.items():
        weight = b["price"] * b["quantity"] / a["nav"]
        if weight >= w["single"]:
            out.append("position " + k)
        z = a["sector"].get(k)
        if z:
            sector[z] = sector.get(z, 0) + weight
    out.extend("sector " + z for z, v in sector.items() if v >= w["sector"])
    if a["exposure"] > w["gross"]:
        out.append("gross")
    if -a["ret"] >= w["dayLoss"]:
        out.append("loss")
    r = [b["ret"] for b in rows if b["n"]]
    if len(r) >= 63 and sd(r[-20:]) > w["volRatio"] * sd(r[-63:-20]):
        out.append("volatility")
    p = paired(rows, benchmark)
    if p and p[-1][0] == a and abs(a["ret"] - p[-1][1]["ret"]) >= w["divergence"]:
        out.append("divergence")
    if abs(metrics(rows, benchmark).get("corr63") or 0) >= w["correlation"]:
        out.append("correlation")
    for f in a["fills"]:
        if (
            "rate" in f
            and abs(f["fee"] - abs(f["simulated"] * f["quantity"]) * f["rate"])
            > w["costTolerance"]
        ):
            out.append("cost")
    return out


def interval(values):
    # deterministic paired circular moving-block bootstrap
    n = len(values)
    rng = random.Random(35)
    b = 5
    sums = [sum(values[(i + j) % n] for j in range(b)) for i in range(n)]
    samples = []
    for _ in range(2000):
        t = sum(rng.choice(sums) for _ in range(n // b))
        start = rng.randrange(n)
        samples.append((t + sum(values[(start + j) % n] for j in range(n % b))) / n)
    samples.sort()
    return [samples[49], samples[1950]]


def checkpoint(rows, bench, name, errors):
    m = metrics(rows, bench)
    pairs = paired(rows, bench)
    n = len(rows) - 1
    ref = json.loads((ROOT / "references.json").read_bytes()).get(name)
    verdict = "Insufficient evidence"
    data = dict(
        metrics=m,
        historical=ref,
        operationalFailures=errors,
        observations=n,
        execution="review modeled gaps, fees and coverage",
        promotion=False,
    )
    fills = [f for a in rows for f in a["fills"]]
    data["meanAbsoluteGap"] = (
        mean(abs(f["simulated"] / f["expected"] - 1) for f in fills) if fills else None
    )
    if ref and m.get("CAGR") is not None:
        data["growthChange"] = m["CAGR"] - ref["CAGR"] / 100
    if n >= 63 and len(pairs) == n and all(b["origin"] == "FORWARD" for b in rows):
        delta = [x["ret"] - y["ret"] for x, y in pairs]
        lo, hi = interval(delta)
        data["pairedDaily95"] = [lo, hi]
        data["absoluteDaily95"] = interval([x["ret"] for x, y in pairs])
        data["regime"] = {
            k: mean(v) if v else None
            for k, v in (
                (k, [a["ret"] for a, b in pairs if (b["ret"] >= 0) == sign])
                for k, sign in [("up", True), ("down", False)]
            )
        }
        verdict = "Under observation"
        if n >= 126:
            verdict = "Deteriorating" if hi < 0 else "Inconclusive"
            if n == 252 and hi < 0 and m["total"] < 0:
                verdict = "Rejected"
            if lo > 0 and m["maxDD"] <= 0.2 and (m.get("Sharpe") or 0) >= 1:
                verdict = "Promising"
    data["classification"] = verdict
    return data

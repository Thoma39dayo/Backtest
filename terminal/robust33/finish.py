from models import *
import sys

root = Path(sys.argv[2])
D = Data(sys.argv[1])
w = D.window("2000")
pd.DataFrame({"date": D.d[w], "regime": D.regime[w - 1]}).to_csv(
    root / "market_states.csv", index=False
)
x = pd.read_csv(root / "comparison.csv")
# Auditable reconstruction of the return calendars and exposure attribution.
frames = []
for g in pd.read_csv(root / "daily.csv.gz", chunksize=200000):
    frames.append(g.loc[g.cost == "base", ["model", "date", "return", "nav"]])
a = pd.concat(frames)
a.date = pd.to_datetime(a.date)
for n, period in [("annual", "Y"), ("monthly", "M")]:
    b = (1 + a["return"]).groupby([a.model, a.date.dt.to_period(period)]).prod() - 1
    b.to_csv(root / (n + ".csv"))
a = a.pivot(index="date", columns="model", values="return")
long = a.filter(regex="^Long_")
r = []
for start, end in [
    ("2000", "2002"),
    ("2003", "2006"),
    ("2007", "2009"),
    ("2010", "2019"),
    ("2020", "2020"),
    ("2021", "2021"),
    ("2022", "2022"),
    ("2023", "2024"),
    ("2025", "2025"),
]:
    for col in long:
        s = long.loc[start:end, col]
        nav = (1 + s).cumprod()
        r.append(
            dict(
                start=start,
                end=end,
                model=col,
                periodReturn=100 * (nav.iloc[-1] - 1),
                CAGR=100 * ann(s.values),
                DD=100 * max(1 - nav / nav.cummax().clip(lower=1)),
            )
        )
pd.DataFrame(r).to_csv(root / "cycles.csv", index=False)
x = x.set_index("model")
bridge = []
for k in pd.read_csv(root / "matches.csv").model:
    at = lambda j: x.loc[j, "final"] - 100000
    f = "Match_" + k + "_constant_Mix"
    lag = "Match_" + k + "_prior_Mix"
    bill = at("Bills")
    bridge.append(
        dict(
            model=k,
            cashOnly=bill,
            exposure=at(f) - bill,
            laggedTiming=at(lag) - at(f),
            residual=at(k) - at(lag),
            net=at(k),
            cashCredited=x.loc[k, "cashIncome"],
            fees=x.loc[k, "fees"],
            grossRiskPnL=x.loc[k, "grossPnL"],
        )
    )
pd.DataFrame(bridge).to_csv(root / "attribution.csv", index=False)
# A near-flat cash series has no defined rolling correlation. Recalculate both exports from the saved paths.
names = ["ETFtrend", "M100", "Sector", "Revert"]
corrtab = pd.read_csv(root / "correlation.csv")
rolling = []
for i, row in corrtab.iterrows():
    input_ = a[names].dropna()
    p = input_[row["left"]]
    q = input_[row["right"]]
    z = (
        p.rolling(63)
        .corr(q)
        .where((p.rolling(63).std() > 1e-8) & (q.rolling(63).std() > 1e-8))
        .clip(-1, 1)
    )
    corrtab.loc[i, ["rollMin", "rollMax"]] = [z.min(), z.max()]
    rolling.extend((d, row["left"], row["right"], r) for d, r in z.dropna().items())
corrtab.to_csv(root / "correlation.csv", index=False)
pd.DataFrame(rolling, columns=["date", "left", "right", "corr63"]).to_csv(
    root / "rolling_corr.csv", index=False
)
summary = pd.read_csv(root / "comparison.csv").rename(
    columns={f"beta_{k}_x": f"beta_{k}" for k in ["SPY", "QQQ"]}
    | {f"beta_{k}_y": f"betaSpread_{k}" for k in ["SPY", "QQQ"]}
)
summary = summary[
    ["model", "start", "end"] + [k for k in summary if k not in ["model", "start", "end"]]
]
summary.to_csv(root / "comparison.csv", index=False)
# Reconcile open shares and the cash ledger independently from exported fills.
orders = []
count = 0
for chunk in pd.read_csv(root / "trades.csv.gz", chunksize=100000):
    assert (chunk.signal < chunk.fill).all() and (chunk.fee >= 0).all()
    count += len(chunk)
    chunk["debit"] = chunk.quantity * chunk.adjOpen + chunk.fee
    orders.append(chunk.groupby(["model", "cost", "symbol"])[["quantity", "debit", "fee"]].sum())
position = pd.concat(orders).groupby(level=[0, 1, 2]).sum()
audit = []
stale = []
for row in pd.read_csv(root / "all_runs.csv").itertuples():
    key = (row.model, row.cost)
    try:
        pos = position.loc[key]
    except KeyError:
        assert row.orders == 0
        continue
    cash = 1e5 + row.cashIncome - pos.debit.sum()
    assert cash >= -0.001 and abs(pos.fee.sum() - row.fees) < 0.01
    end = D.d.get_loc(row.end)
    gross = 0
    unpriced = 0
    for name, quantity in pos.quantity.items():
        if abs(quantity) < 1e-7:
            continue
        j = D.names.index(name)
        assert quantity >= 0
        date = np.flatnonzero(D.valid[: end + 1, j])[-1]
        notional = D.c[date, j] * quantity
        gross += notional
        if date < end:
            unpriced += notional
            stale.append(
                dict(model=row.model, cost=row.cost, symbol=name, lastValid=D.d[date], dollars=notional)
            )
    err = abs(gross + cash - row.final)
    if err > 0.025:
        raise ValueError((key, err))
    audit.append(
        dict(
            model=row.model,
            cost=row.cost,
            cash=cash,
            gross=gross,
            ledgerError=err,
            staleValue=unpriced,
            fullHaircutCAGR=100 * (((row.final - unpriced) / 1e5) ** (252 / row.days) - 1),
        )
    )
pd.DataFrame(audit).to_csv(root / "accounting.csv", index=False)
pd.DataFrame(stale, columns=["model", "cost", "symbol", "lastValid", "dollars"]).to_csv(
    root / "terminal_gaps.csv", index=False
)
print(
    count,
    "fills,",
    len(audit),
    "non-empty ledger reconciliations, max error USD",
    max(x["ledgerError"] for x in audit),
)

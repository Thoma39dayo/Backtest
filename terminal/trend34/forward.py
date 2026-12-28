"""Locked paper-only study. Each accepted closing snapshot funds the next open."""

from pathlib import Path
import json, sys, hashlib, sqlite3, datetime as dt, time, math
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent
NY = ZoneInfo("America/New_York")


def js(x):
    return json.dumps(x, sort_keys=True, separators=(",", ":"), allow_nan=False)


def sha(s):
    return hashlib.sha256(s.encode()).hexdigest()


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def config():
    c = json.loads((ROOT / "forward.json").read_bytes())
    for p, h in c["sources"].items():
        require(sha((ROOT / p).read_text(encoding="utf8")) == h, "changed rule " + p)
    return c


def init(db, cal):
    c = config()
    dates = json.loads(Path(cal).read_bytes())
    require(len(dates) == 254 and sorted(set(dates)) == dates and dates[0] > c["after"], "calendar")
    d = [dt.date.fromisoformat(s) for s in dates]
    require(
        all(t.weekday() < 5 for t in d) and all(0 < (b - a).days <= 5 for a, b in zip(d, d[1:])),
        "invalid calendar",
    )
    Path(db).touch(exist_ok=False)
    with sqlite3.connect(db) as s:
        s.executescript("""CREATE TABLE lock(config TEXT,calendar TEXT,digest TEXT);
  CREATE TABLE days(n INTEGER PRIMARY KEY,session TEXT UNIQUE,received TEXT,snapshot TEXT,ledger TEXT,decisions TEXT,fills TEXT,checkpoint INT,link TEXT);
  CREATE TABLE rejects(atUTC TEXT,error TEXT,sourceHash TEXT);""")
        s.execute("insert into lock values(?,?,?)", (js(c), js(dates), sha(js(c) + js(dates))))
        for tbl in ["lock", "days", "rejects"]:
            for op in ["UPDATE", "DELETE"]:
                s.execute(
                    f"CREATE TRIGGER stop_{tbl}_{op} BEFORE {op} ON {tbl} BEGIN SELECT RAISE(ABORT,'immutable'); END"
                )


def check(s):
    c = config()
    meta = s.execute("select * from lock").fetchall()
    require(len(meta) == 1, "lock missing")
    co, calendar, link = meta[0]
    require(js(c) == co and sha(co + calendar) == link, "configuration or session calendar changed")
    dates = json.loads(calendar)
    n = 0
    last = {}
    for r in s.execute("select * from days order by n"):
        require(r[0] == n and dates[n] == r[1] and sha(link + js(r[:-1])) == r[-1], "journal mismatch")
        link = r[-1]
        last = json.loads(r[4])
        n += 1
    return c, dates, n, last, link


def orders(x):
    et = {}
    for k in ("SPY", "QQQ"):
        p = x["etfHistory"][k]
        require(len(p) == 200 and min(p) > 0 and p[-1] == x["quotes"][k][1], "ETF history")
        if p[-1] > sum(p) / 200:
            et[k] = 0.5
    members = x["members"]
    require(len(members) == len(set(members)) and not set(etfs) & set(members), "universe")
    candidates = []
    for k in members:
        v = x["formation"][k]
        if v is not None:
            past, recent = v
            require(min(v) > 0, "formation")
            candidates.append((-(recent / past - 1), k))
    require(len(candidates) >= 10, "eligible set")
    rank = [k for _, k in sorted(candidates)[:10]]
    return dict(
        ETFtrend=et,
        M35={k: 0.035 for k in rank},
        B={**{k: w * 0.6 for k, w in et.items()}, **{k: 0.04 for k in rank}},
    )


etfs = ["SPY", "QQQ"]


def execute(prev, x, model, scale, fills):
    q = x["quotes"]
    pos = dict(prev["pos"])
    cash = prev["cash"]
    target = prev["target"]
    buy = []
    need = 0.0
    for k in set(pos) | set(target or {}):
        require(k in q and len(q[k]) == 2 and min(q[k]) > 0, "missing or invalid quote " + k)
    nav = cash + sum(q[k][0] * v for k, v in pos.items())
    for k in sorted(set(pos) | set(target or {})):
        forced = k in prev["exit"]
        if not forced and target is None:
            continue
        px = q[k][0]
        delta = (0 if forced else target.get(k, 0)) * nav - pos.get(k, 0) * px
        if abs(delta) < 1e-7:
            continue
        impact = 0 if k in etfs else min(20, 25 * math.sqrt(abs(delta) / prev["adv"][k]))
        rate = scale * (5 + impact) / 1e4
        if delta > 0:
            buy.append((k, delta, rate))
            need += delta * (1 + rate)
        else:
            cash -= delta * (1 - rate)
            pos[k] += delta / px
            fills.append([model, scale, k, delta / px, px, -delta * rate])
    factor = min(1, max(cash, 0) / need) if need else 1.0
    for k, v, rate in buy:
        px = q[k][0]
        v *= factor
        cash -= v * (1 + rate)
        pos[k] = pos.get(k, 0) + v / px
        fills.append([model, scale, k, v / px, px, v * rate])
    require(cash >= -1e-6 and all(v >= -1e-8 for v in pos.values()), "funding")
    pos = {k: v for k, v in pos.items() if v > 1e-9}
    cash = max(0, cash) + (0 if model == "S" else prev["cash"] * x["rf"])
    nav = cash + sum(v * q[k][1] for k, v in pos.items())
    require(cash >= 0 and nav > 0, "negative balance")
    return dict(cash=cash, pos=pos, nav=nav, peak=max(prev["peak"], nav))


def append(s, x, now):
    c, cal, n, last, link = check(s)
    day = x["session"]
    snap = js(x)
    if day in cal[:n]:
        require(
            s.execute("select snapshot from days where session=?", (day,)).fetchone()[0] == snap,
            "conflicting duplicate",
        )
        return "skipped"
    require(n <= 252 and day == cal[n], "unexpected session or finished")
    local = now.astimezone(NY)
    stamp = dt.datetime.fromisoformat(x["capturedUTC"]).astimezone(NY)
    require(
        day == local.date().isoformat() == stamp.date().isoformat()
        and stamp.hour >= 16
        and stamp <= local
        and x["capturedUTC"].endswith(("Z", "+00:00")),
        "stale, future or premature",
    )
    require(
        x["verified"] is True
        and x["source"]
        and x["actionsReconciled"] is True
        and abs(x["rf"]) < 0.01,
        "feed not verified",
    )
    target = orders(x) if (not n or day[:7] != cal[n + 1][:7]) else {}
    if not n:
        target.update(SPY={"SPY": 1}, QQQ={"QQQ": 1})
    if not n or day[:4] != cal[n + 1][:4]:
        target["S"] = {"SPY": 0.3, "QQQ": 0.3}
    records = {}
    decisions = {}
    fills = []
    for scale in (1, 2):
        for name in c["accounts"]:
            k = name + "_" + str(scale)
            prev = last.get(k, dict(nav=1e5, cash=1e5, pos={}, peak=1e5))
            if name == "P":
                # P remains a distinct V31 ledger. Do not approximate intraday stop or trim events.
                p = x["P"][str(scale)]
                require(
                    p["session"] == day
                    and p["basisHash"] == c["sources"]["../alpha31/freeze.json"]
                    and p["bps"] == 5 * scale
                    and p["priorNAV"] == prev["nav"]
                    and p["nav"] > 0,
                    "frozen P source mismatch",
                )
                require(
                    isinstance(p["decisions"], list)
                    and isinstance(p["fills"], list)
                    and (n or (not p["fills"] and p["nav"] == 1e5)),
                    "P receipt",
                )
                decisions[k] = p["decisions"]
                fills.extend([["P", scale, f] for f in p["fills"]])
                state = dict(nav=p["nav"], peak=max(prev["peak"], p["nav"]))
            else:
                state = execute(prev, x, name, scale, fills) if n else prev.copy()
                w = target.get(name) if n < 252 else None
                require(w is None or sum(w.values()) <= 1 + 1e-10, "budget")
                stocks = (set(state["pos"]) | set(w or {})) - set(etfs)
                forced = sorted(stocks - set(x["members"]))
                adv = {j: x["adv20"][j] for j in stocks}
                require(all(v > 0 for v in adv.values()), "missing ADV")
                state.update(target=w, exit=forced, adv=adv)
                decisions[k] = dict(nextOpen=cal[n + 1] if n < 252 else None, weights=w, exit=forced)
            state["drawdown"] = 1 - state["nav"] / state["peak"]
            state["review"] = state["drawdown"] >= 0.2
            records[k] = state
    row = (
        n,
        day,
        now.isoformat(),
        snap,
        js(records),
        js(decisions),
        js(fills),
        int(n in c["checkpoints"]),
    )
    s.execute("insert into days values (?,?,?,?,?,?,?,?,?)", row + (sha(link + js(row)),))
    return n


def step(db, file):
    raw = Path(file).read_text(encoding="utf8")
    now = dt.datetime.now(dt.timezone.utc)
    with sqlite3.connect(Path(db).resolve().as_uri() + "?mode=rw", uri=True) as s:
        try:
            s.execute("BEGIN IMMEDIATE")
            v = append(s, json.loads(raw), now)
            s.commit()
            return v
        except Exception as exc:
            s.rollback()
            s.execute("insert into rejects values(?,?,?)", (now.isoformat(), str(exc), sha(raw)))
            s.commit()
            raise


if __name__ == "__main__":
    mode, db, *args = sys.argv[1:]
    if mode == "init":
        init(db, args[0])
    elif mode == "ingest":
        print(step(db, args[0]))
    elif mode in ("status", "watch"):
        while True:
            with sqlite3.connect(Path(db).resolve().as_uri() + "?mode=ro", uri=True) as con:
                c, cal, n, last, link = check(con)
            if mode == "status" or n > 252:
                print(
                    js(
                        dict(
                            sessions=max(n - 1, 0),
                            anchor=n > 0,
                            checkpoints=[k for k in c["checkpoints"] if k < n],
                            nav={k: r["nav"] for k, r in last.items()},
                            digest=link,
                        )
                    )
                )
                break
            f = Path(args[0]) / (cal[n] + ".json")
            if f.exists():
                print(step(db, f), flush=True)
            else:
                time.sleep(60)
    else:
        raise ValueError("init, ingest, status, watch")

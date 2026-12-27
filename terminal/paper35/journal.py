"""One atomic transaction per packet. Rollback on crash, isolate business rejects."""

from core import *
from analysis35 import checkpoint, monitor
import os, sqlite3, urllib.request, urllib.parse, hashlib


def clock():
    return dt.datetime.now(UTC)


def digest(path):
    return sha(path.read_text(encoding="utf8"))


def manifest():
    return {
        str(k): digest(ROOT / k)
        for k in (
            "core.py",
            "analysis35.py",
            "journal.py",
            "rules.json",
            "references.json",
            "../trend34/forward.json",
            *("../trend34/" + p for p in V34["sources"]),
        )
    }


def registry():
    r = json.loads((ROOT / "registry.json").read_bytes())
    require(r["files"] == manifest(), "frozen code changed")
    return r


def register(revision):
    require(
        len(revision) == 40 and all(c in "0123456789abcdef" for c in revision),
        "source SHA",
    )
    files = manifest()
    now = clock().isoformat()
    accounts = {}
    for name in NAMES:
        for scale in V34["scales"]:
            k = f"{name}_{scale}"
            a = dict(
                model=name,
                version={
                    "P": "3.1",
                    "S": "3.1",
                    "Band1": "3.4",
                    "Weekly200": "3.4",
                }.get(name, "3.3"),
                capital=V34["notional"],
                scale=scale,
                researchOnly=name in ("Band1", "Weekly200"),
                experiment="paper35-" + k,
                registeredUTC=now,
                commit=revision,
            )
            a["configHash"] = sha(js([files, a]))
            accounts[k] = a
    with (ROOT / "registry.json").open("x", encoding="utf8") as f:
        json.dump(
            dict(
                version=RULE["version"],
                registeredUTC=now,
                files=files,
                accounts=accounts,
            ),
            f,
            indent=2,
        )


def connect(folder, new=False, fixture=False):
    folder.mkdir(parents=True, exist_ok=True)
    file = folder / ("fixtures.db" if fixture else "paper.sqlite")
    if not new:
        require(file.is_file(), "init first")
    s = sqlite3.connect(file, timeout=45)
    s.execute("pragma synchronous=FULL")
    if new:
        with s:
            s.execute("BEGIN IMMEDIATE")
            for table, columns in dict(
                windows="day text, packet text primary key, body text, digest text",
                lock="id integer primary key check(id=1), cfg text, created text, fixture int",
                raw="hash text primary key, session text, retrieved text, data blob",
                days="account text, n int, day text, packet text, stamp text, data text, link text, primary key(account,n), unique(account,day)",
                errors="day text, account text, reason text, seen text, packet text, unique(day,account,reason,packet)",
                checks="account text, n int, result text, primary key(account,n)",
                runs="stamp text,day text,status text",
                validated="packet text,account text,summary text,primary key(packet,account)",
            ).items():
                s.execute(f"create table if not exists {table}({columns})")
                for action in ("update", "delete"):
                    s.execute(
                        f"create trigger if not exists immutable_{table}_{action} before {action} on {table} begin select raise(abort,'immutable');end"
                    )
            s.execute(
                "insert or ignore into lock values(1,?,?,?)",
                (js(registry()), clock().isoformat(), fixture),
            )
    check(s, fixture)
    return s


def check(s, fixture=False):
    cfg, start, test = s.execute("select cfg,created,fixture from lock").fetchone()
    require(js(registry()) == cfg and bool(test) == fixture, "experiment lock")
    require(s.execute("pragma quick_check").fetchone()[0] == "ok", "database integrity")
    return max(stamp(start), stamp(registry()["registeredUTC"]))


def paths(s):
    rows = {k: [] for k in registry()["accounts"]}
    links = {}
    accounts = registry()["accounts"]
    for k, n, d, h, t, body, link in s.execute("select * from days order by account,n"):
        last = links.get(k, sha(js(accounts[k])))
        require(
            n == len(rows[k]) and sha(js([last, k, n, d, h, t, body])) == link,
            "audit chain",
        )
        a = json.loads(body)
        require(a["day"] == d and n == a["n"], "session mismatch")
        rows[k].append(a)
        links[k] = link
    return rows, links


def strict(b):
    def pairs(items):
        d = dict(items)
        require(len(items) == len(d), "duplicate key")
        return d

    x = json.loads(b, object_pairs_hook=pairs)
    js(x)
    require(isinstance(x, dict), "packet")
    return x


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        raise ValueError("feed redirect refused")


def fetch(folder, d):
    file = folder / "inbox" / (d + ".json")
    if file.is_file():
        return file.read_bytes()
    url = os.getenv("PAPER_FEED_URL", "")
    require(
        urllib.parse.urlsplit(url).scheme == "https",
        "missing verified inbox / HTTPS endpoint",
    )
    req = urllib.request.Request(url.rstrip("/") + "/" + d + ".json")
    if os.getenv("PAPER_FEED_TOKEN"):
        req.add_header("Authorization", "Bearer " + os.environ["PAPER_FEED_TOKEN"])
    with urllib.request.build_opener(NoRedirect).open(req, timeout=30) as res:
        b = res.read(16000001)
        require(len(b) <= 16000000, "packet too large")
        return b


def reject(s, d, k, why, h, t):
    s.execute("insert or ignore into errors values(?,?,?,?,?)", (d, k, why, t, h))


def packet(x, d, now, fixture=False, recover=False):
    require(
        x["session"] == d
        and x["verified"] is True
        and x["source"]
        and x["actionsReconciled"] is True,
        "unverified packet",
    )
    require(close(d) <= stamp(x["capturedUTC"]) <= now, "premature / future snapshot")
    require(
        x["kind"]
        in (
            ["fixture"]
            if fixture
            else (["observed", "reconstructed"] if recover else ["observed"])
        ),
        "source class mismatch",
    )
    if not recover:
        require(stamp(x["capturedUTC"]).astimezone(NY).date() == date(d), "late packet")
    require(x.get("calendarConfirmed") is True, "venue closure not confirmed")


def validate_history(x, prev, name, following):
    d = x["session"]
    if not (
        (name in ("B", "Band1", "ETFtrend") and (not prev or d[:7] != following[:7]))
        or (
            name == "Weekly200"
            and (
                not prev
                or date(d).isocalendar()[:2] != date(following).isocalendar()[:2]
            )
        )
    ):
        return
    days = x["historyDays"]
    require(
        len(days) == 200
        and days[-1] == d
        and all(adjacent(a) == b for a, b in zip(days, days[1:]))
        and close(days[0]),
        "history sessions",
    )
    for k in ETF:
        b = bar(x, k)
        require(
            near(x["etfHistory"][k][-2], b["priorAdjusted"]), "history continuity " + k
        )


def validate_movements(prev, a, x):
    if not prev:
        return
    q = {
        x.get("aliases", {}).get(k, k): v["quantity"]
        for k, v in prev["positions"].items()
    }
    for e in a["events"]:
        k = e["symbol"]
        if "settlement" in e:
            del q[k]
        else:
            q[k] = q[k] * e["split"] + e["dividend"] / e["reinvestPrice"]
    for f in a["fills"]:
        k = f["symbol"]
        q[k] = q.get(k, 0) + f["quantity"]
    require(
        all(
            near(q.get(k, 0), a["positions"].get(k, {}).get("quantity", 0))
            for k in set(q) | set(a["positions"])
        ),
        "unexpected position change",
    )
    expected = (
        prev["cash"]
        + a["interest"]
        - prev["interest"]
        + sum(e.get("settlement", 0) for e in a["events"])
        - sum(f["quantity"] * f["simulated"] + f["fee"] for f in a["fills"])
    )
    require(near(expected, a["cash"]), "cash movement")


def run(s, d, get, *, recover=False, fixture_time=None, interrupt=False):
    fixture = fixture_time is not None
    now = fixture_time or clock()
    local = now.astimezone(NY)
    close_time = close(d)
    if close_time is None:
        with s:
            s.execute("insert into runs values(?,?,?)", (now.isoformat(), d, "closed"))
        return "closed"
    require(
        close_time <= now and (recover or d == local.date().isoformat()),
        "premature or stale execution",
    )
    if recover:
        require(d < local.date().isoformat(), "recovery only for past sessions")
    with s:
        s.execute("begin immediate")
        start = check(s, fixture)
        rows, links = paths(s)
        if not fixture:
            require(start < close_time, "registration after close")
        todo = {
            k: v
            for k, v in rows.items()
            if len(v) <= 252 and (not v or v[-1]["day"] < d)
        }
        if not todo:
            s.execute(
                "insert into runs values(?,?,?)",
                (now.isoformat(), d, "duplicate or complete"),
            )
            return "duplicate or complete"
        h = ""
        t = now.isoformat()
        try:
            b = get()
            now = fixture_time or clock()
            t = now.isoformat()
            require(
                recover or now.astimezone(NY).date() == date(d),
                "retrieval past deadline",
            )
            h = hashlib.sha256(b).hexdigest()
            s.execute("insert or ignore into raw values(?,?,?,?)", (h, d, t, b))
            x = strict(b)
            packet(x, d, now, fixture, recover)
            if not fixture:
                require(stamp(x["capturedUTC"]) >= start, "pre-registration")
            if s.execute(
                "select 1 from days where day=? and packet<>?", (d, h)
            ).fetchone():
                require(
                    x.get("correctionReason"), "revised packet requires explanation"
                )
        except Exception as ex:
            reason = (
                str(ex) if type(ex) in (ValueError, KeyError) else type(ex).__name__
            )
            reject(s, d, "*", reason, h, t)
            s.execute("insert into runs values(?,?,?)", (t, d, "blocked"))
            return "blocked"
        try:
            extend_window(s, x, d, h)
        except (
            ValueError,
            TypeError,
            IndexError,
            KeyError,
            ArithmeticError,
            AttributeError,
        ) as ex:
            reject(s, d, "history", str(ex)[:180], h, t)
            x.pop("etfHistory", None)
        accounts = registry()["accounts"]
        failures = 0
        done = []
        for k, v in todo.items():
            n = len(v)
            name, scale = k.rsplit("_", 1)
            prev = v[-1] if v else {}
            try:
                if n:
                    expected = adjacent(prev["day"])
                    require(expected == d, "missed session " + expected)
                elif recover:
                    raise ValueError("no backfilled registration")
                if n < 252:
                    validate_history(x, prev, name, adjacent(d))
                a = step(prev, x, name, int(scale), n)
                validate_movements(prev, a, x)
                origin = (
                    "TEST FIXTURES"
                    if fixture
                    else (
                        "RECONSTRUCTED"
                        if recover or prev.get("origin") == "RECONSTRUCTED"
                        else "FORWARD"
                    )
                )
                a.update(origin=origin, decisionUTC=t, source=x["source"], packet=h)
                body = js(a)
            except (
                ValueError,
                TypeError,
                IndexError,
                KeyError,
                ArithmeticError,
                AttributeError,
            ) as ex:
                failures += 1
                reject(s, d, k, str(ex)[:200], h, t)
                continue
            link = sha(
                js(
                    [
                        links.get(k, sha(js(accounts[k]))),
                        k,
                        n,
                        d,
                        h,
                        t,
                        body,
                    ]
                )
            )
            s.execute(
                "insert into days values(?,?,?,?,?,?,?)", (k, n, d, h, t, body, link)
            )
            s.execute(
                "insert into validated values(?,?,?)",
                (
                    h,
                    k,
                    js(
                        dict(
                            session=d,
                            source=x["source"],
                            captured=x["capturedUTC"],
                            symbols=a.get("ids", {}),
                            correction=x.get("correctionReason"),
                        )
                    ),
                ),
            )
            v.append(a)
            done.append(k)
            if interrupt:
                raise RuntimeError("interrupted")
        for k in done:
            n = len(rows[k]) - 1
            if n in V34["checkpoints"]:
                name, scale = k.rsplit("_", 1)
                bench = rows["Mix_" + scale]
                errors = s.execute(
                    "select count(*) from errors where account in (?, '*')", (k,)
                ).fetchone()[0]
                result = checkpoint(rows[k], bench, name, errors)
                s.execute("insert into checks values(?,?,?)", (k, n, js(result)))
        status = "blocked" if not done else ("partial" if failures else "ok")
        s.execute("insert into runs values(?,?,?)", (t, d, status))
        return status


def audit(s):
    rows, _ = paths(s)
    for h, b in s.execute("select hash,data from raw"):
        require(hashlib.sha256(b).hexdigest() == h, "raw checksum")
    require(
        not s.execute(
            "select 1 from days left join raw on days.packet=raw.hash where raw.hash is null"
        ).fetchone(),
        "missing packet",
    )
    for v in rows.values():
        for a in v:
            nav = a["nav"]
            reconcile(a)
            require(near(nav, a["nav"]), "valuation")
    return sum(map(len, rows.values()))


def extend_window(s, x, d, h):
    # Rebase prior adjusted closes onto the latest split/dividend scale.
    # Never rewrite any earlier snapshot or use these prices for execution.
    if not all(k in x.get("bars", {}) for k in ETF):
        return
    if "etfHistory" not in x:
        prev = s.execute(
            "select body,digest from windows where day=? order by rowid desc limit 1",
            (adjacent(d, -1),),
        ).fetchone()
        if not prev:
            return
        require(sha(prev[0]) == prev[1], "window checksum")
        dates, hist, ids, closes = json.loads(prev[0])
        x["historyDays"] = dates[1:] + [d]
        x["etfHistory"] = {}
        for k in ETF:
            b = bar(x, k)
            require(
                ids[k] == b["id"] and near(closes[k], b["priorClose"]),
                "window identity",
            )
            factor = b["priorAdjusted"] / hist[k][-1]
            x["etfHistory"][k] = [v * factor for v in hist[k][1:]] + [b["adjusted"]]
    validate_history(x, {}, "ETFtrend", adjacent(d))
    for k in ETF:
        trend(x, k)
    body = js(
        [
            x["historyDays"],
            x["etfHistory"],
            {k: x["bars"][k]["id"] for k in ETF},
            {k: x["bars"][k]["close"] for k in ETF},
        ]
    )
    s.execute("insert or ignore into windows values(?,?,?,?)", (d, h, body, sha(body)))

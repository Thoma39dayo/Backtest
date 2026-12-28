import tempfile, unittest, concurrent.futures, copy, threading
from journal import *
from analysis35 import metrics, risk_contribution

D = "2026-12-28"


def when(d):
    return close(d).astimezone(UTC) + dt.timedelta(minutes=45)


def sample(d=D, o=100, c=101, prior=100):
    t = when(d).isoformat()
    xs = ["X" + str(i) for i in range(12)]
    b = {
        k: dict(
            session=d,
            id="ID" + k,
            complete=True,
            actionsVerified=True,
            availableUTC=t,
            open=o,
            high=max(o, c) + 1,
            low=min(c, o) - 1,
            close=c,
            adjusted=c,
            volume=100000 + date(d).day,
            priorClose=prior,
            priorAdjusted=prior,
            split=1,
            dividend=0,
        )
        for k in [*ETF, *xs]
    }
    dates = [d]
    while len(dates) < 200:
        dates.insert(0, adjacent(dates[0], -1))
    return dict(
        kind="fixture",
        session=d,
        capturedUTC=t,
        source="FIXTURE",
        actionsReconciled=True,
        calendarConfirmed=True,
        verified=True,
        bars=b,
        historyDays=dates,
        etfHistory={k: [97] * 198 + [prior, c] for k in ETF},
        rf=0.0001,
        rfUTC=t,
        rfSource="fixture",
        members=xs,
        membershipVerified=True,
        asOf=d,
        universeUTC=close(d).astimezone(UTC).isoformat(),
        formation={k: [100, 100 + i] for i, k in enumerate(xs)},
        adv20={k: 1e7 for k in xs},
    )


def send(s, x, **kwargs):
    d = x["session"]
    return run(s, d, lambda: js(x).encode(), fixture_time=when(d), **kwargs)


class Tests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.p = Path(self.tmp.name)
        self.s = connect(self.p, True, True)
        self.x = sample()
        self.d = adjacent(D)
        self.y = sample(self.d, 110, 109, 101)

    def tearDown(self):
        self.s.close()
        self.tmp.cleanup()

    def test_calendar(self):
        assert not close("2027-01-01") and not close("2027-03-26")
        assert close("2027-11-26").hour == 13
        assert [
            close(d).astimezone(UTC).hour for d in ["2027-03-12", "2027-03-15"]
        ] == [21, 20]
        assert adjacent("2026-12-31") == "2027-01-04"
        with self.assertRaises(ValueError):
            close("2029-01-01")

    def test_twice_restart(self):
        for x in [self.x, self.y, self.y]:
            send(self.s, x)
        self.s.close()
        self.s = connect(self.p, fixture=True)
        a = paths(self.s)[0]
        assert audit(self.s) == 36 and not a["P_1"]
        first, last = a["SPY_1"]
        assert not first["fills"] and len(last["fills"]) == 1
        f = last["fills"][0]
        assert f["simulated"] == 110 and f["expected"] == 101 and near(last["cash"], 10)
        assert near(last["nav"], 10 + 1e5 / 1.0005 * 109 / 110)
        assert a["SPY_2"][1]["fees"] > last["fees"]
        assert near(a["S_1"][1]["cash"], 39970)
        assert all(b["origin"] == "TEST FIXTURES" for b in a["S_1"])
        assert self.s.execute("select count(*) from raw").fetchone()[0] == 2

    def test_conflicting_packet(self):
        send(self.s, self.x)
        self.x["source"] = "revised"
        assert send(self.s, self.x) == "blocked" and audit(self.s) == 18

    def test_legacy_parity(self):
        for name in ("S", "ETFtrend", "M35", "B", "Mix", "SPY"):
            for scale in (1, 2):
                a = step({}, self.x, name, scale, 0)
                b = step(a, self.y, name, scale, 1)
                z = old.execute(
                    dict(
                        cash=1e5,
                        pos={},
                        target=a["pending"]["weights"],
                        exit=[],
                        adv=a["adv"],
                        peak=1e5,
                    ),
                    dict(
                        quotes={
                            k: [v["open"], v["close"]]
                            for k, v in self.y["bars"].items()
                        },
                        rf=self.y["rf"],
                    ),
                    name,
                    scale,
                    [],
                )
                assert near(b["nav"], z["nav"]) and near(b["cash"], z["cash"])

    def test_window(self):
        send(self.s, self.x)
        for k in ("historyDays", "etfHistory"):
            del self.y[k]
        send(self.s, self.y)
        assert self.s.execute("select count(*) from windows").fetchone()[0] == 2

    def test_isolate(self):
        del self.x["bars"]["SPY"]
        send(self.s, self.x)
        r = paths(self.s)[0]
        assert r["QQQ_1"] and r["M35_1"] and not r["S_1"]

    def test_future(self):
        self.x["capturedUTC"] = when(self.d).isoformat()
        assert send(self.s, self.x) == "blocked"
        with self.assertRaises(ValueError):
            run(self.s, D, lambda: None, fixture_time=close(D) - DAY)
        with self.assertRaises(ValueError):
            strict(b'{"a":2,"a":3}')

    def test_fields(self):
        for k, v in [
            ("volume", 0),
            ("adjusted", 103),
            ("high", 98),
            ("complete", False),
            ("session", self.d),
            ("actionsVerified", False),
            ("open", -1),
        ]:
            x = copy.deepcopy(self.x)
            x["bars"]["SPY"][k] = v
            with self.assertRaises(ValueError):
                bar(x, "SPY")

    def test_gap(self):
        send(self.s, self.x)
        send(self.s, sample(adjacent(self.d)))
        assert (
            audit(self.s) == 18
            and self.s.execute(
                "select count(*) from errors where reason like 'missed%'"
            ).fetchone()[0]
            == 18
        )

    def test_rollback(self):
        with self.assertRaises(RuntimeError):
            send(self.s, self.x, interrupt=True)
        assert audit(self.s) == 0
        send(self.s, self.x)
        assert audit(self.s) == 18

    def test_lock(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.s.execute('update lock set cfg="1"')
        with self.assertRaises(ValueError):
            check(self.s, False)

    def test_concurrency(self):
        def go(_):
            db = connect(self.p, fixture=True)
            try:
                return send(db, self.x)
            finally:
                db.close()

        with concurrent.futures.ThreadPoolExecutor(2) as pool:
            list(pool.map(go, range(2)))
        assert audit(self.s) == 18

    def test_actions(self):
        a = step({}, self.x, "SPY", 1, 0)
        b = step(a, self.y, "SPY", 1, 1)
        z = sample(adjacent(self.d), 53.5, 53.5, 109)
        z["bars"]["SPY"].update(split=2, dividend=1, priorAdjusted=53.5)
        c = step(b, z, "SPY", 1, 2)
        validate_movements(b, c, z)
        assert near(c["nav"], b["nav"] + 0.001) and near(
            c["dividends"], 2 * b["positions"]["SPY"]["quantity"]
        )
        z["settlements"] = {
            "SPY": dict(
                id="IDSPY",
                final=True,
                cashPerShare=110,
                evidence="fixture",
                session=z["session"],
                availableUTC=z["capturedUTC"],
            )
        }
        c = step(b, z, "SPY", 1, 2)
        validate_movements(b, c, z)
        assert not c["positions"] and near(
            c["nav"], b["nav"] + 0.001 + b["positions"]["SPY"]["quantity"]
        )

    def test_removal(self):
        a = step({}, self.x, "B", 1, 0)
        self.y["members"].remove("X9")
        b = step(a, self.y, "B", 1, 1)
        assert b["pending"]["exit"] == ["X9"]
        z = sample(adjacent(self.d), 108, 106, 109)
        c = step(b, z, "B", 1, 2)
        assert c["fills"][0]["quantity"] < 0 and "X9" not in c["positions"]

    def test_analytics(self):
        assert allocate([(0.5, {"X": 1}), (0.4, {"X": 1})]) == {"X": 0.9}
        assert near(
            sum(
                risk_contribution(
                    {"a": [1, 2, 3], "b": [1, 4, 2]}, {"a": 0.5, "b": 0.5}
                ).values()
            ),
            1,
        )
        send(self.s, self.x)
        send(self.s, self.y)
        v = paths(self.s)[0]["SPY_1"]
        m = metrics(v, v)
        assert (
            m["excess"] == 0
            and "Sharpe" not in m
            and near(m["total"], v[-1]["nav"] / 1e5 - 1)
        )
        v[-1]["dd"] = 0.21
        assert "drawdown critical" in monitor(v, v)

    def test_recovery(self):
        send(self.s, self.x)
        assert (
            run(
                self.s,
                self.d,
                lambda: js(self.y).encode(),
                fixture_time=when(adjacent(self.d)),
                recover=True,
            )
            == "partial"
        )
        assert audit(self.s) == 36
        with self.assertRaises(ValueError):
            packet(self.x, D, when(D))

    def test_receipt(self):
        self.x["P"] = {
            "1": dict(
                session=D,
                bps=5,
                basisHash=V34["sources"]["../alpha31/freeze.json"],
                priorNAV=100000,
                nav=100000,
                ledger=dict(
                    cash=100000,
                    positions={},
                    fees=0,
                    realized=0,
                    dividends=0,
                    interest=0,
                    pending={},
                    fills=[],
                    events=[],
                ),
            )
        }
        send(self.s, self.x)
        assert paths(self.s)[0]["P_1"] and not paths(self.s)[0]["P_2"]

    def test_checkpoint(self):
        send(self.s, self.x)
        send(self.s, self.y)
        base = paths(self.s)[0]["SPY_1"]
        rows = base[:1]
        d = D
        for n in range(1, 253):
            d = adjacent(d)
            rows.append(dict(base[1], day=d, n=n, ret=0.001 if n % 2 else -0.0002))
            if n in V34["checkpoints"]:
                assert (
                    checkpoint(rows, rows, "SPY", 0)["classification"]
                    == "Insufficient evidence"
                )
                # In-memory coverage of evidence classifier. No inserts.
                obs = [dict(x, origin="FORWARD") for x in rows]
                c = checkpoint(obs, obs, "SPY", 0)
                assert c["pairedDaily95"] == [0, 0] and not c["promotion"]
                assert ("CAGR" in c["metrics"]) == (n >= 126)

    def test_integer(self):
        from unittest.mock import patch

        with patch.dict(RULE, fractional=False):
            b = step(step({}, self.x, "Mix", 1, 0), self.y, "Mix", 1, 1)
            assert all(f["quantity"] == int(f["quantity"]) for f in b["fills"])

    def test_bad_inputs(self):
        for name, k in [("S", "SPY"), ("QQQ", "QQQ")]:
            z = copy.deepcopy(self.x)
            z["bars"][k].update(adjusted=150, close=150, high=151)
            with self.assertRaises(ValueError):
                step({}, z, name, 1, 0)
        z = copy.deepcopy(self.x)
        z["universeUTC"] = z["capturedUTC"]
        with self.assertRaises(ValueError):
            step({}, z, "M35", 1, 0)
        z = copy.deepcopy(self.y)
        del z["rf"]
        with self.assertRaises(ValueError):
            step(step({}, self.x, "SPY", 1, 0), z, "SPY", 1, 1)

    def test_ticker(self):
        a = step({}, self.x, "M35", 1, 0)
        b = step(a, self.y, "M35", 1, 1)
        z = sample(adjacent(self.d), 108, 106, 109)
        z["aliases"] = {"X9": "XYZ"}
        z["mappingEvidence"] = {"X9": "fixture"}
        z["bars"]["XYZ"] = z["bars"].pop("X9")
        z["members"].remove("X9")
        z["members"].append("XYZ")
        z["adv20"]["XYZ"] = 1e7
        c = step(b, z, "M35", 1, 2)
        validate_movements(b, c, z)
        assert "XYZ" in c["positions"] and not c["fills"]


if __name__ == "__main__":
    unittest.main()

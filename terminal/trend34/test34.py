"""Only in-memory or temporary fixtures for paper tests. No recorded returns."""

import tempfile, sqlite3, datetime as dt, unittest, json
from pathlib import Path
import forward as fw
from study import allocation, np, pd
from assess import boot


class Test(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root = Path(self.tmp.name)
        self.db = root / "test.sqlite"
        self.dates = pd.bdate_range("2027-01-04", periods=254).strftime("%Y-%m-%d").tolist()
        f = root / "calendar.json"
        f.write_text(json.dumps(self.dates))
        fw.init(self.db, f)
        self.dbc = sqlite3.connect(self.db)
        self.addCleanup(self.dbc.close)

    def fixture(self, n):
        d = self.dates[n]
        stamp = d + "T22:00:00Z"
        ids = [f"TEST{i}" for i in range(10)]
        h = fw.config()["sources"]["../alpha31/freeze.json"]
        p = {
            str(k): dict(
                session=d, bps=k * 5, basisHash=h, priorNAV=1e5, nav=1e5, fills=[], decisions=[]
            )
            for k in [1, 2]
        }
        return dict(
            session=d,
            capturedUTC=stamp,
            source="synthetic-test-only",
            verified=True,
            actionsReconciled=True,
            rf=0.0,
            members=ids,
            etfHistory={k: [90] * 199 + [100] for k in fw.etfs},
            quotes={k: [100, 100] for k in ids + fw.etfs},
            formation={k: [100, 120] for k in ids},
            adv20={k: 1e8 for k in ids},
            P=p,
        ), dt.datetime.fromisoformat(stamp)

    def post(self, n):
        return fw.append(self.dbc, *self.fixture(n))

    def test_252_checkpoints_and_stop(self):
        for n in range(253):
            self.assertEqual(self.post(n), n)
        self.assertEqual(
            [a[0] for a in self.dbc.execute("select n from days where checkpoint=1")],
            [63, 126, 189, 252],
        )
        with self.assertRaises(ValueError):
            self.post(253)

    def test_duplicate_and_conflict(self):
        self.post(0)
        self.assertEqual(self.post(0), "skipped")
        x, t = self.fixture(0)
        x["rf"] = 0.0001
        with self.assertRaises(ValueError):
            fw.append(self.dbc, x, t)

    def test_next_open_funding(self):
        self.post(0)
        self.assertEqual(self.dbc.execute("select fills from days").fetchone()[0], "[]")
        self.post(1)
        a = fw.check(self.dbc)[3]
        self.assertEqual(len(a), 14)
        self.assertGreater(a["B_1"]["nav"], a["B_2"]["nav"])
        self.assertAlmostEqual(a["SPY_1"]["nav"], 1e5 / 1.0005)
        self.assertGreaterEqual(a["B_1"]["cash"], 0)

    def test_missing_price_and_receipt(self):
        self.post(0)
        x, t = self.fixture(1)
        del x["quotes"]["TEST2"]
        with self.assertRaises(ValueError):
            fw.append(self.dbc, x, t)
        x, t = self.fixture(1)
        x["P"]["2"]["basisHash"] = "wrong"
        with self.assertRaises(ValueError):
            fw.append(self.dbc, x, t)
        self.assertEqual(fw.check(self.dbc)[2], 1)

    def test_future_gap(self):
        with self.assertRaises(ValueError):
            self.post(1)
        x, t = self.fixture(0)
        with self.assertRaises(ValueError):
            fw.append(self.dbc, x, t - dt.timedelta(hours=2))

    def test_lock(self):
        self.post(0)
        with self.assertRaises(sqlite3.IntegrityError):
            self.dbc.execute("delete from days")
        with self.assertRaises(sqlite3.IntegrityError):
            self.dbc.execute("update lock set digest='bad'")

    def test_risk(self):
        r = np.random.default_rng(34).normal(size=(150, 2)) * 0.01
        w = allocation(r, np.array([True, True]))["InvVol"]
        rc = w * (np.cov(r[-126:].T) @ w)
        self.assertAlmostEqual(rc[0], rc[1], 12)

    def test_paired(self):
        r = np.arange(175) / 1e5
        np.testing.assert_allclose(boot(r, r, 1000), 0)


if __name__ == "__main__":
    unittest.main(verbosity=2)

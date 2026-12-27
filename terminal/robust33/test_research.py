import unittest
from types import SimpleNamespace
from models import *


class Tests(unittest.TestCase):
    def fixture(self):
        dates = pd.bdate_range("2021-01-01", periods=12)
        one = np.ones((12, 2))
        return SimpleNamespace(
            d=dates,
            c=100 * one,
            o=100 * one,
            valid=one > 0,
            names=["a", "b"],
            adv=one * 1e7,
            sy=2,
            rf=np.zeros(12),
            univ={"SP": one > 0},
            peers=lambda t: [0, 1],
        )

    def sim(self, d, plan, **opts):
        return run(d, np.arange(1, 11), plan, trace=True, **opts)

    def test_gap(self):
        d = self.fixture()
        d.o[1, 0] = 125
        r = self.sim(d, {0: {0: 0.5}}, scale=0)
        self.assertAlmostEqual(r["a"][0, 0], 90000)
        self.assertEqual(r["fills"][0][:2], (0, 1))

    def test_no_future_open(self):
        d = self.fixture()
        d.c[1, 0] = 900
        d.valid[1, 0] = False
        a = self.sim(d, {0: {0: 0.5}}, scale=0)
        self.assertEqual(a["fills"][0][3], 500)
        self.assertEqual(a["stale"], 1)

    def test_delay(self):
        r = self.sim(self.fixture(), {0: {1: 1}}, delay=1)
        self.assertEqual(r["fills"][0][:2], (0, 2))

    def test_reject_overspend(self):
        with self.assertRaises(ValueError):
            self.sim(self.fixture(), {0: {0: 0.8, 1: 0.4}})

    def test_no_short(self):
        with self.assertRaises(ValueError):
            self.sim(self.fixture(), {0: {0: -0.1}})

    def test_roundtrip(self):
        a = self.sim(self.fixture(), {0: {0: 0.5}, 1: {}}, impact=False)
        self.assertAlmostEqual(a["a"][-1, 0], 99950)
        self.assertAlmostEqual(a["closed"][0][0], -50)

    def test_cash_never_borrowed(self):
        d = self.fixture()
        d.o[4, 0] = 40
        a = self.sim(d, {0: {0: 1}, 3: {1: 1}}, scale=3)
        self.assertLessEqual(a["a"][:, 2].max(), 1 + 1e-10)

    def test_net(self):
        a = self.sim(self.fixture(), {0: {0: 0.5}, 2: {0: 0.5}}, scale=0)
        self.assertEqual(len(a["fills"]), 1)

    def test_inactive(self):
        d = self.fixture()
        d.univ["SP"][1:, 0] = False
        a = self.sim(d, {0: {0: 0.5}, 3: {0: 0.4}})
        self.assertEqual(len(a["fills"]), 2)
        self.assertEqual(a["fills"][1][1], 2)

    def test_unavailable(self):
        d = self.fixture()
        d.o[1, 0] = np.nan
        self.assertEqual(self.sim(d, {0: {0: 0.5}})["fills"], [])

    def test_cash(self):
        d = self.fixture()
        d.rf[:] = 0.0001
        self.assertAlmostEqual(self.sim(d, {})["a"][-1, 0], 100000 * (1.0001**10))

    def test_no_intraday_cash_sizing(self):
        d = self.fixture()
        d.rf[1] = 0.02
        self.assertEqual(self.sim(d, {0: {0: 1}}, scale=0)["fills"][0][3], 1000)

    def test_impact(self):
        self.assertGreater(fee_rate(1e5, 2000, 1, True), fee_rate(1e9, 2000, 1, True))
        self.assertAlmostEqual(fee_rate(1e8, 10, 2, False), 0.001)

    def test_beta_past(self):
        x = np.random.default_rng(2).normal(0, 0.01, 140)
        r = x * 0.6
        w = risk_targets(r, x, x * 0, "beta")
        self.assertAlmostEqual(w[62], 0.6)
        r[95:] *= 4
        self.assertTrue(np.allclose(risk_targets(r, x, x * 0, "beta")[:95], w[:95]))

    def test_vol_cap(self):
        x = np.arange(100) * 0.0001
        self.assertEqual(risk_targets(x * 3, x, x * 0, "vol")[-1], 1.0)

    def test_cov(self):
        x = np.random.default_rng(1).normal(0, 0.01, 250)
        a = hac(0.0001 + 0.55 * x, x, ["b"])
        self.assertAlmostEqual(a["b"], 0.55)
        self.assertAlmostEqual(a["alpha"], 2.52)

    def test_blocks(self):
        r = np.arange(80) * 0.0001
        a = paired(r, r, paths=10)
        self.assertTrue(np.allclose(a[1], 0))
        self.assertTrue(np.array_equal(a[0], paired(r, r, paths=10)[0]))

    def test_holm(self):
        self.assertTrue(np.allclose(holm(np.array([0.04, 0.003, 0.05])), [0.08, 0.009, 0.08]))

    def test_erc(self):
        x = np.random.default_rng(3).normal(size=(150, 4)) * [0.4, 1, 2, 4]
        w = rc_weights(x)
        self.assertTrue((w > 0).all())
        self.assertAlmostEqual(w.sum(), 1)
        self.assertGreater(w[0], w[3])

    def test_scores(self):
        x = np.random.default_rng(1).normal(0, 0.01, (300, 18))
        p = 100 * np.cumprod(1 + x, axis=0)
        d = SimpleNamespace(
            gap=np.full_like(p, -1),
            c=p,
            rt=x,
            h=p + 1,
            l=p - 1,
            spy=10,
            dollar=p * 1e5,
            peers=lambda t: np.tile(np.arange(11, 17), 3),
        )
        s = scores(d, 260, np.arange(10))
        p[261:] = 100000
        self.assertEqual(set(s), set(cfg["factors"]))
        for k, a in scores(d, 260, np.arange(10)).items():
            np.testing.assert_allclose(a, s[k])

    def test_history(self):
        d = self.fixture()
        d.gap = np.full((12, 2), -1)
        d.gap[5, 1] = 4
        self.assertEqual(eligible(d, 5, "SP", 3).tolist(), [0])


if __name__ == "__main__":
    unittest.main(verbosity=2)

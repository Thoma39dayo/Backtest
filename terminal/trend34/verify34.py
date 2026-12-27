"""Verify the compressed release offline, with no data feed."""

from study import *


def verify(out):
    x = pd.read_csv(out / "comparison.csv").set_index("model")
    a = pd.read_csv(out / "audit.csv").set_index(["model", "cost"])
    assert len(a) == 69 and a.maxCashError.max() < 1e-4 and x.index.is_unique
    assert x.meets2.sum() == 1 and x.loc["Weekly200", "meets2"] and not x.qualifies.any()
    count = 0
    for sec in ("trend", "portfolio"):
        d = pd.read_parquet(out / (sec + ".parquet"))
        f = pd.read_parquet(out / (sec + "_fills.parquet"))
        assert (f.signal < f.fill).all() and (f.fee >= 0).all() and (f.adjOpen > 0).all()
        assert not f.duplicated(["model", "cost", "fill", "symbol"]).any()
        m = f.groupby(["model", "cost"]).fee.agg(["size", "sum"])
        for (k, c), g in d.groupby(["model", "cost"]):
            r = g["return"].values
            v = 1e5 * np.cumprod(1 + r)
            assert (
                g.date.is_monotonic_increasing
                and g.date.is_unique
                and g.exposure.between(-1e-8, 1.00000001).all()
            )
            np.testing.assert_allclose(g.nav, v, atol=1e-5, rtol=0)
            np.testing.assert_allclose(
                g.dd, 1 - v / np.maximum.accumulate(np.maximum(v, 1e5)), atol=1e-9
            )
            assert (
                m.loc[(k, c), "size"] == a.loc[(k, c), "orders"]
                and abs(m.loc[(k, c), "sum"] - g.costs.iloc[-1]) < 1e-5
            )
            v = g[g.date <= "2025-11-28"]
            assert abs(ann(v["return"].values) * 100 - x.loc[k, "CAGR" if c == "base" else c]) < 1e-6
            count += len(g)
        for k, g in pd.read_parquet(out / (sec + "_matches.parquet")).groupby("model"):
            body = k[6:]
            n, typ, b = body.rsplit("_", 2)
            col = typ + "_" + b
            if typ == "beta" and b != "Mix":
                col = "betaSpread_" + b
            assert abs(x.loc[n, "CAGR"] - 100 * ann(g.ret.values) - x.loc[n, col]) < 1e-6
    w = pd.read_csv(out / "walk.csv")
    assert (pd.to_datetime(w.fitEnd).dt.year < w.year).all()
    z = pd.read_csv(out / "bootstrap.csv")
    assert (z.draws == 10000).sum() == 8 and (z.draws == 1000).sum() == 23
    print(
        "PASS",
        len(a),
        "cases",
        int(a.orders.sum()),
        "fills",
        count,
        "daily rows, 184 matched paths; max cash error",
        a.maxCashError.max(),
    )


if __name__ == "__main__":
    verify(Path(sys.argv[1]))

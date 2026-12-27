"""End-to-end synthetic lifecycle. Test database is never a production input."""

from test35 import *
from contextlib import closing


def exercise():
    with tempfile.TemporaryDirectory() as directory, closing(
        connect(Path(directory), True, True)
    ) as s:
        d = D
        price = 100
        for n in range(253):
            x = sample(d, price, price + 1 if n % 2 else price - 1, price)
            price = x["bars"]["SPY"]["close"]
            if n:
                del x["historyDays"], x["etfHistory"]
            for i in [1, 2]:
                x.setdefault("P", {})[str(i)] = dict(
                    session=d,
                    bps=5 * i,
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
            assert send(s, x) == "ok", list(
                s.execute("select account,reason from errors limit 3")
            )
            if n in (0, 1, 63, 126, 189, 252):
                assert send(s, x) == "duplicate or complete"
            d = adjacent(d)
        assert send(s, sample(d)) == "duplicate or complete"
        count = audit(s)
        assert count == 5060
        for n in V34["checkpoints"]:
            assert (
                s.execute("select count(*) from checks where n=?", (n,)).fetchone()[0]
                == 20
            )
        assert all(
            a["origin"] == "TEST FIXTURES" for v in paths(s)[0].values() for a in v
        )
        print(
            "TEST FIXTURES only. Day 0 + 252,",
            count,
            "ledger snapshots, 80 checks, six retries, day 253 refused, reconciliation OK",
        )


if __name__ == "__main__":
    exercise()

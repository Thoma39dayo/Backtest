"""Transport and recovery drills. Mock clock and ephemeral local state only."""

from test35 import D, when, sample
from journal import *
from contextlib import closing
from unittest.mock import patch
import unittest, tempfile


class DryRun(unittest.TestCase):
    def test_transfer(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp)
            with patch.dict(os.environ, PAPER_FEED_URL="http://invalid.local"):
                with self.assertRaises(ValueError):
                    fetch(p, D)
            with patch.dict(os.environ, PAPER_FEED_URL="https://invalid.local"), patch(
                "urllib.request.build_opener"
            ) as mock:
                mock.return_value.open.return_value.__enter__.return_value.read.return_value = (
                    b"{}"
                )
                assert fetch(p, D) == b"{}"
                assert (
                    mock.return_value.open.call_args.args[0].full_url
                    == "https://invalid.local/" + D + ".json"
                )

    def test_dryrun(self):
        with tempfile.TemporaryDirectory() as tmp, patch("journal.clock") as clock:
            p = Path(tmp)
            d = D
            # Choose a date after code registration even if tests are run on a later machine.
            clock.return_value = stamp(registry()["registeredUTC"])
            with closing(connect(p, True)) as db:
                (p / "inbox").mkdir()
                clock.return_value = when(d)
                assert run(db, d, lambda: fetch(p, d)) == "blocked"
                assert audit(db) == 0
                x = sample()
                assert run(db, d, lambda: js(x).encode()) == "blocked"
                x["kind"] = "observed"
                (p / "inbox" / (d + ".json")).write_text(js(x))
                assert run(db, d, lambda: fetch(p, d)) == "partial"
                day1 = adjacent(d)
                day2 = adjacent(day1)
                clock.return_value = when(day2)
                y = sample(day1, 101, 102, 101)
                y["kind"] = "reconstructed"
                assert run(db, day1, lambda: js(y).encode(), recover=True) == "partial"
                z = sample(day2, 102, 103, 102)
                z["kind"] = "observed"
                assert run(db, day2, lambda: js(z).encode()) == "partial"
                rows = paths(db)[0]["SPY_1"]
                assert [r["origin"] for r in rows[1:]] == ["RECONSTRUCTED"] * 2
                assert audit(db) == 54


if __name__ == "__main__":
    unittest.main()

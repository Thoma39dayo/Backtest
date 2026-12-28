"""Build a single, self-contained interactive research report."""

import base64, gzip, json, sys
from pathlib import Path
import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent


def table(p):
    return json.loads(pd.read_csv(p).to_json(orient="records", double_precision=7))


def payload(root):
    keys = "comparison matches costs factors regimes validation coverage walk protection legacy legacy_matches legacy_alpha martin correlation by_year regressions contributions legacy_sector terminal_gaps accounting".split()
    data = {k: table(root / (k + ".csv")) for k in keys}
    data["paths"] = {}
    data["sectors"] = {}
    data["mc"] = {}
    frame = pd.read_csv(root / "daily.csv.gz", usecols=["model", "cost", "date", "return", "exposure"])
    daily = frame[(frame.model == "SPY") & (frame.cost == "base")]
    long = frame[(frame.model == "Long_SPY") & (frame.cost == "base")]
    data["dates"] = long.date.to_list()
    bills = frame[(frame.model == "Long_Bills") & (frame.cost == "base")]
    assert bills.date.to_list() == data["dates"]
    data["rf"] = bills["return"].to_list()
    data["reg"] = pd.read_csv(root / "market_states.csv").regime.to_list()
    for (name, s), g in frame.groupby(["model", "cost"], sort=False):
        if name.startswith("Sleeve_"):
            continue
        path = np.column_stack(
            [np.rint(g["return"].to_numpy() * 1e8), np.rint(g.exposure.to_numpy() * 1e5)]
        ).astype("<i4")
        data["paths"][name + "|" + s] = [
            data["dates"].index(g.date.iloc[0]),
            base64.b64encode(gzip.compress(path.tobytes(), compresslevel=5, mtime=0)).decode(),
        ]
    a = pd.read_csv(root / "exposures.csv.gz")
    for k, g in a[a.cost == "base"].groupby("model"):
        data["sectors"][k] = (
            (100 * g.groupby("proxy").weight.sum() / g.date.nunique())
            .round(2)
            .sort_values(ascending=False)
            .to_dict()
        )
    for k, g in pd.read_csv(root / "montecarlo.csv").groupby("model"):
        v, e = np.histogram(g.CAGR, bins=24)
        data["mc"][k] = [v.tolist(), e.round(2).tolist()]
    return data


if __name__ == "__main__":
    root = Path(sys.argv[1])
    db = payload(root)
    theme = (HERE.parents[1] / "client/src/tailwind-theme.css").read_text(encoding="utf-8").split("}")[
        0
    ] + "}"
    template = (HERE / "report.html").read_text(encoding="utf-8")
    serialized = json.dumps(db, ensure_ascii=False, allow_nan=False, separators=(",", ":")).replace(
        "<", "\\u003c"
    )
    with (root / "Backtest_V33.html").open("x", encoding="utf-8") as f:
        f.write(template.replace("/*THEME*/", theme).replace("/*PAYLOAD*/", serialized))

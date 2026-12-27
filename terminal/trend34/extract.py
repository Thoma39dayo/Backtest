import sys
import pandas as pd
from pathlib import Path

for file in ["daily", "trades"]:
    a = []
    for d in pd.read_csv(sys.argv[1] + "/" + file + ".csv.gz", chunksize=180000):
        a.append(
            d[
                d.model.isin(
                    ["SPY", "QQQ", "Mix", "Bills", "M35", "M100", "B", "ETFtrend", "Absolute", "Dual"]
                    + [
                        "Long_" + k
                        for k in ["SPY", "QQQ", "Mix", "Bills", "ETFtrend", "Absolute", "Dual"]
                    ]
                )
                & d.cost.isin(["base", "double", "delay"])
            ]
        )
    pd.concat(a).to_parquet(sys.argv[2] + "/" + file + "33.parquet", index=False)

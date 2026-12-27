"""Revalue terminal receivables without synthetic prices or changes to account history."""

from study import *
from prepare import MAP, EXTRA

SEC = "https://www.sec.gov/Archives/edgar/data/"
terms = {
    "JNPR": (
        "0001043604",
        "2025-07-02",
        "2025-07-02",
        40.0,
        "cash",
        SEC + "1043604/000119312525154400/d912160d8k.htm",
    ),
    "WBA": (
        "0001618921",
        "2025-08-28",
        "2025-08-28",
        11.45,
        "cash plus one unvalued DAP right",
        SEC + "1618921/000119312525190603/d87240d8k.htm",
    ),
    "DFS": (
        "0001393612",
        "2025-05-18",
        "2025-05-19",
        1.0192,
        "COF shares at next raw open",
        SEC + "927628/000119312525122059/d934475d8k.htm",
    ),
    "SIVB": (
        "0000719739",
        "2024-11-07",
        "",
        0.0,
        "common cancelled; no plan distribution, delisting return unknown",
        "https://www.finra.org/sites/default/files/2024-11/UPC-82-2024-SIVBQ%2CSIVPQ.pdf",
    ),
}


def main(raw, old, out):
    g = pd.read_csv(old / "gaps.csv")
    e = pd.read_csv(old / "exceptions.csv").set_index("symbol")
    tab = (
        g.groupby("symbol")
        .agg(
            universes=("universe", lambda s: "|".join(s)),
            missingAcrossLists=("missing", "sum"),
            invalid=("invalid", "sum"),
            largeMoves=("largeMoves", "sum"),
        )
        .join(e, how="outer")
    )
    tab["securityID"] = ""
    for k, v in (MAP | EXTRA).items():
        tab.loc[k, "alias"] = v
    for k, v in terms.items():
        tab.loc[k, ["issuerCIK", "effective", "markDate", "termsPerShare", "treatment", "evidence"]] = v
    tab["status"] = np.where(
        tab.alias.notna(),
        "V33 historical link",
        np.where(
            tab.missingAcrossLists.fillna(0) + tab.expected.fillna(0) > 0, "unresolved", "no gap flagged"
        ),
    )
    for k in terms:
        tab.loc[k, "status"] = "terms verified, partial record"
    tab.index.name = "symbol"
    tab.to_csv(out / "security_master.csv")
    gaps = pd.read_csv(old / "terminal_gaps.csv")
    runs = pd.read_csv(old / "all_runs.csv").set_index(["model", "cost"])
    assert not set(gaps.model) & {"B", "M35", "M100", "ETFtrend"}
    marks = pd.read_parquet(raw / "marks.parquet").set_index(["symbol", "date"])
    rf = ff(raw / (FF[1] + ".zip")).RF
    rows = []
    for z in gaps.itertuples():
        k = z.symbol
        _, effect, d, price, rule, url = terms[k]
        last = marks.loc[(k, z.lastValid), "adj_close"]
        units = z.dollars / last
        if k == "DFS":
            price *= marks.loc[("COF", d), "open"]
        b = runs.loc[(z.model, z.cost)]
        carry = (1 + rf.loc[(rf.index > pd.Timestamp(d)) & (rf.index <= pd.Timestamp(b.end))]).prod()
        final = b.final - z.dollars + units * price * carry
        assert np.isfinite(final) and final > 0 and z.lastValid < effect
        rows.append(
            dict(
                model=z.model,
                cost=z.cost,
                symbol=k,
                event=effect,
                markDate=d,
                lastPrice=last,
                units=units,
                oldValue=z.dollars,
                perShare=price,
                eventValue=units * price,
                carryFactor=carry,
                baseCAGR=b.CAGR,
                markedCAGR=100 * ((final / 1e5) ** (252 / b.days) - 1),
                deltaUSD=final - b.final,
                rule=rule,
                source=url,
            )
        )
    save(rows, out / "corrections.csv")
    print(
        pd.DataFrame(rows)
        .query("cost=='base'")[["model", "baseCAGR", "markedCAGR", "deltaUSD"]]
        .round(4)
        .to_string(index=False)
    )


if __name__ == "__main__":
    main(*map(Path, sys.argv[1:]))

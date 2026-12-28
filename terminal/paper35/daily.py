"""Local and GitHub Actions entry point. Never provide a production clock override."""

from journal import *
from analysis35 import metrics
import argparse
from contextlib import closing


def view(s):
    check(s)
    audit(s)
    rows, _ = paths(s)
    cfg = registry()
    runs = list(
        s.execute("select stamp,day,status from runs order by rowid desc limit 20")
    )
    errors = list(
        s.execute(
            "select day,account,reason,seen from errors order by rowid desc limit 120"
        )
    )
    checks = [(k, n, json.loads(v)) for k, n, v in s.execute("select * from checks")]
    last = s.execute("select max(stamp) from days").fetchone()[0]
    streams = {}
    for k, v in rows.items():
        bench = rows["Mix_" + k[-1]]
        obs = [x for x in v if x["origin"] == "FORWARD"]
        streams[k] = dict(
            rows=v,
            progress=max(len(obs) - 1, 0),
            risks=monitor(v, bench),
            metrics=metrics(obs, bench),
        )
    return dict(
        registry=cfg["accounts"],
        streams=streams,
        errors=errors,
        last=last,
        runs=runs,
        checks=checks,
        created=clock().isoformat(),
        history=json.loads((ROOT / "references.json").read_bytes()),
    )


def render(s, folder):
    data = view(s)
    # Archive the V34 dashboard untouched inside a sandboxed iframe on demand.
    oldpath = folder / "Backtest_V34.html"
    if not oldpath.exists():
        oldpath = ROOT.parents[1] / "report34" / "Backtest_V34.html"
    history = oldpath.read_text(encoding="utf8") if oldpath.is_file() else None
    page = (
        (ROOT / "panel.html")
        .read_text(encoding="utf8")
        .replace("/*DATA*/", js(data).replace("<", "\\u003c"))
        .replace("/*ARCHIVE*/", js(history).replace("<", "\\u003c"))
    )
    tmp = folder / "Backtest_V35.tmp"
    tmp.write_text(page, encoding="utf8")
    tmp.replace(folder / "Backtest_V35.html")
    # Optional local notification outbox. No network delivery.
    out = dict(
        created=data["created"],
        risk={k: v["risks"] for k, v in data["streams"].items() if v["risks"]},
        operations=data["errors"][:20],
        recentRuns=data["runs"][:3],
    )
    alerts = folder / "alerts.tmp"
    alerts.write_text(js(out), encoding="utf8")
    alerts.replace(folder / "alerts.json")
    return data


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument(
        "action", choices=["init", "daily", "recover", "status", "audit", "dashboard"]
    )
    ap.add_argument("folder", type=Path)
    ap.add_argument("--session", help="recovery only, NY date")
    args = ap.parse_args()
    p = args.folder.resolve()
    require(
        (args.action == "recover") == bool(args.session), "only recover accepts session"
    )
    with closing(connect(p, args.action == "init")) as s:
        result = "ready"
        if args.action in ("daily", "recover"):
            d = args.session or clock().astimezone(NY).date().isoformat()
            try:
                result = run(
                    s, d, lambda: fetch(p, d), recover=args.action == "recover"
                )
            except Exception as ex:
                with s:
                    t = clock().isoformat()
                    reject(s, d, "*", str(ex)[:180], "", t)
                    s.execute("insert into runs values(?,?,?)", (t, d, "failed"))
                result = "failed"
        data = render(s, p)
        print(result, "paper only")
        if args.action == "status":
            print("Last accepted UTC", data["last"])
            for k, a in data["streams"].items():
                print(
                    k,
                    a["progress"],
                    "/252",
                    a["rows"][-1]["day"] if a["rows"] else "waiting",
                    *a["risks"]
                )
            for row in data["errors"][:6]:
                print(*row[:3])
        if result in ("partial", "blocked", "failed"):
            return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())

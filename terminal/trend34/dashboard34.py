"""Append V34 cached paths and one validation tab to the V33 UI."""

from study import *
import base64, gzip
from dashboard import table


def add(db, frame):
    for (k, c), g in frame.groupby(["model", "cost"]):
        g = g[g.date <= db["dates"][-1]]
        assert list(g.date) == db["dates"][-len(g) :]
        b = np.column_stack([np.rint(g["return"] * 1e8), np.rint(g.exposure * 1e5)]).astype("<i4")
        db["paths"][k + "|" + c] = [
            len(db["dates"]) - len(g),
            base64.b64encode(gzip.compress(b.tobytes(), compresslevel=4, mtime=0)).decode(),
        ]


def main(old, out):
    source = (old / "Backtest_V33.html").read_text(encoding="utf8")
    db = json.JSONDecoder().raw_decode(source.split("const db=", 1)[1])[0]
    db["comparison"] = [r for r in table(out / "summary.csv") if r["group"] != "control"] + db[
        "comparison"
    ]
    db["costs"] += table(out / "costs.csv")
    db["regressions"] += table(out / "regressions.csv")
    db["v34"] = table(out / "comparison.csv")
    db["boot34"] = table(out / "bootstrap.csv")
    db["end34"] = table(out / "through_december.csv")
    db["p0"] = table(out / "corrections.csv")
    db["wf34"] = [x for x in table(out / "walk.csv") if x["selected"]]
    for section in ("trend", "portfolio"):
        add(db, pd.read_parquet(out / (section + ".parquet")))
        add(
            db,
            pd.read_parquet(out / (section + "_matches.parquet"))
            .assign(cost="base")
            .rename(columns={"ret": "return"}),
        )
    s = (base / "report.html").read_text(encoding="utf8")

    def patch(a, b):
        nonlocal s
        assert a in s, a
        s = s.replace(a, b)

    patch("/*THEME*/", source.split("<style>")[1].split("*{box-sizing")[0])
    patch("RESEARCH　V3.3", "RESEARCH　V3.4")
    patch("V3.3　·", "V3.4　·")
    patch("a.download='V33_", "a.download='V34_")
    patch("'數據與前向'];", "'數據與前向','V3.4 驗證'];")
    patch("動量策略與組合風險", "ETF 趨勢與組合風險")
    patch("<option>資金比例", "<option selected>V3.4</option><option>資金比例")
    patch("const family=k=>", "const subset34=new Set(db.v34.map(x=>x.model));const family=k=>")
    patch(
        "family(x.model)===$('family').value",
        "($('family').value==='V3.4'?subset34.has(x.model):family(x.model)===$('family').value)",
    )
    patch("value||'M35'", "value||'Weekly200'")
    patch("s=$('cost').value,model=find(k)", "s=available(k),model=find(k)")
    patch(
        "async function render(){",
        """function available(k){
 for(const o of $('cost').options)o.disabled=!db.paths[k+'|'+o.value];
 if(!db.paths[k+'|'+$('cost').value])$('cost').value='base';
 return $('cost').value
 }
 async function render(){""",
    )
    patch(
        "if(mode<2){",
        """if(mode===8){
 html=box('V3.4 研究決定',note('所有日期都屬開發樣本。每週 200 日線只喺近期同時通過年化及回撤兩關。新策略通過全部門檻數目為 0。')+hint('長期由 2000 年開始，主測試由 2019 年開始，同樣截至 2025 年 11 月 28 日。超額及區間以百分點計，對照組沿用 V3.3。'));
 for(const w of ['main','long']){
 const rows=db.v34.filter(x=>x.model.startsWith('Long_')===(w==='long'));
 html+=box(w==='long'?'長期 ETF 比較':'主測試與資金分配',table(['策略','年化','最大回撤','Sharpe','相對趨勢','波動配對 Mix','雙倍成本','延遲','反覆虧損次數','錯過反彈','Holm p'],rows.map(x=>[x.model,pct(x.CAGR),pct(x.DD),num(x.Sharpe,3),val(x.deltaTrend),val(x.vol_Mix),pct(x.double),pct(x.delay),x.whipsaws,val(x.missedRebound),num(x.holm,3)])))}
 html+=box('配對重抽 · 10,000 次',table(['策略','對照','95% 下限','95% 上限'],db.boot34.filter(x=>x.draws===10000).map(x=>[x.model,x.benchmark,val(x.low),val(x.high)]))+hint('每個區塊 21 日。區間跨零，未能確立優勢。'));
 html+=box('滾動與擴展窗口',table(['組別','方法','測試年','訓練截至','選擇','該段回報'],db.wf34.map(x=>[x.group,x.method,x.year,x.fitEnd,x.model,pct(x.returnPct)]))+hint('切取每條原有曲線嘅該年回報，無模擬轉策略時嘅清盤與重新建倉。'));
 html+=box('ETF 延伸到 2025 年 12 月底',table(['策略','12 月','全段年化','回撤','Sharpe'],db.end34.map(x=>[x.model,pct(x.December),pct(x.CAGR),pct(x.DD),num(x.Sharpe)])));
 html+=box('收購條款敏感度',table(['策略','代號','原年化','調整估值後','差額 USD'],db.p0.filter(x=>x.cost==='base').map(x=>[x.model,x.symbol,pct(x.baseCAGR),pct(x.markedCAGR),val(x.deltaUSD)]))+hint('只作分開估值。WBA 權利未估值，DFS 以 COF 首個開市價折算。舊報告數字保留。'));
 html+=box('前向測試 · 尚未啟動',hint('252 個新交易日，每 63 日檢查一次。未連接持續資料來源。因子、組合分散及舊版驗證頁保留 V3.3 結果。'));
 }else if(mode<2){""",
    )
    patch(
        "const mlist=['組合權益'",
        """if($('family').value==='V3.4') html+=hint('完整比較見「V3.4 驗證」。新策略只測標準、雙倍成本及延遲一天。');
 const mlist=['組合權益'""",
    )
    patch(
        "/*PAYLOAD*/",
        json.dumps(db, ensure_ascii=False, allow_nan=False, separators=(",", ":")).replace(
            "<", "\\u003c"
        ),
    )
    (out / "Backtest_V34.html").write_text(s, encoding="utf8")


if __name__ == "__main__":
    main(*map(Path, sys.argv[1:]))

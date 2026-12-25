export function exportRows(result) {
  const summary = [],
    trades = [],
    signals = [],
    mc = [],
    annual = [],
    equity = [];
  for (const [basket, set] of Object.entries(result.sets)) {
    for (const [variant, r] of Object.entries(set.runs)) {
      const keys = { basket, variant };
      summary.push({ ...keys, ...r.summary });
      trades.push(...r.trades.map((t) => ({ ...keys, ...t })));
      signals.push(...r.signals.map((x) => ({ ...keys, ...x })));
      const m = r.mc;
      mc.push({
        ...keys,
        paths: m.paths,
        block: m.block,
        seed: m.seed,
        returnP05: m.returnPct[0],
        returnP50: m.returnPct[1],
        returnP95: m.returnPct[2],
        ddP05: m.maxDDPct[0],
        ddP50: m.maxDDPct[1],
        ddP95: m.maxDDPct[2],
        lossPct: m.lossPct,
        dd20Pct: m.dd20Pct,
        losingDaysP95: m.losingDays[2],
      });
      for (const [year, record] of Object.entries(r.annual)) annual.push({ ...keys, year, ...record });
    }
    set.runs.base.curve.forEach(({ date }, i) =>
      equity.push({
        basket,
        date,
        ...Object.fromEntries(
          Object.entries(set.runs).map(([variant, r]) => [variant, r.curve[i].equity]),
        ),
      }),
    );
  }
  const file = (data, keys = Object.keys(data[0])) => ({ data, keys });
  return {
    summary: file(summary),
    annual: file(annual),
    equity: file(equity),
    monte_carlo: file(mc),
    trades: file(trades, [
      'basket',
      'variant',
      'symbol',
      'signalDate',
      'entryDate',
      'exitDate',
      'entryPrice',
      'initialStop',
      'quantity',
      'reason',
      'pnl',
      'r',
      'fees',
      'slippage',
    ]),
    signals: file(signals, [
      'basket',
      'variant',
      'date',
      'symbol',
      'status',
      'fillDate',
      'rank',
      'gain1m',
      'adr',
      'rvol',
      'sector',
      'rho',
      'sectorExcess',
      'sigmaPct',
      'state',
      'riskScale',
    ]),
    ...(result.panel ? { coverage: file(result.panel.audit) } : {}),
  };
}
const num = (v, n = 2) =>
  v == null
    ? '—'
    : v === 'Infinity'
      ? '∞'
      : v.toLocaleString('en-US', { minimumFractionDigits: n, maximumFractionDigits: n });
const pct = (v) => num(v) + '%';
const safe = (v) =>
  String(v)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const table = (cols, rows) =>
  '<div class="scroll"><table><thead><tr>' +
  cols.map((c) => '<th>' + safe(c) + '</th>').join('') +
  '</tr></thead><tbody>' +
  rows.map((row) => '<tr>' + row.map((c) => '<td>' + safe(c) + '</td>').join('') + '</tr>').join('') +
  '</tbody></table></div>';

function chart(runs) {
  const colors = ['#918f99', '#5547bb', '#0a796b', '#bc6e25'];
  const lines = [runs.base, runs.sector, runs.regime, runs.all];
  const vals = lines.flatMap((r) => r.curve.map((x) => x.equity));
  const floor = Math.min(...vals),
    ceil = Math.max(...vals);
  const pad = (ceil - floor) * 0.06 || ceil * 0.01;
  const x = (i) => 86 + (870 * i) / (runs.base.curve.length - 1);
  const y = (v) => 14 + (201 * (ceil + pad - v)) / (ceil - floor + 2 * pad);
  let svg = '<div class="scroll"><svg viewBox="0 0 984 248" aria-label="每日權益比較，美元" role="img">';
  for (let i = 0; i <= 4; i++) {
    const v = floor + ((ceil - floor) * i) / 4;
    if (ceil === floor && i) continue;
    svg +=
      '<path stroke="#dddcd6" d="M86 ' +
      y(v) +
      'H956"/><text x="76" text-anchor="end" y="' +
      (y(v) + 4) +
      '">' +
      num(v, 0) +
      '</text>';
  }
  for (let j = 0; j < 5; j++) {
    const i = Math.round(((runs.base.curve.length - 1) * j) / 4);
    svg +=
      '<text x="' +
      x(i) +
      '" y="238" text-anchor="' +
      (j === 0 ? 'start' : j === 4 ? 'end' : 'middle') +
      '">' +
      runs.base.curve[i].date +
      '</text>';
  }
  lines.forEach(
    (r, j) =>
      (svg +=
        '<polyline fill="none" stroke="' +
        colors[j] +
        '" stroke-width="1.85" points="' +
        r.curve.map((p, i) => x(i).toFixed(1) + ',' + y(p.equity).toFixed(1)).join(' ') +
        '"/>'),
  );
  return (
    svg +
    '</svg></div><div class="legend">' +
    lines
      .map(
        (r, i) =>
          '<span style="border-color:' +
          colors[i] +
          '">' +
          safe(r.name) +
          '　$' +
          num(r.summary.finalEquity, 0) +
          '</span>',
      )
      .join('') +
    '</div>'
  );
}
function section(set, id) {
  const { runs: r } = set;
  const entries = Object.entries(r),
    base = r.base.summary;
  const normal = entries.filter(([k]) => !k.startsWith('stress')).map(([, v]) => v);
  const stress = entries.filter(([k]) => k.startsWith('stress')).map(([, v]) => v);
  const compare = (rows) =>
    table(
      [
        '規則',
        '交易',
        '勝率',
        '累計回報',
        '年化',
        '最大回撤',
        'Sharpe',
        'PF',
        '每筆淨利 USD',
        '平均倉位',
      ],
      rows.map((x) => {
        const s = x.summary;
        return [
          x.name.split(' · ')[0],
          s.count,
          pct(s.winRate),
          pct(s.returnPct),
          pct(s.cagr),
          pct(s.maxDrawdownPct),
          num(s.sharpe),
          num(s.profitFactor),
          num(s.expectancy),
          pct(s.avgGrossPct),
        ];
      }),
    );
  const risk = (rows) =>
    table(
      [
        '規則',
        '期末回報 P5',
        '回報中位',
        '期末回報 P95',
        '回撤中位',
        '最大回撤 P95',
        '回撤 ≥20%',
        '期末虧損',
        '連跌日 P95',
      ],
      rows.map((x) => {
        const m = x.mc;
        return [
          x.name.split(' · ')[0],
          ...m.returnPct.map(pct),
          pct(m.maxDDPct[1]),
          pct(m.maxDDPct[2]),
          pct(m.dd20Pct),
          pct(m.lossPct),
          m.losingDays[2],
        ];
      }),
    );
  const detail = Object.keys(r.base.annual).map((y) => [y, ...normal.map((x) => pct(x.annual[y].pct))]);
  const summary =
    '<div class="tiles">' +
    [r.base, r.sector, r.regime, r.all]
      .map(
        (x) =>
          '<div><small>' +
          safe(x.name) +
          ' · 累計</small><strong>' +
          pct(x.summary.returnPct) +
          '</strong><small>最大回撤 ' +
          pct(x.summary.maxDrawdownPct) +
          '</small></div>',
      )
      .join('') +
    '</div>';
  return (
    '<article class="pane p' +
    id +
    '"><h2>' +
    safe(set.title) +
    ' <small>／ Relaxed Long</small></h2>' +
    summary +
    '<h3>每日收市權益 <small>USD</small></h3>' +
    chart(r) +
    '<p>同期全倉買入持有　SPY ' +
    pct(r.base.benchmarks.SPY) +
    '　QQQ ' +
    (r.base.benchmarks.QQQ == null ? '—' : pct(r.base.benchmarks.QQQ)) +
    '。策略僅在有訊號時持倉，兩者風險不同。</p>' +
    '<h3>01　各項規則的影響</h3>' +
    compare(normal) +
    '<p>基準有 ' +
    base.count +
    ' 筆成交。四項並用後剩 ' +
    r.all.summary.count +
    ' 筆。勝率及每筆淨利應連同交易次數一起比較。</p>' +
    '<h3>02　保守成交及較高成本</h3>' +
    compare(stress) +
    '<p>同一日先後次序未明時，原止損優先。減倉與新保本價同日觸及時，保守情境先減倉再止損。單邊滑點由 0.05% 加至 0.10%，另計全價差 0.05% 及每次成交 $1。已按新條件重算成交與倉位。</p>' +
    '<h3>03　逐年回報</h3>' +
    table(['年度', ...normal.map((v) => v.name)], detail) +
    '<p>按年末權益計算，跨年保留持倉。首尾年份只涵蓋所選日期。</p>' +
    '<h3>04　Monte Carlo 風險模擬</h3>' +
    risk(normal) +
    '<p>P5 與 P95 分別為第 5 及第 95 百分位數。比例表示模擬路徑佔比，不能當成未來發生機率。持平日會中斷連跌日數。</p>' +
    '<details><summary>較高成本下的風險模擬</summary>' +
    risk(stress) +
    '</details>' +
    '<details><summary>篩選與成交審計</summary>' +
    table(
      ['規則', '原始訊號', '已持倉', '量不足', '板塊未通過', '熊市', '已成交', '次序未明'],
      normal.map((v) => [
        v.name,
        v.signals.length,
        v.counts.held ?? 0,
        v.counts.volume ?? 0,
        v.counts.sector ?? 0,
        v.counts.bear ?? 0,
        v.summary.count,
        v.execution.events.length,
      ]),
    ) +
    '<p>每個訊號只記錄首個拒絕原因。餘下差異包括跳空、持倉限制及期末訊號。</p><ul>' +
    r.base.warnings.map((w) => '<li>' + safe(w) + '</li>').join('') +
    '</ul></details></article>'
  );
}
export function labReport(result) {
  const { cfg, panel, sets, simulation, industry } = result;
  const keys = ['history', 'expanded', 'core'].filter((k) => sets[k]);
  const tabs = keys
    .map(
      (k, i) =>
        '<input type="radio" name="pool" id="tab' +
        i +
        '" ' +
        (i ? '' : 'checked') +
        '><label for="tab' +
        i +
        '">' +
        safe(sets[k].title) +
        '</label>',
    )
    .join('');
  const style = keys.map((k, i) => '#tab' + i + ':checked ~ .p' + i + '{display:block}').join('');
  const c = panel?.coverage;
  const limitations = c
    ? '歷史樣本有 ' +
      c.included +
      ' / ' +
      c.requested +
      ' 個代號通過資料檢查，成分交易日覆蓋 ' +
      pct(c.pct) +
      '。合併組保留原股票的整段有效報價，與歷史名單重複時以原檔優先。退市報價及成分變動公告日不完整，可能有倖存者及前視偏差。'
    : '本次使用固定股票池，沒有校正歷史成分及退市股票。';
  return `<!doctype html><html lang="zh-HK"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'">
 <title>Backtest V2.5　規則與風險比較</title>
 <style>
 *{box-sizing:border-box}body{margin:0 auto;padding:32px 4% 70px;max-width:1230px;background:#faf8f3;color:#25222a;font:15px/1.65 system-ui,"PingFang HK",sans-serif;font-variant-numeric:tabular-nums}
 header{border-bottom:4px double #3b3443;padding-bottom:13px}b{letter-spacing:.08em;color:#5547bb;font-size:13px}h1,h2,h3{font-family:Georgia,"Songti TC",serif;margin:6px 0}h1{font-size:clamp(25px,4vw,38px)}h2{font-size:25px}h3{margin-top:28px;font-size:19px}
 p,small,li{font:14px/1.65 system-ui,sans-serif;color:#625e63}small{font-size:13px}p{margin:8px 0}aside{margin:16px 0;padding:10px 15px;border-left:3px solid #be8544;background:#fbefda;font-size:14px}input{position:absolute;opacity:0;pointer-events:none}
 label{cursor:pointer;display:inline-block;padding:9px 13px;border-bottom:3px solid transparent;font-weight:600}label:hover{color:#4834bd;background:#efedf7}input:checked+label{color:#4834bd;background:#eeeafd;border-color:#5547bb}input:focus-visible+label{outline:2px solid #5547bb}
 article{display:none;padding-top:12px}${style}
 .tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}.tiles div{background:white;padding:14px 16px;border:1px solid #ded9d2;border-radius:6px}strong{display:block;font:600 25px/1.55 ui-monospace,monospace;color:#4536a2}
 .scroll{overflow:auto;background:white;border:1px solid #ded9d2;border-radius:6px}svg{display:block;width:100%;min-width:610px}text{font:12px system-ui;fill:#716c71}.legend{display:flex;gap:13px;flex-wrap:wrap;margin:10px 0}.legend span{font-size:13px;border-left:4px solid;padding-left:6px}
 table{border-collapse:collapse;width:100%;font-size:13px;white-space:nowrap;text-align:right}th,td{padding:8px 11px;border-bottom:1px solid #ece9e3}tr:hover{background:#f0edf9}th{background:#eeeaf6;color:#50456e}th:first-child,td:first-child{text-align:left;font-weight:600}
 summary{cursor:pointer;font-weight:600;margin-bottom:10px}details,footer{border-top:1px solid #d9d4cb;margin-top:20px;padding-top:15px}footer{overflow-wrap:anywhere}
 @media(max-width:680px){body{padding:16px 12px}.tiles{grid-template-columns:1fr 1fr}label{font-size:13px;padding:7px}.tiles div{padding:10px}}
 @media print{article.pane{display:block;page-break-before:always}label{display:none}.scroll{overflow:visible}td,th{font-size:9px;padding:4px}body{padding:0}table,svg{break-inside:avoid}}
 </style><header><b>BACKTEST　／　V2.5　　${safe(cfg.from)} — ${safe(cfg.to)}</b><h1>入場規則與組合風險</h1>
 本金 USD ${num(cfg.capital, 0)}　·　收市訊號，次日開市成交　·　最多五倉　·　新倉總敞口上限 35%</header>
 <aside>${limitations} 本報告屬歷史研究，原股票池由事後選定。不同組別及多項規則曾用同一批數據比較。</aside>
 ${tabs}${keys.map((k, i) => section(sets[k], i)).join('')}
 <footer><h3>方法與資料</h3>
 <p>沿用 V2.4 日線多倉基準，20 日平均每日波幅至少 3%、20 日升幅至少 20%、每筆風險預算上限為權益 0.5%。止損成交可能受跳空及成本影響。</p>
 <p>相對成交量要求當日成交量至少為前 20 日平均的 1.2 倍。波動調倉按 20 日每日回報的樣本標準差計算，高於 3% 時以 3% 除以該標準差調低新倉風險。</p>
 <p>板塊採用 Kenneth French 的 12 個行業市值加權日回報。${typeof industry.mapping === 'string' ? '用訊號前 50 個交易日相對 SPY 的日回報，選取與股票正相關最高的行業作代理。這是價格走勢估算，並非公司正式行業分類。' : '按輸入的有日期行業表配對。'}只納入截至訊號日 20 日複合回報高於 SPY 的板塊。未配對的訊號不通過板塊篩選。</p>
 <p>SPY 收市高於 EMA50 且均線高於 10 日前為牛市，低於 EMA50 且均線下跌為熊市，其餘視為橫行。市況規則分別使用正常、零或一半新倉風險，並不強制平舊倉。</p>
 <p>每個情境對收市權益日回報作循環區塊重抽，每段 ${simulation.block} 日，每條路徑與樣本等長。各規則共用相同起點抽樣，模擬 ${num(simulation.paths, 0)} 次，種子 ${simulation.seed}。模擬沒有重新產生交易，無法涵蓋歷史未出現的市況。</p>
 <small>行業檔 SHA-256（按 JSON 字串）　${safe(industry.sha256)}</small></footer></html>`;
}

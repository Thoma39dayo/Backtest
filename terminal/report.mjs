const fmt = (n, d = 2) =>
  n == null
    ? 'N/A'
    : n === 'Infinity'
      ? '∞'
      : n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = (n) => (n == null ? 'N/A' : fmt(n) + '%');
const esc = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const table = (headers, rows) =>
  `<div class="scroll"><table><thead><tr>${headers.map((h) => '<th>' + esc(h) + '</th>').join('')}</tr></thead><tbody>${rows.map((row) => '<tr>' + row.map((c) => '<td>' + esc(c) + '</td>').join('') + '</tr>').join('')}</tbody></table>${rows.length ? '' : '<p>本期沒有紀錄</p>'}</div>`;
function chart(r) {
  const values = r.curve.map((p) => p.equity);
  const lo = Math.min(r.capital, ...values),
    hi = Math.max(r.capital, ...values);
  const margin = (hi - lo) * 0.1 || r.capital * 0.01;
  const y = (v) => 12 + (192 * (hi + margin - v)) / (hi - lo + 2 * margin);
  const points = r.curve
    .map((p, i) => (100 + (870 * i) / (r.curve.length - 1)).toFixed(1) + ',' + y(p.equity).toFixed(1))
    .join(' ');
  return `<svg role="img" aria-label="每日收市權益，虛線為本金" viewBox="0 0 990 240">
  <defs><linearGradient id="fade" x2="0" y2="1"><stop stop-color="#246b64" stop-opacity=".18"/><stop offset="1" stop-color="#246b64" stop-opacity="0"/></linearGradient></defs>
  ${[0, 0.25, 0.5, 0.75, 1]
    .map((t) => {
      const v = lo - margin + (hi - lo + 2 * margin) * t;
      return `<path d="M100 ${y(v)}H970" stroke="#e1e5df"/><text x="87" y="${y(v) + 4}" text-anchor="end">${fmt(v, hi - lo < 10 ? 2 : 0)}</text>`;
    })
    .join('')}
  <polygon points="100,208 ${points} 970,208" fill="url(#fade)"/>
  <path d="M100 ${y(r.capital)}H970" stroke="#8f7859" stroke-dasharray="4 5"/>
  <polyline points="${points}" stroke="#126960" stroke-width="2.2" fill="none"/>
  ${[0, 0.5, 1].map((t, i) => `<text x="${100 + 870 * t}" y="231" text-anchor="${['start', 'middle', 'end'][i]}">${r.curve[Math.round(t * (r.curve.length - 1))].date}</text>`).join('')}
  </svg>`;
}
function breadthReport(r) {
  if (!r.breadth) return '';
  const b = r.breadth,
    c = b.coverage;
  const excluded = b.audit.filter((x) => x.status === 'excluded');
  const years = [...new Set(r.curve.map((p) => p.date.slice(0, 4)))];
  const curves = [b.originalCurve, r.curve, b.expandedCurve];
  const previous = curves.map(() => r.capital);
  const annual = years.map((y) => [
    y,
    ...curves.map((points, k) => {
      const end = points.findLast((p) => p.date.startsWith(y)).equity;
      const gain = end / previous[k] - 1;
      previous[k] = end;
      return pct(100 * gain);
    }),
  ]);
  return (
    '<section><h2>加入更多股票後，回報有何變化？</h2><p>每組共用同一筆起始資金，沿用 Relaxed Long。歷史組按成分生效日期調整名單。合併組保留原有 ' +
    b.coreSymbols.length +
    ' 隻股票的可用歷史，遇到重疊時優先採用原檔。</p>' +
    table(
      [
        '股票池',
        '交易',
        '曾交易股票',
        '累計回報',
        '年化',
        '最大回撤',
        'PF',
        'Sharpe',
        '平均倉位',
        '盈利最多',
      ],
      b.rows.map((s) => [
        s.name,
        s.count,
        s.symbols,
        pct(s.returnPct),
        pct(s.cagr),
        pct(s.maxDrawdownPct),
        fmt(s.profitFactor),
        fmt(s.sharpe),
        pct(s.avgGrossPct),
        s.best ?? '—',
      ]),
    ) +
    '<p>合併組來自原股票池的交易淨盈虧為 $' +
    fmt(b.coreNet) +
    '，額外股票的 ' +
    b.extraCount +
    ' 筆交易貢獻 $' +
    fmt(b.extraNet) +
    '。共用資金使倉位大小與訊號競爭一同改變，組合相較原版相差 $' +
    fmt(b.delta) +
    '。剔除最大贏家屬事後壓力測試。</p>' +
    '<p>保守情境使用較高成本並假設同一日先減倉再回落至保本價。原股票池經事後選取，合併組同樣有選股偏差。</p>' +
    table(['年度', '原有固定股票池', '歷史成分樣本', '合併股票池'], annual) +
    '<h2>歷史樣本覆蓋</h2><p>按日期納入 Nasdaq-100 及以代號雜湊抽樣約四分之一的 S&amp;P 500 成分股。共 ' +
    c.requested +
    ' 個代號，其中 ' +
    c.included +
    ' 個通過資料檢查。' +
    fmt(c.coveredDays, 0) +
    ' / ' +
    fmt(c.expectedDays, 0) +
    ' 個成分交易日有合格價格。預熱後每天可評估 ' +
    c.min +
    ' 至 ' +
    c.max +
    ' 隻，平均 ' +
    fmt(c.average) +
    ' 隻。</p>' +
    '<details><summary>排除紀錄 · ' +
    excluded.length +
    ' 個代號</summary>' +
    table(
      ['代號', '首日', '尾日', '預期日數', '原因'],
      excluded.map((t) => [t.symbol, t.first, t.last, t.expected, t.reason]),
    ) +
    '</details>' +
    '<p>名單來源為 jmccarrell/n100tickers 及 fja05680/sp500。價格來源見設定。缺少已退市公司的報價，可能產生倖存者偏差。各期移除日期按生效前最後一個交易日收市處理，並未核對所有公告時間。</p></section>'
  );
}
function studyReport(r) {
  const study = r.study,
    f = study?.forward,
    e = r.execution;
  const rows = study
    ? '<section><h2>V2.4　策略比較</h2><p>上方權益與下方交易紀錄採用 Relaxed Long。四組策略均只做多，ADR 最少 3%，20 日升幅最少 20%。RS 選取相對 SPY 的 20 及 50 日平均超額升幅為正、在當日有效股票中排名前半的股票。大市過濾只在 SPY 收市高於 EMA50 時開新倉。</p>' +
      table(
        ['策略', '交易', '累計回報', '最大回撤', '盈虧因子', 'Sharpe', '平均倉位', '次序未明'],
        study.scenarios.map((s) => [
          s.name,
          s.count,
          pct(s.returnPct),
          pct(s.maxDrawdownPct),
          fmt(s.profitFactor),
          fmt(s.sharpe),
          pct(s.avgGrossPct),
          s.unresolved,
        ]),
      ) +
      '<p>最後兩行沿用 Relaxed Long。保守情境假設同一根價格柱內先減倉再觸發保本止損。較高成本另計單邊滑點 0.10%、全價差 0.05% 及每次成交 $1。</p></section>'
    : '';
  const walk = f
    ? '<section><h2>滾動前進驗證　' +
      f.folds.length +
      ' 段</h2><p>每段以前 ' +
      f.train +
      ' 個交易日選策略，再測試其後 ' +
      f.test +
      ' 日。訓練期至少 10 筆交易，按 Sharpe 最高者選取，無合資格策略時沿用基準。各測試段獨立起步並平倉，再複合計算回報。最後 ' +
      f.unused +
      ' 日不足一段，未計入。</p><b>選模累計 ' +
      pct(f.returnPct) +
      '　同期固定基準 ' +
      pct(f.baselinePct) +
      '　選模最大回撤 ' +
      pct(f.maxDrawdownPct) +
      '</b>' +
      table(
        ['訓練結束', '測試開始', '測試結束', '選用策略', '交易', '選模回報', '固定基準'],
        f.folds.map((t) => [
          t.trainTo,
          t.from,
          t.to,
          t.choice + (t.fallback ? '（預設）' : ''),
          t.count,
          pct(t.returnPct),
          pct(t.baselinePct),
        ]),
      ) +
      '<p>這些期間與完整回測涵蓋的日期及持倉方式不同。曾用作研究的資料仍有事後選擇偏差。</p></section>'
    : '';
  const resolution = {
    stop_first: '原止損優先',
    daily_rule: '按收市判定',
    trim_then_stop: '減倉後止損',
    minute_resolved: '分鐘線已分辨',
  };
  const tape =
    '<section><h2>成交次序核查</h2><p>有持倉並使用分鐘線的股票交易日共 ' +
    e.usedSessions.length +
    ' 個，輸入共 ' +
    e.providedSessions +
    ' 個。其餘沿用日線。原止損與減倉價同時觸及且先後不明時，先計原止損。減倉與保本價次序不明時，' +
    (e.strict ? '先計減倉再止損。' : '按收市價判定是否離場。') +
    '</p>' +
    (e.events.length
      ? table(
          ['股票', '入場日', '需核實日期', '紐約時間', '觸價組合', '處理方式'],
          e.events.map((x) => [
            x.symbol,
            x.entryDate,
            x.date,
            x.time || '日線',
            x.kind === 'stop_or_target' ? '原止損及減倉' : '減倉及保本',
            resolution[x.resolution],
          ]),
        )
      : '<p>本次沒有偵測到這兩類次序衝突。</p>') +
    '</section>';
  return rows + walk + tape;
}
export function report(r) {
  const a = r.summary;
  const label = {
    invalid_gap: '開市止損失效',
    exposure: '持倉上限',
    market: '大市過濾',
    rs: '相對強度過濾',
    held: '已有持倉',
    slots: '持倉數上限',
    filled: '已成交',
    no_next_session: '期末無下一交易日',
  };
  return `<!doctype html><html lang="zh-HK"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'">
  <title>組合回測 · ${r.first} — ${r.last}</title>
  <style>
  *{box-sizing:border-box}body{background:#f7f7f2;color:#18322f;font:15px/1.65 system-ui,sans-serif;margin:auto;padding:34px 4vw 80px;max-width:1220px}
  header,.row{display:flex;align-items:baseline;justify-content:space-between;gap:10px;flex-wrap:wrap}
  header{border-bottom:4px double #233f3b;padding-bottom:14px}
  h1,h2{font-family:Georgia,'Songti TC',serif;margin:0;letter-spacing:.015em}h1{font-size:34px}h2{font-size:21px}
  small,p,svg text{color:#596d68;fill:#596d68;font-size:13px}p{margin:5px 0 14px}
  b{color:#14685e;letter-spacing:.07em}aside{border-left:3px solid #b8853e;color:#72460e;background:#fff4dd;padding:8px 14px;margin:12px 0}
  section,details{border-top:1px solid #ced7d1;margin-top:24px;padding-top:16px}
  .k{display:grid;grid-template-columns:repeat(auto-fit,minmax(154px,1fr));gap:16px;margin-top:23px}
  strong,td,svg text{font-family:ui-monospace,Menlo,monospace;font-variant-numeric:tabular-nums}
  strong{display:block;font-size:23px;letter-spacing:-.04em}
  svg{width:100%;height:auto;min-width:540px}svg text{font-size:12px}
  table{width:100%;white-space:nowrap;border-collapse:collapse;font-size:13px}
  tr{border-bottom:1px solid #e4e8e3}th,td{text-align:right;padding:9px 12px}th:first-child,td:first-child{text-align:left}
  th{position:sticky;top:0;background:#e8eee8;color:#325650}
  tr:hover{background:#edf3ea}.scroll{background:#fff;overflow:auto;max-height:465px;border:1px solid #e4e8e3;border-radius:5px;margin:10px 0}
  summary{font-size:17px;font-weight:600;cursor:pointer}pre{white-space:pre-wrap;overflow-wrap:anywhere}
  @media print{body{background:white;padding:8px}.scroll{max-height:none}section{break-inside:avoid}}
  </style>
  <header><div><b>MARTIN LUK　 /　 PORTFOLIO　 2.4</b><h1>${r.breadth ? '歷史股票池研究' : r.study ? 'Relaxed Long 研究報告' : '組合回測報告'}</h1></div>
  <div>${r.first}　—　${r.last}<br><small>${r.curve.length} 個交易日　·　${r.diagnostics.length} 隻股票　·　次日開市成交</small></div></header>
  ${r.warnings.length ? '<aside>' + r.warnings.map(esc).join('<br>') + '</aside>' : ''}
  ${breadthReport(r)}
  ${r.breadth ? '<section><h2>歷史成分樣本 · Relaxed Long</h2><p>以下權益曲線、滾動驗證、成交核查及交易清單只計歷史成分樣本。</p></section>' : ''}
  <div class="k">${[
    ['期末權益 USD', fmt(a.finalEquity)],
    ['淨回報', pct(a.returnPct)],
    ['最大回撤', pct(a.maxDrawdownPct)],
    ['夏普比率', fmt(a.sharpe)],
    ['交易宗數', a.count],
    ['總成本 USD', fmt(a.costs)],
  ]
    .map(([k, v]) => `<div><small>${k}</small><strong>${v}</strong></div>`)
    .join('')}</div>
  <section><div class="row"><h2>每日權益</h2><small>本金 $${fmt(r.capital, 0)}　·　SPY ${pct(r.benchmarks.SPY)}　·　QQQ ${pct(r.benchmarks.QQQ)}</small></div>
  <div class="scroll">${chart(r)}</div>
  <p>平均收市總持倉 ${pct(a.avgGrossPct)}　·　新倉總持倉上限 ${pct(r.params.maxExposure)}　·　每筆風險 ${pct(r.params.riskPerTrade)}　·　最多 ${r.slots} 個持倉　·　排名${r.execution.rs ? '按 20 / 50 日相對強度' : r.relative ? '相對 SPY' : '按動量'}　·　大市過濾${r.market ? '開啟' : '關閉'}</p></section>
  ${studyReport(r)}
  <section><h2>多空表現</h2>
  ${table(
    ['方向', '交易', '盈利', '虧損', '勝率', '盈虧因子', '每筆平均 USD', '淨盈虧 USD'],
    [a, r.long, r.short].map((x, i) => [
      ['全部', '做多', '做空'][i],
      x.count,
      x.wins,
      x.losses,
      pct(x.winRate),
      fmt(x.profitFactor),
      fmt(x.expectancy),
      fmt(x.net),
    ]),
  )}
  <p>成本已包含佣金、滑點、半價差及借券費。無交易或指標未定義時顯示 N/A。權益核對差額 $${fmt(r.accounting.difference)}。</p></section>
  ${
    r.split
      ? `<section><h2>分段驗證</h2><p>各段各自以原始本金開始，沒有跨期持倉。結果不相加。</p>${table(
          ['期間', '起始日', '結束日', '交易', '淨回報', '最大回撤', 'SPY', 'QQQ'],
          r.split.map((p, i) => [
            i ? '後段' : '前段',
            p.first,
            p.last,
            p.summary.count,
            pct(p.summary.returnPct),
            pct(p.summary.maxDrawdownPct),
            pct(p.benchmarks.SPY),
            pct(p.benchmarks.QQQ),
          ]),
        )}</section>`
      : ''
  }
  ${
    r.walk
      ? `<details open><summary>前進分析　·　樣本外複利 ${pct(r.walk.summary.compoundedReturnPct)}</summary><p>每 ${r.walk.train} 日對應 ${r.walk.test} 日樣本外測試。沿用固定參數，各窗口期末平倉。只列完整樣本外窗口。</p>${table(
          ['起始日', '結束日', '交易', '回報'],
          r.walk.observations
            .filter((w) => w.sample === 'out_of_sample')
            .map((w) => [w.from, w.to, w.trades, pct(w.returnPct)]),
        )}</details>`
      : ''
  }
  <section><h2>入場條件逐步篩選</h2><p>由左至右累計通過各條件嘅交易日數。ADR ≥ ${r.params.adrMin}%，20 日順向升跌幅 ≥ ${r.params.gainMin1m}%，再檢查 EMA、AVWAP 同回調。即使已有持倉亦會記錄信號。</p>
  ${table(
    [
      '股票',
      '期前預熱',
      '可評估',
      'ADR',
      '動量',
      '趨勢',
      '信號',
      '已有倉',
      '大市攔截',
      '開市未成交',
      '成交',
    ],
    r.diagnostics.map((d) => [
      d.symbol,
      d.warmup,
      d.ready,
      d.adr,
      d.momentum,
      d.trend,
      d.signal,
      d.held,
      d.filtered,
      d.blocked,
      d.opened,
    ]),
  )}</section>
  <details open><summary>交易明細　${a.count}</summary>${table(
    ['股票', '方向', '入場', '離場', '入場價', '股數', '淨盈虧', 'R', '離場原因'],
    r.trades.map((t) => [
      t.symbol,
      t.direction,
      t.entryDate,
      t.exitDate,
      fmt(t.entryPrice, 4),
      fmt(t.quantity),
      fmt(t.pnl),
      fmt(t.r),
      t.reason,
    ]),
  )}</details>
  <details open><summary>信號與成交紀錄　${r.signals.length}</summary>${table(
    ['信號日', '股票', '方向', '排名', 'RS 名次', 'ADR', '20 日變幅', '狀態', '成交日'],
    r.signals.map((s) => [
      s.date,
      s.symbol,
      s.direction,
      s.rank ?? '—',
      s.rsRank ? s.rsRank + ' / ' + s.rsSize : '—',
      pct(s.adr),
      pct(s.gain1m),
      label[s.status],
      s.fillDate ?? '—',
    ]),
  )}</details>
  <details><summary>策略設定及資料來源</summary><pre>${esc(JSON.stringify({ strategyVersion: r.strategyVersion, params: r.params, costs: r.costs, metadata: r.dataSource, inputs: r.sources }, null, 2))}</pre></details>
  </html>`;
}

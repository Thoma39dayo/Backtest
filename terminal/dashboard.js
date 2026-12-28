'use strict';
const $ = (id) => document.getElementById(id);
const preview = window.paperPreview;
let r,
  tab = preview?.length === 1 ? 1 : 0,
  busy = false,
  auto = false,
  draft = '',
  filter = '',
  index = preview?.length - 1;
const fmt = (x, n = 2) =>
  x == null ? '—' : x.toLocaleString('en-US', { maximumFractionDigits: n, minimumFractionDigits: n });
const pct = (x) => (x == null ? '—' : fmt(x) + '%');
const signed = (x, p = false) =>
  x == null
    ? '—'
    : '<span class="' +
      (x > 0 ? 'good' : x < 0 ? 'bad' : '') +
      '">' +
      (x > 0 ? '+' : '') +
      fmt(x) +
      (p ? '%' : '') +
      '</span>';
const esc = (x) =>
  String(x)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
let study = null,
  selectionStudy = null,
  capitalStudy = null,
  validation = null,
  group = null,
  arm = 'A';
const presets = {
  leaders: '回調 + RS',
  breakout: '放量突破 + RS',
  dual: '回調或突破 + RS',
  breadth: '雙策略 + RS + 寬度',
  base: 'Relaxed Long',
  regime: '市況分級',
  volume: '相對成交量',
  dynamic: '動態風險',
  combined: '市況 + 量能 + 動態風險',
};
const stages = {
  rs: '相對強度不足',
  breadth: '寬度不足',
  channel: '未突破前高',
  below: '低於或等於 EMA50',
  adr: '波幅不足',
  momentum: '動量不足',
  trend: '趨勢未符',
  pullback: '等待回調',
  warmup: '預熱中',
  pending: '待開市',
  held: '已有持倉',
  bear: '弱市暫停',
  volume: '量能不足',
  filled: '已成交',
  invalid_gap: '跳空不符',
  slots: '持倉已滿',
  exposure: '倉位不足',
  stop_loss: '止蝕',
  trim: '部分止盈',
  gap_stop: '跳空止蝕',
  trailing_stop: '跌穿快線',
  entry: '開倉',
};
const reason = (x) => stages[x] ?? esc(x);
const row = (a, b) =>
  '<div class="row detail"><span class="label">' + a + '</span><b>' + b + '</b></div>';
const card = (title, body, extra = '') =>
  '<article><div class="row"><h2>' + title + '</h2>' + extra + '</div>' + body + '</article>';
const button = (a, b) => '<button data-go="' + a + '">' + b + '</button>';
const table = (heads, rows, empty = '暫無紀錄') =>
  !rows.length
    ? '<div class="empty">' + empty + '</div>'
    : '<div class="scroll"><table><thead><tr>' +
      heads
        .split(' ')
        .map((x) => '<th>' + x + '</th>')
        .join('') +
      '</tr></thead><tbody>' +
      rows.map((cells) => '<tr>' + cells.map((x) => '<td>' + x + '</td>').join('') + '</tr>').join('') +
      '</tbody></table></div>';
function draw() {
  const svg = $('plot');
  if (!svg) return;
  const data = r.curve,
    w = svg.clientWidth,
    h = svg.clientHeight,
    prices = data.map((d) => d.equity);
  const max = Math.max(r.capital, ...prices),
    min = Math.min(r.capital, ...prices),
    margin = Math.max((max - min) * 0.1, 1);
  const x = (i) => 69 + ((w - 79) * i) / Math.max(1, data.length - 1),
    y = (v) => 10 + ((h - 42) * (max + margin - v)) / (max - min + 2 * margin);
  const grid = Array.from({ length: 5 }, (_, j) => {
    const v = min + ((max - min) * j) / 4;
    return (
      '<path stroke="#e8e5dd" d="M67 ' +
      y(v) +
      'H' +
      w +
      '"/><text x="62" text-anchor="end" y="' +
      (y(v) + 4) +
      '">' +
      fmt(v, 0) +
      '</text>'
    );
  });
  const line = prices.map((v, i) => x(i) + ',' + y(v)).join(' ');
  const n = data.length - 1;
  const count = Math.min(n, Math.max(1, Math.floor((w - 70) / 105)));
  let axis = '';
  for (let j = 0; j <= count; j++) {
    const i = Math.round((n * j) / (count || 1));
    axis +=
      '<text text-anchor="' +
      (j === 0 ? 'start' : j === count ? 'end' : 'middle') +
      '" x="' +
      x(i) +
      '" y="' +
      (h - 5) +
      '">' +
      data[i].date +
      '</text>';
  }
  svg.innerHTML =
    (max === min ? grid[0] : grid.join('')) +
    axis +
    '<polygon fill="#eeebfb" opacity=".8" points="69,' +
    (h - 32) +
    ' ' +
    line +
    ' ' +
    x(n) +
    ',' +
    (h - 32) +
    '"/><path stroke="#aca3d3" stroke-dasharray="4 4" d="M69 ' +
    y(r.capital) +
    'H' +
    w +
    '"/><polyline fill="none" stroke="#5540be" stroke-width="2.2" points="' +
    line +
    '"/><circle r="4" fill="#5540be" id="dot"/>';
  function focus(i) {
    const d = data[i];
    $('tip').textContent = d.date + ' · $' + fmt(d.equity) + ' · 回撤 ' + pct(d.drawdown);
    $('dot').setAttribute('cx', x(i));
    $('dot').setAttribute('cy', y(prices[i]));
  }
  svg.onpointermove = (e) =>
    focus(
      Math.max(
        0,
        Math.min(n, Math.round((n * (e.clientX - svg.getBoundingClientRect().left - 69)) / (w - 79))),
      ),
    );
  svg.onpointerleave = () => focus(n);
  focus(n);
}
window.addEventListener('resize', draw);
function scan(short) {
  const all = r.paper.scanner;
  const list = short ? all.slice(0, 5) : all;
  return card(
    short ? '收市掃描 · 首五位' : '收市掃描 · ' + all.length + ' 隻股票',
    '<p>待開市訊號優先。RS 按 20 及 50 日相對 SPY 的超額回報平均值排名，單位為百分點。' +
      (['breakout', 'dual', 'breadth', 'leaders'].includes(r.preset)
        ? '只接納 RS 正數且排名前半的股票。'
        : '入市次序按 20 日升幅排列。') +
      (['dual', 'breadth'].includes(r.preset) ? '未觸發時顯示回調條件。' : '') +
      '</p>' +
      table(
        '代號 次序 RS排名 RS分數 收市價 ADR 20日升幅 類型 狀態 參考止蝕 風險倍數',
        list.map((x) => [
          '<b>' + esc(x.symbol) + '</b>',
          x.rank ? '#' + x.rank : '—',
          x.rsRank ?? '—',
          signed(x.rsScore),
          fmt(x.close),
          pct(x.adr),
          signed(x.gain1m, true),
          x.setup === 'breakout' ? '突破' : x.setup || x.rank ? '回調' : '—',
          x.rank ? '<b class="accent">待開市</b>' : reason(x.status),
          fmt(x.stop),
          x.scale == null ? '—' : fmt(x.scale) + '×',
        ]),
      ),
    short
      ? button(1, '查看全部 →')
      : '<div class="row"><input id="lookup" type="search" aria-label="代號搜尋" placeholder="搜尋代號" size="11"><select id="sortScan" aria-label="排列股票"><option value="normal">訊號優先</option><option value="rank">RS 排名</option><option value="pending">只看待入市</option></select><small id="matches"></small></div>',
  );
}
function risk() {
  const p = r.paper,
    c = r.curve.at(-1),
    cap = r.params.maxExposure;
  return card(
    '組合風險',
    row('股票市值 / 權益', pct(c.grossPct) + ' / ' + cap + '%') +
      '<progress aria-label="倉位使用" value="' +
      c.grossPct +
      '" max="' +
      cap +
      '"></progress>' +
      row('持倉數目', p.holdings.length + ' / 5') +
      row('可用現金', '$' + fmt(p.cash)) +
      row('跌至止蝕價的估計損失', '$' + fmt(p.risk)) +
      row('佔權益', pct((p.risk / r.summary.finalEquity) * 100)) +
      row('目前回撤', pct(c.drawdown)) +
      '<p>' +
      (c.grossPct >= cap ? '倉位已達上限，暫無加倉空間。' : '') +
      '每筆初始風險預算上限 0.5%。跳空及滑點可令實際損失更大。</p>',
  );
}
function positions() {
  const p = r.paper;
  return (
    card(
      '未平倉',
      table(
        '代號 入市日 股數 成本 收市 止蝕 浮動盈虧 已實現 止蝕風險 下一步',
        p.holdings.map((x) => [
          x.symbol,
          x.entryDate,
          fmt(x.remaining, 4),
          fmt(x.entryPrice),
          fmt(x.close),
          fmt(x.stop),
          signed(x.unrealized),
          signed(x.realized),
          fmt(x.risk),
          x.exitPending ? '下次開市離場' : '繼續持有',
        ]),
        '目前沒有持倉。',
      ),
    ) +
    '<div class="split">' +
    card(
      '收市對帳 · USD',
      row('初始資金', fmt(r.capital)) +
        row('已實現盈虧（包括部分止盈）', signed(p.realized)) +
        row('未實現盈虧', signed(p.unrealized)) +
        row('帳戶權益', fmt(r.summary.finalEquity)) +
        row('股票市值', fmt(p.gross)) +
        row('對帳差額', fmt(r.accounting.difference)) +
        '<p>按收市價計算持倉市值。各項金額獨立四捨五入。</p>',
    ) +
    risk() +
    '</div>'
  );
}
function fills() {
  return [...r.trades, ...r.paper.holdings]
    .flatMap((t) =>
      [{ date: t.entryDate, qty: t.quantity, price: t.entryPrice, reason: 'entry' }, ...t.fills].map(
        (f) => [f.date, t.symbol, f.reason, f.qty, f.price, t.signalDate],
      ),
    )
    .sort((a, b) => b[0].localeCompare(a[0]));
}
function journal() {
  const match = (x) => !filter || x.symbol === filter;
  const stamp = (x) =>
    '<span class="r-stamp ' + (x > 3 ? 'accent' : x < 0 ? 'bad' : '') + '">' + fmt(x) + 'R</span>';
  const list = r.trades.filter(match).reverse();
  return (
    card(
      '交易日誌',
      '<p>已平倉 ' +
        list.length +
        ' 宗。成交明細包括未平倉交易及部分止盈。</p>' +
        table(
          '代號 訊號 入市 離場 原始股數 入市價 淨盈虧 R倍數 離場原因',
          list.map((t) => [
            t.symbol,
            t.signalDate,
            t.entryDate,
            t.exitDate,
            fmt(t.quantity, 4),
            fmt(t.entryPrice),
            signed(t.pnl),
            stamp(t.r),
            reason(t.reason),
          ]),
        ),
      '<div class="row"><select id="filter" aria-label="篩選代號"><option value="">全部股票</option>' +
        r.paper.scanner
          .map(
            (s) =>
              '<option ' + (s.symbol === filter ? 'selected' : '') + '>' + esc(s.symbol) + '</option>',
          )
          .join('') +
        '</select>' +
        button('csv', '全部成交 CSV') +
        button('json', '完整紀錄 JSON') +
        '</div>',
    ) +
    (preview
      ? ''
      : card(
          '覆盤筆記',
          '<textarea id="note" maxlength="1000" aria-label="筆記" placeholder="記低今日觀察…">' +
            esc(draft) +
            '</textarea>' +
            [...r.notes]
              .reverse()
              .map((n) => '<p class="note">' + n.date + '　' + esc(n.text) + '</p>')
              .join(''),
          button('note', '儲存筆記'),
        )) +
    card(
      '模擬成交',
      table(
        '成交日 代號 原因 股數 成交價 訊號日',
        fills()
          .filter((f) => !filter || f[1] === filter)
          .map(([d, s, m, q, p, t]) => [d, s, reason(m), fmt(q, 4), fmt(p), t]),
      ),
    ) +
    card(
      '入市訊號',
      table(
        '訊號日 代號 排名 相對成交量 20日波幅 風險倍數 狀態 成交日',
        r.signals
          .filter(match)
          .sort((a, b) => b.date.localeCompare(a.date))
          .map((x) => [
            x.date,
            x.symbol,
            x.rank ?? '—',
            fmt(x.rvol),
            pct(x.sigmaPct),
            fmt(x.riskScale),
            reason(x.status),
            x.fillDate ?? '—',
          ]),
      ),
    )
  );
}
function overview() {
  const b = r.benchmarks,
    s = r.summary;
  return (
    '<div class="split">' +
    card(
      '帳戶權益 · USD',
      '<svg id="plot" role="img" aria-label="每日收市權益曲線"></svg><div class="row"><small>期初 $' +
        fmt(r.capital) +
        '　·　' +
        r.curve.length +
        ' 個交易日</small><span>SPY ' +
        signed(b.SPY, true) +
        '　 QQQ ' +
        signed(b.QQQ, true) +
        '</span></div>',
      '<span id="tip"></span>',
    ) +
    risk() +
    '</div>' +
    scan(true) +
    card(
      '已平倉表現',
      table('交易數 勝出 虧損 勝率 盈利因子 平均盈虧 淨盈虧', [
        [
          s.count,
          s.wins,
          s.losses,
          pct(s.winRate),
          s.profitFactor === 'Infinity' ? '∞' : fmt(s.profitFactor),
          signed(s.expectancy),
          signed(s.net),
        ],
      ]),
      button(3, '交易日誌 →'),
    )
  );
}
function render() {
  $('group').innerHTML = group
    ? card(
        '同步模擬 · A/B/C',
        '<p>每戶獨立起始資金 $' +
          fmt(r.capital) +
          '，共用同一批日線及覆盤筆記。點選戶口查看持倉及成交。</p>' +
          table(
            '戶口 權益 回報 最大回撤 已平倉 持倉 待入市',
            Object.entries(group.portfolios).map(([id, x]) => [
              '<button class="' +
                (arm === id ? 'primary' : '') +
                '" data-arm="' +
                id +
                '">' +
                id +
                '　' +
                esc(x.audit.label) +
                '</button>',
              fmt(x.summary.finalEquity),
              signed(x.summary.returnPct, true),
              pct(x.summary.maxDrawdownPct),
              x.summary.count,
              x.paper.holdings.length,
              x.paper.pending.length,
            ]),
          ),
      )
    : '';
  $('books').hidden = !!preview;
  if (!preview)
    $('account').innerHTML = r.books
      .map(
        (b) =>
          '<option value="' +
          b.id +
          '" ' +
          (b.id === r.id ? 'selected' : '') +
          '>#' +
          b.id +
          ' ' +
          esc(b.name) +
          '</option>',
      )
      .join('');
  $('tag').textContent =
    (preview ? '離線預覽 · ' : '') +
    { demo: '合成示範', replay: '歷史重播', file: '前向模擬 · 本機檔案', yahoo: '前向模擬 · Yahoo' }[
      r.mode
    ] +
    '　/　' +
    r.last +
    ' 美股收市';
  $('title').textContent = r.name;
  $('sub').textContent =
    'Martin Luk 回調策略　·　' +
    presets[r.preset] +
    '　·　' +
    r.from +
    ' 至 ' +
    r.last +
    '　·　只作模擬';
  const atEnd = r.last === r.end;
  $('actions').innerHTML = preview
    ? button('prev', '前一日') +
      '<input type="range" aria-label="重播日期" id="seek" min="0" max="' +
      (preview.length - 1) +
      '" value="' +
      index +
      '">' +
      button('next', '後一日') +
      button('signal', '上一個訊號')
    : r.replay
      ? atEnd
        ? '<small>已到資料尾日</small>'
        : button('one', '下一個交易日') + button('five', '前進 5 日') + button('end', '到尾日')
      : r.mode === 'file'
        ? '<input id="append" aria-label="最新日線" type="file" accept=".json,.csv">' +
          button('refresh', '匯入更新')
        : '<label><input id="auto" type="checkbox" ' +
          (auto ? 'checked' : '') +
          '> 此頁每 15 分鐘檢查</label>' +
          button('refresh', '更新日線');
  if (preview) {
    $('actions').hidden = preview.length === 1;
    $('seek').oninput = (e) => {
      index = +e.target.value;
      r = preview[index];
      view();
    };
    document.querySelector('[data-go="prev"]').disabled = !index;
    document.querySelector('[data-go="next"]').disabled = atEnd;
  }
  view();
}
function view() {
  const tracker = $('tracking');
  if (group?.tracking && tab === 0) showTracking(tracker, group.tracking, true);
  else tracker.replaceChildren();
  const p = r.paper,
    s = r.summary;
  $('tag').textContent = $('tag').textContent.replace(/\d{4}-\d\d-\d\d/, r.last);
  $('sub').textContent = $('sub').textContent.replace(/至 \d{4}-\d\d-\d\d/, '至 ' + r.last);
  if (preview) {
    document.querySelector('[data-go="prev"]').disabled = !index;
    document.querySelector('[data-go="next"]').disabled = index === preview.length - 1;
  }
  const state = { bull: '強勢', range: '橫行', bear: '弱勢' }[p.regime];
  const scale = r.rules.regime
    ? { bull: '正常風險', range: '風險減半', bear: '暫停新倉' }[p.regime]
    : '不按市況調倉';
  $('banner').innerHTML =
    (preview?.length === 1 ? '<b>單日快照 · 只供模擬</b>　' : '') +
    (r.mode === 'demo' ? '<b>Synthetic Data — For Functional Testing Only</b>　' : '') +
    (!r.replay && r.latest > r.last ? '<b>日線待更新至 ' + r.latest + '</b>　' : '') +
    '<b>SPY ' +
    state +
    '</b> · ' +
    scale +
    '　｜　' +
    p.scanner.length +
    ' 隻股票　·　高於 EMA50 ' +
    p.breadth.above +
    '/' +
    p.breadth.ready +
    '（' +
    pct(p.breadth.pct) +
    '）　·　' +
    p.pending.length +
    ' 個待入市訊號　·　' +
    p.holdings.filter((h) => h.exitPending).length +
    ' 個待離場訊號　｜　下次開市 ' +
    r.next +
    '，收市後按日線確認模擬成交。';
  $('metrics').innerHTML = [
    ['帳戶權益 USD', fmt(s.finalEquity)],
    ['累計回報', signed(s.returnPct, true)],
    ['最大回撤', pct(s.maxDrawdownPct)],
    ['浮動盈虧 USD', signed(p.unrealized)],
    ['已平倉交易', s.count],
    ['盈利因子', s.profitFactor === 'Infinity' ? '∞' : fmt(s.profitFactor)],
  ]
    .map(([k, v]) => '<div><span class="label">' + k + '</span><b>' + v + '</b></div>')
    .join('');
  document.querySelectorAll('nav button').forEach((b, i) => b.classList.toggle('active', i === tab));
  $('page').innerHTML = [
    overview,
    () => scan(false),
    positions,
    journal,
    () =>
      card(
        '樣本外策略比較',
        '<p>只使用截至 ' +
          r.last +
          ' 的日線。預設按交易日先後以 70% 訓練、30% 測試，兩期各需至少 20 個交易日。此研究會在每段尾日平倉，不會改動模擬戶口。</p><div class="row"><label>測試開始日（可留空） <input type="date" id="split" max="' +
          r.last +
          '"></label>' +
          button('compare', '比較 5 組策略') +
          '</div>',
      ) + '<div id="study"></div>',
    () =>
      card(
        '逐段樣本外驗證',
        '<p>只使用截至 ' +
          r.last +
          ' 的日線。每段重新選參數，測試段不重疊，段末平倉。研究獨立於模擬戶口，至少需要 80 個交易日。大型股票池可能需時數分鐘。</p><div class="row"><label>訓練 / 測試交易日 <select id="windows28"><option value="120,60">120 / 60</option><option value="60,20">60 / 20</option><option value="504,126">504 / 126</option><option value="756,252">756 / 252</option></select></label>' +
          button('validate', '執行驗證') +
          '</div>',
      ) + '<div id="validation"></div>',
    () =>
      card(
        '資金效率 · B 策略',
        '<p>沿用本戶口的股票池及起始資金，測試至 ' +
          r.last +
          '。每年末及最後一天平倉，每段至少兩個交易日。八組情境各跑兩種滑點，只供研究。年息為固定假設，另有零息對照。</p><div class="strip"><label>假設現金年息（%） <input id="rate29" type="number" min="0.01" max="10" step="0.01" value="' +
          (capitalStudy?.rate ?? 3) +
          '"></label> ' +
          button('capital', '比較 8 組設定') +
          '</div>',
      ) + '<div id="capital29"></div>',
    () =>
      card(
        'V3.0 · 選股與核心組合',
        '<p>日線截至 ' +
          r.last +
          '。掃描只使用該日收市前已知的數據。回測會比較原版、新排名、ETF 核心及混合組合。每段至少兩日，日線不足時只展示選股。研究不影響模擬持倉。</p><div class="row">' +
          button('scan30', '只掃描股票') +
          button('selection', '執行完整比較') +
          '</div>',
      ) + '<div id="selection30"></div>',
  ][tab]();
  if (tab === 7 && selectionStudy) showSelection30($('selection30'), selectionStudy);
  if (tab === 6 && capitalStudy) showCapital29($('capital29'), capitalStudy);
  if (tab === 5 && validation) {
    $('windows28').value = validation.window;
    showValidation($('validation'), validation);
  }

  if (tab === 4 && study) showStudy($('study'), study);

  $('warnings').textContent = r.warnings.join(' ') + ' 每邊滑點 0.05%，佣金為零，容許碎股。僅供研究。';
  draw();
  if ($('lookup')) {
    const rows = [...$('page').querySelectorAll('tbody tr')];
    const apply = () => {
      const mode = $('sortScan').value,
        query = $('lookup').value.trim().toUpperCase();
      const indices = r.paper.scanner.map((_, i) => i);
      if (mode === 'rank')
        indices.sort(
          (a, b) => (r.paper.scanner[a].rsRank ?? Infinity) - (r.paper.scanner[b].rsRank ?? Infinity),
        );
      let n = 0;
      for (const i of indices) {
        const item = r.paper.scanner[i],
          el = rows[i];
        el.hidden = !item.symbol.includes(query) || (mode === 'pending' && !item.rank);
        if (!el.hidden) n++;
        el.parentNode.append(el);
      }
      $('matches').textContent = n + ' / ' + rows.length;
    };
    $('lookup').oninput = apply;
    $('sortScan').onchange = apply;
    apply();
  }
  if ($('note')) $('note').oninput = (e) => (draft = e.target.value);
  if ($('filter'))
    $('filter').onchange = (e) => {
      filter = e.target.value;
      view();
    };
}
async function fileData(f) {
  if (!f?.size) throw Error('請先選擇日線檔案。');
  if (f.size > 96 * 1024 * 1024) throw Error('檔案超過 96 MiB。');
  return { filename: f.name, text: await f.text() };
}
async function request(action, data = {}) {
  if (busy || preview) return;
  $('account').disabled = true;
  $('new').disabled = true;
  busy = true;
  const msg = $(action === 'create' ? 'error' : 'message');
  msg.textContent =
    action === 'selection' || action === 'scan30'
      ? '正在計算選股排名及對照結果…'
      : action === 'capital'
        ? '正在比較八組資金配置及滑點…'
        : action === 'validate'
          ? '正在逐段測試及模擬 5,000 條路徑…'
          : '處理中，下載日線可能需要數分鐘…';
  $('create').querySelector('.primary').disabled = true;
  try {
    const response = await fetch('/api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Paper': '2.6' },
      body: JSON.stringify({ action, id: r?.id, rev: r?.rev, ...data }),
    });
    let result = await response.json();
    if (!response.ok) throw Error(result.error);
    if (action === 'selection' || action === 'scan30') {
      selectionStudy = result;
      msg.textContent = '研究已儲存，模擬戶口維持不變。';
      if (tab === 7) showSelection30($('selection30'), result);
      return;
    }
    if (action === 'capital') {
      capitalStudy = result;
      msg.textContent = '研究已完成，沒有改動模擬戶口。';
      if (tab === 6) {
        $('rate29').value = result.rate;
        showCapital29($('capital29'), result);
      }
      return;
    }
    if (action === 'validate') {
      validation = result;
      validation.window = data.train + ',' + data.test;
      msg.textContent = '已儲存驗證紀錄，路徑可於終端查看。';
      if (tab === 5) showValidation($('validation'), validation);
      return;
    }
    if (action === 'compare') {
      study = result;
      msg.textContent = '';
      if (tab === 4) showStudy($('study'), study);
      return;
    }
    study = null;
    selectionStudy = null;
    capitalStudy = null;
    validation = null;
    if (result.id !== r?.id) arm = 'A';
    group = result.portfolios ? result : null;
    if (group) result = armView(arm);

    if (result.id !== r?.id) {
      draft = '';
      auto = false;
      filter = '';
      tab = 0;
    }
    if (action === 'note' && data.note === draft) draft = '';
    r = result;
    $('dialog').close();
    $('message').textContent = action === 'refresh' ? '已核對至 ' + r.last + '。' : '';
    $('error').textContent = '';
    render();
  } catch (e) {
    msg.textContent = e.message;
    if (r) $('account').value = r.id;
  } finally {
    busy = false;
    $('account').disabled = false;
    $('new').disabled = false;
    $('create').querySelector('.primary').disabled = false;
  }
}
function exportData(type) {
  const csv = type === 'csv';
  const blob = new Blob(
    [
      csv
        ? 'date,symbol,reason,quantity,price,signalDate\r\n' +
          fills()
            .map((row) => row.join(','))
            .join('\r\n')
        : JSON.stringify({ ...r, books: undefined }, null, 2),
    ],
    { type: csv ? 'text/csv' : 'application/json' },
  );
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'Backtest-3.0-' + r.last + '.' + type;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
document.querySelectorAll('nav button').forEach(
  (b, i) =>
    (b.onclick = () => {
      if (r) {
        tab = i;
        view();
      }
    }),
);
function armView(id) {
  const { portfolios, tracking, ...meta } = group;
  return { ...portfolios[id], ...meta };
}
document.onclick = async (e) => {
  if (e.target.dataset.arm && group && !busy) {
    arm = e.target.dataset.arm;
    r = armView(arm);
    filter = '';
    render();
    return;
  }

  const go = e.target.dataset.go;
  if (!go || !r || busy) return;
  if (/^\d$/.test(go)) {
    tab = +go;
    view();
    scrollTo(0, 0);
    return;
  }
  if (['csv', 'json'].includes(go)) return exportData(go);
  if (preview) {
    if (go === 'signal') {
      const prev = preview.findLastIndex((x, i) => i < index && x.paper.pending.length);
      if (prev < 0) {
        $('message').textContent = '已無更早的待入市訊號。';
        return;
      }
      index = prev;
      tab = 1;
    } else index += go === 'prev' ? -1 : 1;
    $('message').textContent = '';
    r = preview[index];
    render();
    return;
  }
  if (go === 'selection' || go === 'scan30') {
    selectionStudy = null;
    $('selection30').replaceChildren();
    return request(go);
  }
  if (go === 'capital') {
    const field = $('rate29');
    field.required = true;
    if (!field.reportValidity()) return;
    $('capital29').replaceChildren();
    capitalStudy = null;
    return request('capital', { rate: field.valueAsNumber });
  }
  if (go === 'validate') {
    const [train, test] = $('windows28').value.split(',').map(Number);
    validation = null;
    $('validation').replaceChildren();
    return request('validate', { train, test });
  }
  if (go === 'compare') return request('compare', { split: $('split').value });
  if (go === 'note') return request('note', { note: draft });
  if (go === 'refresh') {
    try {
      return request('refresh', r.mode === 'file' ? await fileData($('append').files[0]) : {});
    } catch (err) {
      $('message').textContent = err.message;
    }
  } else request('step', { days: { one: 1, five: 5, end: 'end' }[go] });
};
$('account').onchange = (e) => request('read', { id: +e.target.value });
$('new').onclick = () => {
  $('error').textContent = '';
  $('mode').onchange();
  $('dialog').showModal();
};
$('close').onclick = () => $('dialog').close();
$('mode').onchange = () => {
  const m = $('mode').value;
  document.querySelectorAll('[data-mode]').forEach((el) => {
    el.hidden = !el.dataset.mode.split(' ').includes(m);
    el.querySelector('input,select').disabled = el.hidden;
  });
  $('hint').textContent = {
    seed: '請選擇 A/B/C 起始 JSON。每戶資金固定為 US$100,000。匯入後可按「更新日線」經 Yahoo 補回缺少的完整交易日。',
    demo: '生成合成行情，只供測試操作。',
    replay: '請提供開始日前至少 51 個交易日的 SPY，所有代號尾日須一致。',
    file: '請提供截至 ' + r.latest + ' 的日線及至少 51 個交易日預熱。下次更新須包含上次尾日。',
    watch:
      '按 2024 年底歷史名單固定次序向 Yahoo 逐隻下載，初次跳過缺價股票，直至取得 300 隻，另加 SPY 及 QQQ。需時數分鐘，可在終端查看進度。之後固定名單。',
    yahoo: '只會把代號及日期送到 Yahoo。由最近已完成的交易日開始，紐約時間 16:15 後更新。',
  }[m];
};
$('create').onsubmit = async (e) => {
  e.preventDefault();
  const { source, ...data } = Object.fromEntries(new FormData(e.target));
  try {
    await request('create', { ...data, ...(source ? await fileData(source) : {}) });
  } catch (err) {
    $('error').textContent = err.message;
  }
};
if (preview) {
  document.querySelectorAll('nav button:nth-child(n+5)').forEach((el) => (el.hidden = true));
  r = preview[index];
  $('message').textContent = '';
  render();
} else {
  $('actions').onchange = (e) => {
    if (e.target.id === 'auto') auto = e.target.checked;
  };
  setInterval(() => {
    if (auto && r.mode === 'yahoo' && !busy && !$('dialog').open && !draft) request('refresh');
  }, 900000);
  request('read');
}

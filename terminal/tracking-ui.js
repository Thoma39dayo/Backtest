// Shared by the local dashboard and self-contained snapshots.
function showTracking(host, tracking, compact = false) {
  const { days, capital, rows, summaries } = tracking,
    ids = ['A', 'B', 'C'],
    end = days.at(-1);
  const el = (q) => host.querySelector(q);
  const safe = (x) => String(x).replace(/[<>&"']/g, '');
  const dollar = (x) =>
    x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const signed = (x, suffix = '') =>
    `<span class="${x > 0 ? 'good' : x < 0 ? 'bad' : ''}">${x > 0 ? '+' : ''}${dollar(x)}${suffix}</span>`;
  const table = (heads, body) =>
    `<div class="scroll"><table><thead><tr>${heads
      .split(' ')
      .map((h) => '<th>' + h + '</th>')
      .join(
        '',
      )}</tr></thead><tbody>${body.map((row) => '<tr>' + row.map((v) => '<td>' + v + '</td>').join('') + '</tr>').join('')}</tbody></table></div>`;
  const labels = {
    pending: '待開市',
    filled: '成交',
    rs: '相對強度不足',
    bear: '弱市',
    held: '已有持倉',
    breadth: '寬度不足',
    slots: '持倉數上限',
    exposure: '倉位上限',
    invalid_gap: '跳空不合規',
    market: '市況不符',
    no_next_session: '無下一日',
  };
  const color = ['var(--ink)', 'var(--accent)', 'var(--muted)'];
  const arm = (id, i) => `<b style="color:${color[i]}">${id}　${safe(summaries[id].label)}</b>`;
  const n = days.length - 1;
  const plot = () => {
    if (!n) return '<p>首日只記錄收市訊號，下一個交易日更新後會顯示權益曲線。</p>';
    const lines = ids.map((id) => days.map((d) => 100 * (d[id].equity / capital - 1)));
    const lo = Math.min(0, ...lines.flat()) - 0.5,
      hi = Math.max(0, ...lines.flat()) + 0.5;
    const x = (i) => 64 + (730 * i) / n,
      y = (v) => 14 + (172 * (hi - v)) / (hi - lo);
    const grid = [0, 1, 2, 3, 4]
      .map((i) => {
        const v = lo + ((hi - lo) * i) / 4;
        return `<path d="M64 ${y(v)}H794" stroke="var(--rule)"/><text x="55" text-anchor="end" y="${y(v) + 4}">${v.toFixed(1)}%</text>`;
      })
      .join('');
    return `<div class="chart"><svg viewBox="0 0 810 215" role="img" aria-label="三戶累計回報百分比">${grid}<path d="M64 ${y(0)}H794" stroke="var(--muted)"/>${lines.map((vs, j) => `<polyline points="${vs.map((v, i) => x(i).toFixed(2) + ',' + y(v).toFixed(2)).join(' ')}" fill="none" stroke="${color[j]}" stroke-width="1.9" stroke-dasharray="${['none', '6 2', '2 2'][j]}"/>`).join('')}<path class="cursor28" stroke="var(--ink)" stroke-dasharray="3 2"/><text x="64" y="207">${days[0].date}</text><text x="794" y="207" text-anchor="end">${end.date}</text></svg></div><input type="range" min="0" max="${n}" value="${n}" aria-label="選擇逐日對賬日期">`;
  };
  const prevOpen = el('details')?.open;
  const diff = rows.filter((r) => r.different).length;
  const body = `<div class="row"><p>${days[0].date} 至 ${end.date}　·　每戶起始 US$${dollar(capital)}</p><button class="daily28">匯出每日 CSV</button></div>
 ${table(
   '策略 期末權益 回報 最大回撤 已平倉損益 未平倉交易損益 平倉數 待入市',
   ids.map((id, i) => {
     const s = summaries[id];
     return [
       arm(id, i),
       dollar(end[id].equity),
       signed(s.returnPct, '%'),
       dollar(s.dd) + '%',
       signed(s.closed),
       signed(s.open),
       s.count,
       s.pending,
     ];
   }),
 )}
 <p>未平倉交易包括部分減倉損益。總權益按每日收市價計算。</p>
 ${plot()}<div class="selected28"></div>
 <h2>訊號對照</h2><p>按股票及訊號日配對。共 ${rows.length} 組，當中 ${diff} 組入市型態或處理結果不同。損益截至 ${end.date}，上方日期滑桿只影響每日對賬。</p>
 <div class="strip"><select class="filter28" aria-label="篩選訊號"><option value="all">全部訊號</option><option value="different">只看分歧</option><option value="pending">待開市</option><option value="filled">有成交</option></select><input type="search" placeholder="股票代號" aria-label="搜尋股票"><button class="signals28">匯出篩選結果 CSV</button></div>
 <div class="events28"></div>`;
  const title = `三戶逐日對賬　·　${days.length} 個交易日`;
  host.innerHTML = `<section class="v28"><article>${compact ? `<details ${prevOpen ? 'open' : ''}><summary>${title}　／　查看訊號分歧及匯出 CSV</summary>${body}</details>` : `<h2>${title}</h2>${body}`}</article></section>`;
  function day(i) {
    const d = days[i];
    el('.cursor28')?.setAttribute('d', 'M' + (64 + (730 * i) / n) + ' 12V188');
    el('.selected28').innerHTML = table(
      d.date + ' 收市權益 即日盈虧 倉位 持倉數 開倉 平倉',
      ids.map((id, j) => {
        const p = d[id];
        return [
          arm(id, j),
          dollar(p.equity),
          signed(p.pnl),
          dollar(p.grossPct) + '%',
          p.positions,
          p.entries,
          p.exits,
        ];
      }),
    );
  }
  if (n) el('input[type=range]').oninput = (e) => day(+e.target.value);
  day(n);
  const filter = el('.filter28'),
    query = el('input[type=search]');
  const selected = () =>
    rows.filter(
      (r) =>
        r.symbol.includes(query.value.trim().toUpperCase()) &&
        (filter.value === 'all' ||
          (filter.value === 'different'
            ? r.different
            : ids.some((id) => r[id]?.status === filter.value))),
    );
  const outcome = (s) =>
    !s
      ? '—'
      : (s.setup === 'breakout' ? '突破' : '回調') +
        ' · ' +
        (s.status === 'filled' ? (s.exit ? '已平倉' : '持倉中') : safe(labels[s.status] ?? s.status));
  function show() {
    const list = selected();
    el('.events28').innerHTML = list.length
      ? table(
          '訊號日期 股票 A B C',
          list.map((r) => [
            r.date,
            safe(r.symbol),
            ...ids.map((id) => {
              const s = r[id];
              return (
                outcome(s) +
                (s?.entry
                  ? ' ' +
                    signed(s.pnl) +
                    '<br><small>' +
                    s.entry +
                    ' → ' +
                    (s.exit ?? '持有中') +
                    '</small>'
                  : '')
              );
            }),
          ]),
        )
      : rows.length
        ? '<p>沒有符合的訊號。清除股票代號或切換至「全部訊號」再試。</p>'
        : '<p>截至此日未有訊號，取得下一個交易日的數據後再查看。</p>';
    el('.signals28').disabled = !list.length;
  }
  query.oninput = filter.onchange = show;
  show();
  function csv(name, fields, records) {
    const quote = (v) =>
      '"' +
      (typeof v === 'string' && /^[\s=+\-@]/.test(v) ? "'" : '') +
      String(v ?? '').replaceAll('"', '""') +
      '"';
    const text = [fields, ...records].map((r) => r.map(quote).join(',')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + text], { type: 'text/csv;charset=utf-8' }));
    a.download = 'ABC-' + name + '-' + end.date + '.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  el('.daily28').onclick = () =>
    csv(
      'daily',
      ['date', 'arm', 'equity', 'daily_pnl', 'exposure_pct', 'positions', 'entries', 'exits'],
      days.flatMap((d) =>
        ids.map((id) => {
          const p = d[id];
          return [d.date, id, p.equity, p.pnl, p.grossPct, p.positions, p.entries, p.exits];
        }),
      ),
    );
  el('.signals28').onclick = () =>
    csv(
      'signals',
      ['as_of', 'signal_date', 'symbol', 'different', 'arm', 'setup', 'status', 'entry', 'exit', 'pnl'],
      selected().flatMap((r) =>
        ids.map((id) => {
          const s = r[id];
          return [
            end.date,
            r.date,
            r.symbol,
            r.different,
            id,
            s?.setup,
            s?.status ?? 'none',
            s?.entry,
            s?.exit,
            s?.pnl,
          ];
        }),
      ),
    );
}

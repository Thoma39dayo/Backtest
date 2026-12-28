// Used as an external script in the local app and embedded in standalone reports.
function showCapital29(host, study) {
  const { capital, rate, result, days, audits, type } = study;
  const start = audits[0].first,
    end = audits.at(-1).last;
  const fmt = (x, d = 2) =>
    x == null
      ? '—'
      : x === 'Infinity'
        ? '∞'
        : Number(x).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  const pct = (x) => (x == null ? '—' : fmt(x) + '%');
  const signed = (x, unit = '%') =>
    `<span class="${x > 0 ? 'good' : x < 0 ? 'bad' : ''}">${x > 0 ? '+' : ''}${fmt(x)}${unit}</span>`;
  const table = (head, rows) =>
    `<div class="scroll"><table><thead><tr>${head
      .split(' ')
      .map((t) => '<th>' + t + '</th>')
      .join(
        '',
      )}</tr></thead><tbody>${rows.map(([cls, ...cells]) => `<tr class="${cls}">${cells.map((c) => '<td>' + c + '</td>').join('')}</tr>`).join('')}</tbody></table></div>`;
  const heading = (title, right = '') => `<div class="row"><h2>${title}</h2>${right}</div>`;
  const find = (q) => host.querySelector(q);
  const save = (data, ext, mime) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type: mime }));
    a.download = 'Capital29-' + start + '-' + end + '.' + ext;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  const short = days < 60;
  const note =
    type === 'demo'
      ? 'Synthetic Data — For Functional Testing Only'
      : type === 'historical'
        ? '歷史成分股按有效期納入。每年剔除該段報價不完整的股票，公告時間未核實，仍可能有前視偏差。'
        : '固定股票池可能有選股及倖存者偏差。';
  const chart = (x) => {
    const series = [
      x.daily.map((d) => d.equity),
      result[0].daily.map((d) => d.equity),
      x.daily.map((d) => d.matched),
    ].map((ys) => ys.map((y) => (y / capital - 1) * 100));
    const lo = Math.min(0, ...series.flat()) - 0.15,
      hi = Math.max(0, ...series.flat()) + 0.15;
    const cx = (i) => 70 + (620 * i) / (days - 1),
      cy = (v) => 12 + (179 * (hi - v)) / (hi - lo);
    const grid = Array.from({ length: 5 }, (_, i) => {
      const v = lo + ((hi - lo) * i) / 4;
      return `<path d="M70 ${cy(v)}H690" stroke="var(--rule)"/><text text-anchor="end" x="62" y="${cy(v) + 4}">${pct(v)}</text>`;
    }).join('');
    const lines = [2, 1, 0]
      .map(
        (j) =>
          `<polyline fill="none" stroke="${['var(--accent)', 'var(--ink)', 'var(--muted)'][j]}" stroke-dasharray="${['none', '6 3', '2 2'][j]}" stroke-width="${j ? 1.5 : 2.1}" points="${series[j].map((v, i) => cx(i).toFixed(2) + ',' + cy(v).toFixed(2)).join(' ')}"/>`,
      )
      .join('');
    return `<div class="chart"><svg role="img" aria-label="所選組合、原版 B 及同倉位 SPY 累計回報" viewBox="0 0 710 222">${grid}${lines}<path class="cross29" stroke="var(--muted)" stroke-dasharray="3 3"/><text x="70" y="214">${start}</text><text text-anchor="end" x="690" y="214">${end}</text></svg></div>
 <input type="range" min="0" max="${days - 1}" value="${days - 1}" aria-label="查閱收市日"><div class="marker"></div>`;
  };
  let chosen = 'F',
    withRate = false;
  function render() {
    const x = result.find((p) => p.id === chosen),
      s = x.summary;
    const b = result[0].summary;
    const comparison = table(
      '設定 累計回報 年化回報 最大回撤 平均倉位 Sharpe 交易 交易淨損益 現金利息 雙倍滑點回報',
      result
        .filter((p) => !withRate || p.rate)
        .map((p) => {
          const t = p.summary;
          return [
            p === x ? 'focus' : '',
            `<button data-plan="${p.id}">${p.id}　${p.name}</button>`,
            signed(t.returnPct),
            pct(t.cagr),
            pct(t.dd),
            pct(t.exposure),
            fmt(t.sharpe),
            t.count,
            signed(t.net, ''),
            fmt(t.interest),
            signed(p.stress.returnPct),
          ];
        }),
    );
    const item = (label, v) => `<div class="limits"><span>${label}</span><b>${v}</b></div>`;
    const selected = x.id + '　' + x.name;
    const zero = result.find((p) => p.expand === x.expand && p.bullOnly === x.bullOnly && p.rate === 0);
    const prior = (p) => 100 * (p.periods.at(-2).final / capital - 1);
    const before =
      x.periods.length > 1
        ? `<p>截至 ${x.periods.at(-2).to}，所選組累計 ${signed(prior(x))}，原版 B 累計 ${signed(prior(result[0]))}。最後一段兩組回報相差 ${signed(100 * (x.periods.at(-1).final / x.periods.at(-1).initial - result[0].periods.at(-1).final / result[0].periods.at(-1).initial), ' 個百分點')}。</p>`
        : '';
    const risk = `<p>同規則零息組最大回撤 ${pct(zero.summary.dd)}，${zero.summary.dd > 15 ? '高於' : '不高於'}原有 15% 研究門檻。${short ? '樣本很短，回撤數字參考價值有限。' : ''}</p>`;
    host.innerHTML = `<section class="v28">
 <article>${heading('八組測試 · ' + days + ' 個交易日', '<div class="strip"><button class="csv29">每日 CSV</button><button class="json29">完整 JSON</button></div>')}
 <p>${start} 至 ${end}　｜　期初 $${fmt(capital, 0)}　｜　全額持有 SPY ${signed(study.spy)}　｜　全額現金按年息 ${pct(rate)} 計 ${signed(result[1].summary.cashOnly)}</p>
 <p>${note} ${short ? '這段只有 ' + days + ' 日，不顯示年化回報及 Sharpe，亦不足以判定策略優劣。' : '歷史重播曾用於策略研究，結果並非獨立前向驗證。'}</p>
 <div class="row"><span>代號帶「+」按假設年息 ${pct(rate)} 計算，其他組別不計息。點選設定查看下方分析。</span><button class="only29">${withRate ? '顯示全部' : '只看計息組'}</button></div>
 ${comparison}
 <p class="legend">B 入市總倉位上限 35%。F 強市提高至 60%。G 只在強市接受新訊號。FG 同時套用 F 及 G。各組最多五個持倉。</p>
 </article>
 <div class="pane"><article>${heading(selected + ' · 累計回報', signed(s.returnPct))}
 <p class="legend"><b class="accent">實線　${x.id}</b>　長虛線　原版 B　　短虛線　同倉位 SPY（同一現金年息）</p>
 ${chart(x)}
 </article><article>${heading('回報來源 · USD', '<span class="badge">' + x.id + '</span>')}
 ${item('期末權益', fmt(s.final))}${item('交易淨損益', signed(s.net, ''))}${item('現金利息', signed(s.interest, ''))}${item('相對 B 權益差額', signed(x.delta.vsB, ''))}
 ${item('相對同倉位 SPY', signed(s.gap, ' 個百分點'))}
 ${item('同倉位 SPY 回報', signed(s.matched))}
 ${item('相對 B 回撤變化', fmt(s.dd - b.dd) + ' 個百分點')}
 <p class="legend">${x.rate ? '對比同規則零息組，總權益相差 ' + signed(x.delta.cashEffect, '') + ' 美元，其中交易損益相差 ' + signed(x.delta.reinvestment, '') + ' 美元。' : '本組不計現金利息。可選擇同代號的「+」組比較。'} 分段結算尾差 ${fmt(s.rounding)} 美元。</p>
 </article></div>
 <article>${heading(selected + ' · 按時段拆解', '<span class="badge">平均倉位 ' + pct(s.exposure) + '　最高收市倉位 ' + pct(s.peakExposure) + '</span>')}
 ${table(
   '時段 原版B 所選回報 段內回撤 交易淨損益 現金利息 平均倉位 交易 上限拒單 市況額外過濾 雙倍滑點回報',
   x.periods.map((p, i) => [
     '',
     p.from + ' → ' + p.to,
     signed(result[0].periods[i].returnPct),
     signed(p.returnPct),
     pct(p.dd),
     signed(p.net, ''),
     fmt(p.interest),
     pct(p.exposure),
     p.count,
     p.blocked,
     p.filtered,
     signed(x.stressPeriods[i].returnPct),
   ]),
 )}
 ${before}${risk}
 <p>每段最後一日平倉，結餘轉入下一段。上限只限制開倉，不強制沽出現有持倉。上限拒單只計完全無法入市的訊號。</p>
 <details><summary>計算方法及數據覆蓋</summary>
 <p>強市指訊號日 SPY 收市高於 EMA50，且 EMA50 高於十個交易日前。弱市不入場。橫行市每筆風險預算為 0.25%，強市為 0.5%。按訊號次日開市成交，單邊滑點 0.05%，壓力測試 0.10%，零佣金。未計稅項。交易淨損益已扣成交成本。</p>
 <p>利息按上一交易日收市的非負現金餘額及實際相隔日數除以 365 計算，於下一交易日開市前入賬。這是假設收益，沒有使用歷史存款利率。年化回報及 Sharpe 採用 252 日，Sharpe 的無風險利率設為零，利息亦會提高此比率。</p>
 <p>同倉位 SPY 以策略上日收市股票比重乘 SPY 收市至收市回報，剩餘現金按該組相同利率計息。參考線忽略再平衡成本及盤中交易，無法精確複製風險。</p>
 ${table(
   '開始 完結 股票數 成分股日覆蓋 剔除數',
   audits.map((a) => ['', a.first, a.last, a.symbols, pct(a.coverage?.pct), a.excluded?.length ?? '—']),
 )}
 </details></article></section>`;
    const slider = find('input[type=range]');
    slider.oninput = () => {
      const i = +slider.value,
        d = x.daily[i];
      find('.cross29').setAttribute('d', 'M' + (70 + (620 * i) / (days - 1)) + ' 10V191');
      find('.marker').textContent =
        d.date +
        '　權益 $' +
        fmt(d.equity) +
        '　倉位 ' +
        pct(d.grossPct) +
        '　回撤 ' +
        pct(d.dd) +
        '　現金 $' +
        fmt(d.cash);
    };
    slider.oninput();
    host.querySelectorAll('[data-plan]').forEach(
      (button) =>
        (button.onclick = () => {
          chosen = button.dataset.plan;
          render();
        }),
    );
    find('.only29').onclick = () => {
      withRate = !withRate;
      if (withRate && !x.rate) chosen += '+';
      render();
    };
    find('.json29').onclick = () => save(JSON.stringify(study), 'json', 'application/json');
    find('.csv29').onclick = () =>
      save(
        '\ufeff' +
          [
            'date,plan,rate_pct,equity,drawdown_pct,exposure_pct,cash,interest,matched_spy,cash_only',
            ...result.flatMap((p) =>
              p.daily.map((d) =>
                [
                  d.date,
                  p.id,
                  p.rate,
                  d.equity,
                  d.dd,
                  d.grossPct,
                  d.cash,
                  d.interest,
                  d.matched,
                  d.cashOnly,
                ].join(','),
              ),
            ),
          ].join('\r\n'),
        'csv',
        'text/csv;charset=utf-8',
      );
  }
  render();
}

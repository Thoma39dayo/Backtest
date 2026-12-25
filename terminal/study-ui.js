// Shared by the local dashboard and a self-contained, read-only research report.
function showStudy(host, data) {
  let phase = 'test',
    chosen = data.choice;
  const num = (x, n = 2) =>
    x === null
      ? '—'
      : x === 'Infinity'
        ? '∞'
        : Number(x).toLocaleString('en-US', { minimumFractionDigits: n, maximumFractionDigits: n });
  const pct = (x) => (x == null ? '—' : num(x) + '%');
  const signed = (x) =>
    '<span class="' +
    (x < 0 ? 'bad' : x > 0 ? 'good' : '') +
    '">' +
    (x > 0 ? '+' : '') +
    pct(x) +
    '</span>';
  function draw() {
    const period = data[phase],
      { results, coverage, benchmarks, breadth, capital } = period;
    const picked = results[data.choice],
      current = results[chosen],
      control = results.control;
    const count = breadth.map((x) => x.ready);
    const dates = breadth.map((x) => x.date);
    const points = current.equity.map((x) => 100 * (x / capital - 1));
    const ref = control.equity.map((x) => 100 * (x / capital - 1));
    const hi = Math.max(...points, ...ref, 0) + 1,
      lo = Math.min(...points, ...ref, 0) - 1;
    const X = (i) => 56 + (828 * i) / (points.length - 1);
    const Y = (x) => 14 + (175 * (hi - x)) / (hi - lo);
    const line = (xs, y) => xs.map((x, i) => X(i).toFixed(1) + ',' + y(x).toFixed(1)).join(' ');
    const grid = Array.from({ length: 5 }, (_, i) => {
      const v = lo + (i * (hi - lo)) / 4;
      return `<path stroke="#e2dfd7" d="M55 ${Y(v)}H884"/><text x="48" y="${Y(v) + 4}" text-anchor="end">${num(v, 1)}%</text>`;
    }).join('');
    const rows = Object.entries(results)
      .map(
        ([k, r]) =>
          `<tr class="${k === chosen ? 'highlight' : ''}"><td><button data-strategy="${k}">${r.label}</button> ${k === data.choice ? '<small class="accent">事前選定</small>' : ''}</td><td>${signed(r.returnPct)}</td><td>${pct(r.maxDrawdownPct)}</td><td>${num(r.sharpe)}</td><td>${r.count}</td><td>${r.pullbacks} / ${r.breakouts}</td><td>${pct(r.winRate)}</td><td>${num(r.profitFactor)}</td><td>${pct(r.avgGrossPct)}</td></tr>`,
      )
      .join('');
    const title = phase === 'train' ? '訓練期' : phase === 'review' ? '已看過的歷史重播' : '樣本外測試';
    host.innerHTML = `<article class="study-head">
 <div class="row"><h2>${title}　<small>${period.from} 至 ${period.to}</small></h2><div class="row">${[
   ['train', '訓練期'],
   ['test', '測試期'],
   ['review', '2025 重播'],
 ]
   .filter(([k]) => data[k])
   .map(
     ([k, label]) =>
       '<button data-phase="' +
       k +
       '" class="' +
       (phase === k ? 'primary' : '') +
       '">' +
       label +
       '</button>',
   )
   .join('')}</div></div>
 <p>${data.type === 'demo' ? 'Synthetic Data — For Functional Testing Only · ' : ''}${data.fallback ? '沒有策略符合條件，沿用基準。' : '按訓練期 Sharpe 選出「' + picked.label + '」，至少需要 10 宗平倉交易。'}${phase === 'review' ? '此段曾用於策略開發，只作覆核。' : '其他策略只供同期對照。'}每個時段獨立以 $${num(capital, 0)} 空倉開始。</p>
 <div class="study-stats">${[
   ['事前選定 · 累計', signed(picked.returnPct)],
   ['V2.6 · 累計', signed(control.returnPct)],
   ['SPY · 累計', signed(benchmarks.SPY)],
   ['QQQ · 累計', signed(benchmarks.QQQ)],
   ['每日可評估股票', Math.min(...count) + '–' + Math.max(...count)],
 ]
   .map(([a, b]) => '<div><small>' + a + '</small><b>' + b + '</b></div>')
   .join('')}</div>
 <div class="scroll"><table><thead><tr>${['策略 · 按名稱切換曲線', '累計回報', '最大回撤', 'Sharpe', '交易', '回調 / 突破', '勝率', '盈利因子', '平均倉位'].map((x) => '<th>' + x + '</th>').join('')}</tr></thead><tbody>${rows}</tbody></table></div>
 <p>${coverage ? '有效成分股日覆蓋率 ' + pct(coverage.pct) + '。期內 ' + coverage.requested + ' 個代號，其中 ' + coverage.included + ' 個通過資料檢查。' : '固定股票池可能有倖存者偏差。'} SPY、QQQ 按首尾收市價計算，沒有套用策略的 35% 入市倉位上限。</p>
 </article>
 <article><div class="row"><h2>累計回報與市場寬度</h2><span><b class="accent">━ ${current.label}</b>　<small>┅ V2.6 市況回調</small></span></div>
 <div class="study-plot"><svg viewBox="0 0 900 302" role="img" aria-label="累計回報及每日高於 EMA50 股票比例">${grid}
 <path d="M55 ${Y(0)}H884" stroke="#b4ada0" stroke-dasharray="2 4"/>
 <polyline points="${line(ref, Y)}" stroke="#8c887e" stroke-width="1.7" stroke-dasharray="4 3" fill="none"/>
 <polyline points="${line(points, Y)}" stroke="#5540be" stroke-width="2.1" fill="none"/>
 <rect x="55" y="210" width="829" height="60" fill="#f3f1eb"/>
 <text x="48" text-anchor="end" y="244">50%</text>
 <path d="M55 240H884" stroke="#99958c" stroke-dasharray="4 3"/>
 <polyline points="${line(
   breadth.map((b) => b.pct),
   (v) => 270 - v * 0.6,
 )}" fill="none" stroke="#41867c" stroke-width="1.35"/>
 <line id="cursor27" y1="12" y2="270" stroke="#5540be" opacity=".5"/>
 ${[0, 0.25, 0.5, 0.75, 1]
   .map((t) => {
     const i = Math.round(t * (dates.length - 1));
     return (
       '<text text-anchor="' +
       (t === 0 ? 'start' : t === 1 ? 'end' : 'middle') +
       '" x="' +
       X(i) +
       '" y="294">' +
       dates[i] +
       '</text>'
     );
   })
   .join('')}</svg></div>
 <div class="row"><small id="mark27"></small><input aria-label="查看交易日" id="day27" type="range" min="0" max="${dates.length - 1}" value="${dates.length - 1}"></div>
 <p>下圖為當日收市價高於 EMA50 的股票比例。寬度過濾只在比例達 50% 時允許新倉。所選策略有 ${current.ambiguous} 次日線觸價次序未明，按引擎假設處理。</p></article>
 <article><details><summary>計算方法與數據限制</summary>
 <p>回調以 ADR ≥ 3%、20 日升幅 ≥ 20% 配合趨勢及回調條件。突破要求 ADR ≥ 3%、收市高於 EMA50 及之前 20 個交易日最高價，成交量至少為之前 20 日平均的 1.2 倍。雙策略同時觸發只計回調一次。</p>
 <p>相對強度 RS 為 20 日與 50 日相對 SPY 的超額回報平均值。要求正數及排名前半。各策略按 SPY 市況調整風險，下一交易日開市模擬成交，每邊滑點 0.05%，佣金為零，最多 5 個持倉，每段最終收市平倉。</p>
 <p>${coverage ? '按歷史成分股有效期計算，移除公告日未核實。缺價或不合規的代號會在該整段剔除，因此仍有前視及倖存者偏差。行情來自 weib08 日線，歷史名單來自 Farrell J. Aultman 的 sp500 資料。' : '只比較同一組輸入股票，各股完成預熱後才參與。'}此前已研究過部分時段。歷史切分不能代替真正的前向模擬。</p></details></article>`;
    host.querySelectorAll('[data-phase]').forEach(
      (b) =>
        (b.onclick = () => {
          phase = b.dataset.phase;
          draw();
        }),
    );
    host.querySelectorAll('[data-strategy]').forEach(
      (b) =>
        (b.onclick = () => {
          chosen = b.dataset.strategy;
          draw();
        }),
    );
    const slider = host.querySelector('#day27'),
      svg = host.querySelector('svg');
    function focus(i) {
      slider.value = i;
      const marker = host.querySelector('#cursor27');
      for (const k of ['x1', 'x2']) marker.setAttribute(k, X(i));
      host.querySelector('#mark27').textContent =
        dates[i] +
        '　累計 ' +
        pct(points[i]) +
        '　｜　高於 EMA50　' +
        breadth[i].above +
        ' / ' +
        breadth[i].ready +
        ' · ' +
        pct(breadth[i].pct);
    }
    svg.onpointermove = (e) => {
      const box = svg.getBoundingClientRect();
      focus(
        Math.min(
          dates.length - 1,
          Math.max(
            0,
            Math.round(((((e.clientX - box.left) * 900) / box.width - 56) / 828) * (dates.length - 1)),
          ),
        ),
      );
    };
    slider.oninput = () => focus(+slider.value);
    focus(dates.length - 1);
  }
  draw();
}

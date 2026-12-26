// Standalone HTML and localhost use the same read-only view.
function showSelection30(host, study) {
  const { snapshot: s, result, benchmarks, capital, type } = study;
  const find = (q) => host.querySelector(q);
  const escape = (x) => String(x).replace(/[<>&"']/g, '');
  const fmt = (v, n = 2) =>
    v == null
      ? '—'
      : v === 'Infinity'
        ? '∞'
        : Number(v).toLocaleString('en-US', { minimumFractionDigits: n, maximumFractionDigits: n });
  const pct = (v) => (v == null ? '—' : fmt(v) + '%');
  const sign = (x, unit = '%') =>
    `<span class="${x > 0 ? 'good' : x < 0 ? 'bad' : ''}">${x > 0 ? '+' : ''}${fmt(x)}${unit}</span>`;
  const title = (t, right = '') => `<div class="row"><h2>${t}</h2>${right}</div>`;
  const table = (heads, rows) =>
    `<div class="scroll"><table><thead><tr>${heads
      .split(' ')
      .map((t) => '<th>' + t + '</th>')
      .join(
        '',
      )}</tr></thead><tbody>${rows.map(([cls, ...cells]) => `<tr class="${cls}">${cells.map((c) => '<td>' + c + '</td>').join('')}</tr>`).join('')}</tbody></table></div>`;
  const item = (t, v) => `<div class="limits"><span>${t}</span><b>${v}</b></div>`;
  const button = (k, t, active = false) =>
    `<button data-view30="${k}" class="${active ? 'primary' : ''}">${t}</button>`;
  const note =
    type === 'demo'
      ? 'Synthetic Data — For Functional Testing Only'
      : type === 'historical'
        ? '歷史成分股按有效期納入。公告日期未逐一核實，剔除段內報價不完整的股票仍可能有前視偏差。'
        : '固定股票池有選股及倖存者偏差。';
  const labels = {
    candidate: '待開市核對',
    waiting: '未有形態',
    rs: '相對強度不足',
    liquidity: '成交額不足',
    quality: '排名未達前 30%',
    bear: '弱市暫停',
    bull: '強市',
    range: '橫行或預熱中',
    pullback: '回調',
    breakout: '突破',
  };
  const eligible = s.rows.filter((x) => x.status === 'candidate');
  const save = (name, text, type) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = 'Backtest30-' + s.date + '-' + name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  const csv = (name, rows) => {
    const quote = (v) =>
      '"' +
      (typeof v === 'string' && /^[\s=+\-@]/.test(v) ? "'" : '') +
      String(v ?? '').replaceAll('"', '""') +
      '"';
    save(
      name,
      '\ufeff' + rows.map((r) => r.map(quote).join(',')).join('\r\n'),
      'text/csv;charset=utf-8',
    );
  };
  let tab = result ? 'study' : 'scan',
    chosen = 'SL';
  const byId = (id) => result.find((p) => p.id === id);
  function scan() {
    find('.body30').innerHTML =
      `<article>${title('收市選股 · ' + s.date, '<button class="csv30">匯出篩選 CSV</button>')}
 <p>SPY ${s.state === 'bear' ? '弱市' : labels[s.state]}　｜　可排名 ${s.rows.length} / ${s.symbols} 隻　｜　原版訊號 ${s.rows.filter((r) => r.oldCandidate).length}　｜　L 組訊號 ${eligible.length}</p>
 <p>掃描按空倉計算。排名高仍要符合回調或放量突破條件，下一個開市日再核對價格、止蝕及可用資金。</p>
 <div class="strip"><select class="scope30" aria-label="選股篩選"><option value="all">全部已預熱</option><option value="ready">符合 L 訊號</option><option value="passed">通過 L 排名及成交額</option><option value="diff">原版有訊號但 L 剔除</option></select>
 <input type="search" aria-label="搜尋股票" placeholder="輸入股票代號"><select aria-label="排序" class="sort30"><option value="rank">綜合排名</option><option value="rsRank">原版排名</option><option value="dollars">平均成交額</option></select></div>
 <div class="score30" aria-live="polite"></div><div class="rows30"></div><p class="legend">效率介乎 −1 至 1。離高位顯示收市價相對包括當日在內的 50 日最高價。成交額以此前 20 日復權收市價乘成交量估算。未預熱的股票不參與排名。</p>
 <details><summary>綜合分數點計？</summary><p>在同一日的股票池內，各項按百分位計分，同值取平均名次。45% 相對強度、25% 升勢效率、20% 接近 50 日高位、10% 成交額。相對強度為 20 日及 50 日相對 SPY 升幅的平均。效率為 20 日價格淨變化除以每日變動絕對值之和。分數並非上升機率。</p></details></article>`;
    const scope = find('.scope30'),
      search = find('input[type=search]'),
      sort = find('.sort30');
    const selected = () =>
      s.rows
        .filter(
          (r) =>
            r.symbol.includes(search.value.trim().toUpperCase()) &&
            {
              all: true,
              ready: r.status === 'candidate',
              passed: !r.reason,
              diff: r.oldCandidate && r.status !== 'candidate',
            }[scope.value],
        )
        .sort((a, b) =>
          sort.value === 'dollars' ? b.dollars - a.dollars : a[sort.value] - b[sort.value],
        );
    function display() {
      const list = selected();
      find('.rows30').innerHTML = list.length
        ? table(
            '股票 綜合排名 原排名 分數 形態 L組結果 20日超額 50日超額 效率 離高位 成交額（百萬美元）',
            list.map((r) => [
              r.status === 'candidate' ? 'focus' : '',
              `<button data-stock30="${r.rank}">${escape(r.symbol)}</button>`,
              r.rank,
              r.rsRank,
              fmt(r.score, 1),
              labels[r.setup] ?? '—',
              labels[r.status],
              sign(r.excess20, ' pp'),
              sign(r.excess50, ' pp'),
              fmt(r.efficiency),
              pct(r.distance),
              fmt(r.dollars / 1e6),
            ]),
          )
        : '<p>沒有符合的股票。可清除代號或選擇「全部已預熱」。</p>';
      const explain = (x) => {
        const badge = find('.score30');
        if (!x) {
          badge.replaceChildren();
          return;
        }
        const weights = [
          ['相對強度', 0.45, x.momentum],
          ['升勢效率', 0.25, x.trend],
          ['接近高位', 0.2, x.nearHigh],
          ['成交額', 0.1, x.liquidity],
        ];
        badge.innerHTML = `<p class="legend">按股票代號切換分數拆解。以下為各項加權後分數，總分按未取整數值計算。</p><div class="strip"><b class="badge">${escape(x.symbol)}　${fmt(x.score, 1)} / 100</b>${weights.map(([label, w, v]) => `<span>${label} ${fmt(v * w, 1)} / ${Math.round(100 * w)}</span>`).join('')}</div>`;
      };
      explain(list[0]);
      find('.rows30')
        .querySelectorAll('[data-stock30]')
        .forEach(
          (el) => (el.onclick = () => explain(list.find((x) => x.rank === Number(el.dataset.stock30)))),
        );
      find('.csv30').disabled = !list.length;
    }
    scope.onchange = sort.onchange = search.oninput = display;
    find('.csv30').onclick = () =>
      csv('selection.csv', [
        [
          'date',
          'symbol',
          'rank',
          'rs_rank',
          'score',
          'setup',
          'status',
          'old_candidate',
          'excess20_pp',
          'excess50_pp',
          'efficiency',
          'distance_pct',
          'dollar_volume',
          'rs_percentile',
          'trend_percentile',
          'high_percentile',
          'liquidity_percentile',
        ],
        ...selected().map((x) => [
          s.date,
          x.symbol,
          x.rank,
          x.rsRank,
          x.score,
          x.setup,
          x.status,
          x.oldCandidate,
          x.excess20,
          x.excess50,
          x.efficiency,
          x.distance,
          x.dollars,
          x.momentum,
          x.trend,
          x.nearHigh,
          x.liquidity,
        ]),
      ]);
    display();
  }
  function attribution() {
    const tradeRows = (items, label) =>
      items.map((t) => [
        '',
        label,
        escape(t.symbol),
        t.signalDate,
        t.entryDate,
        t.exitDate,
        sign(t.pnl, ''),
      ]);
    const c = study.calibration;
    find('.body30').innerHTML =
      `<article>${title('逐項改動對回報的影響', '<span class="badge">重跑整個組合</span>')}
 <p>每行用前者減後者。新增及消失交易按股票和訊號日配對，保留兩組均有的交易所產生的倉位差異。點選下方比較可查閱明細。</p>
 ${table(
   '比較 累計差距 權益差額（USD） 新增 消失 共同交易損益差 ETF損益差',
   study.changes.map((x) => [
     '',
     x.id + ' − ' + x.ref,
     sign(x.pp, ' pp'),
     sign(x.change, ''),
     x.added.length,
     x.removed.length,
     sign(x.common, ''),
     sign(x.core, ''),
   ]),
 )}
 <p class="legend">P − B 只改排序，Q − P 再限制前 30%，L − Q 再加成交額門檻。S 為固定核心，D 為動態核心。pp 代表百分點。</p>
 ${study.changes.map((x) => `<details><summary>${x.id} − ${x.ref}　·　${byId(x.id).name} 與 ${byId(x.ref).name}</summary>${x.added.length + x.removed.length ? table('變動 股票 訊號日 入市 退出 淨盈虧（USD）', [...tradeRows(x.added, '新增'), ...tradeRows(x.removed, '消失')]) : '<p>兩組交易名單相同。</p>'}</details>`).join('')}
 </article><article>${title('選股設定 · 2018–2020 年校準')}
 <p>採用歷史成分股，每邊滑點 0.10%。先要求至少 100 宗交易，在 P、Q、L 中選 Sharpe 較高者，平手取較低回撤，再按代號排序。Q 與 L 並列，按規則選 L。SP、DP 是檢視後續年份後追加的探索測試。</p>
 ${table(
   '設定 累計回報 最大回撤 Sharpe 平倉數',
   c.scores.map((x) => [
     x.id === c.selected ? 'focus' : '',
     x.id + '　' + study.screens[x.id].name,
     sign(x.returnPct),
     pct(x.dd),
     fmt(x.sharpe),
     x.count,
   ]),
 )}
 <p>以下是目前所選數據的獨立選股組別。每次觸發只按第一個未通過的條件歸類，所以各欄並非獨立影響。</p>
 ${table(
   '設定 原版RS剔除 額外排名剔除 成交額剔除 跳空失效 倉位不足 已成交',
   Object.entries(study.counts).map(([id, r]) => [
     '',
     id,
     r.rs ?? 0,
     r.quality ?? 0,
     r.liquidity ?? 0,
     r.invalid_gap ?? 0,
     (r.slots ?? 0) + (r.exposure ?? 0),
     r.filled ?? 0,
   ]),
 )}</article>`;
  }
  function compare() {
    const x = byId(chosen),
      s = x.summary,
      d = x.days,
      n = d.length - 1,
      benchmark = benchmarks.at(-1);
    const ref = byId(x.core ? (x.id.length === 1 ? 'B' : x.core === 'fixed' ? 'S' : 'D') : 'B');
    const lines = [d, ref.days, benchmark.days].map((a) => a.map((p) => 100 * (p.equity / capital - 1)));
    const hi = Math.max(0, ...lines.flat()) + 0.3,
      lo = Math.min(0, ...lines.flat()) - 0.3;
    const cx = (i) => 68 + (624 * i) / n,
      cy = (v) => 14 + (184 * (hi - v)) / (hi - lo);
    const grid = Array.from({ length: 5 }, (_, i) => {
      const v = lo + ((hi - lo) * i) / 4;
      return `<path d="M68 ${cy(v)}H692" stroke="var(--rule)"/><text x="59" y="${cy(v) + 4}" text-anchor="end">${pct(v)}</text>`;
    }).join('');
    const paths = [2, 1, 0]
      .map(
        (j) =>
          `<polyline points="${lines[j].map((v, i) => cx(i).toFixed(2) + ',' + cy(v).toFixed(2)).join(' ')}" stroke="${['var(--accent)', 'var(--ink)', 'var(--muted)'][j]}" fill="none" stroke-dasharray="${['none', '6 3', '2 2'][j]}" stroke-width="${j ? 1.6 : 2.2}"/>`,
      )
      .join('');
    const rows = (ps) =>
      ps.map((p) => {
        const t = p.summary;
        return [
          p.id === chosen ? 'focus' : '',
          p.name
            ? `<button data-plan30="${p.id}">${p.id}　${p.name}${['SP', 'DP'].includes(p.id) ? ' *' : ''}</button>`
            : p.id + ' 持有',
          sign(t.returnPct),
          pct(t.cagr),
          pct(t.dd),
          fmt(t.sharpe),
          pct(t.exposure),
          t.count ?? '—',
          t.net == null ? '—' : sign(t.net, ''),
          t.core == null ? '—' : sign(t.core, ''),
          sign(p.stress.returnPct),
        ];
      });
    const head =
      '設定 累計回報 年化回報 最大回撤 Sharpe 平均倉位 個股交易 個股損益 ETF損益 雙倍滑點回報';
    find('.body30').innerHTML =
      `<article>${title('獨立選股 · 不持有 ETF', '<button class="daily30">匯出每日 CSV</button>')}
 ${table(head, rows(result.slice(0, 4)))}
 <p class="legend">B 為原版。P 保留原版門檻，改用綜合分數決定優先次序。Q 再限制綜合排名前 30%。L 加入 500 萬美元日均成交額門檻。</p></article>
 <article>${title('核心與衛星 · ' + (study.hasQQQ ? 'SPY 及 QQQ 各佔核心一半' : '只有 SPY 日線，核心全用 SPY'))}
 ${table(head, [...rows(result.slice(4)), ...rows(benchmarks)])}
 <p class="legend">S、D 只持有 ETF 和現金。加上 B、P 或 L 代表採用該選股規則。* 為追加比較。按策略名稱切換圖表。</p></article>
 <div class="pane"><article>${title(x.id + '　' + x.name, sign(s.returnPct))}
 <p class="legend"><b class="accent">實線 ${x.id}</b>　長虛線 ${ref.id}　短虛線 ${benchmark.id} 持有</p>
 <div class="chart"><svg role="img" aria-label="累計回報比較" viewBox="0 0 710 230">${grid}${paths}<path class="cursor30" stroke="var(--muted)" stroke-dasharray="3 2"/><text x="68" y="221">${d[0].date}</text><text x="692" y="221" text-anchor="end">${d[n].date}</text></svg></div>
 <input type="range" min="0" max="${n}" value="${n}" aria-label="交易日"><div class="marker"></div></article>
 <article>${title('資金核對 · USD')}
 ${item('起始資金', fmt(capital))}${item('ETF 淨損益', sign(s.core, ''))}${item('個股淨損益', sign(s.net, ''))}${item('結轉尾差', fmt(s.rounding))}${item('期末權益', fmt(s.final))}${item('已計入的滑點', fmt(s.cost))}${item('個股勝率', pct(s.win))}${item('個股盈利因子', fmt(s.pf))}</article></div>
 <article>${title('分段表現及資料覆蓋')}
 ${table(
   '開始 結束 回報 ETF損益 個股損益 平倉數 股票數 股日覆蓋率',
   x.periods.map((p, i) => [
     '',
     p.start,
     p.end,
     sign(p.returnPct),
     sign(p.core, ''),
     sign(p.net, ''),
     p.count,
     study.audits[i].symbols,
     pct(study.audits[i].coverage?.pct),
   ]),
 )}
 <details><summary>倉位、成本及比較口徑</summary>
 <p>固定核心在段首配置 60%，個股入市上限 35%。動態核心按上一日 SPY 市況切換，強市 60%、橫行 40%、弱市 15%。個股上限分別為 35%、20%、停止新入市。市況轉變才調整 ETF，不強制減持個股。每段首日按橫行市處理，EMA50 未有十日前數值時亦按橫行市處理。</p>
 <p>強市要求 SPY 收市高於 EMA50 且 EMA50 高於十日前。弱市則兩者皆低。個股按翌日開市價執行，最多五倉，強市每筆風險預算 0.5%，橫行市減半。允許碎股。現金零息，佣金為零，單邊滑點 0.05% 或 0.10%。未計稅。每年及樣本尾日收市平倉。被動持有由首日開市買入，最後收市賣出，同樣扣滑點，期間不調倉。與舊版收市至收市基準口徑不同。</p>
 <p>年化及 Sharpe 按 252 個交易日計算，無風險利率為零，少於 60 日不顯示。股票和 ETF 共用一個現金結餘，ETF 成分可能與個股重疊。</p></details></article>`;
    host.querySelectorAll('[data-plan30]').forEach(
      (b) =>
        (b.onclick = () => {
          chosen = b.dataset.plan30;
          compare();
        }),
    );
    const slider = find('input[type=range]');
    slider.oninput = () => {
      const i = +slider.value,
        p = d[i];
      find('.cursor30').setAttribute('d', 'M' + cx(i) + ' 10V198');
      find('.marker').textContent =
        p.date + '　權益 $' + fmt(p.equity) + '　ETF ' + pct(p.corePct) + '　個股 ' + pct(p.stockPct);
    };
    slider.oninput();
    find('.daily30').onclick = () =>
      csv('daily.csv', [
        ['date', 'id', 'equity', 'etf_pct', 'stock_pct', 'gross_pct'],
        ...[...result, ...benchmarks].flatMap((p) =>
          p.days.map((t) => [
            t.date,
            p.id,
            t.equity,
            t.corePct ?? t.grossPct,
            t.stockPct ?? 0,
            t.grossPct,
          ]),
        ),
      ]);
  }
  function render() {
    host.innerHTML = `<section class="v28"><article>${title(result ? result[0].days[0].date + ' 至 ' + s.date + '　·　' + result[0].days.length + ' 個交易日' : '收市排名快照', '<button class="json30">匯出 JSON</button>')}
 <p>${note} ${!result ? '完整比較每年最少需要兩個交易日。' : result[0].days.length < 60 ? '短期資料只供檢查訊號，未足以判斷表現。' : '已用於策略研究的年份不能視作全新驗證。'}</p>
 <div class="strip">${result ? button('study', '組合比較', tab === 'study') + button('changes', '選股歸因', tab === 'changes') : ''}${button('scan', '收市排名 · ' + eligible.length + ' 個訊號', tab === 'scan')}</div></article><div class="body30"></div></section>`;
    find('.json30').onclick = () => save('research.json', JSON.stringify(study), 'application/json');
    host.querySelectorAll('[data-view30]').forEach(
      (b) =>
        (b.onclick = () => {
          tab = b.dataset.view30;
          render();
        }),
    );
    if (tab === 'study') compare();
    else if (tab === 'changes') attribution();
    else scan();
  }
  render();
}

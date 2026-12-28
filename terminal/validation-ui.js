// Both the dashboard and the offline report use this view.
function showValidation(host, study) {
  const { capital, result, folds } = study;
  const ids = Object.keys(result);
  const format = (n, d = 2) =>
    n == null
      ? '—'
      : n === 'Infinity'
        ? '∞'
        : Number(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  const pct = (n) => (n == null ? '—' : format(n) + '%');
  const signed = (n, percent = true) =>
    n == null
      ? '—'
      : `<span class="${n > 0 ? 'good' : n < 0 ? 'bad' : ''}">${n > 0 ? '+' : ''}${format(n)}${percent ? '%' : ''}</span>`;
  const names = {
    bull: '強勢',
    bear: '弱勢',
    range: '橫行',
    pullback: '回調',
    breakout: '突破',
    stop_loss: '觸發止蝕',
    gap_stop: '跳空止蝕',
    trailing_stop: '跌穿快線',
    membership_end: '移出股票池',
    end_of_data: '段末平倉',
    settlement: '結算',
    trim: '減倉',
  };
  const label = (k) => names[k] ?? String(k).replace(/[<>&"]/g, '');
  const panel = (title, body, right = '') =>
    `<article><div class="row"><h2>${title}</h2>${right}</div>${body}</article>`;
  const table = (heads, rows, css = '') =>
    `<div class="scroll"><table class="${css}"><thead><tr>${heads
      .split(' ')
      .map((x) => '<th>' + x + '</th>')
      .join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
  const row = (vals, cls = '') =>
    `<tr class="${cls}">${vals.map((v) => '<td>' + v + '</td>').join('')}</tr>`;
  const from = folds[0].test.first,
    to = folds.at(-1).test.last;
  const coverage = folds.map((f) => f.test.coverage?.pct).filter(Number.isFinite);
  let key = 'B',
    fold = folds.length - 1,
    by = 'setup',
    cost = false;
  const drawPlot = (curves) => {
    const xs = curves.map((d) => d.date),
      n = xs.length - 1;
    const exposureMax = Math.max(40, ...curves.map((d) => d.exposure));
    const lines = ['equity', 'stress', 'matched'].map((k) =>
      curves.map((d) => 100 * (d[k] / capital - 1)),
    );
    const lo = Math.min(0, ...lines.flat()) - 1,
      hi = Math.max(0, ...lines.flat()) + 1;
    const x = (i) => 63 + (610 * i) / n,
      y = (v) => 14 + (176 * (hi - v)) / (hi - lo);
    const path = (a, map) => a.map((p, i) => x(i).toFixed(1) + ',' + map(p).toFixed(1)).join(' ');
    const grid = Array.from({ length: 5 }, (_, i) => {
      const v = lo + ((hi - lo) * i) / 4;
      return `<path d="M63 ${y(v)}H673" stroke="#dfdcd5"/><text x="56" y="${y(v) + 4}" text-anchor="end">${format(v, 1)}%</text>`;
    }).join('');
    const dividers = folds
      .slice(1)
      .map(
        (f) =>
          `<path d="M${x(xs.indexOf(f.test.first))} 12V260" stroke="#c7c3bb" stroke-dasharray="2 3"/>`,
      )
      .join('');
    const axis = [0, 0.25, 0.5, 0.75, 1]
      .map((t) => {
        const i = Math.round(n * t);
        return `<text x="${x(i)}" y="282" text-anchor="${t === 0 ? 'start' : t === 1 ? 'end' : 'middle'}">${xs[i]}</text>`;
      })
      .join('');
    return `<div class="plot-key"><span class="accent">━ 原設定</span><span>┄ 雙倍滑點</span><span>━ 同倉位 SPY</span></div>
 <div class="chart"><svg viewBox="0 0 690 294" role="img" aria-label="累計回報、雙倍滑點及相同倉位的 SPY 參考曲線，下方為每日收市倉位">
 ${grid}<path d="M63 ${y(0)}H673" stroke="#a39c8d" stroke-dasharray="2 4"/>
 <rect x="63" y="211" width="610" height="47" fill="#f1efe8"/>${dividers}
 <polyline fill="none" stroke="#30847a" stroke-width="1.5" points="${path(lines[2], y)}"/>
 <polyline fill="none" stroke="#b06232" stroke-width="1.5" stroke-dasharray="4 3" points="${path(lines[1], y)}"/>
 <polyline fill="none" stroke="#5540be" stroke-width="2" points="${path(lines[0], y)}"/>
 <text x="55" y="234" text-anchor="end">倉位</text><polygon fill="#c8c1ef" points="63,258 ${path(
   curves.map((d) => d.exposure),
   (v) => 258 - (v * 47) / exposureMax,
 )} 673,258"/>
 <line class="vline" stroke="#5846bd" opacity=".5" y1="12" y2="258"/>${axis}</svg></div>
 <div class="marker"></div><input type="range" aria-label="查看日期" min="0" max="${n}" value="${n}">
 <small>同倉位 SPY 用前一日策略收市倉位乘以 SPY 當日回報，未扣再平衡成本。閒置資金不計息。</small>`;
  };
  function render() {
    const a = result[key],
      s = a.summary,
      mc = a.simulation,
      f = folds[fold];
    const kinds = { setup: '入市類型', state: '訊號市況', reason: '離場原因', symbol: '股票代號' };
    const gates = [
      ['年化回報 ≥ 15%', pct(s.cagr)],
      ['最大回撤 ≤ 15%', pct(s.dd)],
      ['Sharpe ≥ 1.00', format(s.sharpe)],
      ['盈利因子 ≥ 1.50', format(s.pf)],
      ['平倉交易 ≥ 200', s.count],
      ['雙倍滑點後有盈利', pct(a.stress.returnPct)],
    ];
    const overview = table(
      '策略 累計回報 年化回報 最大回撤 Sharpe 盈利因子 交易 平均倉位 雙倍滑點回報 達標',
      ids.map((id) => {
        const branch = result[id],
          q = branch.summary;
        return row(
          [
            `<button data-arm28="${id}">${id}　${branch.name}</button>`,
            signed(q.returnPct),
            signed(q.cagr),
            pct(q.dd),
            format(q.sharpe),
            format(q.pf),
            q.count,
            pct(q.exposure),
            signed(branch.stress.returnPct),
            branch.gates.filter(Boolean).length + ' / 6',
          ],
          id === key ? 'focus' : '',
        );
      }),
    );
    const selected = f.train.choice;
    const heat = table(
      'ADR／升幅 15% 20% 25%',
      [2.5, 3, 3.5].map(
        (adr) =>
          '<tr><th>' +
          adr +
          '%</th>' +
          f.train.scores
            .filter((v) => v.adrMin === adr)
            .map((v) => {
              const flag = v.adrMin === selected.adrMin && v.gainMin1m === selected.gainMin1m;
              const color =
                v.sharpe == null
                  ? ''
                  : v.sharpe >= 1
                    ? 'positive2'
                    : v.sharpe >= 0
                      ? 'positive'
                      : v.sharpe > -0.5
                        ? 'negative'
                        : 'negative2';
              return `<td class="${color} ${flag ? 'chosen' : ''} ${v.count < 20 ? 'dim' : ''}"><b>${format(v.sharpe)}</b><br><small>${v.count} 宗</small></td>`;
            })
            .join('') +
          '</tr>',
      ),
      'heat',
    );
    const attr = a.attribution[by];
    const select = `<select aria-label="盈虧分類" class="by28">${Object.entries(kinds)
      .map(
        ([k, t]) => '<option ' + (k === by ? 'selected' : '') + ' value="' + k + '">' + t + '</option>',
      )
      .join('')}</select>`;
    const dist = (text, vs, percent) => row([text, ...vs.map((v) => (percent ? pct(v) : v))]);
    const info = coverage.length
      ? '測試期成分股日覆蓋率 ' +
        pct(Math.min(...coverage)) +
        ' 至 ' +
        pct(Math.max(...coverage)) +
        '。缺價或不合規代號按該段剔除，移除公告日未核實，仍有前視及倖存者偏差。'
      : '固定股票池有選股及倖存者偏差。';
    const scenarios = key === 'B' && study.sensitivity;
    const sensitivity = scenarios
      ? panel(
          'B 組 · 錯過交易後重新回測',
          '<p>事後按原組合的單筆淨盈虧挑選訊號，重新計算可用倉位、資金及後續成交。這些情境不能用來預測哪筆交易應跳過。</p>' +
            table(
              '情境 累計回報 最大回撤 交易 新增 消失 權益差額（USD）',
              scenarios.map((x) =>
                row(
                  [
                    label(x.name),
                    signed(x.summary.returnPct),
                    pct(x.summary.dd),
                    x.summary.count,
                    x.added,
                    x.removed,
                    signed(x.delta, false),
                  ],
                  x.code === 'original' ? 'focus' : '',
                ),
              ),
            ) +
            scenarios
              .slice(1)
              .map((x) => {
                const c = x.changes;
                const list = (xs, kind) =>
                  xs.map((t) => row([kind, label(t.signal), signed(t.pnl, false)]));
                return `<details><summary>${label(x.name)}　·　${x.targets.map(label).join('、') || '無符合訊號'}</summary>
       <p>訊號按股票及收市日期配對。新增損益 ${signed(c.replacement, false)}，減去消失交易原有損益 ${signed(c.foregone, false)}，再加共同交易的損益變動 ${signed(c.common, false)}，合共相差 ${signed(x.delta, false)} 美元。共同交易差額包括四捨五入。</p>
       ${table('變動 股票／訊號日期 淨盈虧（USD）', [...list(c.missing, '消失'), ...list(c.extra, '新增')])}</details>`;
              })
              .join('') +
            '<p>展開情境查看交易。全期停買只限制新入市，仍保留股票計算排名及市場寬度。下方其他圖表沿用原組合。</p>',
        )
      : '';
    host.innerHTML = `<section class="v28">
 ${panel('四組策略 · ' + folds.length + ' 段測試', '<p>' + (study.type === 'demo' ? 'Synthetic Data — For Functional Testing Only　' : '') + from + ' 至 ' + to + '　｜　起始 $' + format(capital, 0) + '　｜　SPY 全額持有 ' + signed(s.spy) + '　｜　' + s.days + ' 個交易日' + (study.unscored ? '，餘下 ' + study.unscored + ' 日不足一段，已排除。' : '') + '</p>' + overview + '<p class="legend">按策略名稱切換下方分析。A、B、C 沿用固定參數。D 每段只用之前的訓練數據揀選雙策略參數。</p>', '<button class="save28">匯出驗證 JSON</button>')}
 ${sensitivity}
 <div class="pane">${panel(key + '　' + a.name + ' · 累計回報', drawPlot(a.curve), '<b>' + signed(s.returnPct) + '</b>')}
 ${panel('驗收條件', gates.map(([t, v], i) => `<div class="limits"><span>${t}</span><b class="${a.gates[i] ? 'good' : 'bad'}">${v} ${a.gates[i] ? '✓' : '×'}</b></div>`).join('') + '<p>這些門檻用來檢查研究結果。達標亦不代表實盤可以重現。</p>', '<span class="badge">' + a.gates.filter(Boolean).length + ' / 6</span>')}</div>
 <div class="pane equal">
 ${panel(
   '逐段回報',
   table(
     '測試開始 A B C D',
     folds.map((w, i) =>
       row(
         [
           '<button data-fold28="' + i + '">' + w.test.first + '</button>',
           ...ids.map((id) => signed(w.arms[id][Number(cost)])),
         ],
         i === fold ? 'focus' : '',
       ),
     ),
   ) + '<p>按左欄日期查看該段訓練結果。每段末平倉，下一段沿用結餘。</p>',
   '<button class="cost28">' + (cost ? '雙倍滑點 · 切換' : '原滑點 · 切換') + '</button>',
 )}
 ${panel('D · 訓練期 Sharpe', '<p>' + f.train.audit.first + ' 至 ' + f.train.audit.last + ' → 測試至 ' + f.test.last + '</p>' + heat + '<p>紫框為鎖定參數。少於 20 宗的組合不參與選擇。' + (selected.fallback ? '未有合資格組合，沿用預設值。' : '同分優先選接近預設值的組合。') + '</p>')}
 </div>
 <div class="pane equal">${panel(
   '交易盈虧 · USD',
   table(
     '分類 交易 勝率 平均R 淨盈虧',
     attr.map((v) => row([label(v.name), v.n, pct(v.winPct), format(v.avgR, 3), signed(v.pnl, false)])),
   ) +
     '<p>已平倉淨盈虧合計 ' +
     signed(s.finalEquity - capital, false) +
     '。按交易的訊號日市況歸類整筆盈虧。</p>',
   select,
 )}
 ${panel(
   '持倉與市況',
   table(
     '上日市況 日數 平均倉位 期間連乘 盈虧USD',
     a.regimes.map((v) =>
       row([
         label(v.state),
         v.n,
         pct(v.exposure),
         v.n ? signed(v.returnPct) : '—',
         signed(v.pnl, false),
       ]),
     ),
   ) +
     '<p>每日盈虧按前一交易日 SPY 市況分類。首日空倉未計入。平均現金 ' +
     pct(s.cash) +
     '，共 ' +
     s.flat +
     ' 日收市無持倉。</p><p>相同倉位的 SPY 累計 ' +
     signed(s.matched) +
     '，最大回撤 ' +
     pct(s.matchedDD) +
     '。</p>',
 )}
 </div>
 <div class="pane equal">${panel(
   '盈利集中度',
   table(
     '代號 入市 離場 淨盈虧USD',
     a.concentration.best.map((t) =>
       row([label(t.symbol), t.entryDate, t.exitDate, signed(t.pnl, false)]),
     ),
   ) +
     '<p>' +
     (a.concentration.topNet != null
       ? '最大一筆盈利佔總淨利 ' + pct(a.concentration.topNet) + '。'
       : '') +
     '扣除最多三筆最大盈利後，餘下交易合計 ' +
     signed(a.concentration.withoutTop3, false) +
     ' 美元。此項只作歸因，沒有重新模擬倉位。</p>',
 )}
 ${panel(
   '滑點壓力測試',
   table(
     '每邊滑點 累計回報 最大回撤 交易 成本USD',
     [s, a.stress].map((v, i) =>
       row([i ? '0.10%' : '0.05%', signed(v.returnPct), pct(v.dd), v.count, format(v.costs)]),
     ),
   ) +
     '<p>滑點加倍後，累計回報相差 ' +
     format(a.stress.returnPct - s.returnPct) +
     ' 個百分點。兩組重新計算成交及倉位，佣金為零。</p><p>原設定有 ' +
     s.ambiguous +
     ' 次日線內觸價順序未明，按引擎假設處理。</p>',
 )}
</div>
 ${panel('蒙地卡羅模擬', table('分布 P5 P50 P95', [dist('累計回報', mc.returnPct, true), dist('最大回撤', mc.maxDDPct, true), dist('連續虧損日', mc.losingDays, false), dist('重排連虧宗數', mc.lossRun, false)]) + '<p>模擬路徑中有 ' + pct(mc.lossPct) + ' 最終虧損，' + pct(mc.dd20Pct) + ' 回撤達 20%。這是歷史重抽樣比例。</p>', '<small>' + format(mc.paths, 0) + ' 條路徑</small>')}

 ${panel(
   '資料與限制',
   '<p>' +
     info +
     '</p><details><summary>驗證方法與各段覆蓋率</summary><p>每段使用較早行情預熱。回調及突破共用 35% 入市倉位上限及 5 個持倉。D 從 9 組 ADR 及 20 日升幅門檻，按訓練期 Sharpe 選擇。每段只使用其後測試日計績效。年化回報與 Sharpe 按 252 個交易日計，無風險利率為零。</p><p>用 ' +
     mc.block +
     ' 日為一組循環重抽每日組合回報。連虧宗數另以平倉交易隨機重排。種子 ' +
     mc.seed +
     '。P5、P50、P95 為第 5、50、95 百分位。</p>' +
     table(
       '訓練開始 訓練結束 訓練覆蓋 測試開始 測試結束 測試覆蓋',
       folds.map((x) =>
         row([
           x.train.audit.first,
           x.train.audit.last,
           pct(x.train.audit.coverage?.pct),
           x.test.first,
           x.test.last,
           pct(x.test.coverage?.pct),
         ]),
       ),
     ) +
     '</details>',
 )}
 </section>`;
    host.querySelectorAll('[data-arm28]').forEach(
      (el) =>
        (el.onclick = () => {
          key = el.dataset.arm28;
          render();
        }),
    );
    host.querySelectorAll('[data-fold28]').forEach(
      (el) =>
        (el.onclick = () => {
          fold = +el.dataset.fold28;
          render();
        }),
    );
    host.querySelector('.by28').onchange = (e) => {
      by = e.target.value;
      render();
    };
    host.querySelector('.cost28').onclick = () => {
      cost = !cost;
      render();
    };
    host.querySelector('.save28').onclick = () => {
      const a = document.createElement('a');
      a.download = 'validation28-' + to + '.json';
      a.href = URL.createObjectURL(new Blob([JSON.stringify(study)], { type: 'application/json' }));
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    };
    const svg = host.querySelector('svg'),
      slider = host.querySelector('input[type=range]');
    const update = (i) => {
      const t = a.curve[i],
        x = 63 + (610 * i) / (a.curve.length - 1);
      slider.value = i;
      for (const attr of ['x1', 'x2']) host.querySelector('.vline').setAttribute(attr, x);
      host.querySelector('.marker').textContent =
        t.date +
        '　$' +
        format(t.equity) +
        '　｜　回撤 ' +
        pct(t.drawdown) +
        '　｜　倉位 ' +
        pct(t.exposure);
    };
    svg.onpointermove = (e) => {
      const box = svg.getBoundingClientRect();
      update(
        Math.max(
          0,
          Math.min(
            a.curve.length - 1,
            Math.round(((((e.clientX - box.left) * 690) / box.width - 63) * (a.curve.length - 1)) / 610),
          ),
        ),
      );
    };
    slider.oninput = () => update(+slider.value);
    update(a.curve.length - 1);
  }
  render();
}

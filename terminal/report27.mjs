import { readFileSync } from 'node:fs';
export function report27(list) {
  const asset = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
  const data = list.map((study) =>
    Object.fromEntries(
      Object.entries(study).map(([k, v]) => {
        if (!v?.results) return [k, v];
        const { source, audit, coverage, ...rest } = v;
        return [
          k,
          {
            ...rest,
            coverage: coverage
              ? { requested: coverage.requested, included: coverage.included, pct: coverage.pct }
              : undefined,
          },
        ];
      }),
    ),
  );
  return `<!doctype html><html lang="zh-HK"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>Backtest 2.7 · 策略比較</title><style>${asset('dashboard.css')}</style></head><body>
 <header><div class="wrap row"><strong>Backtest <i>2.7</i></strong><nav id="rosters"></nav></div></header>
 <main class="wrap"><section class="title row"><div><div id="tag">US EQUITIES　 /　 01.2018 — 12.2024</div>
 <h1>回調與突破策略比較</h1><div id="sub"></div></div><span class="label">USD　·　日線　·　次日開市成交</span></section>
 <div id="study"></div><footer>只供模擬研究　·　所有百分比均為所示期間累計，回報未年化。</footer></main>
 <script>${asset('study-ui.js')}</script><script>
 const studies=${JSON.stringify(data).replaceAll('<', '\\u003c')}
 function display(i){
 const x=studies[i]
 document.querySelectorAll('nav button').forEach((b,j)=>b.classList.toggle('active',j===i))
 document.getElementById('tag').textContent='US EQUITIES　 /　 '+x.train.from+' — '+(x.review||x.test).to
 document.getElementById('sub').textContent=x.type==='historical'?'按歷史成分股有效日期調整股票池 · 報價覆蓋不完整':'原有固定股票池 · 請留意選股偏差'
 showStudy(document.getElementById('study'),x)
 }
 studies.forEach((x,i)=>{
 const b=document.createElement('button')
 b.textContent=x.type==='historical'?'歷史成分股':'原有固定股票池'
 b.onclick=()=>display(i)
 document.getElementById('rosters').append(b)
 })
 display(0)
 </script></body></html>`;
}

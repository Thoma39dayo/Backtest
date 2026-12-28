import { readFileSync } from 'node:fs';
export function page30(studies) {
  const load = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
  const data = JSON.stringify(studies).replaceAll('<', '\\u003c');
  return `<!doctype html><html lang="zh-HK"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>Backtest 3.0 · 選股與核心組合</title><style>${load('dashboard.css')}\n${load('validation.css')}</style></head>
 <body><header><div class="wrap row"><strong>Backtest <i>3.0</i></strong><nav aria-label="選擇數據"></nav></div></header>
 <main class="wrap"><section class="title row"><div><div id="tag">US EQUITIES　/　CORE &amp; SATELLITE</div><h1>選股與核心組合</h1><div id="sub">比較新舊選股規則，分開核對 ETF 與個股損益</div></div><small>USD　／　日線　／　次日開市模擬成交</small></section>
 <div id="app"></div><footer>離線研究快照，沒有接駁券商。已使用過的歷史資料無法代替新的前向測試。</footer></main>
 <script>${load('selection-ui.js')}</script>
 <script>
 const studies=${data},nav=document.querySelector('nav')
 studies.forEach((s,i)=>{
 const b=document.createElement('button')
 b.textContent=s.label||(s.type==='historical'?'歷史成分股':s.type==='demo'?'示範':'固定股票池')
 b.onclick=()=>{Array.from(nav.children).forEach(x=>x.classList.toggle('active',x===b));showSelection30(document.getElementById('app'),s)}
 nav.append(b)
 })
 nav.firstChild.click()
 </script></body></html>`;
}

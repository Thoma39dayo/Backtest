import { readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { analyse28 } from './analysis28.mjs';
export function page28(studies) {
  const asset = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
  const style = asset('./dashboard.css') + '\n' + asset('./validation.css');
  const script = asset('./validation-ui.js');
  const data = JSON.stringify(studies).replaceAll('<', '\\u003c');
  return `<!doctype html><html lang="zh-HK"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
 <title>Backtest 2.8.1 · 逐段驗證</title><style>${style}</style></head>
 <body><header><div class="wrap row"><strong>Backtest <i>2.8.1</i></strong><nav id="datasets"></nav></div></header>
 <main class="wrap"><section class="title row"><div><div id="tag">US EQUITIES　/　WALK-FORWARD</div><h1>逐段樣本外驗證</h1><div id="sub"></div></div><small>USD · 日線 · 次日開市模擬成交</small></section>
 <div id="app"></div><footer>只供研究。歷史資料曾用於策略開發，模擬結果無法保證未來回報。</footer></main>
 <script>${script}</script><script>
 const datasets=${data}
 function openSet(i){
 const study=datasets[i]
 document.querySelectorAll('nav button').forEach((b,j)=>b.classList.toggle('active',i===j))
 document.getElementById('sub').textContent=study.type==='historical'?'按成分股歷史有效期調整，每個時段分別核對報價。':'原有固定股票池，各股完成預熱才納入。'
 showValidation(document.getElementById('app'),study)
 }
 datasets.forEach((s,i)=>{const b=document.createElement('button');b.textContent=s.type==='historical'?'歷史成分股':'原有股票池';b.onclick=()=>openSet(i);document.getElementById('datasets').append(b)})
 openSet(0)
 </script></body></html>`;
}
export async function finish28(raw, dir) {
  const result = analyse28(raw);
  await writeFile(join(dir, 'validation.json'), JSON.stringify(result));
  const out = join(dir, 'index.html');
  await writeFile(out, page28([result]));
  return out;
}

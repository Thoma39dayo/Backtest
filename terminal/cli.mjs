#!/usr/bin/env node
import { panel, snapshot, measure } from './breadth.mjs';
import { compare, relaxed } from './research.mjs';
import { indexMinutes } from './execution.mjs';
import { intervals } from './selection.mjs';
import { csvRows } from './data.mjs';
import { parseArgs } from 'node:util';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { showReport } from './platform.mjs';
import { lab } from './lab.mjs';
import { labReport, exportRows } from './lab-report.mjs';
import { addDays, getUsTradingDays } from '../server/modules/data-import/trading-calendar.ts';
import { buildWindows, summarize, MAX_RESULTS } from '../server/modules/regression/regression-math.ts';
import { checkDate, runPortfolio, defaults } from './portfolio.mjs';
import { demo, download, normalize, readPrices, strategyConfig, symbolName } from './data.mjs';
import { report } from './report.mjs';

const usage = `Backtest 2.5 · Node 24 · 本機運行
  node terminal/cli.mjs signals --input prices.json --industry backtest-local/industries25.csv --open
  signals 可加 --quotes backtest-local/cache24/quotes --allow-incomplete --paths 5000 --seed 2501 --labels sectors.json
  node terminal/cli.mjs breadth --input prices.json --allow-incomplete --walk 504,126 --open
  node terminal/cli.mjs research --input prices.json --from 2018-01-01 --to 2024-12-31 --partial --walk 504,126 --open
  run --relaxed [--rs] [--market] [--strict]    run / research --minutes bars.csv --universe members.json
  node terminal/cli.mjs demo --open
  node terminal/cli.mjs run --input prices --from 2025-01-01 --to 2025-12-31
  node terminal/cli.mjs run --download MU,AMD,SMCI,SPY,QQQ --from 2025-01-01 --to 2025-12-31 --open
  node terminal/cli.mjs migrate --input export.json
  --capital 100000 --slots 5 --strategy settings.json --costs costs.json
  --universe members.json --market (SPY EMA) --relative (SPY 20d) --partial (允許上市較晚，仍須預熱)
  --split 2025-07-01  或  --walk 60,20    --output backtest-local --open`;
const json = async (path) => JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, ''));
async function newFolder(root, prefix) {
  const path = resolve(root ?? 'backtest-local');
  await mkdir(path, { recursive: true, mode: 0o700 });
  return mkdtemp(join(path, prefix + '-' + new Date().toISOString().replace(/[:.]/g, '-') + '-'));
}
const save = (dir, name, value) =>
  writeFile(join(dir, name), typeof value === 'string' ? value : JSON.stringify(value), {
    flag: 'wx',
    mode: 0o600,
  });
async function migrate(a) {
  if (!a.input) throw Error('Supply --input with a JSON export');
  const backup = await readFile(a.input);
  const obj = JSON.parse(backup.toString('utf8').replace(/^\uFEFF/, ''));

  const rows = obj.price_data ?? obj.priceData;
  if (!Array.isArray(rows)) throw Error('Expected a JSON object with price_data');
  const real = rows.filter(
    (r) => !/^DEMO(?:-|$)/i.test(r.symbol) && (r.data_source ?? r.dataSource) !== 'SYNTHETIC',
  );
  const { series } = normalize(real);
  const strategies = obj.strategy ?? obj.strategies ?? [];
  if (!Array.isArray(strategies)) throw Error('Expected a strategy array');
  const dir = await newFolder(a.output, 'archive');
  await writeFile(join(dir, 'archive.json'), backup, { flag: 'wx', mode: 0o600 });
  await save(dir, 'prices.json', { price_data: real });
  for (const [i, s] of strategies.entries()) await save(dir, 'strategy-' + (i + 1) + '.json', s);
  console.table(
    Object.fromEntries(
      Object.entries(obj)
        .filter(([, v]) => Array.isArray(v))
        .map(([k, v]) => [k, v.length]),
    ),
  );
  console.log('Local archive:', dir, '\nTradable price series:', Object.keys(series).join(', '));
  console.log('Use --input "' + join(dir, 'prices.json') + '"');
}
function uniqueTickers(list) {
  return [...new Set(list.split(',').map(symbolName))];
}
function windows(series, cfg, value) {
  if (!/^\d+,\d+$/.test(value)) throw Error('Expected --walk 60,20');
  const [train, test] = value.split(',').map(Number);
  const sessions = getUsTradingDays(cfg.from, cfg.to, 20001);
  const specs = buildWindows(sessions.length, train, test, 'walk_forward');
  if (!specs.length || specs.length > MAX_RESULTS)
    throw Error('Walk-forward requires 1 to ' + MAX_RESULTS / 2 + ' complete pairs');
  const observations = specs.map((w) => {
    const from = sessions[w.startIdx],
      to = sessions[w.endIdx];
    const r = runPortfolio(series, { ...cfg, from, to });
    return {
      ...w,
      from,
      to,
      returnPct: 100 * (r.summary.finalEquity / cfg.capital - 1),
      sharpe: r.summary.sharpe,
      trades: r.summary.count,
    };
  });
  return { train, test, summary: summarize(observations, 'walk_forward'), observations };
}
function csv(items, keys) {
  const field = (x) => '"' + String(x ?? '').replaceAll('"', '""') + '"';
  return [keys.join(','), ...items.map((t) => keys.map((k) => field(t[k])).join(','))].join('\n') + '\n';
}
async function main() {
  const args = process.argv.slice(2);
  const command = args.shift();
  if (!command || ['help', '--help', '-h'].includes(command)) {
    console.log(usage);
    return;
  }
  if (command === 'signals') {
    const switches = ['open', 'allow-incomplete'];
    const opts = [
      'input',
      'from',
      'to',
      'capital',
      'quotes',
      'industry',
      'labels',
      'paths',
      'seed',
      'output',
      ...switches,
    ];
    const { values: a } = parseArgs({
      args,
      options: Object.fromEntries(
        opts.map((k) => [k, { type: switches.includes(k) ? 'boolean' : 'string' }]),
      ),
    });
    const result = await lab(a, (title) => console.log('V2.5 · ' + title));
    const dir = await newFolder(a.output, command);
    const rows = exportRows(result);
    for (const [file, items] of Object.entries(rows)) {
      await save(dir, file + '.csv', csv(items.data, items.keys));
    }
    await save(dir, 'result.json', result);
    await save(dir, 'index.html', labReport(result));
    console.table(
      rows.summary.data.map(({ basket, variant, count, returnPct, cagr, maxDrawdownPct, sharpe }) => ({
        basket,
        variant,
        count,
        returnPct,
        cagr,
        maxDrawdownPct,
        sharpe,
      })),
    );
    showReport(join(dir, 'index.html'), a.open);
    return;
  }
  const flags = ['allow-incomplete', 'partial', 'open', 'market', 'relative', 'rs', 'strict', 'relaxed'];
  const strings = [
    'from',
    'to',
    'capital',
    'slots',
    'input',
    'output',
    'strategy',
    'costs',
    'download',
    'symbols',
    'split',
    'universe',
    'walk',
    'minutes',
    'quotes',
  ];
  const { values: a } = parseArgs({
    args,
    options: Object.fromEntries(
      [...strings, ...flags].map((k) => [k, { type: flags.includes(k) ? 'boolean' : 'string' }]),
    ),
  });
  if (command === 'migrate') return migrate(a);
  const synthetic = command === 'demo';
  const breadth = command === 'breadth';
  const study = command === 'research' || breadth;
  if (!breadth && (a.quotes || a['allow-incomplete']))
    throw Error('Use breadth for --quotes or --allow-incomplete');
  if (breadth) {
    if (!a.input || a.symbols || a.minutes || a.universe || a.download)
      throw Error(
        'Use breadth --input core.json [--quotes folder]. Use research for a custom universe or minute tape.',
      );
    a.from ??= '2018-01-01';
    a.to ??= '2024-12-31';
    a.partial = true;
    if (a.from < '2018-01-01' || a.to > '2024-12-31')
      throw Error('Membership snapshot is valid for 2018–2024 only');
  }
  if (study && a.walk && !/^\d+,\d+$/.test(a.walk)) throw Error('Use --walk trainDays,testDays');
  if (study && (a.strategy || a.market || a.relative || a.rs || a.strict || a.split || a.costs))
    throw Error('Research compares fixed presets. Use run for custom settings.');
  if (a.strategy && a.relaxed) throw Error('Use either --strategy or --relaxed');
  if (synthetic && (a.minutes || a.rs)) throw Error('Use real data for minute or ranking tests');
  if (!synthetic && !study && command !== 'run') throw Error(usage);
  if (synthetic && (a.input || a.download || a.universe || a.symbols || a.market || a.relative))
    throw Error('Use run for market data');
  if (!synthetic && Boolean(a.input) === Boolean(a.download))
    throw Error('Use either --input or --download');
  const from = checkDate(a.from ?? (synthetic ? '2025-01-01' : ''));
  const to = checkDate(a.to ?? (synthetic ? '2025-12-31' : ''));
  if (to <= from) throw Error('Invalid date interval');
  if (a.split && a.walk) throw Error('Use one validation mode per run');
  const strategy =
    study || a.relaxed
      ? { strategy: relaxed, strategyVersion: 'Relaxed Long 3/20' }
      : a.strategy
        ? strategyConfig(await json(a.strategy))
        : {};
  const universe = a.universe ? await json(a.universe) : {};
  if (!universe || Array.isArray(universe) || typeof universe !== 'object')
    throw Error('Invalid universe file');
  const cfg = {
    ...strategy,
    from,
    to,
    capital: Number(a.capital ?? 100000),
    slots: Number(a.slots ?? 5),
    market: !!a.market,
    relative: !!a.relative,
    rs: !!a.rs,
    strict: !!a.strict,
    partial: !!a.partial,
    synthetic,
    universe,
    costs: a.costs ? await json(a.costs) : {},
  };
  const params = { ...defaults, ...strategy.strategy };
  const warmup = Math.max(51, params.emaSlow + 1, params.anchorLookback);
  if (!Number.isInteger(warmup) || warmup > 501) throw Error('Invalid warm-up settings');
  const data = synthetic
    ? { series: demo(), metadata: { source: 'synthetic' } }
    : a.input
      ? await readPrices(a.input)
      : await download(uniqueTickers(a.download), from, to, warmup);
  let pool, core;
  if (breadth) {
    if (!data.series.SPY) throw Error('The original input must include SPY');
    console.log('核對歷史成分及日線…');
    pool = await panel(
      a.quotes ?? 'backtest-local/cache24/quotes',
      await snapshot(),
      from,
      to,
      a['allow-incomplete'],
    );
    core = { series: data.series, metadata: data.metadata };
    const benchmarks = Object.keys(data.series).filter((s) => s === 'SPY' || s === 'QQQ');
    data.series = { ...pool.series };
    data.metadata = { ...pool.metadata };
    for (const s of benchmarks) {
      data.series[s] = core.series[s];
      data.metadata[s] = core.metadata[s];
    }
    cfg.universe = pool.universe;
    console.log('歷史樣本', pool.coverage);
  }
  let series = data.series;
  const members = Object.keys(universe);
  if (a.universe && !members.length) throw Error('Empty universe file');
  if (members.length) {
    for (const s of members) {
      const m = universe[s];
      if (['SPY', 'QQQ'].includes(s) || symbolName(s) !== s) throw Error('Invalid membership: ' + s);
      intervals(m, s, checkDate);
    }
  }
  if (a.symbols || members.length) {
    const selected = a.symbols ? uniqueTickers(a.symbols) : members;
    for (const s of selected) if (!series[s]) throw Error('Missing ticker ' + s);
    if (a.symbols && members.length)
      cfg.universe = Object.fromEntries(
        selected.filter((s) => !['SPY', 'QQQ'].includes(s)).map((s) => [s, universe[s]]),
      );
    series = Object.fromEntries(
      Object.entries(series).filter(([s]) => selected.includes(s) || ['SPY', 'QQQ'].includes(s)),
    );
  }
  if (a.minutes) {
    const rows = /[.]csv$/i.test(a.minutes)
      ? csvRows((await readFile(a.minutes, 'utf8')).replace(/^\uFEFF/, ''))
      : await json(a.minutes);
    cfg.minutes = indexMinutes(rows, series);
  }
  const run = (start, end) => {
    const r = runPortfolio(series, { ...cfg, from: start, to: end });
    r.dataSource = data.metadata;
    for (const [s, label] of Object.entries(data.metadata)) {
      if (r.sources[s] && label.endsWith(' / raw'))
        r.warnings.push(s + ' 未復權，拆股及派息可能影響結果。');
      if (r.sources[s] && label.startsWith('polygon / '))
        r.warnings.push(s + ' Polygon 只計拆股，不含現金股息。');
    }
    return r;
  };
  const r = run(from, to);
  if (breadth) {
    if (r.diagnostics.reduce((sum, d) => sum + d.ready, 0) !== pool.coverage.readyDays)
      throw Error('Eligibility audit mismatch');
    r.breadth = measure(pool, core, cfg, r);
    const c = pool.coverage;
    r.warnings.unshift(
      '歷史樣本可用 ' +
        c.included +
        '/' +
        c.requested +
        ' 個代號，成分交易日覆蓋 ' +
        c.pct +
        '%。缺少部分退市報價，合併組亦保留事後選定的原股票池。',
    );
    console.table(
      r.breadth.rows.map(({ name, count, returnPct, cagr, maxDrawdownPct, sharpe }) => ({
        name,
        count,
        returnPct,
        cagr,
        maxDrawdownPct,
        sharpe,
      })),
    );
    if (a.walk) console.log('正執行歷史樣本策略比較及滾動驗證…');
  }
  if (a.split) {
    const cut = checkDate(a.split);
    if (cut <= from || cut >= to) throw Error('Split must be inside interval');
    r.split = [run(from, addDays(cut, -1)), run(cut, to)];
  }
  if (study) r.study = compare(series, cfg, r, a.walk);
  else if (a.walk) r.walk = windows(series, cfg, a.walk);
  const dir = await newFolder(a.output, command);
  if (data.rows) await save(dir, 'prices.json', { price_data: data.rows });
  await save(dir, 'result.json', r);
  if (breadth) {
    const b = r.breadth;
    await save(dir, 'breadth.csv', csv(b.rows, Object.keys(b.rows[0])));
    await save(dir, 'coverage.csv', csv(b.audit, Object.keys(b.audit[0])));
    await save(dir, 'coverage-daily.csv', csv(b.days, Object.keys(b.days[0])));
    await save(
      dir,
      'expanded-trades.csv',
      csv(b.expandedTrades, ['symbol', 'signalDate', 'entryDate', 'exitDate', 'reason', 'pnl', 'r']),
    );
    await save(
      dir,
      'expanded-execution.csv',
      csv(b.expandedEvents, ['symbol', 'date', 'entryDate', 'kind', 'time', 'resolution']),
    );
    await save(
      dir,
      'expanded-equity.csv',
      csv(b.expandedCurve, ['date', 'equity', 'drawdown', 'grossPct', 'positions']),
    );
  }
  await save(
    dir,
    'execution.csv',
    csv(r.execution.events, ['symbol', 'date', 'entryDate', 'kind', 'time', 'resolution']),
  );
  if (r.study) {
    const fields = [
      'name',
      'count',
      'returnPct',
      'maxDrawdownPct',
      'profitFactor',
      'sharpe',
      'avgGrossPct',
      'unresolved',
    ];
    await save(dir, 'comparison.csv', csv(r.study.scenarios, fields));
    console.table(r.study.scenarios.map((row) => Object.fromEntries(fields.map((k) => [k, row[k]]))));
    const f = r.study.forward;
    if (f) {
      await save(
        dir,
        'forward.csv',
        csv(f.folds, [
          'trainFrom',
          'trainTo',
          'from',
          'to',
          'choice',
          'fallback',
          'count',
          'returnPct',
          'baselinePct',
        ]),
      );
      console.log(
        '前進驗證',
        f.folds.length,
        '段 · 選模',
        f.returnPct + '%',
        '· 同期固定基準',
        f.baselinePct + '%',
        '· 未用尾段',
        f.unused,
        '日',
      );
    }
  }
  await save(
    dir,
    'trades.csv',
    csv(r.trades, [
      'symbol',
      'direction',
      'signalDate',
      'entryDate',
      'exitDate',
      'entryPrice',
      'initialStop',
      'quantity',
      'pnl',
      'r',
      'fees',
      'borrow',
      'slippage',
      'reason',
    ]),
  );
  await save(
    dir,
    'signals.csv',
    csv(r.signals, [
      'date',
      'symbol',
      'direction',
      'rank',
      'score',
      'rsRank',
      'rsSize',
      'excess20',
      'excess50',
      'gain1m',
      'adr',
      'stopPrice',
      'status',
      'fillDate',
    ]),
  );
  await save(dir, 'equity.csv', csv(r.curve, ['date', 'equity', 'drawdown', 'grossPct', 'positions']));
  await save(dir, 'index.html', report(r));
  console.log('Backtest V2.4 ·', r.first, '→', r.last, '· USD', r.capital);
  for (const w of r.warnings) console.warn(w);
  console.table(
    r.diagnostics.map((d) => ({
      ticker: d.symbol,
      days: d.ready,
      ADR: d.adr,
      momentum: d.momentum,
      trend: d.trend,
      signals: d.signal,
      filled: d.opened,
    })),
  );
  const s = r.summary;
  console.log(
    'Return',
    s.returnPct + '%',
    '· Equity USD',
    s.finalEquity,
    '· Max DD',
    s.maxDrawdownPct + '%',
  );
  console.log('Trades', s.count, '· PF', s.profitFactor ?? 'N/A', '· Sharpe', s.sharpe ?? 'N/A');
  console.log('SPY / QQQ (%)', r.benchmarks);
  if (r.split) console.table(r.split.map((p) => ({ from: p.first, to: p.last, ...p.summary })));
  if (r.walk) console.log('Walk-forward', r.walk.summary);
  showReport(join(dir, 'index.html'), a.open);
}
main().catch((e) => {
  console.error('Backtest:', e.message);
  process.exitCode = 1;
});

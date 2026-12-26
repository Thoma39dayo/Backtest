// Ex post diagnostic only. Never feed these exclusions to paper trading or training.
import { checksum, round } from './portfolio.mjs';
import { metrics28 } from './analysis28.mjs';
import { runWindow, sample } from './walk28.mjs';
const id = (t) => t.symbol + '/' + t.signalDate;
export function cases28(trades) {
  const best = trades
    .filter((t) => t.pnl > 0)
    .sort((a, b) => b.pnl - a.pnl || id(a).localeCompare(id(b), 'en'))
    .slice(0, 3);
  const worst = trades
    .filter((t) => t.pnl < 0)
    .sort((a, b) => a.pnl - b.pnl || id(a).localeCompare(id(b), 'en'))
    .slice(0, 3);
  return [
    ['original', '原有 B 組', []],
    ['best', '錯過最大盈利', best.slice(0, 1)],
    ['three', '錯過盈利最高三筆', best],
    ['names', '全期停買三大盈利交易涉及的股票', best, true],
    ['worst', '避開三筆最大虧損', worst],
  ].map(([code, name, targets, all = false]) => {
    const omit = new Set(targets.map((t) => (all ? t.symbol : id(t))));
    return {
      code,
      name,
      targets: targets.map(id),
      exclude: (symbol, date) => omit.has(all ? symbol : symbol + '/' + date),
    };
  });
}
export async function resilience28(raw, load, log = () => {}) {
  const { capital, folds } = raw;
  const base = folds.map((x) => x.samples.B[0]);
  const original = metrics28(base, capital);
  const baseline = new Set(original.trades.map(id));
  const plans = cases28(original.trades).map((plan) => ({ ...plan, parts: [], equity: capital }));
  for (const [i, fold] of folds.entries()) {
    const dates = { from: fold.test.first, to: fold.test.last };
    log('重跑 B 組', dates.from, dates.to);
    const data = await load(dates);
    for (const plan of plans) {
      const replay = runWindow(data, dates, plan.equity, 'dual', {}, 0.05, plan.exclude);
      if (checksum(replay.sources) !== fold.test.checksum)
        throw Error('Price input changed for ' + dates.from);
      const part = sample(replay);
      if (
        plan.code === 'original' &&
        (checksum(part.trades) !== checksum(base[i].trades) ||
          checksum(part.curve) !== checksum(base[i].curve))
      )
        throw Error('Baseline replay diverged for ' + dates.from);
      if (part.trades.some((t) => plan.exclude(t.symbol, t.signalDate)))
        throw Error('Excluded trade filled');
      plan.parts.push(part);
      plan.equity = part.metrics.finalEquity;
    }
  }
  return plans.map(({ code, name, parts, targets }) => {
    const { trades, summary, curve } = metrics28(parts, capital);
    const filled = new Set(trades.map(id));
    const missing = original.trades.filter((t) => !filled.has(id(t)));
    const extra = trades.filter((t) => !baseline.has(id(t)));
    const delta = round(summary.finalEquity - original.summary.finalEquity);
    const net = (xs) => round(xs.reduce((sum, t) => sum + t.pnl, 0));
    const details = (xs) => xs.map((t) => ({ signal: id(t), pnl: round(t.pnl) }));
    const changes = {
      missing: details(missing),
      extra: details(extra),
      foregone: net(missing),
      replacement: net(extra),
      common: round(delta + net(missing) - net(extra)),
    };
    return {
      code,
      name,
      targets,
      summary,
      removed: missing.length,
      added: extra.length,
      changes,
      delta,
      equity: curve.map((p) => p.equity),
      returns: parts.map((p) => p.metrics.returnPct),
    };
  });
}

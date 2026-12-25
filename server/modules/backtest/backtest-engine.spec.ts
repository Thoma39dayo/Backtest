import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  runBacktest,
  runBacktestWithSignals,
} from './backtest-engine.ts';
import type {
  EngineBar,
  EngineCosts,
  EngineParams,
  EngineResult,
  ScriptedEntrySignal,
} from './backtest-engine.ts';

const ZERO_COSTS: EngineCosts = {
  commissionPerOrder: 0,
  commissionPct: 0,
  slippagePct: 0,
  spreadPct: 0,
  borrowRateAnnualPct: 0,
  riskFreeRatePct: 0,
};

const PARAMS: EngineParams = {
  emaFast: 9,
  emaMid: 21,
  emaSlow: 50,
  riskPerTrade: 0.5,
  maxExposure: 35,
  adrMin: 0,
  gainMin1m: 0,
  stopPctMin: 1,
  stopPctMax: 4,
  trimAtR: 3,
  trimPct: 15,
  allowShort: true,
  anchorLookback: 20,
  emaConvergePct: 1.5,
};

function dateAt(index: number): string {
  const start = Date.parse('2025-01-01T00:00:00Z');
  const d = new Date(start + index * 86400000);
  return d.toISOString().slice(0, 10);
}

function flatBar(index: number, price = 100): EngineBar {
  return {
    tradeDate: dateAt(index),
    open: price,
    high: price,
    low: price,
    close: price,
    volume: 1_000_000,
  };
}

function buildBars(
  count = 80,
  overrides: Record<number, Partial<EngineBar>> = {},
): EngineBar[] {
  const bars: EngineBar[] = [];
  for (let i = 0; i < count; i += 1) {
    const base = flatBar(i);
    bars.push({ ...base, ...(overrides[i] ?? {}) });
  }
  return bars;
}

function runScripted(
  bars: EngineBar[],
  signals: ScriptedEntrySignal[],
  options: {
    executionMode?: 'next_open' | 'same_close';
    costs?: Partial<EngineCosts>;
    tradeStartDate?: string;
    tradeEndDate?: string;
  } = {},
): EngineResult {
  return runBacktestWithSignals(bars, PARAMS, 100000, {
    executionMode: options.executionMode ?? 'same_close',
    costs: options.costs ?? ZERO_COSTS,
    tradeStartDate: options.tradeStartDate,
    tradeEndDate: options.tradeEndDate,
  }, signals);
}

describe('partial take-profit accounting', () => {
  it('credits partial profit immediately: long trim then breakeven stop', () => {
    const bars = buildBars(80, {
      61: { open: 100, high: 106.5, low: 99.5, close: 106 },
      62: { open: 100, high: 101, low: 99.9, close: 100 },
      63: { open: 100, high: 100, low: 100, close: 100 },
    });
    const result = runScripted(bars, [
      { date: dateAt(60), direction: 'LONG', stopPrice: 98 },
    ]);
    assert.equal(result.trades.length, 1);
    const trade = result.trades[0];
    assert.equal(trade.quantity, 250);
    assert.equal(trade.trimQty, 37.5);
    assert.equal(trade.trimPrice, 106);
    assert.equal(trade.trimPnl, 225);
    assert.equal(trade.pnl, 225);
    assert.equal(trade.exitPrice, 100.9);
    assert.equal(result.finalEquity, 100225);
    assert.equal(result.accounting.sumTradePnl, 225);
    assert.equal(result.accounting.reconciled, true);
    assert.equal(result.accounting.difference, 0);
    assert.deepEqual(result.metrics.profitFactor, 'Infinity');
  });

  it('short partial take-profit mirrors long accounting', () => {
    const bars = buildBars(80, {
      61: { open: 100, high: 100.5, low: 93.5, close: 94 },
      62: { open: 100, high: 100.5, low: 99.5, close: 100 },
    });
    const result = runScripted(bars, [
      { date: dateAt(60), direction: 'SHORT', stopPrice: 102 },
    ]);
    assert.equal(result.trades.length, 1);
    const trade = result.trades[0];
    assert.equal(trade.direction, 'SHORT');
    assert.equal(trade.quantity, 250);
    assert.equal(trade.trimQty, 37.5);
    assert.equal(trade.trimPrice, 94);
    assert.equal(trade.trimPnl, 225);
    assert.equal(trade.pnl, 225);
    assert.equal(result.finalEquity, 100225);
    assert.equal(result.accounting.reconciled, true);
  });

  it('partial profit followed by trailing stop keeps both legs', () => {
    const bars = buildBars(80, {
      61: { open: 100, high: 106.5, low: 99.5, close: 106 },
      62: { open: 101.5, high: 102, low: 100.5, close: 100.8 },
      63: { open: 100.8, high: 100.8, low: 100.8, close: 100.8 },
    });
    const result = runScripted(bars, [
      { date: dateAt(60), direction: 'LONG', stopPrice: 98 },
    ]);
    const trade = result.trades[0];
    assert.equal(trade.exitReason, 'trailing_stop');
    assert.equal(trade.trimPnl, 225);
    assert.equal(trade.pnl, 395);
    assert.equal(result.finalEquity, 100395);
    assert.equal(result.accounting.reconciled, true);
  });

  it('partial profit followed by end-of-data liquidation', () => {
    const overrides: Record<number, Partial<EngineBar>> = {
      61: { open: 100, high: 106.5, low: 99.5, close: 106 },
    };
    for (let i = 62; i < 80; i += 1) {
      const price = 101.5 + (i - 62) * 0.5;
      overrides[i] = { open: price, high: price, low: price, close: price };
    }
    const bars = buildBars(80, overrides);
    const result = runScripted(bars, [
      { date: dateAt(60), direction: 'LONG', stopPrice: 98 },
    ]);
    const trade = result.trades[0];
    assert.equal(trade.exitReason, 'end_of_data');
    assert.equal(trade.exitDate, dateAt(79));
    assert.equal(trade.trimPnl, 225);
    assert.equal(trade.pnl, 2350);
    assert.equal(result.finalEquity, 102350);
    assert.equal(result.accounting.reconciled, true);
  });

  it('no partial profit: full position exits at end of data', () => {
    const overrides: Record<number, Partial<EngineBar>> = {
      61: { open: 100, high: 103, low: 99.5, close: 103 },
    };
    for (let i = 62; i < 80; i += 1) {
      overrides[i] = { open: 103, high: 103, low: 103, close: 103 };
    }
    const bars = buildBars(80, overrides);
    const result = runScripted(bars, [
      { date: dateAt(60), direction: 'LONG', stopPrice: 98 },
    ]);
    const trade = result.trades[0];
    assert.equal(trade.trimQty, 0);
    assert.equal(trade.pnl, 750);
    assert.equal(result.finalEquity, 100750);
    assert.equal(result.accounting.reconciled, true);
  });

  it('gap through stop loss fills at the open, not the stop price', () => {
    const overrides: Record<number, Partial<EngineBar>> = {
      61: { open: 95, high: 96, low: 94, close: 95 },
    };
    for (let i = 62; i < 80; i += 1) {
      overrides[i] = { open: 95, high: 95, low: 95, close: 95 };
    }
    const bars = buildBars(80, overrides);
    const result = runScripted(bars, [
      { date: dateAt(60), direction: 'LONG', stopPrice: 98 },
    ]);
    const trade = result.trades[0];
    assert.equal(trade.exitReason, 'stop_loss');
    assert.equal(trade.exitPrice, 95);
    assert.equal(trade.pnl, -1250);
    assert.equal(result.finalEquity, 98750);
    assert.equal(result.accounting.reconciled, true);
    assert.equal(result.metrics.maxConsecutiveLosses, 1);
  });

  it('multiples consecutive trades use corrected compounded equity', () => {
    const overrides: Record<number, Partial<EngineBar>> = {
      61: { open: 100, high: 106.5, low: 99.5, close: 106 },
      62: { open: 100, high: 101, low: 99.9, close: 100 },
    };
    for (let i = 64; i < 80; i += 1) {
      const price = 100.8 + (i - 64) * 0.1;
      overrides[i] = { open: price, high: price, low: price, close: price };
    }
    const bars = buildBars(80, overrides);
    const result = runScripted(bars, [
      { date: dateAt(60), direction: 'LONG', stopPrice: 98 },
      { date: dateAt(63), direction: 'LONG', stopPrice: 98 },
    ]);
    assert.equal(result.trades.length, 2);
    assert.equal(result.trades[0].pnl, 225);
    assert.equal(result.trades[1].quantity, 250.5625);
    assert.equal(result.trades[1].pnl, 576.29);
    assert.equal(result.finalEquity, 100801.29);
    assert.equal(result.accounting.reconciled, true);
  });
});

describe('next open execution model', () => {
  it('executes signals at the next available open and sizes from that price', () => {
    const overrides: Record<number, Partial<EngineBar>> = {
      61: { open: 101, high: 102, low: 100.5, close: 101.5 },
    };
    for (let i = 62; i < 80; i += 1) {
      overrides[i] = { open: 101.5, high: 101.5, low: 101.5, close: 101.5 };
    }
    const bars = buildBars(80, overrides);
    const result = runScripted(
      bars,
      [{ date: dateAt(60), direction: 'LONG', stopPrice: 98 }],
      { executionMode: 'next_open' },
    );
    assert.equal(result.trades.length, 1);
    const trade = result.trades[0];
    assert.equal(trade.entryDate, dateAt(61));
    assert.equal(trade.entryPrice, 101);
    assert.ok(Math.abs(trade.quantity - 166.6667) < 0.001);
    assert.equal(result.accounting.reconciled, true);
  });

  it('rejects entries when the opening price breaches the stop setup', () => {
    const overrides: Record<number, Partial<EngineBar>> = {
      61: { open: 97, high: 97.5, low: 96, close: 97 },
    };
    for (let i = 62; i < 80; i += 1) {
      overrides[i] = { open: 97, high: 97, low: 97, close: 97 };
    }
    const bars = buildBars(80, overrides);
    const result = runScripted(
      bars,
      [{ date: dateAt(60), direction: 'LONG', stopPrice: 98 }],
      { executionMode: 'next_open' },
    );
    assert.equal(result.trades.length, 0);
    assert.equal(result.finalEquity, 100000);
    assert.equal(result.metrics.profitFactor, null);
  });

  it('does not execute a signal generated on the final candle', () => {
    const bars = buildBars(80);
    const result = runScripted(
      bars,
      [{ date: dateAt(79), direction: 'LONG', stopPrice: 98 }],
      { executionMode: 'next_open' },
    );
    assert.equal(result.trades.length, 0);
    assert.equal(result.finalEquity, 100000);
  });

  it('excludes warm-up days and blocks trades before the trade start date', () => {
    const overrides: Record<number, Partial<EngineBar>> = {
      61: { open: 100, high: 106.5, low: 99.5, close: 106 },
      62: { open: 100, high: 101, low: 99.9, close: 100 },
    };
    const bars = buildBars(80, overrides);
    const blocked = runScripted(
      bars,
      [{ date: dateAt(30), direction: 'LONG', stopPrice: 98 }],
      { tradeStartDate: dateAt(60) },
    );
    assert.equal(blocked.trades.length, 0);
    assert.equal(blocked.equityCurve[0].date, dateAt(60));
    const allowed = runScripted(
      bars,
      [{ date: dateAt(60), direction: 'LONG', stopPrice: 98 }],
      { tradeStartDate: dateAt(60) },
    );
    assert.equal(allowed.trades.length, 1);
    assert.equal(allowed.equityCurve[0].date, dateAt(60));
    assert.equal(allowed.equityCurve.length, 20);
  });
});

describe('transaction costs and metrics', () => {
  it('applies commission, slippage, spread and keeps the accounting invariant', () => {
    const bars = buildBars(80, {
      61: { open: 100, high: 106.5, low: 99.5, close: 106 },
      62: { open: 100, high: 101, low: 99.9, close: 100 },
    });
    const result = runScripted(
      bars,
      [{ date: dateAt(60), direction: 'LONG', stopPrice: 98 }],
      {
        costs: {
          commissionPerOrder: 1,
          commissionPct: 0.01,
          slippagePct: 0.1,
          spreadPct: 0.2,
        },
      },
    );
    assert.equal(result.trades.length, 1);
    assert.ok(result.metrics.totalCommission > 0);
    assert.ok(result.metrics.totalSlippage > 0);
    assert.ok(result.metrics.totalCosts > 0);
    assert.ok(result.metrics.grossProfit > result.metrics.netProfit);
    assert.equal(result.accounting.reconciled, true);
  });

  it('charges borrow costs on short positions and reconciles', () => {
    const overrides: Record<number, Partial<EngineBar>> = {};
    for (let i = 61; i < 80; i += 1) {
      overrides[i] = { open: 100, high: 100.5, low: 99.5, close: 100 };
    }
    const bars = buildBars(80, overrides);
    const result = runScripted(
      bars,
      [{ date: dateAt(60), direction: 'SHORT', stopPrice: 102 }],
      { costs: { borrowRateAnnualPct: 10 } },
    );
    assert.equal(result.trades.length, 1);
    assert.ok(result.trades[0].borrowCost > 0);
    assert.ok(result.metrics.totalBorrowCost > 0);
    assert.equal(result.accounting.reconciled, true);
  });

  it('reports JSON-safe metrics for an empty result', () => {
    const result = runBacktest(
      buildBars(10),
      PARAMS,
      100000,
      { executionMode: 'next_open', costs: ZERO_COSTS },
    );
    assert.equal(result.trades.length, 0);
    assert.equal(result.metrics.profitFactor, null);
    assert.equal(result.metrics.sharpeRatio, null);
    assert.ok(result.warnings.length > 0);
    const serialized = JSON.stringify(result);
    assert.ok(serialized.includes('"profitFactor":null'));
  });

  it('computes the full metrics set for a simple winning run', () => {
    const overrides: Record<number, Partial<EngineBar>> = {
      61: { open: 100, high: 103, low: 99.5, close: 103 },
    };
    for (let i = 62; i < 80; i += 1) {
      overrides[i] = { open: 103, high: 103, low: 103, close: 103 };
    }
    const bars = buildBars(80, overrides);
    const result = runScripted(
      bars,
      [{ date: dateAt(60), direction: 'LONG', stopPrice: 98 }],
    );
    const m = result.metrics;
    assert.equal(m.totalTrades, 1);
    assert.equal(m.winningTrades, 1);
    assert.equal(m.losingTrades, 0);
    assert.equal(m.breakEvenTrades, 0);
    assert.equal(m.profitFactor, 'Infinity');
    assert.equal(m.avgHoldingPeriodDays, 19);
    assert.equal(m.largestWinningTrade, 750);
    assert.equal(m.largestLosingTrade, 0);
    assert.equal(m.maxConsecutiveLosses, 0);
    assert.ok(m.annualReturns.length === 1);
    assert.ok(m.monthlyReturns.length > 0);
    assert.ok(m.timeInMarketPct > 0);
    assert.ok(m.capitalExposurePct > 0);
    assert.equal(result.accounting.reconciled, true);
  });
});

describe('V2.1 execution order', () => {
  for (const direction of ['LONG', 'SHORT'] as const) {
    const sign = direction === 'LONG' ? 1 : -1;
    const stopPrice = 100 - 2 * sign;
    const signal = { date: dateAt(60), direction, stopPrice };

    it(direction + ' rejects the raw stop quote before adding costs', () => {
      const bars = buildBars(63, { 61: flatBar(61, stopPrice) });
      const result = runScripted(bars, [signal], {
        executionMode: 'next_open',
        costs: { ...ZERO_COSTS, slippagePct: 0.05 },
      });
      assert.equal(result.trades.length, 0);
      assert.equal(result.finalEquity, 100000);
    });

    it(direction + ' fills a gap through 3R before the reversal', () => {
      const open = 100 + 7 * sign;
      const result = runScripted(buildBars(63, {
        61: { open, high: 108, low: 92, close: 100 - sign },
      }), [signal]);
      assert.equal(result.trades[0].trimPrice, open);
      assert.equal(result.trades[0].exitDate, dateAt(61));
      assert.equal(result.finalEquity, 100262.5);
      assert.ok(result.accounting.reconciled);
    });

    it(direction + ' still stops first when the intraday order is unknown', () => {
      const result = runScripted(buildBars(63, {
        61: { open: 100, high: 108, low: 92, close: 100 },
      }), [signal]);
      assert.equal(result.trades[0].trimQty, 0);
      assert.equal(result.finalEquity, 99500);
    });

    it(direction + ' credits ordinary trim once and stops on confirmed reversal', () => {
      const result = runScripted(buildBars(63, {
        61: { high: sign > 0 ? 107 : 101, low: sign > 0 ? 99 : 93, close: 100 - sign },
      }), [signal]);
      assert.equal(result.trades[0].exitDate, dateAt(61));
      assert.equal(result.trades[0].trimPnl, 225);
      assert.equal(result.finalEquity, 100225);
      assert.ok(result.accounting.reconciled);
    });
  }

  it('charges three nights for a Friday close to Monday exit, with no fourth fee', () => {
    const bars = buildBars(60, { 59: { tradeDate: dateAt(61) } });
    const result = runScripted(bars, [
      { date: dateAt(58), direction: 'SHORT', stopPrice: 102 },
    ], { costs: { ...ZERO_COSTS, borrowRateAnnualPct: 3.65 } });
    assert.equal(result.metrics.totalBorrowCost, 7.5);
    assert.equal(result.finalEquity, 99992.5);
    assert.ok(result.accounting.reconciled);
  });

  it('averages capital exposure over idle days too', () => {
    const result = runScripted(buildBars(62, { 61: { low: 97 } }), [
      { date: dateAt(60), direction: 'LONG', stopPrice: 98 },
    ]);
    assert.equal(result.metrics.capitalExposurePct, 0.4);
  });
});

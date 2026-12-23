export interface EngineBar {
  tradeDate: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface EngineParams {
  emaFast: number;
  emaMid: number;
  emaSlow: number;
  riskPerTrade: number;
  maxExposure: number;
  adrMin: number;
  gainMin1m: number;
  stopPctMin: number;
  stopPctMax: number;
  trimAtR: number;
  trimPct: number;
  allowShort: boolean;
  anchorLookback: number;
  emaConvergePct: number;
}

export interface EngineTrade {
  entryDate: string;
  exitDate: string;
  entryPrice: number;
  exitPrice: number;
  direction: 'LONG' | 'SHORT';
  quantity: number;
  pnl: number;
  returnPct: number;
  rMultiple: number;
  exitReason: string;
}

export interface EngineEquityPoint {
  date: string;
  equity: number;
  drawdown: number;
}

export interface EngineResult {
  finalEquity: number;
  totalReturnPct: number;
  winRate: number;
  avgWinPct: number;
  avgLossPct: number;
  profitFactor: number;
  sharpeRatio: number;
  maxDrawdownPct: number;
  totalTrades: number;
  equityCurve: EngineEquityPoint[];
  trades: EngineTrade[];
}

interface Position {
  direction: 'LONG' | 'SHORT';
  entryDate: string;
  entryPrice: number;
  originalQty: number;
  remainingQty: number;
  initialRiskPerUnit: number;
  baseStop: number;
  trimmed: boolean;
  trimQty: number;
  trimPrice: number;
  realizedPnl: number;
}

function computeEma(values: number[], period: number): number[] {
  const out: number[] = new Array(values.length).fill(NaN);
  if (period <= 0 || values.length < period) return out;
  let sum = 0;
  for (let i = 0; i < period; i += 1) sum += values[i];
  let ema = sum / period;
  out[period - 1] = ema;
  const k = 2 / (period + 1);
  for (let i = period; i < values.length; i += 1) {
    ema = values[i] * k + ema * (1 - k);
    out[i] = ema;
  }
  return out;
}

function computeAdr(bars: EngineBar[], period = 20): number[] {
  const out: number[] = new Array(bars.length).fill(NaN);
  const ranges: number[] = bars.map(
    (b: EngineBar) => (b.close > 0 ? ((b.high - b.low) / b.close) * 100 : 0),
  );
  let sum = 0;
  for (let i = 0; i < bars.length; i += 1) {
    sum += ranges[i];
    if (i >= period) sum -= ranges[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

function computeAnchoredVwap(
  bars: EngineBar[],
  lookback: number,
  anchorMode: 'low' | 'high',
): number[] {
  const out: number[] = new Array(bars.length).fill(NaN);
  for (let i = 0; i < bars.length; i += 1) {
    const start = Math.max(0, i - lookback + 1);
    let anchorIdx = start;
    for (let j = start; j <= i; j += 1) {
      if (anchorMode === 'low') {
        if (bars[j].low < bars[anchorIdx].low) anchorIdx = j;
      } else if (bars[j].high > bars[anchorIdx].high) anchorIdx = j;
    }
    let pv = 0;
    let vol = 0;
    for (let j = anchorIdx; j <= i; j += 1) {
      const tp = (bars[j].high + bars[j].low + bars[j].close) / 3;
      pv += tp * bars[j].volume;
      vol += bars[j].volume;
    }
    out[i] = vol > 0 ? pv / vol : bars[i].close;
  }
  return out;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

// V1.0 legacy engine kept verbatim for baseline reproduction (same-close execution,
// zero costs, partial-profit accounting bug preserved). Do not use for new runs.
export function runLegacyBacktest(
  bars: EngineBar[],
  params: EngineParams,
  initialCapital: number,
): EngineResult {
  const n = bars.length;
  const empty: EngineResult = {
    finalEquity: initialCapital,
    totalReturnPct: 0,
    winRate: 0,
    avgWinPct: 0,
    avgLossPct: 0,
    profitFactor: 0,
    sharpeRatio: 0,
    maxDrawdownPct: 0,
    totalTrades: 0,
    equityCurve: [],
    trades: [],
  };
  if (n < Math.max(params.emaSlow + 1, 21)) return empty;

  const closes: number[] = bars.map((b: EngineBar) => b.close);
  const emaFast: number[] = computeEma(closes, params.emaFast);
  const emaMid: number[] = computeEma(closes, params.emaMid);
  const emaSlow: number[] = computeEma(closes, params.emaSlow);
  const adr: number[] = computeAdr(bars, 20);
  const longAvwap: number[] = computeAnchoredVwap(
    bars,
    params.anchorLookback,
    'low',
  );
  const shortAvwap: number[] = computeAnchoredVwap(
    bars,
    params.anchorLookback,
    'high',
  );

  const trades: EngineTrade[] = [];
  const equityCurve: EngineEquityPoint[] = [];
  let realizedEquity = initialCapital;
  let position: Position | null = null;
  let peakEquity = initialCapital;
  let maxDrawdown = 0;

  const tolerance = Math.max(0.5, params.emaConvergePct) / 100;

  const closeTrade = (
    pos: Position,
    exitPrice: number,
    exitDate: string,
    exitReason: string,
  ): void => {
    const sign = pos.direction === 'LONG' ? 1 : -1;
    const remainingPnl = pos.remainingQty * (exitPrice - pos.entryPrice) * sign;
    const totalPnl = pos.realizedPnl + remainingPnl;
    realizedEquity += remainingPnl;
    const grossProceeds =
      pos.trimQty * pos.trimPrice + pos.remainingQty * exitPrice;
    const weightedExit = grossProceeds / pos.originalQty;
    const costBasis = pos.originalQty * pos.entryPrice;
    const returnPct = costBasis > 0 ? (totalPnl / costBasis) * 100 : 0;
    const riskDollars = pos.originalQty * pos.initialRiskPerUnit;
    const rMultiple = riskDollars > 0 ? totalPnl / riskDollars : 0;
    trades.push({
      entryDate: pos.entryDate,
      exitDate,
      entryPrice: round(pos.entryPrice, 4),
      exitPrice: round(weightedExit, 4),
      direction: pos.direction,
      quantity: round(pos.originalQty, 4),
      pnl: round(totalPnl, 2),
      returnPct: round(returnPct, 2),
      rMultiple: round(rMultiple, 2),
      exitReason,
    });
    position = null;
  };

  for (let i = 0; i < n; i += 1) {
    const bar = bars[i];
    const fast = emaFast[i];
    const mid = emaMid[i];
    const slow = emaSlow[i];
    const emaReady = !Number.isNaN(slow) && !Number.isNaN(fast) && !Number.isNaN(mid);
    const wasFlat = position === null;

    if (position !== null) {
      const pos: Position = position;
      if (pos.direction === 'LONG') {
        if (bar.low <= pos.baseStop) {
          const fill = Math.min(bar.open, pos.baseStop);
          closeTrade(pos, fill, bar.tradeDate, 'stop_loss');
        } else if (
          !pos.trimmed &&
          pos.initialRiskPerUnit > 0 &&
          bar.high >= pos.entryPrice + params.trimAtR * pos.initialRiskPerUnit
        ) {
          const trimQty = pos.originalQty * (params.trimPct / 100);
          const trimPrice =
            pos.entryPrice + params.trimAtR * pos.initialRiskPerUnit;
          pos.realizedPnl += trimQty * (trimPrice - pos.entryPrice);
          pos.trimQty = trimQty;
          pos.trimPrice = trimPrice;
          pos.remainingQty = pos.originalQty - trimQty;
          pos.trimmed = true;
          pos.baseStop = Math.max(pos.baseStop, pos.entryPrice);
        } else if (emaReady && bar.close < fast) {
          closeTrade(pos, bar.close, bar.tradeDate, 'trailing_stop');
        }
      } else {
        if (bar.high >= pos.baseStop) {
          const fill = Math.max(bar.open, pos.baseStop);
          closeTrade(pos, fill, bar.tradeDate, 'stop_loss');
        } else if (
          !pos.trimmed &&
          pos.initialRiskPerUnit > 0 &&
          bar.low <= pos.entryPrice - params.trimAtR * pos.initialRiskPerUnit
        ) {
          const trimQty = pos.originalQty * (params.trimPct / 100);
          const trimPrice =
            pos.entryPrice - params.trimAtR * pos.initialRiskPerUnit;
          pos.realizedPnl += trimQty * (pos.entryPrice - trimPrice);
          pos.trimQty = trimQty;
          pos.trimPrice = trimPrice;
          pos.remainingQty = pos.originalQty - trimQty;
          pos.trimmed = true;
          pos.baseStop = Math.min(pos.baseStop, pos.entryPrice);
        } else if (emaReady && bar.close > fast) {
          closeTrade(pos, bar.close, bar.tradeDate, 'trailing_stop');
        }
      }
    }

    if (wasFlat && position === null && emaReady && i >= 20) {
      const gain1m =
        closes[i - 20] > 0 ? ((bar.close - closes[i - 20]) / closes[i - 20]) * 100 : 0;
      const adrOk = Number.isNaN(adr[i]) ? false : adr[i] >= params.adrMin;
      const momentumOk = gain1m >= params.gainMin1m;

      const longTrend =
        fast > mid && mid > slow && bar.close > fast && bar.close > longAvwap[i];
      const longReclaim =
        bar.low <= fast * (1 + tolerance) && bar.close > bar.open;

      const shortTrend =
        fast < mid &&
        mid < slow &&
        bar.close < fast &&
        bar.close < shortAvwap[i];
      const shortReject =
        bar.high >= fast * (1 - tolerance) && bar.close < bar.open;

      let direction: 'LONG' | 'SHORT' | null = null;
      if (longTrend && longReclaim && adrOk && momentumOk) {
        direction = 'LONG';
      } else if (
        params.allowShort &&
        shortTrend &&
        shortReject &&
        adrOk &&
        gain1m <= -params.gainMin1m
      ) {
        direction = 'SHORT';
      }

      if (direction !== null) {
        let rawStop: number;
        let distPct: number;
        if (direction === 'LONG') {
          rawStop = bar.low;
          distPct = bar.close > 0 ? ((bar.close - rawStop) / bar.close) * 100 : 0;
        } else {
          rawStop = bar.high;
          distPct = bar.close > 0 ? ((rawStop - bar.close) / bar.close) * 100 : 0;
        }
        const clampedDist = clamp(distPct, params.stopPctMin, params.stopPctMax);
        const stopPrice =
          direction === 'LONG'
            ? bar.close * (1 - clampedDist / 100)
            : bar.close * (1 + clampedDist / 100);
        const riskPerUnit =
          direction === 'LONG'
            ? bar.close - stopPrice
            : stopPrice - bar.close;
        if (riskPerUnit > 0) {
          const riskDollars = realizedEquity * (params.riskPerTrade / 100);
          const qtyByRisk = riskDollars / riskPerUnit;
          const qtyByExposure =
            (realizedEquity * (params.maxExposure / 100)) / bar.close;
          const qty = Math.min(qtyByRisk, qtyByExposure);
          if (qty > 0) {
            position = {
              direction,
              entryDate: bar.tradeDate,
              entryPrice: bar.close,
              originalQty: qty,
              remainingQty: qty,
              initialRiskPerUnit: riskPerUnit,
              baseStop: stopPrice,
              trimmed: false,
              trimQty: 0,
              trimPrice: 0,
              realizedPnl: 0,
            };
          }
        }
      }
    }

    let markEquity = realizedEquity;
    if (position !== null) {
      const pos: Position = position;
      const sign = pos.direction === 'LONG' ? 1 : -1;
      markEquity = realizedEquity + pos.remainingQty * (bar.close - pos.entryPrice) * sign;
    }
    if (markEquity > peakEquity) peakEquity = markEquity;
    const drawdown =
      peakEquity > 0 ? ((peakEquity - markEquity) / peakEquity) * 100 : 0;
    if (drawdown > maxDrawdown) maxDrawdown = drawdown;
    equityCurve.push({
      date: bar.tradeDate,
      equity: round(markEquity, 2),
      drawdown: round(drawdown, 2),
    });
  }

  if (position !== null) {
    const pos: Position = position;
    closeTrade(pos, bars[n - 1].close, bars[n - 1].tradeDate, 'end_of_data');
  }

  const finalEquity = round(realizedEquity, 2);
  const totalReturnPct =
    initialCapital > 0 ? ((finalEquity - initialCapital) / initialCapital) * 100 : 0;

  const wins = trades.filter((t: EngineTrade) => t.pnl > 0);
  const losses = trades.filter((t: EngineTrade) => t.pnl < 0);
  const winRate = trades.length > 0 ? (wins.length / trades.length) * 100 : 0;
  const avgWinPct =
    wins.length > 0
      ? wins.reduce((acc: number, t: EngineTrade) => acc + t.returnPct, 0) / wins.length
      : 0;
  const avgLossPct =
    losses.length > 0
      ? losses.reduce((acc: number, t: EngineTrade) => acc + t.returnPct, 0) / losses.length
      : 0;
  const grossProfit = wins.reduce((acc: number, t: EngineTrade) => acc + t.pnl, 0);
  const grossLoss = Math.abs(
    losses.reduce((acc: number, t: EngineTrade) => acc + t.pnl, 0),
  );
  const profitFactor =
    grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? 999 : 0;

  const dailyReturns: number[] = [];
  for (let i = 1; i < equityCurve.length; i += 1) {
    const prev = equityCurve[i - 1].equity;
    if (prev > 0) dailyReturns.push(equityCurve[i].equity / prev - 1);
  }
  let sharpeRatio = 0;
  if (dailyReturns.length > 1) {
    const mean =
      dailyReturns.reduce((acc: number, r: number) => acc + r, 0) /
      dailyReturns.length;
    const variance =
      dailyReturns.reduce((acc: number, r: number) => acc + (r - mean) ** 2, 0) /
      (dailyReturns.length - 1);
    const std = Math.sqrt(variance);
    if (std > 0) sharpeRatio = (mean / std) * Math.sqrt(252);
  }

  return {
    finalEquity,
    totalReturnPct: round(totalReturnPct, 2),
    winRate: round(winRate, 2),
    avgWinPct: round(avgWinPct, 2),
    avgLossPct: round(avgLossPct, 2),
    profitFactor: round(profitFactor, 2),
    sharpeRatio: round(sharpeRatio, 2),
    maxDrawdownPct: round(maxDrawdown, 2),
    totalTrades: trades.length,
    equityCurve,
    trades,
  };
}

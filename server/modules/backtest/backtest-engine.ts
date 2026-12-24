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

export type ExecutionMode = 'next_open' | 'same_close';
export type MetricValue = number | 'Infinity' | null;

export interface EngineCosts {
  commissionPerOrder: number;
  commissionPct: number;
  slippagePct: number;
  spreadPct: number;
  borrowRateAnnualPct: number;
  riskFreeRatePct: number;
}

export const DEFAULT_ENGINE_COSTS: EngineCosts = {
  commissionPerOrder: 0,
  commissionPct: 0,
  slippagePct: 0.05,
  spreadPct: 0,
  borrowRateAnnualPct: 0,
  riskFreeRatePct: 0,
};

export interface EngineOptions {
  executionMode?: ExecutionMode;
  costs?: Partial<EngineCosts>;
  tradeStartDate?: string;
  tradeEndDate?: string;
}

export interface ScriptedEntrySignal {
  date: string;
  direction: 'LONG' | 'SHORT';
  stopPrice: number;
}

export interface EngineTrade {
  entryDate: string;
  exitDate: string;
  entryPrice: number;
  exitPrice: number;
  direction: 'LONG' | 'SHORT';
  quantity: number;
  pnl: number;
  grossPnl: number;
  commission: number;
  slippageCost: number;
  borrowCost: number;
  returnPct: number;
  rMultiple: number;
  exitReason: string;
  holdingDays: number;
  trimQty: number;
  trimPrice: number;
  trimDate: string | null;
  trimPnl: number;
}

export interface EngineEquityPoint {
  date: string;
  equity: number;
  drawdown: number;
}

export interface PerformanceMetrics {
  totalReturnPct: number;
  cagrPct: number | null;
  avgMonthlyReturnPct: number | null;
  monthlyReturns: { month: string; returnPct: number }[];
  annualReturns: { year: string; returnPct: number }[];
  grossReturnPct: number;
  netReturnPct: number;
  sharpeRatio: MetricValue;
  sortinoRatio: MetricValue;
  calmarRatio: MetricValue;
  maxDrawdownPct: number;
  maxDrawdownDurationDays: number | null;
  annualizedVolatilityPct: number | null;
  maxConsecutiveLosses: number;
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  breakEvenTrades: number;
  winRate: number;
  avgWinPct: number;
  avgLossPct: number;
  avgWinDollar: number;
  avgLossDollar: number;
  avgRMultiple: number;
  expectedValuePerTrade: number;
  expectancyR: number;
  profitFactor: MetricValue;
  avgHoldingPeriodDays: number;
  largestWinningTrade: number;
  largestLosingTrade: number;
  capitalExposurePct: number;
  timeInMarketPct: number;
  grossProfit: number;
  netProfit: number;
  totalCommission: number;
  totalSlippage: number;
  totalBorrowCost: number;
  totalCosts: number;
}

export interface EngineAccounting {
  initialCapital: number;
  finalEquity: number;
  sumTradePnl: number;
  difference: number;
  reconciled: boolean;
}

export interface EngineResult {
  finalEquity: number;
  totalReturnPct: number;
  winRate: number;
  avgWinPct: number;
  avgLossPct: number;
  profitFactor: MetricValue;
  sharpeRatio: MetricValue;
  maxDrawdownPct: number;
  totalTrades: number;
  equityCurve: EngineEquityPoint[];
  trades: EngineTrade[];
  metrics: PerformanceMetrics;
  accounting: EngineAccounting;
  warnings: string[];
  executionMode: ExecutionMode;
  costs: EngineCosts;
}

interface Position {
  direction: 'LONG' | 'SHORT';
  entryDate: string;
  entryPrice: number;
  originalQty: number;
  remainingQty: number;
  initialRiskPerUnit: number;
  stopPrice: number;
  trimmed: boolean;
  trimQty: number;
  trimPrice: number;
  trimDate: string | null;
  trimPnl: number;
  realizedGross: number;
  commission: number;
  slippageCost: number;
  borrowCost: number;
}

interface PendingEntry {
  direction: 'LONG' | 'SHORT';
  stopPrice: number;
  signalDate: string;
}

interface PendingExit {
  reason: string;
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

function roundNumber(value: number | null, digits: number): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  return round(value, digits);
}

function roundMetric(value: MetricValue, digits: number): MetricValue {
  if (value === null || value === 'Infinity') return value;
  if (!Number.isFinite(value)) return null;
  return round(value, digits);
}

function dayDiff(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return (b - a) / 86400000;
}

function buildEmptyMetrics(initialCapital: number): PerformanceMetrics {
  return {
    totalReturnPct: 0,
    cagrPct: null,
    avgMonthlyReturnPct: null,
    monthlyReturns: [],
    annualReturns: [],
    grossReturnPct: 0,
    netReturnPct: 0,
    sharpeRatio: null,
    sortinoRatio: null,
    calmarRatio: null,
    maxDrawdownPct: 0,
    maxDrawdownDurationDays: null,
    annualizedVolatilityPct: null,
    maxConsecutiveLosses: 0,
    totalTrades: 0,
    winningTrades: 0,
    losingTrades: 0,
    breakEvenTrades: 0,
    winRate: 0,
    avgWinPct: 0,
    avgLossPct: 0,
    avgWinDollar: 0,
    avgLossDollar: 0,
    avgRMultiple: 0,
    expectedValuePerTrade: 0,
    expectancyR: 0,
    profitFactor: null,
    avgHoldingPeriodDays: 0,
    largestWinningTrade: 0,
    largestLosingTrade: 0,
    capitalExposurePct: 0,
    timeInMarketPct: 0,
    grossProfit: 0,
    netProfit: 0,
    totalCommission: 0,
    totalSlippage: 0,
    totalBorrowCost: 0,
    totalCosts: 0,
  };
}

function createEmptyResult(
  initialCapital: number,
  costs: EngineCosts,
  executionMode: ExecutionMode,
  warnings: string[],
): EngineResult {
  return {
    finalEquity: initialCapital,
    totalReturnPct: 0,
    winRate: 0,
    avgWinPct: 0,
    avgLossPct: 0,
    profitFactor: null,
    sharpeRatio: null,
    maxDrawdownPct: 0,
    totalTrades: 0,
    equityCurve: [],
    trades: [],
    metrics: buildEmptyMetrics(initialCapital),
    accounting: {
      initialCapital,
      finalEquity: initialCapital,
      sumTradePnl: 0,
      difference: 0,
      reconciled: true,
    },
    warnings,
    executionMode,
    costs,
  };
}

export function runBacktest(
  bars: EngineBar[],
  params: EngineParams,
  initialCapital: number,
  options: EngineOptions = {},
): EngineResult {
  return simulate(bars, params, initialCapital, options, null);
}

export function runBacktestWithSignals(
  bars: EngineBar[],
  params: EngineParams,
  initialCapital: number,
  options: EngineOptions,
  signals: ScriptedEntrySignal[],
): EngineResult {
  return simulate(bars, params, initialCapital, options, signals);
}

// Both engines use the same causal indicators, price eligibility and fill ordering.
export function createSignalScanner(bars: EngineBar[], params: EngineParams) {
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

  const tolerance = Math.max(0.5, params.emaConvergePct) / 100;

  function inspect(i: number) {
    const bar = bars[i];
    const fast = emaFast[i];
    const mid = emaMid[i];
    const slow = emaSlow[i];
    if (![fast, mid, slow].every(Number.isFinite)) return null;
    if (i < 20) return null;
    const gain1m =
      closes[i - 20] > 0
        ? ((bar.close - closes[i - 20]) / closes[i - 20]) * 100
        : 0;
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
    const longMomentum = adrOk && momentumOk;
    const shortMomentum = adrOk && params.allowShort && gain1m <= -params.gainMin1m;
    const trend = (longMomentum && longTrend) || (shortMomentum && shortTrend);
    const stages = { adr: adrOk, momentum: longMomentum || shortMomentum, trend };
    const direction = longMomentum && longTrend && longReclaim ? 'LONG' as const
      : shortMomentum && shortTrend && shortReject ? 'SHORT' as const : null;
    if (!direction) return { stages, gain1m, adr: adr[i], signal: null };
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
    return { stages, gain1m, adr: adr[i], signal: { direction, stopPrice } };
  }
  return { emaFast, emaSlow, inspect };
}

export function entryTerms(
  direction: EngineTrade['direction'], stopSeed: number, rawPrice: number,
  entryPrice: number, params: EngineParams,
) {
  // The opening quote determines eligibility. A worse fill cannot revive a broken setup.
  if (direction === 'LONG' ? rawPrice <= stopSeed : rawPrice >= stopSeed) return null;
  if (!(entryPrice > 0)) return null;
  let stop = stopSeed;
  if (direction === 'LONG') {
    if (entryPrice <= stop) return null;
    const riskPct = ((entryPrice - stop) / entryPrice) * 100;
    if (riskPct > params.stopPctMax + 1e-6) {
      stop = entryPrice * (1 - params.stopPctMax / 100);
    } else if (riskPct < params.stopPctMin - 1e-6) {
      stop = entryPrice * (1 - params.stopPctMin / 100);
    }
  } else {
    if (entryPrice >= stop) return null;
    const riskPct = ((stop - entryPrice) / entryPrice) * 100;
    if (riskPct > params.stopPctMax + 1e-6) {
      stop = entryPrice * (1 + params.stopPctMax / 100);
    } else if (riskPct < params.stopPctMin - 1e-6) {
      stop = entryPrice * (1 + params.stopPctMin / 100);
    }
  }
  const riskPerUnit = Math.abs(entryPrice - stop);
  if (!(riskPerUnit > 0)) return null;
  return { stop, riskPerUnit };
}

// trim must update remainingQty, trimmed and the new stop before returning.
export function processDailyOrders(
  pos: Pick<Position, 'direction' | 'entryPrice' | 'stopPrice' | 'trimmed' | 'initialRiskPerUnit' | 'remainingQty'>,
  bar: EngineBar, params: EngineParams,
  trim: (price: number) => void, close: (price: number) => void,
) {
  const long = pos.direction === 'LONG';
  const target = pos.entryPrice + (long ? 1 : -1) * params.trimAtR * pos.initialRiskPerUnit;
  const atTarget = (price: number) => long ? price >= target : price <= target;
  const atStop = (price: number) => long ? price <= pos.stopPrice : price >= pos.stopPrice;
  const adverse = long ? bar.low : bar.high;

  // The open is known. Only the relative order of later extremes is ambiguous.
  if (atStop(bar.open)) {
    close(bar.open);
  } else if (!pos.trimmed && atTarget(bar.open) && params.trimPct > 0) {
    trim(bar.open);
    if (pos.remainingQty > 0 && atStop(adverse)) {
      close(pos.stopPrice);
    }
  } else if (atStop(adverse)) {
    close(pos.stopPrice);
  } else if (!pos.trimmed && atTarget(long ? bar.high : bar.low)) {
    trim(target);
    // If even the close crossed the new stop, the reversal after the trim is certain.
    if (pos.remainingQty > 0 && pos.trimmed && atStop(bar.close)) {
      close(pos.stopPrice);
    }
  }
}

function simulate(
  bars: EngineBar[],
  params: EngineParams,
  initialCapital: number,
  options: EngineOptions,
  scriptedSignals: ScriptedEntrySignal[] | null,
): EngineResult {
  const executionMode: ExecutionMode = options.executionMode ?? 'next_open';
  const costs: EngineCosts = { ...DEFAULT_ENGINE_COSTS, ...(options.costs ?? {}) };
  const warnings: string[] = [];

  const n = bars.length;
  const requiredBars = Math.max(params.emaSlow + 1, 21, 20);
  if (n < requiredBars) {
    warnings.push(
      `行情数据不足：至少需要 ${requiredBars} 个交易日（当前 ${n} 个）`,
    );
    return createEmptyResult(initialCapital, costs, executionMode, warnings);
  }

  let startIdx = 0;
  if (options.tradeStartDate) {
    const found = bars.findIndex(
      (b: EngineBar) => b.tradeDate >= options.tradeStartDate!,
    );
    if (found < 0) {
      warnings.push('所选的开始日期晚于全部行情数据');
      return createEmptyResult(initialCapital, costs, executionMode, warnings);
    }
    startIdx = found;
  }
  let endIdx = n - 1;
  if (options.tradeEndDate) {
    let last = -1;
    for (let i = n - 1; i >= 0; i -= 1) {
      if (bars[i].tradeDate <= options.tradeEndDate!) {
        last = i;
        break;
      }
    }
    if (last < 0) {
      warnings.push('所选的结束日期早于全部行情数据');
      return createEmptyResult(initialCapital, costs, executionMode, warnings);
    }
    endIdx = last;
  }
  if (endIdx - startIdx < 1) {
    warnings.push('所选区间内交易日不足，无法运行回测');
    return createEmptyResult(initialCapital, costs, executionMode, warnings);
  }
  if (startIdx === 0) {
    const minWarmup = Math.max(params.emaSlow, 21);
    warnings.push(
      `缺少预热数据：指标需要至少 ${minWarmup} 个交易日的历史数据，当前从区间内的第一个交易日开始计算`,
    );
  } else if (startIdx < params.emaSlow) {
    warnings.push(
      `预热数据不足 ${params.emaSlow} 个交易日（当前 ${startIdx} 个），早期指标可能失真`,
    );
  }

  const { emaFast, inspect } = createSignalScanner(bars, params);

  const scriptedByDate = new Map<string, ScriptedEntrySignal>();
  if (scriptedSignals) {
    for (const signal of scriptedSignals) {
      scriptedByDate.set(signal.date, signal);
    }
  }

  const slipFactor =
    Math.max(0, costs.slippagePct + costs.spreadPct / 2) / 100;
  const adjustPrice = (raw: number, side: 'buy' | 'sell'): number =>
    raw * (side === 'buy' ? 1 + slipFactor : 1 - slipFactor);
  const commissionOf = (notional: number): number =>
    costs.commissionPerOrder + (notional * costs.commissionPct) / 100;
  const slippageOf = (raw: number, filled: number, qty: number): number =>
    Math.abs(filled - raw) * qty;

  const trades: EngineTrade[] = [];
  const equityCurve: EngineEquityPoint[] = [];
  let realizedEquity = initialCapital;
  let position: Position | null = null;
  let pendingEntry: PendingEntry | null = null;
  let pendingExit: PendingExit | null = null;
  let totalCommission = 0;
  let totalSlippage = 0;
  let totalBorrowCost = 0;
  let exposureSum = 0;
  let fullPrecisionNet = 0;
  let fullPrecisionGross = 0;
  let daysInMarket = 0;
  const pushTrade = (
    pos: Position,
    remainingGross: number,
    exitPrice: number,
    exitDate: string,
    exitReason: string,
  ): void => {
    const totalGross = pos.realizedGross + remainingGross;
    const costsOnTrade = pos.commission + pos.borrowCost;
    const netPnl = totalGross - costsOnTrade;
    const grossPnl = totalGross + pos.slippageCost;
    fullPrecisionNet += netPnl;
    fullPrecisionGross += grossPnl;
    const weightedExitPrice =
      pos.originalQty > 0
        ? (pos.trimQty * pos.trimPrice +
            pos.remainingQty * exitPrice) /
          pos.originalQty
        : exitPrice;
    const costBasis = pos.originalQty * pos.entryPrice;
    const returnPct = costBasis > 0 ? (netPnl / costBasis) * 100 : 0;
    const riskDollars = pos.originalQty * pos.initialRiskPerUnit;
    const rMultiple = riskDollars > 0 ? netPnl / riskDollars : 0;
    trades.push({
      entryDate: pos.entryDate,
      exitDate,
      entryPrice: round(pos.entryPrice, 4),
      exitPrice: round(weightedExitPrice, 4),
      direction: pos.direction,
      quantity: round(pos.originalQty, 4),
      pnl: round(netPnl, 2),
      grossPnl: round(grossPnl, 2),
      commission: round(pos.commission, 2),
      slippageCost: round(pos.slippageCost, 2),
      borrowCost: round(pos.borrowCost, 2),
      returnPct: round(returnPct, 2),
      rMultiple: round(rMultiple, 2),
      exitReason,
      holdingDays: Math.round(dayDiff(pos.entryDate, exitDate)),
      trimQty: round(pos.trimQty, 4),
      trimPrice: round(pos.trimPrice, 4),
      trimDate: pos.trimDate,
      trimPnl: round(pos.trimPnl, 2),
    });
    position = null;
  };

  const enterPosition = (
    direction: 'LONG' | 'SHORT',
    signalDate: string,
    stopSeed: number,
    rawPrice: number,
    execDate: string,
  ): void => {
    const side: 'buy' | 'sell' = direction === 'LONG' ? 'buy' : 'sell';
    const entryPrice = adjustPrice(rawPrice, side);
    const terms = entryTerms(direction, stopSeed, rawPrice, entryPrice, params);
    if (!terms) return;
    const { stop, riskPerUnit } = terms;
    const equity = realizedEquity;
    const riskDollars = equity * (params.riskPerTrade / 100);
    const qtyByRisk = riskDollars / riskPerUnit;
    const qtyByExposure = (equity * (params.maxExposure / 100)) / entryPrice;
    const qty = Math.min(qtyByRisk, qtyByExposure);
    if (!(qty > 0)) return;
    const commission = commissionOf(qty * entryPrice);
    const slip = slippageOf(rawPrice, entryPrice, qty);
    realizedEquity -= commission;
    totalCommission += commission;
    totalSlippage += slip;
    position = {
      direction,
      entryDate: execDate,
      entryPrice,
      originalQty: qty,
      remainingQty: qty,
      initialRiskPerUnit: riskPerUnit,
      stopPrice: stop,
      trimmed: false,
      trimQty: 0,
      trimPrice: 0,
      trimDate: null,
      trimPnl: 0,
      realizedGross: 0,
      commission,
      slippageCost: slip,
      borrowCost: 0,
    };
    void signalDate;
  };

  const closePosition = (
    pos: Position,
    rawPrice: number,
    exitDate: string,
    reason: string,
  ): void => {
    const side: 'buy' | 'sell' = pos.direction === 'LONG' ? 'sell' : 'buy';
    const sign = pos.direction === 'LONG' ? 1 : -1;
    const execPrice = adjustPrice(rawPrice, side);
    const commission = commissionOf(pos.remainingQty * execPrice);
    const slip = slippageOf(rawPrice, execPrice, pos.remainingQty);
    const gross = pos.remainingQty * (execPrice - pos.entryPrice) * sign;
    realizedEquity += gross - commission;
    totalCommission += commission;
    totalSlippage += slip;
    pos.commission += commission;
    pos.slippageCost += slip;
    pushTrade(pos, gross, execPrice, exitDate, reason);
  };

  const trimPosition = (
    pos: Position,
    rawPrice: number,
    tradeDate: string,
  ): void => {
    const trimQty = Math.min(
      pos.remainingQty,
      (pos.originalQty * params.trimPct) / 100,
    );
    if (!(trimQty > 0)) return;
    const side: 'buy' | 'sell' = pos.direction === 'LONG' ? 'sell' : 'buy';
    const sign = pos.direction === 'LONG' ? 1 : -1;
    const execPrice = adjustPrice(rawPrice, side);
    const gross = trimQty * (execPrice - pos.entryPrice) * sign;
    const commission = commissionOf(trimQty * execPrice);
    const slip = slippageOf(rawPrice, execPrice, trimQty);
    realizedEquity += gross - commission;
    totalCommission += commission;
    totalSlippage += slip;
    pos.realizedGross += gross;
    pos.commission += commission;
    pos.slippageCost += slip;
    pos.trimmed = true;
    pos.trimQty = trimQty;
    pos.trimPrice = execPrice;
    pos.trimDate = tradeDate;
    pos.trimPnl = gross - commission;
    pos.remainingQty -= trimQty;
    if (pos.remainingQty <= 1e-9) {
      pos.remainingQty = 0;
      pushTrade(pos, 0, execPrice, tradeDate, 'trim_take_profit');
      return;
    }
    if (pos.direction === 'LONG') {
      pos.stopPrice = Math.max(pos.stopPrice, pos.entryPrice);
    } else {
      pos.stopPrice = Math.min(pos.stopPrice, pos.entryPrice);
    }
  };

  const evaluateSignal = (i: number) => {
    if (!scriptedSignals) return inspect(i)?.signal ?? null;
    if (i + 1 < Math.max(params.emaFast, params.emaMid, params.emaSlow)) return null;
    const date = bars[i].tradeDate;
    const scripted = scriptedByDate.get(date);
    scriptedByDate.delete(date);
    return scripted ?? null;
  };

  for (let i = startIdx; i <= endIdx; i += 1) {
    const bar = bars[i];
    const fast = emaFast[i];
    const emaReady = !Number.isNaN(fast);

    // Carry the previous close's short quantity over the actual calendar interval.
    if (position !== null && position.direction === 'SHORT' && i > 0 && costs.borrowRateAnnualPct > 0) {
      const previous = bars[i - 1];
      const days = dayDiff(previous.tradeDate, bar.tradeDate);
      const fee = position.remainingQty * previous.close * costs.borrowRateAnnualPct / 100 * days / 365;
      realizedEquity -= fee;
      position.borrowCost += fee;
      totalBorrowCost += fee;
    }

    if (position !== null && pendingExit !== null) {
      const exit: PendingExit = pendingExit;
      pendingExit = null;
      closePosition(position, bar.open, bar.tradeDate, exit.reason);
    }

    if (position === null && pendingEntry !== null) {
      const entry: PendingEntry = pendingEntry;
      pendingEntry = null;
      enterPosition(
        entry.direction,
        entry.signalDate,
        entry.stopPrice,
        bar.open,
        bar.tradeDate,
      );
    }

    if (position !== null) {
      const pos: Position = position;
      processDailyOrders(pos, bar, params,
        price => trimPosition(pos, price, bar.tradeDate),
        price => closePosition(pos, price, bar.tradeDate, 'stop_loss'),
      );
    }

    if (position !== null && emaReady) {
      const pos: Position = position;
      const trailingTriggered =
        pos.direction === 'LONG' ? bar.close < fast : bar.close > fast;
      if (trailingTriggered) {
        if (executionMode === 'same_close') {
          closePosition(pos, bar.close, bar.tradeDate, 'trailing_stop');
        } else {
          pendingExit = { reason: 'trailing_stop' };
        }
      }
    }

    if (position === null && pendingEntry === null) {
      const signal = evaluateSignal(i);
      if (signal !== null) {
        if (executionMode === 'same_close') {
          enterPosition(
            signal.direction,
            bar.tradeDate,
            signal.stopPrice,
            bar.close,
            bar.tradeDate,
          );
        } else if (i < endIdx) {
          pendingEntry = {
            direction: signal.direction,
            stopPrice: signal.stopPrice,
            signalDate: bar.tradeDate,
          };
        }
      }
    }

    let markEquity = realizedEquity;
    if (position !== null) {
      const pos: Position = position;
      const sign = pos.direction === 'LONG' ? 1 : -1;
      markEquity += pos.remainingQty * (bar.close - pos.entryPrice) * sign;
      daysInMarket += 1;
      exposureSum +=
        markEquity > 0 ? ((pos.remainingQty * bar.close) / markEquity) * 100 : 0;
    }
    equityCurve.push({
      date: bar.tradeDate,
      equity: round(markEquity, 2),
      drawdown: 0,
    });
  }

  if (position !== null) {
    const pos: Position = position;
    closePosition(pos, bars[endIdx].close, bars[endIdx].tradeDate, 'end_of_data');
    equityCurve[equityCurve.length - 1].equity = round(realizedEquity, 2);
  }

  const finalEquity = round(realizedEquity, 2);
  const sumTradePnlRaw = fullPrecisionNet;
  const sumGrossPnlRaw = fullPrecisionGross;
  const difference = round(realizedEquity - (initialCapital + fullPrecisionNet), 2);

  let peak = initialCapital;
  let maxDrawdown = 0;
  let peakDate = equityCurve.length > 0 ? equityCurve[0].date : '';
  let drawdownStartDate: string | null = null;
  let maxDrawdownDuration = 0;
  for (const point of equityCurve) {
    if (point.equity >= peak) {
      if (drawdownStartDate !== null) {
        const duration = dayDiff(drawdownStartDate, point.date);
        if (duration > maxDrawdownDuration) maxDrawdownDuration = duration;
      }
      peak = point.equity;
      peakDate = point.date;
      drawdownStartDate = null;
    } else {
      if (drawdownStartDate === null) drawdownStartDate = peakDate;
    }
    const dd = peak > 0 ? ((peak - point.equity) / peak) * 100 : 0;
    point.drawdown = round(dd, 2);
    if (dd > maxDrawdown) maxDrawdown = dd;
  }
  if (drawdownStartDate !== null && equityCurve.length > 0) {
    const duration = dayDiff(
      drawdownStartDate,
      equityCurve[equityCurve.length - 1].date,
    );
    if (duration > maxDrawdownDuration) maxDrawdownDuration = duration;
  }

  const dailyReturns: number[] = [];
  for (let i = 1; i < equityCurve.length; i += 1) {
    const prev = equityCurve[i - 1].equity;
    if (prev > 0) dailyReturns.push(equityCurve[i].equity / prev - 1);
  }
  const rfDaily = costs.riskFreeRatePct / 100 / 252;
  const meanExcess =
    dailyReturns.length > 0
      ? dailyReturns.reduce((acc: number, r: number) => acc + (r - rfDaily), 0) /
        dailyReturns.length
      : 0;
  let sharpeRatio: MetricValue = null;
  let annualizedVolatilityPct: number | null = null;
  let sortinoRatio: MetricValue = null;
  if (dailyReturns.length > 1) {
    const variance =
      dailyReturns.reduce(
        (acc: number, r: number) => acc + (r - rfDaily - meanExcess) ** 2,
        0,
      ) /
      (dailyReturns.length - 1);
    const std = Math.sqrt(variance);
    annualizedVolatilityPct = std * Math.sqrt(252) * 100;
    if (std > 0) sharpeRatio = (meanExcess / std) * Math.sqrt(252);
    const downsideValues = dailyReturns
      .map((r: number) => r - rfDaily)
      .filter((r: number) => r < 0);
    if (downsideValues.length > 0) {
      const downsideVariance =
        downsideValues.reduce((acc: number, r: number) => acc + r ** 2, 0) /
        dailyReturns.length;
      const downsideDeviation = Math.sqrt(downsideVariance);
      if (downsideDeviation > 0) {
        sortinoRatio = (meanExcess / downsideDeviation) * Math.sqrt(252);
      }
    }
  }

  const totalReturnPct =
    initialCapital > 0 ? ((finalEquity - initialCapital) / initialCapital) * 100 : 0;
  let cagrPct: number | null = null;
  let calmarRatio: MetricValue = null;
  if (equityCurve.length > 1 && initialCapital > 0 && finalEquity > 0) {
    const years = dayDiff(equityCurve[0].date, equityCurve[equityCurve.length - 1].date) / 365.25;
    if (years > 0) {
      cagrPct = ((finalEquity / initialCapital) ** (1 / years) - 1) * 100;
      if (maxDrawdown > 0) calmarRatio = cagrPct / maxDrawdown;
    }
  }

  const monthlyLastEquity = new Map<string, number>();
  const annualLastEquity = new Map<string, number>();
  for (const point of equityCurve) {
    monthlyLastEquity.set(point.date.slice(0, 7), point.equity);
    annualLastEquity.set(point.date.slice(0, 4), point.equity);
  }
  const monthlyReturns: { month: string; returnPct: number }[] = [];
  let prevEquity = initialCapital;
  for (const [month, equity] of monthlyLastEquity) {
    monthlyReturns.push({
      month,
      returnPct: prevEquity > 0 ? round((equity / prevEquity - 1) * 100, 2) : 0,
    });
    prevEquity = equity;
  }
  const annualReturns: { year: string; returnPct: number }[] = [];
  prevEquity = initialCapital;
  for (const [year, equity] of annualLastEquity) {
    annualReturns.push({
      year,
      returnPct: prevEquity > 0 ? round((equity / prevEquity - 1) * 100, 2) : 0,
    });
    prevEquity = equity;
  }
  const avgMonthlyReturnPct =
    monthlyReturns.length > 0
      ? roundNumber(
          monthlyReturns.reduce((acc: number, m) => acc + m.returnPct, 0) /
            monthlyReturns.length,
          2,
        )
      : null;

  const wins = trades.filter((t: EngineTrade) => t.pnl > 0);
  const losses = trades.filter((t: EngineTrade) => t.pnl < 0);
  const breakEven = trades.filter((t: EngineTrade) => t.pnl === 0);
  const winRate = trades.length > 0 ? (wins.length / trades.length) * 100 : 0;
  const avgWinPct =
    wins.length > 0
      ? wins.reduce((acc: number, t: EngineTrade) => acc + t.returnPct, 0) / wins.length
      : 0;
  const avgLossPct =
    losses.length > 0
      ? losses.reduce((acc: number, t: EngineTrade) => acc + t.returnPct, 0) / losses.length
      : 0;
  const avgWinDollar =
    wins.length > 0
      ? wins.reduce((acc: number, t: EngineTrade) => acc + t.pnl, 0) / wins.length
      : 0;
  const avgLossDollar =
    losses.length > 0
      ? losses.reduce((acc: number, t: EngineTrade) => acc + t.pnl, 0) / losses.length
      : 0;
  const grossWinSum = wins.reduce((acc: number, t: EngineTrade) => acc + t.pnl, 0);
  const grossLossSum = Math.abs(
    losses.reduce((acc: number, t: EngineTrade) => acc + t.pnl, 0),
  );
  let profitFactor: MetricValue;
  if (trades.length === 0) {
    profitFactor = null;
  } else if (grossLossSum === 0) {
    profitFactor = grossWinSum > 0 ? 'Infinity' : null;
  } else {
    profitFactor = grossWinSum / grossLossSum;
  }
  const avgRMultiple =
    trades.length > 0
      ? trades.reduce((acc: number, t: EngineTrade) => acc + t.rMultiple, 0) / trades.length
      : 0;
  const avgHoldingPeriodDays =
    trades.length > 0
      ? trades.reduce((acc: number, t: EngineTrade) => acc + t.holdingDays, 0) / trades.length
      : 0;
  let maxConsecutiveLosses = 0;
  let currentLosses = 0;
  for (const t of trades) {
    if (t.pnl < 0) {
      currentLosses += 1;
      if (currentLosses > maxConsecutiveLosses) maxConsecutiveLosses = currentLosses;
    } else {
      currentLosses = 0;
    }
  }
  const largestWinningTrade =
    wins.length > 0 ? Math.max(...wins.map((t: EngineTrade) => t.pnl)) : 0;
  const largestLosingTrade =
    losses.length > 0 ? Math.min(...losses.map((t: EngineTrade) => t.pnl)) : 0;
  const totalTradingDays = equityCurve.length;
  const grossProfit = round(sumGrossPnlRaw, 2);
  const netProfit = round(finalEquity - initialCapital, 2);
  const totalCosts = round(
    totalCommission + totalSlippage + totalBorrowCost,
    2,
  );

  const metrics: PerformanceMetrics = {
    totalReturnPct: round(totalReturnPct, 2),
    cagrPct: roundNumber(cagrPct, 2),
    avgMonthlyReturnPct,
    monthlyReturns,
    annualReturns,
    grossReturnPct: round(
      initialCapital > 0 ? (sumGrossPnlRaw / initialCapital) * 100 : 0,
      2,
    ),
    netReturnPct: round(totalReturnPct, 2),
    sharpeRatio: roundMetric(sharpeRatio, 4),
    sortinoRatio: roundMetric(sortinoRatio, 4),
    calmarRatio: roundMetric(calmarRatio, 4),
    maxDrawdownPct: round(maxDrawdown, 2),
    maxDrawdownDurationDays: round(maxDrawdownDuration, 0),
    annualizedVolatilityPct: roundNumber(annualizedVolatilityPct, 2),
    maxConsecutiveLosses,
    totalTrades: trades.length,
    winningTrades: wins.length,
    losingTrades: losses.length,
    breakEvenTrades: breakEven.length,
    winRate: round(winRate, 2),
    avgWinPct: round(avgWinPct, 2),
    avgLossPct: round(avgLossPct, 2),
    avgWinDollar: round(avgWinDollar, 2),
    avgLossDollar: round(avgLossDollar, 2),
    avgRMultiple: round(avgRMultiple, 2),
    expectedValuePerTrade: round(
      trades.length > 0 ? fullPrecisionNet / trades.length : 0,
      2,
    ),
    expectancyR: round(avgRMultiple, 2),
    profitFactor:
      typeof profitFactor === 'number' ? round(profitFactor, 2) : profitFactor,
    avgHoldingPeriodDays: round(avgHoldingPeriodDays, 2),
    largestWinningTrade: round(largestWinningTrade, 2),
    largestLosingTrade: round(largestLosingTrade, 2),
    capitalExposurePct:
      totalTradingDays > 0 ? round(exposureSum / totalTradingDays, 2) : 0,
    timeInMarketPct:
      totalTradingDays > 0 ? round((daysInMarket / totalTradingDays) * 100, 2) : 0,
    grossProfit,
    netProfit,
    totalCommission: round(totalCommission, 2),
    totalSlippage: round(totalSlippage, 2),
    totalBorrowCost: round(totalBorrowCost, 2),
    totalCosts,
  };

  return {
    finalEquity,
    totalReturnPct: round(totalReturnPct, 2),
    winRate: round(winRate, 2),
    avgWinPct: round(avgWinPct, 2),
    avgLossPct: round(avgLossPct, 2),
    profitFactor: metrics.profitFactor,
    sharpeRatio: metrics.sharpeRatio,
    maxDrawdownPct: round(maxDrawdown, 2),
    totalTrades: trades.length,
    equityCurve,
    trades,
    metrics,
    accounting: {
      initialCapital,
      finalEquity,
      sumTradePnl: round(sumTradePnlRaw, 2),
      difference,
      reconciled: Math.abs(difference) <= 0.01,
    },
    warnings,
    executionMode,
    costs,
  };
}

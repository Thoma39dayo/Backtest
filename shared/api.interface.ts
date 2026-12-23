/* 前后端共享的类型与固定取值 */

// ===== 固定取值 =====
export const TRADE_DIRECTIONS = ['LONG', 'SHORT'] as const;
export type TradeDirection = (typeof TRADE_DIRECTIONS)[number];
export const isTradeDirection = (v: string): v is TradeDirection =>
  (TRADE_DIRECTIONS as readonly string[]).includes(v);
export const TRADE_DIRECTION_LABELS: Record<TradeDirection, string> = {
  LONG: '做多',
  SHORT: '做空',
};

export const EXIT_REASONS = [
  'stop_loss',
  'trailing_stop',
  'trim_take_profit',
  'end_of_data',
] as const;
export type ExitReason = (typeof EXIT_REASONS)[number];
export const EXIT_REASON_LABELS: Record<ExitReason, string> = {
  stop_loss: '止损',
  trailing_stop: '移动止损',
  trim_take_profit: '减仓止盈',
  end_of_data: '数据结束',
};

export const BACKTEST_STATUSES = ['completed', 'failed'] as const;
export type BacktestStatus = (typeof BACKTEST_STATUSES)[number];

// ===== 策略 =====
export interface StrategyExtraParams {
  anchorLookback?: number;
  emaConvergePct?: number;
  volumeSpikeRatio?: number;
}

export interface Strategy {
  id: string;
  name: string;
  description: string | null;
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
  isDefault: boolean;
  params: StrategyExtraParams;
  createdAt: string;
  updatedAt: string;
}

export interface CreateStrategyRequest {
  name: string;
  description?: string;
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
  params?: StrategyExtraParams;
}

export interface UpdateStrategyRequest extends Partial<CreateStrategyRequest> {}

export interface StrategyListResponse {
  items: Strategy[];
}

// ===== 行情数据 =====
export interface PriceBar {
  tradeDate: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface SymbolSummary {
  symbol: string;
  barCount: number;
  startDate: string;
  endDate: string;
  lastClose: number;
}

export interface SymbolListResponse {
  items: SymbolSummary[];
}

export interface ImportPriceDataRequest {
  symbol: string;
  rows: PriceBar[];
}

export interface ImportPriceDataResponse {
  symbol: string;
  inserted: number;
  total: number;
}

// ===== 回测 =====
export interface EquityPoint {
  date: string;
  equity: number;
  drawdown: number;
}

export interface BacktestTrade {
  id: string;
  entryDate: string;
  exitDate: string;
  entryPrice: number;
  exitPrice: number;
  direction: TradeDirection;
  quantity: number;
  pnl: number;
  returnPct: number;
  rMultiple: number;
  exitReason: string;
}

export interface BacktestParamsSnapshot {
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

export interface BacktestRunSummary {
  id: string;
  strategyId: string;
  strategyName: string;
  symbol: string;
  startDate: string;
  endDate: string;
  initialCapital: number;
  finalEquity: number;
  totalReturnPct: number;
  winRate: number;
  avgWinPct: number;
  avgLossPct: number;
  profitFactor: number;
  sharpeRatio: number;
  maxDrawdownPct: number;
  totalTrades: number;
  status: string;
  createdAt: string;
}

export interface BacktestRunDetail extends BacktestRunSummary {
  errorMessage: string | null;
  equityCurve: EquityPoint[];
  paramsSnapshot: BacktestParamsSnapshot;
  trades: BacktestTrade[];
}

export interface BacktestListResponse {
  items: BacktestRunSummary[];
}

export interface CreateBacktestRequest {
  strategyId: string;
  symbol: string;
  startDate: string;
  endDate: string;
  initialCapital?: number;
}

// ===== 回归测试 =====
export interface RegressionResultItem {
  id: string;
  windowStart: string;
  windowEnd: string;
  backtestRunId: string | null;
  totalReturnPct: number;
  winRate: number;
  sharpeRatio: number;
  maxDrawdownPct: number;
  totalTrades: number;
}

export interface RegressionRunSummary {
  id: string;
  strategyId: string;
  strategyName: string;
  symbol: string;
  windowDays: number;
  stepDays: number;
  status: string;
  createdAt: string;
  resultCount: number;
}

export interface RegressionRunDetail extends RegressionRunSummary {
  errorMessage: string | null;
  results: RegressionResultItem[];
}

export interface RegressionListResponse {
  items: RegressionRunSummary[];
}

export interface CreateRegressionRequest {
  strategyId: string;
  symbol: string;
  windowDays: number;
  stepDays: number;
  initialCapital?: number;
}

// ===== Martin Luk 默认策略参数 =====
export const MARTIN_LUK_DEFAULT = {
  emaFast: 9,
  emaMid: 21,
  emaSlow: 50,
  riskPerTrade: 0.5,
  maxExposure: 35,
  adrMin: 5,
  gainMin1m: 30,
  stopPctMin: 1,
  stopPctMax: 4,
  trimAtR: 3,
  trimPct: 15,
  allowShort: true,
  params: {
    anchorLookback: 20,
    emaConvergePct: 1.5,
    volumeSpikeRatio: 1.5,
  },
} as const;

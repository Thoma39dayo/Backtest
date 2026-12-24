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

// ===== 版本 / 执行模型 / 成本 =====
export const LEGACY_ENGINE_VERSION = '1.0';
export const CURRENT_ENGINE_VERSION = '2.1';
export const STRATEGY_VERSION = '1.0';

export const EXECUTION_MODES = ['next_open', 'same_close'] as const;
export type ExecutionMode = (typeof EXECUTION_MODES)[number];
export const isExecutionMode = (v: string): v is ExecutionMode =>
  (EXECUTION_MODES as readonly string[]).includes(v);
export const EXECUTION_MODE_LABELS: Record<ExecutionMode, string> = {
  next_open: '次日开盘成交',
  same_close: '当日收盘成交（含前视偏差，仅研究对照）',
};
export const EXECUTION_MODE_HINTS: Record<ExecutionMode, string> = {
  next_open: 'T 日收盘生成信号，T+1 开盘成交，含跳空与止损失效判断',
  same_close: 'T 日收盘生成信号并在同一收盘成交，存在前视偏差风险，仅供历史对照',
};

export interface EngineCostAssumptions {
  commissionPerOrder: number;
  commissionPct: number;
  slippagePct: number;
  spreadPct: number;
  borrowRateAnnualPct: number;
  riskFreeRatePct: number;
}

export const DEFAULT_COST_ASSUMPTIONS: EngineCostAssumptions = {
  commissionPerOrder: 0,
  commissionPct: 0,
  slippagePct: 0.05,
  spreadPct: 0,
  borrowRateAnnualPct: 0,
  riskFreeRatePct: 0,
};

export const ZERO_COST_ASSUMPTIONS: EngineCostAssumptions = {
  commissionPerOrder: 0,
  commissionPct: 0,
  slippagePct: 0,
  spreadPct: 0,
  borrowRateAnnualPct: 0,
  riskFreeRatePct: 0,
};

export interface ExecutionAssumptions {
  mode: ExecutionMode;
  fillsAt: string;
  stopAndTrimSameBar: string;
  gapRule: string;
  entryStopRule: string;
  finalBarRule: string;
  costModel: string;
  warmupBars: number;
}

export type MetricValue = number | 'Infinity' | null;

export interface MonthlyReturn {
  month: string;
  returnPct: number;
}

export interface AnnualReturn {
  year: string;
  returnPct: number;
}

export interface PerformanceMetrics {
  totalReturnPct: number;
  cagrPct: number | null;
  avgMonthlyReturnPct: number | null;
  monthlyReturns: MonthlyReturn[];
  annualReturns: AnnualReturn[];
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
  version: string;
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

export interface StoredPriceBar extends PriceBar {
  adjustedClose: number | null;
  splitFactor: number;
  dividend: number;
  dataSource: string;
  adjustmentMethod: string;
}

export interface SymbolSummary {
  symbol: string;
  barCount: number;
  startDate: string;
  endDate: string;
  lastClose: number;
  dataSource: string;
  adjustmentMethod: string;
  isSynthetic: boolean;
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
  invalid: number;
  total: number;
}

export const SYNTHETIC_SYMBOLS: readonly string[] = ['DEMO', 'DEMO-DOWN'];
export const SYNTHETIC_DATA_SOURCE = 'SYNTHETIC';
export const SYNTHETIC_LABEL = 'Synthetic Data — For Functional Testing Only';

export const ADJUSTMENT_METHOD_LABELS: Record<string, string> = {
  mixed: '混合口径，请重新下载',
  raw: '不复权',
  split_adjusted: '拆股复权',
  total_return: '总回报复权（含分红再投资）',
};

// ===== 实时行情数据接入 =====
export const MARKET_DATA_PROVIDER_IDS = [
  'auto',
  'yahoo',
  'alpha_vantage',
  'polygon',
  'eodhd',
] as const;
export type MarketDataProviderId = (typeof MARKET_DATA_PROVIDER_IDS)[number];

export interface MarketDataProviderInfo {
  id: string;
  label: string;
  requiresKey: boolean;
  configured: boolean;
  envVar: string;
  note: string;
}

export interface MarketDataProviderListResponse {
  items: MarketDataProviderInfo[];
  defaultProvider: string;
  universe: string[];
  benchmarkSymbols: string[];
}

export interface DownloadMarketDataRequest {
  symbol: string;
  startDate?: string;
  endDate?: string;
  provider?: string;
  incremental?: boolean;
}

export interface DownloadMarketDataResponse {
  symbol: string;
  provider: string;
  inserted: number;
  updated: number;
  total: number;
  firstDate: string;
  lastDate: string;
  checksum: string;
  adjustmentMethod: string;
  invalidRows: number;
  warnings: string[];
}

export interface BatchDownloadRequest {
  symbols: string[];
  startDate?: string;
  endDate?: string;
  provider?: string;
  incremental?: boolean;
}

export interface BatchDownloadError {
  symbol: string;
  message: string;
}

export interface BatchDownloadResponse {
  results: DownloadMarketDataResponse[];
  errors: BatchDownloadError[];
}

export interface CompletenessReport {
  symbol: string;
  dataSource: string;
  adjustmentMethod: string;
  isSynthetic: boolean;
  rowCount: number;
  firstDate: string;
  lastDate: string;
  expectedTradingDays: number;
  missingDates: string[];
  missingCount: number;
  invalidOhlc: number;
  duplicateDates: number;
  warnings: string[];
}

export interface SymbolSearchItem {
  symbol: string;
  name: string;
  exchange: string;
  source: string;
}

export interface SymbolSearchResponse {
  items: SymbolSearchItem[];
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

export interface BacktestAccounting {
  sumTradePnl: number;
  difference: number;
  reconciled: boolean;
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
  profitFactor: MetricValue;
  sharpeRatio: MetricValue;
  maxDrawdownPct: number;
  totalTrades: number;
  status: string;
  engineVersion: string;
  strategyVersion: string;
  executionMode: ExecutionMode;
  createdAt: string;
}

export interface BacktestRunDetail extends BacktestRunSummary {
  errorMessage: string | null;
  equityCurve: EquityPoint[];
  paramsSnapshot: BacktestParamsSnapshot;
  trades: BacktestTrade[];
  metrics: PerformanceMetrics | null;
  costAssumptions: EngineCostAssumptions | null;
  executionAssumptions: ExecutionAssumptions | null;
  dataSource: string;
  adjustmentMethod: string;
  datasetChecksum: string;
  warmupBars: number;
  warnings: string[];
  grossProfit: number;
  netProfit: number;
  totalCommission: number;
  totalSlippage: number;
  totalBorrowCost: number;
  totalCosts: number;
  grossReturnPct: number;
  netReturnPct: number;
  accounting: BacktestAccounting | null;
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
  executionMode?: ExecutionMode;
  costs?: Partial<EngineCostAssumptions>;
}

// ===== 多标的基准对比 =====
export interface CompareBenchmarksRequest {
  strategyId: string;
  symbols: string[];
  startDate: string;
  endDate: string;
  initialCapital?: number;
  executionMode?: ExecutionMode;
  costs?: Partial<EngineCostAssumptions>;
  persistRuns?: boolean;
}

export interface ComparisonRow {
  symbol: string;
  startDate: string;
  endDate: string;
  strategyReturnPct: number;
  buyHoldReturnPct: number;
  spyReturnPct: number | null;
  qqqReturnPct: number | null;
  cagrPct: number | null;
  maxDrawdownPct: number;
  sharpeRatio: MetricValue;
  profitFactor: MetricValue;
  winRate: number;
  avgRMultiple: number;
  totalTrades: number;
  totalCosts: number;
  capitalExposurePct: number;
  timeInMarketPct: number;
  runId: string | null;
  dataSource: string;
  isSynthetic: boolean;
  error: string | null;
}

export interface CompareBenchmarksResponse {
  rows: ComparisonRow[];
  benchmarkStartDate: string | null;
  benchmarkEndDate: string | null;
  missingBenchmarks: string[];
  warnings: string[];
}

// ===== 回归测试 =====
export const REGRESSION_WINDOW_MODES = [
  'rolling',
  'non_overlapping',
  'expanding',
  'walk_forward',
] as const;
export type RegressionWindowMode = (typeof REGRESSION_WINDOW_MODES)[number];
export const REGRESSION_WINDOW_MODE_LABELS: Record<RegressionWindowMode, string> = {
  rolling: '滚动窗口（可重叠）',
  non_overlapping: '非重叠滚动窗口',
  expanding: '扩展窗口',
  walk_forward: '前进分析（样本内/样本外）',
};

export interface RegressionSummary {
  windowCount: number;
  overlapping: boolean;
  avgWindowReturnPct: number;
  medianWindowReturnPct: number;
  compoundedReturnPct: number | null;
  positiveWindowRate: number;
  avgWindowSharpeRatio: MetricValue;
  inSampleAvgReturnPct: number | null;
  outOfSampleAvgReturnPct: number | null;
  note: string;
}

export interface RegressionResultItem {
  id: string;
  windowStart: string;
  windowEnd: string;
  backtestRunId: string | null;
  totalReturnPct: number;
  winRate: number;
  sharpeRatio: MetricValue;
  maxDrawdownPct: number;
  totalTrades: number;
  sample: string;
  avgRMultiple: number;
  profitFactor: MetricValue;
  totalCosts: number;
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
  windowMode: RegressionWindowMode;
  engineVersion: string;
  summary: RegressionSummary | null;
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
  windowMode?: RegressionWindowMode;
  executionMode?: ExecutionMode;
  costs?: Partial<EngineCostAssumptions>;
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

/* eslint-disable */
/** auto generated, do not edit */
import { sql } from 'drizzle-orm';
import { bigint, boolean, date, index, integer, jsonb, numeric, pgTable, text, uniqueIndex, uuid, varchar, customType } from "drizzle-orm/pg-core"

export const customTimestamptz = customType<{
  data: Date;
  driverData: string;
  config: { precision?: number };
}>({
  dataType(config) {
    const precision = typeof config?.precision !== 'undefined'
      ? ` (${config.precision})`
      : '';
    return `timestamptz${precision}`;
  },
  toDriver(value: Date | string | number) {
    if (value == null) return value as any;
    if (typeof value === 'number') return new Date(value).toISOString();
    if (typeof value === 'string') return value;
    if (value instanceof Date) return value.toISOString();
    throw new Error('Invalid timestamp value');
  },
  fromDriver(value: string | Date): Date {
    if (value instanceof Date) return value;
    return new Date(value);
  },
});

export const userProfile = customType<{
  data: string;
  driverData: string;
}>({
  dataType() {
    return 'user_profile';
  },
  toDriver(value: string) {
    return sql`ROW(${value})::user_profile`;
  },
  fromDriver(value: string) {
    const [userId] = value.slice(1, -1).split(',');
    return userId.trim();
  },
});

export type FileAttachment = {
  bucket_id: string;
  file_path: string;
};

export const fileAttachment = customType<{
  data: FileAttachment;
  driverData: string;
}>({
  dataType() {
    return 'file_attachment';
  },
  toDriver(value: FileAttachment) {
    return sql`ROW(${value.bucket_id},${value.file_path})::file_attachment`;
  },
  fromDriver(value: string): FileAttachment {
    const [bucketId, filePath] = value.slice(1, -1).split(',');
    return { bucket_id: bucketId.trim(), file_path: filePath.trim() };
  },
});

export function escapeLiteral(str: string): string {
  return "'" + str.replace(/'/g, "''") + "'";
}

export const userProfileArray = customType<{
  data: string[];
  driverData: string;
}>({
  dataType() {
    return 'user_profile[]';
  },
  toDriver(value: string[]) {
    if (!value || value.length === 0) {
      return sql`'{}'::user_profile[]`;
    }
    const elements = value.map(id => `ROW(${escapeLiteral(id)})::user_profile`).join(',');
    return sql.raw(`ARRAY[${elements}]::user_profile[]`);
  },
  fromDriver(value: string): string[] {
    if (!value || value === '{}') return [];
    const inner = value.slice(1, -1);
    const matches = inner.match(/\([^)]*\)/g) || [];
    return matches.map(m => m.slice(1, -1).split(',')[0].trim());
  },
});

export const fileAttachmentArray = customType<{
  data: FileAttachment[];
  driverData: string;
}>({
  dataType() {
    return 'file_attachment[]';
  },
  toDriver(value: FileAttachment[]) {
    if (!value || value.length === 0) {
      return sql`'{}'::file_attachment[]`;
    }
    const elements = value.map(f =>
      `ROW(${escapeLiteral(f.bucket_id)},${escapeLiteral(f.file_path)})::file_attachment`
    ).join(',');
    return sql.raw(`ARRAY[${elements}]::file_attachment[]`);
  },
  fromDriver(value: string): FileAttachment[] {
    if (!value || value === '{}') return [];
    const inner = value.slice(1, -1);
    const matches = inner.match(/\([^)]*\)/g) || [];
    return matches.map(m => {
      const [bucketId, filePath] = m.slice(1, -1).split(',');
      return { bucket_id: bucketId.trim(), file_path: filePath.trim() };
    });
  },
});

export const marketDataMeta = pgTable("market_data_meta", {
  id: uuid("id").primaryKey().defaultRandom(),
  symbol: varchar("symbol", { length: 32 }).notNull().unique(),
  source: varchar("source", { length: 32 }).notNull(),
  adjustmentMethod: varchar("adjustment_method", { length: 32 }).notNull().default('raw'),
  firstDate: date("first_date"),
  lastDate: date("last_date"),
  barCount: integer("bar_count").notNull().default(0),
  checksum: varchar("checksum", { length: 64 }).notNull(),
  lastDownloadedAt: customTimestamptz("last_downloaded_at", { precision: 3 }),
  lastError: text("last_error"),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  uniqueIndex("market_data_meta_symbol_key").on(table.symbol),
]);

export const regressionResult = pgTable("regression_result", {
  id: uuid("id").primaryKey().defaultRandom(),
  regressionId: uuid("regression_id").notNull(),
  windowStart: date("window_start").notNull(),
  windowEnd: date("window_end").notNull(),
  backtestRunId: uuid("backtest_run_id"),
  totalReturnPct: numeric("total_return_pct").notNull().default('0'),
  winRate: numeric("win_rate").notNull().default('0'),
  sharpeRatio: numeric("sharpe_ratio").notNull().default('0'),
  maxDrawdownPct: numeric("max_drawdown_pct").notNull().default('0'),
  totalTrades: integer("total_trades").notNull().default(0),
  sample: varchar("sample", { length: 16 }).notNull().default('in_sample'),
  avgRMultiple: numeric("avg_r_multiple").notNull().default('0'),
  profitFactor: numeric("profit_factor").notNull().default('0'),
  totalCosts: numeric("total_costs").notNull().default('0'),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_regression_result_regression").on(table.regressionId),
]);

export const regressionRun = pgTable("regression_run", {
  id: uuid("id").primaryKey().defaultRandom(),
  strategyId: uuid("strategy_id").notNull(),
  strategyName: varchar("strategy_name", { length: 100 }).notNull(),
  symbol: varchar("symbol", { length: 32 }).notNull(),
  windowDays: integer("window_days").notNull().default(60),
  stepDays: integer("step_days").notNull().default(20),
  status: varchar("status", { length: 20 }).notNull().default('completed'),
  errorMessage: text("error_message"),
  windowMode: varchar("window_mode", { length: 24 }).notNull().default('rolling'),
  engineVersion: varchar("engine_version", { length: 16 }).notNull().default('1.0'),
  warmupBars: integer("warmup_bars").notNull().default(0),
  /**
   * @type { windowMode: string, inSampleRatio: number }
   */
  config: jsonb("config").notNull().default('{}'),
  /**
   * @type { avgWindowReturnPct: number, compoundedReturnPct: number, windowCount: number }
   */
  summary: jsonb("summary").notNull().default('{}'),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_regression_run_created").on(table.createdAt),
]);

export const backtestTrade = pgTable("backtest_trade", {
  id: uuid("id").primaryKey().defaultRandom(),
  runId: uuid("run_id").notNull(),
  entryDate: date("entry_date").notNull(),
  exitDate: date("exit_date").notNull(),
  entryPrice: numeric("entry_price").notNull(),
  exitPrice: numeric("exit_price").notNull(),
  direction: varchar("direction", { length: 10 }).notNull().default('LONG'),
  quantity: numeric("quantity").notNull().default('0'),
  pnl: numeric("pnl").notNull().default('0'),
  returnPct: numeric("return_pct").notNull().default('0'),
  rMultiple: numeric("r_multiple").notNull().default('0'),
  exitReason: varchar("exit_reason", { length: 50 }).notNull(),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_backtest_trade_run").on(table.runId),
]);

export const backtestRun = pgTable("backtest_run", {
  id: uuid("id").primaryKey().defaultRandom(),
  strategyId: uuid("strategy_id").notNull(),
  strategyName: varchar("strategy_name", { length: 100 }).notNull(),
  symbol: varchar("symbol", { length: 32 }).notNull(),
  startDate: date("start_date").notNull(),
  endDate: date("end_date").notNull(),
  initialCapital: numeric("initial_capital").notNull().default('100000'),
  finalEquity: numeric("final_equity").notNull().default('0'),
  totalReturnPct: numeric("total_return_pct").notNull().default('0'),
  winRate: numeric("win_rate").notNull().default('0'),
  avgWinPct: numeric("avg_win_pct").notNull().default('0'),
  avgLossPct: numeric("avg_loss_pct").notNull().default('0'),
  profitFactor: numeric("profit_factor").notNull().default('0'),
  sharpeRatio: numeric("sharpe_ratio").notNull().default('0'),
  maxDrawdownPct: numeric("max_drawdown_pct").notNull().default('0'),
  totalTrades: integer("total_trades").notNull().default(0),
  status: varchar("status", { length: 20 }).notNull().default('completed'),
  errorMessage: text("error_message"),
  /**
   * @type { date: string, equity: number, drawdown: number }[]
   */
  equityCurve: jsonb("equity_curve").notNull().default('[]'),
  /**
   * @type { emaFast: number, emaMid: number, emaSlow: number, riskPerTrade: number, maxExposure: number, allowShort: boolean }
   */
  paramsSnapshot: jsonb("params_snapshot").notNull().default('{}'),
  engineVersion: varchar("engine_version", { length: 16 }).notNull().default('1.0'),
  strategyVersion: varchar("strategy_version", { length: 16 }).notNull().default('1.0'),
  executionMode: varchar("execution_mode", { length: 20 }).notNull().default('same_close'),
  /**
   * @type { commissionPerOrder: number, commissionPct: number, slippagePct: number, spreadPct: number, borrowRateAnnualPct: number, riskFreeRatePct: number }
   */
  costAssumptions: jsonb("cost_assumptions").notNull().default('{}'),
  /**
   * @type { mode: string, fillsAt: string, sameBarRule: string, gapRule: string }
   */
  executionAssumptions: jsonb("execution_assumptions").notNull().default('{}'),
  /**
   * @type { totalReturnPct: number, cagrPct: number | null, sharpeRatio: number | "Infinity" | null, profitFactor: number | "Infinity" | null }
   */
  metrics: jsonb("metrics").notNull().default('{}'),
  grossProfit: numeric("gross_profit").notNull().default('0'),
  netProfit: numeric("net_profit").notNull().default('0'),
  totalCommission: numeric("total_commission").notNull().default('0'),
  totalSlippage: numeric("total_slippage").notNull().default('0'),
  totalBorrowCost: numeric("total_borrow_cost").notNull().default('0'),
  totalCosts: numeric("total_costs").notNull().default('0'),
  grossReturnPct: numeric("gross_return_pct").notNull().default('0'),
  netReturnPct: numeric("net_return_pct").notNull().default('0'),
  dataSource: varchar("data_source", { length: 32 }).notNull(),
  adjustmentMethod: varchar("adjustment_method", { length: 32 }).notNull(),
  datasetChecksum: varchar("dataset_checksum", { length: 64 }).notNull(),
  warmupBars: integer("warmup_bars").notNull().default(0),
  /**
   * @type string[]
   */
  warnings: jsonb("warnings").notNull().default('[]'),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_backtest_run_strategy").on(table.strategyId),
  index("idx_backtest_run_created").on(table.createdAt),
]);

export const priceData = pgTable("price_data", {
  id: uuid("id").primaryKey().defaultRandom(),
  symbol: varchar("symbol", { length: 32 }).notNull(),
  tradeDate: date("trade_date").notNull(),
  open: numeric("open").notNull(),
  high: numeric("high").notNull(),
  low: numeric("low").notNull(),
  close: numeric("close").notNull(),
  volume: bigint("volume", { mode: 'number' }).notNull().default(0),
  adjustedClose: numeric("adjusted_close"),
  splitFactor: numeric("split_factor").notNull().default('0'),
  dividend: numeric("dividend").notNull().default('0'),
  dataSource: varchar("data_source", { length: 32 }).notNull().default('CSV'),
  adjustmentMethod: varchar("adjustment_method", { length: 32 }).notNull().default('raw'),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  uniqueIndex("price_data_symbol_date_key").on(table.symbol, table.tradeDate),
  index("idx_price_data_symbol").on(table.symbol, table.tradeDate),
]);

export const strategy = pgTable("strategy", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 100 }).notNull(),
  description: text("description"),
  emaFast: integer("ema_fast").notNull().default(9),
  emaMid: integer("ema_mid").notNull().default(21),
  emaSlow: integer("ema_slow").notNull().default(50),
  riskPerTrade: numeric("risk_per_trade").notNull().default('0.5'),
  maxExposure: numeric("max_exposure").notNull().default('35'),
  adrMin: numeric("adr_min").notNull().default('5'),
  gainMin1m: numeric("gain_min_1m").notNull().default('30'),
  stopPctMin: numeric("stop_pct_min").notNull().default('1'),
  stopPctMax: numeric("stop_pct_max").notNull().default('4'),
  trimAtR: numeric("trim_at_r").notNull().default('3'),
  trimPct: numeric("trim_pct").notNull().default('15'),
  allowShort: boolean("allow_short").notNull().default(true),
  isDefault: boolean("is_default").notNull().default(false),
  /**
   * @type { anchorLookback?: number, emaConvergePct?: number, volumeSpikeRatio?: number }
   */
  params: jsonb("params").notNull().default('{}'),
  version: varchar("version", { length: 16 }).notNull().default('1.0'),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
});

// table aliases
export const backtestRunTable = backtestRun;
export const backtestTradeTable = backtestTrade;
export const marketDataMetaTable = marketDataMeta;
export const priceDataTable = priceData;
export const regressionResultTable = regressionResult;
export const regressionRunTable = regressionRun;
export const strategyTable = strategy;

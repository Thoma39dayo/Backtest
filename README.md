# Martin Luk 策略回测与回归测试平台

## V3.0 選股及核心組合

使用 Node.js 24 執行 `node terminal/dashboard.mjs`，選擇「V3 選股」。可掃描收市排名及篩選原因，或比較原有相對強度、綜合排序、額外篩選和 SPY／QQQ 核心組合。研究與原有三戶模擬分開。[使用說明、校準及限制](terminal/V30.md)

## V2.9 資金效率

用 Node.js 24 執行 `node terminal/dashboard.mjs`，在「資金效率」選擇假設現金年息，按「比較 8 組設定」。比較 B 策略的強市倉位上限、入市過濾及現金利息，包含逐年結果、同倉位 SPY 參考、雙倍滑點、每日 CSV 及完整 JSON。研究不會改動三戶模擬。[使用方法及限制](terminal/V29.md)

## V2.8.1 三戶對賬及錯過交易測試

在專案根目錄執行 `node terminal/dashboard.mjs`，選擇原有 A/B/C 戶口，再在「總覽」展開「三戶逐日對賬」。可比較每日權益、篩選訊號分歧及匯出 CSV。「逐段驗證」會重跑 B 組，量度錯過大額盈虧交易後的替補交易及資金變化。沿用 V2.8 起始檔及模擬規則。[使用方式及測試限制](terminal/V28.md)

## V2.8 逐段驗證及三戶模擬

使用 Node.js 24 執行 node terminal/dashboard.mjs，或開啟 Mac／Windows 選單選 9。支援 A/B/C 三戶共用日線、逐段樣本外測試、交易歸因、參數熱圖、滑點壓力測試及蒙地卡羅風險分析。詳見 [V2.8 使用指南](terminal/V28.md)。

## V2.7 觀察池及策略比較

使用 Node.js 24，在專案根目錄執行 node terminal/dashboard.mjs，或開啟 Start-Mac.command / Start-Windows.cmd 選 9。支援 Yahoo 300 股掃描、相對強度排名、放量突破、市場寬度及五組策略樣本外比較。[使用說明及歷史測試](terminal/V27.md)

## V2.6 本機模擬交易

用 Node.js 24 在專案根目錄執行 `node terminal/dashboard.mjs`，或開啟 Start-Windows.cmd / Start-Mac.command 選 9。提供收市掃描、候選排名、逐日重播、前向模擬、風險監察和交易日誌。只在本機記錄模擬成交。詳見 [V2.6 使用指南](terminal/PAPER.md)。

## V2.5 本機策略研究

使用 Node.js 24 執行 `node terminal/start.mjs` 選 8，或使用 Start-Windows.cmd / Start-Mac.command。比較相對成交量、板塊強度、動態倉位與市況分級，並用相同樣本做風險模擬和成交壓力測試。詳見 [V2.5 使用指南](terminal/README.md)。原有 V2.4 及更早版本功能保留。

## V2.4 本機組合回測

選項 7 比較原有股票池、2018–2024 歷史成分樣本及合併組。先按 [V2.4 指南](terminal/README.md) 準備本機 CSV 或下載歷史行情。報告包含資料缺漏及壓力測試。

執行 `node terminal/start.mjs` 選 6，讀取本機日線做 Relaxed Long、相對強度、大市過濾和保守成交比較。支援滾動前進驗證、歷史成分變動及分鐘線成交覆核。詳見 [V2.3 使用指南](terminal/README.md)。

在專案根目錄使用 Node.js 24 執行 `node terminal/start.mjs`，選 1 試跑。毋須飛書或安裝 npm 依賴。支援本機行情、每日掃描、共用資金組合、分段驗證、離線報告及飛書 JSON 備份匯入。詳見 [Mac 使用及搬遷指南](terminal/README.md)。

下方說明適用於原有飛書網站。


量化策略研究工具，实现 Martin Luk（2025 US Investing Championship 冠军）的回调交易策略：
支持策略参数配置、真实历史行情下载 / CSV 导入、单次回测、多窗口回归测试与多标的基准对比。

## 功能模块

| 模块 | 前端路由 | 后端模块 | 说明 |
|------|----------|----------|------|
| 策略配置 | `/strategy` | `server/modules/strategies/` | 策略参数 CRUD（含策略版本），预置 Martin Luk 默认参数 |
| 数据管理 | `/data` | `server/modules/data-import/` + `market-data/` | 真实行情下载 / 增量更新、批量下载、CSV 导入、K 线预览、完整性检查 |
| 回测 | `/backtest`、`/backtest/:id` | `server/modules/backtest/` | 回测引擎 V2.0、成本与执行假设、完整绩效指标、账务核对 |
| 回归测试 | `/regression` | `server/modules/regression/` | 滚动 / 非重叠 / 扩展 / 前进分析（样本内外）多窗口回归 |
| 基准对比 | `/compare` | `server/modules/analysis/` | 多标的批量回测 vs 买入持有 / SPY / QQQ 同区间对比 |

## 回测引擎 V2.0 要点

- **账务修复**：部分止盈（3R 减仓）利润立即计入账户权益，剩余仓位按剩余数量结算，不再重复计算；`最终权益 = 初始资金 + Σ 每笔交易净盈亏`。
- **消除前视偏差**：默认 `next_open` 模式，T 日收盘生成信号、T+1 开盘成交（含跳空与止损失效判断）；`same_close` 仅作历史对照并明确标注前视偏差。
- **交易成本**：佣金（每笔 + 百分比）、滑点、买卖价差（半价差单边计一次，不与滑点重复）、做空借券费、无风险利率，全部可在界面配置。
- **完整指标**：CAGR、月度/年度收益、Sortino、Calmar、最大回撤与持续天数、年化波动率、最大连续亏损、平均 R、期望值、盈亏比（无亏损显示 ∞，无数据显示 N/A）、资金暴露、在场时间等。
- **指标预热**：回测区间前自动加载历史 K 线预热 EMA/ADR/AVWAP/动量，预热日不产生交易、不计入绩效。
- **版本追踪**：每次回测记录引擎版本、策略版本、参数快照、执行假设、成本假设、数据源、复权方式、数据集校验和；历史记录不覆盖。

执行假设与会计口径详见 [`docs/execution-assumptions.md`](docs/execution-assumptions.md)，
策略规则实现审计见 [`docs/strategy-audit.md`](docs/strategy-audit.md)，
DEMO 对比与真实行情验证结果见 [`docs/validation-report.md`](docs/validation-report.md)。

## 真实历史行情接入

支持的数据源（`server/modules/market-data/providers.ts`）：

| 数据源 | 环境变量 | 说明 |
|--------|----------|------|
| Alpha Vantage | `ALPHA_VANTAGE_API_KEY` | 日线复权（adjustd）；免费档限流 |
| Polygon.io | `POLYGON_API_KEY` | 聚合接口直接返回复权日线 |
| EODHD | `EODHD_API_TOKEN` | 日线含 `adjusted_close` |
| Yahoo Finance | 无需密钥 | 可能被限流或拒绝非浏览器请求 |
| CSV 导入 | — | 任何时候都可用，作为兜底 |

- 在 `.env` 中配置密钥（参考 `.env.example`），可选 `MARKET_DATA_PROVIDER=auto|yahoo|alpha_vantage|polygon|eodhd`。
- 下载的行情按 `adjusted_close / close` 做**总回报复权**（拆股 + 分红再投资），避免拆股造成的人为跳空，也不额外重复计入分红。
- 数据源不可用时返回明确错误，不伪造数据；CSV 导入始终可用。
- 合成数据 `DEMO` / `DEMO-DOWN` 明确标注 `Synthetic Data — For Functional Testing Only`，仅用于功能测试。

## 技术栈

- 后端：NestJS + Drizzle ORM + PostgreSQL
- 前端：React 19 + TypeScript + Vite + Tailwind CSS + shadcn/ui + ECharts
- 共享契约：`shared/api.interface.ts`
- 数据表：`strategy`、`price_data`、`market_data_meta`、`backtest_run`、`backtest_trade`、`regression_run`、`regression_result`

## 本地运行与测试

```bash
npm install
npm run dev          # 前后端启动
npm run lint         # 代码检查
npm run type:check   # 类型检查

# 回测引擎自动化测试（Node 原生测试运行器，15 个用例）
node --test server/modules/backtest/backtest-engine.spec.ts
```

## 示例数据

`price_data` 预置两个合成标的：`DEMO`（上升趋势，23 笔做多）、`DEMO-DOWN`（下跌趋势，23 笔做空），
仅用于功能测试；真实历史数据请在「数据管理」下载或 CSV 导入。

## V3.1　回報來源及選股研究

參閱 [離線重現步驟、資料限制及驗證方法](terminal/V31.md)。研究獨立於 A/B/C 模擬戶口。

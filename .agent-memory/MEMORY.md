# 项目记忆

## 应用架构（Martin Luk 策略回测与回归测试平台）

- 4 个业务模块：`server/modules/strategies`（策略 CRUD）、`data-import`（OHLCV 导入/查询）、`backtest`（回测引擎+结果）、`regression`（多窗口批量回测）。均已在 `server/app.module.ts` 注册。
- 回测引擎是纯函数 `server/modules/backtest/backtest-engine.ts`（EMA 9/21/50 + Anchored VWAP + ADR + 1 月涨幅过滤 + 紧止损/9EMA 移动止损/3R 减仓 + 做空镜像）。回归测试对每个窗口调用 `BacktestService.execute` 并落一条 `backtest_run`。
- 数据表：`strategy`、`price_data`(UNIQUE symbol+trade_date)、`backtest_run`、`backtest_trade`、`regression_run`、`regression_result`。回测/回归用 `equity_curve`、`params_snapshot` JSONB 存快照。
- 共享契约与默认参数 `MARTIN_LUK_DEFAULT` 在 `shared/api.interface.ts`；前端 API 封装在 `client/src/api/*` + `client/src/lib/http.ts`（处理 axiosForBackend 403 fulfilled）。
- 设计基线：语域「研报纸页」+ 色系「靛紫信号」+ 顶部标签页，暖纸白底 + 衬线标题 + `.paper-rule` 双线 + `.r-stamp` R 倍数印章，详见 AGENTS.md。

## 首次导航到懒加载路由出现 ErrorBoundary 渲染错误（刷新即恢复）

- 现象：Vite dev 下首次点击导航进入某个 lazy 路由（如 /backtest）时整页显示 "Something went wrong"，reload 后恢复且功能全通。
- 根因：该路由首次加载引入了新依赖（react-day-picker、react-hook-form、zod 等），Vite 触发按需依赖预构建/reload，瞬态导致 dynamic import reject，被 index.tsx 的 ErrorBoundary 兜住。
- 修复/处理：属 dev 环境瞬态，依赖预热后不再复现；不要在 lazy import 外自写重试（按 coding-guide 由 ErrorBoundary 兜底）。E2E 复验 reload 后通过即可。

## 示例数据

- `price_data` 预置两个示例标的：`DEMO`（上升趋势，触发 23 笔做多）、`DEMO-DOWN`（下跌趋势，触发 23 笔做空）。生成脚本在 `tmp/gen-demo*.js`（tmp 不入库）。
- 示例数据必须让 20 日涨幅 ≥ 30%（默认 gainMin1m）且 ADR ≥ 5%，否则回测 0 交易；调数据时同步用 `tmp/debug*.js` 核对各过滤条件。

## 推送到用户 GitHub（remote github）

- remote `github` = https://github.com/Thoma39dayo/Backtest.git（不含令牌，main 分支）；平台 origin 仍为 miaoda-git。
- 沙箱本身无 GitHub 凭据，推送需用户提供 PAT；fine-grained token 必须有该仓库 Contents: Read and write，否则 403「Resource not accessible by personal access token」。
- 令牌用一次性 `git -c credential.helper='!f(){ echo username=x-access-token; echo password=$GH_TOKEN; }; f'` 传入，禁止写入 .git/config 或代码库。
- 与 GitHub 远端合并用 `git merge --allow-unrelated-histories`（远端空库历史不相交），不做 rebase，避免本地历史与平台 origin 分叉。

## 回测引擎 V2.0（部分止盈会计 + 次日开盘执行 + 成本 + 预热）

- `server/modules/backtest/backtest-engine.ts` 为 V2.0 纯函数引擎（`runBacktest(bars, params, initialCapital, options)`）；V1.0 原件保留在 `backtest-engine-legacy.ts`（`runLegacyBacktest`）仅用于基线复现。
- 原实现 bug：部分止盈利润写入 `pos.realizedPnl` 但未计入 `realizedEquity`，DEMO 2025 少计 $5,409.47（9.63% vs 正确 15.42%）；修复后不变量 `最终权益 = 初始资金 + Σ交易净盈亏`。
- 入场止损校验：开盘已跌破（做空为突破）预设止损才拒单；否则按实际成交价重算止损距离并收紧到 `[stopPctMin, stopPctMax]`，比较需带 1e-6 容差（否则滑点会把 4.00% 算成 >4% 导致全部入场被拒）。
- 指标 JSON 安全：`Infinity` 存字符串 `'Infinity'`（界面显示 ∞）、无定义存 null（N/A），禁止 999 占位；回归结果列因 numeric 限制对 Infinity 存哨兵 999 再还原。
- 测试：`node --test server/modules/backtest/backtest-engine.spec.ts`（15 用例）。测试文件用 `.spec.ts` 后缀（被 tsconfig.node 排除），导入引擎必须写 `.ts` 后缀；测试用 `runBacktestWithSignals` 注入确定性信号。
- DEMO 2025 A/B/C/D 对比（初始 10 万）：109,631.26 / 115,423.55 / 109,984.62 / 109,686.25（脚本 `tmp/eval-demo.mjs`）。

## 真实行情数据源连通性（本沙箱）

- Yahoo Finance（query1/query2）与 Stooq 在本沙箱返回 403 / JS challenge；Alpha Vantage 与 EODHD 的 `demo` 令牌可用但仅限 IBM / AAPL / TSLA（其他标的 403）；Polygon 需有效 key。
- 行情模块 `server/modules/market-data/`（`/api/market-data/providers|search|completeness|download|download-batch`）；对比接口 `POST /api/analysis/compare`；`.env` 可配 `EODHD_API_TOKEN`、`ALPHA_VANTAGE_API_KEY`、`POLYGON_API_KEY`、`MARKET_DATA_PROVIDER`。
- `.env` 已从 git 追踪移除（保留 `.env.example`）；`.gitignore` 受平台保护无法编辑，需手动把 `.env` 加入忽略，否则后续 `git add` 可能重新纳入。
- 重启 dev server 以加载新 `.env`：不要 kill dev.js（平台不一定立即拉起）；可 kill 后由 `setsid nohup node scripts/dev.js` 恢复。

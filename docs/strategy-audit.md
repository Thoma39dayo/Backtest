# Martin Luk 策略实现审计（V1.0 基线 / 引擎 V2.0）

本审计对照 README 中描述的 Martin Luk Pullback Strategy 规则，核对引擎 V2.0 的实际源码实现。
本阶段**未新增或修改任何交易规则**：策略参数与逻辑仍为 V1.0 基线，仅修正会计、执行时点、成本、指标与预热。

| # | Feature | Current implementation | Status | Source location | Required improvement | Additional data |
|---|---------|------------------------|--------|-----------------|----------------------|-----------------|
| 1 | EMA 9/21/50 alignment | 多头：`fast > mid > slow && close > fast`；空头镜像 `fast < mid && mid < slow && close < fast`（均线周期来自策略参数，默认 9/21/50） | Fully implemented | `server/modules/backtest/backtest-engine.ts` → `simulate` → `evaluateSignal` | — | 无 |
| 2 | Average Daily Range | 20 日 `(high-low)/close` 均值，过滤 `adr[i] >= adrMin`（默认 5%） | Partially implemented | 同上：`computeAdr` + `evaluateSignal` | ADR 目前仅用于过滤，未参与止损距离/仓位/排序；可增加 ADR 自适应止损 | 无 |
| 3 | One-month momentum | 20 个交易日收盘涨幅 `gain1m >= gainMin1m`（默认 30%），做空为 `<= -gainMin1m` | Fully implemented | 同上：`evaluateSignal` | — | 无 |
| 4 | Three-month momentum | 未实现 | Missing | — | 增加 63 日涨幅过滤（参数化、默认关闭以免改变基线） | 无 |
| 5 | Six-month momentum | 未实现 | Missing | — | 增加 126 日涨幅过滤（参数化） | 无 |
| 6 | Higher Highs & Higher Lows | 未实现 | Missing | — | 增加摆动高低点结构判断（HH/HL） | 日线 OHLCV 即可 |
| 7 | Sector strength | 未实现 | Missing | — | 行业分类 + 行业 ETF/指数相对强度过滤 | 行业分类映射 + 行业指数行情 |
| 8 | Relative strength vs SPY and QQQ | 未实现（引擎只接收单一标的序列） | Missing | — | 引擎接收基准序列，计算 RS 过滤与 RS 线 | 对齐的 SPY/QQQ 日线 |
| 9 | Anchored VWAP | 滚动窗口锚定：在最近 `anchorLookback`（默认 20）根 K 线内取最低价（做空取最高价）为锚点，计算成交量加权均价；入场要求 `close > longAvwap`（做空 `< shortAvwap`） | Partially implemented | 同上：`computeAnchoredVwap` | 真实摆动锚点（财报/跳空/波段起点的 AVWAP）与多锚点管理 | 无 |
| 10 | Inside Day setup | 未实现（未作为入场触发条件） | Missing | — | 增加内包日突破/内包日回踩触发分支（参数化） | 无 |
| 11 | Opening Range High breakout | 未实现 | Missing | — | ORH 需要日内（5 分钟/60 分钟）数据；**禁止用日线 OHLCV 模拟** | 日内数据 |
| 12 | EMA convergence | 仅作为容差使用：`emaConvergePct` 被用作 reclaim 判定的容差 `fast*(1±tolerance)`，未判断均线收敛 | Partially implemented | 同上：`tolerance` 与 `longReclaim`/`shortReject` | 实现真正的 EMA 间距收敛条件（如 `(fast-mid)/close < x%`） | 无 |
| 13 | Support reclaim | 单根 K 线代理：`low <= fast*(1+tolerance) && close > open`（做空镜像 `high >= fast*(1-tolerance) && close < open`） | Partially implemented | 同上：`evaluateSignal` | 用摆动低点/AVWAP 定义支撑并在其上方收复 | 无 |
| 14 | Five-minute entry confirmation | 未实现（不模拟） | Missing | — | 需 5 分钟 K 线确认（止损设 5 分钟 K 线低点）；**不得用日线 OHLCV 冒充** | 5 分钟日内数据 |
| 15 | Dynamic trailing stop using EMA9/21/50 | 仅用 EMA9：收盘价跌破 EMA9（做空为升破）触发移动止损；在 `next_open` 模式下于次日开盘成交 | Partially implemented | 同上：`simulate` 内 trailing 判定 | 按趋势强度切换 9/21/50 EMA 移动止损（弱趋势 9EMA，强趋势 21/50EMA） | 无 |
| 16 | Partial take-profit | 达 `trimAtR`（默认 3R）时按 `trimPct`（默认 15%）减仓，成交价计入滑点与佣金，止损移至开仓价；**V2.0 已修复部分止盈利润未计入权益的会计缺陷** | Fully implemented | 同上：`trimPosition`、`pushTrade` | — | 无 |
| 17 | Long and short execution | 多空严格镜像（趋势、AVWAP、reclaim/reject、止损、减仓、移动止损） | Fully implemented | 同上：`simulate` / `enterPosition` / `closePosition` / `trimPosition` | — | 无 |
| 18 | Market regime filtering | 未实现 | Missing | — | 用 SPY/QQQ 的趋势/波动状态做市场环境过滤 | 对齐的 SPY/QQQ 日线 |

## 状态汇总

- Fully implemented：5 项（#1 #3 #16 #17，以及 #16 修复后的会计口径）
- Partially implemented：6 项（#2 #9 #12 #13 #15）
- Missing：7 项（#4 #5 #6 #7 #8 #10 #11 #14 #18 —— 其中 #11 #14 依赖日内数据，本轮明确不使用日线模拟）

## 披露与限制

- 所有尚未实现的规则均**未被静默加入**；如需启用，应作为新的策略版本（例如 V2.1）并通过参数开关控制，避免改变 V1.0 基线的历史可比性。
- 依赖日内数据的特性（Opening Range High breakout、Five-minute entry confirmation）在仅有日线 OHLCV 时不会模拟，也不会用日内近似假设伪造结果。
- 回测结果不构成对真实市场表现的推断；工程验证标的仅用于验证系统链路是否可用。

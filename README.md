# Martin Luk 策略回测与回归测试平台

量化策略研究工具，实现 Martin Luk（2025 US Investing Championship 冠军）的回调交易策略：支持策略参数配置、历史行情（OHLCV）导入、单次回测与多时间段批量回归测试。

## 功能模块

| 模块 | 前端路由 | 后端模块 | 说明 |
|------|----------|----------|------|
| 策略配置 | `/strategy` | `server/modules/strategies/` | 策略参数 CRUD，预置 Martin Luk 默认参数 |
| 数据管理 | `/data` | `server/modules/data-import/` | CSV 上传解析、OHLCV 数据管理 |
| 回测 | `/backtest`、`/backtest/:id` | `server/modules/backtest/` | 回测执行与结果展示 |
| 回归测试 | `/regression` | `server/modules/regression/` | 多时间窗口批量回测对比 |

## 策略规则（Martin Luk Pullback Strategy）

- **选股过滤**：热门板块、ADR > 5%、1/3/6 月涨幅 ≥ 30%、Higher Highs & Higher Lows
- **三层过滤入场**：① 价格 > 9EMA > 21EMA > 50EMA 多头排列；② 回调至 Anchored VWAP 附近；③ 精准触发（内包日 / ORH 突破 / EMA 收敛 / 收复支撑）
- **入场**：短暂跌破支撑后快速收复，收盘回关键水平之上
- **止损**：当日低点或 5 分钟入场 K 线低点，典型 1%-4%；单笔风险 0.5% 资金
- **出场**：弱势用 9 EMA 移动止损，强趋势用 21/50 EMA；3R 以上减持 10-15%；最大敞口 35%
- **做空镜像**：空头排列 → 反弹至下降 AVWAP 被拒 → 做空，止损设当日高点

回测引擎为纯函数实现，位于 `server/modules/backtest/backtest-engine.ts`。

## 技术栈

- 后端：NestJS + Drizzle ORM + PostgreSQL
- 前端：React 19 + TypeScript + Vite + Tailwind CSS + shadcn/ui + ECharts
- 共享契约：`shared/api.interface.ts`
- 数据库表：`strategy`、`price_data`、`backtest_run`、`backtest_trade`、`regression_run`、`regression_result`

## 项目结构

```
├── client/            # React 前端
│   └── src/
│       ├── pages/     # 策略配置 / 数据管理 / 回测 / 回归测试
│       ├── api/       # 接口封装
│       └── components/# UI 与业务组件
├── server/            # NestJS 后端
│   ├── modules/       # strategies / data-import / backtest / regression
│   └── database/      # 表定义
├── shared/            # 前后端共享类型
└── AGENTS.md          # 项目研发规范与设计基线
```

## 本地运行

```bash
npm install
npm run dev          # 前后端启动
npm run lint         # 代码检查
npm run type:check   # 类型检查
```

## 示例数据

`price_data` 预置两个示例标的：`DEMO`（上升趋势，触发 23 笔做多）、`DEMO-DOWN`（下跌趋势，触发 23 笔做空）。

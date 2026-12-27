# Trading · V3.4

Read this first. Branch feat/v3.4-trend-portfolio. Executable revision 6a324b02c2ac9f561877a44ebb87e1014adb7610, registration d033391, parent V3.3 2c842f7. The final documentation commit contains this file. Resolve that tip with git rev-parse HEAD. No merges, account writes or live orders.

## Reuse

- Backtest_V34_Research.zip includes report34, the incremental modules, tests, required V33 dependencies, and SHA256SUMS.txt. See terminal/trend34/REPORT.md, DATA.md, FORWARD.md. Start with report34/comparison.csv and inputs.json. Existing Backtest_V33_Research.zip contains report/ and SHA256SUMS.txt.
- Daily and fill subsets in report34/daily33.parquet and trades33.parquet. New paths and fills in trend*.parquet and portfolio*.parquet. Matching paths, rolling data, costs, cycles, through_december, bootstrap, walk, audit, quote_check, security_master and corrections are cached. Earnings signals disabled. Do not rerun V33.
- V33 datasets.json pins stock source cc1daf08, SP 6dbde3d1, NDX 22301adc, ETF and French vintages. Data provider files are external. Inputs for the optional raw replay are raw34/SPY.json, QQQ.json, three French ZIPs and marks.parquet. See DATA.md for recovery and vintage changes. Archive checks suffice for read-only analysis.
- Development through 2025-11-28, ETF extension to 2025-12-31. Frozen 23 new model/window tests, 69 runs. Weekly200 meets 15/20 only recently. Long_Band1 improves historical risk balance but fails Holm. No new qualifier. Reject parameter chasing, weekly promotion and large momentum exposure. Inverse volatility and two-sleeve ERC coincide.
- Paper test registered, inactive, zero observations. Preserve S/P/M35/B/SPY/QQQ and ETFtrend. No feed or scheduler. Next verify historical IDs and claims, secure timestamped daily inputs including legacy P receipts, lock an actual trading calendar, then observe 252 new sessions. No historical period is an untouched holdout.

## Reproduction

Use Python 3.12 with the pinned requirements. Offline checks need no vendor files. Optional browser test needs Playwright plus Chromium (CHROMIUM_PATH).

```bash
python -m pip install -r terminal/robust33/requirements.txt
python terminal/trend34/test34.py
python terminal/trend34/verify34.py report34
python terminal/trend34/browser34.py report34/Backtest_V34.html
```

To regenerate only the UI use python terminal/trend34/dashboard34.py report report34 with the V33 HTML in report. For a separate incremental replay, use a new folder and the authorised local input snapshots. Compare hashes before running. Do not change the registered files. project_marks.py uses a verified local copy of the original four Parquet files. Skip extraction when the archived subsets are present. Cost targets use archived base signals, directly evaluated at the next open. The V33 quarter regression is limited to 62 sessions.

```bash
mkdir replay34
python terminal/trend34/extract.py report replay34
python terminal/trend34/project_marks.py backtest-local/cache24 raw34 replay34
python terminal/trend34/corrections.py raw34 report replay34
python terminal/trend34/study.py raw34 replay34 trend
python terminal/trend34/study.py raw34 replay34 portfolio
python terminal/trend34/assess.py raw34 report replay34 trend
python terminal/trend34/assess.py raw34 report replay34 portfolio
python terminal/trend34/finalize.py raw34 report replay34
python terminal/trend34/verify34.py replay34
python terminal/trend34/dashboard34.py report replay34
```

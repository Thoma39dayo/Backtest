# Trading · V3.5

Read first. Branch feat/v3.5-automated-paper-trading. V3.4 baseline 5a8c27496140ff33aee666e92d4f765153a5148b. Frozen engine 8c6620cf5271a27baaafcd445d27b1bc17a46c30, workflow c4b6796, runnable revision ca3225719c6738928e67ada486a7b648330272c2. The documentation tip contains this file. Resolve with git rev-parse HEAD or the package REVISION.txt.

- Paper only. Zero genuine sessions at delivery. Public main unchanged. No schedule running, credentials, private remote, verified feed or external notifications. Review terminal/paper35/{REPORT,DATA,OPERATIONS,TESTS,V36}.md. Do not infer activation from code. Never publish state or prices.
- Read registry.json, rules.json and references.json alongside terminal/trend34/forward.json. Ten models at base and double costs. Band1 and Weekly200 observation only. New ledgers only. Real registration 2026-12-27 18:51:58 UTC. Deployment init timestamp further restricts start. Private paper.sqlite is authoritative per deployment. seed is an empty delivery snapshot. Do not overwrite any current state.
- Backtest_V35_Research.zip preserves report34, the V34 dashboard, incrementals and test logs. Original Backtest_V34_Research.zip SHA-256 19e65f99ec7ba1b520de0996553d4be1d6fa27379aed1f9011aadc34755e4c01. report34/{comparison.csv,inputs.json,security_master.csv,corrections.csv,daily33.parquet,trades33.parquet,trend*.parquet,portfolio*.parquet} are reusable. Dataset pins in terminal/robust33/datasets.json. Development through 2025-11, ETF extension through 2025-12. No untouched historical holdout claimed.
- Completed daily accounting tests, archived checks and five stress windows. Rejected parameter searches, automatic promotions and tuning on the paper period. No new alpha evidence. Next verify the private provider, P, PIT, cash rates, permanent identifiers and two actual scheduled runs before new research.
- Python 3.12 from root. Use a NEW private location only for a fresh cohort. Existing deployments use status and audit. For Windows and recovery see OPERATIONS.md.

```sh
python -m pip install -r terminal/paper35/requirements.txt
python terminal/paper35/test35.py
python terminal/paper35/test_operations.py
python terminal/paper35/lifecycle.py
python terminal/paper35/daily.py init ../private35
python terminal/paper35/daily.py status ../private35
python terminal/paper35/daily.py daily ../private35
```

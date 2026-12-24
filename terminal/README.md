# Backtest V2.2 · Mac 本機版

使用 Node.js 24。整套回測在本機計算，不需要飛書登入、PostgreSQL、API 金鑰或 `npm install`。主目錄嘅 `npm run dev` 仍然係原有飛書網站。呢個版本用 Terminal 選單同本機 HTML 報告，唔會將資料上傳到 ChatGPT 或 GitHub。

## 第一次啟動

安裝 [Node.js 24](https://nodejs.org/en/download)，然後喺 Mac Terminal 輸入以下指令。如已有同名資料夾，請先進入該資料夾核對版本，避免覆蓋現有檔案。

```sh
git clone --depth 1 --branch feat/v2.2-terminal https://github.com/Thoma39dayo/Backtest.git Backtest-V22
cd Backtest-V22
node terminal/start.mjs
```

下次只需喺專案根目錄執行 `node terminal/start.mjs`。亦可下載 GitHub 分支 ZIP，解壓後用 Terminal 進入專案根目錄。

| 選項 | 用法 |
| --- | --- |
| 1 | 先跑離線示範，預期 20 筆交易、期末 98,357.90 美元。合成數據只供驗證功能。 |
| 2 | 輸入美股代號同日期，從 Yahoo 下載日線，計算後開啟報告。只會向供應商傳送代號及日期範圍。 |
| 3 | 讀本機 CSV、JSON 或純行情資料夾，支援由 Finder 拖入路徑。 |
| 4 | 讀飛書匯出檔，保留完整備份，另存行情同策略。 |
| 5 | 重用選項 2 或 4 已保存嘅行情，之後可以離線跑。 |
| 0 | 離開。 |

每次執行會建立獨立嘅 `backtest-local/` 子資料夾。手動打開 `index.html` 可重看報告。另有 `result.json`（包括設定、交易分段成交、每日權益、輸入校驗和）、`signals.csv`、`trades.csv`、`equity.csv`。嘗試保持原有行情來源一致，避免將同一股票唔同復權口徑混合。此目錄已由 Git 忽略。自行放入專案其他位置嘅匯出檔未必受保護。

## 一次過搬出飛書資料

可將以下文字貼畀飛書。原本資料同部署保留，毋須先合併分支。匯出前確認你有權將相關行情保存至本機。

> 請只讀匯出目前應用嘅研究資料為 UTF-8 JSON 檔 backtest-export.json，供我私下下載。頂層每個 key 對應同名資料表，值為該表完整記錄陣列。包括 price_data、strategy、backtest_run、backtest_trade、regression_run、regression_result、market_data_meta。保留業務欄位、原始 ID、關聯、日期、所有 OHLCV、adjusted_close、adjustment_method、data_source、策略參數及回測快照。日期用 YYYY-MM-DD，JSON 欄位保持物件或陣列，分頁讀完，逐表列出筆數。排除帳戶資料、系統使用者欄位、密鑰、憑證及環境變數。不要改動資料、程式或部署，不要公開上傳或提交 GitHub。如不能匯出請列明限制。

用選項 4 或以下指令匯入，逐表核對筆數。原檔逐字節保存在 `archive.json`。舊交易和回歸歷史只作備份，唔會當成新版結果。合成記錄保留喺備份，實際回測用嘅 `prices.json` 剔除 DEMO。過往策略另存為 `strategy-1.json` 等檔案，按內容選擇。冇匯出檔亦可以直接開始新回測。

```sh
node terminal/cli.mjs migrate --input ~/Downloads/backtest-export.json
```

## 直接使用指令

```sh
node terminal/cli.mjs demo --open

node terminal/cli.mjs run --download MU,AMD,SMCI,TSLA,AAPL,SPY,QQQ \
  --from 2025-01-01 --to 2025-12-31 --open

node terminal/cli.mjs run --input ~/Downloads/prices --symbols MU,AMD,SMCI \
  --from 2025-01-01 --to 2025-12-31 --walk 60,20 --open
```

- `--input` 接受單一 CSV、JSON 陣列、包含 `price_data`、`priceData` 或 `rows` 陣列嘅 JSON，或只包含行情檔嘅目錄。CSV 標題用 `symbol,date,open,high,low,close,volume,adjusted_close`。日期用 YYYY-MM-DD。無 symbol 就用檔名，例如 MU.csv。無復權價就按 raw 處理並提示。提供復權收市價時會同比例調整 OHLC。只支援美元美股日線，沿用專案交易日曆，應使用已完成嘅交易日。
- `--download` 會提早下載預熱資料，Yahoo 可能限制存取。下載失敗唔會代入假數據，可改用 CSV。下載成功同完成計算後會保存原行情。使用不同數據商或不同下載日期時，歷史復權價格可能改變。
- 預設要求期前至少 51 個交易日或更長指標所需嘅資料。缺首段可明確用 `--partial`，預熱完成先計信號，頭段現金閒置。中間或尾段缺資料、重複日線、OHLCV 錯誤會停止。缺基準端點顯示 N/A。
- `--capital 100000 --slots 5` 設定共用本金同持倉數上限。用 `--strategy strategy.json` 載入策略記錄、參數快照或部分參數。支持 EMA、風險、持倉、ADR、動量、止損、減倉、做空、anchorLookback 和 emaConvergePct。未填欄位沿用 V2.1 預設。原本無參與信號嘅 volumeSpikeRatio 保留喺備份。
- `--costs costs.json` 使用對象，例如 `{"commissionPerOrder":1,"commissionPct":0,"slippagePct":0.05,"spreadPct":0,"borrowRateAnnualPct":3,"riskFreeRatePct":0}`。百分比用百分點。預設每次滑點 0.05%，其他費用為 0。借券費按上次收市剩餘股數及歷日計，未模擬可借券供應。
- `--relative` 以股票 20 日回報減 SPY 同期回報，再按多空方向計分。`--market` 只容許 SPY 高於慢 EMA 時開多倉，低於時開空倉。兩項預設關閉，啟用時須提供完整 SPY 日線。SPY、QQQ 只作基準。
- `--universe members.json` 提供按歷史當時已知嘅單段成分日期，例如 `{"MU":{"from":"2020-01-01","to":"2025-12-31"}}`。最後一個成分交易日按收市價平倉。日期須預先知道，唔好用事後最後報價推算。系統無內置下市名單、歷史指數成分或退市賠償，唔會自動消除倖存者偏差。
- `--split 2025-07-01` 另跑切分日前後兩段，或 `--walk 60,20` 跑 60 日樣本內加 20 日樣本外，最多 256 對。固定參數，各段獨立由初始資金起步，期末平倉。只串聯完整連續嘅樣本外窗口，忽略尾段不足一期嘅交易日。完整期間報告另外保留。已經用來調參嘅年份不應再視為獨立驗證。
- `--output PATH` 改變輸出位置。選單選項 5 只掃描預設目錄。

## 撮合同核對

沿用 V2.1 日線規則。T 收市掃描，先按順向 20 日回報由高至低排，同分按股票代號。T+1 先處理隔夜費、掛起離場及跳空止損，再按排名入場，最後處理日內止損同減倉。未能確定日內先後時先計止損。當日減倉所得唔會預先用於開市新倉。相同股票最多持一倉，期末收市平倉。

預設單筆風險為開市權益 0.5%，容許碎股。原先單股 35% 限制在組合模式解讀為所有多空倉絕對市值合計嘅新倉上限。空倉賣出所得不會增加可用上限。必要時縮細最後一倉。價格波動可以令收市敞口高過上限，不會自動再平衡。跳空同費用可令實際虧損超過風險預算。股票池測試同逐隻股票各自用十萬美元回測有不同資金限制，唔應直接相加。無券商接駁或落盤功能。

```sh
node --test server/modules/*/*.spec.ts terminal/*.test.mjs
```

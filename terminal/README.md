# Backtest V2.5 · 比較入場條件與組合風險

## Mac 和 Windows 快速開始

需要 Git、Node.js 24 和 Python 3（下載行業檔用）。已有行業 CSV 就可以單用 Node。以下指令可貼入 Mac Terminal 或 Windows PowerShell，會建立新的 Backtest-V25 目錄，保留舊版及行情。若從 GitHub 下載分支 ZIP，先解壓後在專案根目錄執行最後一行。

```sh
git clone --depth 1 --branch feat/v2.5-signals https://github.com/Thoma39dayo/Backtest.git Backtest-V25
cd Backtest-V25
node terminal/start.mjs
```

下次可在 Mac 雙擊 Start-Mac.command，Windows 雙擊 Start-Windows.cmd，或直接重用最後一行指令。選項 1 至 7 保留舊版功能與策略。

1. 選 **8**。拖入含股票、SPY 及可選 QQQ 的本機日線檔，例如之前的七年 prices.json。也可以貼上完整路徑。請提供期前 51 個交易日的 SPY 資料，個股預熱不足會延至有足夠歷史才可交易。
2. 行業資料按 Enter。第一次缺檔時選 y，會用 Python 3 下載 Dartmouth 網站的公開 ZIP（約 1 MB），解壓到 backtest-local/industries25.csv，不會上傳你的持倉或行情。檔案存在會重用。也可以自行下載下方連結中的 CSV 版，解壓後輸入檔案路徑。
3. 只跑本機股票池選 n。加入歷史及合併股票池就選 y，填入舊版 Backtest-V24 下的 backtest-local/cache24/quotes 完整路徑。若確認接受資料偏差及整股排除，缺價提示選 y。沒有報價目錄時，可按下方 V2.4 方法準備，或先跑本機組。
4. 使用七年日線檔就接受 2018–2024 預設日期。若是 2025 年檔案，只選本機股票池，改填 2025-01-01 和 2025-12-31。每次建立獨立結果資料夾，完成後嘗試開啟 index.html。若沒有自動開啟，可按畫面上的 Report 路徑手動開啟。

### 直接使用 CLI

在專案根目錄先取得行業檔。Mac 使用 `python3 terminal/industries25.py`，Windows 使用 `py -3 terminal/industries25.py`。可用 `--zip 路徑` 解壓已有本機 ZIP，或用 `--output 路徑` 指定另一個輸出檔。請保留之前版本，數據商可能修訂歷史資料。

```sh
node terminal/cli.mjs signals --input "prices.json" --from 2018-01-01 --to 2024-12-31 --open
node terminal/cli.mjs signals --input "prices.json" --quotes "../Backtest-V24/backtest-local/cache24/quotes" --allow-incomplete --open
```

支援 --capital、--output、--paths（預設 5000）、--seed（預設 2501）、--industry（解壓後的 CSV）及 --labels（日期化行業分類 JSON）。只跑整段連續模擬，沒有用全期結果自動選取參數。可用 --from 和 --to 分開研究不同時間段，至少需要 20 個交易日。V2.4 歷史名單只適用於 2018–2024，其他日期可使用本機股票池。選項 6 和 7 的前進驗證仍屬原版策略。

### 規則與數據

每組固定本金、次日開市撮合、最多五個倉位及原有止損。對 Relaxed Long、下列四項各自單獨套用、成交量加板塊、四項並用各跑一次，另對七組全部加入壓力情境，合共 14 個結果。

- 相對成交量取訊號日總成交量除以前 20 日平均，不含訊號日。最低 1.2 倍，分母為零不通過。拆股前後須注意成交量口徑。
- 板塊採用 [Kenneth French 的 12 Industry Portfolios](https://mba.tuck.dartmouth.edu/pages/Faculty/ken.french/Data_Library/det_12_ind_port.html) 的 [每日 CSV](https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/ftp/12_Industry_Portfolios_daily_CSV.zip)，只讀市值加權日回報。用訊號前 50 個交易日，計算股票與每個行業各自扣除 SPY 後的日回報相關係數，取最高的正相關行業為代理。行業截至訊號日的 20 日複合回報必須高於 SPY。配對屬估算，股票可能亦屬行業組合成分，不能視為獨立訊號。
- 如果有正式分類，可以用 --labels sectors.json 代替相關性配對。例如 `{"XYZ":[{"from":"2018-01-02","to":"2024-12-31","knownFrom":"2017-12-31","sector":"Manuf"}]}`。每段需按日期順序和在生效前或當日已知。代碼為 NoDur、Durbl、Manuf、Enrgy、Chems、BusEq、Telcm、Utils、Shops、Hlth、Money、Other。沒有對應有效期的訊號不會通過板塊篩選。
- 波動調倉取截至訊號日最近 20 個每日收市回報的樣本標準差。高於 3% 時，單筆原風險預算乘以 3% 除以該標準差，其他情況不變。只縮小新倉，單筆風險預算最多 0.5%，跳空或交易成本可令實際損失更大。
- 市況按 SPY 訊號日收市相對 EMA50 及 EMA50 與 10 日前比較。兩者都向上用原風險，兩者都向下暫停新增倉位，其餘用一半風險。既有持倉仍按原有規則出場。與波動調倉並用時，兩個倍數相乘。
- 壓力情境用單邊滑點 0.10%、全價差 0.05%、每次佣金 USD 1，並假設同日減倉及保本止損先後不確定時先減倉再止損。這個模式只用日線。若要核實指定日的成交先後，可用選項 6 的分鐘線覆核。
- Monte Carlo 用每日權益回報（包括空倉日）循環區塊重抽，每段 20 日，每條模擬與原期間相同長度。每組以同一種子重啟，等長情境使用相同日期索引。回報及回撤列出第 5、50 和 95 百分位，另計期末虧損及最大回撤達 20% 的路徑佔比。連跌日指收市權益連續下降的最長天數，持平會中斷。這些數字受樣本、區塊長度、股票池及成交假設影響，不能當作真實機率。

### 結果檔

- index.html 可離線切換股票池。summary.csv、annual.csv 及 monte_carlo.csv 匯出比較。equity.csv 包含每個情境的每日權益。
- signals.csv 包含 rvol、sector、rho、sectorExcess（百分點）、sigmaPct、state、riskScale（相對風險預算）及第一個拒絕原因。若按日期表配對，rho 留空。trades.csv 包括逐筆交易。result.json 保留每組完整成交、訊號、權益、輸入校驗值和設定。
- 使用歷史股票池時另存 coverage.csv。舊版固定股票池與合併組有事後選股偏差。歷史資料仍有缺價、退市偏差、公告時間及行業估算限制。比較多項規則後再選贏家會高估成效，應保留新資料作獨立驗證。

---

## V2.4 相容模式 · 歷史股票池研究

### 另行取得 V2.4 或重用舊資料夾

原本 V2.3 功能仍可單靠 Node.js 24 使用。新選項 7 可以讀本機 CSV，亦可先用 Python 3.11 或以上的獨立環境準備歷史行情。以下指令建立新目錄，不會修改 V2.3。首次下載四個 Parquet 檔約 514 MB，連同 CSV、Python 套件及暫存建議預留 1 GB。資料只供本機研究，請先查看下方數據來源及適用條款。

```sh
cd ~
git clone --depth 1 --branch feat/v2.4-universe https://github.com/Thoma39dayo/Backtest.git Backtest-V24
cd Backtest-V24
python3 -m venv backtest-local/venv
backtest-local/venv/bin/python -m pip install pyarrow numpy
backtest-local/venv/bin/python terminal/prices24.py
node terminal/start.mjs
```

1. 選 7，從 Finder 拖入原有七年日線檔（原股票池加 SPY，QQQ 可選）。用 2018–2024 的檔案，不要選只有 2025 的檔案。
2. 歷史報價資料夾按 Enter。完整性檢查預設為嚴格。若接受缺漏及倖存者偏差，輸入 y 允許排除不完整代號，報告保留原因。想核對缺失的股票，可先選 n。
3. 需要前進驗證就按 Enter。短期測試請用下方 CLI 自訂日期及窗口。
4. 日後只需 `cd ~/Backtest-V24` 及 `node terminal/start.mjs`。下載中斷可重跑準備指令，已通過 SHA-256 驗證的檔案會重用。完整 quotes 目錄不會被覆蓋。

或使用以下指令，更換 --input 的檔案路徑即可。

```sh
node terminal/cli.mjs breadth --input "$HOME/Downloads/prices(1).json" \
  --allow-incomplete --walk 504,126 --open
```

### 比較方式

- 適用範圍為 2018-01-01 至 2024-12-31，可用 --from、--to 選擇子區間。每組預設共用十萬美元，原有 Relaxed Long 設定不變。期初資料不足時等待 51 根日線預熱。
- 原股票池沿用 --input 的全部可交易股票。歷史樣本只交易符合歷史有效期及覆蓋檢查的股票。合併組保留原檔的全部可用交易歷史，其他股票才按歷史有效期限制。重疊代號只使用原檔一次。三組以相同的 SPY 及可選 QQQ 作基準。
- 合併組另以較高成本和保守日內次序重跑，再獨立剔除合併組事後盈利最多的代號重跑。保守情境設每次佣金 $1、單邊滑點 0.10% 及全價差 0.05%。其餘情境沿用 0.05% 單邊滑點、零佣金。年化回報按首尾交易日含當日的日數除以 365.2425 計算年期。
- V2.3 的六種策略比較和 --walk 只套用於歷史樣本。各組共享資金下會因複利、額度和持倉競爭改變成交，因此合併組與原組的差額不等於新股票交易淨利。所有結果都是日線模擬。
- 查看 index.html、result.json、breadth.csv（各組表現）、coverage.csv（逐股覆蓋）、coverage-daily.csv（逐日預期、已覆蓋和可評估數）、expanded-trades.csv、expanded-equity.csv、expanded-execution.csv。其餘 V2.3 格式檔案對應歷史樣本。輸出保存在本機 backtest-local 之下。
- 自備日線時可略過 Python，傳入 --quotes 目錄。按 members-2018-24.json 的代號命名，如 AAPL.csv。CSV 欄位為 symbol,date,open,high,low,close,volume,adj_close。每股一檔，日期 YYYY-MM-DD。需同一復權口徑，建議由 2017 年 9 月起提供，兩段有效期間亦須連續。缺整檔、缺成分交易日、原始未復權、OHLCV 異常會中止。明確指定 --allow-incomplete 才會列出並整股排除。不要將行情提交到 GitHub。
- 自訂名單、分鐘線重播或明確退市現金結算可沿用下方 research 指令。內置樣本沒有假設退市賠償，缺價不會用其他股票或合成價格代替。

### 歷史樣本的構建及限制

[Jeff McCarrell 的 Nasdaq-100 歷史名單](https://github.com/jmccarrell/n100tickers/tree/734e385d038d8e77ba8504aee9281d3649017113) 使用每年初名單及當年生效變動。[Farrell J. Aultman 的 S&P 500 歷史名單](https://github.com/fja05680/sp500/tree/6dbde3d1160add8a45ce407d226929854229f8c9) 使用 Ticker Intervals，開始日包含，移除生效日不包含。兩份原始名單均為 MIT 許可，見 [MEMBERS-LICENSE.txt](MEMBERS-LICENSE.txt)。

對 S&P 500 當時的原代號按原大小寫以 UTF-8 計 SHA-256，首個位元組小於 64 才納入。固定抽樣規則約選四分之一，無使用價格或盈虧。與全部 Nasdaq-100 當日成分取聯集，合併相鄰有效交易日，存成首尾均包含的區間。為對齊資料商代號，採用 BRK.B→BRK-B、PCLN→BKNG、FB→META、KORS→CPRI、CTL→LUMN、SYMC 及 NLOK→GEN、PKI→RVTY、CDAY→DAY、WLTW→WTW、CTRP→TCOM。沒有將所有收購或代號重用視為同一證券。

[歷史 OHLCV](https://huggingface.co/datasets/weib08/Stocks-Daily-Price/tree/cc1daf08a01d512aeb0d0e8f4b288bf17c7ff21f) 來自第三方存檔。腳本固定版本與四份檔案校驗值，只輸出研究範圍。原始資料未附於此專案。缺少部分退市股票，完整報價篩選仍可能偏向存續股票。有效期由第三方事後重建，沒有完整公告日。最後成分交易日按收市平倉，若當時未知移除安排，可能有前視偏差。此樣本不可視為完整指數、無偏差的歷史市場或獨立樣本外驗證。

---

## V2.3 兼容功能

使用 Node.js 24。只需 Terminal，毋須安裝套件、登入飛書或連接券商。原有網站與 V2.2 日線規則保留。所有回測只作歷史研究。

### 原有研究模式

在新資料夾啟動。舊行情可以直接重用，不用重新下載。

```sh
git clone --depth 1 --branch feat/v2.4-universe https://github.com/Thoma39dayo/Backtest.git Backtest-V24
cd Backtest-V24
node terminal/start.mjs
```

選 **6**，從 Finder 拖入 V2.2 儲存的七年 `prices.json`。2018–2024 那份用預設值即可。研究比較需要完整 SPY 和最少一隻可交易股票。交易日不足 630 日可把前進驗證改為 `0` 或填更短的兩段日數。分鐘線與歷史成分股資料均可選填。選項 1 至 5 沿用原本策略，並無預設改用 Relaxed Long。

### 直接執行

```sh
node terminal/cli.mjs research --input "$HOME/Downloads/prices(1).json" \
  --from 2018-01-01 --to 2024-12-31 --partial --walk 504,126 --open
```

- `research` 同時跑六種情境。Relaxed Long 固定 ADR20 ≥ 3%、20 日升幅 ≥ 20%、只做多。保留 V2.2 風險、成交和出場規則。另測 RS、SPY EMA50、兩者並用、保守成交、保守成交加較高成本。研究模式鎖定參數。如要修改參數請用 `run`。
- 單獨重跑某一組可用 `run --relaxed` 加 `--rs`、`--market` 或 `--strict`。RS 在訊號日按當時成分股中全部已預熱股票排名。分數為 20 及 50 日相對 SPY 的超額回報率算術平均，須大於零且排名在前一半，奇數向上取整，同分按代號。只供多倉使用，與舊 `--relative` 互斥。大市過濾只限制新增倉位。
- `research --walk 504,126` 採用滾動窗口。每次先用 504 個交易日，在前四組中選最少 10 筆交易且 Sharpe 最高的一組，按已輸出兩位小數比較。平手按上列順序，全部不合資格則回到 Relaxed Long。用隨後 126 日驗證，前移 126 日再選。每段先預熱再從空倉開始，期末平倉，按同一初始本金計算，再串聯各段回報。同期基準同樣分段。未滿一段的尾段另列日數。曾經看過的歷史資料仍有選擇偏差。無 `--walk` 只做全期比較。舊 `run --walk` 維持固定參數。
- 每次另建輸出目錄。研究模式的 `index.html`、`result.json` 包含比較及前進驗證。交易、訊號、每日權益及 `execution.csv` 屬 Relaxed Long 基準。另有 `comparison.csv`、啟用分段時的 `forward.csv`。所有資料留在本機。

### 分鐘線成交覆核

`--minutes minute.csv` 也支援 JSON 物件陣列。只須提供要核對的股票日期，每個交易日必須完整。欄位如下。

```csv
symbol,date,time,open,high,low,close
```

用紐約正常交易時段的每分鐘起始時間，日期 YYYY-MM-DD，時間 HH:mm。由 09:30 至 15:59 共 390 行。交易日中的 7 月 3 日、感恩節翌日及 12 月 24 日按 210 行處理，特殊休市安排需另行核對。OHLC 必須已按日線相同基準復權，全日開高低收必須吻合（容差為相對 0.001% 或絕對 0.000001 取大）。缺分鐘、重複或價格不符會中止。

訊號仍用日線、下一交易日開市入場。提供分鐘資料的持倉日會逐分鐘處理止損、減倉及跳空，成交時間記於 fills。沒有覆蓋的日子沿用日線。同一柱內同觸原止損與目標時先計原止損。觸及減倉價和新保本價而次序未明，預設按收市判斷，`--strict` 假設先減倉再止損。分鐘內仍可有歧義。報告列出處理方式及已覆蓋日數。

### 歷史成分與退市

`--universe members.json` 可載入多個不重疊的有效期。以下純屬格式示例。

```json
{
  "AAA": [
    {"from":"2018-01-02","to":"2019-06-28","knownFrom":"2017-12-29","knownTo":"2019-06-24"},
    {"from":"2021-01-04","to":"2023-06-30","knownFrom":"2020-12-30","knownTo":"2023-06-28","settlement":0}
  ]
}
```

日期包含首尾。knownFrom 與 knownTo 分別是可知入選及移除安排的日期，須在相關交易前已知。缺少公告日期會提示。最後一段可提供確定的每股現金結算價 settlement，須與行情同一復權基準且有 knownTo，包括歸零。在指定交易日收市時，止損或其他出場後仍有餘倉才按該價結算，現金結算不另扣佣金或滑點。沒有結算價便沿用最後成分交易日收市平倉。不可用未來才得知的賠付倒填。未模擬長期停牌、延期清算或改名代號映射。

需自備歷史成分和已退市股票行情。成分期間缺日線即報錯，兩次入選之間亦須有連續日線以計算指標。不要用今日成分反推。沒有名單時使用固定股票池，研究結果仍有倖存者偏差。

## 一般回測選單

下次只需喺專案根目錄執行 `node terminal/start.mjs`。亦可下載 GitHub 分支 ZIP，解壓後用 Terminal 進入專案根目錄。

| 選項 | 用法 |
| --- | --- |
| 1 | 先跑離線示範，預期 20 筆交易、期末 98,357.90 美元。合成數據只供驗證功能。 |
| 2 | 輸入美股代號同日期，從 Yahoo 下載日線，計算後開啟報告。只會向供應商傳送代號及日期範圍。 |
| 3 | 讀本機 CSV、JSON 或純行情資料夾，支援由 Finder 拖入路徑。 |
| 4 | 讀飛書匯出檔，保留完整備份，另存行情同策略。 |
| 5 | 重用選項 2 或 4 已保存嘅行情，之後可以離線跑。 |
| 6 | V2.3 研究比較與滾動前進驗證。 |
| 7 | 歷史股票池比較。 |
| 8 | V2.5 入場規則及模擬比較。 |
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
- `--universe members.json` 兼容單段成分日期，例如 `{"MU":{"from":"2020-01-01","to":"2025-12-31"}}`。最後一個成分交易日按收市價平倉。日期須預先知道，唔好用事後最後報價推算。系統無內置下市名單、歷史指數成分或賠償數據，唔會自動消除倖存者偏差。
- `--split 2025-07-01` 另跑切分日前後兩段，或 `--walk 60,20` 跑 60 日樣本內加 20 日樣本外，最多 256 對。固定參數，各段獨立由初始資金起步，期末平倉。只串聯完整連續嘅樣本外窗口，忽略尾段不足一期嘅交易日。完整期間報告另外保留。已經用來調參嘅年份不應再視為獨立驗證。
- `--output PATH` 改變輸出位置。選單選項 5 只掃描預設目錄。

## 撮合同核對

沿用 V2.1 日線規則。T 收市掃描，先按順向 20 日回報由高至低排，同分按股票代號。T+1 先處理隔夜費、掛起離場及跳空止損，再按排名入場，最後處理日內止損同減倉。未能確定日內先後時先計止損。當日減倉所得唔會預先用於開市新倉。相同股票最多持一倉，期末收市平倉。

預設單筆風險為開市權益 0.5%，容許碎股。原先單股 35% 限制在組合模式解讀為所有多空倉絕對市值合計嘅新倉上限。空倉賣出所得不會增加可用上限。必要時縮細最後一倉。價格波動可以令收市敞口高過上限，不會自動再平衡。跳空同費用可令實際虧損超過風險預算。股票池測試同逐隻股票各自用十萬美元回測有不同資金限制，唔應直接相加。無券商接駁或落盤功能。

```sh
node --test server/modules/*/*.spec.ts terminal/*.test.mjs
```

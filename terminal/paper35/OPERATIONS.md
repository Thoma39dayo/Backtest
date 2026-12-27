# V3.5 操作與復原

## Windows 11 / PowerShell

使用 Python 3.12，在研究包解壓後的根目錄執行。將私有狀態放在 Git 工作目錄以外。下列 init 建立全新、以當下時間啟用的獨立帳簿。已有 V3.5 檔案時會驗證原鎖。不要用多個副本輪流跑同一實驗。研究包內的 seed 是交付時零觀察快照，僅供核對。

```powershell
py -3.12 -m venv .venv
$py = ".\.venv\Scripts\python.exe"
$state = "$HOME\Paper35"
$job = "terminal\paper35\daily.py"
& $py -m pip install -r terminal\paper35\requirements.txt
& $py $job init $state
& $py $job status $state
Start-Process "$state\Backtest_V35.html"
& $py terminal\paper35\test35.py
& $py terminal\paper35\test_operations.py
& $py terminal\paper35\lifecycle.py
```

如只下載 GitHub 程式，請把原 Backtest_V34.html 放進狀態目錄再執行 dashboard。完整包會自動從 report34 載入舊版。額外歷史核對使用以下指令，日常不需要安裝這些套件。

```powershell
& $py -m pip install -r terminal\robust33\requirements.txt
& $py terminal\trend34\test34.py
& $py terminal\paper35\regression.py report34
& $py terminal\paper35\replay.py report34
```

## 每日操作

1. 在美東收市前完成 init。使用 DATA.md 的已核實日結來源，放到 $state\inbox\YYYY-MM-DD.json 或設定 PAPER_FEED_URL 和選用的 PAPER_FEED_TOKEN。先寫暫存檔再改名。網址指向受信任的 HTTPS 目錄，程式只讀當日檔。無內置供應商或訂閱。
2. 當天收市後至紐約午夜前運行 daily。已收取日結會先撮合上次待執行目標，再按當日資料產生翌日指令。成交為收市後按該日開市價重現的模擬。無盤中掛單。檢查 status 的個別帳戶日期及錯誤，並重新開啟頁面。
3. 完整成功或休市回傳 0。部分帳戶失敗、整體暫停或操作失敗回傳 2。帳戶成功部分仍持久化。alerts.json 是本機監察介面，包含風險和最近錯誤歷史，不會對外發送。檢查歷史錯誤的日期，修正後不會刪除。

```powershell
& $py $job daily $state
& $py $job status $state
& $py $job audit $state
& $py $job dashboard $state
Start-Process "$state\Backtest_V35.html"
```

## 雲端啟動清單（尚未啟動）

[GitHub 官方排程限制](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) 要求 workflow 位於預設分支。手動 workflow_dispatch 同樣要求預設分支有該工作流程。已核對預設分支為 main，未作修改。啟動前先審查 public repo 有權改 workflow 的人員及使用額度。

1. 授權把此版本整合進 main，包含凍結的相依檔。開啟 Actions 並允許官方 checkout。不要把行情、歷史 HTML、私有資料庫、密鑰或帳戶資料提交至公開 Backtest。
2. 指定獨立、可信任的**私有** GitHub 倉庫，製作已有初始提交的 paper-state 分支。新環境用 init，遷移時把完整現有帳簿放在 state/paper.sqlite，先做 audit。不要同時啟用兩個寫入者。可在該私庫放 state/Backtest_V34.html 供合併歷史頁，須有資料儲存權限。
3. 在公開程式庫 Actions secrets 設 PAPER_STATE_REPO（owner/repo）、PAPER_STATE_TOKEN（只限該私庫，Contents 讀寫、Metadata 讀取），以及 PAPER_FEED_URL 和選用的 PAPER_FEED_TOKEN。另可由獲授權的上游直接交付私庫 state/inbox 的日結。不要把 token 寫入 URL。把變數 PAPER35_ENABLED 設為 yes，然後在 Actions → Paper 35 → Run workflow 選 main、init 或 audit。只提供了工作流程，未建立私庫、token 或服務。
4. 週一至五 21:37 及 23:37 UTC 兩次嘗試。日曆按美東檢查休市、夏令時間和提早收市。第二次可重試。手動 daily 也要符合當地時段。以 Actions 的 schedule 事件、成功 push 後的私庫提交、重新 checkout 的 audit 及日誌日期四者核實連續運作。僅見綠色或 skipped 不足以確認。排程可延遲或漏跑，須留意長期無活動停用及憑證到期。
5. 從私人分支下載 state/Backtest_V35.html 本機開啟。頁面是靜態快照，更新後要重新下載。沒有公開 Pages 或常駐網站。GitHub runner 不依賴個人電腦，但上游也必須獨立運作。留意 SQLite 和含舊版的 HTML 大小，提前安排獲授權的私有備份與容量，不能把過大檔案一直推到 Git。

## 事故處理

- 先暫停排程（PAPER35_ENABLED 改為 no），保存現場。停止全部寫入後備份整個狀態目錄，包含可能存在的 journal。不要單獨刪 journal、改鎖、重設餘額或以 init 覆蓋損壞副本。以相同版本 audit 再 status。
- 當日仍可重試。SQLite 中斷會回滾整批。已接受帳戶不會重複成交，若同日改包補交，必須填 correctionReason。已接受帳戶需要更正時，保存原本，另開實驗版本。Git push 失敗先核對私庫最新提交，切勿 force push。若 runner 已丟失而當日未結束，用最新持久副本再跑同日。
- 缺日依日期先後 recover，每次只處理指定舊日。只能延續已建檔帳戶，不能補建歷史起點。補錄日起整條後續路徑標為重建，凍結原有真實日數。要重啟乾淨的 252 日需另行登記。停牌或未解決的權益不能任意消失。
- 如出現雜湊、現金、權益或日期不符，保留出錯副本，在新目錄還原最後驗證備份，先 audit。雲端須將驗證後的私人分支正常提交並再次 audit，才重新開啟排程。無資料時保持暫停。

```powershell
Copy-Item $state "$state-backup-$(Get-Date -Format yyyyMMddHHmmss)" -Recurse
& $py $job audit $state
$missed = Read-Host "First missing NY session YYYY-MM-DD"
& $py $job recover $state --session $missed
& $py $job status $state
```

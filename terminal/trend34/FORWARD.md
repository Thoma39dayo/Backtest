# 252 日紙上觀察

未啟動，沒有內置券商、雲端排程或行情來源。forward.json 綁定策略設定、前版計劃及程式 SHA-256。每組本金 100,000 美元，分開標準及雙倍成本帳本。只接受經核實供應者的同日收市快照。第一份為零日建檔，下一個交易日開市才成交。第 63、126、189、252 日記錄檢查點，回撤達 20% 會標示覆核。達 252 日停止。

安裝 Python 3.12，Windows 另裝 tzdata。從專案根目錄執行。sessions.json 應為已核對的美股交易日 ISO 日期陣列，依次包括起點、252 個觀察日和用於識別月末的下一交易日。程式檢查排序、星期與間隔，不能獨立確認假期。必須在開始前鎖定。每次研究使用新檔，舊帳戶完全分開。

```bash
python terminal/trend34/forward.py init trial.sqlite sessions.json
python terminal/trend34/forward.py watch trial.sqlite inbox
python terminal/trend34/forward.py status trial.sqlite
```

watch 在本機前台每 60 秒檢查下一份 YYYY-MM-DD.json，程式停止即停止監察。單次可用 ingest trial.sqlite inbox/YYYY-MM-DD.json。以完整檔案原子改名放入 inbox。不可追補舊日或改寫已接收快照。缺價或驗證失敗會記入 rejects 並停止，缺檔會等待。SQLite 的 days 表保存快照、決策、執行、資產及雜湊鏈。重複同一快照跳過，內容衝突拒絕。

| 欄位 | 日結資料契約 |
|---|---|
| session、capturedUTC、source | 紐約交易日，收市後 UTC 時間含 Z，來源版本。當日紐約時間 16 時後才受理 |
| verified、actionsReconciled、rf | 兩個布林確認都須為真，RF 為實際單日小數。行情與持倉須在連續、已對賬的總回報單位，不能任意重設基準 |
| quotes | 以代號為鍵，值為當日開市及收市價陣列，涵蓋持有、待交易的證券及 SPY、QQQ |
| etfHistory | SPY、QQQ 分別為截至當日的 200 個收市價，舊至新 |
| members、formation、adv20 | 完整當時成分名單。formation 每股為 126 日前及 21 日前價格陣列，未滿連續歷史填 null。adv20 為各股 20 日平均美元成交金額，包括仍持有的移除股票 |
| P | 以字串 1 和 2 為鍵的舊 P 帳戶日結，每份含 session、basisHash（alpha31/freeze.json 的來源雜湊）、bps（5 或 10）、priorNAV、nav、decisions 及 fills 陣列。起點為 100000，無成交。由原有獨立 P 模擬端提供，缺少日結會阻止整日提交 |

交易日曆、來源簽認及 P 日結真確性仍依賴外部供應者。未實作 P 訊號生成、退市結算或來源簽章認證。test34.py 使用暫存合成資料驗證流程，不能視為研究結果。前向數據累積後才可另作風險配對及統計檢驗。

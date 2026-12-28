# 資料質素與供應契約

V3.4 封存包 SHA-256 為 19e65f99ec7ba1b520de0996553d4be1d6fa27379aed1f9011aadc34755e4c01，72 項清單校驗通過。沒有重抓價格或更改歷史參數。重用 report34/security_master.csv、corrections.csv、quote_check.csv 及 terminal/trend34/DATA.md。FRC、SBNY、WBA 或然分派、缺價、永久證券編號和存活偏差仍有限制。沒有發現可宣稱未檢視的歷史保留樣本。

日曆源自 [NYSE 2026–28 公告](https://ir.theice.com/press/news-details/2025/NYSE-Group-Announces-2026-2027-and-2028-Holiday-and-Early-Closings-Calendar/default.aspx) 和 [NYSE 市場時段](https://www.nyse.com/trade/hours-calendars)。鎖定至 2028 年，另須有下一交易日可供判斷。遇突發休市，供應者須拒絕確認，暫停並另作受控版本。無即時交易所事故監視。

## 私人日結 JSON v3.5

採用單一受信任、已核實的收市日結。來源由營運者核准，並須有行情及儲存權。沒有免費或付費供應商已接通。布林聲明與檔案雜湊只能檢查契約及內容一致性，不能證明供應商提供的資料真確。不能使用測試產生器供正式帳簿。所有時間為帶 Z 或 +00:00 的 ISO UTC。日期按紐約。資料可用時間不得晚於 capturedUTC。

| 欄位 | 要求 |
|---|---|
| session, source, capturedUTC, kind | 交易日、供應者及版本、收市後實際截取時間、observed。recover 另接受 reconstructed |
| verified, calendarConfirmed, actionsReconciled | 三項 true 代表來源已逐項核實，包括交易日與異常停市 |
| bars | 代號至單一證券物件，不得重複鍵。id 為穩定證券編號。session 同日，complete 和 actionsVerified 均須 true，availableUTC 不早於收市。open/high/low/close/volume 為未調整，adjusted、priorAdjusted 為同一總回報基準，priorClose 為上交易日原價。split 是新股數除舊股數，dividend 為每拆後股現金。無行動的 1 和 0 亦須經核實 |
| movementEvidence, unchangedVerified | 開市或收市相對除權基準變動達 30% 須提供證據。同收市、同成交量的在倉證券須額外核實。供應者須另查停牌、過時或缺報 |
| historyDays, etfHistory | 首次及修補缺口時提供 200 個連續交易日，包括當天。SPY 和 QQQ 各 200 個總回報收市價，舊至新。其後可只傳每日新報價，由上一日 windows 比例銜接。無法銜接不生成所需訊號 |
| rf, rfSource, rfUTC | 與 V3.4 相容的單日小數、來源及可用時間。不得把年息直接當作日息。S 不計息，需計息的現金缺資料即停。不以其他年息假定代替 |
| members, membershipVerified, asOf, universeUTC | M35/B 使用當日已知完整 S&P 500 名單，確認旗標、同日日期及不晚於收市的可用時間。formation 於選股日逐一提供 126、21 日前可比價格，歷史確實不足才用 null。adv20 為持有及新目標股的 20 日平均美元成交額 |
| aliases, mappingEvidence | 原代號對新代號及對應證據，須同一永久 ID。verifiedSectors 只接受已核對行業 |
| settlements | 當日開市前已生效且可用的最終現金結算，以原代號為索引（改名後用新代號）。含 id、evidence、session、availableUTC、final=true、cashPerShare。須有明確證據才可填零。複雜換股、未定權益及停牌要停帳，不自動估價 |
| P | 以字串 1 和 2 索引。每個含 session、basisHash（V3.4 鎖內 alpha31/freeze.json 的 SHA-256）、bps 5 或 10、priorNAV、nav、ledger。ledger 須有完整 cash、positions（quantity, basis 為總成本, price）、pending、fills、events、累計 realized、dividends、interest、fees。fills 包括 symbol、quantity、expected、simulated、fee、賣出 pnl。events 用 symbol 配 settlement 或 split、dividend、reinvestPrice。首日空倉，無成交。無法核實舊 P 盤中模擬時不可用近似訊號 |
| correctionReason | 同日部分帳戶已接受後，若提交不同資料補齊其餘帳戶，必須解釋原因 |

前一收市價除拆股倍數再減股息，作為除權基準。總回報價格比須與當日原價相對該基準的變化相符（相對容差 0.005%）。持倉以原價單位表示，除息按該基準即時再投資，增加股息收入和成本基礎，不另加現金。這是 V3.4 總回報模型，與實際派付日、稅務或券商 DRIP 可不同。費用含在成本及已實現損益。基本 5 bps 為綜合成本，沒有獨立點差或佣金估計。股票額外衝擊為 min(20,25 × sqrt(訂單美元 / 前日 ADV20)) bps。雙倍帳同時放大兩者。預期價為上次決策的收市參考，隔夜跳空與除權均會影響成交差。

paper.sqlite 的 raw 存原始 bytes、擷取時間與 SHA-256，validated 存每帳已接受來源及索引，windows 存連續復權窗口，days 存帳簿與雜湊鏈，errors、checks、runs 存拒絕、評核與健康。原始包內保留修正理由與代號證據。此設計防誤改，不能抵禦擁有檔案及程式完全控制權的人。啟用前應抽查上游 PIT 樣本、歷史調整因子及企業行動。

# 變更紀錄（CHANGELOG）

本檔透過 git 同步，供多台電腦查閱歷史紀錄。

---

## 2027-01-01　網頁 v1.51.2／小工具 v1.71.2 未結案清單只留一個分頁

### 問題描述
使用者指定：清單只要「未結案」一個分頁，測試案件由程式自己記錄就好。

### 根本原因
需求調整。原本有「未結案」「測試案件」「各分隊件數」三個分頁。

### 修改的檔案與內容
- `tools/ems-report/openRevisionList.mjs`、`config.mjs`：只產「未結案」分頁；測試案件仍記在追蹤清單（`testCase`）持續重看，終端機印件數。
- 網頁 `openRevisionExport.ts`、`openRevisionLogic.ts`、`OpenRevisionPanel.tsx`：下載的檔案同樣只有一個分頁，面板寫測試案件件數。
- 測試同步；`docs/SPEC.md` v1.51.2、`docs/TOOLS_SPEC.md` v1.71.2。

### 注意
正在執行的監看要重開才會套用，下一次自動產出是 2027-02-01 中午。

---

## 2027-01-01　網頁 v1.51.1／小工具 v1.71.1 改成測試案件的另外放一張表

### 問題描述
使用者指定：已改成測試案件的另外放一張表，不要跟未結案混在一起；但期間內的測試案件仍要重看，有沒有從測試改回正式卻沒結案。

### 根本原因
需求調整。v1.71.0 查得到測試案件了，但仍當成還沒結案，繼續追並列在清單上。

### 修改的檔案與內容
- `revisionLookup.mjs`：新增 `isTestCase()`；`config.mjs`：新增 `testStatusMarker`、`testRecheckMonths`、`openList.testStates`、`testSheetName`。
- `revisionCheck.mjs`、`revisionTrack.mjs`：測試案件標成新狀態 `testCase`，不算未結案、不比對；上個月 1 日起解鎖的每次確認都重看，改回正式就恢復追蹤。
- `openRevisionList.mjs`：Excel 多「測試案件」分頁。
- 網頁 `openRevisionLogic.ts`、`openRevisionExport.ts`、`OpenRevisionPanel.tsx`、`constants.ts`、`unlockRequestService.ts` 與型別：同步加「測試案件」分頁與件數。
- 補測試；`docs/SPEC.md` v1.51.1、`docs/TOOLS_SPEC.md` v1.71.1。

### 驗證
- 工具測試 717 項、值班監看測試 20 項全過，網頁編譯通過。
- 2027-01-01 22:31 在使用者電腦實跑：未結案 4 件、測試案件 6 件分兩張；已標成測試案件的 6 件有重看，目前都還是測試案件。
- **未驗證**：測試案件改回正式案件後恢復追蹤，目前沒有實例，只有自動測試驗過「會重看」。網頁下載的兩個分頁只通過編譯，還沒實際下載看過。

---

## 2027-01-01　網頁 v1.51.0／小工具 v1.71.0 未結案清單：查不到的先確認清楚，加申請人欄

### 問題描述
第一次自動產出的清單，使用者反映三點：備註看不懂；「還沒確認過結案狀態」的為什麼不確認完再給；第一張表要直接看到申請人。
並指出改成測試案件的其實查得到，要勾「是否為測試資料」。

### 根本原因
- 結案確認只用 TEMSIS 查一般案件。同仁把案件改成測試案件後，不勾「是否為測試資料」就查不到，程式卻寫成「可能已刪除」。
- 查不到或查詢出錯時只記在本機，沒寫回工單，所以清單寫成「還沒確認過」，其實是查過但沒查到。
- 不是跳轉太快：紀錄檔顯示條件都有填進去、也等到結果頁換新、沒找到還多等一輪才判定。

### 修改的檔案與內容
- 新增 `tools/ems-report/revisionLookup.mjs`：一般 → 測試案件 → 以派遣案號進案件逐張核對，並產生備註。
- `revisionCheck.mjs`：改用上面的找法；查詢出錯的同一輪最後再試一次；沒查到的結果也寫回工單。
- `revisionTrack.mjs`：以前標成「系統查不到」的用新方法重查一次；寫上雲端的欄位加 `lookup`、`checkNote`。
- `openRevisionList.mjs`、`unlockQueue.mjs`、`config.mjs`：清單加「申請人」欄、備註改寫；新增 `testData`、`caseStatusColumns`、`lookupVersion`。
- 網頁 `openRevisionLogic.ts`、`OpenRevisionPanel.tsx`、`UnlockPage.tsx`、`unlockRequestService.ts` 與型別：同步欄位與備註；這次沒查到狀態的不再顯示成「案件未結案」。
- 新增 `revisionLookup.test.mjs`，補 `openRevisionList.test.mjs`、`revisionTrack.test.mjs`；`docs/SPEC.md` v1.51.0、`docs/TOOLS_SPEC.md` v1.71.0。

### 驗證
- 工具測試 715 項、值班監看測試 20 項全過，網頁編譯通過。
- 2027-01-01 22:20 在使用者電腦實跑：原本查不到的 6 件（4 件標成可能已刪除、2 件寫還沒確認過）勾了「是否為測試資料」後**全部查到**，狀態都是「已填寫(測)」；11 件全數確認到，清單重新產出。
- **未驗證**：進案件逐張核對那一段（這次沒有用到）只有自動測試，還沒在真的系統上跑過。

---

## 2027-01-01　網頁 v1.50.2／小工具 v1.70.0 每月鎖定後直接產出未結案清單

### 問題描述
使用者要求：每月自動鎖定之後，要自動算出還有誰沒完成結案，並直接產出清單。

### 根本原因
自動鎖定只擋新的申請，沒有連動清單。原本要自己到網頁按「立即比對」、等完成，再按「下載 Excel」。

### 修改的檔案與內容
- 新增 `tools/ems-report/openRevisionList.mjs`：判斷該產哪個月、篩選、產 Excel（未結案、各分隊件數兩個分頁）、一個月只產一次、失敗隔 30 分鐘再試、不覆蓋同名檔案。
- `tools/ems-report/unlockWatch.mjs`、`tools/duty-watch/index.mjs`：每月 1 日 12 點鎖定後，先確認一輪結案再產出；掉線時等重新登入後補做。
- `tools/ems-report/unlockQueue.mjs`：新增 `fetchOpenRevisionRequests()`；`config.mjs`：新增 `UNLOCK.revision.openList`、`PATHS.openListStateFile`。
- `src/components/OpenRevisionPanel.tsx`：面板補上自動產出的說明。
- 新增 `openRevisionList.test.mjs`，`unlockWatch.test.mjs` 加 4 項；`docs/SPEC.md` v1.50.2、`docs/TOOLS_SPEC.md` v1.70.0（2.15）。

### 驗證
- 工具測試與值班監看測試全過；以真實雲端工單試產到暫存資料夾成功。
- **未驗證**：12 點整由監看自動觸發的實際情形。正在執行的監看要重開才會有這個功能。

---

## 2026-12-30　網頁 v1.50.1／小工具 v1.69.1 每月自動鎖定改為 1 日中午 12 點

### 問題描述
使用者指定：解鎖工單每月自動鎖上個月（含）以前的時間，由 1 日上午 9 點改為 1 日中午 12 點。

### 根本原因
需求調整，不是程式錯誤。頁首原本把「上午」寫死在畫面文字裡，只改數字會變成「上午 12 點」，一併處理。

### 修改的檔案與內容
- `src/config/constants.ts`：`UNLOCK_AUTO_LOCK.hour` 9 → 12。
- `firebase/firestore.rules`：`autoLockedThroughMonth()` 由伺服器時間往回推 1 小時改為 4 小時（＝台灣時間往回推 12 小時）。
- `tools/ems-report/config.mjs`：`UNLOCK.lock.autoLock.hour` 9 → 12；`unlockQueue.mjs` 註解同步。
- `src/lib/unlockLockLogic.ts`：新增純函式 `formatHourLabel()`（上午／中午／下午），`UnlockPage.tsx`、`UnlockLockPanel.tsx` 改用它。
- `tools/ems-report/unlockQueue.test.mjs`、`scripts/rules.test.mjs`：時間邊界改為 12 點。
- `docs/SPEC.md` v1.50.1、`docs/TOOLS_SPEC.md` v1.69.1。

### 注意
正在執行的監看程式與已複製出去的可攜版仍是 9 點，要重開監看、更新可攜版才會套用。

---

## 2026-12-28　小工具 v1.69.0 可攜版分資料夾放，指定拿掉的功能設防呆

### 問題描述
- 可攜版的捷徑與一百多個程式檔平放在一起，不好找；使用者要求依用途分資料夾。
- 使用者再拿掉「未結案案件統整」，並要求把拿掉的功能記錄下來，避免以後又打包進去。

### 根本原因
- 打包時把程式檔與捷徑放在同一層。
- 「不要放」只寫在文件裡擋不住：之後補捷徑的人（或程式）看到缺了，很容易當成漏掉而加回去。

### 修改的檔案與內容
- `scripts/make-portable.ps1`：捷徑分成解鎖／報表／STEMI篩檢／檢查與設定，程式檔收進 `program/`，多一份說明.txt；
  舊的平放版自動整理（帳密與產出保留）；新增 `$excludedFeatures`（線上解鎖工單、救護預警統計、未結案案件統整），加回去會打包失敗；
  漏複製 `program/` 時捷徑會說明；更正監看試跑的說明文字。
- `tools/ems-report/config.mjs`：`FEATURE_ROOT` 改為 `resolveFeatureRoot()`／`resolveFeatureDir()`，可攜版的產出放在分類裡的捷徑旁邊；原本電腦的位置不變。
- 新增 `tools/ems-report/featureDirs.test.mjs`；`docs/TOOLS_SPEC.md` v1.69.0（0.6、0.11）。

### 驗證
- 工具測試 696 項、值班監看 20 項全過。舊版就地整理後 `.env` 內容不變；從零打包時帳密空白。
- 複製到別的資料夾、拿掉系統 Node.js 後，從各分類實跑四支捷徑，Chrome 與 Edge 開到登入頁、雲端工單登入成功。
- 三個拿掉的功能逐一試著加回去，都會讓打包失敗。
- **未驗證**：登入救護系統之後的流程（要本人輸入驗證碼）、公家電腦的實際環境。

---

## 2026-12-28　小工具 v1.68.4 可攜版拿掉兩支捷徑

### 問題描述
使用者指定可攜版不要「線上解鎖工單」與「救護預警統計」。

### 根本原因
用不到：前者由自動監看涵蓋，後者包含在月度報表裡。

### 修改的檔案與內容
- `scripts/make-portable.ps1`：不再產生這兩支，重新打包到舊資料夾時會刪掉舊的。原本電腦 `捷徑/` 底下的不變。
- `docs/TOOLS_SPEC.md` v1.68.4（0.6）。

---

## 2026-12-28　小工具 v1.68.3 可攜版補齊，準備拿到公家電腦測試

### 問題描述
使用者近期要在公家電腦測試可攜版。檢查發現：現有那包是 9 月 8 日打的，缺 25 支程式與照片辨識套件，月度報表與 STEMI 篩檢沒有捷徑；
規格書寫有的兩支「檢查試算表」捷徑，打包腳本其實沒有產生。

### 根本原因
- 打包腳本沒有跟著後來新增的功能更新。
- 照片辨識的語言資料存不下來：`out/ocr-cache/` 不存在時 tesseract.js 不會自己建，寫入失敗又只寫在被關掉的紀錄裡，
  所以每次執行都重新下載（原本的電腦也一樣），連不到下載網站的電腦就完全不能辨識。
- `.env` 範本少了心電圖申訴表網址，月報會少套用申訴。

### 修改的檔案與內容
- `tools/ems-report/ekgOcr.mjs`：先建快取資料夾；新增 `prepareOcrLanguage()` 供打包時預先下載。`config.mjs`：更新註解。
- `scripts/make-portable.ps1`：新增七支捷徑（月度報表、STEMI 四支、試算表檢查兩支）、預先放入語言資料、帶上操作備忘、
  `.env` 補申訴表欄位、捷徑設 `NODE_USE_SYSTEM_CA=1`、監看捷徑提醒一次只開一台。
- `src/components/LocalToolsGuide.tsx`：建立可攜版的捷徑位置更正為「捷徑 \ 不常用」。
- `docs/TOOLS_SPEC.md` v1.68.3（0.6、3.4.2、10.2）。

### 驗證
- 重新打包後複製到專案外、路徑含空格與中文的資料夾，並拿掉系統的 Node.js：63 支模組載入、Chrome 與 Edge 開到登入頁、
  雲端工單登入與讀取、兩份試算表讀取、語言資料不重新下載，全部通過。`npm run tool:ems:test` 693 項全過。
- **未驗證**：登入救護系統之後的流程（需要本人輸入驗證碼）、公家電腦的網路與軟體限制。

---

## 2026-12-24　網頁 v1.50.0 標案改成卡片（金額比較＋時間軸），救護數據加摘要、去年同期、目標與數字來源

### 問題描述
使用者試用 v1.49 後覺得標案「很怪」：新增一筆變成要填標案名稱、開始日、結束日、進度。實際要的是歷年預算額度、目前核銷進度、
各個重大時間點，時間要有時間條、金額要有明顯的比較。其他數據也要依實際用途設計。確認後的需求：
- 標案一案一張卡片；核銷每次記一筆；時間軸列招標、決標、履約起訖，要能記有沒有後擴、幾年，其他日期自己加。
- 救護數據主要是長官臨時要各種區間的數字時直接匯出，也讓辦公室的人看一眼就知道目前多少；要跟去年同期比、看走勢、看比率和目標、貼進報告；
  並標記數字是哪個時間點輸出的、當初的用途，才知道哪些可信。

### 根本原因
- v1.49 把標案當成「一筆一列」的清單，年度、金額、日期只是並排的欄位，看不出歷年比較與進度。
- 數字只存最後的值，沒有記來源；同一個月不同時間輸出的數字不同時，無從判斷該信哪個。

### 修改的檔案與內容
- 新增 `src/types/tender.ts`、`src/config/tenders.ts`、`src/lib/tenderLogic.ts`、`src/services/tenderService.ts`、`tenderExport.ts`、`src/hooks/useTenders.ts`、
  `src/components/tender/`（卡片、金額長條、時間軸、核銷、編輯對話框）；首頁與數據紀錄頁都放標案區。
- `firebase/firestore.rules`：新增 `tenders`，業務人員共用、刪除僅管理員。
- 新增 `src/lib/datasetSource.ts`（來源、歷史、未滿月判斷）、`datasetSummary.ts`（去年同期、目標、摘要、複製內容）、
  `src/components/dataset/ReportPanel.tsx`、`ReportSummary.tsx`、`Sparkline.tsx`、`TrendChart.tsx`、`ReportItemDialog.tsx`、`src/services/clipboard.ts`。
- `src/services/datasetService.ts`：登錄與修改都以交易寫入，記來源並把改掉的數字留進歷史；`datasetExport.ts` 多「資料來源」分頁，產檔共用部分移到 `workbook.ts`。
- `src/components/dataset/PeriodReportTable.tsx`：登錄時填輸出日期與用途、可直接加比率；`DatasetFieldEditor.tsx`：設定目標。
- `src/config/datasets.ts`：「整段」改為「摘要」並設為預設；救護數據範本加 OHCA 件數與康復出院率；拿掉「標案」範本。
- `HomeDataSection.tsx`：v1.49 建的標案清單可一鍵轉成標案卡片，原表封存。
- `scripts/dataset.test.mjs`、`rules.test.mjs`；`docs/SPEC.md` v1.50.0（2.2、2.11、2.12、3、5）。

### 驗證
- `npm run test:dataset` 30 項、`npm run test:rules` 199 項全過，`npm run build` 成功。
- 在本機模擬資料庫用管理員帳號操作：新增標案、補以前年度、記核銷、超支、10 個日期的時間軸、舊清單轉換、兩種 Excel、
  救護數據貼上兩年份、來源與歷史、去年同期、目標、複製表格／文字／圖、手機寬度；另測連打與兩個視窗同時填同一個新月份，沒有掉資料。
  一般使用者的權限只由安全規則測試涵蓋。

---

## 2026-12-24　網頁 v1.49.0 數據直接顯示在首頁，每月數字可就地登錄，輸出可選月／季／年／自訂範圍

### 問題描述
v1.48 的數據紀錄要點進單張表才看得到內容，每月數字得一筆一筆用表單新增，篩選只能選年度。使用者要的是：
標案（年度、經費、期程）與救護數據（OHCA 康復出院、STEMI 人數、處置件數）在首頁就看得清楚；可能只記某幾個月，但輸出要能選月、季、年或自訂範圍；要方便新增、方便看。

### 根本原因
- v1.48 把所有數據都當成「一筆一列」的清單。每月數字真正好讀、好填的形式是「一列一個項目、一欄一個月」。
- 沒有「年度」這種欄位，也沒有記錄每個項目跨月時該合計還是平均。

### 修改的檔案與內容
- 新增 `src/lib/datasetReport.ts`：期間換算、總表彙總（只記部分月份時標出「2/3 個月」）、登錄內容整理成每月一筆。
- 新增 `src/components/dataset/HomeDataSection.tsx`（首頁數據區）、`PeriodReportTable.tsx`（總表與格子登錄、貼上一整塊、加項目）、
  `PeriodRangePicker.tsx`、`ReportUnitTabs.tsx`、`DatasetRecordDialog.tsx`；`src/pages/HomePage.tsx` 插入數據區。
- `src/types/dataset.ts`、`src/config/datasets.ts`：`year` 欄位、`aggregation`、`layout`、`pinned`、期間與總表型別；新增「救護數據（每月）」「標案」範本，拿掉「每月件數」。
- `src/lib/datasetValue.ts`、`datasetPaste.ts`、`datasetStats.ts`：年度解讀、期間篩選取代年度篩選。
- `src/services/datasetService.ts`：`saveMonthWrites` 以交易寫入，舊表讀取時補預設值；`datasetExport.ts`：多張總表下載成多個分頁。
- `src/hooks/useDatasets.ts`、`src/pages/DatasetDetailPage.tsx`（新增「總表」分頁）、`NewDatasetPage.tsx` 與 `src/components/dataset/` 其餘元件配合調整。
- `scripts/dataset.test.mjs`：增為 21 項。安全規則沒有變動。
- `docs/SPEC.md` v1.49.0（2.2、2.7、2.11、3、5）。

### 開發中抓到並修正的錯誤
- 新月份連續快速填好幾格時，後面的格子偶爾被資料庫拒絕、沒有存進去：前一格還在建立那個月，後一格又用「新建」去寫同一筆，規則視為竄改建立時間而擋下。
  改成存檔排隊，寫入時以交易先確認該月是否已建立；沒存成功的格子標紅。

### 驗證
- `npm run test:dataset` 21 項全過、`npm run build` 成功。安全規則沒有改，未重跑 `test:rules`。
- 在本機模擬資料庫實際操作一輪：範本建表、標案貼上、首頁登錄（Enter／Tab、看不懂的內容、貼上一整塊、加項目）、月／季／年／整段、自訂範圍、
  下載 Excel、首頁新增與修改標案、手機寬度。另外測了新月份四格連打、兩個視窗同時填同一個新月份（三個月），都沒有掉資料或變成兩筆。
  只用管理員帳號操作過畫面。

---

## 2026-12-24　網頁 v1.48.0 新增「數據紀錄」：欄位自訂的數據表，統計圖表自動產生

### 問題描述
使用者想在網頁裡有個地方記錄各項數據，但數據的形式有很多種，不知道怎麼設計才能靈活增減、查看使用。

### 根本原因
網頁原本每種資料都是寫死的欄位，多一種數據就要改程式。數據形式不固定時，欄位本身必須是資料而不是程式。

### 修改的檔案與內容
- 新增 `src/types/dataset.ts`、`src/config/datasets.ts`：數據表、欄位、資料、統計的型別；欄位種類、五種範本、上限、圖表尺寸。
- 新增 `src/lib/datasetValue.ts`：民國／西元日期月份、數字解讀，自動計算，欄位檢查。讀取時才依欄位種類解讀，換種類不動舊資料。
- 新增 `src/lib/datasetPaste.ts`：Excel 貼上解析（引號、格內換行、大標題、合計列）、猜欄位種類、依欄名對應、略過重複。
- 新增 `src/lib/datasetStats.ts`：篩選、排序、分組統計、橫向展開、刻度。比率先合計再相除；沒記的月份補空不補 0。
- 新增 `src/services/datasetService.ts`、`datasetExport.ts`、`src/hooks/useDatasets.ts`。
- 新增 `src/components/dataset/`、`src/pages/DatasetsPage.tsx`、`NewDatasetPage.tsx`、`DatasetDetailPage.tsx`；`src/App.tsx`、`Layout.tsx` 加路由與導覽。
- `src/components/Layout.tsx`：手機上導覽選單自成一列（原本被擠成一直排，佔掉近半個畫面）。
- `src/components/ui.tsx`：新增 `INPUT_BASE_CLASS`（不含寬度；`INPUT_CLASS` 加 `w-auto` 會被 `w-full` 蓋過）；`FieldLabel` 多 `htmlFor`。
- `firebase/firestore.rules`：新增 `datasets` 與子集合 `records`，業務人員共用、刪除僅管理員。
- 新增 `scripts/dataset.test.mjs`（`npm run test:dataset`）；`scripts/rules.test.mjs` 加數據紀錄 22 項。
- `docs/SPEC.md` v1.48.0（2.7、2.11、3、5）。

### 驗證
- `npm run test:dataset` 15 項、`npm run test:rules` 187 項全過。
- 在本機模擬資料庫實際操作一輪：貼上 Excel 建表、新增、修改、再次貼上（略過重複、新增欄位）、兩種下載、三種圖表、移除與恢復欄位、刪除、手機寬度。
  只用管理員帳號操作過畫面；一般使用者的權限由安全規則測試涵蓋。

---

## 2026-12-18　小工具 v1.68.2 STEMI 篩檢新增「只看傳輸紀錄」模式

### 問題描述
2026-12-17 23:11 起完整執行 114/11～115/11，到 12-18 06:46 左右跑到 115 年 3 月第 103 件時登入逾時（「找不到名為 contentFrame 的 frame」連續 5 件 → 自動中止）；
約 7.5 小時篩了約 1,000 件，每件約 30 秒（幾乎每件都走上傳）。重新登入後續跑正常，進度沒有損失。照這個速度整段期間要跑二十多個小時。
各月執行心電圖件數：114/11＝150、114/12＝233、115/1＝278、115/2＝237、115/3＝282。
使用者看到要跑這麼久之後決定：先單純算傳輸紀錄 AI 判讀有 STEMI 的就好。

### 根本原因
- 傳輸紀錄的 AI 判讀 114 年 12 月中才開始有（114/11 整月 AI 兩欄全空白）。
- AI 欄實際只出現過三種字樣：AI 判讀狀態「成功」（901 列／620 件）、AI 輔助判讀「STEMI」（53 列／39 件）、AI 輔助判讀空白（848 列／581 件）——
  **AI 判讀過、沒判成 STEMI 時，AI 輔助判讀欄是空白**。現行規則把「狀態成功＋判讀空白」當成還沒判讀，於是幾乎每件都去看上傳。
- 這類案件裡有二十來件（到 115/3 為止，同期這類案件六百多件）上傳的「12導程心電圖」json 檔寫著 `*** STEMI ***`（心電圖機自己的判讀），
  與系統 AI 不一致；這些該不該算還待使用者決定，所以**完整篩檢的規則不動**，另加一個只看傳輸紀錄的模式。

### 修改的檔案與內容
- `tools/ems-report/ekgStemi.mjs`：
  - 新增純函式 `toAiOnlyOutcome`：用存下來的 `ai.rows` 換算成「只看傳輸紀錄」的版本——`assessAiRows` 有結論照用；沒有結論但有一列的 AI 判讀狀態有值且不是判讀中／失敗（`isPendingAiValue`）→ 非 STEMI；其餘 → 查無判讀結果（依據接「（只看傳輸紀錄，沒有看上傳）」）。不採用人工判定（`manual` 設 null）、`files` 為空、執行出錯原樣回傳、不改傳入物件。
  - 新增純函式 `prepareReportOutcomes`：產出前依模式整理（`aiOnly` 逐件換算；一般模式拿掉 `uploadsSkipped` 且沒有人工判定的，統計算「還沒篩」）。
  - `reassessFromStoredAi`：重算出 AI 結論時拿掉 `uploadsSkipped`（其他欄位與以前相同）。
  - `StemiOutcome` 型別補 `uploadsSkipped?`。
- `tools/ems-report/ekgStemiFlow.mjs`：`runStemiScreening` 多選項 `aiOnly`，經 `screenMonth` → `screenWithRetry` → `screenOneCase`（`ScreenOptions.skipUploads`）；`skipUploads` 時 AI 沒結論就不看上傳，回傳查無判讀結果並標 `uploadsSkipped: true`。`isSettled` 多參數 `aiOnly`：一般模式不把 `uploadsSkipped` 當已篩（之後完整篩檢會補看上傳），沒有這個欄位的舊進度判斷與以前完全相同。
- `tools/ems-report/ekgStemiReport.mjs`：`stemiReportPath` 多第三個參數 `aiOnly`（檔名接 `-只看傳輸紀錄`，試跑時接在 `-試跑` 後面）；`buildStemiWorkbook` 多可選 `aiOnly`，說明分頁最前面寫這一版的定義。
- `tools/ems-report/config.mjs`：`STEMI` 加 `aiOnlySuffix`、`aiOnlyDefinition`；`logicVersion` 不動。
- `tools/ems-report/index.mjs`：新增 `--ai-only`（`CliOptions.aiOnly`）；`runStemiCommand` 在 aiOnly 時印說明、不讀人工判定、把 `aiOnly` 傳下去；`writeStemiOutputs` 先 `prepareReportOutcomes` 再統計與寫檔，aiOnly 時 Excel 統計表下方寫定義（與不完整的說明並存）、終端機另印一行定義、不提醒填判定；檔頭用法補一行。`--check`／`--temsis=` 仍優先走驗證模式。
- `tools/ems-report/ekgStemi.test.mjs`：新增 `toAiOnlyOutcome`（4 項）、`prepareReportOutcomes`、`stemiReportPath`、只看傳輸紀錄的說明分頁、`reassessFromStoredAi` 拿掉 `uploadsSkipped` 的測試（號碼都是虛構流水號）。
- 新增 `捷徑/心電圖STEMI篩檢/STEMI篩檢-只看傳輸紀錄.bat`（純 ASCII＋CRLF，執行 `stemi --ai-only`）；`說明.txt` 改成「四支捷徑」並補這一支的白話說明、會跑多久段補上實況。
- `tools/ems-report/README.md`：捷徑表、指令列、目前進度。
- `docs/TOOLS_SPEC.md` v1.68.2：10.2、10.3、10.4、10.5、10.6、10.8、10.9 補上 `--ai-only`；10.10 依完整執行的實況更新；新增 10.12「完整執行的實況與『只看傳輸紀錄』模式」。

### 驗證
- `npm run tool:ems:test`（含 lint）693 項全過（第一次跑遇到 Node 測試執行器偶發的 `Unable to deserialize cloned data`，重跑全過）。
- **只跑了單元測試，這個模式還沒對實際系統跑過。** 不加 `--ai-only` 時，沒有 `uploadsSkipped` 的進度行為與以前完全相同。


### 同日後續：分月多視窗跑完全期間
- 使用者決定「心電圖檔或圖片寫 STEMI 的也要算入」，所以全期間仍用完整篩檢（不用 `--ai-only`），改成一個月一個視窗同時跑（115/4～115/11 共 8 個程序，各自 `--fresh-login`）。
- **發現**：同一帳號同時匯出名單時系統會給錯——5 月的程序拿到 6 月的名單而連續查不到、7 月的名單多 4 件。逐件查詢沒有互相干擾（全部案件的量測時間都對得上案件日期）。同時跑時約 5% 的案件當下查不到，事後用單一視窗重跑整段期間全數查回。
- **收尾**：單一視窗重新匯出 13 個月名單、重查出錯案件、合併報表。最終 3,420 件、判讀 STEMI 211 件（傳輸紀錄 AI 137、上傳的心電圖 74）、疑似 39、無法判定 78、還沒篩檢 0。
- 程式沒有為多視窗另外改動；做法與注意事項（匯出不可同時進行、收尾必須單一視窗重抓名單）寫在 TOOLS_SPEC 10.13。

---

## 2026-12-17　小工具 v1.68.1 STEMI 篩檢補診斷訊息、新增指定案件驗證

### 問題描述
使用者第一次跑 `STEMI篩檢-試跑5件.bat`（期間 114/11～115/11）：114 年 11 月母體 150 件（已排除 OHCA 4 件），篩了 5 件。
5 件的傳輸紀錄都找得到有 AI 欄的表，但「AI 判讀狀態」「AI 輔助判讀」兩欄都沒有值，全部改走上傳；
上傳清單各有 1～2 張設備連動上傳的 12 導程 png，OCR 都判成「看得出是心電圖，沒有 STEMI 標示」→ 5 件都是非 STEMI，走上傳每件約 30 秒。
終端機只印「傳輸紀錄沒有 AI 判讀的資料」，分不出是真的空白還是沒讀到；使用者說 114 年 11 月當時已經有 AI 判讀了。
使用者同日提供一件確定是 STEMI 的傳輸紀錄畫面：AI 判讀狀態是純文字「成功」、AI 輔助判讀是紅色純文字「STEMI」、EKG 欄是 jpg 檔名的超連結。

### 根本原因
- `readAiRows` 有寫註記（`ai.note`），但 `screenOneCase` 的依據與終端機用的是 `assessAiRows` 的泛用句，註記沒有被印出來；
  而且 AI 兩欄空白時，註記也沒有交代那張表裡到底有沒有傳心電圖（EKG 欄有沒有值）。
- 一般篩檢只要 AI 有結論就不看上傳，AI 寫著 STEMI 的案件永遠不會走到上傳那條路；試跑的 5 件又都不是 STEMI，
  所以「AI 欄讀不讀得到 STEMI」「上傳的心電圖認不認得出 STEMI」兩件事都還沒驗證過，需要能拿指定的案件強制兩條路都走一次。

### 修改的檔案與內容
- `tools/ems-report/ekgStemiFlow.mjs`：
  - `readAiRows`：AI 兩欄都沒有值時再數一次 EKG 欄有值的列數（新增 `countEkgRows`，只取列數），註記改寫成「傳輸紀錄有 N 列傳了心電圖（EKG 欄有值），但 AI 兩欄都是空白」或「傳輸紀錄裡沒有心電圖的列（EKG 欄與 AI 兩欄都是空白）」；回傳多 `ekgRows`（其他提早結束的情形為 0）。
  - `screenOneCase`：沒有 AI 結論時依據與終端機優先用 `ai.note`；讀到 AI 資料時多印「傳輸紀錄：N 列有 AI 資料」；新增選項 `{alwaysInspectUploads}`（預設 false＝行為不變），為 true 時 AI 有結論也照樣看上傳、回傳多帶 `aiVerdict`／`fileVerdict`；組上傳結果的部分拆成 `uploadOutcome`。`screenWithRetry` 把選項往下傳。
  - 新增匯出 `runStemiCheck`（指定案件驗證）：逐件由 TEMSIS 推查詢月份、分隊寫「指定案件」，兩條路都看並印出傳輸紀錄每一列（量測時間｜AI 判讀狀態｜AI 輔助判讀）、兩條路各自的結論、看了哪些檔；不查母體、不寫 Excel、不記進度；`finally` 收掉 OCR。
- `tools/ems-report/ekgStemi.mjs`：新增純函式 `monthRangeOfTemsis`（22 碼數字、前 8 碼 `YYYYMMDD` → 那個月的 `MonthRange`，格式不對回 null）；`StemiOutcome.ai` 型別補 `ekgRows?`。判讀規則沒變，`STEMI.logicVersion` 不動。
- `tools/ems-report/unlock.mjs`：`promptTemsisList` 多一個可選的標題參數（預設仍是解鎖那句，解鎖不受影響）。
- `tools/ems-report/index.mjs`：新增 `--check`（`CliOptions.check`）；`stemi --check` 或 `stemi --temsis=A,B` 走驗證模式（`runStemiCheckCommand`：沒給 TEMSIS 就當場貼，不問期間、不讀判定、不寫 Excel），跑完印每件一行的彙總（`printStemiCheckSummary`）；檔頭用法補兩行。
- `tools/ems-report/ekgStemi.test.mjs`：新增 `monthRangeOfTemsis` 測試（正常、前後空白、長度不對、非數字、月份 0／13、年份超出範圍，號碼都是虛構流水號）。
- 新增 `捷徑/心電圖STEMI篩檢/STEMI篩檢-指定案件驗證.bat`（純 ASCII＋CRLF，執行 `stemi --check`）；`說明.txt` 改成「三支捷徑」並補第三支的白話說明。
- `tools/ems-report/README.md`：捷徑表加第三支、指令列寫法加兩行、目前進度改成「試跑流程通了，但還沒用已知 STEMI 的案件驗證過，請先跑指定案件驗證」。
- `docs/TOOLS_SPEC.md` v1.68.1：10.2 捷徑表與指令列、10.3 補 EKG 欄列數的診斷註記、10.8 模組職責、10.9 測試、10.10 依試跑結果把已確認的移出；新增 10.11「第一次試跑與指定案件驗證」。

### 驗證
- `npm run tool:ems:test`（含 lint 與真瀏覽器 DOM 測試）685 項全過（第一次跑遇到 Node 測試執行器偶發的 `Unable to deserialize cloned data`，與這次改動無關，重跑全過）。
- **對實際系統跑過指定案件驗證**（2026-12-17）：使用者提供的一件已知 STEMI 案件，傳輸紀錄讀到「成功｜STEMI」→ STEMI；上傳清單的 12 導程心電圖 json 檔讀到 `*** STEMI ***` → STEMI，兩條路都認得出。
- **第二次試跑 5 件**（114 年 11 月）：新的註記顯示 5 件都是「傳輸紀錄有心電圖（EKG 欄有值），但 AI 兩欄都是空白」，確認是系統當時沒寫 AI 判讀、不是程式讀不到；5 件都走上傳的 png，其中 1 件 OCR 讀到 STEMI 標示。
- 還沒確認的：png 上的 STEMI 標示 OCR 會不會漏讀（漏讀會落到「非 STEMI」），AI 兩欄空白的月份 STEMI 件數可能偏低（TOOLS_SPEC 10.10）。

---

## 2026-12-17　小工具 v1.68.0 新增心電圖 STEMI 篩檢（可選期間、逐月統計）

### 問題描述
使用者要統計一段期間（這次是 114 年 11 月～115 年 11 月，13 個月、約 3,500 件）有做心電圖的案件，
每個月各有幾件、其中幾件被判讀為 STEMI。人工一件一件點開傳輸紀錄與上傳的心電圖不可行。

### 根本原因
既有工具只有月報的 12 導程心電圖傳輸率（固定查上個月、看上傳時間），沒有讀 AI 判讀欄、也不能跨多個月查；
系統報表一次最多查 3 個月（TOOLS_SPEC v1.65.0 的 `SITE.queryLimit`），長期間必須切開查。

使用者 2026-12-17 的決定：
- 母體與月報的心電圖傳輸率**完全一樣**（已結案＋送醫、EKG檢查 ∪ 12導程、排除處置勾 CPR 的 OHCA）。
- 期間可自選、寫月份即可；程式逐月查詢，也剛好對應「每月」的數字。
- 每件依序看：傳輸紀錄的「AI 判讀狀態」「AI 輔助判讀」寫著 STEMI 就算 → **AI 有結果但不是 STEMI 就採用 AI、不再看上傳**（全部都看上傳要約 50 小時，這樣省一半以上）→ 完全沒有 AI 結果才進案件內部「上傳」看心電圖檔上有沒有 STEMI 標示。
- AI 欄實際寫什麼字不確定 → 先寬鬆判、每件存下字樣、試跑時統計，看過再收緊規則。

### 修改的檔案與內容
- 新增 `tools/ems-report/ekgStemi.mjs`：判讀規則（全部純函式）——`detectStemi`（明寫 STEMI、否定寫法 NSTEMI／Non-STEMI／STEMI: No／無 STEMI／JSON `"STEMI": false` 不算、ACUTE MI／急性心肌梗塞／單獨 ST 段上升只算疑似、照片 OCR 誤讀）、`assessAiRows`／`isPendingAiValue`、`classifyFileText`／`concludeFromFiles`、`parseStemiDecision`／`finalConclusion`／`needsReview`、`summarizeByMonth`、`tallyAiValues`、規則改版時用存下的 AI 字樣直接重算 `reassessFromStoredAi`。
- 新增 `tools/ems-report/ekgStemiFlow.mjs`：瀏覽器流程——逐月三次查詢匯出（沿用 `exportEkgDatasets`）→ 排除 OHCA → 聯集；逐件以 TEMSIS 查回 → 傳輸紀錄讀 AI 兩欄（只帶回量測時間與 AI 兩欄）→ 沒有 AI 結果時讀指派案號、進案件「上傳」抓 12導程／案件影音檔（PDF、JSON 抽文字，照片走 `ekgOcr.mjs`）；每件存進度（`out/internal/STEMI篩檢進度/{YYYY-MM}.json`）、出錯重試、連續 5 件出錯中止；要人看的檔案存到 `捷徑/心電圖STEMI篩檢/心電圖照片/{YYYY-MM}/`（檔名不沿用原始檔名）；原始匯出檔每個月處理完就刪。
- 新增 `tools/ems-report/ekgStemiReport.mjs`：`{期間}-心電圖STEMI篩檢.xlsx`（試跑多 `-試跑`），六個分頁：每月統計（含合計列）、STEMI案件、要你看的（「你的判定」下拉 STEMI／不是）、逐案結果、AI判讀字樣統計、說明；讀回功能資料夾內每一份篩檢檔填的判定；終端機印每月統計與 AI 字樣前 20 名。
- 新增 `tools/ems-report/ekgStemi.test.mjs`：14 項單元測試（字樣與否定寫法、AI 欄結論、檔案結論、人工判定、每月統計、字樣統計、規則改版重算、期間解析與逐月切開、Excel 分頁與判定讀回）。
- `tools/ems-report/config.mjs`：新增 `STEMI` 常數（AI 欄名、字樣規則、還沒判讀的字樣、上限、重試、產出名稱、`logicVersion`）、`FEATURE_FOLDER_NAMES.stemi`、`PATHS.stemiDir`、`PATHS.stemiProgressDir`（放在 `out/internal/` 的子資料夾，不受月報保留期限清理）。
- `tools/ems-report/dateRange.mjs`：新增 `parseUserMonthOrDate`（`114/11`、`114年11月`、`2025-11`，也可寫到日）、`buildMonthOrDateRange`、`splitRangeByMonth`、`rocMonthText`（全部純函式）。
- `tools/ems-report/index.mjs`：新增 `stemi` 指令（`promptStemiRange`、`resolveStemiRange`、`runStemiCommand`、`writeStemiOutputs`）；期間 `--from`／`--to` 優先，其次 `--month`，都沒有就在終端機問。
- `tools/ems-report/pageFinder.mjs`：`findRowsWithColumnValue` 多一個 `maxValueLength` 選項（預設仍 40；AI 判讀文字可能是一長句）。
- `tools/ems-report/ekgMedia.mjs`：`fetchMediaBytes` 改為 export 供共用（行為不變）。
- `tools/ems-report/ekgVerify.mjs`：`readSheetInfo`、`readUploadPanel` 改為 export 供共用（行為不變）。
- `tools/ems-report/pageFinderDom.test.mjs`：新增一項真瀏覽器測試（仿傳輸紀錄表：AI 輔助判讀超過 40 字也完整、空白與「-」不算、只帶回點名的三欄、預設仍 40 字）。
- 新增 `捷徑/心電圖STEMI篩檢/STEMI篩檢.bat`、`STEMI篩檢-試跑5件.bat`（純 ASCII＋CRLF）、`說明.txt`（UTF-8 BOM＋CRLF，白話說明兩支捷徑、期間寫法、耗時、六個分頁、「要你看的」怎麼填、含病患資料勿外傳）；`捷徑/不常用/說明.txt` 的功能資料夾清單補上「心電圖STEMI篩檢」。
- `tools/ems-report/README.md`：功能表、捷徑表、指令列寫法、目錄結構、目前進度補上 STEMI 篩檢。
- `docs/TOOLS_SPEC.md` v1.68.0：新增第 10 章「心電圖 STEMI 篩檢」（目的、執行方式、自動化流程、判讀規則、進度與續跑、產出、個資保護、模組職責、測試、尚未實跑確認的項目）；0.11 資料夾樹狀圖與 `PATHS` 清單補上 `stemiDir`；第 3 章加一句指向第 10 章。

### 驗證
- `ekgStemi.test.mjs` 14 項全過；整套 `npm run tool:ems:test`（含 lint 與真瀏覽器 DOM 測試）全過。
- **實際系統尚未跑過**：傳輸紀錄 AI 兩欄的實際字樣、上傳心電圖上 STEMI 標示的樣子、OCR 認不認得出、每件實際耗時都還沒驗證。第一次請先用 `STEMI篩檢-試跑5件.bat`，看「AI判讀字樣統計」分頁再調規則（改規則要把 `STEMI.logicVersion` 加 1）。
- 可攜版（`scripts/make-portable.ps1`）沒有加這個功能的啟動捷徑。

---

## 2026-12-10　網頁 v1.47.0 PDF 工作區可以直接放 Word、Excel、文字檔與各種圖片

### 問題描述
使用者希望小工具的 PDF 工具把 Word、Excel、圖片之類的檔案放進去，都可以轉成 PDF。

### 根本原因
PDF 工作區原本只收 PDF、JPG、PNG；其他檔案要先自己在 Word／Excel 列印成 PDF 才能放進來。
檔案常含個資，不能送到外部轉檔服務，必須在瀏覽器內轉。

### 修改的檔案與內容
- 新增 `src/types/pdfConvert.ts`：轉檔用的型別（分頁規劃、排好版的區塊、Excel 工作表與儲存格）。
- 新增 `src/lib/pdfConvert.ts`：非 PDF 轉 PDF 的總入口；其他圖片用瀏覽器解碼（HEIC 解不開時改用 `heic-to`），轉成 JPG／PNG 後走原本的圖片轉 PDF。
- 新增 `src/lib/pdfConvertSlicing.ts`（純函式）：長區塊切成幾頁，盡量切在段落或表格列底部。
- 新增 `src/lib/pdfConvertRaster.ts`：畫面外、不准執行腳本的 iframe 排版，用 `html2canvas-pro` 一頁一頁畫成 180dpi JPEG 放進 PDF；Word 續頁補畫頁首；超過 300 頁擋下。
- 新增 `src/lib/pdfConvertWord.ts`：`docx-preview` 依原檔紙張、邊界、頁首頁尾與 Word 記下的換頁位置排版。
- 新增 `src/lib/pdfConvertSheetRead.ts`、`pdfConvertSheetGrid.ts`（純函式）、`pdfConvertSheet.ts`：.xlsx 用 ExcelJS 讀框線、底色（含佈景主題色深淺）、字型、對齊、合併；.xls／.ods／.csv 用 SheetJS；數字日期依儲存格格式顯示；略過隱藏工作表、欄、列與空白工作表；有列印範圍照範圍；太寬自動橫式並縮小塞進頁寬；CSV 自動判斷 UTF-8／Big5 並保留前導零。
- 新增 `src/lib/pdfConvertText.ts`：文字檔排在 A4，UTF-8／Big5 自動判斷。
- `src/types/pdfTools.ts`：`PdfFileKind` 增加 image、heic、word、excel、text；新增 `EmbeddableImageKind`。
- `src/config/pdfTools.ts`：新增 `FILE_KIND_BY_EXTENSION`、`FILE_KIND_BY_MIME`、`UNSUPPORTED_FILE_HINTS`（.doc、PowerPoint 等說明怎麼先轉）、`PDF_CONVERT_CONFIG`、`SHEET_CONVERT_CONFIG`；`WORKSPACE_ACCEPT` 改由副檔名表產生；轉 PDF 小技巧加一則「Word、Excel、圖片直接丟進 PDF 工具」。
- `src/lib/pdfPageLogic.ts`：`detectFileKind` 改查設定表，新增 `fileExtension`、`unsupportedFileReason`。
- `src/lib/pdfEngine.ts`：`imageToPdfBytes` 的種類參數改為 `EmbeddableImageKind`。
- `src/hooks/usePdfWorkspace.ts`：非 PDF 檔以 `import()` 延遲載入轉檔程式；`addFiles` 多一個進度回報參數。
- `src/components/pdf/PdfToolbox.tsx`：轉檔進度顯示在狀態列；`WorkspaceFileBar.tsx`：拖放區文字改寫支援的格式。
- `package.json`：新增 `docx-preview`、`html2canvas-pro`、`heic-to`（都只在用到時才下載）；`scripts/check-deps.mjs` 把會讀外來檔案的這幾個套件與 exceljs、xlsx 加進優先更新清單。
- 新增 `scripts/build-selfweb-pdf-convert.mjs`、`scripts/selfweb-pdf-convert/`（入口與 pdf-lib／JSZip 借用全域變數的小檔）、`package.json` 指令 `build:selfweb-convert`：把轉檔程式打包給 SelfWeb 的 PDF 工具箱共用（使用者同日指定 SelfWeb 一併加上），轉檔邏輯只維護 EMS 這一份。
- `docs/SPEC.md` v1.47.0（2.10，含為什麼 .doc、PowerPoint 等不收）。

### 驗證
- 純函式自測：分頁規劃（一頁放得下、多頁斷在段落、硬切、上限）、合併儲存格與隱藏欄列、佈景主題色深淺（與 Excel 色碼一致）、範圍解析、Big5 解碼、副檔名判斷。
- 瀏覽器實測：多頁 Word（7 頁，斷在段落間、每頁有頁首）、Excel（合併標題、底色、隱藏欄略過、日期百分比格式、寬表自動橫式、隱藏與空白工作表略過）、.xls、Big5 CSV、文字檔、WebP、GIF 都轉成功；壞掉的 .docx、HEIC 顯示中文錯誤。真實 HEIC 照片尚未實測。

---

## 2026-12-03　網頁 v1.46.1 拿掉結案期限紅字、分隊未結案提醒寫出查詢時間

### 問題描述
使用者看過 v1.46.0 後表示：解鎖頁上方與提醒視窗的紅字結案期限不需要；提醒視窗要寫出是什麼時候查詢的結果、有幾件沒結案。

### 根本原因
v1.46.0 自行加了結案期限文字；提醒視窗只寫件數，沒寫名單是什麼時候查的（名單是救護科電腦處理當下的快照，不寫時間容易誤以為是即時的）。

### 修改的檔案與內容
- `src/config/constants.ts`：刪除 `UNLOCK_CLOSE_DEADLINE_TEXT`。
- `src/pages/UnlockPage.tsx`：拿掉頁首紅字結案期限。
- `src/components/SquadOpenReminderDialog.tsx`：拿掉紅字期限；每個分隊改寫成「YYYY/MM/DD HH:mm 查詢的結果：○○分隊目前還有 N 件解鎖後尚未結案的救護紀錄表，TEMSIS 如下：」
  （時間取工單 `result.processedAt`，即救護科電腦查名單的時間），小字改成「查詢之後才結案的不會更新，已結案的請忽略」。
- `docs/SPEC.md` v1.46.1（2.8）。

---

## 2026-12-03　網頁 v1.46.0／小工具 v1.67.0 解鎖工單：申請人欄、每月自動鎖定、比對只留未結案清單、分隊未結案提醒

> 版號跳過 v1.45／v1.66.0：那兩個版號已被今天撤回的「暫停解鎖已結案」用過，避免查歷史時混淆。

### 問題描述
使用者 2026-12-03 提出四項：
1. 解鎖申請表多一個「申請人」欄位。
2. 每月 1 日 9 點之後，自動不開放前一個月以前的案件申請解鎖，不必再手動選鎖定月份。
3. 比對只留第一階段（未結案清單）：之後改成月底要求結案、次月 1 日中午前一定要全部結案。
4. 同仁送出解鎖後，依案件的分隊跳出提醒：這個分隊還有幾件尚未結案，並列出那些 TEMSIS。
   分隊以「救護科電腦找到救護紀錄表時讀到的派遣分隊」為準（使用者選定）。

### 根本原因
- 分隊帳號常是多人共用，工單只記帳號名稱，看不出實際是誰申請的。
- 鎖定時段原本只能由救護科管理者每月手動往後推。
- 第二階段（匯出已結案修改內容、佐證審核）不再使用。
- 帳號沒有分隊資料，而且分隊帳號依安全規則只讀得到自己送的工單，網頁端算不出同分隊還有哪些案件沒結案。

### 修改的檔案與內容
- **申請人**：`src/types/unlockRequest.ts` 工單新增 `applicantName`；`src/services/unlockRequestService.ts` 的 `createUnlockRequests` 改收
  `UnlockRequestInput`（含申請人），新增純函式 `validateApplicantName`（必填、最多 30 字 `UNLOCK_APPLICANT_MAX_LENGTH`）；
  `src/pages/UnlockPage.tsx` 表單加必填「申請人」（送出後不清空），清單的申請人欄所有角色都顯示（看得到全部的人另以小字標帳號）。
  `firebase/firestore.rules` 建立時檢查 `applicantName` 為 1～30 字，回寫結果不可改。
- **每月自動鎖定**：`src/config/constants.ts` 新增 `UNLOCK_AUTO_LOCK`（台灣時間 UTC+8、9 點）；`src/lib/unlockLockLogic.ts` 新增
  `autoLockedThroughMonth`、`effectiveLockedThroughMonth`（手動與自動取較晚者），`planUnlock` 不准解開自動鎖定範圍；
  解鎖頁每分鐘重算、頁首改說明「每月 1 日上午 9 點起…」；`UnlockLockPanel` 顯示自動鎖到哪個月。
  安全規則新增 `autoLockedThroughMonth()`（伺服器時間往回推 1 小時所在月份的前一個月），`temsisInLockedPeriod` 手動或自動任一涵蓋即鎖。
  本機工具 `tools/ems-report/unlockQueue.mjs` 拿單時同樣取較晚者（`UNLOCK.lock.autoLock`），讀不到雲端設定時自動鎖定照樣生效。
- **比對只留未結案清單**：解鎖頁「比對與匯出」拿掉第二階段面板，刪除 `src/components/RevisionReportPanel.tsx`、`src/lib/reviewProgressLogic.ts`，
  `revisionCheckService` 拿掉 `subscribeRevisionReport`／`requestRevisionReport`、型別拿掉 `RevisionReportControl` 與審核進度型別；
  `OpenRevisionPanel` 標題改成「下載未結案清單」。頁首加紅字結案期限 `UNLOCK_CLOSE_DEADLINE_TEXT`。本機工具的第二階段與捷徑保留不動。
- **分隊未結案提醒**：本機工具 `saveResult` 回寫前，讀得到派遣分隊就查同分隊 `waiting`／`expired` 的工單，
  把其他 TEMSIS 寫進 `result.squadOpenCases`（純函式 `selectSquadOpenTemsis`；設定 `UNLOCK.lock.squadOpenStates`）。
  網頁新增 `src/lib/squadReminderLogic.ts`（挑選：自己送的、處理完 24 小時內、這台電腦沒跳過的；同分隊取最新一張）、
  `src/components/SquadOpenReminderDialog.tsx`（對話框列出 TEMSIS 與結案期限）、`src/services/squadReminderSeenStore.ts`（已提醒的工單 ID 存 localStorage）；
  結果欄也顯示同一份名單。
- **測試**：`scripts/rules.test.mjs` 的月份改依現在時間計算，新增自動鎖定、申請人、回寫名單等測項（165 項全過）；
  `tools/ems-report/unlockQueue.test.mjs` 新增自動鎖定邊界（1 日 9 點前後、跨年、UTC 還在前一天）與同分隊名單測試。
- **規格書**：`docs/SPEC.md` v1.46.0（2.8、3）、`docs/TOOLS_SPEC.md` v1.67.0（5.2、5.5）。
- ⚠ 救護科電腦要更新到這一版，提醒名單與拿單時的自動鎖定才會生效；網頁與安全規則部署後送單就會擋。

## 2026-12-03　撤回「暫停解鎖已結案的救護紀錄表」（小工具 v1.66.0／網頁 v1.45.0、v1.45.1）

### 問題描述
使用者要求把今天做的「已結案的紀錄表無法解鎖，只受理被裝置卡住的」整個恢復原狀。

### 根本原因
使用者決定不採用這項限制。

### 修改的檔案與內容
- 撤回 commit `6b6660e`、`314157d`：程式、測試、`docs/SPEC.md`（回到 v1.44.0）、`docs/TOOLS_SPEC.md`（回到 v1.65.0）全部回到修改前；
  已結案的紀錄表照舊可以解鎖（備份 → 調整為未結案），網頁拿掉頁首提示與 `closedDisabled` 狀態。

## 2026-12-03　小工具 v1.65.0／網頁 v1.44.0 結案後比對：查詢期間守系統 3 個月上限、一直查不到的標成「可能已刪除」

### 問題描述
早上的結案後比對有兩件一直比不成：
- 9/21 龍岡91 那件（尾碼 4902）：每次都說「開到的紀錄表 TEMSIS（…3901）跟要比對的不一樣」，而且開到的那張每天不一樣（3101、3901），12/2 有一次還查不到。
- 12/1 圳頂99 那件（尾碼 0903，解鎖原因「重複登打」）：12/1 晚上起每次都「以 TEMSIS 查不到案件」，連續 7 次，每次都警告。

### 根本原因
- 4902：查詢期間是「案件日期前一天～今天」＝9/20～12/3，只有 75 天，卻跨了 4 個月份，超過系統「本報表限制3個月的查詢區間」
  （使用者實際到網頁上用同一段期間查才看到頁面左上角這句）。系統不執行這次查詢、畫面留著別的結果，程式讀到的第一列就是別件。
  原本就有的「紀錄表 TEMSIS 要相同」防呆擋下了，才沒比錯件。
- 0903：查詢期間只有 11/30～12/3，沒有超過上限；多半是重複登打的那張在解鎖後被分隊刪掉了，系統已經沒有這筆。
  程式不設失敗上限（使用者 2026-11-03 指定一直追），所以每天一直警告。

### 修改的檔案與內容
- `tools/ems-report/dateRange.mjs`：新增純函式 `exceedsQueryLimit`（月份差、天數兩種算法都檢查）與 `clampEndToQueryLimit`（起日不動、迄日往前收）。
- `tools/ems-report/config.mjs`：新增 `SITE.queryLimit`（月份差 ≤ 2、天數 ≤ 89）；`UNLOCK.revision` 新增 `missingAfterNotFound: 5`、`missingAfterDays: 2`。
- `tools/ems-report/caseFlow.mjs`：`applyDateRange` 遇到超過上限的期間先警告「查到的結果不可信」（所有流程共用）。
- `tools/ems-report/revisionTrack.mjs`：`buildRevisionQueryRange` 多一個 `limit` 參數，把迄日收在上限內；狀態新增 `missing`；
  新增純函式 `planNotFound`（連續查不到的次數與天數，三個條件都成立才認定已不存在）與 `NOT_FOUND_MESSAGE_PREFIX`；追蹤清單多 `notFoundCount`、`notFoundDays`。
- `tools/ems-report/revisionCheck.mjs`：查不到改丟 `CaseNotFoundError`；`runWork` 把查不到的擱到整輪跑完再判斷（同一輪有別件查得到才算數）；
  新增 `notFoundPatch`，達到條件就標成 `missing`、停止追蹤並同步到雲端工單；查到或別種失敗時把查不到的計數歸零。
- `tools/ems-report/revisionBatch.mjs`：未結案狀態加 `missing`。
- `src/types/unlockRequest.ts`、`src/types/revisionCheck.ts`、`src/services/unlockRequestService.ts`、`src/config/constants.ts`：認得新狀態 `missing`，
  顯示「系統查不到這張紀錄表（可能已刪除），已停止比對，請到系統確認」。
- `src/lib/openRevisionLogic.ts`、`src/lib/reviewProgressLogic.ts`：`missing` 算沒了結，未結案清單照樣列出，備註寫清楚。
- 測試：`dateRange.test.mjs`（9/20～12/3 算超過、近兩個月不算、收在上限內）、`revisionTrack.test.mjs`（查詢期間收斂、查不到的三個條件、舊紀錄補算）。
- 規格書：`docs/TOOLS_SPEC.md` v1.65.0（2.13 步驟與特殊情況、1.8 踩過的坑）、`docs/SPEC.md` v1.44.0（狀態對照、未結案清單口徑、資料模型）。

---

## 2026-12-02　小工具 v1.64.0 人工判定清單標出「分隊有申訴」的案件

### 問題描述
使用者填完 2026-11 心電圖人工判定清單（3 件：「算」2 件、「不算」1 件）重跑後，問前兩件明顯是心電圖、分隊是不是都沒填申訴表。
核對發現：前兩件（八德）確實沒有申訴；**第 3 件（青埔，系統給的檔案是空檔）使用者填「不算」，但分隊有申訴，最後依申訴補進分子**——
清單上卻寫「已填，不用再看」，終端機印「填『不算』：1 件，不計入分子」，使用者完全不知道自己的判定沒生效。
執行報告也寫「有 2 件案子要你看……目前都不計入分子」，但三件其實都已經處理完。
使用者決定**維持「申訴優先」**，但清單上要標出來，不必再看這種案件。

### 根本原因
- 申訴表是在逐案查核與人工判定**之後**才套的：填「不算」→ 這件變成未計入 → 申訴把它「補進分子」。這是預期行為，但人工判定清單產生時沒有參考申訴結果。
- 申訴結果只帶申訴表上的 TEMSIS，靠「分隊＋地點＋時間」配對到的（多半是 17 碼）對不回清單上的案件。
- 執行報告的待辦與「判定不出來」段落只看程式的判定，沒看人工判定與申訴。

### 修改的檔案與內容
- `tools/ems-report/ekgAppeal.mjs`：配對到系統案件的結果（「已計入」「補進分子」）加 `caseTemsis`（系統那件的 TEMSIS）；
  新增純函式 `appealedCaseTemsis(results)`，回傳「不論人工判定填什麼都會依申訴算進分子」的 TEMSIS 集合。
- `tools/ems-report/ekgReview.mjs`：處理狀態新增 `分隊有申訴，不用看`（填過判定也一樣，判定與備註照樣保留），
  「為什麼要你看」前面加說明；排序改明確順序（還沒填 → 已填 → 申訴）；新增 `isReviewRowPending()`，申訴列不算待填；
  大標改為「沒有要你填的了，不用再動（共 N 件；其中 M 件分隊有申訴，不用看）」。
- `tools/ems-report/index.mjs`：把申訴名單傳給 `mergeReviewRows`；新增 `printAppealOverrides()`，填「不算」卻被申訴補回時在畫面上講出來；
  執行結果的「判定不出來」件數排除已有人工判定或申訴的案件。
- `tools/ems-report/ekgSummary.mjs`：新增 `finalResultOf()`；「要你確認的事」只算沒填人工判定、沒申訴、還沒算進分子的案件，
  措辭改指「處理狀態寫★ 還沒填的」（原本寫「裡面正好 N 列」與已不存在的「檔案連結」欄）；
  判不出內容的影音、照片辨識覆核、判定不出來三段逐件明細加「目前結果」欄；人工判定摘要補一句「不算」被申訴補回的件數。
- 測試：`ekgAppeal.test.mjs`、`ekgReview.test.mjs`、`ekgSummary.test.mjs` 各補對應案例（全套 657 項通過）。
- `docs/TOOLS_SPEC.md` v1.64.0：3.4 判定表、3.14 處理規則、3.16「處理狀態」與「判定的效力」補申訴優先的說明。
- 2026-11 的人工判定清單已用新版直接重寫（讀回原判定再寫出，判定未變動；不必重跑月報表，報表數字本來就是對的）。

---

## 2026-12-02　網頁 v1.43.2 部署後瀏覽器還會載入舊版（未結案清單下載到舊格式）

### 問題描述
使用者在網頁「比對與匯出」→ 第一階段下載未結案清單，格式還是舊的（新版應為 編號、TEMSIS、分隊、申請時間、解鎖時間、申請事由、備註 七欄）。

### 根本原因
線上網站本身已是新版（實際抓線上的 js 核對過欄位），但 `firebase.json` 的「index.html 不快取」規則只寫了 `"source": "/index.html"`，
只比對這個字面網址。實際打開的 `/`、`/unlock` 雖然回的也是 index.html（SPA rewrite），標頭規則卻是依**請求的網址**比對，
於是拿到 Firebase 預設的 `Cache-Control: max-age=3600`——部署後一小時內瀏覽器照樣用舊的首頁、載入舊的程式（用 `curl -I` 實測確認）。
另外，分頁一直開著沒重新整理時，本來就會一直跑舊程式。

### 修改的檔案與內容
- `firebase.json`：新增一條 `"regex": "^[^.]*$"`（所有沒有副檔名的網址，也就是網頁路由）設 `no-cache, no-store, must-revalidate`；
  原本 `/index.html` 那條與帶雜湊資產的長期快取不變。
- `docs/SPEC.md` v1.43.2：第 6 章補「快取」一項。

---

## 2026-12-02　網頁 v1.43.1／小工具 v1.63.0 一個功能一個資料夾：捷徑和產出放在一起

### 問題描述
使用者：「月度報表、確認紀錄表是否結案等功能，做成跟二級以上交通事故一樣，輸出檔案都放在同一個資料夾裡面，
避免我不好找東西。就像現在二級以上交通事故，是自己一個資料夾，裡面有執行檔跟輸出的檔案，就比較好處理。」

### 根本原因
捷徑（.bat）放在 `捷徑/`，產出卻散在 `tools/ems-report/out/` 底下好幾處（月報表包裝在 `out/`、
未結案統整與解鎖修改紀錄在 `out/internal/`），跟前幾個月、程式的中間檔混在一起。
二級交通事故的捷徑雖然有自己的資料夾，產出其實也在 `out/internal/`，只是範本放在那個資料夾。

### 修改的檔案與內容
- 資料夾與捷徑（`捷徑/`）
  - 新增 `月度報表/`（`月度報表輸出.bat`、`救護預警統計.bat` 搬進來）、`未結案案件統整/`（`未結案案件統整.bat` 搬進來）、
    `確認同仁修改救護紀錄表/`（`不常用/解鎖修改紀錄.bat` 搬進來）；路徑改成往上兩層，結果說明改成「THIS folder」。
  - 五支有產出的捷徑（含 `二級以上因交通事故救護案件/產出來文格式.bat`）跑完都自動開啟自己的資料夾（`start "" "%~dp0."`）。
  - `不常用/說明.txt` 補一段說明新資料夾。
- 程式（小工具 v1.63.0）
  - `tools/ems-report/config.mjs`：新增 `FEATURE_ROOT`（專案裡是 `捷徑/`，可攜版是工具資料夾本身）、`FEATURE_FOLDER_NAMES`、
    `PATHS.monthlyDir`／`trafficDir`／`openCasesDir`／`revisionReportDir`。
  - `bundle.mjs`：月報表包裝改放 `捷徑/月度報表/{YYYY-MM}-月報表/`；`請先看我.txt` 改列資料夾裡現有的檔案（不只這次搬的）。
  - `ekgReview.mjs`：人工判定清單與要你看的照片跟著搬；讀取時兩個舊位置（`out/{YYYY-MM}-月報表/`、`out/internal/`）都還讀得到。
  - `trafficReport.mjs`：來文格式真的產在 `捷徑/二級以上因交通事故救護案件/`。
  - `openCasesReport.mjs`：未結案統整產在 `捷徑/未結案案件統整/`（進度檔仍在 `out/internal/`）。
  - `revisionMonthly.mjs`：解鎖修改紀錄產在 `捷徑/確認同仁修改救護紀錄表/{期間}/`；產出前先搬舊位置的，搬不成就不產出（避免讀不到上次填的審核欄），
    網頁回寫固定說法「舊位置的報表搬不進新資料夾…」。
  - `outputMigration.mjs`（新增）：舊位置的產出每次執行開頭自動搬進功能資料夾（每台電腦的 `out/` 不同，不能只搬一次）；
    新位置已有同名就不覆蓋；`run`／`ekg`／`monthly` 有月報表沒搬成就先停（`assertMigrated`）。
  - `index.mjs`：開頭呼叫搬家；`救護預警統計`（`run`）單跑也收進當月資料夾；操作備忘改複製到 `捷徑/月度報表/`；拿掉指向空 `out/report` 的「報表位置」。
  - `retention.mjs`：保留三個月改掃 `捷徑/月度報表/` 的包裝資料夾，並多清 `捷徑/二級以上因交通事故救護案件/` 的過期來文格式（捷徑與範本不動）。
  - `月度報表怎麼跑.md`、`README.md`：路徑改成新資料夾。
  - `scripts/make-portable.ps1`：可攜版捷徑的結果說明改成「工具資料夾旁邊的同名資料夾」。
  - 測試：新增 `outputMigration.test.mjs`（挑檔、整包搬、同名不覆蓋並擋下、副本直接刪、只搬指定功能）；
    `bundle.test.mjs` 多「包裝在月度報表資料夾、不在 out/」「說明檔列出現有全部檔案」；`retention.test.mjs` 多「二級交通事故資料夾只清過期產出」；
    三支測試把所有資料夾都指到暫存夾（開發時收納測試漏換 `monthlyDir`，在真的 `捷徑/月度報表/` 生了一包 2026-09 假檔，已確認是 1 位元組的測試檔並刪除）。
    全部 652 項通過，lint 無警告。
- `.gitignore`：產出直接寫進 `捷徑/`，改成 `捷徑/**` 整個排除，只放行資料夾、`*.bat`、`說明.txt` 與空白範本 `來文格式.xlsx`（已用 `git check-ignore` 逐一驗過）。
- 網頁 v1.43.1：`src/components/RevisionReportPanel.tsx` 第二階段面板寫的報表位置改成 `捷徑\確認同仁修改救護紀錄表\{起日}至{迄日}\`。
- 規格書：`docs/TOOLS_SPEC.md` v1.63.0（新增 0.11；0.3、0.4、0.6、0.10、1.2、2.3、2.13、2.14、3.7、3.15、3.16、4、4.1、8.6、9.2、9.6）；
  `docs/SPEC.md` v1.43.1（2.8）。
- 這台電腦已實際搬好：2026-09／10／11 月報表、2026-11 二級交通事故、2026-09 未結案統整、操作備忘；
  根目錄網頁下載的 `未結案清單_2026-11-01至2026-11-30.xlsx` 也放進 `確認同仁修改救護紀錄表/`。
  `out/internal/解鎖修改紀錄/` 刻意留到監看程式重開後由新程式自動搬（凌晨 02:26 開的監看還是舊程式，搬走的話它會往舊位置再寫一份沒有審核欄的）。

---

## 2026-12-02　網頁 v1.43.0／小工具 v1.62.0 兩階段的期間改依申請時間，晚結案的留在原本那批

### 問題描述
使用者看過 v1.42.0／v1.61.0 後補充：
1. 11 月解鎖的，等他們結案後，還是要列在 11 月內（不要補列到 12 月那批）。
2. 選的期間改成「使用者申請解鎖的時間點」，比較好分別。

### 根本原因
v1.61.0 的批次依解鎖時間，並把上一批沒結案、後來才結案的補列進下一批：同一個月的案件會散在兩批裡，
而且解鎖時間是救護科電腦實際處理的時間（監看沒開時會比申請晚），跟使用者心裡「哪個月申請的」對不上。
另外本機追蹤清單沒有存申請時間，無法依申請時間分。

### 修改的檔案與內容
- 救護科電腦（小工具 v1.62.0）
  - `tools/ems-report/revisionBatch.mjs`：某一批＝申請日在起訖日之間（含）、還沒列進別批（或就是這一批）的已結案；拿掉 `isCarriedOver`；
    新增 `applicationTime`（申請時間，本機手動解鎖用解鎖時間）、`requestIdsMissingTime`、`withRequestTimes`、`fillRequestTimes`。
  - `tools/ems-report/revisionMonthly.mjs`：匯出前先把追蹤清單還沒記的申請時間從雲端補讀並記下（`ensureRequestTimes`）；
    修改內容分頁加「申請時間」欄；摘要改成依申請時間、還沒結案的寫「結案後再匯出這一批就會補進來」；回寫網頁拿掉 `carriedCount`。
  - `tools/ems-report/unlockQueue.mjs`：`fetchRequestDetails` 多回傳 `requestedAt`；匯出結果不再寫 `carriedCount`。
  - `tools/ems-report/revisionTrack.mjs`：追蹤清單欄位說明多 `requestedAt`。解鎖流程本身沒有改。
  - 測試：`revisionBatch.test.mjs` 改寫（申請時間邊界、看申請不看解鎖、手動解鎖、補申請時間、11 月晚結案的再匯出 11 月補進來、期間重疊不重複）；
    `revisionMonthly.test.mjs` 跟著改。全部 644 項通過。
- 網頁
  - `src/lib/openRevisionLogic.ts`、`src/components/OpenRevisionPanel.tsx`：第一階段依工單申請時間、只列這段期間申請的；Excel 加「申請時間」欄（共七欄）。
  - `src/lib/reviewProgressLogic.ts`：「審到哪裡」改成一批一行（已列、後來才結案還沒補進來、還沒結案），再加還沒匯出過的期間。
  - `src/components/RevisionReportPanel.tsx`：說明與完成訊息改成依申請時間；審到哪裡改成清單顯示。
  - `src/types/revisionCheck.ts`、`src/services/revisionCheckService.ts`：對應欄位（`OpenRevisionCase` 多 `requestedAt`、拿掉 `carriedOver`；`ReviewProgress` 改成逐批；拿掉 `carriedCount`）。
- Firestore 安全規則：回寫白名單拿掉 `carriedCount`；`scripts/rules.test.mjs` 同步，157 項通過。
- 規格書：`docs/SPEC.md` v1.43.0（2.8 審核批次表、第一階段口徑與欄位、第二階段、審到哪裡；3；4）；`docs/TOOLS_SPEC.md` v1.62.0（2.14）。

## 2026-12-02　網頁 v1.42.0／小工具 v1.61.0 確認同仁修改內容改成審核批次（不重複）、審核欄移到修改內容分頁、第一階段改格式

### 問題描述
使用者看過 v1.41.0／v1.60.0 的兩階段後提出三點：
1. 第二階段比較想要的是「已結案-修改內容」（詳細修改內容）那一頁，在後面直接填要不要附佐證資料，不要另開一頁。
2. 第一階段的 Excel 要改格式（使用者放了一份範本在根目錄：只留編號、TEMSIS、分隊、解鎖時間、申請事由、備註六欄）。
3. 不知道「到底輸出到哪裡了」：每月初篩一次，這次篩過的下一次不要再重複（避免重複要求分隊提供佐證資料）；
   但 11 月還沒結案的，下一次（1 月做 12 月資料時）也要列入考慮。

### 根本原因
- 第二階段只依「期間內的解鎖時間」挑案件，沒有記錄哪幾件已經審過：
  11 月解鎖、12 月才結案的，匯出 12 月時解鎖時間不在期間內，會永遠漏掉；要撈回來只能重匯 11 月，
  而重匯時又分不出哪些是上次審過的，也看不出整體審到哪裡。
- 第一階段同樣只列期間內解鎖的，上個月沒結案、到現在還沒結案的，換了期間就看不到，催不到。
- 佐證審核是另一頁，看修改內容與填審核要來回切換。

### 修改的檔案與內容
- 審核批次（救護科電腦）
  - `tools/ems-report/revisionBatch.mjs`（新增）：批次名稱 `{起日}至{迄日}`；某一批要列的已結案＝解鎖日 ≤ 迄日、還沒列進別批（或就是這一批）；
    起日以前解鎖的算「之前留下的」；記批次只記還沒記過的（第一次列進哪一批就算哪一批），線上工單標成要補寫雲端；各批件數。
  - `tools/ems-report/revisionTrack.mjs`：追蹤清單多 `reviewBatch`、`reviewListedAt`；`toCloudRevision` 多寫 `reviewBatch`（只有日期）。
  - `tools/ems-report/revisionCheck.mjs`：`syncCloud` 改成匯出共用（匯出後把批次寫上雲端工單）。
  - `tools/ems-report/revisionMonthly.mjs`：改用批次挑案件；總表與原表資料夾都寫好之後才記批次（Excel 開著寫不進去就不記），再同步雲端；
    「需附佐證資料」「審核備註」接在「已結案-修改內容」最後兩欄（同一件與案件欄一起合併成一格、每件一個下拉選單、選「需附」塗淡紅、凍結前兩欄），
    修改內容分頁多「分隊」「解鎖時間」「申請事由」；拿掉「佐證審核」分頁；摘要多「這次新列進來」「審核進度」（Excel 公式即時算）「各批紀錄」；
    重新匯出時新舊兩種分頁都讀得回已填的審核結果（合併格讀第一格）；回寫網頁多 `carriedCount`、`addedCount`。
  - `tools/ems-report/unlockQueue.mjs`：匯出結果回寫多兩個件數。`tools/ems-report/config.mjs`：`review.sheetName` 改成修改內容分頁、新增 `legacySheetNames`。
  - `tools/ems-report/index.mjs`：指令說明。
  - 測試：新增 `revisionBatch.test.mjs`（含 11 月→12 月整段情境）；改寫 `revisionMonthly.test.mjs`；`revisionTrack.test.mjs` 雲端欄位多一欄。全部 642 項通過。
- 網頁
  - `src/lib/openRevisionLogic.ts`、`src/services/openRevisionExport.ts`、`src/components/OpenRevisionPanel.tsx`：第一階段 Excel 只留六欄；
    改列迄日以前解鎖、還沒結案的全部，更早解鎖的備註寫「更早解鎖，到現在還沒結案」，大標分開寫件數，面板寫「其中更早解鎖的 N 件」。
  - `src/lib/reviewProgressLogic.ts`（新增，純函式）：依工單 `revision.reviewBatch` 算各批件數、已結案還沒列、未結案。
  - `src/components/RevisionReportPanel.tsx`：說明改成「每一件只會列進一批」；完成訊息多「更早解鎖補列」「這次新列進」；新增「審到哪裡」一行。`src/pages/UnlockPage.tsx` 把工單傳進去。
  - `src/types/revisionCheck.ts`（`OpenRevisionCase` 精簡＋`carriedOver`、`ReviewProgress`、匯出結果兩個件數）、`src/types/unlockRequest.ts`（`reviewBatch`）、
    `src/services/unlockRequestService.ts`、`src/services/revisionCheckService.ts`：對應欄位。
- Firestore 安全規則：`unlockControl/revisionReport` 監看回寫白名單加 `carriedCount`、`addedCount`；`scripts/rules.test.mjs` 同步，157 項通過。
- 規格書：`docs/SPEC.md` v1.42.0（2.8 審核批次表、第一階段欄位與口徑、第二階段分頁、審到哪裡；3 資料模型；4 安全規則）；`docs/TOOLS_SPEC.md` v1.61.0（2.14）。

## 2026-12-01　網頁 v1.41.0／小工具 v1.60.0 確認同仁修改救護紀錄表改成兩階段

### 問題描述
使用者要把「確認同仁修改救護紀錄表內容」做成兩階段：第一階段先篩出還沒結案的匯出成 Excel；第二階段依同仁改的內容，
決定哪些要附佐證資料、哪些不用。使用者確認：未結案清單可以從網頁出；看修改內容要在救護科電腦（完整內容只在那裡）；
決定之後自己通知分隊，系統不必提示。

### 根本原因
原本只有一份「匯出解鎖修改紀錄」，由救護科電腦一次產出未結案與已結案（含修改前後內容），
未結案清單要等監看產出、而且跟審核用的已結案混在一起；已結案的部分也沒有地方記錄「要不要附佐證」，
同一期間重新匯出還會整份覆寫。

### 修改的檔案與內容
- 第一階段（網頁，直接下載）
  - `src/lib/openRevisionLogic.ts`（新增，純函式）：依解鎖時間（`revision.backedUpAt`，本機時區、起訖日都含）篩出 `waiting`／`expired`／`gaveUp` 的工單，口徑與救護科電腦一致；表格內容、檔名、欄寬、各分隊件數。
  - `src/services/openRevisionExport.ts`（新增）：用 SheetJS（按下才載入）在瀏覽器產 `未結案清單_{起日}至{迄日}.xlsx`，大標跨欄、欄名開篩選、TEMSIS 以文字寫入。
  - `src/components/OpenRevisionPanel.tsx`（新增）：「比對與匯出」分頁的「第一階段：下載未結案清單」面板（選期間、即時顯示件數與各分隊件數、最近確認時間）。
  - `src/pages/UnlockPage.tsx`：在立即比對與第二階段之間掛上第一階段面板。
  - `src/types/revisionCheck.ts`：新增 `OpenRevisionCase`；`src/lib/revisionCheckLogic.ts`：`toDateKey` 改成匯出共用。
  - `src/components/RevisionReportPanel.tsx`：標題與說明改成第二階段；完成訊息改成「已結案 M 件（有改動 K 件）；另有未結案 N 件不在這份」。
- 第二階段（救護科電腦）
  - `tools/ems-report/revisionMonthly.mjs`：只列已結案——拿掉「未結案」分頁與原表資料夾（摘要仍寫件數，舊版留下的「未結案」資料夾重新匯出時清掉）；
    「已結案-申請事由」換成「佐證審核」分頁（多「修改的欄位」、「需附佐證資料」下拉選單、「審核備註」，選「需附」塗淡紅、開篩選、凍結表頭）；
    同一期間重新匯出時先讀上次的總表，依 TEMSIS＋解鎖時間把已填的對回來，上次的總表讀不到就不產出。
  - `tools/ems-report/config.mjs`：新增 `UNLOCK.revision.monthlyReport.review`（分頁名、選項、顏色、欄寬）。
  - `tools/ems-report/index.mjs`：指令說明改成第二階段。
  - `tools/ems-report/revisionMonthly.test.mjs`：改寫三項、新增五項（含存成 xlsx 再讀回、排序過、同一件解鎖兩次都對得回審核結果）；全部 634 項通過。
- 規格書：`docs/SPEC.md` v1.41.0（2.8 新增兩階段表、第一階段面板、第二階段分頁與重新匯出保留；權限表）；`docs/TOOLS_SPEC.md` v1.60.0（2.14）。
- Firestore 安全規則不用改：第一階段只讀管理員本來就讀得到的工單；第二階段回寫的欄位沒變。

## 2026-11-24　小工具 v1.59.1 比對規則升到第 5 版，讓 11 月已比對案件用逐字差異完成版重寫

### 問題描述
v1.59.0 提交後查追蹤清單（只統計件數與時間，不讀內容）：11 月 32 件已比對案件的差異說明在 2026-11-24 08:20 都被重寫過，而且已標成比對規則第 4 版。

### 根本原因
v1.59.0 是分兩天做的：11/22 已先把 `diffRuleVersion` 升到 4，逐字差異還沒改完（數字會切成兩半、證號只改一碼會誤判成整段改寫、定位會算進空白）。
11/24 08:10 開的監看載入了這個改到一半的程式，開啟時那一輪就照「規則較舊就重寫」把 32 件用未完成的寫法重寫並標成第 4 版；
之後就算程式改完，版本號已經一樣，不會再重寫。Node 程式啟動時載入，開著的監看也不會自動換成新程式。

### 修改的檔案與內容
- `tools/ems-report/config.mjs`：`diffRuleVersion` 升到 5。重新開監看後，開啟時那一輪會用本機兩份 PDF 把 32 件用完成版重寫（雲端內容不變）。
- `docs/TOOLS_SPEC.md`：v1.59.1；2.13「比對規則版本」補第 5 版與注意事項（改了比對程式後開著的監看要重開；程式改到一半不要先升版號）。

## 2026-11-24　小工具 v1.59.0 解鎖前後比對寫出逐字差異（改了哪裡）

### 問題描述
使用者問解鎖前後比對有沒有精確到改了什麼內容（例如主訴原本寫 A、後來寫 B）。查證：本機差異說明與每月解鎖修改紀錄本來就有完整的
「原內容 → 修改後」，但比的是**整格**：只要那一格有改，就把整段原文和整段新文都列出來，不會指出是哪幾個字不同。
補述欄這種長文只改一兩句時要自己逐字對照；原文超過一行 300 字的上限時，後面改的地方還會被截掉看不到。使用者同意加上逐字差異。

### 根本原因
`sheetDiff.mjs` 的比對單位是 PDF 上的一格（同一欄合併後的整段文字），只判斷「這一格不同」，沒有再往下比字。

### 修改的檔案與內容
- `tools/ems-report/textDiff.mjs`（新增，純函式）：`diffText` 逐字比對一格的改前改後（空白壓成一個、去掉頭尾相同部分、LCS；
  夾在改動中間的短片段併進改動避免碎片；只差空白不算；數字與英文字不切開；沒變的字太少判「整段改寫」；太長不比），
  `describeTextDiff` 寫成句子，例如 `在「車禍後」後面：「左」改成「右」`、`在「面罩」後面：「10L」改成「15L」`。
- `tools/ems-report/sheetDiff.mjs`：本機差異說明（`formatLocalReport`）每處文字改動在「解鎖前／結案後」下面多列「改了哪裡」；勾選框不列。
  用完整內容比，原文被截斷時後面改的也列得出。**雲端版 `toCloudItems` 不變**，網頁照舊只寫欄位名。
- `tools/ems-report/revisionMonthly.mjs`：「已結案-修改內容」分頁最後多一欄「改了哪裡」（一處一行、自動換行）。
- `tools/ems-report/config.mjs`：新增 `UNLOCK.revision.textDiff`（門檻與上限）；`diffRuleVersion` 升到 4，已比對過的案件下一輪自動用本機兩份 PDF 重寫差異說明。
- `tools/ems-report/textDiff.test.mjs`（新增 13 項）、`sheetDiff.test.mjs`（加 2 項，含雲端不帶內容）、`revisionMonthly.test.mjs`（加 3 項、既有項目補新欄）；共 629 項全過。
- `docs/TOOLS_SPEC.md`：v1.59.0，2.13 新增「逐字差異」小節、本機版寫法與比對規則版本、測試清單；2.14 修改內容分頁欄位。
- `docs/SPEC.md`：解鎖修改紀錄的分頁表補上「改了哪裡」欄。

## 2026-11-16　小工具 v1.58.1 0 件的分隊也列進報表

### 問題描述
使用者問 2026-10 心電圖報表為什麼沒有新坡分隊。查證：當月系統匯出的「有勾 EKG 檢查」與「有 12 導程」名單都沒有新坡（永安也沒有），
逐案判定表 0 列，四個大隊加總等於分母 277，並非程式漏算。使用者要求之後把 0 件的分隊也列出來讓大家知道。

### 根本原因
報表只列匯出檔裡出現過的分隊（`buildComparison` 由案件數 Map 的 key 產生），當月 0 件的分隊整列不見。

### 修改的檔案與內容
- `tools/ems-report/aggregate.mjs`：新增 `includeAllSquads`（純函式），把 `BRIGADES` 有、當月沒有的分隊補成 0／0、比率 null。
- `tools/ems-report/index.mjs`：到院前預警與心電圖兩份報表在分組、排序前都先套用。
- `tools/ems-report/report.mjs`：比率為 null 時 Excel 寫「—」而不是留白。
- `tools/ems-report/aggregate.test.mjs`：新增一項測試（共 611 項全過）。
- `docs/TOOLS_SPEC.md`：1.6 補上 0 件分隊的規則。

## 2026-11-15　網頁 v1.40.0 小工具新增「強平價計算機」（只有管理員看得到）

### 問題描述
使用者要一個幣安 USDⓈ-M 永續合約「逐倉、單向持倉、單一倉位」的強平價計算機：給保證金算強平價、給目標強平價反推最少保證金，
附槓桿 1～20 倍對照表；放在小工具裡，**只有最高管理者（自己）看得到**。

### 根本原因
新功能。小工具頁已有「只給管理員」的分區機制（電腦端工具說明、使用紀錄），沿用同一套做法。

### 修改的檔案與內容
- `src/config/liquidationCalc.ts`（新增）：MMR 預設 0.5%、cum 預設 0、對照表倍數 1/2/3/4/5/10/20、顯示 2 位小數、localStorage 鍵名、底部提醒文字。
- `src/lib/liquidationCalc.ts`（新增）：型別（`LiquidationFormState`、`PositionParams`、`LiquidationResult`…）與純函式
  `calcLiquidationPrice`、`calcRequiredMargin`、`buildLeverageTable`、`calcMarginFromLeverage`、`evaluateLiquidation`（驗證＋計算的唯一入口）。
- `src/components/LiquidationCalculator.tsx`（新增）：輸入區（方向切換、依槓桿帶入、進階設定預設收起）、大字強平價／距離、目標價分析、對照表（符合綠、不符合紅）；
  輸入即時計算，上次輸入存 localStorage（讀寫都包 try/catch，壞資料改用預設值）。
- `src/pages/ToolsPage.tsx`：新增分區 `liq`（`#liq`），分頁按鈕與內容都在 `isAdmin` 判斷內；元件 `React.lazy` 延遲載入，第一次切過來才下載。
- `docs/SPEC.md`：v1.40.0，2.7 路由表與權限段落、2.10 新增「強平價計算機」說明、第 5 章目錄結構。
- `package.json`：版本 1.29.0。

### 驗證
- 使用者給的驗算案例（做多、EP 1820.01、q 0.02、MMR 0.5%）：M 18.2001 → 914.58、M 9.1001 → 1,371.86、M 1.82 → 1,737.70；目標 1384 → 最少保證金 8.86，全部吻合；做空公式另行手算核對。
- 瀏覽器實測：依槓桿帶入、手改保證金清掉槓桿欄、保證金不足提示、做空、「不會被強平」、重新整理後記住輸入、localStorage 壞資料不當機、手機寬度（390px）無橫向捲動。
- 權限實測：一般使用者、解鎖專用、救護科管理者三種角色直接打 `/tools#liq`，畫面上沒有計算機與分頁按鈕，瀏覽器也沒有下載計算機程式；只有管理員看得到。
- 注意：GitHub 儲存庫與網站打包檔是公開的，原始碼本身任何人都看得到（使用者 2026-11-15 知悉並同意照常 push）。

## 2026-11-13　小工具 v1.58.0 事後回電腦新增的 12 導程也算；兩輪獨立審查的修正

### 問題描述
使用者定的計入規則：(1) 備註有寫原因就算（第一優先）；(2) 上傳清單有「刪除」鍵的 12 導程＝同仁事後回電腦新增，到院後也算；
(3) ZOLL 程式連動（沒有刪除鍵）的 12 導程到院後才傳、又沒寫原因就不算。原本程式完全沒分辨刪除鍵。
使用者要求修改後另開新的工作階段檢查，兩輪全新子代理審查（只看程式、不讀病患資料、不連線）又找出：
打開紀錄表後畫面被帶走仍照按上傳；人工判定提示「到院後填不算」會把依規則該算的拉出分子；
補述寫在案件影音列時照片覆核被藏起來；只有一列配得上就跳過 TEMSIS 比對；讀取失敗的影音每次都重查；摘要標題不準。

### 根本原因
- 上傳清單只讀檔案類型、時間、備註、連結四欄，沒讀「操作」欄。
- 多台車挑選、人工判定清單的提示與覆核條件，沒考慮新規則與畫面被導走的情況。

### 修改的檔案與內容
- `tools/ems-report/config.mjs`：新增 `EKG.verify.actionColumns: ['操作']`、`manualUploadMarkers: ['刪除']`；`logicVersion` 6 → 7。
- `tools/ems-report/pageFinder.mjs`：`fileRows` 模式每列多回傳 `manualAdded`（只認看得見、沒停用的按鈕，跳過備註與連結格）。
- `tools/ems-report/ekgVerify.mjs`：`countsAsNumerator` 加「到院後且 `manualAdd`」；`verifyOneCase` 產生 `manualAdd` 與判定依據加註、
  log 寫出 12 導程的連動／事後新增列數；`pickUploadButton` 畫面被帶走時重新進入、只有一張紀錄表才走捷徑、讀不到 TEMSIS 列為沒比對到、配不上時寫正確原因。
- `tools/ems-report/ekgReview.mjs`：已因事後新增或寫在 12 導程列的補述而算進去的，不列照片覆核；已算進分子的不加到院後提示；
  `hasBrokenReviewFile` 不再把讀取失敗當成壞掉；`isUploadedAfterArrival` 說明移回正確位置；`ekgMedia.mjs` 重抓訊息改正。
- `tools/ems-report/index.mjs`、`ekgSummary.mjs`：到院後計入拆「備註有補述」「事後回電腦新增」兩排，不計入那排改名。
- 測試新增 4 項（共 610 項全過）；`docs/TOOLS_SPEC.md` 新增 3.4.4，3.16 各節同步。實際系統驗證待使用者登入重跑 2026-10。

## 2026-11-13　小工具 v1.57.8 一件出動多台車時，看這筆 TEMSIS 那一台的「上傳」

### 問題描述
v1.57.7 的補強實跑後，大園分隊那兩件仍判成無法判定。加診斷後發現：程式讀到的清單只有「救護紀錄表(APP)」一列，
頁面上的「12導程」只出現在上傳表單的下拉選項裡；但使用者在系統上看得到「12導程心電圖」那一列。

### 根本原因
兩件 TEMSIS 都是 02 結尾：同一個派遣案號出動兩台車，案件內部一列一台車、各有自己的「上傳」。
`readUploadPanel` 一律按第一個「上傳」（`buttons[0]`），看的是另一台車的檔案。

### 修改的檔案與內容
- `tools/ems-report/ekgVerify.mjs`：新增 `pickUploadButton`、`readCaseRecordTemsis`：多台車時以同一列配對「救護紀錄」與「上傳」，
  逐台打開有鎖頭的救護紀錄比對 TEMSIS，恰好一台相符才按那一列的「上傳」，否則判無法判定並寫出各台車號；
  `verifyOneCase` 接住這個情況；新增 `logMarkerLocations` 結構診斷；匯入 `findPairedRows`、`hasCaseDetail`、`extractLabeledCode`、`isSameCode`。
  （先試過以車號比對，PDF 讀不出可靠車號，已撤掉。）
- `docs/TOOLS_SPEC.md`：3.16 新增「一件出動多台車」。測試 607 項全過；實際系統驗證待下次登入。

## 2026-11-13　小工具 v1.57.7 上傳清單讀不到的補強（捲動、其他框架、下拉／輸入框）

### 問題描述
2026-10 大園分隊兩件判成「無法判定」，但使用者在系統的「上傳」看得到檔案，檔案類型就是「12導程心電圖」。
其中一件的檔案清單在上傳表單同一頁下方、要捲動才看得到。

### 根本原因
- 一件：按「上傳」後程式只看到上傳表單，30 秒內沒讀到下方清單——程式從不捲動，也只看內容框一個框架。
- 另一件：讀到 1 列卻沒認出 12 導程；儲存格只讀 textContent，若檔案類型以輸入框或下拉選單呈現就讀不到正確字樣（確切原因待實跑紀錄確認）。

### 修改的檔案與內容
- `tools/ems-report/ekgVerify.mjs`：`openPanelRows` 等待期間呼叫新增的 `scrollFramesToBottom`，並找內容框以外的框架（比對按下前的樣子）；
  `verifyOneCase` 在有列卻認不出時，log 寫出讀到的檔案類型。
- `tools/ems-report/pageFinder.mjs`：`fileRows` 模式的 `textOfCell` 對下拉選單取選中項、輸入框取值。
- `docs/TOOLS_SPEC.md`：3.16 新增「上傳清單讀不到」。測試 607 項全過；實際系統驗證待下次登入重查大園分隊。

## 2026-11-13　小工具 v1.57.6 撤回 v1.57.5：到院後才傳的案件影音照樣列，改問心電圖是不是到院前做的

### 問題描述
使用者說明：案件影音本來就多半是到院後才傳——院前傳輸出了問題，事後才補傳。ZOLL 介接心電圖到院後才傳而不算情有可原，
但要看案件影音是不是院前做好、事後補傳的。v1.57.5 把「到院後且備註沒補述」的影音從清單拿掉，正好把這種案件藏起來。
另外，使用者把判定同時填進了「處理狀態」欄。

### 根本原因
v1.57.5 把「上傳時間」當成「心電圖做的時間」；案件影音是補傳管道，兩者不同。

### 修改的檔案與內容
- `tools/ems-report/ekgReview.mjs`：移除 `canAffectCount` 過濾；新增 `isUploadedAfterArrival`，
  「為什麼要你看」對到院後才傳的影音加註「請看照片上心電圖的時間，是到院前做的就填算」。
- `tools/ems-report/ekgReview.test.mjs`：改成驗證到院後的照樣列、且有提示（共 607 項全過）。
- `docs/TOOLS_SPEC.md`：3.16 的段落改寫為新規則。
- 資料：2026-10 人工判定檔的「處理狀態」欄改回「已填，不用再看」（判定本身未動，先備份）。

## 2026-11-13　小工具 v1.57.5 到院後才傳的影音不列進人工判定清單

### 問題描述
使用者看 2026-10 人工判定清單時發現：有一件案件影音裡明明已經有 ZOLL 介接心電圖，卻還是被列進來要人判定。

### 根本原因
那件的 ZOLL 介接心電圖到院後 8 分鐘才傳，程式正確判成「到院後」；但案件影音的兩張照片（也都是到院後傳的）讀不出內容，
`buildReviewRows` 沒看時機就把它們列進清單。這些照片看了也不會改變數字；若使用者因為「那確實是 12 導程」填了「算」，
人工判定是最高權威，反而會把到院後的案子硬算進分子。

### 修改的檔案與內容
- `tools/ems-report/ekgReview.mjs`：新增 `canAffectCount`（純函式）：到院後、且備註沒有補述原因的影音不列（判不出內容、照片辨識判成 12 導程兩種都適用）。
- `tools/ems-report/ekgReview.test.mjs`：新增一項測試（共 607 項全過）。
- `docs/TOOLS_SPEC.md`：3.16 新增「到院後才傳的影音不列」。

## 2026-11-13　小工具 v1.57.4 人工判定的照片下載回來是空檔：重抓、不存、重跑時補下載

### 問題描述
使用者要填 2026-10 心電圖人工判定時，「要你看的照片」資料夾有很多張打不開。
檢查發現 9 張裡有 5 張是 0 位元組的空檔，清單上那幾件卻寫「照片辨識試了幾輪都讀不出任何字（可能拍糊）」。

### 根本原因
- 抓案件影音時系統回 HTTP 200、內容卻是空的；`inspectMediaFile` 只檢查狀態碼與大小上限，沒檢查空檔，
  照樣交給照片辨識（讀不出字 → 判成「程式讀不出內容」），再把空檔存進「要你看的照片」。
- 重跑同一個月時，這幾件已經有結論、規則版號也沒變，會被直接跳過，空檔永遠補不回來。

### 修改的檔案與內容
- `tools/ems-report/config.mjs`：`EKG.verify.media` 新增 `emptyBodyRetries: 2`、`emptyBodyRetryDelayMs: 3000`。
- `tools/ems-report/ekgMedia.mjs`：抓檔拆成 `fetchMediaBytes`；回來是空檔就重抓，重抓完還是空的回「讀取失敗」，
  不交給照片辨識、不存檔；`response.body()` 失敗也回讀取失敗。
- `tools/ems-report/ekgReview.mjs`：`savePhotoForReview` 遇到空的位元組不寫檔；新增 `listReviewPhotoSizes`、
  `hasBrokenReviewFile`（純函式）、`removeEmptyReviewPhotos`。
- `tools/ems-report/ekgVerify.mjs`：新增 `findCasesWithBrokenPhotos`，重跑時先刪舊空檔，
  還沒算進分子、且照片下載失敗或存檔不見／是空檔的案件視為沒有結論、重查一次。
- 測試：`ekgMedia.test.mjs` 加空檔重抓兩項、`ekgReview.test.mjs` 加壞檔判斷一項（共 606 項全過）。
- `docs/TOOLS_SPEC.md`：3.16 人工判定清單新增「下載回來是空檔」。

## 2026-11-07　小工具 v1.57.3 勾選框寫出改了哪一個；修正 SpO2／血糖值被算成 GCS-M

### 問題描述
1. 使用者要看得出改了哪個勾選，例如原本勾「到院前心跳停止」後來取消、原本勾「創傷」後來取消、「非創傷」沒勾變成有勾。
   之前雲端只寫「有 N 個勾選項目有更動」，本機報告也只寫選項、不寫區塊與勾選／取消勾選。
2. 使用者要求修改後另開新的工作階段檢查。獨立審查（全新子代理，只看程式與已遮蔽範本）找出：
   SpO2、血糖值會被算成 GCS-M；勾選只改了字時會把那段字當選項送上雲；一段裡兩個框同時改只列一個；
   個資區塊的勾選沒有套用個資規則；重新比對失敗時每一輪都重試。修完再開第二個新子代理複查，又找出：
   「兩份一模一樣」不能證明是印好的字（手寫內容解鎖前就寫了、之後沒改也一樣）；網頁規格書沒同步；GCS 距離餘裕偏小；
   靜脈輸液、骨針兩列的同名選項分不開。
3. 使用者確認所有勾選區塊的選項都可以顯示（「什麼選項改了沒差」）。

### 根本原因
- 勾選框之前刻意不判斷區塊（拿附近的標籤猜常猜錯），而同一個選項名稱會出現在好幾個區塊（「到院前心肺功能停止」在非創傷、創傷各一個），
  只寫選項看不懂；也沒有比較兩份的記號，看不出是勾選還是取消勾選。
- GCS 的 E／V／M 是單字母標籤，用一般的同一列距離 90，右邊 33 的 SpO2、56 的血糖值都先命中 M，表頭輪不到；
  加上時間點後三格同名，又被合成一處。之前 6 件剛好都沒改到 SpO2，所以沒發現。

### 修改的檔案與內容
- `tools/ems-report/config.mjs`：新增 `layout.checkboxGroups`（勾選框位置 → 區塊，取自範本、6 份實際紀錄表 203 個勾選處全部對到）、
  `layout.sameRowMaxGapByLabel: { E: 16, V: 16, M: 16 }`、`layout.sameRowEndOverlap`（從結尾量的容許值，不再借用列方向的 `rowTolerance`）、
  `sensitiveCheckboxGroups`（機制保留，依使用者確認**留空**）、`checkboxPrintedOptions`（印好的選項白名單 159 個，從已遮蔽範本產生）；
  藥物處置拆成靜脈輸液／骨針兩列；`sameRowMaxGapByLabel` 設 16；`diffRuleVersion` 升到 3。
- `tools/ems-report/sheetDiff.mjs`：`parseCheckboxes`、`describeCheckboxEdits`（每個變的框各一筆；框數不同依選項配對；只改了字回傳 `changed`、無選項）、
  `checkboxGroupOf`、`checkActionText`；勾選處多記 `checkAction`、`checkedBefore／After`、`optionVerified`（選項在兩份一模一樣才為真）；
  雲端寫「「傷病患類別」取消勾選「創傷」」，選項不在白名單或 `optionVerified` 為假只寫「「區塊」勾選有更動」，區塊外照舊只算筆數；
  刪掉已沒人用的 `checkboxOption`；
  `isWithinSameRowGap` 套用個別標籤距離；`describeCell` 改回傳陣列（`flatMap`）；補齊 JSDoc 型別。
- `tools/ems-report/revisionMonthly.mjs`：勾選列寫「區塊：勾選／取消勾選「選項」」，原內容／修改後寫「已勾選／未勾選」。
- `tools/ems-report/revisionTrack.mjs`、`revisionCheck.mjs`：重新比對失敗記 `refreshFailedVersion`，同一版規則不再重試。
- 測試：`sheetDiff.test.mjs` 新增多框、框數不同、只改了字不上雲、旁邊那段字兩份不同不上雲、個資區塊、SpO2／血糖值不算 GCS-M 等；
  手寫內容兩份一樣也不上雲、靜脈輸液／骨針分開；`npm run tool:ems:test` 602 項全過。用 6 份實際紀錄表逐格驗證（只印統計、不印內容）：
  生命徵象表每一格歸對、每份 203 個勾選處反勾一次全部對到區塊、6 件原本的結果不變。
- `docs/TOOLS_SPEC.md` v1.57.3（2.13、2.14）；`docs/SPEC.md` v1.39.1（解鎖工單後續追蹤的條列寫法）。
- 第三輪獨立審查（783cb91）沒找到個資上雲的漏洞或功能錯誤；依建議修正文件與註解的不一致（GCS 距離 20／16 並存、
  「區塊旁邊都是印好的選項」的過時說法、`sensitiveCheckboxGroups` 註解），並把 PDF 斷行切出的半句
  「拒醫療聲明:本人聲明：救護人」在網頁上顯示成「拒醫療聲明」（`checkboxOptionNames`）。

---

## 2026-11-07　小工具 v1.57.2 結案後比對的欄位判斷補強（受傷部位、指派案號、生命徵象時間點）

### 問題描述
1. 使用者看解鎖工單的後續追蹤：很多件顯示「有 N 處內容不同（未能判斷是哪一欄）」，理論上表格前面就有欄位標題，不應該判斷不出。
2. 2026110610100310422401 顯示「「時間」10:50 → 11:31」，但那是生命徵象表的量測時間，表裡有三個時間點
   （抵達現場、送醫途中、到院後），應該寫出是哪一個。

### 根本原因
拿 6 件實際比對過的案件逐格試算（每一格填的值都跑一次欄位判斷），判斷不出的只有兩種：
- **受傷部位說明**（人形圖旁 `1:肢體，擦傷，3公分。2:腹…`，一行一行往下排）：標籤「請在圖上標示說明受傷部位及其尺寸」在上方偏左，
  不同列、也不在正下方，規則對不到，而且拆成 5 行就算成 5 處「未能判斷」。雲端顯示的「未能判斷」全部是這個。
- **指派案號**：標籤「救災救護指揮中心指派案號:」很長（寬 112），同一列找標籤是從標籤**開頭**量（上限 90），號碼離開頭 120 就超過了。
- 生命徵象：只判斷「哪一欄」（表頭），沒判斷「哪個時間點」。看實際 PDF 才知道時間點小字（`現場`、`送醫途中`、`到院後`）
  印在每一格**最下面**，量測時間在它上方 10；這一件的 11:31 是**到院後**（離「送醫途中」13、離「到院後」10，只看最近會判錯）。

### 修改的檔案與內容
- `tools/ems-report/config.mjs`：`layout.regions` 加固定區塊「受傷部位及尺寸」（列 58～165、欄 620～810，6 份量過沒有別的欄位）；
  `layout.sameRowEndGap: 30`（同一列也從標籤結尾量）；新增 `vitalSigns`（三個時間點標籤與顯示名稱、表內欄位、「時間」顯示成「量測時間」、距離）；
  新增 `diffRuleVersion: 2`（比對規則版本）。
- `tools/ems-report/sheetDiff.mjs`：`isWithinSameRowGap`（開頭量或結尾量任一成立）；`vitalTimepointOf`（純函式，取「列不早於這格 3、
  不晚於 16」的第一個時間點標籤）、`qualifyVitalLabel`（`時間` → `生命徵象（到院後）量測時間`）；segment 多記 `baseLabel`，
  雲端白名單與個資判斷看它；生命徵象表裡的勾選（意識狀況）寫得出欄位，雲端寫「「生命徵象（送醫途中）意識狀況」勾選有更動」
  （仍不寫勾了哪一項），其他勾選框照舊不猜區塊（試算過，往上找區塊標題只有處置項目那幾排準）。
- `tools/ems-report/revisionMonthly.mjs`：月報的勾選列帶出欄位（`生命徵象（送醫途中）意識狀況：勾選「清」`）。
- `tools/ems-report/revisionTrack.mjs`：追蹤清單每件記 `diffRuleVersion`；新增 `pickStaleComparisons`（規則較舊、兩份檔都在的已比對案件）。
- `tools/ems-report/revisionCheck.mjs`：`checkRevisionsSafely` 每一輪先 `refreshStaleComparisons`——用本機兩份 PDF 重新比對（不必回系統），
  改寫差異說明、標成雲端待更新，網頁上已比對過的舊說法自動換新；比對時間沿用原本的，失敗只警告、保留原結果。
- 測試：`sheetDiff.test.mjs` 加 5 項、`revisionMonthly.test.mjs`、`revisionTrack.test.mjs` 各 1 項；`npm run tool:ems:test` 592 項全過。
- 實際驗證：6 件重算後雲端說法——受傷部位那兩件變成「更正「受傷部位及尺寸」」、本件變成
  「「生命徵象（到院後）量測時間」10:50 → 11:31」、GCS 那件三個時間點分開列；**沒有任何一處判斷不出**。
- `docs/TOOLS_SPEC.md` v1.57.2（2.13）。

---

## 2026-11-03　小工具 v1.57.1 修改內容分頁合併重複的案件欄

### 問題描述
使用者看匯出的總表：同一件改了好幾處（例如 GCS 三項）時，編號、TEMSIS、案件日期、出勤車輛每一列都重複一次，
希望合併成一格（或併成一行條列）。

### 根本原因
「已結案-修改內容」分頁是一處一列，案件欄在每一列都照寫一次，沒有合併。

### 修改的檔案與內容
- `tools/ems-report/revisionMonthly.mjs`：新增 `mergeCaseCells`，同一件相鄰的列把編號～出勤車輛上下合併、垂直置中；
  欄位、原內容、修改後內容仍一處一列（比併成一行好對照）。合併後篩選只認得第一列，這個分頁拿掉篩選
  （也順便解決篩選鈕擋住「出勤車輛」欄名的問題）。
- `tools/ems-report/revisionMonthly.test.mjs`：新增合併範圍與連結的測試；ems-report 585 項全過。
- 本機實跑後用 Excel 確認：三處修改的那一件合併為 A4:A6、D4:D6，編號連結仍在。
- `docs/TOOLS_SPEC.md` v1.57.1（2.14）。

---

## 2026-11-03　網頁 v1.39／小工具 v1.57.0 比對檔與解鎖修改紀錄分資料夾

### 問題描述
使用者反映：比對結果的檔案要用資料夾分類，不然整個會很雜；而且看總表的時候，不好去對照原表。

### 根本原因
`out/internal/解鎖前後比對/` 所有案件的解鎖前、結案後、差異檔全部平放在同一層，件數一多就難找；
解鎖修改紀錄只產出一份 Excel，表格上看到某一件，要自己回到那堆平放的檔案裡用 TEMSIS 找原表。

### 修改的檔案與內容
- 本機工具：
  - `tools/ems-report/revisionTrack.mjs`：新增 `revisionCaseFolder`（依案件日期分月：`{案件年月}/{TEMSIS}`，同一件每一版在一起）、
    `folderedRevisionPath`（舊檔搬家後的路徑）；`revisionFileNames` 的本機檔名改成含資料夾的相對路徑（上傳到系統的檔名不變）。
  - `tools/ems-report/revisionFiles.mjs`（新增）：`TRACKER_FILE`（從 sheetBackup 移來，原處照舊匯出）、`revisionFilePath`、
    `writeRevisionFile`（順手建資料夾）、`organizeRevisionFiles`（把舊的平放檔搬進資料夾並更新追蹤清單，絕不丟例外）。
  - `tools/ems-report/sheetBackup.mjs`、`revisionCheck.mjs`：寫檔改走 `writeRevisionFile`；結案後比對開始前先整理舊檔。
  - `tools/ems-report/revisionMonthly.mjs`：每個期間一個資料夾 `解鎖修改紀錄/{起日}至{迄日}/`，裡面是總表＋
    「未結案」「已結案」原表資料夾（`{編號}_{TEMSIS}/解鎖前.pdf、結案後.pdf、差異說明.txt`，從比對檔複製）；
    各分頁第一欄新增「編號」並做成超連結，點下去開同一件的原表資料夾（相對路徑）；摘要分頁補一行說明。
    先寫總表再重建原表資料夾，總表被 Excel 開著時不會先把舊的原表清掉。
  - `tools/ems-report/config.mjs`：`UNLOCK.revision.monthlyReport.caseFolders`、`caseFiles`。
  - 測試：`revisionTrack.test.mjs`、`revisionMonthly.test.mjs` 更新與新增（資料夾規則、舊檔路徑、編號補零、要複製的原表、超連結指向）；ems-report 584 項全過。
  - 本機實跑：6 個舊檔已搬進各案件資料夾，期間資料夾正確產出；用 Excel 開總表確認每個編號連結都解析得到對應資料夾。
- 網頁：`src/components/RevisionReportPanel.tsx` 說明改成期間資料夾與「點編號開原表」。
- 規格書：`docs/SPEC.md` v1.39（2.8 匯出面板）、`docs/TOOLS_SPEC.md` v1.57.0（2.13 檔案位置與舊檔搬家、2.14 原表資料夾）。

---

## 2026-11-03　網頁 v1.38／小工具 v1.56.0 匯出解鎖修改紀錄、解鎖工單頁分頁

### 問題描述
使用者要求：
1. 每月初匯出上個月的修改資料：未結案的是哪幾件、已結案每一件改了哪裡（原內容 → 修改後）、已結案的申請事由。
   使用者選定：只做電腦端完整版；手動觸發，預設上個月，可調到日。
2. 解鎖工單頁太長：進去一樣只看到鎖定時段、輸入解鎖與工單清單；另開分頁放匯出與立即比對。

### 根本原因
雲端只存遮蔽過的比對摘要（姓名、身分證只寫欄位名），完整前後內容只在救護科電腦；也沒有彙整一段期間的報表。
立即比對面板直接疊在解鎖工單頁上，版面越來越長。

### 修改的檔案與內容
- 本機工具：
  - `tools/ems-report/revisionMonthly.mjs`（新增）：挑期間（依解鎖時間）、分未結案／已結案、從本機兩份 PDF 重新比對出原內容 → 修改後、
    雲端補讀事由，產出四個分頁的 Excel 到 `out/internal/解鎖修改紀錄/`；`handleRevisionReportRequest` 處理網頁請求（絕不丟例外，只回寫檔名與件數）。
  - `tools/ems-report/unlockQueue.mjs`：控制文件讀寫共用化（`readPendingControl`／`writeControl`），新增
    `fetchRevisionReportRequest`、`markRevisionReportRunning`、`saveRevisionReportResult`、`fetchRequestDetails`。
  - `tools/ems-report/revisionCheck.mjs`：匯出 `readLocalSheetItems`。
  - `tools/ems-report/unlockWatch.mjs`：每一輪先處理匯出請求（不必登入，掉線時也做）；`tools/duty-watch/index.mjs` 的例行事同樣支援。
  - `tools/ems-report/index.mjs`：新指令 `revision-report`（`--from`/`--to`/`--month`，預設上個月）。
  - `tools/ems-report/config.mjs`：`UNLOCK.revision.monthlyReport`。
  - `捷徑/不常用/解鎖修改紀錄.bat`（新增）：連按兩次 Enter＝上個月，或輸入起訖日。
  - 測試：`revisionMonthly.test.mjs` 新增 10 項、`unlockWatch.test.mjs` 新增 3 項；ems-report 579 項、duty-watch 20 項全過；本機實跑產出成功。
- 安全規則：`firebase/firestore.rules` 的 `unlockControl` 新增 `revisionReport`（只有管理員能送，必須帶合法區間、起日不晚於迄日；
  監看可回寫 failed 與檔名、件數）；`scripts/rules.test.mjs` 新增 12 項，共 157 項全過。
- 網頁：
  - `src/pages/UnlockPage.tsx`：管理員多一列分頁「解鎖工單／比對與匯出」（`#revision`），兩頁保持掛載只切換顯示。
  - `src/components/RevisionReportPanel.tsx`（新增）：選期間（預設上個月）＋匯出，顯示產出狀態、檔名與件數，不提供下載。
  - `src/components/RevisionCheckPanel.tsx`：移到「比對與匯出」分頁，改用共用判斷。
  - `src/lib/revisionCheckLogic.ts`：`controlPhase`（含 failed）、`isControlBusy`、`formatMoment`、`previousMonthRange`、`validateDateRange`。
  - `src/services/revisionCheckService.ts`：兩種請求共用訂閱與送出，新增 `subscribeRevisionReport`、`requestRevisionReport`。
  - `src/types/revisionCheck.ts`：`ControlBase`、`RevisionReportControl`、`DateRange`、`ControlPhase`。
- 規格書：`docs/SPEC.md` v1.38（2.1.1、2.7、2.8、3、安全規則、目錄結構）、`docs/TOOLS_SPEC.md` v1.56.0（新增 2.14、2.3、指令表、個資例外）。

---

## 2026-11-03　網頁 v1.37／小工具 v1.55.0 管理員可按「立即比對」

### 問題描述
使用者詢問解鎖後的結案比對什麼時候跑、能不能提早。原本只在監看程式開啟時與每天跨日後的第一輪做，
同仁白天解鎖、改完又結案，要到半夜才比對；手動跑 `解鎖前後比對.bat` 又要再輸入一次驗證碼。
使用者選定：在網頁加「立即比對」按鈕，**只有管理員看得到**；不要改成定時多跑幾次。

### 根本原因
網頁與本機監看之間沒有「叫它現在做」的管道，比對只能靠開啟時與跨日觸發。

### 修改的檔案與內容
- `firebase/firestore.rules`：新增 `unlockControl/revisionCheck`——只有管理員能寫請求欄位（伺服器時間、送出者＝自己），
  `isStaff()`（本機監看的程式帳號）只能回寫處理狀態欄位；不可刪除。
- `scripts/rules.test.mjs`：新增 15 項（一般使用者／救護科管理者送不出、冒用、夾帶欄位、監看認領與回寫、不可刪除等），共 145 項全過。
- 網頁：
  - `src/types/revisionCheck.ts`（新增）：`RevisionCheckControl`、`RevisionCheckPhase`。
  - `src/lib/revisionCheckLogic.ts`（新增）：`revisionCheckPhase()` 純函式（idle／waiting／running／done）。
  - `src/services/revisionCheckService.ts`（新增）：`subscribeRevisionCheck`、`requestRevisionCheck`。
  - `src/components/RevisionCheckPanel.tsx`（新增）：面板與「立即比對」按鈕，顯示等待／比對中／完成筆數。
  - `src/pages/UnlockPage.tsx`：只有管理員（`isAdmin`）顯示面板。
  - `src/config/constants.ts`：`COLLECTIONS.unlockControl`、`UNLOCK_WATCH_POLL_SECONDS`。
- 本機工具：
  - `tools/ems-report/unlockQueue.mjs`：`isRevisionCheckPending`（純函式）、`fetchRevisionCheckRequest`、
    `markRevisionCheckRunning`、`saveRevisionCheckResult`（都只警告不丟例外）。
  - `tools/ems-report/unlockWatch.mjs`：每一輪讀請求，有就先確認登入再比對並回寫；開啟時與跨日那一輪碰上請求就一併認領；
    把重複的「確認登入」抽成 `confirmSignedIn`。
  - `tools/duty-watch/index.mjs`：值班監看的例行事同樣支援立即比對。
  - 測試：`unlockWatch.test.mjs` 新增 4 項、`unlockQueue.test.mjs` 新增 3 項；ems-report 566 項、duty-watch 20 項全過。
- 規格書：`docs/SPEC.md` v1.37（2.1.1、2.8、3、安全規則、目錄結構）、`docs/TOOLS_SPEC.md` v1.55.0（2.13）。

---

## 2026-11-03　網頁 v1.36 使用者管理改成分頁＋依角色分組

### 問題描述
使用者要求：使用者管理上方分成「目前使用者、停用、待審核」三類；「目前使用者」裡再依權限分類，版面才不會亂。

### 根本原因
原本所有帳號擠在同一個清單（待審核排前面，其餘混在一起），帳號一多就很難找。

### 修改的檔案與內容
- `src/config/constants.ts`：新增 `USER_TABS`（三個分頁的順序、標籤、空白提示）與 `USER_ROLE_GROUP_ORDER`（角色分組順序）。
- `src/lib/userGrouping.ts`（新增）：純函式 `countUsersByStatus`、`filterUsersByStatus`、`groupUsersByRole`、`effectiveRole`（白名單 email 一律算管理員）。
- `src/pages/UsersPage.tsx`：上方分頁（含人數）；「目前使用者」依角色分組顯示；有人待審核時預設開「待審核」，在其他分頁時提醒列可點擊切過去；列上拿掉重複的狀態徽章；停用帳號的按鈕改叫「重新啟用」。
- 規格書：`docs/SPEC.md` v1.36（2.6）。

---

## 2026-11-03　小工具 v1.54.3 追蹤起算改成 13:40、不設停止追蹤期限

### 問題描述
使用者要求：從現在開始的案件都必須追蹤。進一步說明：
1. 13:40 以前送出的案件都不適用新的追蹤邏輯（功能剛上線）。
2. 不設停止追蹤期限。
3. 解除線上佔用的案件不必追蹤（佔用只是把使用者放開，不是讓他修改紀錄表）。

### 根本原因
起算點原本是「11/3 整天」，13:40 上線前送出的單也會被追；另外原本解鎖後 60 天沒結案、或連續失敗 5 次就不再追。

### 修改的檔案與內容
- `tools/ems-report/config.mjs`：`UNLOCK.backup.trackRequestsFrom` 改成 `2026-11-03T13:40:00+08:00`；
  `UNLOCK.revision.maxWaitDays`、`maxFailures` 改成 null（不設限），新增 `warnAfterFailures: 5`。
- `tools/ems-report/revisionTrack.mjs`：`shouldBackupRequest` 改比時間；新增 `describeCutoff`；`planRevisionWork` 遇到 null 不逾期、不放棄。
- `tools/ems-report/revisionCheck.mjs`：一直失敗只提醒、不放棄。
- `tools/ems-report/unlock.mjs`、`unlockWatch.mjs`、`index.mjs`：說明文字。
- 測試：`revisionTrack.test.mjs` 改寫起算點測試（13:39:59 不追、13:40 整要追）、新增不設期限測試；ems-report 559 項、duty-watch 20 項全過。
- 規格書：`docs/TOOLS_SPEC.md` v1.54.3（2.13）、`docs/SPEC.md` v1.35.3（2.8）。

---

## 2026-11-03　小工具 v1.54.2 依實際紀錄表改寫結案後比對（座標比對）

### 問題描述
使用者建議：直接下載一件救護紀錄表來看，再規劃如何比對，不然問題應該很多。

### 根本原因
以 `sheet-sample` 實際取樣（3 件不同案件、已遮蔽）才看到：救護紀錄PDF(桃) **整頁轉 90 度**，
照文字順序讀時前面全是標籤、填的值擠在後面一團。原本的「逐行比對＋往上找標籤」會把姓名、身分證的變動歸錯欄。
另外取樣第一次被自己的保護誤擋：用「95% 文字一樣」判斷同一件案子，但紀錄表大部分是印好的標籤，不同案件也 95% 一樣。

### 修改的檔案與內容
- `tools/ems-report/sheetDiff.mjs`（重寫）：依座標比對——閱讀座標（依文字方向自動判斷）、同位置配對、
  欄位判斷只認固定標籤（固定區塊 → 同一列前面 → 上方表頭 → 附近）、同欄多段合併；
  勾選框只報選項（本機），雲端只寫「有 N 個勾選項目有更動」。
- `tools/ems-report/config.mjs`：`UNLOCK.revision` 換成取樣而來的 `layoutLabels`、`labelNames`（GCS-E／V／M）、
  `layout`（距離與補述欄區塊）、更新 `sensitiveLabels`、`cloudValueLabels`；拿掉逐行比對用的設定。
- `tools/ems-report/pdfText.mjs`：`extractPdfItems` 多帶文字方向。
- `tools/ems-report/revisionCheck.mjs`：改用文字＋座標比對。
- `tools/ems-report/sheetSample.mjs`：同一件案子改以指派案號判斷、同一件只取一張；每一張都重新查詢。
- 測試：`sheetDiff.test.mjs` 重寫（座標照實際取樣、值是假資料，18 項）；並用兩件真實案件（已遮蔽）互比驗證：
  每次約 37 處不同，只剩 4 處標成「附近」或判斷不出。ems-report 558 項、duty-watch 20 項全過。
- 規格書：`docs/TOOLS_SPEC.md` v1.54.2（2.13 比對規則、取樣、測試、待確認）；`docs/SPEC.md` v1.35.2（2.8 摘要寫法）。
- `package.json`：版本 1.28.2。

---

## 2026-11-03　小工具 v1.54.1／網頁 v1.35.1 未結案也顯示、11/3 前申請不追溯、紀錄表取樣

### 問題描述
使用者回饋：
1. 比對結果還沒變成已結案時，該案件後方也要顯示「案件未結案」。
2. 11/3 之前的申請案件都不追溯，避免系統浪費時間（接受這些案件無法追蹤）。
3. 建議先實際下載一件救護紀錄表來看，再規劃如何比對。

### 根本原因
1. 結案確認只在狀態「改變」時才寫回工單，還沒結案的那幾次確認不會寫，網頁只看得到「等結案後比對」。
2. 原設計對所有工單一視同仁，舊的排隊工單也會備份與追蹤。
3. 比對規則是照常見版面猜的，沒看過實際 PDF 抽出來的結構。

### 修改的檔案與內容
- `tools/ems-report/revisionCheck.mjs`：還沒結案也標成要同步，工單寫入 `lastStatus`、`lastCheckedAt`。
- `tools/ems-report/revisionTrack.mjs`：`toCloudRevision` 加 `lastStatus`；新增 `shouldBackupRequest`。
- `tools/ems-report/config.mjs`：`UNLOCK.backup.trackRequestsFrom = '2026-11-03'`。
- `tools/ems-report/unlock.mjs`：`runUnlockFlow` 新增 `skipBackup`，舊工單照舊直接解鎖、不備份不追蹤。
- `tools/ems-report/unlockWatch.mjs`、`index.mjs`：依工單申請時間算 `skipBackup`；新增 `sheet-sample` 指令。
- **新增** `tools/ems-report/sheetSample.mjs`：取 3 張紀錄表的文字與座標，只留三張共同的字（標籤），其餘遮成 〇／9／a，
  共同頭尾只留到分隔符號（不留姓氏），兩張太像就停手；每一張都重新查詢（第一次取樣第 2 張找不到按鈕）。
- `tools/ems-report/pdfText.mjs`：新增 `extractPdfItems`（文字＋座標）。
- 測試：新增 `sheetSample.test.mjs`，`revisionTrack.test.mjs` 加一項；ems-report 557 項、duty-watch 20 項全過。
- 捷徑：新增 `捷徑/不常用/紀錄表取樣.bat`，`說明.txt` 補說明。
- 網頁：`src/types/unlockRequest.ts`（`lastStatus`）、`unlockRequestService.ts`、`constants.ts`（`UNLOCK_REVISION_NOT_CLOSED`）、
  `UnlockPage.tsx`（確認過還沒結案時顯示「案件未結案」與確認時間）。
- 規格書：`docs/TOOLS_SPEC.md` v1.54.1（2.3、2.8、2.13）、`docs/SPEC.md` v1.35.1（2.8、資料模型）。
- `package.json`：版本 1.28.1。

### 尚未完成
紀錄表取樣還沒跑成：第二次執行時沒人輸入驗證碼，10 分鐘逾時。要等使用者在電腦前執行，
看過結構檔後才依實際版面修正比對規則。

---

## 2026-11-03　小工具 v1.54.0／網頁 v1.35.0 解鎖前先備份紀錄表、結案後比對差異

### 問題描述
使用者要求：
1. 有人解鎖時，先把原本的救護紀錄表（「救護紀錄PDF(桃)」）下載，上傳到該案件的「救護紀錄(鎖)」那一列 →「上傳」；
   檔案類型選「其他」、選剛下載的檔案，檔案說明填 `救護紀錄表內容-v1`（或看已經到第幾版）。
2. 每天或每次開啟時：以 TEMSIS 確認案件後來有沒有結案（救護狀態變為「已結案」）；
   已結案的，點開「救護紀錄PDF(桃)」，條列出兩張紀錄表的不同處。
3. （追問後決定）上傳失敗要重試、增加等待時間，確認沒問題才往下，一直失敗就改報需人工處理；
   舊版 PDF 留在本機；差異本機與雲端都留，雲端遇到個資只寫「更正了哪一欄」，不寫內容。

### 根本原因
原本的解鎖流程只讀紀錄表上的指派案號與 TEMSIS，全文用完即丟，解鎖之後分隊改了什麼完全無從得知。
另外查詢結果每一列有「救護紀錄PDF」與「救護紀錄PDF(桃)」兩顆按鈕，舊版固定開第一顆，不一定是「(桃)」那顆。

### 修改的檔案與內容
- **新增** `tools/ems-report/sheetBackup.mjs`：解鎖前備份。找目標紀錄表**同一列**的「上傳」、檔案類型選「其他」、
  交出 PDF（記憶體直接給檔案欄）、填檔案說明、確定上傳，回讀清單出現這一版才算成功；
  重試 3 次（等 4／10／20 秒），每次先看這一版是不是已經傳上去了，避免傳兩份。
- **新增** `tools/ems-report/revisionTrack.mjs`：追蹤清單（`out/internal/解鎖前後比對/追蹤清單.json`）與規則——
  版號（系統清單與本機清單取最大加一）、檔名、已結案判斷、查詢期間（TEMSIS 案件日期前一天～今天）、
  哪幾件該查／逾期／被下一版取代、每日觸發器、挑「(桃)」按鈕。
- **新增** `tools/ems-report/revisionCheck.mjs`：結案後比對。逐件查救護狀態，已結案就開「(桃)」PDF（核對 TEMSIS）、
  存結案後 PDF、比對、寫 `…-差異.txt`，有工單的把摘要寫回工單；絕不丟錯。
- **新增** `tools/ems-report/sheetDiff.mjs`：逐行比對與欄位判斷（純函式）；本機版完整報告、
  **雲端版只寫欄位名**（姓名、身分證等一律「更正「姓名」」；只有時間、檢傷、生命徵象且值像數字時才寫改前改後）。
- `tools/ems-report/unlock.mjs`：查詢結果改開「(桃)」那顆並保留原檔（讀不到案號時改開另一顆讀）；
  定位到目標後**先備份、失敗就不解鎖**；備份後重新進入案件確認目標沒變；解鎖成功才列入追蹤；`runUnlockFlow` 新增 `requestIds`。
  順手修正：案件內只有一顆解鎖按鈕時，改取**按鈕所在那一列**當目標（舊版固定取第 1 張，第 1 張沒鎖頭時車輛會讀錯，現在還會傳錯列）。
- `tools/ems-report/recordSheet.mjs`：`keepBytes`（交回 PDF 原檔）、`maxPages` 選項。
- `tools/ems-report/unlockQueue.mjs`：`saveResult` 一併寫 `revision`；新增 `saveRevision`。
- `tools/ems-report/unlockWatch.mjs`：開啟時與跨日時跑結案後比對；工單帶 `requestIds`。
- `tools/ems-report/index.mjs`：`unlock-online` 沒有工單但今天還沒確認過也會登入比對；`unlock --execute` 結束時順便比對；
  新增 `revision-check` 指令。
- `tools/ems-report/config.mjs`：新增 `UNLOCK.backup`、`UNLOCK.revision`、`PATHS.revisionDir`。
- `tools/duty-watch/index.mjs`、`dutyLoop.mjs`：值班監看開啟時與跨日時跑結案後比對（`runUnlockChores`）。
- 測試：新增 `sheetDiff.test.mjs`、`revisionTrack.test.mjs`，`unlockWatch.test.mjs` 加三項；
  寫測試時抓到頁碼規則 `數字/數字` 會把血壓 120/80 當頁碼丟掉，已改成只認帶「頁」的寫法。
  ems-report 548 項、duty-watch 20 項全過。
- 捷徑：新增 `捷徑/不常用/解鎖前後比對.bat`，`說明.txt` 補說明。
- 網頁：`src/types/unlockRequest.ts` 新增 `UnlockRequestRevision`；`unlockRequestService.ts` 讀 `revision`、
  建立時寫 null、重新送單清空；`UnlockPage.tsx` 結果欄多一塊「備份／比對」（只給看得到所有工單的人）；
  `constants.ts` 新增 `UNLOCK_REVISION_LABELS`。安全規則不需改（回寫本來就由 `isStaff()` 更新）。
- 規格書：`docs/TOOLS_SPEC.md` v1.54.0（0.3 個資例外、2.3、2.4、2.7、2.8、新增 2.13、5.3、5.5、5.7、5.9、7.7）；
  `docs/SPEC.md` v1.35.0（2.8 結果欄、重新送單、資料模型、安全規則）。
- `package.json`：版本 1.28.0。

### 尚未實跑確認
上傳畫面只有 8 月的結構快照、沒有真的傳過；救護紀錄表 PDF 的實際行結構也沒有樣本。
建議第一次先跑「解鎖救護紀錄表.bat」（試跑）看上傳畫面找不找得到，第一件比對完打開差異報告看欄位判斷準不準（見 TOOLS_SPEC 2.13）。

---

## 2026-11-03　網頁 v1.34.0 救護科管理者只能用解鎖工單、測試用傷票、小工具

### 問題描述
使用者要求：救護科管理者只能看解鎖工單、測試用傷票領取跟小工具，其他頁面都不能看。

### 根本原因
v1.32 把救護科管理者設計成「一般使用者＋鎖定時段」，業務管理的頁面與資料都看得到。
導覽列、路由守衛與 Firestore 規則全都依 `canUseTaskSystem()`／`isStaff()` 判斷能不能進業務系統，原本只排除解鎖專用。

### 修改的檔案與內容
- `src/lib/permissions.ts`：
  - `canUseTaskSystem()` 也排除 `emsManager`，導覽列只剩三個項目，進其他頁會被導回解鎖工單。
  - `canSeeAllUnlockRequests()` 改成「業務人員或 `canManageUnlockLock()`」，救護科管理者仍看得到所有人的工單。
  - 傷票紀錄維持只看自己領的。
- `firebase/firestore.rules`：
  - `isStaff()` 排除 `unlocker` 與 `emsManager`，救護科管理者讀不到業務、屬性、公版、假日，也不能回寫解鎖結果。
  - `unlockRequests` 讀取另加 `isLockManager()`。
- 說明文字：`src/types/user.ts`、`src/config/constants.ts`（角色提示）、`src/pages/UsersPage.tsx`（頁首說明）、`src/components/Layout.tsx`（註解）。
- 測試 `scripts/rules.test.mjs`：
  - 原「救護科管理者讀得到業務」改為讀不到。
  - 新增讀不到屬性／公版／假日、不可新增業務、看得到所有工單、不可回寫結果、傷票只看自己的。
  - 共 130 項全過。
- 規格書 `docs/SPEC.md` v1.34.0：2.1.1 權限表與角色說明、2.7 路由、2.8 工單清單、3 安全規則。
- `package.json`：版本 1.27.0。

---

## 2026-11-03　網頁 v1.33.0／小工具 v1.53.0 管理者送單不受鎖定時段限制、鎖定面板簡化

### 問題描述
使用者要求：
1. 救護科管理者或管理員需要解鎖時，不受鎖定時段限制。
2. 鎖定面板簡單就好，按鍵只要「解鎖」跟「鎖定」。

### 根本原因
v1.32 的設計是鎖定時段內誰都不能送（含管理員）。另外救護科電腦拿單時也會把鎖定範圍內的工單一律標成「時段已鎖定」，
所以光是網頁不擋還不夠，工單本身要帶一個「不受限制」的標記，工具端才分得出來。

### 修改的檔案與內容
- **工單新欄位 `lockBypass`**（`src/types/unlockRequest.ts`）：管理員／救護科管理者送的為 true，其他人為 false。
- `src/services/unlockRequestService.ts`：
  - `createUnlockRequests` 依 `canManageUnlockLock(user)` 決定要不要檢查鎖定，並寫入 `lockBypass`。
  - `requeueUnlockRequest`（只有管理員能按）同時設 `lockBypass: true`，讓「時段已鎖定」的工單重送後也會去解鎖。
- `src/pages/UnlockPage.tsx`：管理者照樣看得到哪幾筆在鎖定時段內，但只是提示、不擋送出；頁首提醒加註「你有管理權限，送出不受此限制」。
- `src/components/UnlockLockPanel.tsx`：只留「鎖定」「解鎖」兩顆按鈕，拿掉「全部解除」與長說明；狀態改成一句「目前鎖定：115 年 9 月（含）以前。」。
- `src/lib/unlockLockLogic.ts`：提示文字的按鈕名稱改成「解鎖」。
- `firebase/firestore.rules`：
  - 建立工單：`lockBypass == true` 只有 `isLockManager()` 能帶；帶了就不檢查鎖定。
  - 更新工單：`lockBypass` 只有 `isLockManager()` 能改，避免本機工具那組一般使用者帳號把鎖定範圍內的舊工單放行。
- `tools/ems-report/unlockQueue.mjs`：讀工單時帶出 `lockBypass`；新增純函式 `shouldSettleAsLocked`，有旗標的照常解鎖。
- 測試：
  - `scripts/rules.test.mjs`：新增 6 項（管理員／救護科管理者可帶旗標送、一般使用者／解鎖專用帶旗標被擋、一般使用者不可事後改旗標、管理員重新送單可設旗標）；原「管理員也不能送」改為「沒帶旗標不能送」。共 124 項全過。
  - `tools/ems-report/unlockQueue.test.mjs`：新增 1 項；ems-report 全部 515 項通過。
- 規格書：`docs/SPEC.md` v1.33.0（2.1.1、2.8、3）；`docs/TOOLS_SPEC.md` v1.53.0（5.2、5.9）。
- `package.json`：版本 1.26.0。

---

## 2026-11-03　網頁 v1.32.0／小工具 v1.52.0 救護科管理者角色＋解鎖工單鎖定時段

### 問題描述
使用者要求：
1. 使用者權限多一個「救護科管理者」。
2. 解鎖工單要能鎖時間區間：先鎖 115/9/30 以前的救護紀錄表，不給改；有人申請時顯示「該時段已經被鎖，請洽救護科人員」。
3. 救護科管理者在頁面上可以鎖定／解鎖時段，以月份為單位；鎖了某個月，那個月以前全部不能申請解鎖。

### 根本原因
原本沒有角色能管這件事，解鎖工單也不看案件日期，送什麼都收。
網頁送單時只有 TEMSIS，但 TEMSIS 前 8 碼就是案發日期（本機工具已實測 284 件全部吻合），所以送出當下就能判斷月份，不必等救護科電腦查。

### 修改的檔案與內容
- **新角色 `emsManager`（救護科管理者）**：權限同一般使用者，另外可設定鎖定時段。
  - `src/types/user.ts`：`UserRole` 加上 `emsManager`。
  - `src/config/constants.ts`：角色標籤、可指派角色清單。
  - `src/lib/permissions.ts`：新增 `canManageUnlockLock()`（管理員或救護科管理者）。
  - `src/pages/UsersPage.tsx`：頁首說明補上新角色；下拉選單自動多一項。
- **鎖定時段資料**：新增 Firestore `unlockPolicy/main`，存 `lockedThroughMonth`（西元 `YYYY-MM`，null＝不鎖）。
  - `src/types/unlockPolicy.ts`（新檔）：型別。
  - `src/services/unlockPolicyService.ts`（新檔）：訂閱與寫入。
  - 文件不存在時預設 `2026-09`（115 年 9 月），網頁 `UNLOCK_LOCK_DEFAULT_THROUGH_MONTH`、規則、工具 `UNLOCK.lock.defaultThroughMonth` 三處一致。部署後不必手動建資料就已經鎖到 9 月。
- **判斷邏輯**：`src/lib/unlockLockLogic.ts`（新檔，純函式）。
  - `isTemsisLocked`：TEMSIS 前 6 碼組成 `YYYY-MM`，跟鎖定月份做字串比較（與規則、工具同一比法）。
  - `planLock`／`planUnlock`：鎖定只能往後推、不能鎖未來月份；解鎖某月＝退回到前一個月。
  - `formatRocMonth`：顯示成民國年月。
- **送出時擋下**：
  - `src/services/unlockRequestService.ts`：新增 `findTemsisLockedErrors`／`describeTemsisLockedError`；`createUnlockRequests` 多收鎖定月份，送出前再擋一次。
  - `src/pages/UnlockPage.tsx`：頁首顯示鎖定提醒；輸入框邊打邊列出落在鎖定時段的編號（「該時段已經被鎖，請洽救護科人員」），有的話不能送出；設定還沒讀到前也不能送出。
- **鎖定面板**：`src/components/UnlockLockPanel.tsx`（新檔）。只有管理員與救護科管理者看得到；民國年＋月份選單，「鎖定到這個月（含）」「從這個月起解鎖」「全部解除」，都會先確認。
- **工單新狀態 `locked`（時段已鎖定）**：`src/types/unlockRequest.ts`、`constants.ts` 的狀態標籤與一句話。
- **安全規則** `firebase/firestore.rules`：
  - 新增 `isLockManager()`、`lockedThroughMonth()`、`temsisInLockedPeriod()`。
  - `unlockRequests` 建立時 TEMSIS 至少 6 碼，且不可落在鎖定時段（管理員也一樣）。
  - `unlockPolicy`：已核准可讀；只有管理員／救護科管理者可寫，欄位與格式固定，修改者須為自己、時間須為伺服器時間；不可刪除。
- **本機工具**（處理鎖定前就已排隊的工單）：
  - `tools/ems-report/unlockQueue.mjs`：`fetchPendingRequests` 拿單後呼叫新的 `settleLockedRequests`，讀 `unlockPolicy/main`，鎖定範圍內的直接回寫 `locked`、不去解鎖；回寫失敗也不解鎖。新增純函式 `isTemsisInLockedPeriod`。
  - `tools/ems-report/config.mjs`：新增 `UNLOCK.lock.defaultThroughMonth`。
- **測試**：
  - `scripts/rules.test.mjs`：原本「應成功送出」的測試編號改成 115 年 10 月（8 月現在會被預設鎖定擋下）；新增鎖定時段與救護科管理者 19 項，共 118 項全過。
  - `tools/ems-report/unlockQueue.test.mjs`：新增鎖定判斷 2 項；ems-report 全部 514 項通過。
- **規格書**：`docs/SPEC.md` v1.32.0（2.1.1 權限表、2.6、2.8 鎖定時段、3 資料模型與安全規則、5 目錄結構）；`docs/TOOLS_SPEC.md` v1.52.0（5.2、5.5、5.9）。
- `package.json`：版本 1.25.0。

---

## 2026-10-29　小工具 v1.51.2 裝置管理重置預估時間校正

### 問題描述
第一次正式執行時，畫面預估「約 56 分鐘」，實際 133 台 14 分鐘就做完，預估差太多。

### 根本原因
`estimatedMsPerDevice` 是在還沒真的跑過之前，用「一次載入約 10 秒」推估成一台 25 秒；實測一台只要約 6.2 秒。

### 修改的檔案與內容
- `tools/ems-report/config.mjs`：`UNLOCK.deviceReset.estimatedMsPerDevice` 由 25 秒改為 7 秒（實測 6.2 秒再留點餘裕），註解補上實測數字。
- `tools/ems-report/deviceReset.mjs`：檔頭說明改成實測時間。
- `docs/TOOLS_SPEC.md`：v1.51.2，2.12 節的時間說明改成實測值。

（同時確認：使用者回報末4碼 68DA、9D16 兩台「沒被改到」，紀錄顯示兩台都在清單內並已讀回「已啟用」，屬網頁未重新整理或裝置再次卡住，非程式漏抓；使用者決定維持只在登入時檢查。）

---

## 2026-10-29　小工具 v1.51.1 裝置管理重置依實際畫面修正（133 台照做、穿插處理解鎖申請）

### 問題描述
使用者跑了 `裝置管理重置-試跑.bat`：「是 133 台沒錯，但他怎麼好像顯示錯誤」。紀錄檔顯示
「有 133 台都是卡住的狀態，超過一輪上限 20 台，多半是畫面判讀錯了，這一輪一台都不動」。

### 根本原因
1. v1.51.0 預設「卡住的裝置只有幾台」，設了「一輪超過 20 台就判定讀錯、整輪不動」的保險；實際真的有 133 台（使用者確認都是異常）。
2. 這頁第一次被看到（試跑存下的快照），發現：
   - 有「裝置ID」欄，鎖定／啟用鈕的 onclick 也自帶裝置ID。
   - 但第一版是用「整列不變的文字」認列，會把「異常狀態」「錯誤次數」算進去，鎖定後這兩欄若改變就找不回那一列去按啟用。
   - 沒有車輛欄，「使用者」欄是「分隊/姓名」。
3. 這頁一次載入約 10 秒，一台約 25 秒，133 台近一小時；舊做法會讓這段期間的解鎖申請、值班監看的一站通登入都乾等。

### 修改的檔案與內容
- `tools/ems-report/config.mjs`：`UNLOCK.deviceReset` 補上探測結果。
  - 新增 `identityColumns: ['裝置ID']`、`labelColumns: ['使用者']`＋`labelSeparator: '/'`、`estimatedMsPerDevice`。
  - 拿掉 `maxDevicesPerRun`，`maxRows` 提高到 1000。
- `tools/ems-report/pageFinder.mjs`：`statusRows` 認列方式調整。
  - 有裝置ID 欄就用裝置ID 認列，按鈕 onclick 必須自帶該列裝置ID 才算有這顆鈕（按鈕自證）；沒有裝置ID 欄才退回整列文字。
  - 帶出分隊（`/` 前面那段）與裝置ID 末 4 碼，姓名與完整裝置ID 不外流。
- `tools/ems-report/deviceReset.mjs`：
  - 拿掉台數上限。
  - 新增 `betweenDevices`（每做完一台呼叫，供穿插處理解鎖申請，處理後重新打開裝置管理）與 `shouldStop`（停在兩台之間）。
  - 找不到清單（多半掉線）就中止這一輪；輪到時已不是持續取得資料的記為「無需處理」。
  - 顯示預估分鐘數與 `[i/N]` 進度；摘要只列需人工處理的。
- `tools/ems-report/unlockWatch.mjs`：重置時每台之間查雲端工單，有就先 `processBatch`。
- `tools/ems-report/index.mjs`：`unlock-online` 改為工單處理完、回寫之後才重置。
- `tools/duty-watch/index.mjs`：
  - 改為兩邊都登入完才重置，不再拖延一站通登入。
  - 每台之間穿插處理解鎖申請，並替一站通心跳。
- `docs/TOOLS_SPEC.md`：2.12 節改寫（實際結構、穿插與中斷、裝置ID 認列）；版本 v1.51.1。
- 測試：
  - `deviceResetDom.test.mjs` 改照實際版面造假頁面（9 項）。
  - `deviceReset.test.mjs` 更新（8 項）。
  - `unlockWatch.test.mjs` 新增穿插處理 3 項。
  - ems-report 全部 512 項、duty-watch 20 項通過。

---

## 2026-10-29　小工具 v1.51.0 線上解鎖登入後自動重置「持續取得資料」的裝置

### 問題描述
使用者：線上解鎖目前只解鎖救護紀錄表，希望把裝置管理的問題一併解決——自動偵測開啟時、或每次剛登入後，
到「系統設定 → 裝置管理」把狀態是「持續取得資料」的裝置全部按「鎖定」（變成管理者停用），再把那一列按「啟用」。

### 根本原因
裝置狀態卡在「持續取得資料」時會一直佔著資料，分隊改不了紀錄表；這原本只能人工到裝置管理逐台鎖定再啟用，
解鎖工具沒有這一步。

### 修改的檔案與內容
- `tools/ems-report/deviceReset.mjs`（新增）：導向裝置管理、挑出卡住的裝置、**逐台**鎖定→回讀確認變成管理者停用→啟用→回讀確認不再停用。
  - `pickStuckDevices` 為純函式：只挑「持續取得資料」；認不出唯一一列或沒有鎖定鈕的不動；一輪超過 20 台判定為讀錯，整輪不動。
  - 鎖了卻沒確認啟用的標成 `leftDisabled`，摘要大字警告要人手動按啟用。
  - `resetStuckDevicesSafely` 絕不拋錯，失敗只寫警告，不影響解鎖工單、不讓監看結束。
- `tools/ems-report/pageFinder.mjs`：新增頁面端模式 `statusRows`／`clickStatusRow` 與 `findStatusRows`、`clickStatusRowButton`。
  以「整列扣掉狀態欄、時間類欄位、按鈕格」的文字辨識同一列（在頁面內算成短碼，帳號原文不外流）；找列、驗此刻狀態、按下在同一次頁面執行內完成。
- `tools/ems-report/config.mjs`：新增 `UNLOCK.deviceReset`（選單文字、狀態欄名、狀態值、按鈕文字、等待與上限）。此頁尚未探測，依使用者描述先填。
- `tools/ems-report/unlockWatch.mjs`：監看開啟時、掉線重新登入後、處理工單前重新登入後各做一輪（試跑模式以試跑做）；新增可注入的 `deps.resetDevices`。
- `tools/ems-report/index.mjs`：`unlock-online --execute` 登入後先做一輪；新增 `device-reset` 指令（預設試跑，`--execute` 才動手）。
- `tools/duty-watch/index.mjs`：值班監看救護系統登入後、每次重新登入後也做一輪（在 `buildUnlockSide` 包一層，主迴圈不動）。
- 捷徑：新增 `不常用/裝置管理重置-試跑.bat`；`線上解鎖工單.bat`、`線上解鎖工單-自動監看.bat`、`值班監看.bat` 說明各補一行；`不常用/說明.txt` 補說明。
- `docs/TOOLS_SPEC.md`：新增 2.12 節，2.3 指令表與 2.8 模組表補上；版本 v1.51.0。
- 測試：新增 `deviceReset.test.mjs`（8 項）、`deviceResetDom.test.mjs`（8 項，假頁面在真瀏覽器裡驗證鎖定後時間欄變了仍找得回同一列、「停用」不被當成「啟用」、帳號不外流等）；
  `unlockWatch.test.mjs` 新增 3 項呼叫時機。ems-report 全部 508 項、duty-watch 20 項通過。

---

## 2026-10-27　網頁 v1.31.1 框選更好起手（頁面只有一排時也能從下方拉框）

### 問題描述
使用者：「拉框好像有點侷限，頁面只有一排時只能從那排拉框，往下面一點就會失敗；要選中間兩個只能從空隙開始拉，但有時候又拉不太出來。」

### 根本原因
1. SelfWeb 的 `.ws-main` 用 `align-items: flex-start`，頁面清單只有內容那麼高；頁面只有一排時，往下一點就已經不在清單裡，拉框不會啟動。（網頁版清單原本就會跟工具列等高，沒有這個問題。）
2. 兩邊都規定「按在頁面卡片上就不起手拉框」，而卡片之間的空隙只有 8px，很難剛好點中。

### 修改的檔案與內容
- `src/components/pdf/useMarqueeSelection.ts`：只有按在縮圖（拖曳排序／看大圖）或勾選框上才不起手；卡片邊框、頁碼文字處可以起手拉框。從卡片上起手、只點一下沒拉動時，不取消勾選（避免誤觸清掉勾選）。
- `docs/SPEC.md`：2.10 頁面清單的框選說明補上起手範圍；版本 v1.31.1。
- `package.json`：1.24.1。
- SelfWeb `free-tools/pdf-workspace.js`、`tool.css`、`pdf-tools.html`：同樣的起手規則；`.ws-main` 改成 `align-items: stretch`，清單跟工具列等高；快取版本號 tool.css v11、pdf-workspace.js v6。
- 測試：多選端到端測試新增 5 項（只有一排時清單仍往下延伸、從下方空白往上拉框選到中間兩頁、點下方空白取消、從頁碼文字起手拉框、只點頁碼文字不取消勾選），兩邊各 27/27 通過；工作區 21/21、預覽面板 42/42（SelfWeb 34/34）照常通過。

---

## 2026-10-27　網頁 v1.31.0 PDF 頁面清單可一次選多頁、一起移動

### 問題描述
使用者：「移動頁數的部分，希望可以用拉或多選的方式，一次選取多頁進行頁數的變更。」

### 根本原因
拖曳排序一次只能搬一頁（reducer 只有 `move: from → to`）；救護網頁沒有「往前移／往後移」，SelfWeb 的版本也只移目前那一頁；
多選只能逐一點勾選框。

### 修改的檔案與內容
- `src/lib/pdfWorkspace.ts`：
  - 新增純函式：
    - `pageIdsBetween`：連選。
    - `moveBlock`：把一批頁搬到某頁前後，保持彼此先後。
    - `shiftBlock`：整批往前或往後一格；頂到頭不動，沒變時回傳原陣列。
    - `sameOrder`、`boxesOverlap`（框選判斷）、`LayoutBox`。
  - reducer 移除 `move`，新增 `setSelection`、`selectRange`、`moveBlock`、`shift`。
- 新增 `src/components/pdf/useMarqueeSelection.ts`：清單空白處的框選。
  - 只處理滑鼠；座標以清單內容為準，拉到上下緣會自動捲動。
  - 按著 Ctrl／Shift 開始拉是加選；只點一下空白處會取消全部勾選。
- `src/components/pdf/WorkspacePageList.tsx`：
  - Ctrl＋點選加選，Shift＋點選連選；勾選中的卡片底色變淡藍。
  - 多頁拖曳：拖勾選的其中一頁時整批搬移，被拖的卡片顯示「N 頁」，一起走的卡片淡化。
  - 清單改為 `relative`、`select-none`，底部留 32px 空白，並畫出框選的框。
- `src/components/pdf/WorkspaceToolbar.tsx`：新增「往前移」「往後移」按鈕。
- `src/components/pdf/PdfToolbox.tsx`：
  - 接上新動作；「往前移／往後移」能否按，由 `shiftBlock` 判斷。
  - 操作提示改為說明多選方式。
- `src/config/pdfTools.ts`：新增 `marqueeMinDrag`、`marqueeAutoScrollEdge`、`marqueeAutoScrollStep`。
- `src/lib/pdfPageLogic.ts`：移除不再使用的 `moveItem`。
- `docs/SPEC.md`：更新至 v1.31.0，修改 2.10 工具列與頁面清單列。
- 驗證：
  - 新增多選端到端測試 22/22 通過，涵蓋：
    - Ctrl 加選與取消、Shift 連選。
    - 框選（依實際版面計算應框到的頁）、點空白取消。
    - 多頁拖曳顯示「2 頁」，搬到第 6 頁後的順序正確，搬完仍勾選，Ctrl＋Z 一次復原。
    - 整批往前／往後移、頂到頭時停用、沒勾選時移目前那頁。
    - 手機勾選後往後移。
  - 工作區測試 21/21、預覽測試 42/42 通過。
- SelfWeb 同步修改；`pdf-common.js` 一併移除 `moveItem`。

---

## 2026-10-27　網頁 v1.30.2 小工具頁改回原本左右留白的寬度

### 問題描述
使用者：「網頁格式能改回原本左右都有空間的樣子嗎，比較好看。」

### 根本原因
v1.29 為了讓並排的大圖有空間，把小工具頁的內容寬度從 1024px 放寬到 1800px。v1.30 起大圖改成從右側滑出的預覽面板，不再佔用版面，所以已不需要寬版面。

### 修改的檔案與內容
- `src/components/Layout.tsx`：移除依路徑切換寬度的 `containerWidth`，導覽列與內容一律為 `max-w-5xl`（1024px）；同時移除不再使用的 `useLocation`。
- `docs/SPEC.md`：更新至 v1.30.2，修改路由表 `/tools` 列與 2.10 的版面說明。
- SelfWeb 的 PDF 工具箱同步改回一般寬度（移除 `tool-page-wide`）。

---

## 2026-10-27　網頁 v1.30.1 預覽面板改成「點了頁面才滑進來」

### 問題描述
使用者：「感覺還是沒有跟 Claude Chat 一樣，就是一個固定視窗。我應該是點 PDF 其中的頁面，旁邊才會滑進來一個檢視視窗。」

### 根本原因
v1.30.0 在電腦寬度加入檔案時會自動打開預覽。面板是跟著工作區同一瞬間掛上去的，一出現就已經是打開的狀態，沒有滑動過程，看起來像一直固定在那裡的視窗。

### 修改的檔案與內容
- `src/components/pdf/PdfToolbox.tsx`：
  - 移除加入檔案後自動打開預覽的邏輯，以及 `previewOpensSideBySide`。
  - 預覽一開始是收起的，點頁面（或選塗黑、馬賽克、螢光筆，或按「🔍 打開大圖」）才滑進來。
- `src/hooks/usePdfWorkspace.ts`：更新 `firstPageId` 的註解。
- `docs/SPEC.md`：更新至 v1.30.1，修改 2.10「側邊預覽面板」列。
- 驗證：
  - 預覽測試 42/42 通過。新增兩項：
    - 加入檔案後不會自己跳出預覽。
    - 點頁面後 60ms 內面板仍在滑動途中，代表確實有滑入動畫。
  - 工作區測試 21/21 通過。
- SelfWeb 同步修改。

---

## 2026-10-27　網頁 v1.30.0 PDF 大圖改成側邊滑出的預覽面板；開啟檔案也記入使用紀錄

### 問題描述
1. 使用者：「其實我原本有點想要做成是 Claude Chat 如果開啟檔案的時候，他從旁邊冒出來一個預覽頁面的樣子。」
2. 使用者：「我覺得有開啟的也可以記錄。」（v1.29 只記下載）
3. 以上做完後 SelfWeb 也一併部署。

### 根本原因
1. v1.28～v1.29 的大圖是工作區裡固定的第三欄，和頁面清單搶寬度；不看大圖時也佔著位置，清單只能擠成兩欄。
2. 使用紀錄的動作只定義了四種下載方式，安全規則也只放行這四種。

### 修改的檔案與內容
- 新增 `src/components/pdf/WorkspacePreviewPanel.tsx`：側邊預覽面板（portal 掛到 body）。
  - 電腦寬度：貼齊視窗右側、從上到下滑出，並設定 `body` 的 padding-right，讓整個網站往左讓位。
    - 左緣可拖曳調寬，雙擊恢復一半寬度；寬度比例存在 localStorage，讀寫失敗時用預設值。
  - 手機寬度：蓋滿整個畫面，上方附工具列。
  - 關閉時保持掛載，用 `inert` 讓它點不到。
- `src/components/pdf/PdfToolbox.tsx`：
  - 大圖改放進預覽面板；新增 `previewOpen` 狀態。
  - 以下情況會打開預覽：
    - 點頁面。
    - 選了塗黑、馬賽克或螢光筆。
    - 按「🔍 打開大圖」。
    - 電腦寬度時加入檔案：自動打開，並跳到這次新加入的第一頁。
  - 新增 Esc 關閉；「全部清空」時收起預覽。
  - 新增 `active` 屬性：小工具頁切到其他分區時拿掉面板。
  - 加入檔案時寫一筆 `open` 使用紀錄。
  - 工具列的套用對象改寫成「第 n 頁」。
- `src/components/pdf/WorkspaceViewer.tsx`：
  - 新增 ✕ 關閉鈕（`onClose`）。
  - 大圖區塊改用 flex 撐滿面板高度，直接量測區塊寬高，不再用「視窗高度減 140px」。
- `src/components/pdf/WorkspacePageList.tsx`：頁面清單由固定 1～2 欄改為佔滿剩餘寬度的多欄（每欄 124px）。
- `src/config/pdfTools.ts`：
  - 新增 `PDF_PREVIEW_PANEL_CONFIG`（預設一半寬、最窄 380px、清單至少 420px、並排門檻 768px、動畫 0.2 秒、儲存鍵）。
  - 移除 `viewerHeightOffset`。
  - `actionLabels` 新增 `open: '開啟檔案'`。
- `src/lib/pdfWorkspace.ts`：新增純函式 `clampPanelWidth`（面板寬度上下限）與 `openUsageEntry`（開啟紀錄內容）。
- `src/hooks/usePdfWorkspace.ts`：`addFiles` 回傳 `AddFilesResult`，多了加入檔數與新加入的第一頁 id。
- 使用紀錄的型別、彙整與畫面：
  - `src/types/pdfToolUsage.ts`：`PdfUsageAction` 新增 `'open'`。
  - `src/lib/pdfUsageLogic.ts`：依人彙總改為開啟次數、下載次數與下載頁數。
  - `src/components/PdfUsageLog.tsx`：統計表新增「開啟次數」欄，明細欄名改為「動作」，說明文字同步更新。
- `src/pages/ToolsPage.tsx`：傳入 `active={shown === 'pdf'}`。
- `firebase/firestore.rules`：`pdfToolUsage` 的 action 允許 `open`。
- `scripts/rules.test.mjs`：新增「開啟檔案也可記使用紀錄」測試，共 99/99 通過。
- `docs/SPEC.md`：更新至 v1.30.0，改寫 2.10 的版面表與使用紀錄段落、2.7 的資料模型與第 3 章規則。
- 驗證：
  - 新增側邊預覽端到端測試，40/40 通過，涵蓋：
    - 滑出與讓位、清單不被蓋住、符合寬度與整頁。
    - ✕ 與 Esc 關閉、選工具自動打開、在面板裡塗黑。
    - 拖曳調寬、記住寬度、雙擊還原。
    - 開啟紀錄（2 個檔、8 頁，不含檔名）。
    - 切分區時收起面板。
    - 管理員統計：開啟 2 次、下載 1 次。
    - 手機蓋滿畫面且附工具列。
  - 原工作區測試 21/21 通過。
- SelfWeb（`free-tools/`）同步加入側邊預覽面板，不含使用紀錄，因為該站不需登入。

---

## 2026-10-27　網頁 v1.29.0 PDF 大圖放大到看得清楚；新增 PDF 工具使用紀錄（30 天內誰用過）

### 問題描述
1. 使用者：「大圖也太小了吧，左右明明還有很多空間，我目前變成還是只能放大網頁看。」
2. 使用者：「我希望記錄有誰使用過（30 日內使用紀錄）。」

### 根本原因
1. 兩個限制疊在一起：整個網站的內容最寬只有 1024px（`Layout` 的 `max-w-5xl`），三欄並排後大圖只剩約 600px；
   大圖高度又限制在視窗的 75%，直式頁面依高度縮小，寬度只剩 500px 上下，兩側大片空白。
2. 新需求，原本沒有任何使用紀錄。

### 修改的檔案與內容
| 檔案 | 內容 |
| --- | --- |
| `src/components/Layout.tsx` | 小工具頁內容寬度放寬到 1800px，其他頁維持 1024px |
| `src/components/pdf/WorkspaceViewer.tsx` | 預設「符合寬度」（撐滿右側，比畫面高時在大圖區塊內捲動）；新增 整頁／符合寬度／－／＋；解析度跟著顯示寬度，放大才重畫；固定保留捲軸位置避免寬度來回跳 |
| `src/lib/pdfWorkspace.ts` | 縮放純函式（`viewerDisplayWidth`、`zoomFactor`、`stepZoom`）；`usageEntryFromPlan`（下載內容 → 使用紀錄的數字） |
| `src/config/pdfTools.ts` | 大圖參數改為區塊高度、縮放級距、解析度級距與上限；新增 `PDF_USAGE_CONFIG`（保留 30 天、清理批次、下載方式名稱） |
| `src/components/pdf/WorkspacePageList.tsx` | 頁面清單高度與大圖區塊一致 |
| `src/types/pdfToolUsage.ts`、`src/services/pdfToolUsageService.ts`（新） | 使用紀錄型別；寫入（失敗不擋下載）、訂閱 30 天內、刪除過期 |
| `src/lib/pdfUsageLogic.ts`、`src/hooks/usePdfToolUsage.ts`、`src/components/PdfUsageLog.tsx`（新） | 依人彙總、下載方式名稱、台灣時間格式；管理員「使用紀錄」畫面（依人統計＋逐筆） |
| `src/components/pdf/WorkspaceExportPanel.tsx`、`PdfToolbox.tsx` | 下載成功後寫一筆使用紀錄 |
| `src/pages/ToolsPage.tsx` | 管理員多一個「📊 使用紀錄」分區（`#usage`）；分區改為設定驅動 |
| `src/config/constants.ts` | 新增集合 `pdfToolUsage` |
| `firebase/firestore.rules` | `pdfToolUsage`：已核准帳號可新增自己的紀錄（欄位固定、不收檔名、email 須為自己、時間須為伺服器時間）；只有管理員可讀、可刪；不可修改 |
| `scripts/rules.test.mjs` | 新增 15 項使用紀錄的規則測試（98/98 通過） |
| `package.json` | 版本 1.22.0 |
| `docs/SPEC.md` | 路由表、2.10（大圖縮放、寬版面、使用紀錄）、資料模型、安全規則、目錄結構（v1.29.0） |

驗證：規則測試 98/98；1920×1080 下大圖由約 600px 變成 1367px 寬，整頁模式整頁塞得進、放大後重畫成更高解析度（7 項）；
接本機 Firestore 模擬器跑使用紀錄 10 項：下載兩次寫兩筆且內容正確、紀錄不含檔名、一般帳號看不到使用紀錄、
管理員看到依人統計與逐筆、40 天前的紀錄不顯示且打開後被刪掉；工作區原本的 21 項全數通過。

---

## 2026-10-27　網頁 v1.28.0 PDF 工具改為單一工作區（放一次檔案就能合併、拆分、整理、編輯）

### 問題描述
使用者試用後提出：
1. 合併、拆分、頁面整理、編輯應該是同一件事：放第一份 PDF 就能做各種操作，放第二份一樣可以，不用每做一件事就重丟一次。
2. 編輯要有一條直式的工具列，讓人直接選工具處理。
3. 點某一頁時，旁邊要出現大圖，才知道這頁是什麼。
（多檔呈現方式由使用者選定：全部接成一串，下載就是合併好的一份，也可各檔分開下載。）

### 根本原因
v1.26／v1.27 沿用 SelfWeb 的四個分頁，每個分頁各自選檔、各自只做一件事；
要「刪兩頁再塗黑一個名字」就得下載一次再丟進另一個分頁。編輯分頁只有由上往下的大頁面，沒有縮圖總覽。

### 修改的檔案與內容
| 檔案 | 內容 |
| --- | --- |
| `src/components/pdf/PdfToolbox.tsx` | 改寫成工作區：上方檔案列、左直式工具列、中頁面清單、右大圖、下方下載區；Ctrl＋Z 復原、Delete 刪除 |
| `src/components/pdf/WorkspaceFileBar.tsx`（新） | 加入檔案（接在最後）、已加入檔案色點與頁數、✕ 移除整個檔、加入圖片時的頁面大小、全部清空 |
| `src/components/pdf/WorkspaceToolbar.tsx`（新） | 直式工具列：瀏覽／塗黑／馬賽克／螢光筆（四色）、左轉、右轉、刪除、復原；寫明「套用到：目前這頁／勾選的 N 頁」；手機寬度改橫排 |
| `src/components/pdf/WorkspacePageList.tsx`（新） | 頁面清單：點縮圖看大圖、勾選多頁、拖曳排序；縮圖畫出標記與旋轉，色點標示來源檔 |
| `src/components/pdf/WorkspaceViewer.tsx`（新） | 大圖：依旋轉畫出、直接框選標記（換回原方向座標存）、◀ ▶ 換頁、最近 8 張快取 |
| `src/components/pdf/WorkspaceExportPanel.tsx`（新） | 下載：全部（多檔時為合併下載）、只下載勾選、各檔分開（ZIP）、拆分（範圍／每 N 頁／每頁） |
| `src/lib/pdfWorkspace.ts`（新） | 工作區 reducer（加入、排序、轉向、刪除、移除檔案、標記、復原含勾選）與下載規劃（純函式） |
| `src/lib/pdfWorkspaceExport.ts`（新，取代 `pdfEditExport.ts`） | 依頁面清單輸出：塗黑／馬賽克整頁轉圖片、螢光筆保留文字、其他頁原樣複製並套用旋轉；同一來源檔的頁一次複製 |
| `src/hooks/usePdfWorkspace.ts`（新，取代 `useSinglePdf.ts`） | 來源檔管理：讀檔、圖片轉一頁 PDF、記下各頁尺寸與本身旋轉、清空時關閉 pdf.js 文件 |
| `src/lib/pdfEditLogic.ts` | 改為不分頁的標記運算，新增旋轉換算（畫面方向 ↔ 原方向），先畫標記再轉頁，標記會跟著轉 |
| `src/lib/pdfEngine.ts`、`pdfPageLogic.ts`、`pdfRender.ts`、`pdfMarkPaint.ts` | 拿掉各分頁專用的函式；新增 `imageToPdfBytes`、`packageFiles`（ZIP 內同名自動加序號）；繪圖可指定旋轉角度 |
| `src/components/pdf/PdfToolParts.tsx` | 縮圖可畫出標記；移除不再使用的小按鈕元件 |
| 刪除 | `PdfMergePanel`、`PdfSplitPanel`、`PdfOrganizePanel`、`PdfEditPanel`、`EditablePdfPage`、`useSinglePdf`、`pdfEditExport` |
| `src/types/pdfTools.ts`、`src/config/pdfTools.ts` | 工作區型別（來源檔、頁、標記、快照）；工作區參數（復原 50 步、大圖尺寸與快取、來源色、預設檔名） |
| `src/pages/ToolsPage.tsx` | 註解更新（舊 `#merge` 等書籤一律顯示 PDF 工具） |
| `package.json` | 版本 1.21.0 |
| `docs/SPEC.md` | 2.10 改寫為工作區、路由表、目錄結構（v1.28.0） |

驗證（暫時的免登入測試頁＋Chrome 自動操作 21 項全過，測試頁已刪除）：先加一份、再加兩份接在後面；✕ 移除整個檔；
合併下載的順序與內容；點頁看大圖、轉向後大圖變橫向、下一頁；勾選兩頁刪除、復原（勾選一併回來）、再刪；
塗黑後再轉頁 → 輸出該頁抽不出文字且尺寸轉成橫向；螢光筆頁保留文字（含 PDF 本身轉過 90° 的頁，位置截圖核對正確）；
✕ 移除標記、Ctrl＋Z 復原標記；拖曳把最後一頁拉到最前面；只下載勾選、各檔分開（3 個檔頁數正確）、拆分；
手機寬度無橫向捲動、主控台無錯誤。另：未內嵌中文字型的 PDF 縮圖正常顯示；權限 7 項（非管理員看不到電腦端工具說明）全過。

---

## 2026-10-27　網頁 v1.27.1 測試用傷票每分隊每週上限放寬為 30 張

### 問題描述
使用者希望測試用傷票每個分隊每週可以申請 30 張（原本 20 張），並確認不會影響目前已領取的進度。

### 根本原因
每週上限寫在兩個地方：前端設定 `TRIAGE_TAG_UNIT_WEEKLY_LIMIT` 與安全規則 `triageTagUnitWeeks` 的 `used <= 20`，兩邊要一起改。

**對既有進度的影響（已確認無影響）：**
- 號碼計數器 `triageTagCounter/main` 與領取紀錄 `triageTagIssues` 完全沒動，下一張號碼照原本接續發。
- 本週已領的張數（`triageTagUnitWeeks` 的 `used`）照算、不歸零：本週已領 20 張的分隊，改版後馬上還能再領 10 張。
- 不需要搬資料或補欄位；救護科（管理員專用，不限張數）與單次 100 張上限不變。

### 修改的檔案與內容
| 檔案 | 內容 |
| --- | --- |
| `src/config/triageTag.ts` | `TRIAGE_TAG_UNIT_WEEKLY_LIMIT` 20 → 30（畫面上的「已領 N / 上限」與說明文字都讀這個常數，自動跟著變） |
| `firebase/firestore.rules` | `triageTagUnitWeeks` 規則 `used <= 20` → `used <= 30`，註解同步 |
| `scripts/rules.test.mjs` | 上限案例改成 30 張（已 12 再領 19 被擋、已 12 再領 18 剛好滿可以、管理員選一般分隊領 31 被擋），後續流水號順延；84/84 通過 |
| `src/services/triageTagService.ts`、`src/pages/TriageTagPage.tsx`、`src/types/triageTag.ts` | 註解中的 20 張改為 30 張 |
| `docs/SPEC.md` | 2.9 每週上限改為 30 張，版本 v1.27.1 |

---

## 2026-10-27　網頁 v1.27.0 PDF 工具併入小工具、新增編輯（塗黑／馬賽克／螢光筆）、第一次定期安全更新

### 問題描述
使用者提出五件事：
1. 同意「定期安全更新」。
2. 問：PDF 工具只是把頁面重新排列組合，原本塗黑的應該還是黑的，不會露出來吧？
3. 希望多一個 PDF 編輯工具，可以馬賽克、塗黑、螢光筆。
4. 網頁上的東西要變 PDF，都是先印出來再掃描，很浪費時間。
5. 以上都要同步做到 SelfWeb（另見 SelfWeb 的 CHANGELOG）。
6. 想把 PDF 工具放進「小工具」，但其他人只能看到 PDF 工具，不能看到其他內容（使用者選定：電腦端工具說明只給管理員）。

### 根本原因
- 第 2 點：排列組合確實不會改變頁面，但「看起來是黑的」不等於「底下的字不見了」。
  很多檔案的塗黑只是在文字上面蓋一個黑框，字還在，複製貼上就出來。要真的遮蔽，必須把那一頁轉成圖片。
  這也決定了第 3 點編輯功能的做法。
- 測試時發現 v1.26 的 pdf.js 沒有設定中文字型對照表（cMap）等資源的位置：
  **未內嵌中文字型的 PDF（很多公文是這樣產生的）縮圖會整頁空白**，若做成編輯輸出，轉圖片時字也會消失。
- `npm audit` 查出 dompurify（critical，jsPDF 間接用到）、react-router（high）有已知漏洞。

### 修改的檔案與內容
| 檔案 | 內容 |
| --- | --- |
| `src/components/pdf/PdfEditPanel.tsx`、`EditablePdfPage.tsx`（新） | 編輯分頁：瀏覽／塗黑／馬賽克／螢光筆（四色），拖曳拉框、✕ 移除、復原上一步、清除全部；滑鼠裝置預設塗黑、觸控裝置預設瀏覽；底圖捲到附近才畫，標記一變就從乾淨底圖重畫 |
| `src/lib/pdfEditLogic.ts`（新） | 純函式：拉框換算與裁切、誤點判斷、依繪製順序（螢光筆→馬賽克→塗黑）排序、哪些頁要轉圖片、色碼轉換 |
| `src/lib/pdfMarkPaint.ts`（新） | 畫面預覽與輸出共用的繪圖：塗黑、馬賽克（逐次減半取平均色，避免文字邊緣變成怪異色塊）、螢光筆（色彩增值） |
| `src/lib/pdfEditExport.ts`（新） | 輸出：有塗黑／馬賽克的頁整頁轉成約 180 dpi 圖片（文字真的消失）；只有螢光筆的頁保留文字，原內容包進 q…Q 後另開串流畫色塊，座標用 pdf.js 換算（旋轉頁也準） |
| `src/lib/pdfRender.ts` | 開檔時帶入 cMap、標準字型、wasm 解碼器、色彩描述檔的位置；新增 `getPageGeometry`、`renderPageToCanvas` |
| `vite.config.ts`、`.gitignore` | 啟動／建置時把 pdf.js 的 `cmaps`、`standard_fonts`、`wasm`、`iccs` 複製到 `public/pdfjs/`（不進版控） |
| `src/components/pdf/PdfToolbox.tsx`（由 `pages/PdfToolsPage.tsx` 改名） | 四個分頁（加上編輯）；下方新增可展開的「網頁、文件要變成 PDF？不用印出來再掃描」 |
| `src/pages/ToolsPage.tsx` | 改寫：所有人看到 PDF 工具；管理員多一個切換可看電腦端工具說明（`#local`）；非管理員完全不渲染那一區 |
| `src/config/localTools.ts`、`src/components/LocalToolsGuide.tsx`（新） | 原本 ToolsPage 的工具清單與說明畫面搬出來 |
| `src/config/pdfTools.ts`、`src/types/pdfTools.ts` | 編輯分頁、編輯參數（解析度、馬賽克大小、螢光筆顏色）、工具列、轉 PDF 小技巧、pdf.js 資源位置；標記型別 |
| `src/App.tsx`、`Layout.tsx`、`ProtectedRoute.tsx`、`context/authContext.ts` | `/tools` 移到三種角色都能進的那一區；導覽列「小工具」所有人可見、拿掉獨立的「PDF 工具」；`/pdf-tools` 導向 `/tools` |
| `scripts/check-deps.mjs`（新）、`package.json` | `npm run deps:check`：列出已知漏洞與可更新套件；`npm audit fix`（dompurify 3.4.17、react-router 7.18.4）；pdfjs-dist 6.4.299、jszip 3.10.2；版本 1.20.0 |
| `docs/TODO.md` | 新增第 3 項「定期安全更新」：步驟、SelfWeb 手動版本對照、檢查紀錄表 |
| `docs/SPEC.md`、`docs/TOOLS_SPEC.md` | 路由表、解鎖專用帳號說明、2.10 改寫（小工具分區、編輯輸出規則、轉 PDF 小技巧、pdf.js 資源）、第 4 章、目錄結構（v1.27.0） |

驗證（暫時的免登入測試頁＋Chrome 自動操作，測試頁已刪除）：
- 編輯 12 項：塗黑＋馬賽克的頁輸出後**抽不出任何文字**、螢光筆的頁文字保留、旋轉頁的螢光筆位置正確（截圖核對）、
  誤點不建框、復原、✕ 移除、頁面尺寸與旋轉不變。
- 手刻一份「未內嵌中文字型」的 PDF：縮圖正確畫出「測試中文」、字型對照表讀取成功、沒有 pdf.js 資源警告。
- 權限 7 項：一般帳號沒有切換、頁面上沒有任何電腦端工具內容、`#local` 也打不開；管理員可切換、`#local` 直接開。
- 原本的合併／拆分／整理 19 項全數通過；手機寬度沒有橫向捲動。

---

## 2026-10-27　網頁 v1.26.0 新增「PDF 工具」頁（合併、拆分、頁面整理）

### 問題描述
使用者：「請幫忙把 selfWeb 資料夾內的 PDF 各項功能，轉到我的這個救護網頁也可以做使用。」
SelfWeb（個人網站）的 `free-tools/pdf-tools.html` 有合併、拆分、頁面整理三個 PDF 工具，
救護網頁沒有，要另外開個人網站才能用。

### 根本原因
新需求。SelfWeb 版是純 HTML＋全域變數的 vanilla JS（`pdf-common.js`、`pdf-merge.js`、
`pdf-split.js`、`pdf-organize.js`，函式庫放在 `vendor/`），無法直接塞進 React＋TypeScript 的救護網頁，
需改寫成元件，並改用 npm 套件。

### 修改的檔案與內容
| 檔案 | 內容 |
| --- | --- |
| `src/pages/PdfToolsPage.tsx`（新） | 三個分頁（同時掛載只切換顯示，換分頁不會清掉檔案）；`#merge`／`#split`／`#organize` 直接開分頁；攔下拖到拖放區外的檔案，避免瀏覽器直接開檔離開本頁 |
| `src/components/pdf/PdfMergePanel.tsx`（新） | 合併：PDF＋JPG／PNG、拖曳（手機長按）或 ↑↓ 排序、圖片放進 A4 或原尺寸、讀不了的檔案逐一列出原因 |
| `src/components/pdf/PdfSplitPanel.tsx`（新） | 拆分：範圍／擷取／每 N 頁／每頁，點縮圖選頁回填頁碼，多檔打包 ZIP |
| `src/components/pdf/PdfOrganizePanel.tsx`（新） | 頁面整理：縮圖拖曳排序、← →、左右轉、刪除、全部轉、反轉、復原 |
| `src/components/pdf/PdfToolParts.tsx`（新） | 共用：拖放選檔區、延遲繪製的頁面縮圖（旋轉用 CSS）、狀態訊息、小圖示按鈕 |
| `src/lib/pdfPageLogic.ts`（新） | 純函式：頁碼解析／壓縮、分組、頁序旋轉刪除、檔名處理 |
| `src/lib/pdfEngine.ts`（新） | pdf-lib：讀檔（有密碼、損毀給中文訊息）、合併、拆分、重排輸出；JSZip 打包；下載 |
| `src/lib/pdfRender.ts`（新） | pdf.js（legacy 版，相容舊瀏覽器）開檔、畫縮圖、關閉釋放記憶體（v6 起改用 `loadingTask.destroy()`） |
| `src/hooks/useSinglePdf.ts`（新） | 拆分、整理共用的開檔 hook，換檔或離開頁面時關閉舊文件 |
| `src/types/pdfTools.ts`、`src/config/pdfTools.ts`（新） | 型別；縮圖尺寸、A4 尺寸、留白、大檔警示門檻、分頁定義 |
| `src/App.tsx` | 新路由 `/pdf-tools`，以 `React.lazy` 延遲載入（約 1 MB 的 PDF 函式庫只在點進來時下載）；放在三種角色都能進的那一區 |
| `src/components/Layout.tsx` | 導覽列新增「PDF 工具」，三種角色都看得到 |
| `src/components/ProtectedRoute.tsx` | 註解補上 PDF 工具 |
| `package.json` | 新增 `pdf-lib`、`jszip`；`pdfjs-dist` 由開發依賴移到正式依賴；版本 1.19.0 |
| `docs/SPEC.md` | 新增 2.10、路由表、解鎖專用帳號說明、目錄結構（v1.26.0） |

驗證：暫時的免登入測試頁＋Chrome 自動操作 18 項全過（合併含壞檔與圖片、拆分範圍／擷取／每頁／超出範圍、
點縮圖回填、整理的旋轉刪除反轉與滑鼠拖曳、換分頁保留、手機寬度無橫向捲動），測試頁已刪除。

---

## 2026-10-17　v1.50.0 一站通新增「取消名單外的 DACPR 權限」

### 問題描述
使用者：「比對兩份資料，找出 A 份資料沒有的名單，登入一站通之後把那個人的 DACPR 系統權限關掉。」
A 份（保留名單）是一張圖片，只有單位與姓名；另一份（全部名單）是 Excel，裡面有身分證字號。

### 根本原因
新需求。既有的 `clear-others` 只能取消固定那 10 個子系統，且名單來自系統的「顯示全部」，
沒有「兩份名單比對」與「只取消 DQC」的能力。另外測試時發現多欄 CSV 名單會錯位：
`.csv` 被當純文字只切第一刀，「序號,單位,姓名,身分證字號」會把「序號」當成單位。

### 修改的檔案與內容
| 檔案 | 內容 |
| --- | --- |
| `tools/mci-perm/rosterDiff.mjs`（新） | 兩份名單比對（純函式）：沒同名→取消；同名同單位→保留；同名異單位、疑似抄錯字→不動並列出 |
| `tools/mci-perm/revokeUnlisted.mjs`（新） | `revoke-dqc` 主流程：從 `DACPR名單/` 找檔、比對印出、寫比對結果檔、一個都對不上就停手、逐位只取消 DQC |
| `tools/mci-perm/otherSubsystems.mjs` | `clearOthersOne` 可由 `options.codes` 指定子系統；新增 `clearCodesAll()` |
| `tools/mci-perm/config.mjs` | 新增 `REVOKE_UNLISTED`（DQC、受保護子系統、名單資料夾、檔名開頭）；`displayNames` 補 DQC |
| `tools/mci-perm/roster.mjs` | `.csv` 改走 `parseRosterMatrix`（照標題列找欄位），新增 `splitCsvText()` |
| `tools/mci-perm/index.mjs` | 新指令 `revoke-dqc`、新參數 `--keep=` |
| `tools/mci-perm/resultReport.mjs` | 匯出 `timestamp()` |
| `tools/mci-perm/*.test.mjs` | 比對規則、名單檔分類、進度檔命名、多欄 CSV 的測試 |
| `捷徑/大量傷患權限/取消名單外DACPR權限-{試跑,正式執行}.bat`（新）、`說明.txt` | 捷徑與使用說明 |
| `.gitignore` | 排除 `捷徑/大量傷患權限/DACPR名單/`（GitHub 儲存庫是公開的，含身分證的 Excel 不能被帶上去） |
| `docs/TOOLS_SPEC.md` | 新增 6.9.4，更新指令、捷徑與模組職責表 |

---

## 2026-10-17　v1.49.3 取消其他子系統：正式執行不問 yes/no，讀完名單直接開始

### 問題描述
使用者：「照樣讀名單，但是我中間不要再選 yes 之類的了，就直接開始就好，我開啟後要睡了。」

### 根本原因
`runUnitSweep()` 在讀完名單、開始逐人處理之前一律停下來問 yes/no，沒有人回答就整晚停在那裡。

### 修改的檔案與內容
| 檔案 | 內容 |
| --- | --- |
| `tools/mci-perm/index.mjs` | 新增 `--yes`：照樣印出確認訊息，但不問、直接開始 |
| `捷徑/大量傷患權限/取消其他子系統權限-正式執行.bat` | 指令加上 `--yes`，畫面說明改成「直接開始」 |
| `docs/TOOLS_SPEC.md` | 6.9.3.2c 補充 |

其他捷徑（開通、取消大傷權限）仍然要回答 yes/no。名單快取維持改名狀態，這次執行會重新讀名單。

---

## 2026-10-17　v1.49.2 讀名單時「沒進名單的人」要記下來、對得起帳

### 問題描述
試跑讀到的名單是 2,186 人，使用者說總共應該有 2,233 人，**差 47 人，但查不出是誰、為什麼**。

### 根本原因
- 名單快取只存「進了名單的人」，被跳過的（單位對不上下拉、重複列、翻頁中斷）只在當次畫面上印過
- 第二次試跑沿用快取，`last-run.log` 又是每次覆寫，讀名單那一次的紀錄就沒了
- 沿用快取時 `unitProblems` 一律給空陣列，結果檔也不會列出

### 修改的檔案與內容
| 檔案 | 內容 |
| --- | --- |
| `tools/mci-perm/unitSweep.mjs` | `buildShowAllEntries()` 多算「姓名空白」的列、單位對不上的連人一起記；`sweepShowAll()` 印出對帳行（進名單＋保留＋對不上＋重複＋空白＝讀到的列數），對不上的人與重複列寫進 problems |
| `tools/mci-perm/progress.mjs` | `saveRoster()`／`loadRoster()` 連同 `problems` 一起存取 |
| `tools/mci-perm/index.mjs` | 存名單時帶 problems；沿用快取時把 problems 帶出來；正式執行問 yes/no 前先印出沒進名單的單位與人數 |
| `tools/mci-perm/unitSweep.test.mjs` | +1：每一列都有去處、加總等於列數 |
| `docs/TOOLS_SPEC.md` | 6.9.3.2c 新增「每一列都要有去處」 |

另外把舊的名單快取改名為 `取消其他子系統-名單-舊版缺問題清單.json.bak`（沒有記問題清單），
下次執行會自動重讀名單。

---

## 2026-10-17　v1.49.1 取消其他子系統：試跑只看前 20 人

### 問題描述
使用者：試跑「感覺就是每一頁在掃著看而已」。全機關兩千多人全部試跑一遍，
花的時間跟正式執行差不多，只為了確認流程走得通太浪費。

### 根本原因
試跑捷徑沒有限制人數，會把每一位都打開權限畫面看一次。

### 修改的檔案與內容
| 檔案 | 內容 |
| --- | --- |
| `捷徑/大量傷患權限/取消其他子系統權限-試跑.bat` | 指令加上 `--limit=20`，畫面說明同步改寫 |
| `捷徑/大量傷患權限/說明.txt` | 補一段：試跑只看前 20 人、名單會存起來給正式執行沿用 |
| `docs/TOOLS_SPEC.md` | 6.9.3.2c 補充說明 |

名單仍整份讀完並存進快取（`--limit` 只限制逐人處理的人數），正式執行直接沿用。

---

## 2026-10-17　v1.49.0 一站通新增「取消其他子系統權限」

### 問題描述
使用者要求：在一站通的「SSO 各子系統登入權限設定」裡，**所有人除了 MCI 大傷系統、
ACS 耗材管理系統、DQC DA-CPR 系統以外，其他系統的權限都取消掉**。
作法比照之前的大傷權限設定；使用者另外指出兩件事：
1. 系統其實有列出所有人的方法——查詢頁的「顯示全部」，再從下方分頁一頁一頁掃
2. 只要取消子系統前面的勾選框，旁邊的權限下拉就會連動變回「請選擇權限」

### 根本原因（為什麼要改既有程式而不只是加一支）
- 規格書 6.9.3 原本寫「系統沒有列出全機關所有人的畫面」——**是錯的**。
  「顯示全部」在 2026-08-20 的探測紀錄裡就有（共 2,258 項、226 頁），當時沒注意到
- 原本的翻頁判斷只看「第一列姓名有沒有變」。逐單位查時頁數少還好；
  「顯示全部」一翻兩百多頁，相鄰兩頁第一列剛好同樣是遮蔽後的 `陳O宏` 就會誤判成翻到底，
  後面的人整批漏掉。改成比對整頁的姓名＋帳號

### 修改的檔案與內容

| 檔案 | 內容 |
| --- | --- |
| `tools/mci-perm/config.mjs` | 新增 `CLEAR_OTHERS`（要取消的 10 個 id、保留的 MCI／ACS／DQC、顯示名稱、`SSO_KEEP_UNITS` 保留單位，預設不保留）、`SHOW_ALL_SWEEP`；`SITE.flow` 新增 `resultUnitHeaders`、`showAllTexts` |
| `tools/mci-perm/otherSubsystems.mjs`（新） | 每一位的處理：讀 10 個子系統現況 → 有勾的取消 → 按確定 → 回讀查證。`resolveClearCodes()`（取消清單碰到保留的就停手）、`planSubsystemClear()`（讀不到的不當成沒權限）為純函式 |
| `tools/mci-perm/unitSweep.mjs` | 新增 `readShowAllRows()`／`sweepShowAll()`（按「顯示全部」逐頁讀姓名、帳號、單位）與純函式 `buildShowAllEntries()`（單位對回下拉、保留單位、去重）；逐單位掃描的翻頁改用整頁指紋 |
| `tools/mci-perm/grantFlow.mjs` | `readResultNames()` 可選擇一起讀單位欄；`goToNextPage()` 新增整頁指紋判斷、新增 `pageSignature()`；認列翻頁也改用指紋；匯出 `locatePerson`、`runBatch` 給新模組用 |
| `tools/mci-perm/domFind.mjs` | `readResultColumn()` 多讀一欄「單位」（只在顯示全部時用） |
| `tools/mci-perm/index.mjs` | 新增 `clear-others` 指令與 `clearOthersPlan()`；`SweepPlan` 新增可選的 `collect`（自己列名單）、`reportTitle`、`reportFilePrefix` |
| `tools/mci-perm/resultReport.mjs` | 結果檔可自訂標題與檔名開頭（本支為「取消其他子系統結果-*.md」） |
| `tools/mci-perm/.env.example` | 新增 `SSO_KEEP_UNITS` 說明 |
| `捷徑/大量傷患權限/取消其他子系統權限-{試跑,正式執行}.bat`（新） | 兩個捷徑，純 ASCII |
| `捷徑/大量傷患權限/說明.txt` | 補上新捷徑的說明 |
| 測試 | 新增 `otherSubsystems.test.mjs`（8 個）、`unitSweep.test.mjs` +7、`domFind.test.mjs` +3（含「取消 10 個後 MCI／ACS／DQC 仍勾著」的瀏覽器測試）。共 154 個全過 |
| `docs/TOOLS_SPEC.md` | 6.9.3 改寫（四支、兩種掃法、更正「沒有顯示全部」的錯誤說法），新增 6.9.3.2c，更新 6.14、6.15 |

### 保護措施
- 一律用 id 定位子系統（畫面上名稱與下拉是錯開的）；**FOS 的 id 是 `VDS`**
- 取消清單和保留清單有交集就停手，開瀏覽器之前就檢查
- 10 個都沒勾的人一顆按鈕都不按；有一個讀不到就整位停手；有一個取消不掉就不按確定
- 讀不到單位欄就整支停手；單位對不上下拉的人不猜、列進結果檔
- 預設試跑；正式執行先掃完、報出真實人數，再問一次 yes/no；可中斷續跑
- 尚未實跑：第一次請先跑試跑捷徑，確認「顯示全部」的單位欄讀得到、人數對得上

---

## 2026-10-13　v1.48.2 舊月份清理改成三處合起來算

### 問題描述
使用者：「之前 10 月份開始篩選資料的時候變成新建一個資料夾，那每三個月要刪一次資料的部分，
不知道還有沒有辦法正常實施？因為你新建資料夾的地方跟原本檔案地方放不一樣。」

### 根本原因
`pruneOldOutputs()` 對 `out/report/`、`out/internal/`、月報表資料夾**各自**算「最近三個月」。
v1.45.0 起產出改成搬進 `out/{YYYY-MM}-月報表/`，`out/report/` 不再有新月份的檔案進來，
裡面的 2026-07、2026-08 舊報表就永遠是「這個資料夾最新的三個月」，**永遠不會被清掉**。
`out/internal/` 當時還清得掉，只是因為每月的查核進度檔碰巧把月份往前推。
月報表資料夾本身的清理是正常的。

### 修改的檔案與內容
- `tools/ems-report/retention.mjs`：
  - `selectExpiredFiles()` 新增第三個參數 `referenceNames`（預設是自己），用來決定保留哪幾個月
  - `pruneOldOutputs()` 先讀三處的檔名、合起來決定「最近三個月」，再各自刪掉更舊的
  - 拆出 `listFileNames()`、`listBundleFoldersAsFileNames()`
- `tools/ems-report/retention.test.mjs`：新增兩項——純函式的 `referenceNames`，
  以及在暫存資料夾實際建檔、確認 `out/report/` 只剩舊月份時照樣會被清掉。全套 **489 項通過**。
- `docs/TOOLS_SPEC.md`：3.15 改寫清理範圍，寫明三處合起來算與不在清理範圍內的東西。

---

## 2026-10-12　v1.48.1 心電圖篩選說明只講怎麼點、怎麼篩

### 問題描述
使用者看完第一版：「那個有點太 detail，不用告訴同仁包含到案件影音判讀，
不然他直接做一張假圖上傳就尷尬了，請就是根據篩選的點法去講就好。」

### 根本原因
第一版把程式內部的判讀規則整段搬進給同仁看的說明：案件影音怎樣認定是 12 導程
（幾個導程名稱、哪些機器字樣）、到院後備註怎樣才算補述（至少 3 個字、哪些 ZOLL 樣板字不算）、
傳輸紀錄的後備路線。這些寫給分隊看，等於教人怎麼做一張過得了關的圖、寫一句過得了關的備註。

### 修改的檔案與內容
- `tools/ems-report/篩選說明/心電圖傳輸率怎麼篩.html`：
  - 刪掉「案件影音怎麼判斷是不是 12 導程」整段
  - 刪掉備註補述的認定規則、ZOLL 樣板字、傳輸紀錄後備路線、「只看檔案類型欄」等判讀細節
  - 分子改寫成「12 導程心電圖在到院前就上傳 ＋ 申訴表補進來的」；
    步驟 4、5 合併成「每一件比對兩個時間」，用一張表講算／不算
  - 到院後才傳的只說「設備或網路問題請填心電圖申訴表」
  - 常見落差加一條「個別案件對不起來，請把 TEMSIS 給承辦人查」
  - 檔頭註解寫明「刻意不寫判讀細節」與原因
- `docs/TOOLS_SPEC.md`：4.2 新增「只講怎麼點、不講程式怎麼判」一段，
  並把「改了哪條規則要改這份」的對照表從 3.4 改成 3.1／3.2／3.14
  ——**以後改 3.4.x 的判讀細節不要改這份說明**。
- 重新印出 PDF（`guides` 指令）並換掉 `out/2026-09-月報表/可發給分隊/` 裡的那份。

---

## 2026-10-12　v1.48.0 給同仁看的篩選說明 PDF

### 問題描述
使用者：「我更想知道的是他的篩選流程，他每一步是怎麼去做出來的，
可能會有同仁問我怎麼篩，他想要自己去做篩選。」接著要求兩份報表都寫，
並且「跟月報表一樣寫成一個 .md 或 pdf」。

### 根本原因
現有的 `月度報表怎麼跑.md` 是寫給承辦人的（怎麼跑程式），沒有一份寫給**分隊同仁**、
講「在系統裡怎麼查、分子分母怎麼算」的說明。篩選規則只寫在規格書與程式註解裡，
同仁看不到，也看不懂。

### 修改的檔案與內容
- **新增** `tools/ems-report/篩選說明/`：
  - `到院前預警比率怎麼篩.html`：兩次查詢的條件、出勤單位欄、增減表逐列對帳規則、
    增減表與心電圖申訴表的分別、自己算出來不一樣時的常見原因
  - `心電圖傳輸率怎麼篩.html`：三次查詢（A 勾 EKG／B 選 12 導程／C 勾 CPR）、
    聯集去重與排除 OHCA、上傳時間的找法順序、到院前後與補述原因的判定、
    申訴表怎麼補分母分子、案件影音怎麼認定是 12 導程、常見落差
  - `樣式.css`：A4 版面，只用 Windows 內建字型（印的時候不連網）
  - 內容**不放**任何案件資料、試算表網址、系統網址或帳號
- **新增** `tools/ems-report/guidePdf.mjs`：組成完整網頁後用**無頭** Chrome／Edge 印 PDF
  （`page.pdf()` 只能在無頭模式用，月報表那個瀏覽器必須有頭）；印不出來只警告。
- `tools/ems-report/config.mjs`：新增 `GUIDES`（原始檔、清單、單獨產出位置、紙張）。
- `tools/ems-report/fileNames.mjs`：副檔名加 `pdf`；`MONTHLY_OUTPUT_NAMES` 加兩份說明的名稱
  ——不加的話月報表資料夾收不進去、保留期限也清不掉。
- `tools/ems-report/index.mjs`：
  - `runMonthlyFlow()` 在收進月報表資料夾之前印 PDF，於是跟著進「可發給分隊」；
    兩份報表都失敗時不印（只有說明的資料夾會讓人以為跑成功了）
  - 新增 `guides` 指令：不必登入，印到 `out/篩選說明/` 後自動開資料夾
- `tools/ems-report/bundle.mjs`：`請先看我.txt` 的「可發給分隊」說明補上篩選說明。
- **新增** `捷徑/不常用/產出篩選說明.bat`（ASCII ＋ CRLF），並寫進同資料夾的 `說明.txt`。
- `scripts/make-portable.ps1`：可攜版一併帶走 `篩選說明/` 資料夾。
- 測試：新增 `guidePdf.test.mjs`（網頁組裝、檔名、原始檔都在、月報表資料夾認得出來、
  使用者自己的 PDF 不會被當成產出）。全套 **487 項通過**；實際跑 `guides` 印出兩份 PDF 確認版面。
- `tools/ems-report/月度報表怎麼跑.md`：產出檔表格、常見狀況、指令對照補上篩選說明。
- `docs/TOOLS_SPEC.md`：新增 4.2「給同仁看的篩選說明 PDF」，含「改了哪條規則要改哪份說明」對照表。

---

## 2026-10-10　v1.47.0 人工判定清單：檔案直接下載、填過的要看得出來

### 問題描述
使用者填完五件判定、再跑一次之後問了兩件事：

1. 「如果我寫上我自己的人工判定後，應該是存檔再跑一次他就會自動把他算入了對吧，
   但**為什麼我現在還是會有五個人工判定案件**呢？」
2. 「人工判定的圖片部分，我希望**直接幫我載下來**，
   因為你給的那個網址點進去不會有圖片，而且也沒辦法直接點。」

### 根本原因
1. **判定其實全部生效了**（那次印出「填『算』：4 件、填『不算』：1 件」），
   五列還在是因為**填過判定的列永遠保留**——那是刻意的，刪掉下次就掉回程式的判定。
   問題純粹出在呈現：大標還寫著「看完後在『你的判定』欄填…」、
   每一列的「為什麼要你看」也還寫著「程式判定不出來」，看起來像沒做完。
2. 那串網址有兩個問題，使用者兩個都踩到：
   - 要**帶著登入 Cookie** 才下載得到，直接貼進瀏覽器是空的
   - 在 Excel 裡是純文字、不是超連結，點不動

### 修改的檔案與內容
- `tools/ems-report/ekgReview.mjs`：
  - 新增 `reviewPhotoDir()` 與 `savePhotoForReview()`：把要人看的檔案存進
    `out/{YYYY-MM}-月報表/要你看的照片/`。檔名用
    `{分隊}-{月日}-{TEMSIS末4碼}-{序號}.{副檔名}`，**不沿用原始檔名**
    （實跑看過同仁拿患者姓名當檔名）；檔名固定可重現，重跑時覆蓋不累積。
  - 欄位 `檔案連結（點開看）` → **`要看的檔案（已下載）`**，寫存好的檔名；
    存不下來時才退回放網址。
  - 新增**「處理狀態」欄**（第一欄）：`★ 還沒填` ／ `已填，不用再看`。
  - 大標改寫「還有幾件要填」；一件都不用填時直接寫「全部都填好了，不用再動」。
- `tools/ems-report/ekgMedia.mjs`：`inspectMediaFile()` 在判不出來時
  把位元組交給注入的 `onNeedsReview(bytes, fileName)`，由呼叫端決定要不要落檔
  ——本檔維持「純函式 ＋ 一個 fetch」，不碰檔案系統。
- `tools/ems-report/ekgVerify.mjs`：把月份與案件資訊傳進 `inspectMediaRows()`，
  接上存檔；`MediaReview` 多一個 `savedAs`。
- `tools/ems-report/bundle.mjs`：`請先看我.txt` 加一段說明照片在哪。
- `tools/ems-report/config.mjs`：`logicVersion` 5 → 6
  ——不升版號的話，已經有結論的案件不會重跑，照片也就不會被下載。
- 測試：`ekgReview.test.mjs` 三項改成釘新欄位與新狀態。全套 **482 項通過**。
- `docs/TOOLS_SPEC.md`：3.16 新增「要看的檔案直接下載下來」與「處理狀態欄」兩節；
  檔頭版本行 v1.47.0。

> ⚠ **個資**：存下來的是患者的心電圖影像。只存「要人看的」那幾個，
> 落在月報表資料夾裡（已 gitignore、不上雲），跟著那個資料夾一起受三個月的保留期限管。

---

## 2026-10-10　v1.46.1 判定依據不再寫檔名（實跑印出了患者姓名）

### 問題描述
2026-09 用新規則重跑，兩份報表第一次都成功。但檢視紀錄時發現終端機印出：

```
理由（上傳清單的備註（12導程心電圖／楊玉全心電圖.pdf））：系統連線異常…
理由（上傳清單的備註（12導程心電圖／陳勝倉-心電圖.pdf））：系統連線異常…
```

**同仁是用患者姓名當檔名的。** 於是姓名進了終端機、`last-run.log`、
補述理由清冊與執行報告——而 `maskCode` 只遮 5 碼以上的數字，遮不掉姓名。

同一次還看到另一個誤判：龍岡 9/1 那件的檔案類型是「案件影音」、
備註也只寫「案件影音」，卻被當成補述原因而補進分子。
那是在說「這是什麼」，不是「為什麼沒能在到院前上傳」。

### 根本原因
1. `describeFileRow()` 回傳 `${檔案類型}／${檔名}`。設計時只想到「檔名可能夾帶編號」
   而靠 `maskCode` 遮數字，**沒想到檔名會是人名**。
2. 2026-09-21 使用者說明「檔案類型是案件影音就代表是人自己打的字」，
   因此那一類不套機器樣板過濾。但「只是複述類型名稱」與「機器樣板字」是兩回事，
   人自己打的字同樣可能只是複述。

### 修改的檔案與內容
- `tools/ems-report/ekgVerify.mjs`：`describeFileRow()` **只回檔案類型，不回檔名**。
  檔名對「這個理由合不合理」的判斷毫無幫助，拿掉沒有任何損失；
  要追哪一個檔案，逐案判定表上有完整 TEMSIS，回系統一查就有。
- `tools/ems-report/ekgMedia.mjs`：`isMeaningfulRemark()` 多收一個 `fileType`，
  **先把檔案類型名稱從備註裡刪掉再看剩幾個字**。
  這個過濾連 `trustAsHuman`（人自己打的字）也做。
- `tools/ems-report/config.mjs`：`logicVersion` 4 → 5
  ——升版號才會把進度檔裡那幾筆舊結論重算、順便把檔名洗掉。
- 測試：補 2 項（備註只複述類型不算補述、複述之後還有寫原因的照樣算）。
  全套 **482 項通過**。
- `docs/TOOLS_SPEC.md`：3.4.3 的樣板字表補一列、個資說明補一段；檔頭版本行 v1.46.1。

### 已清掉的既有產出
- `out/internal/2026-09-心電圖查核進度.json`：4 筆依據裡的檔名已就地洗成只有類型。
- `out/last-run.log`、`2026-09-心電圖-到院後補述理由.xlsx`、`2026-09-心電圖執行報告.md`：
  直接刪除，下次跑會重新產生（不含姓名）。

### 2026-09 這次的結果（修正前）
| 項目 | 這次 | 上次 |
| --- | --- | --- |
| 分母 | 284 | 286 |
| 分子 | 255 | 254 |
| 傳輸率 | **89.8%** | 88.8% |
| 判定不出來 | 2 件 | 3 件 |
| 紀錄表沒選 12 導程卻找到 12 導程檔案 | 5 件 | 4 件 |
| 人工判定已套用 | 算 4 件、不算 1 件 | — |

**兩份報表第一次都成功**（到院前預警比率 ＋ 12 導程心電圖）。

龍岡那件修正後不會再靠備註補回，但它同時也在分隊申訴表第 48 列，
會改由申訴那條路補進來，**分子不變**。

---

## 2026-10-10　v1.46.0 照片辨識認得出翻拍機器螢幕了

### 問題描述
使用者看完 2026-09 的人工判定清單後，附上五張實際照片逐件質疑：

- 「第一件有點不懂為什麼判定不出來，他的檔案類型就直接寫 12 導程心電圖了啊？」
- 「第二件也不太懂，很明顯就有 12 導程心電圖啊？」
- 「第四件……感覺你可能沒有把同仁翻拍 ZOLL 機器、然後裡面有心電圖樣式的也算進去」
- 「建議可以把這類型的東西都加到你的判讀規則，例如圖片內發現有 ZOLL 機器」
- 「不確定你前幾件是不是都很堅持要把所有都判讀出來才可以，
  但其實**只要有一個判讀得出來確定是 12 導程心電圖，那就可以上傳了**」

拿那五張照片跑現行規則：**一張都認不出來**（只有一張 VIEWLEAD 截圖過關）。

### 根本原因
三個互相獨立的問題，少解一個都不會成功：

1. **極性相反。** 翻拍 ZOLL 螢幕是綠字／白字配深藍底，而程式在
   「取最暗的 N% 像素當成墨水」——剛好把字丟掉、只留下背景。
2. **字太小。** 翻拍照片常常只有 1500 像素寬，螢幕上的導程名稱只有十幾像素高，
   低於 Tesseract 認得出來的下限。而 `maxEdgePixels` 只會縮小、不會放大。
3. **版面分析模式不對。** 導程名稱是散落在波形旁邊的孤立短字，
   預設的自動版面分析會試著把它們拼成段落而整組讀丟。

另外「只要有一個判讀得出來就夠」那一點也確實是個洞：
`buildReviewRows` 不管案件算沒算進分子，一律把判不出內容的影音檔列出來。

### 修改的檔案與內容
- `tools/ems-report/ekgOcr.mjs`：
  - **加入反相輪次**：背景是暗的時候，排掉最暗那一段、取最亮的 N% 當墨水；
    輸出一律轉成黑字白底（Tesseract 只認得這一種）。
  - `maxEdgePixels` → `targetEdgePixels`：**不夠大的會放大**（最多 3 倍）。
  - worker 建好後設定 `tessedit_pageseg_mode = 11`（**稀疏文字**）。
  - 移除 `dropColor`（去色）那條路：新的五輪參數不需要它，回歸測試也確認
    原本認得出來的紙本心電圖沒有變差。
- `tools/ems-report/ekgMedia.mjs`：`looksLikeTwelveLead()` 加第三條路
  ——**機器字樣 ＋ 2 個導程名稱**。機器字樣收 `ZOLL`、`Z0LL`（OCR 常把 O 讀成 0）、
  `X Series`、`VIEWLEAD`、`LIFEPAK`、`cm/mV`、`mm/s`。
  **刻意不收 `HR`、`BPM`**：生命徵象畫面也有，收了會把「只拍監視器畫面」的照片算進去。
- `tools/ems-report/ekgReview.mjs`：`buildReviewRows()` 多收一個
  「這一件算不算進分子」的判斷；**已經算進分子的，判不出內容的影音檔不再列出**。
  （本檔不直接 import `countsAsNumerator`——`ekgVerify` 會 import 本檔取用 `DECISION`，
  直接相依會繞圈，因此由 `index.mjs` 注入。）
- `tools/ems-report/config.mjs`：`ocr.passes` 改成反相／正相混合五輪；
  新增 `screenDarkTo`、`pageSegMode`、`targetEdgePixels`、`maxUpscale`；
  新增 `deviceMarkers`、`minLeadMarkersWithDevice`；`logicVersion` 3 → 4。
- 測試：`ekgMedia.test.mjs` 補 4 項，**直接用實測 OCR 原文當測資**
  （龍岡那張讀出來的 `… ZOLL 1:68:93 … v2 111 v3 72 ve vs`），
  並釘住「只有機器字樣、導程不足兩個仍判不出來」與「HR／BPM 不算機器字樣」。
  全套 **480 項通過**。
- `docs/TOOLS_SPEC.md`：3.4.2 的「照片怎麼讀」改寫成五個關鍵，
  新增「認得出這是一台心電圖機」一節與實測結果表；檔頭版本行 v1.46.0。

### 實測結果（使用者提供的真實照片）
| 照片 | 舊規則 | 新規則 |
| --- | --- | --- |
| 翻拍 ZOLL 螢幕（巴陵 9/2） | ✘ | ✅ 2 輪，7 個導程名稱 |
| 列印 12 導程報告（青埔 9/8） | ✘ 只讀到 3 個 | ✅ 1 輪，機器字樣 ＋ 3 個導程 |
| 翻拍 ZOLL 螢幕（埔心 9/12） | ✘ | ✅ 2 輪，4 個導程名稱 |
| VIEWLEAD 截圖（埔心 9/12） | ✅ | ✅ 1 輪，7 個導程名稱 |
| 翻拍 ZOLL 螢幕（龍岡 9/1） | ✘ 只讀到 2 個 | ✅ 2 輪，機器字樣 ＋ 3 個導程 |
| **反面教材**（寫著 `HR 88 BPM` 的現場照片） | — | ✅ 正確地判不出來 |

回歸測試：原本就認得出來的三種紙本心電圖版面，新規則照樣全部認出。

### 還有一件不是規則問題的
**巴陵 9/2 那一件**的理由是「案件內部的『上傳』與『傳輸紀錄』都找不到 12 導程的時間，
這一頁可以點的有：回查詢頁面」——而使用者的截圖顯示上傳清單裡明明有兩列
「檔案類型＝12導程心電圖」（18:20:12、18:20:39，到院是 19:41:25，**明顯是到院前**）。

也就是說那不是判讀規則的問題，而是**當下沒把上傳清單讀出來**（頁面時序問題）。
「無法判定」的案件續跑時一律會重查（見 3.6），下次跑應該就會過。

---

## 2026-10-10　v1.45.0 一個月一個資料夾（而且只在那裡）；移除名字會搞混的「待人工確認」

### 問題描述
使用者看完 2026-09 的產出後提出兩件事：

1. 「為什麼資料夾內的檔案，其他地方還要留存？這樣 internal 裡面還是很亂啊」
2. 「我要去哪裡確認有哪些案件是需要我看的？我看有七件可是待人工確認的檔案裡面只有三件，
   而且還是可發給分隊的？為什麼」

### 根本原因
1. v1.43.0 的收納是**複製**。當時的理由（「搬走的話續跑要用的進度檔與人工判定清單
   就不見了」）其實站不住腳——那兩份本來就被排除在收納之外，
   真正被收的全是程式不會再讀回去的純產出。於是同一份檔案三個地方各有一份，等於沒收。
2. 三個數字與兩個檔案撞在一起：
   - 執行報告寫「**3 件**判定不出來」與「**7 個**案件影音檔讀不出內容」
     ——7 是檔案數、3 是其中一種案件數，而真正要看的是**5 件案子**。
   - 有兩個名字幾乎一樣的檔案：`心電圖待人工確認`（舊的、唯讀、3 列）
     與 `心電圖-人工判定`（要填的、5 列）。
   - 前者因為落在 `out/report/` 而被收進「可發給分隊」。
   使用者於是開錯檔案，而且三個數字沒有一個對得上。

### 修改的檔案與內容
- `tools/ems-report/bundle.mjs`：**複製改成搬移**（先複製再刪原檔，不用 `rename`
  ——Windows 上 rename 到已存在的檔案會失敗，而重跑同月份時目的地本來就有舊檔）。
  說明檔改寫：把「★ 要你動手的只有一個檔案」放在顯眼位置、寫出填法四步。
- `tools/ems-report/ekgReview.mjs`：人工判定清單從 `out/internal/`
  移到**月報表資料夾的最上層**。
  - 放最上層、不進兩個子資料夾：它既不是給分隊的產出，也不是靜態紀錄，
    而是要動手填的東西，混進任何一個子資料夾都會被忽略。
  - **保留讀舊位置的能力**：使用者可能已經在舊位置那一份填好判定了，
    換位置就當成沒填的話，他的工等於白做（而且畫面上看不出來）。
    讀到舊檔之後，下一次寫檔會寫到新位置並刪掉舊檔（自然搬家）。
- **移除 `心電圖待人工確認`**（`ekgLists.mjs` 的 `writePendingList`、
  `buildPendingWorkbook`、`PENDING_COLUMNS`，以及 `index.mjs` 的呼叫）：
  它與人工判定清單列的是同一批案件（只是少了影音那幾件、也沒有可回填的判定欄）。
  **同一批東西只留一份清單。**
  檔名仍留在 `MONTHLY_OUTPUT_NAMES` 裡——舊月份資料夾還躺著幾份，
  名單裡沒有它就認不出是我們產的，保留期限到了永遠不會被清掉。
- `tools/ems-report/ekgSummary.mjs`：待確認事項的前兩條合併成**一條**，
  而且以**人工判定清單的件數**為主（那是使用者要動手的單位），檔案數只當補充說明。
  並明說「要你動手的就只有那一個檔案，裡面正好 N 列」。
- `tools/ems-report/月度報表怎麼跑.md`、`README.md`：改寫成「全部收在一個資料夾」，
  並把人工判定清單單獨拉出來講填法。
- 測試：`bundle.test.mjs` 改成釘「搬移、原處不留副本」，另補一項
  「重跑同月份時目的地已有舊檔也要蓋得過去」；
  `ekgLists.test.mjs` 移除待人工確認那一項；`ekgSummary.test.mjs` 改釘新的措辭。
  全套 **476 項通過**。
- `docs/TOOLS_SPEC.md`：4.1 改寫（含資料夾結構圖與每個決定的理由）；
  3.7 產出表、3.16、3.1.1、模組職責同步；檔頭版本行 v1.45.0。

### 已對 2026-09 的實際產出執行
9 月的 9 個檔案都搬進 `out/2026-09-月報表/`，人工判定清單（5 件）移到最上層，
`out/report/` 與 `out/internal/` 不再有 9 月的副本
（`out/internal/` 只剩 `2026-09-心電圖查核進度.json`）。
那份搬進去的舊「待人工確認」也一併刪掉了，下次跑不會再產生。

---

## 2026-10-09　v1.44.1 申訴表填不完整的列視為沒有提報

### 問題描述
使用者看到 v1.44.0 的診斷結果（申訴表 68 列有 7 列 TEMSIS 不完整）後決定：
「不完整的就不管他，當作他沒有提報過。」

功能上本來就沒把它們算進去，但它們被列在**「要你確認的事」**裡。
而那張表是累積的，同樣那幾列每個月都會再被唸一次——
待辦清單越來越長，最後整段會被跳過不看，真正要處理的事反而被淹掉。

### 修改的檔案與內容
- `tools/ems-report/ekgAppeal.mjs`：`printAppealResults()` 把「填不完整」
  從警告改成一般訊息，用語改為「視為沒有提報」；「無法處理」那幾列同樣不再用警告。
- `tools/ems-report/ekgSummary.mjs`：從 `buildTodoList()` 移除那一項；
  改在「分隊申訴表」那一段末尾**逐列列出列號**並說明視為沒有提報。
- `tools/ems-report/index.mjs`：`check-ekg-sheet` 的用語與正式流程一致。
- `tools/ems-report/ekgSummary.test.mjs`：改成釘「待辦裡不該有、但報告裡要留著」
  ——用區段比對（只檢查「要你確認的事」那一段），不用整份文件的寬鬆比對。
  全套 **476 項通過**。
- `docs/TOOLS_SPEC.md`：3.14 改寫該段；檔頭版本行 v1.44.1。

> **改成不唸不等於不留紀錄。** 列號仍然印在畫面上、也寫進執行報告，
> 因為分隊來問「我明明填了為什麼沒算」時要答得出是哪一列、為什麼。

---

## 2026-10-09　v1.44.0 心電圖申訴表也只剩 TEMSIS 一個必填欄

### 問題描述
使用者說「心電圖跟到院前預警案件扣除的欄位都有改變，幫我確認會不會有問題」。
實際讀兩張表之後：

- **到院前預警的扣除表**（5 欄：`項次｜時間｜案號(TEMSIS ID)｜扣除原因｜第1欄`）
  → v1.43.1 已經修過，現在通得過。
- **心電圖申訴表**（6 欄：`項次｜TEMSIS ID｜備註｜(無標題)｜(無標題)｜圖示`）
  → **會整份失敗**：
  `申訴表缺少必要欄位：caseDate；carNumber；place`。

而且失敗的位置最糟：套用申訴是心電圖流程的**最後一步**，前面的逐案查核要跑一個多小時。

### 根本原因
`EKG.appeal.columns` 四個欄位全是必填，缺一個就 throw，而 `applyAppealSheet()`
的呼叫端沒有接住它 → `runEkgFlow` 失敗 → 整份心電圖報表沒了。

但實際盤點之後，那三欄都不是真的必要：
- **案件日期**：TEMSIS 前 8 碼就是案發日期。拿 2026-09 的進度檔驗過，
  **284 件全部吻合**，長度也全是 22 碼。
- **救護車編號**：它只用來推分隊。但 v1.36.0 之後的原則是「分隊以系統登記為準」
  （表上填 A 隊、案件其實是 B 隊時，加到 A 隊是錯的）。配對到案件就能從系統拿分隊，
  只有「系統完全查不到的案件」才真的需要表上這一欄。
- **發生地點**：只用於「分隊＋發生地點＋時間相近」這條後備配對。

### 修改的檔案與內容
- `tools/ems-report/config.mjs`：`EKG.appeal.columns` 只留 `temsis`；
  `caseDate`／`carNumber`／`place`／`remark` 移到 `optionalColumns`，
  並在註解裡逐欄寫明「少了會怎樣」。
- `tools/ems-report/ekgAppeal.mjs`：
  - 新增 `dateFromTemsis()`：從 TEMSIS 前 8 碼推案件日期。
    **只接受長度正確的 TEMSIS**——長度不對的拿前 8 碼去推，
    會得到一個看似合法卻錯誤的日期，而日期決定這一列算哪個月。
  - `parseAppeals()`：日期先用表上那一欄，讀不出來才推算；
    顯示文字寫成 `看不懂的日期 → 2026-07-19（由 TEMSIS 推算）`，
    **表上原本寫了什麼也要留著**，不然使用者看到一個正常日期，
    不會知道表上那一格其實寫錯了。
  - `parseAppeals()`：推不出分隊**不再丟掉整列**（移除 `skipped.noSquad`）。
  - `matchAppeals()`：結果多一個 `squad`＝**實際要調整的分隊**
    （配對到案件用系統的，查不到才用表上的）。表上與系統不同時照樣採計但講出來。
  - 系統查不到、表上又推不出分隊 → 判「無法處理」並說明要補救護車編號，
    **不猜**：加到錯的分隊等於憑空改動兩個分隊的成績。
  - `tallyAdjustments()` 改用 `result.squad`；分隊不明的一個數字都不動。
- `tools/ems-report/index.mjs`、`ekgLedger.mjs`、`ekgLists.mjs`、`ekgSummary.mjs`：
  所有輸出的分隊改用 `result.squad`；移除永遠不會發生的
  「救護車編號推不出分隊」待確認項。
- **新增診斷指令 `check-ekg-sheet`**（`index.mjs` 的 `checkEkgAppealSheet()`）
  與捷徑 `捷徑/不常用/檢查心電圖申訴表.bat`：
  回報欄位結構、哪些選填欄沒有（**連帶講出少了會怎樣**）、
  TEMSIS 長度不對的是哪幾列、這個月有幾件處理得了。
  只回報欄名與筆數，不顯示網址與任何儲存格內容。
  使用者會自己調整那張表，而問題本來要到流程最後一步才會爆出來。
- `捷徑/不常用/說明.txt`：加入新捷徑的用途。
- 測試：`ekgAppeal.test.mjs` 原本三項釘的是舊行為（日期讀不出來丟整列、
  推不出分隊丟整列），改成釘新規則；另補四項——
  日期推算、TEMSIS 也不完整時才記列號、整張表沒有那三欄也要跑得起來、
  沒有 TEMSIS 欄仍然要中止。全套 **476 項通過**。
- `docs/TOOLS_SPEC.md`：3.14 新增「只有 TEMSIS 是必填欄」與「跑之前先驗」兩節；
  個資段落與捷徑表同步；檔頭版本行 v1.44.0。

### 用使用者現在這兩張表實際驗過的結果
- 扣除表：日期欄 [1]、TEMSIS 欄 [2] 都判得出來，沒有分隊欄也不影響。
  期間內最多可扣 173 件；**306 列中有 15 列的 TEMSIS 不是 22 碼**，那些不會被扣，屆時逐件列出。
- 申訴表：TEMSIS 欄 [1]、備註欄 [2]；案件日期／救護車編號／發生地點都沒有。
  2026-09 期間內可處理 **17 件**；**68 列中有 7 列的 TEMSIS 不完整**
  （6 列 17 碼、1 列 21 碼，試算表第 11、13、19、23、44、59、61 列），
  這 7 列**完全無法處理**——沒有案件日期與發生地點之後，連後備配對都用不了。

---

## 2026-10-09　v1.43.1 增減試算表的分隊欄改為選填

### 問題描述
2026-10-09 重跑 2026-09 月報表。**v1.43.0 修的 `ERR_ABORTED` 確實解決了**
——這次「到院前預警比率」順利登入、查詢、匯出（到院前預警 54 筆、送醫但沒預警 8051 件），
但接著在讀增減試算表時失敗：

```
增減試算表中找不到分隊欄（沒有任何一欄的內容大多以分隊／大隊結尾）
```

用 `check-sheet` 診斷，試算表現在只有 6 欄：
`項次｜時間｜案號(TEMSIS ID)｜送往醫院｜扣除原因｜第1欄`——**分隊欄已經被拿掉了**。

### 根本原因
v1.36.0 把扣除改成逐列對帳之後，**實際要扣哪一隊是用 TEMSIS 回查系統決定的**
（`adjustAudit.mjs` 的 `unalertedSquadOf.get(temsis)`），表上那一欄只剩一個用途
——比對填表的人有沒有抄錯欄位，抄錯了提醒一聲。

但 `resolveAdjustColumns()` 還留著舊規則，找不到分隊欄就丟例外。
於是一個**對計算完全沒有影響**的欄位，讓整份報表停擺。
`collectAdjustRows()` 也還在把「某一列沒填分隊」當成無法判讀而整列丟掉——那等於該扣的沒扣。

### 修改的檔案與內容
- `tools/ems-report/adjustSheet.mjs`：
  - `resolveAdjustColumns()` 找不到分隊欄時回 `-1`，**不再丟例外**。
    日期欄（篩期間用）與 TEMSIS 欄（對帳的鍵）仍然必要。
  - `collectAdjustRows()` 不再因為沒填分隊就丟掉整列。
  - `countAdjustmentsBySquad()`（只給 `check-sheet` 診斷用）沒有分隊欄時歸到
    「(表上沒有分隊欄)」，不當成讀不出來。
- `tools/ems-report/adjustAudit.mjs`：表上**沒填**分隊時不報成「已改扣」
  ——那是正常情形，每一列都報一次只是噪音。真的填錯才報。
- `tools/ems-report/index.mjs`：沒有分隊欄時在畫面上講一句
  「要扣哪一隊一律以系統登記為準，不影響計算」；`check-sheet` 的欄位判定結果同步。
- `tools/ems-report/adjustSheet.test.mjs`：原本釘的是舊行為（沒填分隊算無法判讀），
  改成釘新規則；另補兩項——整張表沒有分隊欄也要跑得起來、日期欄找不到仍然要丟例外。
  全套 **472 項通過**。
- `docs/TOOLS_SPEC.md`：1.13 補上分隊欄選填的規則與理由；檔頭版本行 v1.43.1。

### 2026-09 心電圖這次的結果（v1.43.0 的修正已生效）
分母 286、分子 254、傳輸率 **88.8%**（與上次相同）。

- **`12導程附檔上傳` 那件誤判已排除**：靠備註補回分子的從 5 件變 4 件。
  **分子沒變**，因為那一件同時也填在分隊申訴表第 56 列，改由申訴那條路補進來。
- **照片辨識那件現在列出來供覆核了**：青埔 9/8，辨識到 `V1、V2、V3、V6`
  四個導程名稱（**剛好踩在 4 個的下限**），而那一列備註寫著「APP人形圖受傷部位拍照」。
- 人工判定清單 5 件，全部待填。

---

## 2026-10-07　v1.43.0 2026-09 首次實跑新規則之後的四個修正

### 問題描述
2026-10-06 晚上第一次用新規則跑 2026-09 月報表（心電圖那份完成，耗時約 1 小時 16 分），
檢視結果後發現四件事：

1. **「到院前預警比率」整份失敗**，9 月只產出了心電圖那一份。
   紀錄顯示失敗在登入完成後 **0.2 秒**：`frame.goto: net::ERR_ABORTED`。
2. 使用者要求：產出檔案太多太散，希望跑完**收進一個資料夾**。
3. 到院後補述的 5 件裡，有 1 件的理由是 **`12導程附檔上傳`**
   ——那是機器樣板的變體（只是在說檔案是什麼），不是補述原因，卻讓分子 +1。
4. 有 1 件靠**照片辨識**判成 12 導程，但那一列的備註寫著
   **`APP人形圖受傷部位拍照`**，兩者明顯對不上；而這種案件完全沒有被人覆核的機會。

### 根本原因
1. `ERR_ABORTED` 是「這次導覽被另一次導覽打斷」，不是網址錯或網路斷。
   **登入剛完成那一刻，主畫面的十個 frame 還在陸續載入**，這時對內容框下 `goto`
   就被隨後抵達的頁面打斷。心電圖那份走同一個函式卻正常——差別只有它晚了一秒。
   也就是說這個失敗一直都在，只是以前運氣好。
2. 產出刻意分 `out/report/`（可外發）與 `out/internal/`（不可外發）兩處，沒有打包步驟。
3. `autoPatterns` 只收了帶 `ZOLL` 前綴的寫法。
4. 照片辨識成功的案件直接計入，`mediaReviews` 只收「判不出來」的。

### 修改的檔案與內容
- `tools/ems-report/navigation.mjs`：新增 `gotoContentWithRetry()`
  ——載入網址被打斷時**等畫面安定再重試**（最多 3 次），不直接放棄。
- **`tools/ems-report/bundle.mjs`（新檔）**：跑完把這個月的產出收進
  `out/{YYYY-MM}-月報表/`，分 `可發給分隊/` 與 `內部用-不要外發/` 兩個子資料夾。
  - **仍然分兩個子資料夾**：混成一堆遲早有人把逐案判定表一起寄給分隊。
  - **人工判定清單刻意不複製**：要填正本，放了副本使用者會填副本而程式讀不到
    ——填了卻沒生效，畫面上完全看不出來。說明檔（`請先看我.txt`）只指路。
  - 用**複製**不用搬移：搬走的話續跑要用的進度檔與人工判定清單都不見了。
  - 一個檔案都沒收到就不生資料夾；失敗只警告不中斷；放在丟例外之前，
    因此有一份報表失敗時另一份照樣收得走。
- `tools/ems-report/retention.mjs`：新增 `pruneBundleFolders()`，
  包裝資料夾一樣只留最近三個月，沿用同一套月份判定。
- `tools/ems-report/fileNames.mjs`：`MONTHLY_OUTPUT_NAMES` 加入 `月報表`
  （不加的話認不出是我們產的，過期資料夾永遠不會被清掉）。
- `tools/ems-report/config.mjs`：`autoPatterns` 補 `12導程附檔上傳`、
  `12導程心電圖附檔上傳`、`附檔上傳`；`logicVersion` 2 → 3
  （不升版號的話重跑會沿用舊結論，那件誤判的補述就改不掉）。
- `tools/ems-report/ekgVerify.mjs`：靠照片辨識判成 12 導程的也放進 `mediaReviews`，
  供人工判定清單覆核。
- `tools/ems-report/ekgSummary.mjs`：執行報告新增「靠照片辨識判成 12 導程的案件（請覆核）」
  專章，與「判不出內容」那段分開（一段是「請你決定」，一段是「已經算進分子了，確認沒猜錯」）；
  修掉指向已不存在檔案的那句（`心電圖-案件影音待人工確認` → `心電圖-人工判定`）。
- `tools/ems-report/ekgReview.mjs`：「為什麼要你看」分成「判不出內容」與「請覆核」兩種寫法。
- `tools/ems-report/ekgReview.test.mjs`：暫存夾刪不掉時不再讓整個測試檔失敗
  （Windows 上剛寫完的 xlsx 偶爾還被鎖著）。
- `package.json`：三支測試指令都加上 `--test-concurrency=2`。
  **全套測試原本會偶發地報出假失敗**（約四次有一次，每次失敗的檔案都不一樣），
  用 TAP 報告抓出真正的錯誤是
  `uncaughtException: Unable to deserialize cloned data due to invalid or unsupported version.`
  ——那是 Node 24 測試執行器在多個測試檔同時跑時，父子程序之間 IPC 反序列化失敗，
  與我們的程式無關（測試檔單獨跑一律通過）。檔案數長到 24 個之後才開始頻繁出現。
  降到併發 2 之後連跑五次都穩定，代價是整套從 17 秒變 19 秒。
  **不修的話後果是「測試會隨機說失敗」，久了就沒人相信它**，
  真正的失敗反而被當成雜訊忽略。
- 測試：新增 `bundle.test.mjs`（8 項）。全套 **470 項通過**。
- `docs/TOOLS_SPEC.md`：新增 4.1；1.8 新增 `ERR_ABORTED` 那一列；
  3.4.2、3.4.3、3.9 同步；檔頭版本行 v1.43.0。

### 2026-09 的實際結果（供對照）
分母 286、分子 254、傳輸率 **88.8%**。其中新規則的貢獻：
- 紀錄表沒選 12 導程那 22 件裡，**4 件在上傳清單找到 12 導程而補進分子**
  （這些在 v1.40.1 之前完全不會被查）
- 到院後但備註有補述：5 件（其中 1 件是上述誤判，修正後會掉出去）
- 案件影音靠照片辨識判出 1 件；7 個檔案判不出來，涉及 4 件案子

---

## 2026-10-06　v1.42.3 月份選擇併進「月度報表輸出.bat」，撤掉多餘的心電圖捷徑

### 問題描述
v1.42.2 為了能補跑指定月份，另外做了一支 `心電圖傳輸統計.bat`。
使用者指正：**月度報表本來就是「到院前預警 ＋ 到院前心電圖」兩份**，
心電圖是它的其中一件事，不該另外長出一支做同一件事的捷徑。

### 根本原因
把需求（「要能指定月份」）做成了新捷徑，而不是補在原本就該有這個能力的捷徑上。
結果是兩支捷徑做重疊的事，使用者每個月要先想「這次該點哪一支」。

### 修改的檔案與內容
- `捷徑/月度報表輸出.bat`：
  - 開頭 `set /p` 問月份，**直接按 Enter ＝上個月**（與以前完全一樣，不改變既有習慣）；
    輸入 `2026-08` 就補跑 8 月（`monthly --month=2026-08`）。
  - 跑完自動開啟 `tools\ems-report\out\internal`，使用者不必自己找人工判定清單。
  - 套件檢查從 `playwright-core` 改成 `tesseract.js`（v1.40.0 新增的照片辨識套件）
    ——既有電腦早就有 playwright-core，不會觸發 `npm install`，
    照片辨識會靜悄悄地不能用。
  - 維持純 ASCII（避免主控台中文亂碼）。
- `捷徑/心電圖傳輸統計.bat`：**刪除**（v1.42.2 加的，只存在幾分鐘）。
- `docs/TOOLS_SPEC.md`：0.6 捷徑對照表、0.6 的例行工作說明、第 3 章捷徑表、
  第 4 章月度報表各處同步；檔頭版本行 v1.42.3。

---

## 2026-10-06　v1.42.2 新增「心電圖傳輸統計.bat」捷徑

### 問題描述
使用者要求「做成類似 .bat 那種形式，讓我可以直接點就好不用打指令」。
第 3 章（12 導程心電圖到院前傳輸率）原本只能打 `npm run tool:ems -- ekg` 跑；
`月度報表輸出.bat` 雖然包含這一份，但它固定跑上個月、而且會連第 1 章一起跑，
要補跑某個指定月份（例如拿 2026-08 試新規則）非打指令不可。

### 根本原因
捷徑只做了「每月例行」那一支，沒有單獨跑第 3 章、也沒有指定月份的入口。

### 修改的檔案與內容
- `捷徑/心電圖傳輸統計.bat`（新檔）：
  - 開頭 `set /p` 問月份，**直接按 Enter ＝上個月**；輸入 `2026-08` 就補跑 8 月。
  - 套件檢查改看 `node_modules	esseract.js`（v1.40.0 新增的照片辨識套件）——
    沿用舊的 `playwright-core` 判斷的話，既有環境不會觸發 `npm install`，
    照片辨識會靜悄悄地不能用。
  - 跑完自動開啟 `tools\ems-report\out\internal`，使用者不必自己找人工判定清單。
  - 內容維持**純 ASCII**（與其他捷徑一致，避免主控台中文亂碼），
    因此提示文字不寫中文檔名，改指「上面摘要印出的那個檔名」。
- `docs/TOOLS_SPEC.md`：0.6 的捷徑對照表與第 3 章的捷徑說明各加一列；檔頭版本行 v1.42.2。

---

## 2026-10-05　小工具 v1.42.1 未結案統整用語精簡

### 問題描述
使用者覺得「不是每台車都有已結案的案件」太長，要求精簡，其他字詞能精簡的一起改，已產出的 Excel 也要改。

### 根本原因
用語問題，不涉及判斷邏輯；數字不變。

### 修改的檔案與內容
- **`tools/ems-report/openCasesReport.mjs`**：摘要與終端機改為「整件未結案的案件」「有車輛未結案的案件：N 件（含整件未結案 M 件）」；
  案件統整欄名改為「狀態統整」「車輛皆已結案」「未結案車輛」「未結案紀錄表 TEMSIS」；摘要「未結案紀錄表」；
  各張紀錄表分頁標題改為「各張紀錄表（期間）」；終端機標示改為「← 整件未結案」「← 未結案車輛：…」。
- **`tools/ems-report/openCasesReport.test.mjs`**、`openCases.mjs`、`config.mjs`、`index.mjs`：跟著改用語（註解與測試）。
- **`src/pages/ToolsPage.tsx`**：說明文字改用新用語。
- **`docs/TOOLS_SPEC.md`**：第 9 章本文改用新用語（v1.42.1；舊版本註記維持原文）；`docs/SPEC.md` 版本註記（v1.25.2）。
- 2026-09 報表以新用語重產：整件未結案 31 件、有車輛未結案 93 件（與上一版相同）。測試 462 個全過。

## 2026-10-05　小工具 v1.42.0 未結案統整新增「不是每台車都有已結案」的案件數

### 問題描述
使用者要再細篩：同一件案子裡，同一台車一張已結案都沒有的情形。只看「整件案子有沒有已結案」，
會把「觀音91 結了、新坡92／新屋92 都沒結」這種案件算成有結案而漏掉。指定仍以**案件數**呈現。

### 根本原因
新需求。原統整只判斷整件案子，沒有分車輛。

### 修改的檔案與內容
- **`tools/ems-report/openCases.mjs`**：新增 `findVehiclesWithoutClosed()`（依派遣車輛分組，那台任一張已結案就算有結）；
  案件統整多 `vehiclesWithoutClosed`；`countSummaries()` 多 `withUnclosedVehicle`。
- **`tools/ems-report/openCasesReport.mjs`**：案件統整多「每台車都有已結案」「沒有已結案的車」兩欄；
  摘要與終端機多一行「不是每台車都有已結案的案件：N 件」；底色分兩種（整件沒結淺黃、有車沒結淺橘）。
- **`tools/ems-report/config.mjs`**：新增 `OPEN_CASES.partialHighlightArgb`。
- 測試：`openCases.test.mjs`、`openCasesReport.test.mjs` 補上依車輛判斷、兩個案件數與兩種底色；全部 462 個通過。
- **`src/pages/ToolsPage.tsx`**：說明補上第二個數字與底色。
- 文件：`docs/TOOLS_SPEC.md` 9.1、9.3、9.4、9.6、9.9（v1.42.0）；`docs/SPEC.md` 版本註記（v1.25.1）。
- 2026-09 報表以既有檔案重產（讀「案件統整」「各張紀錄表」還原後用新版輸出，張數逐件核對一致；原檔備份在本機暫存）：
  整件沒結 31 件、**不是每台車都有已結案 93 件**。

---

## 2026-10-05　小工具 v1.41.1 按查詢後等結果頁換上來；案件列表只點案號相符的列

### 問題描述
未結案案件統整第一次實跑（2026-09，132 件），有一件的備註寫著
「案件列表以這個案號查到 30 筆，取第一筆統整，請自行確認」，使用者詢問是什麼意思。

### 根本原因
- 案件列表一打開就先列出 30 筆最近的案件。
- `submitQuery` 按下查詢後只等 `load` 事件＋1.5 秒緩衝，而 `load` 是主頁面的事件（早就觸發過），
  實際上只等了 1.5 秒。那一次伺服器回得慢，讀到的是**查詢前**的 30 筆，再「取第一列」去點。
- 這次碰巧第一下落空、第二下才在新頁面點到正確的那一列，結果是對的（日期與 TEMSIS 時分秒都對得上；
  另逐件核對 132 件全部對得上案件日期、無重複），但機制上可能點進別件案子而不報錯。

### 修改的檔案與內容
- **`tools/ems-report/caseFlow.mjs`**：`submitQuery` 改用「文件記號」判定，等內容框真的換成新文件（最多 60 秒）才往下；
  `openCaseByDispatchNo` 逐列讀「案號」欄，只點與派遣案號相符的那一列（新增純函式 `matchCaseRows`），一列都不符就丟錯交給重試。
- **`tools/ems-report/navigation.mjs`**：`stampContent`、`waitForContentReplaced` 改為匯出供共用。
- **`tools/ems-report/config.mjs`**：新增 `UNLOCK.caseListColumns.caseNo`。
- **`tools/ems-report/openCases.mjs`**：備註改寫成「有 N 列的案號都是這一號」（只有真的重號才會出現）。
- **`tools/ems-report/caseFlow.test.mjs`**（新增）：結果頁 8 秒才回來時必須等到；案號比對三種情況。全部 461 個測試通過。
- **`docs/TOOLS_SPEC.md`**：9.3 表格、新增 9.9 實跑結果與修正（v1.41.1）。
- 上述兩個函式是解鎖、心電圖逐案查核、未結案統整共用的，三支一起受惠。

---

## 2026-10-05　小工具 v1.41.0 新增「未結案案件統整」

### 問題描述
使用者要篩選指定期間內的未結案案件：救護紀錄表查詢只看得到「這一張紀錄表未結案」，
看不到它所屬的案件裡其他車的紀錄表是什麼狀態。人工作法是逐筆開 PDF 抄指派案號、
再到案件列表一件一件點進去數，最後要回答「連一張已結案都沒有的案件有幾件」。

### 根本原因
新功能需求（沒有既有工具做這件事）。

### 修改的檔案與內容
- **`tools/ems-report/openCases.mjs`**（新增）：統整規則純函式——狀態統整成 `已結案*1+已填寫*2+未填寫*1`、
  依指派案號分組、件數計算（讀取失敗的不算進「沒有已結案」）、進度檔能不能沿用。
- **`tools/ems-report/openCasesFlow.mjs`**（新增）：救護狀態＝未結案查詢後**匯出**取整批清單（結果頁一頁只有 30 筆）、
  回頭核對匯出檔的救護狀態、逐筆開 PDF 讀指派案號（TEMSIS 不符不採用）、案號去重後逐件進案件內部讀「救護表狀態」、
  每筆重試 3 次、連續 5 筆失敗就停、進度檔（同期間 12 小時內才沿用，跑完即刪）。**只讀不寫**。
- **`tools/ems-report/openCasesReport.mjs`**（新增）：終端機摘要與 Excel 報表（摘要／案件統整／各張紀錄表／讀取失敗），
  沒有已結案的案件塗淺黃；落在 `out/internal/`。
- **`tools/ems-report/dateRange.mjs`**：新增 `parseUserDate()`（西元、民國、連寫都接受）、`buildCustomRange()`、
  `countRangeDays()`、`padRange()`。
- **`tools/ems-report/caseFlow.mjs`**：`openCaseByDispatchNo()` 回傳 `{rowCount}`，案件列表查到多筆時報表才寫得出來。
- **`tools/ems-report/config.mjs`**：新增 `OPEN_CASES`（未結案的下拉值 `1`、欄名、狀態順序、重試與進度檔參數）。
- **`tools/ems-report/index.mjs`**：新增 `open-cases` 指令與 `--from`／`--to` 參數；沒給日期就在終端機問，寫錯會重問。
- **`捷徑/未結案案件統整.bat`**（新增，純 ASCII＋CRLF）；**`scripts/make-portable.ps1`** 可攜版一併產出這支捷徑。
- **`src/pages/ToolsPage.tsx`**：`/tools` 說明頁新增「未結案案件統整」。
- 測試：新增 `openCases.test.mjs`、`openCasesReport.test.mjs`，`dateRange.test.mjs` 補日期解析；全部 457 個通過。
- 文件：`docs/TOOLS_SPEC.md` 新增第 9 章（v1.41.0）；`docs/SPEC.md` 第 4 章工具表（v1.25.0）。
- 尚未實跑：案件內部狀態欄的實際值、匯出檔有沒有救護狀態欄，見 TOOLS_SPEC 9.8。

## 2026-10-05　小工具 v1.40.5 交通案件來文切字的真正原因；地點欄加寬

### 問題描述
v1.40.4 重產後使用者回報仍有很多字擠在一起、被切掉，標題列「醫護人員／檢傷分級」也被切；
並建議地址欄加寬。

### 根本原因
- 用 Excel COM 實際開檔發現：檔案裡寫的列高是 43.8，Excel 讀出來卻是 29.3。**每一列都只剩約三分之二**。
- 逐段比對 8 月（正常）與 9 月的 XML，再一段一段補回去實測，確定原因是**少了 `<sheetViews>`（工作表檢視）**：
  ExcelJS 沒設 `views` 時整段不寫，Excel 遇到就把列高縮小。8 月那份是改版前拿範本檔改的，範本本來就有這段；
  9/1（`79685be`）改成從頭產檔後就不見了。
- v1.40.4 的「依字數加高」方向沒錯，但寫進去的列高被 Excel 打了折，所以看起來沒改善。

### 修改的檔案與內容
- **`tools/ems-report/trafficReport.mjs`**：一定寫入 `workbook.views` 與工作表 `views`（修根本原因）；
  加上列印設定（A4 直式、寬度縮成一頁、每頁重複第 1～2 列）；標題列高也依行數估算（兩行 12 號字需要 34，範本只給 33.6）。
- **`tools/ems-report/config.mjs`**：依使用者要求地點欄 26.22 → 42、姓名欄 12 → 14（`templateWidth` 留下範本原值）；
  `autoFit` 內距改 16、折數改 0.98（以 Excel 自動列高校準）；新增 `layout.print`。
- **`tools/ems-report/trafficReport.test.mjs`**：新增「存檔再讀回來一定有檢視設定」、列印設定兩項；
  範本對照的欄寬改比 `templateWidth`、欄位列高改為不低於範本。
- **`docs/TOOLS_SPEC.md`**：8.7 改寫切字一節（含如何用 Excel COM 截圖與逐列校準）；欄寬表、版本 v1.40.5。
- 驗證：測試 438 個全過；2026-09 檔案以現有內容重產（回讀一字不差），
  用 Excel 自動列高逐列比對全部 233 列（含標題列）**0 列高度不足**，並截圖目視確認。

---

## 2026-10-05　小工具 v1.40.4 交通案件來文的格子不再把字切掉

### 問題描述
2026-09 的「二級以上因交通事故救護案件」產出檔，部分格子的字被切掉（長地址只看得到一半）。
使用者記得 8 月那份不會。

### 根本原因
- 9/1（`79685be`）把版面改成照抄來文範本：資料列從 12 號字改成 **14 號字**，列高仍寫死 33.6。
  14 號字一行約佔 20 點，33.6 只放得下一行半，兩行以上的地址就被切掉；8 月那份是改版前產生的 12 號字，所以沒事。
- 所有資料格都開了自動換行，日期 `115/09/01` 這類單行欄位寬度剛好時會在斜線處被折行，第二行同樣被切掉。
- ExcelJS 不會自動調列高，列高寫死就不會隨內容長高。

### 修改的檔案與內容
- **`tools/ems-report/cellFit.mjs`**（新增）：純函式，依字型尺寸估算文字換成幾行（中文全形、英數半形）與放得下的列高。
- **`tools/ems-report/config.mjs`**：`columnMap` 的發生地點、當事人姓名加 `fit: 'wrap'`；`layout` 新增 `autoFit` 換算參數，
  `dataRowHeight` 改為最低列高。字級、欄寬維持來文規定不動。
- **`tools/ems-report/trafficReport.mjs`**：新增 `dataRowHeightFor()`，每一列依換行欄最多的行數加高；
  非換行欄改成不換行＋`shrinkToFit`（放不下就縮字）。
- **`tools/ems-report/cellFit.test.mjs`**（新增）、**`trafficReport.test.mjs`**：釘住行數估算、長地址列會加高、短的維持 33.6、各欄換行／縮字設定。
- **`docs/TOOLS_SPEC.md`**：8.7 補「長內容不能被切掉」一節、8.8 模組表補 `cellFit.mjs`；版本 v1.40.4。
- 2026-09 產出檔以現有內容重排（不重新查詢），內容回讀比對一字不差；舊版面備份留在本機暫存區。

---

## 2026-10-05　小工具 v1.40.3 測試前加靜態檢查，抓「呼叫了卻不存在的函式」

### 問題描述
v1.40.2 修掉的 `copyHowToFile is not defined` 在程式裡躲了將近一個月：
9/10 誤刪後測試照樣全過，直到使用者按下 .bat 才發現。使用者要求加一道防線。

### 根本原因
單元測試只驗個別函式，不會執行 `index.mjs` 的 `main()`；ES module 用到不存在的名稱時，
要執行到那一行才會報錯，`node --check` 也只驗語法。

### 修改的檔案與內容
- **`tools/eslint.config.mjs`**（新增）：eslint 只開 `no-undef` 一條規則，範圍是 `tools/` 全部 `.mjs`（排除 `out/`）。
  Node 內建名稱用 `globals.node`；只在瀏覽器頁面裡執行的名稱（`document`、`window`、`location`、`CSS`、`Image`、`Node`）
  **逐一列出**，不整包開放 `globals.browser`，以免 `name`、`status` 這類常見字打錯時被當成合法。
- **`package.json`**：新增 `tool:lint`；`tool:ems:test`、`tool:mci:test`、`tool:duty:test` 都先跑它，檢查不過就不跑測試。
  devDependencies 加 `eslint`、`globals`。
- **`docs/TOOLS_SPEC.md`**：指令表補 `tool:lint`；1.8「實跑踩過的坑」補這次的案例與對策；版本 v1.40.3。
- 驗證：現行程式碼檢查通過；三個工具測試 430／136／20 全過；
  把 `index.mjs` 換回 9/10 誤刪後的版本，`tool:ems:test` 當場報 `'copyHowToFile' is not defined` 並失敗。

---

## 2026-10-05　小工具 v1.40.2 修正二級以上交通案件、月度報表、心電圖統計一啟動就失敗

### 問題描述
使用者執行「二級以上因交通事故救護案件\產出來文格式.bat」，還沒開瀏覽器就結束，
`out/last-run.log` 記錄 `ReferenceError: copyHowToFile is not defined`。
同一行程式也會被 `run`（月度報表）、`ekg`（心電圖統計）、`monthly` 走到，
因此這三個指令自 2026-09-10 起同樣一啟動就失敗。

### 根本原因
- `0f1a887`（2026-09-10，增減試算表逐列對帳）改寫 `index.mjs` 時，把 `c8e82c9` 新增的
  `copyHowToFile()` 整段誤刪，但 `main()` 裡呼叫它的那一行還在。
  ES module 只在執行到該行時才報錯，單元測試不會走到 `main()`，所以測試全過沒被發現。
- 用 eslint `no-undef` 全面掃描時另外發現：`ekgOhca.mjs` 呼叫 `locateCprCheckbox()`，
  但該函式在 `62176cb` 搬到 `ekgScrape.mjs` 後沒有補 import，`ekg-ohca` 指令同樣會在執行時報錯。

### 修改的檔案與內容
- **`tools/ems-report/index.mjs`**：照 `c8e82c9` 原樣補回 `copyHowToFile()`（複製操作備忘到 `out/report/`，失敗只警告）。
- **`tools/ems-report/ekgOhca.mjs`**：從 `./ekgScrape.mjs` 補 import `locateCprCheckbox`。
- 驗證：`npm run tool:ems:test` 430 個全過；eslint `no-undef` 掃兩檔無未定義識別字。
- 可攜版（`可攜版/EMS工具/`）是 2026-09-08 以前建的，不受影響。

---

## 2026-09-22　v1.44.1 解鎖工單「申請事由」加上填寫提示

### 問題描述
使用者希望解鎖工單的「申請事由」標題後方補充說明「（請填寫解鎖後欲修改內容）」。

### 根本原因
原本只有標題與 placeholder，申請人不清楚事由要寫到多具體。

### 修改的檔案與內容
- **`src/components/ui.tsx`**：`FieldLabel` 新增選填 `hint` 屬性，在標題（與必填星號）後方顯示灰色小字說明。
- **`src/pages/UnlockPage.tsx`**：申請事由標題加上 `hint="（請填寫解鎖後欲修改內容）"`。
- **`docs/SPEC.md`**：解鎖工單章節補上提示文字，版本 v1.24.1。

---

## 2026-09-21　v1.44.0 傷票新增管理員專用單位「救護科」，不限張數

### 問題描述
使用者希望以管理員帳號登入時，單位可以選「救護科」，而且領取量不受限制。

### 根本原因
v1.43.0 的單位只有月報表 41 個分隊，每個都受每週 20 張上限，科內自己要大量印時沒有管道。

### 修改的檔案與內容
- **`src/config/triageTag.ts`**：新增 `TRIAGE_TAG_ADMIN_UNIT = '救護科'`。
- **`src/lib/triageTagNumber.ts`**：`validateTriageTagUnit(unit, isAdminUser)`（救護科只給管理員）；
  新增 `triageTagWeeklyLimitFor(unit)`（救護科回傳 null＝不限）。
- **`src/services/triageTagService.ts`**：`validateTriageTagCount()` 多一個 `weeklyLimit` 參數（null 時不檢查每週上限）；
  領取時依登入者是否管理員檢查單位。
- **`src/pages/TriageTagPage.tsx`**：管理員的下拉選單多「科內（管理員）→ 救護科（不限張數）」；
  選救護科時提示改為「不限張數，但一次最多 100 張」。
- **`firebase/firestore.rules`**：`triageUnitValid()` 允許 `isAdmin()` 用「救護科」；
  單位週用量的 ≤ 20 對救護科不適用。
- **`scripts/rules.test.mjs`**：新增 5 項（一般使用者不可選救護科、管理員救護科可超過 20 張、
  管理員選一般分隊仍受限、救護科單次仍 ≤ 100），並把後續「應被擋」的測試改到正確的計數器位置，**84/84 通過**。
- **`docs/SPEC.md`**：更新 2.9、安全規則；`package.json` 版本 1.18.0。

### 設計取捨
「不限」指不受每週上限；單次 100 張的上限保留，因為那是 PDF 大小的限制（100 張約 100 頁、32 MB），
不是配額。要更多就連續領幾次，號碼照樣接續。

---

## 2026-09-21　v1.43.0 傷票單位改為月報表分隊名單；領取紀錄拿掉重新下載

### 問題描述
1. 單位只檢查「兩個中文字＋分隊」，打「台北分隊」之類不存在的分隊也會過。
   使用者希望**只允許月報表上的分隊**。
2. 領取紀錄每一列都能「重新下載」，後來登入的人可以把別人領的傷票載走。
   使用者希望紀錄不給下載，但領取之後要有一顆「重新下載」讓沒載到的人補救。
3. 使用者又測試了一次，號碼與張數要再清空一次。

### 根本原因
1. v1.42.0 只做格式檢查，沒有對照正式的分隊名單。
2. v1.41.0 的補救設計是「從紀錄重新下載」，沒考慮到紀錄對其他人可見。

### 修改的檔案與內容
- **`src/config/triageTag.ts`**：拿掉 `TRIAGE_TAG_UNIT_PATTERN`，改為 `TRIAGE_TAG_BRIGADES`
  （四個大隊 41 個分隊，照抄 `tools/ems-report/config.mjs` 的 `BRIGADES`）與攤平的 `TRIAGE_TAG_UNITS`。
- **`src/lib/triageTagNumber.ts`**：`validateTriageTagUnit()` 改為比對名單。
- **`src/pages/TriageTagPage.tsx`**：單位改成依大隊分組的下拉選單；
  領取紀錄拿掉「重新下載」欄；領取按鈕旁新增「重新下載（H00T000 ~ H00T009）」，
  只記本頁剛領的那一批（號碼一領到就記，PDF 產生失敗也能補），離開頁面即消失。
- **`firebase/firestore.rules`**：`triageUnitValid()` 改為 `unit in [41 個分隊]`。
- **`scripts/rules.test.mjs`**：單位測試改為「不完整名稱（大湳）」與「不在名單（台北分隊）」，**79/79 通過**。
- **`tools/ems-report/config.mjs`**：`BRIGADES` 註解補上「網頁傷票名單也要一起改」。
- **`docs/SPEC.md`**：更新 2.9、安全規則、目錄結構。
- **`package.json`**：版本 1.17.0。

### 號碼歸零
依使用者要求，部署後再次清空正式資料庫的 `triageTagCounter`、`triageTagIssues`、`triageTagUnitWeeks`。

---

## 2026-09-21　v1.42.0 測試用傷票：必填單位（OO分隊）、同單位每週最多 20 張

### 問題描述
使用者試用 v1.41.0 後提出三點：
1. 測試時弄掉了幾份，**號碼要重新從 H00T000 開始**。
2. 多一個**單位**欄位，格式必須是「OO分隊」，不符不給過；**同一單位一週最多 20 張**。
3. 列印方式第 4 點（先印一張確認對齊）不需要，刪掉。

### 根本原因
1. 測試資料留在正式資料庫，計數器已經往後推了。
2. v1.41.0 只有全系統號碼一個限制，沒有以單位為單位的用量控管。
3. 使用者判斷該點多餘。

### 修改的檔案與內容
- **`src/config/triageTag.ts`**：新增 `TRIAGE_TAG_UNIT_WEEKLY_LIMIT`（20）、`TRIAGE_TAG_UNIT_PATTERN`
  （`^\p{Script=Han}{2}分隊$`）、格式提示字、週序用的時區位移（UTC+8）。
- **`src/lib/triageTagNumber.ts`**：新增 `triageTagWeekIndex()`（台灣時間、週一起算的週序）、
  `describeTriageTagWeek()`（顯示「9/21（一）～ 9/27（日）」）、`validateTriageTagUnit()`。
- **`src/services/triageTagService.ts`**：transaction 內多讀寫 `triageTagUnitWeeks/{週序}_{單位}`，
  超過每週上限就擋；`validateTriageTagCount()` 多一個參數（單位本週已領張數）；
  新增 `subscribeTriageTagUnitUsage()`。
- **`src/types/triageTag.ts`、`src/config/constants.ts`**：領取紀錄加 `unit`／`weekIndex`，
  新增 `TriageTagUnitWeekUsage` 型別與集合名稱。
- **`src/pages/TriageTagPage.tsx`**：新增單位欄位（格式錯誤當場提示、停用送出；記住上次填的單位），
  即時顯示「本週 OO分隊 已領 N / 20 張」；領取紀錄加「單位」欄；列印方式刪去第 4 點。
- **`firebase/firestore.rules`**：新增 `triageTagUnitWeeks` 規則，並讓領取紀錄與它互相核對
  （單位格式、伺服器時間的週序、用量加上的量＝紀錄張數、≤ 20）。
  過程中踩到兩個坑：
  - **規則的 `math.floor` 回傳小數**：組文件 ID 時變成 `2960.0_大湳分隊`，和前端的 `2960_大湳分隊`
    對不上，每一次領取都被拒。改成 `int(math.floor(...))`。
  - **規則每筆批次寫入最多讀 20 份文件**：三份文件互相核對很容易超過；
    改成計數器與用量的舊值直接用 `resource`，用量文件多記 `lastStartSerial` 讓領取紀錄只需讀一次就能確認用量有更新。
- **`scripts/rules.test.mjs`**：傷票測試改寫為 26 項（新增單位格式、每週上限、少記用量、
  不寫用量、記到別週等情形），全部 **79/79 通過**。
- **`docs/SPEC.md`**：更新 2.9、資料模型、安全規則。
- **`package.json`**：版本 1.16.0。

### 號碼歸零
使用者同意後，2026-09-21 以 `firebase firestore:delete --recursive` 清空正式資料庫的
`triageTagCounter`、`triageTagIssues`、`triageTagUnitWeeks`，並用 Firestore REST API 確認三者皆為 0 筆。
下一位領取者從 H00T000 重新開始。

---

## 2026-09-21　v1.41.0 新增「測試用傷票領取」：接續發號、下載可雙面列印的 PDF

### 問題描述
使用者提供紙本大傷傷票（檢傷追蹤卡）範本，希望：

1. 系統能自動產生可以直接影印的傷票，**一張 A4 印兩張、雙面**，印完裁切就能用。
   號碼格式 `H00T000 ~ H99T999`，共 10 萬張，**接續往下發**：A 要 10 張給
   `H00T000 ~ H00T009`，下一個人要 2 張就給 `H00T010`、`H00T011`。
2. 做成線上版：解鎖專用帳號登入後，第二個標題是「測試用傷票領取」，
   同仁輸入要幾張就拿到檔案直接印。

### 根本原因
新功能。要解決的有三件事：
- **號碼不能重複**：多人同時領時要保證拿到不同批號碼 → 計數器放在 Firestore，
  用 transaction 發號，安全規則再核對一次。
- **雙面要對齊**：長邊翻轉時紙的左右會互換，所以背面頁的左右要對調。
- **PDF 裡的中文字**：在 PDF 內嵌中文字型檔很大，改成每頁先用 canvas（瀏覽器現成字型）畫好再放進 PDF。

### 修改的檔案與內容
- **`src/config/triageTag.ts`（新檔）**：號碼格式、總數 10 萬、單次上限 100、
  A4 版面（每張 95 × 285 mm）、250dpi、四條色帶色碼、字型。
- **`src/lib/triageTagNumber.ts`（新檔）**：流水號 ↔ `H00T000` 換算、區間展開與顯示（純函式）。
- **`src/lib/triageTagDraw.ts`（新檔）**：照紙本重畫正面與背面（QR code、Code128 條碼、
  人形圖、生命徵象表、0/I/II/III 色帶、存根條、裁切虛線）。座標一律用公釐。
- **`src/lib/triageTagPdf.ts`（新檔）**：兩張一組排成 A4，頁序正面、背面交錯，背面左右對調；
  產生時逐頁回報進度。只在按下載時才載入（jsPDF 等套件不拖慢其他頁面）。
- **`src/types/triageTag.ts`、`src/services/triageTagService.ts`（新檔）**：
  `triageTagCounter/main` 計數器 + `triageTagIssues/{起始流水號}` 領取紀錄；
  transaction 發號、訂閱下一號與領取紀錄。
- **`src/pages/TriageTagPage.tsx`（新檔）**：輸入張數 → 領取並下載 PDF；列印方式說明；
  領取紀錄（可「重新下載」，號碼不變）。
- **`src/App.tsx`、`src/components/Layout.tsx`、`src/components/ProtectedRoute.tsx`**：
  新增 `/triage-tags` 路由（與 `/unlock` 同區，解鎖專用帳號進得去）與導覽列「測試用傷票領取」。
- **`src/lib/permissions.ts`**：新增 `canSeeAllTriageTagIssues()`。
- **`src/config/constants.ts`**：`COLLECTIONS` 加入兩個集合。
- **`firebase/firestore.rules`**：新增兩個集合的規則——計數器與領取紀錄必須同一筆寫入、
  用 `getAfter` 互相核對（不能挑號、跳號、冒名、超過 100 張），計數器不可刪除。
- **`scripts/rules.test.mjs`**：新增 17 項傷票規則測試，全部 **70/70 通過**。
- **`package.json`**：新增 `jspdf`、`qrcode`、`jsbarcode`（與 `@types/qrcode`）；版本 1.15.0。
- **`docs/SPEC.md`**：新增 2.9 節，更新路由表、資料模型、安全規則、目錄結構。

### 驗證
- 以瀏覽器實際產生 3 張（H00T010 ~ H00T012）的 PDF 截圖核對：正面／背面版面與紙本一致，
  背面左右對調正確，奇數張時最後一張 A4 正面在左、背面在右。
- `npm run build` 通過；`npm run test:rules` 70/70。

---

## 2026-09-22　v1.40.1 紀錄表沒選 12 導程的案件也進去查案件影音

### 問題描述
準備拿 2026-08 試跑 v1.39.0／v1.40.0 的新規則時，盤點 8 月分母發現：
到院前 252 件（沿用）、到院後 18 件（會重查），另有 **31 件「有勾 EKG 檢查、
但查詢結果沒有 12 導程」完全不會被查**。

### 根本原因
逐案查核的名單只來自「心電圖＝12導程」那份查詢。而用案件影音傳心電圖的，
多半就是當下沒照正常流程走、紀錄表上也沒選 12 導程的案件——
它們只在「有勾 EKG 檢查」那份裡，案件影音判讀根本碰不到它們。

### 修改的檔案與內容
- `tools/ems-report/index.mjs`：兩份匯出檔的差集（有勾 EKG 檢查、沒選 12 導程）
  也加進逐案查核名單，標記 `mediaOnly`；查核摘要另列這群的結果。
- `tools/ems-report/ekgVerify.mjs`：
  - 新判定 `VERDICT.none`（「沒有12導程檔案」）：進去看過、確實沒有，不計入、不進人工判定清單。
  - `mediaOnly` 的案件**不走傳輸紀錄**：傳輸紀錄的 EKG 可能只是心律監測，
    拿來當「有做 12 導程」的證據會灌水。
- `tools/ems-report/config.mjs`：`EKG.verify.media.checkEkgOnlyCases`（預設開）。
- `tools/ems-report/ekgSummary.mjs`：逐案查核表格多一列。
- `tools/ems-report/ekgVerify.test.mjs`：補 1 項。全套 430 項通過。
- `docs/TOOLS_SPEC.md`：3.4.2 新增「紀錄表沒選 12 導程的案件也要查」一節；檔頭 v1.40.1。

---

## 2026-09-21　v1.40.0 照片讀得出來了，而且判定可以回填給程式

### 問題描述
承 v1.39.0，使用者看完之後提出兩件事：

1. **「你沒辦法想辦法讀出 jpg 內容嗎？感覺應該大多數會是 jpg，
   因為同仁會用拍照後上傳。」** v1.39.0 把照片一律列給人看，
   但照片正是「案件影音」的大宗，等於這個功能只做了一半。
2. **「就算你讀不出來，當我今天看完後，要怎麼請程式改為算進去或者不算進去？
   應該要有個我把審核結果丟回給程式去製作最終版本的統計數據才對。」**
   v1.39.0 只把清單列出來，使用者看完之後沒有任何管道把結論交還給程式
   ——只能自己去填分隊申訴表，而那張表的用途是分隊申訴，不是使用者自己的覆核結果。

### 根本原因
1. 沒試過。實際試了才知道**直接 OCR 是行不通的，但先處理過影像就可行**（見下）。
2. 所有既有清單都是「這次的結果」，沒有案件就整份刪掉，
   結構上就裝不了「使用者填的東西」。

### 這次實測出來的三件事（照片辨識）
- **直接 OCR 完全不行**：心電圖紙的格線會被當成文字讀，
  整頁是 `EB 0 0 6 0 1 0 5` 這種雜訊，導程名稱一個都認不出來。
  先轉成純黑白之後，同一張圖讀出來是
  `12-Lead ECG 2026-07-06 12:40 / I avR v1 v4 / II avL v2 v5 / III avF v3 v6`。
- **門檻的百分位只能在「不是紙」的像素上算**（亮度 ≤ 235）。
  在整張圖上算的話，同一張心電圖「拍得緊」與「四周留很多白」會得到完全不同的門檻，
  後者一個導程名稱都認不出來。改掉之後三種版面都**第一輪就認出七個導程名稱**。
- **各輪讀到的字要疊起來再判斷**：單輪最多只認出 3 個導程名稱（不足 4 個而判不出來），
  幾輪的聯集有 7 個。

### 修改的檔案與內容
- **`tools/ems-report/ekgOcr.mjs`（新檔）**：照片辨識。
  借**已經開著的那個瀏覽器**用 canvas 縮圖、去格線、二值化
  （不另外裝影像套件：那個 Chromium 本來就為了登入而開著，
  而縮圖與二值化正是它最擅長的事），再交給 `tesseract.js`。
  worker 整趟共用一個（建一次約 1 秒），查核跑完在 `finally` 裡收掉
  ——不收的話背景執行緒會讓 Node 程序不結束。
  套件沒裝**不讓流程掛掉**：提醒一次，照片退回「列給人看」那條路。
- **`tools/ems-report/ekgReview.mjs`（新檔）**：人工判定清單。
  產出 `{YYYY-MM}-心電圖-人工判定.xlsx`（含檔案連結與「你的判定」下拉欄），
  下次跑時讀回來、把判定套進統計。
  - 判定是**最高權威**，蓋掉程式的任何判定；但**不改寫 `verdict`**，
    逐案判定表的判定欄照實寫程式判成什麼，依據欄加上 `【人工判定：算】`。
  - **填過判定的列永遠保留**，即使程式後來自己判得出來了；
    一列都沒有時**不刪舊檔**。不這樣做的話：填了「算」→ 下次那件算進分子 →
    它不再是待確認 → 檔案被刪 → 判定消失 → 再下一次又掉回去。
  - 寫法放寬（`算`／`是`／`Y`／`V`／`1` 都認得），但**填了看不懂的寫法會在終端機列出來**
    ——默默忽略的話，使用者填了一整份卻完全沒生效，而畫面上一切正常。
- `tools/ems-report/ekgMedia.mjs`：照片改走 OCR（由 `ekgOcr.mjs` 注入，
  保持本檔「純函式 ＋ 一個 fetch」而不相依瀏覽器）。
  新增 `normalizeOcrText()`（OCR 會讀成 `avR`、`aVvF`，不收斂就比不到）
  與 `mimeTypeOf()`。**辨識失敗一律回「讀不出來」而不是「不是心電圖」**
  ——拍糊了不代表那不是心電圖，判成「不是」等於把一件案子永久判死。
- `tools/ems-report/ekgVerify.mjs`：`countsAsNumerator()` 第一順位改看人工判定。
- `tools/ems-report/ekgLists.mjs`：移除 `心電圖-案件影音待人工確認`
  （被人工判定清單取代——兩份列著重疊的案件只會讓人搞混）。
- `tools/ems-report/index.mjs`：查核完**立刻**讀回並套用人工判定
  （要早於分隊彙總、申訴比對、逐案判定表，晚一步的話申訴比對會把已經人工算進去的
  案件當成「還沒算」而重複處理）；終端機報告套用了哪些判定、還有幾件要看。
- `tools/ems-report/config.mjs`：新增 `EKG.verify.media.ocr`（五輪參數、
  非紙亮度門檻、去色飽和度、縮圖上限、逾時、語言資料快取位置）。
- `scripts/make-portable.ps1`：套件清單加入 `tesseract.js`
  ——少了它可攜版會**靜悄悄地**少掉照片辨識。
- `package.json`：新增 devDependency `tesseract.js`。
- 測試：新增 `ekgReview.test.mjs`（13 項，含「寫出去 → 填判定 → 讀回來」
  的實際檔案來回），`ekgMedia.test.mjs` 補 8 項 OCR 測試
  （含實測那段 OCR 原文、以及去格線前的雜訊不可以被判成 12 導程）。
  全套 **429 項通過**。
- `docs/TOOLS_SPEC.md`：3.4.2 新增「照片怎麼讀」一節；新增 3.16 人工判定清單；
  3.4 判定表、3.7 產出表、3.9 模組職責同步更新；檔頭版本行 v1.40.0。

### 還沒實跑驗證的部分
照片辨識是**用程式畫出來的模擬心電圖**驗的（三種版面都第一輪就認出七個導程名稱，
各約 0.2~1 秒；非心電圖的照片正確地判不出來），**還沒對真實的手機照片跑過**。
真實照片有角度、陰影、摺痕，辨識率一定比這低。
不過辨識不出來的會進人工判定清單，所以**最壞的情況就是回到 v1.39.0 的行為**，
不會比現在差；而那份清單現在可以回填，看完填一次就定案。

---

## 2026-09-21　v1.39.0 心電圖分子新增兩條補認規則：案件影音內容判讀、到院後補述

### 問題描述
使用者提出做月報表時遇到的兩個實務問題：

1. 同仁上傳心電圖時，可能因為當下系統或設備有問題而沒能在那一刻點選上傳。
   目前的補救是填線上 Excel 申訴表（程式已會讀，見 3.14），
   但**有些人是改用「案件影音」這個檔案類型把 12 導程傳上去**。
   舊規則只認「檔案類型＝12導程心電圖」的列，這種一律判成「沒有 12 導程」——
   明明有做、也在到院前就傳了，分隊卻白白掉一件。
   使用者要求：多查一個案件影音，**實際點開檔案連結確認內容是不是 12 導程**，
   是的話而且是到院前傳的，就當作有完成到院前上傳。
2. 12 導程有上傳但時間在到院後，**如果備註欄補述了原因**，也要當作有在到院前完成；
   沒補述的就算不成功。補述理由要在篩選完列出來給使用者看。

### 根本原因
1. `ekgVerify.mjs` 判斷「有沒有 12 導程」的唯一依據是上傳清單「檔案類型」欄的值
   （這一點是使用者 2026-08-05 指正後刻意收緊的，不能放寬成比對整列文字）。
   「案件影音」那幾列的檔案類型欄寫的不是 12 導程，因此完全不在考慮範圍內，
   而檔案裡是什麼，不打開看就不會知道。
2. 「到院後就是不算」是 2026-08-03 以來的規則，程式沒有任何地方讀過備註欄。

### 修改的檔案與內容
- **`tools/ems-report/ekgMedia.mjs`（新檔）**：上傳清單的內容判讀。
  - `classifyFileRows()` 把每一列分成 12 導程／案件影音／其他，**只看檔案類型欄**。
  - `looksLikeTwelveLead()` 比對字樣：出現 `12導程`／`12-Lead` 這類直接寫著的字樣，
    或湊滿 **4 個不同的導程名稱**（`aVR`、`V1`~`V6`）。要湊滿好幾個是因為單獨一個
    不足以斷定——`V1` 可能是版本號、`III` 可能是頁碼。
  - `isMeaningfulRemark()` 判斷備註算不算補述：**先刪掉 ZOLL 自動填的樣板字**
    （`ZOLL介接心電圖` 等），再看剩下幾個字。不排掉的話，所有 ZOLL 自動上傳
    又到院後才傳的案件全部會補進分子，「到院後」這個判定等於失效。
    檔案類型是「案件影音」的不套樣板過濾（使用者說明：那個類型就是人自己傳的）。
  - `inspectMediaFile()` 是唯一碰網路的函式：用 `context.request`（與瀏覽器共用
    登入 Cookie）**直接 GET 檔案網址**，不點連結——「檔案連結」欄就是一般的
    `<a href="/AppFileExplorer/download/…">`，而點連結要同時應付彈出視窗、
    下載事件、Chrome 內建 PDF 閱讀器三種情形。PDF 走 pdfjs 抽文字，
    JSON／XML／純文字直接讀，**照片（jpg/png）一律不判**，影片不抓。
- `tools/ems-report/pageFinder.mjs`：新增 `findFileRows()` 與 `fileRows` DOM 模式，
  **把整張檔案清單一次讀回來**（檔案類型、上傳時間、備註、檔案連結）。
  原本是把「檔案類型＝12導程」帶進 DOM 去篩；現在同一張表要判三件事，
  分三次進 DOM 撈就要按三次「上傳」，分類規則也會散在三處。
  規則改放 Node 端的純函式才寫得了測試。
- `tools/ems-report/ekgVerify.mjs`：
  - 上傳時間的取得順序改為 **12 導程列 → 案件影音內容判讀 → 傳輸紀錄**。
    影音只在「還沒確定在到院前」時才判讀（已經過關的判了也不影響結論）。
    ⚠ 「已經確定在到院前」用 `compareUploadToArrival()` 判，不自己比大小——
    那支還管著跨日與時間相同等要回「無法判定」的情形。
  - 新增 `countsAsNumerator()`：**分子的定義只有這一份**，
    分隊彙總、逐案判定表、終端機摘要、執行報告全部問它。
  - 到院後時讀備註（`remarkOf()`）。**不只看判定所依據的那一列**：
    同一件可能傳了好幾次，人未必把原因寫在最早那一列上。
  - 進度檔每筆記 `logicVersion`；版號落後且**沒算進分子**的案件續跑時重查。
    不比版號的話，舊月份重跑會默默沿用舊規則的結論，新規則等於沒生效。
- `tools/ems-report/config.mjs`：新增 `EKG.verify` 的 `remarkColumns`、`fileLinkColumns`、
  `mediaMarkers`、`logicVersion`、`remark`（補述規則）、`media`（影音判讀規則）；
  `EKG.appeal.optionalColumns.remark`（**選填**，找不到不中止）。
- `tools/ems-report/ekgLists.mjs`：新增 `心電圖-到院後補述理由` 與
  `心電圖-案件影音待人工確認` 兩份清冊，都落在 `out/internal/`
  （一份是同仁自己打的字，一份帶檔案下載網址）。
- `tools/ems-report/ekgLedger.mjs`：`計入分子` 改問 `countsAsNumerator()`；
  新增「補述理由」欄。判定欄照實寫「到院後」，不改寫成到院前——
  把它寫成到院前比較好看，但那是假的。`LEDGER_COLUMNS` 改為匯出，
  測試改用欄名取值（中間插一欄就讓三個用寫死序號的測試全掛）。
- `tools/ems-report/ekgSummary.mjs`：逐案查核表格把到院後拆成「有補述／沒補述」兩排；
  新增「到院後才傳、但有補述原因的案件」與「判不出內容的案件影音檔」兩個專章；
  待確認事項加入影音那一項。
- `tools/ems-report/ekgAppeal.mjs`：多讀一個選填的備註欄，供補述理由清冊使用。
  申訴表本身的規則不變（有填就補進分子）。
- `tools/ems-report/index.mjs`：串接兩份新清冊（**只在有跑查核且跑整個月時才寫**，
  否則會把完整那份蓋成殘缺版）；終端機跑完直接列出補述理由（遮蔽 5 碼以上數字）。
- `tools/ems-report/fileNames.mjs`：兩個新檔名加進 `MONTHLY_OUTPUT_NAMES`，
  否則保留期限到了不會被清掉。
- 測試：新增 `ekgMedia.test.mjs`（18 項），
  `ekgVerify.test.mjs`／`ekgLists.test.mjs`／`ekgLedger.test.mjs` 各補新規則的測試。
  全套 **410 項通過**。
- `docs/TOOLS_SPEC.md`：新增 3.4.2、3.4.3 兩節；3.1 分子定義、3.1.1 流程、3.4 步驟、
  3.6 續跑、3.7 產出表、3.9 模組職責、3.14 個資段落同步更新；檔頭版本行 v1.39.0。

### 還沒實跑驗證的部分
判讀規則與清單版面都有單元測試，但**還沒對真實系統跑過整個月**。
第一次跑建議用 `--limit` 先試幾件，確認案件影音那一段的判讀結果合理再跑整月。
另外因為判定規則版號從 1 升到 2，**已經跑過的月份重跑時會重查沒算進分子的那些案件**
（判成到院前的直接沿用，不會重跑）。

---

## 2026-09-13　v1.38.1 解鎖的兩個小修：開頭說明補上第二條路徑、沒鎖頭時讀得到車輛

### 問題描述
第二條解鎖路徑（刪除線上使用狀況的佔用紀錄）正式實跑成功後，回報時順帶提到兩個
不影響功能的小地方，使用者要求一起改：

1. 正式模式開頭那行字只寫「定位到目標後會**實際按下**「調整為未結案」」，
   看不出它也可能去刪線上使用狀況的紀錄（試跑模式的開頭同樣只提到前者）。
2. 「沒鎖頭、也沒被佔用」的那筆，結果顯示「**車輛讀不到**」。

### 根本原因
1. 那幾行字是第二條路徑加入前寫的，加入時沒有同步更新。
2. `locateUnlockTarget` 判到「每一張紀錄表都沒有鎖頭」時，回傳的結果沒有 `recordIndex`，
   而 `processTemsis` 只在有 `recordIndex` 時才會從案件內部那一列讀車輛與分隊。
   被佔用的案件是靠線上使用狀況那一列的「救護車」欄補上車輛，
   沒被佔用的就完全沒有來源，於是顯示「車輛讀不到」。

### 修改的檔案與內容
- `tools/ems-report/unlock.mjs`
  - `runUnlockFlow` 開頭：試跑改為「不會按下「調整為未結案」，也不會刪除「線上使用狀況」的紀錄」；
    正式改為分兩行說明兩條路徑各會做什麼。文字取自設定檔（`UNLOCK.buttonTexts.unlock`、
    `UNLOCK.onlineUsage.menuText`），不寫死。
  - `locateUnlockTarget` 的「每一張都沒有鎖頭」分支：**只有一張時**帶上 `recordIndex`，
    後面就會照「有鎖頭且只有一張」的同一套讀法讀出車輛與分隊。
    **多張時維持不帶**——沒鎖頭的紀錄表點下去是編輯畫面、讀不到 TEMSIS，
    無從確定是哪一張，不猜。這一改也讓「已解除佔用」的結果帶上派遣分隊。
- `tools/ems-report/unlock.test.mjs`：「唯一那張沒有鎖頭」的測試補驗 `recordIndex` 為 0；
  「整件案子都沒有鎖頭（兩張）」的測試補驗 `recordIndex` 必須是 undefined（不可以猜）。
  全套 381 項通過。
- `docs/TOOLS_SPEC.md`：2.11 新增「實跑後的兩個小修」一節；檔頭版本行 v1.38.1。

---

## 2026-09-11　v1.38.0 解鎖新增第二條路徑：刪除「線上使用狀況」的佔用紀錄

### 問題描述
使用者指出目前的解鎖只走一條路（救護紀錄表查詢 → 案件列表 → 案件內部 → 按「調整為未結案」），
但實際上還有另一種情況要從別的地方解：

> 當今天查詢救護紀錄表後，發現其的狀況本來就是未結案（也就是後面沒有那個鎖字），
> 到左邊點選系統設定 → 線上使用狀況 → 搜尋畫面中 TEMSIS ID → 如果有搜尋到的話，
> 他的同一排後面會有刪除的按鍵，點選刪除將該件解鎖。
> **務必要確認是同一排的，刪錯別排就尷尬了**

舊版判到「紀錄表本來就沒有鎖頭」時，回報的是 `無需處理`（「不需要解鎖」）就收工——
**工單結案了，分隊卻還是進不去改**。

### 根本原因
「沒有鎖頭」被當成了「這件沒事」，但那只說對一半：案件確實已是未結案，
卡住的原因不是結案鎖，而是那份紀錄表**還被某台裝置線上使用中**。
系統把這件事記在另一個完全不同的地方（系統設定 → 線上使用狀況），
原本的流程從來沒有去看過那一頁，於是把「還有人佔著」誤判成「沒事」。

### 這一頁長什麼樣（2026-09-11 互動探測結果）
探測檔：`tools/ems-report/out/probe/03-…RPS64301020.json`

- 側選單「線上使用狀況」文字完全相等，AP 代號 `wap119.RPS64301020`
- **沒有查詢欄**，就是一張列出全部佔用紀錄的表（`id="table1"`，實測 28 列）
- 欄位：項次｜案件編號｜**TEMSIS ID**｜救護車｜使用者｜日期｜裝置ID
- 每列一顆 `<input type="button" value="刪除">`

兩個關鍵發現，直接決定了定位方式：

1. **每一列的刪除鈕 `id` 全都是 `_btnDelete`**，完全一樣 → id 與序號都不能用，
   唯一靠得住的是「在不在同一個 `<tr>`」
2. **那顆按鈕的 `onclick` 自帶該列資料**（以 `(^w^)` 分隔，含 TEMSIS）→
   按鈕自己會證明它屬於哪一筆，這是比任何外部推論都可靠的第二證據

### 防「刪錯別排」的四道閘
刪除不可復原，因此判斷全部押在「不確定就不動手」：

1. TEMSIS 欄**完全相等**才算命中（不是包含）——擋掉尾巴多一碼的那一列
2. 相符的列**剛好一列**才動手，0 列或 2 列以上一律不動
3. 只取**那一列裡面的**刪除鈕，且該鈕的 `onclick` 要自己寫著這組 TEMSIS
4. 前三項的判斷與「按下去」在**同一次頁面執行內**完成，中間沒有空隙讓畫面重排

再加上沿用既有的 `--execute`：試跑只報「會刪哪一列」，不動手。
按完之後回讀清單，**那一列不見了才算成功**；讀不到或還在，一律回報
「無法確認是否生效，請自行到系統確認」。

### 修改的檔案與內容
- **新增 `tools/ems-report/onlineUsage.mjs`**：第二條路徑的完整流程——
  導向線上使用狀況、找出相符的列、決定動不動手（`decideUsageAction`，純函式）、
  按下刪除並回讀驗證。個資上只讀救護車與日期兩欄，
  使用者、裝置ID、案件編號一律不讀不帶出。
- `tools/ems-report/pageFinder.mjs`：新增兩個頁面端模式與對應函式——
  `findRowsByColumnValue`（找出某一欄**完全等於**某值的列，並回報**同一列裡**
  有沒有指定按鈕、該按鈕是否自帶該值）與 `clickRowButtonByColumnValue`
  （定位與按下在同一次 `evaluate` 內完成，三個條件全成立才動手）。
- `tools/ems-report/config.mjs`：新增 `UNLOCK.onlineUsage` 設定區
  （選單文字、AP 代號、欄名候選、刪除鈕文字、頁面特徵字、逾時與掃描上限），
  並把探測到的結構與「id 全部相同」這件事寫進註解。
- `tools/ems-report/unlock.mjs`：
  - 新增 `applyOnlineUsageFallback()`，在 `processTemsis` 判到 `無需處理` 時自動接上。
    **刻意放在讀完車輛與分隊之後**——這一步會把畫面帶離案件內部，先跑就讀不到那兩欄。
  - 這一步失敗不讓整筆變成「失敗」，只降成「需人工處理」，
    並**保留原本「哪幾張沒鎖頭」的說明**（那是管理員事後追查的線索）。
  - 新增狀態 `已解除佔用`／`已定位佔用`，並新增 `SUCCESS_STATUSES`、
    `APPLIED_STATUSES` 兩組集合，讓摘要顏色與清單不再各判各的。
  - 摘要單獨報「解除線上佔用 N 筆」；「解鎖清單」改名為**「實際動過的案件」**
    並同時涵蓋兩條路徑，每一列寫明動的是哪一種
    （按「調整為未結案」vs 解除線上佔用），事後回系統核對才不會找錯地方。
- `tools/ems-report/unlockQueue.mjs`：`toQueueStatus` 新增
  `已解除佔用` → `usageCleared`。刻意不併進 `unlocked`：
  對申請人來說結果一樣，但救護科動的是完全不同的地方。
- `src/types/unlockRequest.ts`：`UnlockRequestStatus` 新增 `usageCleared`，
  並收窄 `noAction` 的定義（沒鎖頭**而且**沒被佔用）。
- `src/config/constants.ts`：`UNLOCK_STATUS_LABELS` 新增「已解除佔用」（綠色），
  `UNLOCK_RESULT_SUMMARY` 給申請人的一句話是
  「本來就是未結案，但還有人開著；已經幫你放開，可以進系統修改了」。
- **測試**：
  - 新增 `tools/ems-report/onlineUsage.test.mjs`（7 項）：`decideUsageAction` 的每一種結局。
  - `tools/ems-report/pageFinderDom.test.mjs` 新增假表與 11 項 DOM 測試，
    在**真的瀏覽器**裡驗證定位。假表刻意做滿誘餌：六列的刪除鈕 id 全部相同、
    一列的 TEMSIS 是另一列的超集、一列的按鈕帶著別列的編號、一列沒有按鈕、
    兩列是同一個編號。每顆按鈕按下去會把「按到誰」記在 `window` 上，
    因此驗得到**真的按到那一列**，而不只是「有按到東西」。
  - `tools/ems-report/unlock.test.mjs`：兩項既有測試依新措辭更新，
    另新增 2 項涵蓋新狀態的摘要與清單。
  - 全套 375 項通過。
- `docs/TOOLS_SPEC.md`：新增 **2.11**（完整作法、探測結果、四道閘、個資、
  以及**尚未實跑確認的三件事**）；2.4 狀態一覽與 2.8 模組職責同步更新；檔頭版本行 v1.38.0。
- `docs/SPEC.md`：2.8 狀態表新增 `usageCleared` 並說明它與 `unlocked` 為何不合併、
  `noAction` 的意思如何收窄；第 3 章資料模型的狀態列舉同步；檔頭版本行 v1.20.0。

### 試跑抓到的錯：按鈕數量不是鎖頭訊號
第一版把第二條路徑掛在「找不到『調整為未結案』按鈕」這個條件上，想當然爾地以為
「沒鎖就不會有解鎖按鈕」。**第一次試跑就打臉**：一件案子是 1 張紀錄表寫著
「救護紀錄」（沒有鎖字）、卻仍有 1 顆「調整為未結案」按鈕，於是被判成 `已定位`，
正式模式會去按那顆按鈕——但案件早就是未結案了。

其實 TOOLS_SPEC 2.2 早就記著：**那顆按鈕解完也永遠不會消失**（使用者 2026-08-06 確認，
當初是為了說明「不可以用按鈕變少來判斷解鎖成功」）。既然永遠都在，數量自然也
說明不了有沒有鎖。

**修正**（`unlock.mjs` 的 `locateUnlockTarget`）：把「每一張紀錄表都沒有鎖字」的判斷
**提到看按鈕數量之前**。唯一可信的鎖頭訊號只有紀錄表按鈕上那個「鎖」字；
讀不到按鈕文字時 `isLockedRecord()` 一律回傳 true，因此不會反過來誤放行。
另補一項測試，就照這次實跑遇到的情況寫（1 張沒鎖的紀錄表＋1 顆按鈕
→ 必須交給第二條路徑）。全套 378 項通過。

### 實跑結果（2026-09-11，試跑模式）
修正後以一筆「本來就未結案卻改不了」的案件驗證，整條路徑走通：
側選單導得過去、清單 29 列一次掃完（單頁）、相符**剛好一列**、
該列的刪除按鈕**自帶這組 TEMSIS**、試跑沒有動手。
車輛從線上使用狀況那一列補上（走這條路時案件內部讀不到車輛），備援如預期生效。
**尚未實跑的只剩「真的按下去」那一步。**

### 正式實跑結果（2026-09-13，常駐監看）
使用者以網頁送單、常駐監看自動處理，**兩條分支都在正式環境驗到了**：

- **被佔用 → 刪除成功**：清單掃 35 列、相符 1 列（坪頂91）→ 系統跳出
  「是否要刪除此筆資料?」並自動按下確定 → 約 3 秒後回讀，清單裡已沒有這一筆 →
  回報 `已解除佔用`，結果回寫工單沒有任何警告。使用者回報「好像成功了」。
- **沒鎖頭也沒被佔用 → 不動手**：清單掃 32 列、查無這筆 → 回報 `無需處理`。

同一個監看視窗在兩筆之間也照常處理了一般的「調整為未結案」工單，兩條路徑互不干擾。
TOOLS_SPEC 2.11 補上兩段實跑紀錄。

### 監看也要走得到（使用者追問後補修）
使用者追問「這個不是應該也要在自動監看上有這個功能，而不是單純正式解鎖而已」。
檢查結果：主流程本來就共用 `runUnlockFlow()`，所以一次性與常駐監看都已經自動生效；
可攜版打包用 `*.mjs` 萬用字元複製，新模組也會被帶進去。

**但監看那邊確實漏了一處**：`unlockWatch.mjs` 的 `onCaseDone` 只把
`已解鎖`／`無需處理` 當成「真的處理到了」，`已解除佔用` 不在名單裡。
於是一筆**已經把佔用紀錄刪掉**的工單會被當成「看起來失敗」去多做一次登入檢查，
檢查沒過就**退回待處理且不寫結果**——刪除已經發生而且不可復原，
網頁上卻看不到，下一輪還會再跑一次。

**修正**：抽出純函式 `isHandledOutcome()`（原本埋在 `onCaseDone` 裡，
而 `processBatch` 在既有測試中一律被替身取代，等於這個判斷沒有任何測試守著），
補上 `已解除佔用`，並在註解寫明「新增解鎖路徑時務必同步加進來」。
新增 3 項測試涵蓋兩條路徑的成功狀態、看起來失敗的狀態、以及試跑才有的狀態。
全套 381 項通過。

### 這一頁的行為（使用者 2026-09-11 確認）
實作完成後向使用者確認三件事，結果與實作的假設一致：

- **按下刪除會跳確認視窗** → 程式已自己接手按「確定」（Playwright 預設會按取消）
- **清單只有單頁** → 一次掃完整張表，不必補翻頁
- **刪完網頁跑完後那一列就直接消失** → 回讀驗證（查不到才算成功）成立

任何一步對不上都會在 `out/probe/` 留下當下畫面的結構快照。

---

## 2026-09-11　v1.37.0 一站通補上「設定一站通帳密.bat」捷徑

### 問題描述
使用者問「一站通的部分我要改密碼要去哪裡改」，接著問「這邊沒有像救護管理系統，
一個 bat 讓我去修改（設定）帳號或密碼嗎」。

確實沒有。救護紀錄表工具早就有 `捷徑/設定登入帳密.bat`（雙擊即用記事本開啟
`tools/ems-report/.env`），一站通這邊卻只能自己摸到 `tools/mci-perm/.env` 手動編輯——
對只會點捷徑的使用者等於「改不了密碼」。

### 根本原因
一站通的捷徑是 v1.28.0 整批收進 `捷徑/大量傷患權限/` 時才成形的，
當時只搬了「做事」的那幾支（開通、取消、探測），**設定類的捷徑從來沒有被補上**。
第一次設定的說明只寫在 `說明.txt` 的文字裡（「把 .env.example 複製成 .env」），
是一段要自己動手的步驟，不是可以點的東西。

### 修改的檔案與內容
- 新增 `捷徑/大量傷患權限/設定一站通帳密.bat`
  - 比照 `捷徑/設定登入帳密.bat`：`.env` 不存在就先從 `.env.example` 複製一份，
    再用記事本開啟；`.env.example` 也不見時明確報錯而不是開出空白檔。
  - 視窗說明列出要填的三行（`MCI_ENTRY_URL` 必填、`MCI_USERNAME`／`MCI_PASSWORD` 選填），
    並寫明「改完密碼第一次跑可能要重打驗證碼」與「這支只管一站通，救護是另一個檔」。
  - 內容維持**純 ASCII**（主控台在 DBCS 字碼頁下會吃掉非 ASCII 位元組），
    路徑沿用同資料夾慣例 `cd /d "%~dp0..\.."`。
- `捷徑/大量傷患權限/說明.txt`：第一次設定改成「點兩下設定一站通帳密.bat」，
  並在捷徑清單最前面加上該支的說明（含「改密碼回來這裡改」與兩系統帳密互不影響）。
- `docs/TOOLS_SPEC.md`：6.14 捷徑表格新增該支，並補上「兩個系統各一支帳密捷徑、
  不要互相取代」的警示；檔頭版本行更新為 v1.37.0。

---

## 2026-09-10　v1.36.0 到院前預警的扣除改成「逐列對帳後才扣」

### 問題描述
使用者：「假設某個分隊隨便在增減試算表上填案件，可能是原本就被算入到院前預警的、
或者根本隨便寫，那我也判斷不出來，直接幫他扣掉了對吧？」

是的。而且實測下來門檻寬到形同虛設。

### 根本原因
`countAdjustmentsBySquad()` 只讀試算表的「日期」與「分隊」兩欄，
**TEMSIS 那一欄從頭到尾沒有被讀過**。日期落在該月內、分隊寫自己，那一件就扣 1。

- 填一件本來就有預警的案件 → 分子不動、分母變小，比率**不當上升**
- 填一件根本不存在的案件 → 一樣照扣
- TEMSIS 填錯、留空、填 `XXXXXX` → 一樣照扣，全程沒有任何提示

唯一的防線是 `applyAdjustments()` 的「扣到分母小於分子才警告」，
換算下來是「扣除件數超過該隊當月未預警件數」才會叫。2026-08 實測：
三民分隊還能再多扣 31 件、山腳 19 件都不會觸發；巴陵只要填 3 件，
就能從 89.7%（倒數第二）變成 100%（並列第一）而完全不會被發現。

同一批調查還發現兩件填錯分頁的案例（中路 8/02、坪頂 8/12）：
扣除原因明講是心電圖的問題，卻填在到院前預警分頁上，等於心電圖那份救不到、
預警那份被誤扣。

### 修改的檔案與內容
- **新增** `tools/ems-report/adjustAudit.mjs`：逐列對帳（**全部是純函式**）。
  以 TEMSIS 為鍵判成四種：`採計`／`不採計：本來就有預警`／`不採計：查無此案`／
  `不採計：重複提報`。
  - **採計時扣的是「案件實際所屬分隊」**，不是表上填的分隊——表上填 A、案件其實是 B 時，
    扣 A 是算錯的（A 的分母裡根本沒有這一件）。這種情形照樣採計但另外列出來。
  - `printAuditReport()` 把每一件不採計的逐列印出（含試算表列號，方便回表上找），
    「查無此案」另外再提醒一次請使用者確認。
- **新增** `tools/ems-report/adjustAudit.test.mjs`：11 個測試，四種判定與邊界全部釘住。
- `tools/ems-report/adjustSheet.mjs`：
  - `resolveAdjustColumns()` 一併回傳 `temsisColumn` 與 `reasonColumn`。
  - 新增 `resolveAdjustReasonColumn()`；`collectReportedTemsis()` 由
    **`collectAdjustRows()`** 取代——對帳要的是**每一列本身**（含列號、原因），不只是件數。
- `tools/ems-report/alertLedger.mjs`：
  - `buildUnalertedCases()` 不再接提報集合，改由 `markDeducted()` 事後標記。
  - 新增 `collectTemsis()`（當月全部送醫案件的 TEMSIS，用來分辨「有預警」與「查無此案」）
    與 `indexUnalertedSquads()`（TEMSIS → 案件實際所屬分隊，即對帳名單）。
  - 清冊多出第三個分頁 **`增減表對帳`**；欄名 `已提報扣除` 改為 `已提報並扣除`
    （現在只有實際採計的才標「是」，語意變精確了）。
- `tools/ems-report/index.mjs`：
  - `runReportFlow()` 先算未預警清單，再拿它去對帳，最後才套用扣除。
  - `adjustStats()` 改為對帳後才扣；**試算表找不到 TEMSIS 欄時一件都不扣**並警告
    （照舊全扣等於退回沒有查證的狀態）。
  - `check-sheet` 一併報告 TEMSIS 欄判定與「有幾筆不是 22 碼」，
    並改口說試算件數是**上限**。
- `tools/ems-report/config.mjs`：抽出 `TEMSIS_CODE_LENGTH = 22`，
  與 `EKG.appeal.temsisLength` 共用。
- `tools/ems-report/月度報表怎麼跑.md`：算法改寫成對帳版，常見狀況補三則
  （查不到案件／本來就有預警／找不到 TEMSIS 欄），並加上「兩張表是不同分頁，填錯沒作用」。
- `docs/TOOLS_SPEC.md`：新增 1.13（逐列對帳），改寫 1.7 的扣除規則與 1.12，
  1.5 模組職責補上 `adjustAudit.mjs`，檔頭升版 v1.36.0。

### 行為變更（要注意）
- **對帳通過的才扣。** 2026-08 那 53 件裡，至少 6 件是 17 碼的案號，
  改版後會被判成「查無此案」而不扣，並列出來請使用者處理。各隊比率可能因此微幅下降。
- 對帳抓得到「這件其實有預警」「查無此案」「重複提報」「分隊填錯」；
  **抓不到「這件確實沒預警，但填表寫的理由是編的」**——理由真不真，程式判不了。

### 驗證
`npm run tool:ems:test`：355 個測試全數通過。
另以合成資料實跑整條流程（採計／有預警／查無／重複／分隊填錯各一件），
終端機訊息、扣除件數與三個分頁的內容都正確。

---

## 2026-09-10　v1.35.1 常駐監看跨夜之後解不到當天的案件

### 問題描述
使用者回報：解鎖功能的查詢期間只到 9/9 為止，9/10 送出的解鎖申請一律找不到案件
（回報「查無案件：這個 TEMSIS 在查詢期間內沒有結果」）。

### 根本原因
解鎖流程會在救護紀錄表查詢頁填入查詢期間，值是 `getRecentRange(2)`＝「今天往回推兩個月 ~ 今天」。

一次性的 `unlock-online` 每次執行都重算，沒有問題；**常駐監看 `unlock-watch` 卻是跨夜開著的**，
而期間只在 `index.mjs` 的 `runUnlockWatchCommand()` 登入成功時算過一次，
之後 `unlockWatch.mjs` 的 `processBatch()` 每一輪都直接沿用 `session.range`。
於是視窗 9/9 打開、放著跨過午夜之後，迄日仍停在 `2026-09-09`，
9/10 的案件全部落在查詢期間外——不是解鎖邏輯有問題，是根本沒被查出來。

（迄日本身有補到 `23:59:59`，所以「當天」不是被時間切掉的，純粹是日期沒有跟著往前走。）

### 修改的檔案與內容
- `tools/ems-report/unlockWatch.mjs`
  - **新增** `refreshQueryRange(session, now)`：現算「近兩個月 ~ 今天」的期間並寫回 `session.range`；
    偵測到迄日換日時，在畫面印出「已跨日，查詢期間更新為 …」，人看得出來發生過什麼。
  - `processBatch()` 改成每批工單呼叫 `refreshQueryRange(session)`，不再沿用開場的快照。
  - `runUnlockWatch()` 的 JSDoc 拿掉「session 要先掛好 range」的要求。
- `tools/ems-report/index.mjs`
  - `runUnlockWatchCommand()` 移除登入後的 `session.range = getRecentRange(...)`，
    並註明刻意不預先計算的理由（避免又留下一份會過期的副本）。
- `tools/ems-report/unlockWatch.test.mjs`
  - 新增兩項測試：跨夜之後迄日與起日要一起往前走；同一天內重複呼叫期間不變。
  - 測試結果：`npm run tool:ems:test` 339 項全過。
- `docs/TOOLS_SPEC.md`：新增 5.3「查詢期間**每批工單重算**」小節；2.4 步驟 1 註明「今天」以動手當下為準；
  5.9 模組職責補上 `refreshQueryRange`；檔頭版本升至 v1.35.1。

### 使用者端的影響
監看視窗不必再為了換日重開（重開要重打驗證碼）。已經開著的舊版視窗仍是舊行為，
**這次更新後請重開一次**，之後就不用了。

## 2026-09-08　v1.35.0 未預警逐案清冊 ＋ 月度報表操作備忘

### 問題描述
兩件事：

1. 使用者問「山腳分隊那 19 件沒預警的是哪 19 件」，**答不出來**。
   報表上只有 `100/119` 這個比率，沒有任何地方留著是哪幾件。
2. 使用者：「之前整理的月度報表執行方式，能不能做一個精簡的檔案放在輸出月度檔案的地方，
   方便我想看的時候直接點那個文件回憶。」

### 根本原因
1. 系統匯出的原始明細含個資，跑完就刪（`removeRawFiles()`）；`last-run.log` 每次執行覆寫；
   報表本身只有彙總數字。三種紀錄沒有一種答得出「沒預警的是哪幾件」，
   每被問一次就要重新登入、重跑一次整個月的查詢（約 5 分鐘＋驗證碼）。
   ⚠ 心電圖那條流程 2026-08-10 就因為同樣的理由做了逐案判定表（`ekgLedger.mjs`），
   預警這條一直沒補上。
2. 操作方式只寫在 `README.md` 與 `docs/TOOLS_SPEC.md` 裡，要看得先找到專案資料夾；
   而使用者平常只會打開放報表的 `out/report/`。

### 修改的檔案與內容
- **新增** `tools/ems-report/alertLedger.mjs`：未預警逐案清冊。
  - `buildUnalertedCases()`（純函式）以 TEMSIS 取「總案件 − 預警案件」的差集，
    依分隊、案件日期排序，並標出該件在增減試算表上有沒有被提報過。
  - `summarizeUnalerted()`（純函式）依分隊彙總，件數多的在前。
  - `buildUnalertedWorkbook()` / `writeUnalertedList()` 輸出兩個分頁
    （`各分隊件數`、`逐案清單`）到 `out/internal/{YYYY-MM}-到院前未預警清冊.xlsx`。
  - 列的是**未扣除前**的差集：被增減表扣掉的案件本身仍是沒預警的案件，照樣要列，
    以`已提報扣除`欄區分。找不到 TEMSIS 欄時直接報錯，不默默輸出整份總案件。
- **新增** `tools/ems-report/alertLedger.test.mjs`：8 個測試（差集、提報註記、
  空白容錯、彙總排序、報錯、版面）。
- `tools/ems-report/adjustSheet.mjs`：新增 `resolveAdjustTemsisColumn()`（**看內容不看欄名**：
  值大多為 15 碼以上純數字者即 TEMSIS 欄）與 `collectReportedTemsis()`。
  ⚠ 回傳的 TEMSIS **只作清冊註記，不參與扣除計算**——表上的 TEMSIS 常有打錯少貼，
  拿它當計算依據會讓件數對不上。
- `tools/ems-report/adjustSheet.test.mjs`：補 4 個測試。
- `tools/ems-report/config.mjs`：抽出 `TEMSIS_COLUMN_CANDIDATES`，
  由心電圖與到院前預警兩個流程共用（四份匯出檔是同一個查詢畫面匯出的，欄位結構相同）。
- `tools/ems-report/index.mjs`：
  - `adjustStats()` 改為回傳 `{ stats, reportedTemsis }`。
  - `runReportFlow()` 在**刪掉原始匯出檔之前**產出清冊；失敗只警告不中斷主流程。
  - 新增 `copyHowToFile()`，在登入前把操作備忘複製到 `out/report/`。
- **新增** `tools/ems-report/月度報表怎麼跑.md`：三步驟操作、產出檔一覽、
  兩份報表的算法、常見狀況、指令對照。原始檔進版控，執行時覆蓋一份到 `out/report/`。
- `tools/ems-report/fileNames.mjs`：`MONTHLY_OUTPUT_NAMES` 加入 `到院前未預警清冊`
  （沒加的話保留期限清不掉它）。
- `docs/TOOLS_SPEC.md`：新增 0.10（操作備忘）與 1.12（未預警逐案清冊），
  1.5 模組職責補上 `alertLedger.mjs`，檔頭升版 v1.35.0。

### 驗證
`npm run tool:ems:test`：337 個測試全數通過。

### 備註
既有月份（2026-06 ~ 2026-08）的原始明細早已刪除，**清冊只對之後跑的月份有效**；
要補 2026-08 的清單需重跑 `npm run tool:ems -- run --month=2026-08`（約 5 分鐘，需輸入驗證碼）。

---

## 2026-09-07　v1.14.0 解鎖工單送出前檢查 TEMSIS 長度

### 問題描述
分隊在解鎖工單頁貼 TEMSIS 時，常常抄少一碼或多貼一碼。網頁照收不誤，
要等救護科電腦跑完那一輪、結果欄回「查無案件」，申請人才知道自己打錯，白等一輪。

### 根本原因
送出前**完全沒有格式檢查**——`parseTemsisList()` 只負責拆行與去重，
拆出什麼就送什麼；正確編號固定 22 碼這件事只寫在輸入框的範例裡，沒有人會去數。

### 修改的檔案與內容
- `src/config/constants.ts`：新增 `TEMSIS_CODE_LENGTH = 22`（配置驅動，不寫死在邏輯裡）。
- `src/types/unlockRequest.ts`：新增 `TemsisLengthError`（編號 + 實際長度）。
- `src/services/unlockRequestService.ts`：
  - 新增純函式 `findTemsisLengthErrors()`（挑出長度不符的每一筆）與
    `describeTemsisLengthError()`（產生那句話，畫面與送出檢查共用同一種說法）。
  - `createUnlockRequests()` 在批次上限之後再擋一次，錯誤訊息逐行列出。
- `src/pages/UnlockPage.tsx`：輸入框下方即時顯示紅框，**每個錯的編號一行**
  「TEMSIS碼長度為 22 碼，目前輸入號碼長度為 OO 碼，請提供正確TEMSIS碼」；
  有錯期間「送出申請」停用；沒輸入時的提示改成「TEMSIS 碼固定 22 碼，一次最多 50 筆」。
- `docs/SPEC.md`：2.8 新增「長度檢查（v1.19）」段落，檔頭升版 v1.19.0。

### 驗證
`npm run build`（tsc -b + vite build）通過。

---

## 2026-09-05　v1.34.0 產出檔名的年月改放最前面

### 問題描述
使用者：「之後月度表單輸出的時候，請把年月的數字寫在前面，這樣他排列的時候才會照順序排，
而不會混在一起。」

### 根本原因
舊檔名是 `{名稱}-{YYYY-MM}.xlsx`（例如 `心電圖到院前傳輸率-2026-08.xlsx`）。
檔案總管照名稱排序時，同一個月的產出會被打散成一群不同開頭的檔案
（到院前預警比率、心電圖…各自排在一起），要找「上個月那批」得一個一個看。
而且檔名分散在 8 個模組裡各自用字串串出來，沒有一個地方管命名。

### 修改的檔案與內容
- `tools/ems-report/fileNames.mjs`（新增）：命名規則與**辨識規則放在同一個檔案**——
  改了名字卻忘了改清理規則的話，舊檔會永遠留著。提供 `monthlyFileName()`（年月在前）、
  `legacyMonthlyFileName()`（舊寫法，重跑舊月份時要刪它）、`monthOfOutputFile()`
  與產出檔名單 `MONTHLY_OUTPUT_NAMES`。
- 改用 `monthlyFileName()` 的模組：`report.mjs`、`ekgLists.mjs`、`ekgLedger.mjs`、
  `ekgSummary.mjs`、`ekgVerify.mjs`、`ekgOhca.mjs`、`trafficReport.mjs`、`index.mjs`。
- `tools/ems-report/retention.mjs`：
  - 清理改用 `monthOfOutputFile()`。**新寫法要對得上產出檔名單才算數**——
    月份在前正好是使用者自己也會用的取名方式（`2026-08-分隊回覆.xlsx`），
    照舊規則會在三個月後被當成過期產出刪掉。舊寫法照樣認得，先前產的檔案才清得掉。
  - 新增 `removeLegacyTwins()`：重跑一個以前跑過的月份時，把同月的舊檔名版本刪掉，
    免得同一個月躺著兩份名字不同、內容也不同的報表。**只有新檔確實產出來了才刪**。
- `tools/ems-report/ekgVerify.mjs`：逐案查核進度檔**舊檔還在就繼續用舊的**——
  換名字等於進度歸零、要再重跑一兩個小時。
- `tools/ems-report/fileNames.test.mjs`（新增，6 個測試）、`retention.test.mjs`（+3 個測試）：
  釘住「年月在前」「同月排在一起」「使用者自己的檔案不會被誤刪」。
- `docs/TOOLS_SPEC.md`：新增 0.9 檔名規則、3.15 清理規則同步改寫、3.7 等產出表全部更新，
  模組職責表補 `fileNames.mjs`；升版 v1.34.0。
- `src/pages/ToolsPage.tsx`、`tools/ems-report/README.md`：說明文字裡的檔名一起更新。

### 驗證
`node --test *.test.mjs`：325 pass / 0 fail（新增 9 個測試）。

---

## 2026-09-05　v1.33.1 規格書補上心電圖流程總覽，查詢條件表補成三次查詢

### 問題描述
使用者問「流程有沒有記錄到規格檔案」。有規格檔（`docs/TOOLS_SPEC.md` 第 3 章，600 多行），
但**沒有一個地方把整條流程列出來**——內容散在 3.1／3.2／3.4／3.4.1／3.6／3.7／3.14 七節。

### 根本原因
第 1 章有「1.3 自動化流程」、第 2 章有「2.4 自動化流程」，**最複雜的第 3 章反而沒有**。
另外 3.2 的查詢條件表只列兩次查詢，但 v1.21.0 加 OHCA 排除後實際跑三次，
當時只在 3.4.1 寫了做法，沒有回頭補這張表。

### 修改的檔案與內容
- `docs/TOOLS_SPEC.md`：
  - 新增「3.1.1 自動化流程（整條路走一遍）」——10 步編號清單，每一步指向細節章節。
    用途是出錯時先判斷「停在哪一步」（這支要跑一兩個小時）。
  - 3.2 查詢條件表補上第 3 次查詢（勾 CPR、心電圖不限），並寫明為什麼不加心電圖條件、
    以及三次都要明講 CPR 勾或不勾。
  - 檔頭升版 v1.33.1。

### 驗證
純文件變更，未動程式；`node --test *.test.mjs` 仍為 316 pass / 0 fail。

---

## 2026-09-03　v1.33.0 跑完當場給結果，並把排除的 OHCA 案件逐件列出

### 問題描述
使用者確認「月報表的心電圖有沒有把處置勾 CPR 的案件扣掉」之後提出兩件事：
**排除的案件要列給他看（含原因）**，而且**執行完要給執行結果**。

### 根本原因
排除邏輯本來就是對的（分母分子都扣，見 TOOLS_SPEC 3.4.1），但終端機上只印
「已排除 N 件」加各分隊件數——**看不出是哪幾件**。要知道是哪幾件得去開執行報告，
而心電圖流程要跑一兩個小時，跑完回來螢幕上是幾千行查核紀錄，
連「這個月到底多少」都要往回捲才找得到。

### 修改的檔案與內容
- `tools/ems-report/config.mjs`：`EKG` 新增 `excludedCaseListLimit: 30`——
  終端機最多逐件印幾件（實跑約個位數，設 30 只是防呆，超出的看執行報告）。
- `tools/ems-report/index.mjs`：
  - 新增 `printExcludedCases()`：把排除掉的案件**逐件印出來**
    （分隊／案件日期／TEMSIS 末 4 碼／原本出現在哪一份查詢），前面先印排除原因
    （`EXCLUDED_REASON`）與各分隊件數。TEMSIS 只印末 4 碼——終端機每一行都會寫進
    執行紀錄檔，標準與執行報告一致。
  - 新增 `printRunResult()`：流程最後印一段「執行結果」——分母、分子、全局傳輸率、
    已排除件數、判定不出來件數、申訴補回件數，並指向執行報告。
    分子不完整時（`--no-verify`／`--limit`／只查一隊／查核被中止）**先印警告**
    再印數字，免得偏低的比率被當成正式結果。
  - `applyCprExclusion()` 的列印改呼叫 `printExcludedCases()`，函式本身維持單一職責。
- `docs/TOOLS_SPEC.md`：3.4.1 的「排除掉的案件在哪裡看得到」表格更新終端機那一列；
  新增 3.7.2「終端機的執行結果」；檔頭升版 v1.33.0。

### 驗證
`node --test *.test.mjs`：316 個測試全數通過（tests 316 / pass 316 / fail 0）。

---

## 2026-09-01　v1.32.5 來文格式的版面改成「記在程式裡」，不再依賴範本檔

### 問題描述
使用者：「可否把來文格式直接記憶起來，因為那個格式是固定的」。

原本程式是**讀 `捷徑\二級以上因交通事故救護案件\來文格式.xlsx` 當版面**再填資料。
這帶來一個不必要的相依：可攜版要多複製一個檔（v1.32.4 才剛補上），
而且範本被人移走、改欄名或不小心存壞，整支就會在最後一步（產出檔案）才失敗。

### 修改的檔案與內容
- `config.mjs`：新增 `TRAFFIC_CASE_REPORT.layout`——工作表名稱、標題文字、標楷體、
  三種字級（標題 16／欄名 12／資料 14）、三種列高（34.8／33.6／33.6）、框線樣式；
  欄寬與對齊移進 `columnMap` 的 `width`／`align`，「醫護人員／檢傷分級」那一格分兩行的寫法
  放在 `headerText`。**值全部是從真正的來文格式.xlsx 讀出來照抄的。**
  移除 `templateFileCandidates` 與 `templateHeaderFirstCell`。
- `trafficReport.mjs`：改為依設定排出整張表（標題列合併、欄名列、資料列）。
  新增 `createReportWorkbook()`——**不碰檔案系統**，版面可以單獨測；
  移除找範本、定位標題列、沿用範本樣式那一整段。
- `trafficReport.test.mjs`（新增）：5 個測試釘住版面（合併範圍、欄名、框線、對齊、欄數不符要中止），
  其中一個**拿真正的 `來文格式.xlsx` 逐項對照**（標題、欄名、欄寬、字型、列高、資料列字級），
  範本不在（例如可攜版）時自動略過。
- `scripts/make-portable.ps1`：
  - 不再複製範本檔（少一個相依）
  - 啟動捷徑找不到內建 Node 時**印一行 `[WARN]`** 再退回系統 Node——
    原本這個退路是默默發生的，等於可能用了目標電腦上的舊 runtime 卻沒人知道
- `docs/TOOLS_SPEC.md`：8.7 改寫為「版面記在程式裡」並列出全部數值，0.6 更新可攜版說明。

### 驗證
- `npm run tool:ems:test`：316 個測試全過（新增 5 個）
- 版面與範本逐項相同（測試裡直接比對，不是目測）
- 重跑 `scripts/make-portable.ps1`，並在可攜版資料夾用它自己的 `node.exe` 產出一張表：
  沒有範本檔也排得出來，標題、合併、欄寬、資料列都正確

---

## 2026-09-01　v1.32.4 第 8 章納入可攜版（公務電腦不能裝 Node.js 也能跑）

### 問題描述
使用者問「這個也可以一起做成可攜版嗎」。可攜版打包只複製 `*.mjs`，所以程式本身其實已經跟著走了，
但**兩件事會讓它在目標電腦上跑不起來**：

1. 沒有可雙擊的捷徑（打包出來的 7 支裡沒有 traffic）
2. **來文格式範本找不到**：範本路徑寫死成 `TOOL_DIR/../../捷徑/…`，
   而可攜版沒有專案根目錄——那個相對路徑會指到隨身碟外面去，
   整條跑到最後一步（產出檔案）才失敗

### 修改的檔案與內容
- `config.mjs`：`templateFile` 改為 `templateFileCandidates`，**兩個位置依序找**：
  工具資料夾內的 `來文格式.xlsx`（可攜版）→ `捷徑\二級以上因交通事故救護案件\來文格式.xlsx`（完整安裝）
- `trafficReport.mjs`：新增 `findTemplateFile()`，都找不到時**把找過的位置全部列出來**
  （只說「找不到範本」的話，使用者不會知道該把檔案放到哪裡）
- `scripts/make-portable.ps1`：
  - 複製工具程式時一併複製來文格式範本（範本只有標題與欄位列，沒有個案資料，帶著走沒有個資疑慮）
  - 新增啟動捷徑 `二級以上因交通事故救護案件.bat`（`traffic`），內容維持純 ASCII
  - 專案裡找不到範本時只警告不中斷，並講明「可攜版的這一支會在最後一步失敗」
- `docs/TOOLS_SPEC.md`：0.6 的捷徑表加一列並說明範本一起打包，8.7 補上兩個位置的表

### 驗證
- 實際重跑 `scripts/make-portable.ps1`：範本有複製進去、捷徑有產生、traffic 三支 `.mjs` 都在，
  打包後約 311MB
- 在可攜版資料夾內用它自己的 `node.exe` 載入 `config.mjs`，確認第一個候選位置就找得到範本
- `npm run tool:ems:test`：311 個測試全過

---

## 2026-09-01　v1.32.3 不再篩「危急個案」——認定只看到院後檢傷分級

### 問題描述
使用者更正需求：**只要到院後檢傷第 2 級以上的交通事故案件就好，是不是危急個案不管**。

來文標題雖然寫著「危急個案」，但認定以到院後檢傷分級為準。
v1.32.0 加這個條件時是我依標題推論的（並經使用者當時同意），這次改回來。

### 影響
2026-08 在「有篩危急個案」的條件下是 81 件；拿掉之後件數只會更多（實際數字待下次實跑）。

### 修改的檔案與內容
- `trafficScrape.mjs`：不再勾「危急個案」；核對項目只剩到院後檢傷分級與受傷機轉。
- `config.mjs`：移除 `queryFields.criticalCase` 與 `verifyColumns.critical`。
  核對項目只剩兩個「畫面上有兩個長得一樣的欄位」的條件，`severity` 分級隨之取消
  （兩項都是對不上就換候選、都不對就停手）。
- `index.mjs`／`trafficScrape.mjs`：拿掉只為危急個案而存在的 `warnings` 傳遞。
- `src/pages/ToolsPage.tsx`、`捷徑\...\產出來文格式.bat`：說明改為不篩危急個案。
- `docs/TOOLS_SPEC.md`：8.3 查詢條件表拿掉該列並加註原因，8.5 拿掉 severity 段，
  8.9 補註第三次實跑的 81 件是「當時仍有篩危急個案」的數字。

### 驗證
- `npm run tool:ems:test`：311 個測試全過
- 產出邏輯（合併、欄位對應、來文格式）完全沒動，只少一個查詢條件

---

## 2026-09-01　第三次實跑通過：2026-08 產出 81 件（文件更新，無程式變更）

### 結果
`traffic` 整條流程實跑通過，2026-08 產出 **81 件**（到院後第1級 27、第2級 54），
登入後約 22 秒跑完。

### 確認數字對得起來的三個佐證
1. 產出檔的「醫護人員檢傷分級」分佈（27／54）與兩次查詢的件數完全相同
2. 「五級分類」**有分佈開來**（第1級 27、第2級 53、未評 1）——
   v1.32.2 修掉殘留條件前，這一欄是「全部第1級」，正是漏案的徵兆
3. 使用者提供的 8 月樣本（到院後第1級、未篩危急個案）29 件裡，有勾危急個案的**剛好 27 件**，
   與本次第1級查出的件數相同

其餘檢查：編號 1~81 連續、日期全為民國格式且由早到晚（115/08/01~115/08/31）、
發生地點無空白、姓名不詳 8 件與無身分證字號 12 件照實填入。

### 修改的檔案與內容
- `docs/TOOLS_SPEC.md`：8.9 由「尚未實跑確認」改為記錄第三次實跑的結果與佐證。

---

## 2026-09-01　v1.32.2 跑完了，但那 27 件是少的——換下拉候選時忘了把上一個清掉

### 問題描述
第二次實跑整條跑完，產出 27 件（第1級 17、第2級 10）。**數字是少的。**

看得出來是因為產出檔裡 **27 件的「五級分類」全部都是第1級**——真實資料不會這麼整齊
（使用者提供的 8 月樣本裡，到院前檢傷是 17／11／1 分佈）。

### 根本原因
程式先試 `#_selTTAS_LEVEL`＝第1級 → 查出 39 件 → 逐列核對發現 22 件的到院後檢傷對不上
→ 依設計換成 `#_selSPP03` 重來。**但換的時候沒有把 `#_selTTAS_LEVEL` 清回「不限」**。

這個系統的查詢條件**跨查詢會留著**（第 1 章就是靠這個特性，設一次共同條件查兩輪）。
於是後面兩次查詢實際上是「**到院前＝第1級 且 到院後＝第1／2級**」，
到院前不是第1級的案子整批被濾掉——例如 8/05 那件到院前第2級、到院後第1級的案子完全沒出現。

核對機制本身沒有失職：它要求的是「每一列的到院後檢傷分級＝這次查的等級」，
少掉的案子根本不在匯出檔裡，逐列核對看不到不存在的東西。**漏案不是核對能發現的錯**。

### 修改的檔案與內容
- `trafficScrape.mjs`：新增 `clearTriageSelect()`。設定共同條件時**兩個檢傷下拉一律先清成「不限」**
  （殘留值不必是自己這一輪留的）；換候選之前也先把要放棄的那個清掉，兩處都回讀確認。
- `config.mjs`：候選順序改成 `['#_selSPP03', '#_selTTAS_LEVEL']`。
  **實跑已確定 `#_selSPP03` 才是到院後**（選第1級查出 17 件、逐列核對全對），
  排前面正常情況一次就中，省下一輪查詢與匯出；`#_selTTAS_LEVEL` 推測是到院前。
  核對照做不變——系統改版時排前面的仍可能是錯的。
- `index.mjs`：姓名不詳／沒有身分證字號改為**一般訊息**而非警告，
  措辭改成「已照系統的值原樣填入」（使用者 2026-09-01：不詳就填不詳，沒關係）。
- `docs/TOOLS_SPEC.md`：8.5 新增這一段、8.9 更新實跑進度。

### 這次產出的檔案
`out/internal/二級以上因交通事故救護案件-2026-08.xlsx`（27 件）**條件有誤，已刪除**，
避免被當成正確結果送出。重跑即可重新產生。

### 驗證
- `npm run tool:ems:test`：311 個測試全過
- **修完尚未再跑一次**：件數是否正確要等第三次實跑才知道

---

## 2026-09-01　v1.32.1 第一次實跑就停在「危急個案」——那四個勾選欄根本沒有 id

### 問題描述
`traffic` 第一次連上系統實跑，登入、開查詢頁、日期與救護狀態都設好了，卻停在：

```
❌ [主流程] 失敗：展開進階搜尋後仍找不到可見的欄位 #_cbaCBA1108，系統版面可能已改版
```

### 根本原因
兩個問題疊在一起。

**一、`#_cbaCBA1108` 這個 id 根本不存在**
查詢頁上那排案件註記「危急個案／大傷案件／毒化災／輻射傷害」是**四個共用
`name="_cba"`、id 全是空的**勾選框。`_cbaCBA1108` 是我從探測檔讀來的，
但那是 **name 不是 id**（另一份探測檔的同一批元素 id 欄就是空字串）。

同一次實跑裡，「因交通事故」用畫面文字找得又快又準（`#_scarcbc040901`，文字完全相符）——
差別就在一個是用文字找、一個是我寫死 id。**規範本來就寫著「定位以畫面文字，不靠 id」**
（TOOLS_SPEC 2.5），這次是我沒照著做。

**二、`pageFinder.findCheckbox` 遇到沒有 id 的一律放棄**
原本的理由是對的：這個系統有幾十個共用同一個 name 的勾選框，
拿 name 當選擇器會一次選到一整群而勾錯。但「放棄」讓這種欄位變成永遠找不到。

**三、展不開就中止**
`ensureFieldVisible` 展開進階搜尋後仍看不見就直接拋錯，整支停掉。
但 `setCheckbox`／`selectField` 對看不見的欄位本來就是直接寫入值**而且會回讀確認**，
看不見不等於設不進去。

### 修改的檔案與內容
- `pageFinder.mjs`：`findCheckbox` 遇到沒有 id 的勾選框**當場補一個 id**（`emsToolAutoId{n}`，
  先確認不撞號）再回傳選擇器；只改瀏覽器端屬性，送出的仍是 name 與 value，換頁就沒了，
  故每換一頁都要重找。另外改成**文字一樣好時看得見的優先**——這一頁有整組隱藏的重複欄位，
  操作到看不見的那一組時畫面毫無反應，等於條件根本沒設（`mci-perm` v1.24.0 踩過同一種坑）。
- `trafficScrape.mjs`：「危急個案」改用 `findCheckbox` 以畫面文字定位（設定裡的 id 只當退路）；
  新增 `checkCriterion()`——展不開只記一行訊息，照樣寫入值並回讀確認，不再中止整支；
  檢傷分級下拉同樣處理。
- `pageFinderDom.test.mjs`：假頁面補上「四個共用 name、id 全空」那排，以及一組
  「隱藏在前、看得見在後」的同名欄位；新增 2 個測試釘住「只勾到那一個」與「看得見的優先」。
- `docs/TOOLS_SPEC.md`：8.5 新增「第一次實跑踩到的兩件事」，8.9 更新實跑進度。

### 驗證
- `npm run tool:ems:test`：311 個測試全過（新增 2 個 DOM 測試）
- **修完尚未再連系統跑一次**：後面的查詢、匯出、逐列核對與產出仍未經實跑驗證

---

## 2026-09-01　v1.32.0 新增「二級以上因交通事故救護案件」來文格式一覽表

### 問題描述
每個月要交一份上級來文的一覽表：
「桃園市政府消防局檢傷分級第二級以上『危急個案』(交通類)一覽表」。

原本全手工：進救護紀錄表查詢 → 選上個月 → 進階搜尋設條件（已結案、受傷機轉＝因交通事故、
到院後檢傷第 1 級）→ 匯出 Excel → 同條件改第 2 級再匯出一次 → 兩份的欄位一格一格抄進來文格式。

使用者先問「之前是不是做過這個功能」，查證後確認**沒有做過**
（全專案搜「交通事故／危急／外傷」只在探測結果的 JSON 裡出現，那是目標系統的查詢欄位）。

### 根本原因
不是既有程式的缺陷，是新功能。實作時遇到的真正風險在於**查詢頁上有兩組長得一模一樣的欄位**：

- 受傷機轉的 16 個勾選欄有兩份：`_scar…` 與 `_scarSub…`，標籤文字完全相同
- 「到院前檢傷分級」與「到院後檢傷分級」兩個下拉的選項也完全相同（未評／第1級…第5級），
  且 id 是 `_selTTAS_LEVEL` 與 `_selSPP03` 這種看不出誰是誰的代碼

選錯了**系統不會有任何反應**，只會安靜地產出一份條件不對的名單——最危險的那種失敗。

### 修改的檔案與內容

**新增**
- `tools/ems-report/trafficCases.mjs`：民國日期轉換、兩張工作表合併、來文列產生、
  匯出檔逐列核對（全部純函式）
- `tools/ems-report/trafficScrape.mjs`：設定條件、兩個檢傷等級各查各匯出、
  核對不過時換候選欄位重跑
- `tools/ems-report/trafficReport.mjs`：讀來文格式範本、填列、存檔（ExcelJS）
- `tools/ems-report/trafficCases.test.mjs`：9 個單元測試（假資料，不含真實個案）
- `捷徑\二級以上因交通事故救護案件\產出來文格式.bat`：雙擊執行的捷徑（純 ASCII 內容）

**修改**
- `config.mjs`：新增 `TRAFFIC_CASE_REPORT`（查詢條件、欄位對應、核對條件、範本與產出路徑）、
  查詢頁的危急個案／受傷機轉／檢傷分級欄位候選、`noResultMarker`
- `workbook.mjs`：新增 `readSheetTable()`，可讀**指定名稱**的工作表
  （原本只讀第一張，會漏掉「詳細報表二」整半的欄位）
- `index.mjs`：新增 `traffic` 指令與流程，並納入舊檔清理名單
- `src/pages/ToolsPage.tsx`：`/tools` 說明頁新增第六項
- `.gitignore`：捷徑資料夾裡的**實際名單與匯出檔**（含個資）不進版控，只留空白範本
- `docs/TOOLS_SPEC.md`：新增第 8 章；`docs/SPEC.md`：第 4 章工具清單改為六項

### 這次特別做的三道防線
1. **先用畫面文字定位**（勾選框走 `findCheckbox('因交通事故')`、檢傷下拉讀同一列的標籤，
   只有「含到院後、不含到院前」才算命中）
2. **匯出後逐列回頭核對**：每一列的到院後檢傷分級要等於這次查的等級、
   受傷機轉(因交通事故) 要是 `V`
3. **對不上就換另一個候選重跑，都不對就中止不產出**——寧可沒有產出，
   也不要交出一份條件不對的公文

「危急個案」由唯一標籤定位、不會選錯，因此核對不過時只大聲提醒不中止。

### 欄位對應（使用者 2026-09-01 確認）
| 來文欄位 | 來源 |
| --- | --- |
| 發生日期 | 詳細報表一「案發日期」→ 民國格式 `115/08/01`，依此由早到晚排序 |
| 當事人姓名／身分證字號 | 詳細報表二 |
| 醫護人員檢傷分級 | 詳細報表一「**到院後**檢傷分級」（照抄第1級／第2級，不轉數字） |
| 五級分類 | 詳細報表二「**到院前**檢傷分級」 |

另加「危急個案」查詢條件（原人工流程沒有，但來文標題就寫著危急個案；
使用者提供的 29 件樣本裡有 2 件沒勾）。

### 驗證
- `npm run tool:ems:test`：309 個測試全過（含本次新增的 9 個）
- 離線實測：用使用者提供的 `匯出格式.xlsx`（2026-08 實際匯出、29 件）跑完整條整理與寫檔流程，
  兩張工作表讀得到、欄位對應正確、來文格式檔寫得出來，
  且核對機制正確抓出那 2 件沒勾危急個案的案子
- **尚未連上系統實跑**：危急個案的欄位 id、兩組受傷機轉哪一組、檢傷下拉哪一個是到院後，
  都要第一次實跑才知道；三項都有匯出後的核對接著，選錯會被擋下來

---

## 2026-08-30　v1.31.0 一次拖四份清冊進黑視窗，只讀到「名單共 2 位」

### 問題描述
使用者把四份大隊清冊一口氣拖進黑視窗（一份一行，共四行），畫面顯示：

```
▶ 名單共 2 位
  ⚠ 有 2 列沒辦法處理（會跳過）
  ⚠   第 2 列：這一列沒有單位…
  ⚠   第 4 列：這一列沒有單位…
```

實際應該是 344 位。

### 根本原因
兩個獨立的問題，第二個比第一個危險得多。

**一、只認得「剛好拖一個檔」**
`detectDroppedFile()` 寫死 `meaningful.length !== 1` 就不算拖檔案，於是四行路徑
被當成四個人的姓名去解析。更巧的是，第一與第三份的檔名裡有**頓號**
（`附件1、大量傷病患系統開通清冊…`），而頓號正好是名單的欄位分隔符——
那兩行被切成「單位＋姓名」各算一位（所以是 2 位），另外兩行沒有分隔符
就報成「沒有單位」。

**二、拖進視窗的檔案共用「貼上的名單.jsonl」進度檔**
`progressFileFor(options.file)` 只看 `--file=`。把檔案**拖進視窗**時
`options.file` 是空的，進度就記進 `貼上的名單.jsonl`——那個檔案裡躺著
2026-08-21 那次 1890 位的紀錄（已開通 1670、本來就有了 197）。
實測：這四份清冊的 344 位裡，**317 位會被當成「上次已完成」而默默跳過**，
只做 27 位。畫面上不會有錯誤，只會說「接續上次的進度」。

### 修改的檔案與內容
| 檔案 | 內容 |
| --- | --- |
| `tools/mci-perm/roster.mjs` | `detectDroppedFile()` → `detectDroppedFiles()`：**全部的行都像檔案路徑**才算拖檔案（混進一行真姓名就整批當貼上的名單）。新增 `readRosterFiles()` 合併多份、跨檔共用去重集合。每一筆記得 `sourceName`，`describeRosterLocation()` 會連檔名一起講 |
| `tools/mci-perm/progress.mjs` | `progressFileFor()` 改吃 `string｜string[]`；多份時用「排序後第一份＋共幾份＋8 碼指紋」命名（順序不影響，同一組接得上同一份進度） |
| `tools/mci-perm/index.mjs` | `--file=` 可以給好幾次；`resolveRoster()` 回傳 `sourceFiles`，`runGrant()` 用它決定進度檔（不再只看 `--file=`） |
| `捷徑/大量傷患權限/開通大量傷患系統權限-{試跑,正式執行}.bat` | 拖到捷徑上的**每一個檔**都變成一個 `--file=`。判斷「是不是檔案」用 `if exist` 而不是「開頭是不是 `--`」——cmd 會把 `--limit=3` 從 `=` 切開，用開頭判斷會把那個 `3` 當成檔名；沒拖檔案時原封不動傳 `%*`，指令列旗標才不會被吃掉 |
| `tools/mci-perm/roster.test.mjs`、`progress.test.mjs` | 新增 9 個測試（拖一個／拖四個／混進真名單／空輸入、問題列含檔名、進度檔命名的四種情況）。全部 136 個測試通過 |
| `docs/TOOLS_SPEC.md` | 6.9.1 補「一次拖好幾份」與 `if exist` 的理由；6.9.2 補進度檔命名表與這次的坑；版本升到 v1.31.0 |

### 驗證
以四份清冊的真實路徑模擬「拖進視窗」：認出 4 個檔 → 名單 **344 位**、
0 重複、0 問題列、41 個單位、沒有範例假資料；進度檔為
`大量傷病患系統開通清冊-第四大隊所屬分隊等4份-e34d7524.jsonl`（全新），
**這次會做 344 位、跳過 0 位**。
捷徑的參數收集用真的 `cmd` 跑過三種情況：拖四個檔→4 個 `--file=`；
只給 `--limit=3 --unit=X`→原樣傳下去；完全沒參數→照舊。

---

## 2026-08-30　v1.30.1 示範列的單位寫成「OO分隊」時認不出來

### 問題描述
使用者把四份開通清冊放進 `捷徑/大量傷患權限/`，要求逐份檢查能不能正確讀取。
`第二大隊大傷系統開通權限清冊11508.xlsx` 讀出 89 位，其中一位是
`OO分隊／王小明`——範本教人怎麼填的示範列。

### 根本原因
v1.29.0 加的 `looksLikeSampleRow()` 只認「範例／範本／示範」四個字樣。
這份清冊的示範列單位寫成 `OO分隊`，而且**十二張工作表裡有九張只有三欄、
根本沒有 `(範例)` 那一欄**（中壢、龍岡、青埔三張有，所以那三張被正確跳過；
其餘九張的示範列則因為「同單位同姓名」互相去重，只留下一筆混進名單）。

### 修改的檔案與內容
| 檔案 | 內容 |
| --- | --- |
| `tools/mci-perm/roster.mjs` | 新增 `PLACEHOLDER_PREFIX`：任一格**以連續兩個以上的遮蔽符號開頭**（`OO`、`○○`、`〇〇`、`XX`、`＊＊`…）也算示範列。真的單位或姓名不會以連續兩個這種字元開頭，誤判風險極低 |
| `tools/mci-perm/roster.test.mjs` | 新增 3 個測試（`OO分隊` 認得出來、全形與 X/＊ 的寫法都算、真實單位不會被誤判）。全部 127 個測試通過 |
| `docs/TOOLS_SPEC.md` | 6.9.1 的示範列判斷改寫成兩條規則；另補一段「單位名稱要照系統的寫法」；版本升到 v1.30.1 |

### 四份清冊的檢查結果（修改後）
| 清冊 | 工作表 | 讀到 | 狀況 |
| --- | --- | --- | --- |
| 第一大隊 | 12 | 130 位 | 全部正常 |
| 第二大隊 | 12 | 88 位 | 修好後才正常（原本 89 位含一筆假資料） |
| 第三大隊 | 1 | 66 位 | 其中「第三大隊」2 位的單位名稱對不上系統下拉 |
| 第四大隊 | 9 | 62 位 | 全部正常（`高平`／`巴陵` 靠包含比對對上 `高平分隊`／`巴陵分隊`） |

單位名稱逐一比對過 2026-08-29 實跑抄回來的系統下拉（75 個選項），
只有 `第三大隊` 對不上：系統寫的是 `第三救災救護大隊`，而
`第三救災救護大隊` 並不包含 `第三大隊` 這個子字串。程式刻意不猜
（幫人開錯單位的權限比查不到人嚴重），該列會停在「單位沒有相符的選項」。

---

## 2026-08-29　v1.30.0 新增「取消分隊權限」：只清各分隊，科室與大隊維持現狀

### 問題描述
使用者要求：「把各分隊目前有權限的人都刪掉，也就是可能要點進去各分隊內，
然後查看每個人的權限，目前有大量傷病患權限的都取消掉（只有 OO 分隊要，
如果是科室或者大隊就維持現狀）」。

既有的 `clear-all`（取消全部大量傷患權限）範圍是**全機關**，只能靠
`MCI_KEEP_UNITS` 反向排除；要用它做到「只清分隊」，得把所有科室與大隊
一個一個列進保留清單，漏一個就會誤清。

### 根本原因
不是 bug，是缺一支範圍不同的指令。掃單位的機制（`runUnitSweep()`）本來就是
共用的，差別只在「挑哪些單位」與「對每個人做什麼」兩件事。

### 修改的檔案與內容
| 檔案 | 內容 |
| --- | --- |
| `tools/mci-perm/unitSweep.mjs` | 新增純函式 `splitUnitsByKeyword()`：依名稱關鍵字把單位分成 `targets`（要處理）／`kept`（保留清單擋下）／`skipped`（名稱型態不符）／`ignored`（「請選擇」）。保留清單優先於關鍵字 |
| `tools/mci-perm/config.mjs` | 新增 `CLEAR_STATIONS`：`keywords()`（`.env` 的 `MCI_CLEAR_UNIT_KEYWORDS`，預設「分隊」）與 `keepUnits()`（沿用 `MCI_KEEP_UNITS`，兩支取消指令共用同一份保留設定） |
| `tools/mci-perm/index.mjs` | 新增 `clear-stations` 指令與 `clearStationsPlan()`；掃描前印出「要處理的分隊」「保留不動」「不在處理範圍的單位」三份清單 |
| `tools/mci-perm/unitSweep.test.mjs` | 新增 5 個測試（分隊挑得出來、科室與大隊不動、「請選擇」不算單位、保留清單優先、關鍵字對不上時挑不到任何單位）。全部 124 個測試通過 |
| `捷徑/大量傷患權限/取消分隊權限-{試跑,正式執行}.bat` | 新增兩個捷徑（純 ASCII、CRLF，`cd /d "%~dp0..\.."`） |
| `捷徑/大量傷患權限/說明.txt`、`tools/mci-perm/.env.example` | 補上這支的用法與新的設定項 |
| `docs/TOOLS_SPEC.md` | 新增 6.9.3.2b；6.9.3 的比較表從兩支擴成三支；6.14 捷徑表補一列；版本升到 v1.30.0 |

### 設計取捨：照名稱型態挑，不列清單
分隊有幾十個且會改名、會增減。把分隊一個一個列進設定檔的話，漏掉的那個分隊會
**安靜地保有權限**，事後幾乎不可能發現。改成「名稱裡有『分隊』就算」，新設的
分隊自動涵蓋。代價是「其實是分隊、但名字不叫分隊」的單位會被漏掉——程式自己
看不出來，因此掃描時會把**不處理的單位整份印出來**讓承辦人看一眼。

### 兩道停手保護
- **一個分隊都沒認出來就停手**並印出下拉裡實際的單位：那代表系統改了寫法，
  這時「沒事做」是假象，繼續跑只會什麼都沒清掉還以為做完了。
- 沿用既有的：本來就沒有權限的人直接跳過（一顆確定都不按）、按完回頭查證、
  預設試跑、掃完報出真實人數才問 yes/no。

### 驗證
`npm run tool:mci:test` 124 個測試全過。以模擬的單位下拉
（請選擇／緊急救護科／火災預防科／第一救災救護大隊／特搜大隊／兩個分隊）實跑
`splitUnitsByKeyword` + `CLEAR_STATIONS` 設定：要清＝兩個分隊、保留＝緊急救護科、
不在範圍＝火災預防科與兩個大隊。**尚未對真實系統實跑**，請先用「試跑」捷徑確認。

---

## 2026-08-29　v1.29.0 公文附件的清冊只讀到第一張工作表，130 人剩 10 人

### 問題描述
使用者把公文附件 `附件1、大量傷病患系統開通清冊-1大.xlsx` 放進
`捷徑/大量傷患權限/`，問這個格式能不能直接拖給
`開通大量傷患系統權限-{試跑,正式執行}.bat` 用。

用工具本身的解析程式實測，**讀出來只有 10 位**（實際有 130 位），而且第 1 位
是範本的假資料「王小明」。整個過程**沒有任何錯誤訊息**——畫面會顯示「名單共
10 位」，看起來一切正常，其餘 120 位只是默默沒被開通。

### 根本原因
兩個獨立的問題：

1. **只讀第一張工作表**：`readExcelRoster()` 寫死 `workbook.SheetNames[0]`。
   這份清冊是**一個分隊一張工作表**（桃園、中路、大林、八德、大湳、茄苳、龜山、
   坪頂、迴龍、三民、大有、埔子共 12 張），所以只讀到「桃園」那 10 位。
2. **示範列被當成真的人**：範本在標題列底下固定放一列
   「`桃園分隊／王小明／幹部/TP／(範例)`」教人怎麼填。照著去查只會查無此人，
   還會在結果清單裡佔一列，讓承辦人以為漏開了誰。

欄位比對本身沒問題：標題列是「單位／姓名／開放原因」，`parseRosterMatrix()`
照標題找欄位，上方的報表名稱列也會自動跳過。

### 修改的檔案與內容
| 檔案 | 內容 |
| --- | --- |
| `tools/mci-perm/roster.mjs` | `readExcelRoster()` 改成**走完每一張工作表**並合併結果；去重集合（`options.seen`）跨工作表共用，同一人出現在兩張表上仍只做一次。新增 `looksLikeSampleRow()`：整列任一格出現「範例／範本／示範」即略過（Excel 與貼上兩條路都套用）。`RosterEntry`／`RosterProblem` 加上 `sheetName`，並新增 `describeRosterLocation()` 把位置講成「工作表「坪頂」第 12 列」 |
| `tools/mci-perm/index.mjs`、`resultReport.mjs` | 問題列的顯示改用 `describeRosterLocation()`，多工作表時指得出是哪一張表 |
| `tools/mci-perm/roster.test.mjs` | 新增 5 個測試：示範列（Excel／貼上）、跨表去重、位置字串。全部 119 個測試通過 |
| `捷徑/大量傷患權限/開通大量傷患系統權限-{試跑,正式執行}.bat` | 說明補上「每一張工作表都會讀、示範列會跳過」（維持純 ASCII） |
| `docs/TOOLS_SPEC.md` | 6.9.1 補上多工作表與示範列兩條踩過的坑；版本升到 v1.29.0 |

### 驗證
修改後重跑同一份 Excel：**130 位、0 筆重複、0 個問題列**，沒有「王小明」，
分隊分布為 桃園 9、中路 10、大林 10、八德 6、大湳 11、茄苳 6、龜山 7、
坪頂 30、迴龍 8、三民 14、大有 11、埔子 8。

---

## 2026-08-25　v1.28.2 開通大隊 239 位裡有兩位開不了——遮蔽後的姓名撞名／被自己的姓名吃掉

### 問題描述
`grant-units --execute` 2026-08-24 12:47 正式執行，239 位裡 237 位處理完畢
（已開通 115、本來就有了 122），耗時約 37 分鐘。剩下 2 位回報「查到不只一人」：

```
第二救災救護大隊　李O城｜以「李」查到 5 筆，但含該文字的列不只一列
第四救災救護大隊　陳O　｜以「陳」查到 8 筆，但含該文字的列不只一列
```

訊息長得一樣，**原因卻是兩回事**。

### 根本原因

**一、`陳O`：兩個字的名字被自己的姓名吃掉**

姓名遮蔽後，兩個字的名字只剩 `陳O`。而認列的比對是
「整列文字**包含**這個名字」（`domFind.mjs` 的 `matches(..., exact=false)`），
`陳O` 正好是同單位另外 7 位 `陳O宏`、`陳O婷`、`陳O宣`… 的**開頭**，
於是 8 列全中 → `requireUnique` 停手。第四大隊其他 7 位陳都成功，只有他中招。

**二、`李O城`：同單位真的有兩位同名**

查「李」出來 5 筆，但名單裡第二大隊只有 4 位李，另外 3 位都順利認到。
差的那一筆是因為掃名單時**以遮蔽後的姓名去重**
（`unitSweep.mjs` 的 `seen.has(name)`），兩位都顯示成 `李O城` 的人被併成一筆。
到了開通階段就變成一個名字對到兩列——這種情況連人看畫面也分不出來。

### 修改的檔案與內容

改法是**多抄一欄：帳號**。查詢結果表格本來就有帳號欄，同樣被系統遮過
（`A1*****621`、`11****04`），但保留了頭尾，辨識度遠高於姓名。

| 檔案 | 改了什麼 |
| --- | --- |
| `tools/mci-perm/config.mjs` | 新增 `SITE.flow.resultAccountHeaders`（帳號欄的標題字樣） |
| `tools/mci-perm/domFind.mjs` | `columnValues` 可以順便讀第二欄（`extraHeaders` → `extras`）；`rowAction` 新增 `cellTexts`：**比對儲存格且要完全相符**，取代原本的「整列文字包含」 |
| `tools/mci-perm/grantFlow.mjs` | `readResultNames` 連帳號一起回傳；`clickRowByDisplayName` 依「這一頁讀不讀得到帳號」分兩條認法；「查到不只一人」時把同名那幾位的**帳號**寫進說明 |
| `tools/mci-perm/unitSweep.mjs` | 掃名單改抄 `{name, account}`，去重的鍵由「姓名」改成「**姓名＋帳號**」；掃描時記一行「帳號欄有沒有抄到」 |
| `tools/mci-perm/progress.mjs` | `entryKey` 改成「單位＋姓名＋帳號」；保留 `legacyEntryKey` 讀得懂舊進度檔，但名單裡同名不只一位時一律不採用 |
| `tools/mci-perm/index.mjs` | 舊名單整份沒有帳號時**自動重掃**（帳號推不出來，只存在於系統畫面上） |
| `tools/mci-perm/resultReport.mjs` | 結果清單與終端機摘要多一欄／一段「帳號」 |
| `tools/mci-perm/roster.mjs` | `RosterEntry` 新增 `rowAccount` |
| `tools/mci-perm/domFind.test.mjs` | 假頁面補上 `陳O`／`陳O宏` 兩列與各自的帳號；新增 7 個測試（含「用舊比對法 `陳O` 確實會中 2 列」這一條，把 bug 本身釘住） |
| `tools/mci-perm/progress.test.mjs` | 新增 4 個測試：同名不同帳號是兩個人、舊進度檔照樣認得、同名時不採用舊鍵、新鍵優先 |

⚠ 一個一開始寫錯、驗收時抓到的洞：帳號比對不到時**不能退回只比姓名**。
那會在「同名的另一位剛好在這一頁」時點到錯的人——把權限開給錯的人，
比開不了嚴重得多。改成：這一頁讀得到帳號就以帳號為準，對不上就當這一頁沒有他。

測試：`npm run tool:mci:test` 全數通過（103 → 114 筆）。

---

## 2026-08-24　v1.28.1 首次實跑 239 位全部「查無此人」——系統顯示的姓名是遮蔽過的

### 問題描述
`grant-units` 第一次實跑（2026-08-23 17:09，試跑模式）的結果很奇怪：

- **掃描完全成功**：五個大隊全部對得上，掃到 239 位
  （第一 60／第二 54／第三 46／第四 44／特搜 35）
- **逐位處理全軍覆沒**：239 位**全部**回報「查無此人」

使用者的問句正是這個矛盾：「明明有找到，但是又有一堆找不到名字的東西」。

### 根本原因
查詢結果表格**不顯示完整姓名**，而是遮成 `許O軒`
——中間那個是**半形英文字母 O**（U+004F），不是全形 ○。

掃描讀到的就是這個遮蔽後的字串，存進名單、再拿去填「姓名」欄查，
系統當然一筆都查不到。紀錄裡看得一清二楚：

```
送出的條件：單位「第一救災救護大隊」／姓名「許○○」／帳號關鍵字「(空白)」
查詢結果：0 筆（依系統顯示的筆數）
```

（紀錄上那個 `許○○` 是本工具的 `maskName` 又遮了一次，底下的原始值是 `許O軒`。）

239 筆的遮蔽樣式有四種，**開頭第一個字一定沒被遮**：

| 樣式 | 筆數 |
| --- | --- |
| `字O字` | 232 |
| `字字字OOOOOO字字字` | 4 |
| `字字OOO字字` | 2 |
| `字O` | 1 |

### 修改的檔案與內容

| 檔案 | 內容 |
| --- | --- |
| `tools/mci-perm/unitSweep.mjs` | 新增 `splitMaskedName()`（純函式，有測試）：取**開頭沒被遮到的那一整段**當查詢關鍵字；掃出來的每一筆多帶 `searchName`／`rowText`；新增 `withSearchNames()` 幫舊名單補算；掃描成功時**也記一行結果表格的欄位標題** |
| `tools/mci-perm/grantFlow.mjs` | `locatePerson()` 分兩條路：一般名單維持「查到剛好 1 筆才動手」，掃來的名單改成「用姓氏查 → 認出顯示文字一樣的那一列 → 按那一列的設定」；新增 `clickRowByDisplayName()`（含翻頁）；`readResultNames()`／`goToNextPage()` 從 `unitSweep` 搬過來並匯出（`unitSweep` 本來就 import 這個檔，反過來會循環相依） |
| `tools/mci-perm/domFind.mjs` | `rowAction` 新增 `requireActionText`：只認文字對得上的元素 |
| `tools/mci-perm/config.mjs` | 新增 `SITE.flow.maskedNameChars`（半形 O、全形Ｏ、○、〇、●、＊、X…） |
| `tools/mci-perm/roster.mjs` | `RosterEntry` 補上 `unitValue`／`searchName`／`rowText` 的說明 |
| `tools/mci-perm/index.mjs` | 讀回舊名單時先過 `withSearchNames()` |
| 測試 | 新增 13 個（9 個純函式 + 4 個 DOM），共 103 個全過 |

### 為什麼改成「認那一列」而不是「查到剛好一筆」
用姓氏查一定會命中好幾個人，原本的「超過 1 筆就停手」會讓每一位都被跳過。
改成認列之後，查到幾筆都正常，`total` 只用來分辨「0 筆＝真的查無此人」。

**同一個單位裡有兩位遮蔽後同名時一律停手**（`requireUnique`）——
那種情況連人看畫面也分不出是哪一位。

### 一個差點踩到的坑
結果表格每一列前面有個**沒有文字的勾選框**，而 `rowAction` 原本的規則是
「沒有文字的元素（勾選框、下拉）只要在那一列就算候選」——它會排在「設定」前面被點到。
新增 `requireActionText` 只認文字對得上的元素，並補了一個測試釘住
（斷言那個勾選框跑完仍是沒勾的）。

### 順帶修掉的盲點
掃描原本**只有失敗才記結果表格的欄位標題**，所以這次成功掃完卻完全看不出
「姓名欄其實是遮蔽過的」。改成成功也記一行——系統改版時那是第一手線索。

### 舊名單不必重掃
2026-08-23 掃出來的 `開通大隊-名單.json` 只有 `name`（而且是遮蔽過的）。
`withSearchNames()` 在讀回來時補算 `searchName`／`rowText`
——這兩個欄位本來就是從 `name` 推出來的，不需要重新連線，省掉十分鐘重掃。

### 個資
進度檔與結果清單記的就是**遮蔽後的名字**（`許O軒`）。
那正是承辦人在系統畫面上看得到的東西，對得起來，也順便讓產出檔少一層個資。

### 實跑驗證（2026-08-24，`--unit=特搜大隊 --limit=3` 試跑）
**3/3 全部通過。** 三位分別以姓氏查到 2／3／4 筆——舊規則會全部判成
「查到不只一人」而跳過，新規則正確認出那一列、進到該員的權限畫面、
選好 MCI002 並停在確定之前。三位原本都是「請選擇權限」（目前沒有這個權限）。

順手補上一行紀錄：**認到的是哪一列、在第幾頁、共幾筆裡**。
查到好幾筆時，光看「查詢結果 N 筆」看不出程式挑了誰，而「有沒有點到對的人」
正是這個工具唯一會真的出事的地方。

### 已知限制
- 分頁按鈕的寫法仍未確認：實跑過的單位都在「收滿共 N 項」或第一頁就結束，
  沒有真的按到「下一頁」。
- 遮蔽後同名的情況尚未實際遇到（會停手回報「查到不只一人」，有測試釘著）。

---

## 2026-08-23　v1.28.0 開通大隊權限；大量傷患權限的捷徑收進同一個資料夾

### 問題描述
兩件事：

1. 新功能：**第一～第四救災救護大隊、特搜大隊，裡面的所有人權限都幫我開通**。
2. `捷徑\` 外層太亂，把「大傷權限」相關的 `.bat` 統一收進一個資料夾，
   但要確認換位置不會影響那些 `.bat` 的內容。

### 根本原因（為什麼不是拿現成的 grant 就好）
`grant` 要一份名單（貼上或 Excel），而使用者手上沒有那五個大隊的完整名冊。
這正是 v1.27.0 的 `clear-all` 已經解決過的問題：**逐一查每個單位、把人掃出來**。
差別只在挑哪些單位（只要那五個 vs 除了保留的以外全部）、以及對每個人做什麼
（開通 vs 取消）。

因此把 `clear-all` 的流程抽成共用的 `runUnitSweep(options, plan)`，
兩支各給一份 `plan`。續跑、`--unit`、`--limit`、確認、結果檔都只剩一份實作
——複製一份等於留兩套會慢慢走鐘的東西。

### 修改的檔案與內容

| 檔案 | 內容 |
| --- | --- |
| `tools/mci-perm/unitSweep.mjs` | 新增 `pickUnits()`（純函式，有測試）：**只挑**名稱含指定關鍵字的單位，並回報哪些關鍵字一個都沒命中；改吃共用的 `UNIT_SWEEP` 節奏設定 |
| `tools/mci-perm/index.mjs` | 新增 `grant-units` 指令；`runClearAll()` 改寫成共用的 `runUnitSweep()` ＋ `clearAllPlan()`／`grantUnitsPlan()` 兩份設定 |
| `tools/mci-perm/config.mjs` | 新增 `GRANT_UNITS.units()`（`.env` 的 `MCI_GRANT_UNITS`，預設那五個大隊）；掃描節奏抽成共用的 `UNIT_SWEEP` |
| `tools/mci-perm/progress.mjs` | `clearAllProgressFile()`／`clearAllRosterFile()` 改成吃 label 的 `sweepProgressFile(label)`／`sweepRosterFile(label)`（`全面取消`／`開通大隊` 各記一份） |
| `tools/mci-perm/unitSweep.test.mjs` | 新增 5 個 `pickUnits` 測試（含「一個關鍵字命中多個單位」「兩個關鍵字命中同一個單位只算一次」） |
| `捷徑/大量傷患權限/` | **新資料夾**。7 支 `.bat` ＋ `說明.txt` 全部收在這裡 |
| `tools/mci-perm/.env.example`、`README.md` | 補上 `MCI_GRANT_UNITS` 與「開通大隊權限」的用法；捷徑路徑同步 |
| `docs/TOOLS_SPEC.md` | 6.9.3 拆成 6.9.3.1（開通大隊）／6.9.3.2（全面取消）／6.9.3.3（共用機制）；6.14 捷徑表、6.15 模組職責、6.18 已知限制同步；版本行 v1.28.0 |

### 捷徑搬家：唯一會受影響的是那一行 `cd`
每支 `.bat` 第 2 行是 `cd /d "%~dp0.."`——**寫死的相對層數**，
從 `捷徑\` 移進 `捷徑\大量傷患權限\` 之後要改成 `..\..`，否則 `cd` 會停在 `捷徑\`，
後面所有 `tools\mci-perm\...`、`npm run` 全部找不到。

| 檔案 | 原本在哪 | 層數 |
| --- | --- | --- |
| `開通大量傷患系統權限-{試跑,正式執行}.bat` | `捷徑/` | `..` → **`..\..`** |
| `取消全部大量傷患權限-{試跑,正式執行}.bat` | `捷徑/` | `..` → **`..\..`** |
| `頁面探測.bat`（原 `大量傷患權限-頁面探測.bat`） | `捷徑/不常用/` | `..\..` → 不用改（層數沒變） |

其餘內容都是「`cd` 之後的相對路徑」，跟捷徑放哪裡無關，不必動。
拖曳 Excel 到捷徑上仍然可用（傳進來的是絕對路徑）。

實測：用 `cmd` 從新位置跑 `cd /d "%~dp0..\.."` 確認落在專案根目錄，
且 `.env`、`node_modules`、`package.json` 三個檢查全部通過。
7 支 `.bat` 都是**純 ASCII、CRLF、無裸 LF**；`說明.txt` 比照既有的加 UTF-8 BOM。

### 幾個刻意的設計

**任一大隊名稱找不到就整支停手。** 少開一個大隊是很難事後發現的錯——
畫面上一切正常，只是那個大隊沒開到。錯誤訊息會列出「哪幾個找到了、找到的是誰」
以及**下拉裡實際的全部單位**，照著改 `.env` 即可。

這與「某個單位掃不出來只跳過那個單位」不衝突：名稱對不上是**設定錯了**，
錯的範圍會擴及全部；某個單位當下查不出來是**暫時狀況**，只影響那一個。

**一個關鍵字命中好幾個單位時全部收下。** 大隊底下的分隊若寫成
「第一救災救護大隊○○分隊」，這樣才收得齊。反過來，兩個關鍵字命中同一個單位時
只算一次——不去重的話那個單位的人會被整批跑兩遍。

**進度檔按 label 分開。** `全面取消.jsonl` 與 `開通大隊.jsonl` 各記各的：
名單來源不同，混在一起會互相蓋掉，也看不出誰是誰。

### 測試
- `npm run tool:mci:test`：**90 個全過**（新增 5 個 `pickUnits` 測試）
- `npm run tool:duty:test`：20 個全過

### 已知限制
- **尚未實跑驗證**，有兩個未知數：結果表格的欄位標題／分頁寫法（v1.27.0 就有的），
  以及**單位下拉裡到底有沒有「大隊」這一層**——6.6 只記到「各科室＋各大隊分隊」。
  若下拉裡其實只有分隊，`第一救災救護大隊` 會找不到而**停手**，
  這時跑一次 `頁面探測.bat` 就會把 76 個單位的完整寫法記下來，
  再把要開通的分隊列進 `MCI_GRANT_UNITS` 即可。
- 第一次跑務必先用 `--unit=` 挑一個小單位試跑。

---

## 2026-08-23　v1.27.0 全面取消大量傷患權限（緊急救護科除外）；移除「還原昨天開通的權限」

### 問題描述
使用者兩件事一起提：

1. **`revoke`「還原昨天開通的權限」已經用完、弄不到了**，請整個刪掉。
2. 要一個新功能：**把所有人的大傷系統（MCI）權限都設定為沒有，緊急救護科除外**。

### 根本原因（為什麼不能沿用舊的 revoke）
舊的 `revoke` 名單來源是**開通時的進度檔**，只挑得出「這一批新開的是誰」。
新需求要動的是**全機關每一個人**，跟那份進度檔完全沒有關係——
而且系統根本沒有「列出全機關所有人」的畫面，名單得自己想辦法生出來。

作法是**逐一查每個單位**：把單位下拉的選項全部抄下來，一個一個選過去、
**姓名欄留空**按搜尋，再從結果表格讀「姓名」欄。掃完就得到一份跟使用者
自己貼進來一模一樣的名單，直接餵給既有的 `revokeAll()`，不另外寫一套取消流程。

### 修改的檔案與內容

| 檔案 | 內容 |
| --- | --- |
| `tools/mci-perm/unitSweep.mjs` | **新增**。`splitUnits()`（純函式，有測試）把單位分成「要清的／要留的／不是單位的」；`collectUnitRoster()` 查一個單位並翻頁收姓名；`sweepAllUnits()` 掃完全部並收集問題單位 |
| `tools/mci-perm/unitSweep.test.mjs` | **新增** 10 個測試，全部釘在「保留單位絕不能漏」這件事上 |
| `tools/mci-perm/index.mjs` | 移除 `revoke` 指令與 `runRevoke()`／`--progress`；新增 `clear-all` 指令與 `runClearAll()`（掃描 → 報真實人數 → 問 yes/no → 逐一取消）、`--rescan` |
| `tools/mci-perm/domFind.mjs` | 新增 `listOptions()`（讀下拉選項含 value）與 `readResultColumn()`（讀結果表格某一欄） |
| `tools/mci-perm/config.mjs` | 新增 `CLEAR_ALL.keepUnits()`（`.env` 的 `MCI_KEEP_UNITS`，預設緊急救護科）、`resultNameHeaders`／`nextPageTexts`／`unitPlaceholderTexts`／`TIMING.pageTurnTimeoutMs` |
| `tools/mci-perm/grantFlow.mjs` | `activePage`／`onSomeFrame`／`waitWhileLoading`／`submitSearch` 改為匯出（掃描沿用同一份實作，不複製）；查詢單位支援用下拉的 `value` 選 |
| `tools/mci-perm/progress.mjs` | 移除 `revokeProgressFileFor()`／`entriesWithOutcome()`；新增 `clearAllProgressFile()`、`clearAllRosterFile()` 與名單快取的存讀 |
| `tools/mci-perm/resultReport.mjs` | `summarize()` 改用 `SETTLED_OUTCOMES`（**順手修掉一個 bug**，見下）；結果檔新增「沒掃乾淨的 N 個單位」段落 |
| `tools/mci-perm/.env.example`、`README.md` | 補上 `MCI_KEEP_UNITS` 與「全部取消」的用法 |
| `捷徑/` | 刪除 `還原昨天開通的權限-{試跑,正式執行}.bat`；新增 `取消全部大量傷患權限-{試跑,正式執行}.bat` |
| `docs/TOOLS_SPEC.md` | 6.9.3 整節改寫成「全面取消」；6.14 指令、6.15 模組職責、6.18 已知限制同步；版本行 v1.27.0 |

### 順手修掉的 bug
`resultReport.summarize()` 的「算做完了」清單寫死成
`[已開通, 試跑通過, 本來就有了]`，**漏了取消的兩種結果**（`已取消`、`本來就沒有`）。
也就是說舊的 `revoke` 每跑一次，畫面上都會把**全部的人**列成「需要你自己到系統確認」。
現在改用 `grantFlow.SETTLED_OUTCOMES` 這一份唯一的定義，開通與取消不會再各有一套。

### 幾個刻意的設計

**保留單位根本不進名單。** 不是「進了名單再判斷要不要跳過」——不進名單就不可能被動到。
而且**保留單位一個都沒在下拉裡命中時直接停手**，連掃都不掃：
那幾乎一定是名稱寫錯，繼續跑就等於把本來要留的那個單位也一起清掉。
錯誤訊息會印出下拉裡實際的前 20 個單位讓人照抄。

**先掃完才問要不要動手。** 掃描階段完全不改系統，所以不必先確認；
掃完之後那句「即將把 N 位的勾選取消掉」是唯一一道確認，出現時 N 已經是真的。
反過來（先問再掃）問的是一個沒人知道大小的數字，等於沒問。

**「下一頁」要確認第一列的姓名真的變了。** 最後一頁的「下一頁」按鈕仍然點得下去、
畫面卻不會變。當成翻頁成功的話會重複讀同一頁，那個單位後面的人就整批漏掉。
另外，收滿系統寫的「共 N 項」就不再翻頁——否則每個單位都要為最後一次
無效的翻頁白等 6 秒，76 個單位就是快 8 分鐘。

**單位用下拉的 value 選，不用文字。** 顯示名稱相同的兩個單位會讓文字比對
判成「相符的不只一個」而卡住整個單位。

**`--unit=` 不會污染名單快取。** 那份快取代表「全機關的名單」，
用一個單位的掃描結果蓋掉之後，下次不加 `--rescan` 就會安靜地只跑那一個單位。
反過來，沿用舊名單時 `--unit` 也要再篩一次——舊名單是全機關的人，
不篩的話「只想先試一個單位」的指令會變成把全部的人都跑掉。

### 個資
`readResultColumn()` 是本專案**唯一會從資料列取出內容**的地方，而且只取**姓名**這一欄
——不先知道一個單位裡有誰，就無從逐一取消。取出的姓名只留在記憶體與
`out/` 底下的名單／結果檔（`.gitignore` 已排除 `tools/**/out/`），
寫進 log 前一律經過 `maskName`。

### 測試
- `npm run tool:mci:test`：**84 個全過**（新增 10 個單位分堆 + 5 個 DOM 測試）
- `npm run tool:duty:test`：20 個全過（值班監看只用 `grantAll`，不受影響）
- 新增的 DOM 測試釘住兩個誘餌：**查詢條件區不能被誤當成結果表格**
  （它的第一列剛好寫著「單位　姓名」）、**「下一頁」不能誤按到「上一頁」**

### 已知限制
- **尚未實跑驗證**：結果表格的欄位標題與分頁按鈕的寫法都還沒探測過，
  目前是照 DataTables 的常見寫法設定的。第一次跑務必先用
  `--unit=某個小單位` 試跑；讀不到姓名欄時，程式會把**當時看到的欄位標題**
  寫進紀錄，照那個改 `config.mjs` 的 `resultNameHeaders` 即可。
- 很慢：掃名單約十分鐘，之後每位 8～15 秒，全機關要跑好幾個小時（可中斷續跑）。
- 同單位有兩位同名時會回報「查到不只一人」並跳過，需自行到系統處理。

---

## 2026-08-23　v1.26.1 可攜版補到能跑線上解鎖工單（公務電腦裝不了 Node.js）

### 問題描述
使用者要在**公務電腦**上處理線上解鎖工單，但那台不允許安裝 Node.js。
可攜版打包（`scripts/make-portable.ps1`）雖然早在 v1.13.0 就做了，
但那是「線上工單」（v1.17）、「常駐監看」（v1.18）出現**之前**的東西，
打包出來的東西根本跑不了工單。

### 根本原因
三個各自獨立的缺口，任何一個都足以讓工單在可攜版上失敗：

1. **少了 `firebase` 套件**——打包清單只列 `playwright-core`／`pdfjs-dist`／`exceljs`／`xlsx`，
   而 `unlockQueue.mjs` 要 `firebase/app`、`firebase/auth`、`firebase/firestore`。
   一按下去就是找不到模組。
2. **沒有工單的啟動捷徑**——只產出「解鎖試跑」與「救護預警統計」兩支，
   沒有 `unlock-online`／`unlock-watch`／`unlock --execute`。
3. **拿不到 Firebase 專案設定**——`readQueueSettings()` 讀的是
   `PATHS.toolDir/../../.env`（＝專案根目錄）。可攜版**沒有專案根目錄**，
   那個相對路徑會指到隨身碟外面去，於是 `VITE_FIREBASE_*` 永遠是空的。

### 修改的檔案與內容

| 檔案 | 內容 |
| --- | --- |
| `scripts/make-portable.ps1` | 套件清單加 `firebase`；新增 `New-Launcher`（產捷徑，寫檔前**斷言純 ASCII**）與 `Write-BatchFile`（統一 CRLF）；新增 `Initialize-PortableEnv`（產 `.env`，**帳密留白**、只帶 `VITE_FIREBASE_*`、已存在就不覆寫、UTF-8 無 BOM）；產出 7 支捷徑（線上工單／自動監看／**監看試跑**／解鎖試跑／正式解鎖／預警統計／設定帳密）；步驟改 `[n/5]` |
| `tools/ems-report/unlockQueue.mjs` | Firebase 設定不全時的錯誤訊息**印出該補在哪個絕對路徑**，不再一律講「專案根目錄」（在可攜版上那句是錯的）；補上註解說明兩處都讀的原因 |
| `docs/TOOLS_SPEC.md` | 0.6 節改寫（捷徑表、`.env` 帶哪些鍵、ASCII＋CRLF 規則）；5.6／5.7 補可攜版指向；版本行 v1.26.1 |

### 為什麼 `VITE_FIREBASE_*` 可以帶、帳密不行
那四個值是**網頁前端本來就公開打包進 JS 的**，不是機密，少了它連不上雲端信箱。
`EMS_USERNAME`／`EMS_PASSWORD`／`EMS_WEB_*` 則一律留白，
維持 0.6 原本的保證：**隨身碟遺失時被拿走的只有程式碼**。

### 踩到的坑
- `[Parameter(Mandatory)][string[]]` 會**拒絕陣列裡的空字串**，
  而說明文字用空字串代表空一行 → 打包在最後一步炸掉。要補 `[AllowEmptyString()]`。
- `.env` 不能有 BOM：Node 的 `loadEnvFile` 會把 BOM 併進第一個鍵名，
  於是 `VITE_FIREBASE_API_KEY` 讀不到。改用 `UTF8Encoding($false)` 寫檔。
- here-string 產出的 `.bat` 換行會跟著 `.ps1` 自己的換行走。統一在寫檔時正規化成 CRLF，
  免得日後 `.ps1` 被存成 LF 就產出 cmd.exe 解析不可靠的批次檔。

### 實測（2026-08-23）
- 打包全程跑通，產出 311MB，6 支 `.bat` 全部 **CRLF、零非 ASCII 位元組**，`.env` 無 BOM
- 補上 `線上解鎖工單-監看試跑.bat`：換一台新電腦時要有辦法**先驗證登入／心跳／網路都通**
  而不動任何資料，原本只產正式版等於逼人拿真工單去試
- 用**可攜版自帶的 node**（v22.23.2）載入 `unlockQueue`／`session`／`report`／`xlsxNode`／`pdfText`
  全部成功 → `firebase`、`playwright-core`、`exceljs`、`xlsx`、`pdfjs-dist` 都解析得到
- `index.mjs unlock-online` 在設定未填時**立刻停下且不開瀏覽器**，訊息指向正確的絕對路徑
- `unlockQueue.test.mjs` 7/7 通過；全套 301 個測試 300 通過
  （`ekgSummary.test.mjs` 單獨跑 11/11 全過，合併跑時是 Node test runner 的 IPC 序列化偶發問題，非本次變更所致）

### 已知限制
- 本機這台**沒有專案根目錄的 `.env`**，因此打包時 `VITE_FIREBASE_*` 是空的並已明確警告。
  要跑線上工單，得先把那四個值補進可攜版的 `.env`（Firebase 主控台 → 專案設定 → 你的應用程式）。
- 可攜版仍**只涵蓋 `tools/ems-report`**；`mci-perm`（大量傷患權限）與 `duty-watch`（值班監看）
  尚未納入（見 7.7）。

---

## 2026-08-21　v1.26.0 新增撤銷：把「這次新開的」權限收回來

### 問題描述
前一晚批次開通了 1670 位（另有 197 位本來就有）。使用者要還原：
**本來有的留著，這次新開的全部取消**。

### 關鍵：怎麼分辨誰是「新開的」
靠開通時留下的**進度檔**。裡面 `已開通` 是這次新設的、`本來就有了` 是原本就有的。
名單本身分不出來，系統畫面上也看不出來——**只有進度檔知道**。
（所以那份檔案不能刪，它是唯一的憑據。）

### 修改的檔案與內容

| 檔案 | 內容 |
| --- | --- |
| `tools/mci-perm/grantFlow.mjs` | 新增 `revokeOne()`／`revokeAll()`；迴圈抽成共用的 `runBatch()`；新增結果「已取消」「本來就沒有」與 `SETTLED_OUTCOMES` |
| `tools/mci-perm/progress.mjs` | 新增 `revokeProgressFileFor()`（撤銷另記一份，不覆蓋開通紀錄）、`entriesWithOutcome()`；`isDone` 改用 `SETTLED_OUTCOMES` |
| `tools/mci-perm/index.mjs` | 新增 `revoke` 指令與 `--progress=`；正式執行前印出「要取消幾位／不會動到幾位」再問 yes/no |
| `tools/mci-perm/resultReport.mjs` | 結果檔標題與檔名依動作區分（開通／取消） |
| `捷徑/還原昨天開通的權限-試跑.bat`、`-正式執行.bat` | 兩個捷徑，純 ASCII |
| `tools/mci-perm/domFind.test.mjs` | 新增 4 個測試：取消勾選只動看得見的那個、**本來沒勾的不會被反而勾起來**、不會動到隔壁子系統 |
| `docs/TOOLS_SPEC.md` | 新增 6.9.3（v1.26.0） |

測試 69 個全過。

### 保護措施
- 名單只取 `已開通`，`本來就有了` 的**不可能被動到**
- **本來就沒勾的一律不碰**（回報「本來就沒有」）
- 撤銷進度另外記一份，不覆蓋開通紀錄
- 一樣回頭查證真的取消了才算成功
- 預設試跑（拿掉權限比開通更該小心）

### 實測
試跑確認名單挑選正確：**要取消 1670 位、不會動到 197 位**。

---

## 2026-08-21　v1.25.0 撐得起 1890 位的名單：進度檔續跑、進度顯示、問題列

### 問題描述
使用者要批次開通，實際名單是 **1890 位**（原檔 1959 列，去重後 1890）。
跑完約 **10 小時**，這個規模讓幾件事從「可有可無」變成「非有不可」。

### 修改的檔案與內容

| 檔案 | 內容 |
| --- | --- |
| `tools/mci-perm/progress.mjs` | 新檔。進度檔（JSON Lines，做完一位追加一行）、`splitByProgress`、`isDone`、`countByOutcome` |
| `tools/mci-perm/progress.test.mjs` | 新檔，10 個測試（含「斷電只壞最後一行時前面仍讀得回來」） |
| `tools/mci-perm/grantFlow.mjs` | `grantAll` 新增 `onProgress`／`ensureSignedIn` 回呼；每位印一行進度與**預估剩餘時間** |
| `tools/mci-perm/index.mjs` | 接上進度檔、新增 `--restart`；問題列改為只印前 10 筆 |
| `tools/mci-perm/resultReport.mjs` | 結果檔新增「名單裡跳過的 N 列」 |
| `tools/mci-perm/roster.mjs` | 抽出 `buildResult()`，貼上與 Excel 共用同一份判斷；Excel 改為直接給結構化資料 |
| `tools/duty-watch/dutyLoop.mjs` | 問題列同樣改為摘要 |
| `docs/TOOLS_SPEC.md` | 新增 6.9.2（v1.25.0） |

測試 65＋20 個全過。

### 幾個刻意的決定

**只有真的成功才算做完。** 查無此人、查到不只一人、失敗都會在下次重試——
那些多半是暫時狀況（掉線、名單打錯後修正），跳過會讓人默默漏掉權限。

**不是每位都檢查登入。** 使用者判斷「持續操作應該不會被踢」，因此只在
「剛失敗過」或每 20 位時確認一次——1890 位全查會多花十幾分鐘，
而真的掉線時下一位就會被抓到，進度也還在。

**進度檔不自動清。** 跑到一半的名單清掉就等於要重跑十小時；整份重做請用 `--restart`。

### 順手修掉的訊息錯誤

「有單位、沒姓名」的列被報成**「沒有單位」**，害人去改錯的欄位。
原因是 Excel 那條路把兩欄串成 `單位<tab>姓名` 再切開，尾端的分隔符被 `trim` 掉了。
現在兩條路都收**結構化資料**，訊息會直接寫「這一列有單位『圳頂分隊』但沒有姓名」。

---

## 2026-08-20　v1.24.1 批次名單：Excel 直接拖到捷徑上；貼上改由標題決定欄序

### 問題描述
使用者要批次開通，手上的 Excel 是**第一列標題、A 欄姓名、B 欄單位**，問「怎麼搞」。
讀檔本來就支援（欄位照標題找），但有兩個實務問題：

1. 用捷徑（雙擊 .bat）沒辦法指定檔案，得自己打指令
2. **改用貼上的話會整份顛倒**——貼上的內容沒有欄位名稱可查，程式固定假設
   「單位在前」，而使用者的 Excel 是姓名在前，於是單位變成人名，一個都查不到

### 修改的檔案與內容

| 檔案 | 內容 |
| --- | --- |
| `捷徑/開通大量傷患系統權限.bat`、`-正式執行.bat` | 支援**把 Excel 拖到捷徑上**（`%~1` 有值就當 `--file`），畫面說明同步更新 |
| `tools/mci-perm/roster.mjs` | 新增 `detectNameFirst()`：貼上時由**標題列**決定欄序；`HEADER_WORDS` 補上「部門」「機關」（這個系統的下拉就叫部門）；`parseRosterMatrix` 明確關掉欄序偵測（它產出的順序是固定的） |
| `tools/mci-perm/roster.test.mjs` | 新增 4 個測試（姓名在前／單位在前／沒有標題／標題寫「部門」） |
| `docs/TOOLS_SPEC.md` | 新增 6.9.1「名單怎麼給」，列出各種 Excel 格式讀不讀得到（v1.24.1） |

測試 55 個全過。

### 實測
用使用者描述的格式造了一個 Excel（第一列標題、A 欄姓名、B 欄單位），
讀出 3 位、欄位正確、行號對回 Excel 的實際列號。

---

## 2026-08-20　v1.24.0 修掉「回報了假的成功」：開通其實什麼都沒存

### 問題描述
值班監看跑第一筆真實開通，紀錄寫著「已開通…並按下確定」，
**但那位同仁的權限根本沒存進去**。使用者看畫面當場發現：
「只有把大量傷病患那一項選好，卻沒有按確定」。

### 根本原因：操作到看不見的那一組元素
這一頁同時藏著「新增使用者」與「編輯使用者」兩整組表單，
`#MCI`、`#MCIselect` 在頁面上**出現不只一次**，而 `querySelector` 只會給第一個
——正是隱藏的那一個。於是程式對著看不見的表單選 MCI002，按下去當然什麼都沒存。

對照的證據很清楚：修之前是「勾選框**本來就已勾選**」（讀到隱藏那組），
修之後是「勾選框**已勾起來**」（真的勾了畫面上那個）。
一個沒有權限的人不可能「本來就已勾選」——這句話本身就是線索。

### 一起查出來的另外兩個問題

**只憑「點了按鈕」就報成功。** 沒有任何回讀，點下去就宣告完成。
現在開通後會**回頭再查一次**，角色真的是 MCI002 才報「已開通」。

**筆數會讀到隱藏區塊／中間態，把人誤判成「查無此人」。**
「共 N 項」在表格重新載入時會先掉成 0，而整頁文字比對還會讀到隱藏表格的數字。
實際發生過：同樣條件前一次讀到 1 筆、後一次讀到「0 筆」而畫面上明明有資料。
現在只讀**畫面上看得到**的最內層元素，而且要**連續 1.2 秒不變**才採信。

> ⚠ 這一項代表**先前跑過的名單可能有人被誤判成查無此人而漏開**。
> 建議整份重跑——已經有權限的人會回報「本來就有了」，重跑是安全的。

### 走過的兩條錯路（記下來免得再走一次）

**以為是 Playwright 自動按掉確認視窗**（救護系統 2026-08-05 踩過同一個坑）。
不是——紀錄裡完全沒有確認視窗。但那段接手仍然留著，它本來就該做。

**以為漏按了「頁面下方的確認鍵」。** 使用者先說是「確認」，後來更正就是「確定」。
實測這一頁只有一顆送出鍵。`finalConfirmTexts` 留作其他版面的後備，找不到就跳過，
而且**不再因為「只按到一顆」就斷言失敗**——成敗一律以回讀查證為準。

### 修改的檔案與內容

| 檔案 | 內容 |
| --- | --- |
| `tools/mci-perm/domFind.mjs` | 新增 `readSubsystemDom`／`setVisibleCheckbox`（只認看得見的那一個，並回報同 id 出現幾次）；`selectOptionByText` 改為可見優先；`matchText` 只讀可見的最內層元素 |
| `tools/mci-perm/grantFlow.mjs` | 新增 `readStableCount`（筆數要連續不變才採信）、`pressConfirm`（接手原生確認視窗、依序按送出鍵）、`verifyGranted`（回讀查證）、`locatePerson`（開通與查證共用同一份查人邏輯）；送出的查詢條件會回讀寫進紀錄 |
| `tools/mci-perm/config.mjs` | `confirmTexts`／`finalConfirmTexts` 拆開並改為完全相符比對；新增 `countStableMs` |
| `tools/mci-perm/index.mjs` | 新增 `--no-verify`（預設回讀查證） |
| `tools/duty-watch/index.mjs` | 值班監看**一律**回讀查證（沒人盯著畫面） |
| `docs/TOOLS_SPEC.md` | 新增 6.16（假成功的完整經過）與 6.17（三道防線）；6.18 已知限制（v1.24.0） |

測試 51 個全過。

### 三道防線
1. 只碰畫面上看得到的元素
2. 按下能找到的送出鍵
3. **回頭再查一次**——它已經抓到過兩次假成功

### 實跑驗證
用修好的版本補做那一筆：`已開通｜…回頭查證：確實是「MCI002 縣市端使用者」`。

---

## 2026-08-19　v1.23.0 新增「值班監看」：一個視窗同時顧兩個系統

### 問題描述
使用者要求把一站通的常駐模式「跟原本救護系統的部分做一起」。
真正的痛點是**重複登入**——兩個系統都要打驗證碼，而 v1.22.1 已經確認
一站通「下次跑免登入」根本做不到（主畫面是登入後動態切換，重開網址一律回登入表單）。

既然如此，唯一能省的就是**不要關視窗**：早上各登入一次，之後靠心跳維持一整天。

### 修改的檔案與內容

| 檔案 | 內容 |
| --- | --- |
| `tools/duty-watch/config.mjs` | 新檔。輪詢 20 秒／心跳 5 分鐘／狀態回報 30 分鐘／等重登 5 分鐘 |
| `tools/duty-watch/dutyLoop.mjs` | 新檔。主迴圈、兩邊各自的登入狀態機、`foldBatches` 分批收名單 |
| `tools/duty-watch/dutyLoop.test.mjs` | 新檔。20 個測試，完全離線（不開瀏覽器、不連雲端、不等真實時間） |
| `tools/duty-watch/index.mjs` | 新檔。CLI、開兩邊視窗並登入、組裝 deps、訊號收尾 |
| `tools/ems-report/unlockWatch.mjs` | `processBatch` 與 `heartbeat` 改為匯出（供總管沿用，不複製） |
| `tools/ems-report/logger.mjs`、`tools/mci-perm/logger.mjs` | 兩份副本同步新增 `takeBufferedLines()` |
| `tools/mci-perm/grantFlow.mjs` | `backToMainMenu` 匯出（一站通的心跳要用） |
| `捷徑/值班監看.bat`、`捷徑/不常用/值班監看-試跑.bat` | 兩個捷徑，純 ASCII |
| `package.json` | 新增 `tool:duty`、`tool:duty:test` |
| `docs/TOOLS_SPEC.md` | 新增第 7 章（v1.23.0） |

### 幾個刻意的決定

**兩個瀏覽器視窗，不合併成一個。** 救護系統的登入流程天天在用、已實測過，
為了新功能去動它不划算；分開之後一邊掉線也不會干擾另一邊。

**兩邊完全獨立，並且有測試釘住。** 有一條測試專門驗：一站通掉線且沒人來登入時，
救護系統的解鎖工單仍然要處理完。解鎖是每天的工作，不能被新功能拖累。

**沿用而不複製。** `processBatch` 裡「掉線時把工單退回待處理、不可寫成失敗」
的判斷很細緻，不能有第二份，因此改為匯出給總管用。
代價是本專案第一次跨工具目錄 import，`duty-watch` 尚未納入可攜版打包
（被引用的兩個工具本身不受影響，仍可各自單獨打包）。

**名單改成「隨時貼、每輪來收」。** 監看不能停在 `prompt()` 等人輸入，
那會讓整個迴圈停擺。新增 `takeBufferedLines()` 非阻塞取行，
空白行代表這一批貼完了（與一次性流程手感一致）。

### 測試抓到的缺陷

**掉線期間貼進來的名單會直接去點系統。** 原本只在「已知掉線」時才檢查登入，
但掉線可能發生在上一次心跳**之後**。改成**每次動手之前都確認**——
已登入時這個檢查只讀畫面，很便宜。

### 還沒量到的

一站通的登入在心跳之下能撐多久（救護系統實測 6 小時 46 分）。
用 `捷徑\不常用\值班監看-試跑.bat` 放著跑一天就知道，掉線時畫面會寫撐了多久。

---

## 2026-08-18　v1.22.2 六個步驟全部驗證通過；新增「本來就有了」

### 問題描述
v1.22.1 之後只剩步驟 5（點「設定」）與步驟 6（選 MCI002）沒實跑到——
前兩次試走用的關鍵字（「蔡」「佑」）都命中多人，程式正確地停手，反而走不到後面。

### 驗證結果
改用**完整姓名**（緊急救護科 蘇翊瑄）試走，唯一命中，六步全通：

```
查詢結果：1 筆（依系統顯示的筆數）
角色：MCI002 縣市端使用者（MCIselect）
→ 試跑通過（未按確定）
```

順帶印證一件事：姓名欄是**關鍵字**比對，所以名單要寫完整姓名，
只寫一個字通常會命中好幾個人而被跳過。

### 由這次驗證補的兩條規則

**1. 「本來就有了」不要重做**
受測對象的 `#MCI` 勾選框本來就已勾選。因此改為**動手之前先讀現況**：
已勾選且角色就是 MCI002 → 直接回報「本來就有了」，不選、也不按確定
（少按一次就少一次出錯機會）。其餘情況會在說明裡寫出「原本是什麼」，
承辦人看得出誰是這次才開的、誰早就有了。

> 順序很重要：先讀現況再動手。反過來的話，選完就再也答不出
> 「這個人本來有沒有權限」——而那正是看名單時最想知道的事。

**2. 後備定位路徑不准點勾選框**
測試抓到的：權限那一列的**第一個可按元素其實是勾選框**，
後備路徑照原樣點下去會把已經勾好的權限**取消掉**。
新增 `skipToggles`，後備路徑只找下拉或按鈕。
第一次修還修錯位置（`actionTexts` 為空時會提前放行），由測試擋下來。

### 修改的檔案與內容

| 檔案 | 內容 |
| --- | --- |
| `tools/mci-perm/grantFlow.mjs` | 新增 `readSubsystemState()`；`chooseRole` 先讀現況再動手；後備路徑帶 `skipToggles` |
| `tools/mci-perm/domFind.mjs` | `rowAction` 新增 `skipToggles`（判斷要排在「沒指定文字就全收」之前） |
| `tools/mci-perm/resultReport.mjs` | 「本來就有了」歸類為已完成，不進「需要人工接手」 |
| `tools/mci-perm/domFind.test.mjs` | 權限假頁面改為真實結構（`#MCI`／`#MCIselect`）；新增 4 個測試 |
| `docs/TOOLS_SPEC.md` | 6.13 補上第 7 輪；新增 6.13.1；已知限制移除「步驟 5、6 未驗證」（v1.22.2） |

測試 51 個全過。

---

## 2026-08-18　v1.22.1 「開通大量傷患系統權限」首次實跑：連修六輪才走通

### 問題描述
v1.22.0 的六個步驟是**依使用者口述**寫的，沒碰過真實系統。當天實跑，
每一輪都卡在一個只有實跑才看得到的地方，連跑六輪才把步驟 1～4 走通。

目標系統確認為消防署「緊急醫療救護智能平臺 救急救難一站通」（`/SSO/`），
底下掛十幾個子系統，MCI 是其中之一。

### 根本原因與修法

| 輪次 | 卡在哪 | 根本原因 | 修法 |
| --- | --- | --- | --- |
| 1 | 讀不到網址 | 設定填進了 `tools/ems-report/.env`，本工具只讀自己目錄的 | 幫使用者把 `MCI_*` 搬到 `tools/mci-perm/.env` |
| 2 | 查詢頁三個欄位「沒有標籤」 | 標籤判讀只認得老式表格排版，這個系統不是 | `nearbyTextOf()` 補到七種版面寫法，並可用 placeholder／id 比對；到站判定改為「姓名欄**或**搜尋鈕」；等待 4 秒→25 秒 |
| 3 | 單位下拉 0 個選項 | 清單是進頁面後才由伺服器載入的 | 選之前先等選項數 > 1；探測也要等，否則記到空下拉 |
| 4 | 試走第二輪找不到「你好」 | **查詢頁上沒有使用者選單** | 一度改用網址直達查詢頁，**證實是死路**（GET 只得到空白頁，還回不去主畫面），改為「已在查詢頁就直接改條件」 |
| 5 | 剛登入的畫面被自己洗掉 | 「回主畫面」在點不到按鈕時會 `goto` 登入網址，而**主畫面是登入後動態切換出來的**，重新 GET 一律退回登入表單 | 「回主畫面」只點查詢頁的「回到選擇系統」，**永不 goto** |
| 6 | ✅ 步驟 1～4 全通 | — | 查「蔡」得 4 筆 → 如實停手不點 |

### 另外修掉的兩個判斷錯誤

**人數改讀系統寫的「共 N 項」**，不再數畫面上的「設定」按鈕——
一頁只顯示 10 筆，查到 26 人也只看得到 10 個按鈕，會誤判成 10。
數之前先等「載入中」消失，否則讀到的是上一次查詢的結果。

**權限區改用 id（`#MCIselect`、`#MCI`）**。探測發現這一頁的**子系統名稱與角色下拉
在版面上是錯開的**：`#ACSselect` 旁邊寫的是「MCI 大量傷病患救護管理系統」。
原本的文字定位會設到隔壁子系統去——這是整個工具唯一「會真的出事」的錯誤。
查詢區同理改用 id：這一頁藏著「新增」與「編輯」兩整組同名欄位。

### 使用者要求的兩項調整

**登入頁自動選縣市別「桃園市」**（可用 `.env` 的 `MCI_LOGIN_CITY` 改）。
那一欄沒有可靠標籤，改用「選項裡有桃園市的那個下拉」來認。

**驗證碼自動辨識：維持不做。** 使用者要求「直接幫我輸入、繞過就繞過」，
但 0.3 的規範明訂不做 OCR、不接第三方辨識服務，不因為換一個系統就放寬。

同時查明使用者的另一個抱怨屬實，而且原因比預期徹底：
**「下次跑免登入」在這個系統做不到**。存 cookie 隔 9 分鐘就失效；
改用固定的瀏覽器使用者資料夾（`launchPersistentContext`）仍然要重登。
原因是主畫面為登入後動態切換，重新開網址一律回登入表單，與 cookie 無關。
規格書已改為老實說明，不再宣稱能免登入。

### 修改的檔案與內容

| 檔案 | 內容 |
| --- | --- |
| `tools/mci-perm/domFind.mjs` | `nearbyTextOf` 補到七種版面寫法；`describeField` 帶出 id／name／placeholder；新增 `fieldMatchesLabel`、`selectOptionAnywhere`、`matchText`；`listSelects` 帶出 id |
| `tools/mci-perm/config.mjs` | 新增查詢區與權限區的 id、縣市別、「回到選擇系統」、筆數樣式、載入中字樣、`pageReadyTimeoutMs`；`SESSION_STATE` 改為固定資料夾 |
| `tools/mci-perm/session.mjs` | 改用 `launchPersistentContext`；登入時選縣市別；沿用判定改看「招呼語 vs 登入表單誰先出現」 |
| `tools/mci-perm/grantFlow.mjs` | 查詢與權限改用 id（保留文字定位當後備）；等單位清單載入；人數改讀「共 N 項」；勾選框只在沒勾時才勾；回查詢頁的路徑重寫 |
| `tools/mci-perm/probe.mjs` | 卡住時完整記錄當時畫面（網址、標題、每欄 id／placeholder）；等單位清單載入才記錄 |
| `tools/mci-perm/domFind.test.mjs` | 新增現代版面的假頁面與 7 個測試（含「現代版面下『帳號關鍵字』仍不會誤中『帳號』」） |
| `docs/TOOLS_SPEC.md` | 第 6 章依實跑全面改寫（v1.22.1） |

測試 47 個全過；既有 `tool:ems` 的 300 個不受影響。

### 還沒驗證的部分

**步驟 5（點「設定」）與步驟 6（選 MCI002）尚未實跑到。**
兩次試走用的關鍵字（「蔡」「佑」）都命中多人而正確停手了——
姓名欄是**關鍵字**比對，需要一個唯一命中的真實姓名才走得到後面。
第一次正式試跑就會驗到。

---

## 2026-08-18　v1.22.0 新增小工具「開通大量傷患系統權限」

### 問題描述
使用者要把「幫人開通 MCI 大量傷病患救護管理系統權限」這件重複的點擊工作自動化：
登入 → 右上角「OOO，你好」→ 帳號子系統權限 → 選單位＋填姓名（帳號關鍵字要空白）
→ 搜尋 → 對查到的那一位按「設定」→ 把 MCI 那一列設成「MCI002 縣市端使用者」→ 確定。

這是**另一個系統**：網址與帳號都跟既有的緊急救護管理系統（`emsdt.tyfd.gov.tw`）不同，
需要一份完全獨立的設定。名單一次一份，處理完要知道誰成功、誰要自己補做。

### 根本原因
不是缺陷修正，是新功能。設計上要解決的是一個限制：
**接手時沒有那個系統的存取權**，看不到任何一頁的原始碼。
因此所有定位都不能依賴 id，一律用「人在畫面上看得到的文字」，
並在每一步失敗時把「卡在哪一步、當時畫面上有什麼」寫下來，
讓第一次實跑就能把真實結構帶回來調整，不必請使用者抄畫面。

### 修改的檔案與內容

| 檔案 | 內容 |
| --- | --- |
| `tools/mci-perm/config.mjs` | 新檔。網址（由 `.env` 的 `MCI_ENTRY_URL` 提供）、登入欄位特徵、六個步驟要點的文字、逾時與保留天數 |
| `tools/mci-perm/domFind.mjs` | 新檔。以畫面文字定位：找欄位／填值／找可點元素／列內下拉／認登入表單，全部在瀏覽器端執行 |
| `tools/mci-perm/session.mjs` | 新檔。開瀏覽器、代填帳密、等本人輸入驗證碼、保存與沿用登入狀態（8 小時）、掉線時同視窗重登 |
| `tools/mci-perm/roster.mjs` | 新檔。名單解析（純函式）：多行貼上、Excel／CSV、去重、問題行 |
| `tools/mci-perm/grantFlow.mjs` | 新檔。六個步驟的實作與「看不懂就停手」的判斷；逐位收集結果 |
| `tools/mci-perm/resultReport.mjs` | 新檔。摘要、結果清單落檔、30 天後自動清舊檔 |
| `tools/mci-perm/probe.mjs` | 新檔。頁面結構探測（只看不動，不按任何確定鍵） |
| `tools/mci-perm/index.mjs` | 新檔。CLI（`grant`／`probe`）、互動貼名單、正式執行前的 yes/no 確認 |
| `tools/mci-perm/logger.mjs`、`xlsxNode.mjs` | 各自一份副本（不跨目錄 import，否則可攜版打包後相對路徑會失效）；logger 多了 `maskName`（`王○○`） |
| `tools/mci-perm/*.test.mjs` | 3 個測試檔共 40 個測試：名單解析 13、DOM 定位 22（真瀏覽器＋假頁面）、結果彙整 5 |
| `tools/mci-perm/.env.example`、`README.md` | 設定範本與使用說明 |
| `捷徑/開通大量傷患系統權限.bat`（試跑）、`-正式執行.bat`、`不常用/大量傷患權限-頁面探測.bat` | 三個捷徑，純 ASCII；`.env` 沒設定時直接告訴使用者要填什麼 |
| `捷徑/不常用/說明.txt` | 補上探測捷徑的用途 |
| `package.json` | 新增 `tool:mci`、`tool:mci:test` |
| `docs/TOOLS_SPEC.md` | 新增第 6 章（v1.22.0） |

新工具測試 40 個全過；既有 `tool:ems` 的 300 個測試不受影響，仍全數通過。

### 幾個刻意的決定

**做成獨立目錄而不是塞進 `tools/ems-report/`。** 那個工具叫「救護紀錄表查詢」，
`config.mjs` 已經 844 行；而這是另一個系統的另一件事。兩邊完全不共用程式碼
（`logger.mjs` 有兩份副本），換來的是各自可以單獨搬動與打包。

**網址放 `.env` 不放 `config.mjs`。** 這個系統的網址是接手時才會拿到的，
測試站／正式站也可能不同。沒填時在**開瀏覽器之前**就擋下來，訊息直接寫要去哪裡填。

**驗證碼仍然由本人輸入。** 使用者希望「程式直接幫忙輸入」，但 0.3 的規範明訂
不做 OCR、不接第三方辨識服務——那是繞過人家系統的防自動化機制，不因為換一個系統就放寬。
改用三件事達成「不用一直打」：一次登入跑完整份名單、登入狀態存 8 小時、
中途被踢掉時在同一個視窗重登（已做完的不必重來）。

**預設試跑。** 這個工具會改別人的權限，所以預設走完六步但不按「確定」，
要加 `--execute` 才真的動手，而且開始前會先印出「即將對 N 位設定 MCI002」問一次 yes/no。

**看不懂就停手。** 查到兩個人不點、單位同時符合兩個下拉選項不選（把候選印出來）。
幫錯的人開權限，比漏開嚴重得多。

### 已知限制

- 六個步驟是**依使用者口述寫的**，還沒在真實系統上跑過。第一次請先試跑或 `probe`；
  卡住時 `out/last-run.log` 會寫出卡在哪一步、當時畫面上有什麼。
- 尚未納入可攜版打包（`scripts/make-portable.ps1` 目前只打包 `tools/ems-report`）。

---

## 2026-08-13　v1.21.0 處置勾了 CPR 的案件（OHCA）排除在分母與分子之外

### 問題描述
接續 v1.20.0：`ekg-ohca` 診斷找出 2026-07 有 4 件掛在 12 導程底下、
但處置勾了 CPR 的案件（三民、平鎮、大有、龜山各 1）。
使用者看過龜山那件的時間後決定：**把這些都排除在分母跟分子之外**。

### 根本原因
不是程式缺陷。**OHCA 心電圖與 12 導程心電圖是兩回事**，
不該拿來算 12 導程的到院前傳輸率。先前沒有排除，是因為系統資料裡
這些案件的心電圖類型就填成 12 導程，從類型完全看不出來
（三種類型在系統裡互斥，重疊 0 件）——只有從**處置**才分得出來。

### 修改的檔案與內容

| 檔案 | 內容 |
| --- | --- |
| `tools/ems-report/ekgExclude.mjs` | 新檔。排除用的純函式：`temsisSetOf()`、`splitExcluded()`、`excludeOhcaCases()`，以及逐案判定表要寫的判定與依據字串 |
| `tools/ems-report/config.mjs` | `EKG.cprLabels`（從 `EKG.ohca` 移上來，正式流程也要用）、新增 `EKG.excludeCprCases: true` |
| `tools/ems-report/ekgScrape.mjs` | `locateCprCheckbox()` 從 `ekgOhca.mjs` 移過來共用；`exportEkgDatasets` 多跑一次 CPR 查詢並回傳該檔路徑 |
| `tools/ems-report/index.mjs` | 新增 `applyCprExclusion()`，在做任何統計**之前**就地把 CPR 案件從兩份匯出檔拿掉 |
| `tools/ems-report/ekgLedger.mjs` | `buildLedgerRows`／`writeLedger` 收 `excludedCases`，把排除的案件列在**最前面** |
| `tools/ems-report/ekgSummary.mjs` | 執行報告新增「已排除的案件」專章，結論那段也加一句說明 |
| `tools/ems-report/ekgExclude.test.mjs` | 新檔，10 個測試 |
| `ekgLedger.test.mjs`／`ekgSummary.test.mjs` | 各加測試，釘住「排除的要看得見」 |

測試 296 個全數通過。

### 實跑發現：申訴表會把排除的案件又加回來（已修）

2026-08-12 實跑 2026-07，排除生效（分母 326→322、分子 276→274、84.7%→85.1%），
但暴露一個**比不排除還糟**的問題：平鎮 7/19 與龍岡 7/17 這兩件剛好在申訴表上。

案件被排除 → 不在分母清單裡 → 申訴比對找不到 → 判成「新增案件」→
**分母 +1、分子 +1、有處置未勾選清冊 +1**，還被算進分子。排除等於白做。

修法：`matchAppeals` 多收一份「已排除案件」清單，比對不到分母時先看是不是排除的，
是的話結果標成 `已排除`，三項調整一件都不動，並在終端機講明白
（分隊填了表卻沒補回去，不說他們會不知道為什麼成績沒動）。

> ⚠ 排除清單必須用**原始資料列**建，帶著發生地點與時間——
> 龍岡那件的申訴 TEMSIS 只有 17 碼，只能靠「分隊＋地點＋時間」配對。

另外實跑證實**整月 CPR 案件有 173 件，與分母的交集是 5 件不是 4 件**。
多出來的龍岡 7/17 只勾了 EKG檢查、沒有 12 導程，
`ekg-ohca` 診斷當初只查「12導程＋CPR」所以看不到它——這正是正式流程
不加心電圖條件的理由。

### 三個一定要講的設計決定

**一、CPR 查詢刻意不加心電圖條件。**
分母是聯集，CPR 案件可能從「勾EKG檢查」那一邊進來，
只查「12導程＋CPR」會漏掉那些。撈全月 CPR 再與分母取交集才排得乾淨。

**二、排除在最前面就地做完。**
`applyCprExclusion()` 直接改寫 `table.rows`，後面每一段自動一致。
不這樣做要在十幾個地方各記得過濾一次，漏掉任何一處就會產出
「分母排除了、分子沒排除」這種對不起來的報表。

**三、排除掉的案件不可以默默消失。**
終端機、執行報告、逐案判定表三個地方都看得到；逐案判定表上判定寫
「排除：處置勾CPR」、計入分子「否」。因此**逐案判定表的列數會多於分母**，
差額就是排除的件數——這是刻意的，分隊來對數字時第一個要找的就是這些。

---

## 2026-08-12　v1.20.0 新增 `ekg-ohca`：查明「OHCA 被當成 12 導程」有多少件

### 問題描述
使用者回報：三民 7/12 那件（先前判定不出來的那件）**其實是 OHCA 心電圖，不是 12 導程**。

第一個要釐清的是「是不是我們查詢條件下錯了」。查執行紀錄，結論是**沒有**：

```
心電圖下拉＝#_selEKG（選項文字完全相符：「12導程心電圖」，value=1，
旁邊寫著「全部心電圖 12導程心電圖 到院前OHCA心電圖 到院後OH…」）
...
心電圖＝12導程心電圖（已確認）
```

系統本來就把 OHCA 與 12 導程分成不同選項，程式選的是 12 導程那個
（選項文字完全相符），套用後還有回讀驗證。再看那件的上傳清單，
2 列的「檔案類型」欄也含「12導程」。

**也就是說，那件在系統資料裡就掛在 12 導程底下，問題出在來源資料而非本工具。**

於是問題變成：這種誤標到底有多少件？使用者指示「可以用 OHCA 條件對撞一次，
也有可能要直接看救護紀錄表，我不確定」——所以兩條路都做，互相印證。

### 根本原因
不是程式缺陷，是**來源資料的分類錯誤**（分隊填寫或 ZOLL 自動上傳時標成 12 導程）。
本次新增的是**查明範圍的工具**，不是修正。

### 修改的檔案與內容

| 檔案 | 內容 |
| --- | --- |
| `tools/ems-report/ekgOhca.mjs` | 新檔。`ekg-ohca` 的完整流程：解析心電圖下拉的三個選項值 → 各查一次並匯出 → 比對 TEMSIS 重疊 → 抓指定案件的救護紀錄表數字樣 → 寫出內部診斷檔 |
| `tools/ems-report/config.mjs` | `EKG` 新增 `ohca` 區塊：兩個 OHCA 選項的候選文字、救護紀錄表的候選字樣清單 |
| `tools/ems-report/index.mjs` | 指令表加入 `ekg-ohca`，接上 `diagnoseOhca()` |
| `tools/ems-report/ekgOhca.test.mjs` | 新檔，9 個測試：重疊比對的邊界（空 TEMSIS、前後空白、互斥）、字樣計數只回傳次數不帶出前後文 |

測試 280 個全數通過。

### 設計上兩個一定要講的地方

**一、三個選項必須來自同一個下拉，不同就中止。**
不同代表畫面上不只一個心電圖欄位，那三次查詢就不是同一個維度的比較，
對撞出來的結論會是錯的——寧可停下來讓人看畫面。

**二、`EKG.ohca.sheetMarkers` 是待驗證的猜測，不可以直接當判定依據。**
救護紀錄表是**表單**，上面印著所有欄位的標籤，「OHCA」三個字很可能每一張都有。
因此這支一定要**同時抓一件對照案件**（同分隊、判定正常的那種）比次數，
確認哪個字樣真的有鑑別力之後，才有資格把規則寫死。

### 個資
比 `ekg-diag` 更嚴：匯出檔讀進記憶體後立刻刪；紀錄表全文只在記憶體裡數次數，
不落檔、不印內容；畫面只印**欄位標籤**（表單結構）與**命中次數**，
不印任何欄位的值；TEMSIS 一律只印末 4 碼。

### 實跑結果（2026-08-12）

**一、類型對撞：三種類型在系統裡互斥。**
12導程 284 件、到院前OHCA 18 件、到院後OHCA 18 件，與 12 導程的重疊都是 **0**。
所以誤標不會從類型看出來。（兩個 OHCA 彼此重疊 17 件，屬正常——同一件可能兩種都有。）

**二、數紀錄表字樣完全沒有鑑別力**——這一點被實跑推翻了。
三民那件（實際 OHCA）與同分隊對照案件：電擊 4:4、CPR 3:3、心肺功能停止 3:3、
去顫 1:1，只有 OHCA 差 2:1。因為那些字全是表單上**印好的欄位標籤**。
改讀欄位值後也只有 `檢傷分級` 有差（第1級 vs 第3級），仍不足以單獨判定。

**三、使用者給了真正可靠的規則：處置項目勾了 CPR ＝ OHCA 案件。**
CPR 與 EKG檢查同在「急救處置」區塊，是個勾選框，一次查詢就撈得出整批。

實跑 `12導程 ＋ 處置勾CPR`＝**4 件**（占 284 件的 1.4%）：

| 分隊 | 案件日期 | 目前判定 | 計入分子 |
|---|---|---|---|
| 龜山分隊 | 07/10 21:47:22 | 到院前 | **是** |
| 三民分隊 | 07/12 15:38:39 | 無法判定 | 否 |
| 平鎮分隊 | 07/19 12:13:17 | 到院後 | 否 |
| 大有分隊 | 07/23 18:06:19 | 到院後 | 否 |

使用者原本回報的三民那件正在其中，規則對得上。

### 追加的修改

| 檔案 | 內容 |
| --- | --- |
| `tools/ems-report/config.mjs` | `EKG.ohca` 增加 `cprLabels`（CPR 勾選框字樣）、`sheetValueLabels`／`sheetValueMaxLength`（要讀值的欄位） |
| `tools/ems-report/ekgScrape.mjs` | `queryAndExport` 支援 `extraCheckboxes`；心電圖的畫面訊息改用**這次真正選的**類型名稱 |
| `tools/ems-report/ekgOhca.mjs` | 新增 `locateCprCheckbox()`、`readOhcaFields()`；加跑「12導程＋CPR」查詢並列出逐案清單；加「兩個 OHCA 選項是否為同一批」的檢查 |

**修掉一個會讓人不敢信任結果的訊息**：`queryAndExport` 的心電圖訊息寫死
`fields.twelveLeadText`，於是查 OHCA 時畫面照樣印「心電圖＝12導程心電圖（已確認）」。
值其實是對的（件數 284／18／18 明顯不同），但訊息看起來像三次查同一個條件。

### 目前狀態
七月報表**未做任何調整**。仍是分母 326、分子 276、84.7%，三民 1/4。
這支只負責「找出來」，要不要把這 4 件從分母扣掉是使用者的決定。

---

## 2026-08-11　v1.19.5 沒填的到院時間被當成 1912 年，害案件永遠判成「到院後」

### 問題描述
使用者以三民分隊的身分來對數字：「我的四件是什麼? 為什麼我的執行率只有 25%」。
另外回報「你輸出的清冊，標題的地方文字還是有被卡到」。

查下來三民 7 月的 4 件是：

| 案件日期 | 勾EKG檢查 | 有12導程 | 判定 | 計入分子 |
| --- | --- | --- | --- | --- |
| 07/05 07:04:54 | 是 | 否 | 沒有 12 導程，無從查核 | 否 |
| 07/12 15:38:39 | 否 | 是 | **到院後（誤判）** | 否 |
| 07/21 19:05:00 | 是 | 否 | 沒有 12 導程，無從查核 | 否 |
| 07/12 11:40:59 | 是 | 是 | 到院前 | 是 |

第 1、3 件是真實情形（分母取聯集，勾了處置但系統裡沒有心電圖，就無從算進分子）。
**第 2 件是程式誤判。**

### 根本原因

**（一）`0001/01/01 00:00:00` 被當成一個合法時間**

系統的到院時間欄沒填時，匯出檔寫的不是空白，而是 .NET 的 `DateTime.MinValue`。
它完全符合日期樣式，年份 `0001` 又落在民國年判定範圍（≤ 300）內，
於是被 `normalizeYear` 加上 1911 換成 **1912 年**。結果「上傳 16:14 晚於到院 1912 年」
永遠成立，整件判成到院後。

更糟的是它**擋掉了後續的取值路線**：`verifyOneCase` 本來會依序試
「匯出檔的欄 → 查詢結果那一列 → 救護紀錄表 PDF」，但第一步就「成功」了，
後面兩個真正有到院時間的來源根本沒去查。

全七月只有這一件踩到，卻足以讓一個分隊從 50% 掉到 25%。

**（二）合併大標的寬度每次都剛好差一點點**

`widenToFitTitle` 把欄寬補到「理論需求值」為止，總寬因此**永遠等於**需求值；
而大標一律是**粗體**，比一般字寬約一成，字寬公式沒把它算進去。
兩個低估疊起來，實際字型只要多佔半格就露出合併範圍——合併儲存格放不下不會
溢出到隔壁，是直接被切掉。實測 `2026-07　有EKG處置無12導程清冊` 的理論需求
與實際總寬同為 42，正好卡在邊界；`有處置未勾選清冊` 那份也是 35 對 35。

**（三）心電圖報表的標題兩段文字黏在一起**

`buildTitle` 把期間與後綴直接相接，而心電圖那份的後綴以數字開頭，
結果是 `本局7/1-7/3112導程心電圖到院前傳輸率`——`7/31` 和 `12導程` 糊成一團。

### 修改的檔案與內容

| 檔案 | 內容 |
| --- | --- |
| `tools/ems-report/timeParse.mjs` | 新增 `EARLIEST_PLAUSIBLE_YEAR = 2000` 與 `isPlausibleYear()`；三種樣式（完整／月日／時分）解析出的年份低於它一律回 `null` |
| `tools/ems-report/config.mjs` | `REPORT_FORMAT` 新增 `titleWidthFactor: 1.15`（粗體 ＋ 字型誤差的餘裕） |
| `tools/ems-report/sheetLayout.mjs` | 新增 `titleWidthFor()`（粗體大標的需求寬度），`widenToFitTitle` 改用它 |
| `tools/ems-report/report.mjs` | `buildTitle` 在後綴以數字開頭時補一個半形空格 |
| `tools/ems-report/timeParse.test.mjs` | 新增 2 個測試：空值哨兵不解析成時間、它當到院時間時要判「無法判定」 |
| `tools/ems-report/sheetLayout.test.mjs` | 新增 1 個測試：大標需求寬度必須**大於**一般字寬公式的值（不可剛好相等） |
| `tools/ems-report/report.test.mjs` | 心電圖標題的期望值改為 `本局6/1-6/30 12導程心電圖到院前傳輸率` |

測試 271 個全數通過。

### 影響（已重跑 `ekg --month=2026-07` 驗證）
三民 7/12 那件重查後判為**無法判定**，理由「讀不到到院時間」——
三個來源（匯出檔、查詢結果那一列、救護紀錄表 PDF）**都沒有**到院時間，
不是程式抓不到，是系統裡真的沒填。

因此全局數字不變（分母 326、分子 276、84.7%），三民仍是 1/4 = 25%；
變的是**這一件從一個錯的結論改成誠實的「不知道」**，並列進待人工確認清單
（`到院後 17 → 16 件`、`判定不出來 0 → 1 件`）。使用者核對後若確認是到院前傳出，
填進申訴表即可補回分子。

這正是設計意圖：**看不懂就說看不懂，不要猜**。舊版把「沒填」猜成 1912 年，
猜出來的結論還剛好是對分隊不利的那一邊。

---

## 2026-08-11　v1.19.4 申訴的三項調整要全部列出來，措辭也不能誤導

### 問題描述
使用者看完執行報告問：龍岡 7/06 那件「他的處理方式看起來好像只有分母分子各加一而已?」
——他要的是分母、分子、**有處置未勾選清冊**三項都 +1。

實際檔案裡三項都做到了（清冊合計 83→84、龍岡 1→2、逐案清單有那一列），
是**報告沒把第三項寫出來**，讓人以為程式漏做。

另外他回報「我看他也是讀的到的」——那是被錯誤措辭誤導：
程式寫「**系統查詢結果裡沒有這一件**」，他回系統一查當然找得到。
真正的意思是「不在本次那兩份查詢結果裡」（既沒勾 EKG 處置、也沒上傳心電圖，
所以兩次查詢都撈不到），案件本身當然在系統裡。

### 根本原因
1. `writeRunSummary()` 與 `applyAppealSheet()` 只報 `numerator` 與 `denominator`，
   漏掉 `missingProcedure`——三個調整只講兩個。
2. 「新增案件」的 `reason` 把「不在查詢結果裡」寫成「系統查詢結果裡沒有」，
   讀起來像是「系統裡沒這件案子」。

### 修改內容
- `tools/ems-report/ekgSummary.mjs`：申訴那一段改成**三項並列的表格**
  （分子／分母／有處置未勾選清冊），不再是一句話帶過兩項
- `tools/ems-report/ekgAppeal.mjs`
  - 「新增案件」的說明改為「**不在本次兩份查詢結果裡**（既沒勾 EKG 處置、
    也沒上傳心電圖），分母與分子各補 1 件，**並列入有處置未勾選清冊**」
  - 終端機補印「有處置未勾選清冊補列：…」
- `tools/ems-report/ekgSummary.test.mjs`：新增一項，釘住三項都要出現在報告裡

### 驗證
`node --test "tools/ems-report/*.test.mjs"` → **268 項全過**。
重跑 2026-07（進度已保留，約 3 分鐘）確認報告三項齊全、數字不變。

---

## 2026-08-10　v1.19.3 「讀不到指派案號」其實是抓到還在載入的空殼頁

### 問題描述
7 月重跑後剩 1 件判不出來：蘆竹分隊某件回報「紀錄表上讀不到指派案號」。
使用者回覆：**「救護紀錄表格式都一樣的，我不懂為什麼會讀不到」**——他是對的。

### 根本原因
比對同一輪的日誌就看得出來：

| | 那一件 | 其他 283 件 |
| --- | --- | --- |
| 來源 | `html／另開視窗的網頁` | `pdf／以同一登入狀態取回 PDF` |
| 字元數 | **10** | 2412 ~ 2746 |

`openRecordSheet()` 的判斷是 `if (text.trim()) return {...}`——**有任何一個字就算讀到了**。
新視窗還在載入時只有 10 個字元的空殼，於是被當成紀錄表收下，真正的 PDF 隨後才到卻沒人要了。
後果是每個欄位都讀不到，而錯誤訊息寫成「讀不到指派案號」，把人引去懷疑那張表的格式。

順帶查出兩個讓「小調整」代價變成一小時的設計：
- 進度檔跑完就刪，補一筆申訴或修好一個問題都得整月重跑
- 續跑時**連「無法判定」一起跳過**，等於把一次暫時性失敗永久固定，程式修好也救不回

### 修改內容
- `tools/ems-report/recordSheet.mjs`：網頁版紀錄表要**至少 `UNLOCK.minSheetTextLength`（200）個字元**
  才算數，不夠就繼續等，讓 PDF 那條路還有機會；等待期間會把目前字元數印出來
- `tools/ems-report/config.mjs`：新增 `UNLOCK.minSheetTextLength`（283 件正常的都在 2400 以上，
  取 200 只擋明顯的空殼）
- `tools/ems-report/ekgVerify.mjs`
  - 進度檔搬到 `out/internal/心電圖查核進度-{YYYY-MM}.json`，**不再跟匯出檔一起刪**。
    逐案判定表本來就留著同樣的 TEMSIS 與時間，刪這一份並沒有多保護到什麼
  - 續跑只跳過**有結論**的（到院前／到院後）；**「無法判定」會重新查一遍**
- `tools/ems-report/retention.mjs`：保留期限一併涵蓋 `.json`
- `tools/ems-report/index.mjs`：不再把進度檔當成原始明細刪除

### 驗證
`node --test "tools/ems-report/*.test.mjs"` → **267 項全過**。

實跑（2026-07，自逐案判定表還原進度後只重查 1 件，不到 5 分鐘）：

| | 修正前 | 修正後 |
| --- | --- | --- |
| 那一件讀到 | `html`／10 字元 | `pdf`／2620 字元 |
| 判定 | 無法判定 | **到院前傳出** |
| 全月判不出來 | 1 件 | **0 件** |
| 分子／分母 | 275／326（84.4%） | **276／326（84.7%）** |

---

## 2026-08-10　v1.19.2 只填日期的申訴不再被丟掉；產出檔只留三個月

### 問題描述
1. 申訴表第 30 列（`2026/07/19`，只有日期沒有時間）**整列被丟掉**。
   使用者指正：那一列的 TEMSIS 是好的 22 碼，光靠 TEMSIS 就認得出是哪一件，
   不該因為沒填時間就整列不處理。
2. 使用者要求：月報至少保留三個月，更舊的掃到就刪。

### 根本原因
1. `parseDateTime()` 對「只有日期」一律回傳 null——那支是設計來讀**系統畫面**的，
   那邊的時間一定帶時分。人工填寫的表單套同一套標準太嚴。
2. 產出檔從來沒有清理機制，`out/report/` 會一路累積。

### 修改內容
- `tools/ems-report/ekgAppeal.mjs`
  - 新增 `parseAppealDate()`：先試完整日期時間，失敗改用 `parseSheetDate()` 只認日期
    （連民國年都接得住），時間當成當天 00:00，並記下 `hasTime: false`
  - `matchByPlaceAndTime()`：`hasTime` 為 false 時，後備比對改成比**同一天**。
    仍照 10 分鐘容差比的話，會拿當天 00:00 去比，等於這條後備路線直接斷掉
- 新增 `tools/ems-report/retention.mjs`
  - `selectExpiredFiles()`（純函式）：只留最近 `REPORT_RETENTION_MONTHS`（3）個月份
  - 保留範圍依**檔名裡最新的月份**往回算，不是依今天——補跑舊月份時
    不該把比它新的檔案掃掉
  - **只刪檔名結尾是 `-YYYY-MM` 的產出檔**，使用者自己放的檔案認不出月份，一個都不碰
  - 刪不掉（多半被 Excel 開著）只警告不中斷：報表都已經產好了
- `tools/ems-report/config.mjs`：新增 `REPORT_RETENTION_MONTHS`
- `tools/ems-report/index.mjs`：`run`／`ekg`／`monthly` 跑完後清理舊月份
- 新增 `retention.test.mjs`（5 項）、`ekgAppeal.test.mjs` 補 3 項

### 驗證
`node --test "tools/ems-report/*.test.mjs"` → **266 項全過，連跑三次結果一致**。
以真實申訴表乾跑：2026-07 由 8 件變 **9 件**（第 30 列不再被丟掉），日期看不懂 0 列。

---

## 2026-08-10　v1.19.1 修好「查不到案件」誤判，新增執行報告

### 問題描述
1. 7 月重跑後有 **4 件**被判成「這個 TEMSIS 在查詢期間內查不到案件（可能已被修改或刪除）」，
   使用者回系統一查**四件全都在**。
2. 使用者要求跑完直接給一份簡短的檔案，講清楚產出狀況與待確認事項，
   不要他自己翻幾百行終端機紀錄。

### 根本原因
1. 待查核的 TEMSIS 全部來自**同一次匯出檔**，系統裡一定有那些案件，查不到幾乎都是
   查詢頁還沒換完就被送出、條件被洗掉。但 `verifyOneCase()` 是 **`return` 而不是 `throw`**，
   於是 `verifyWithRetry()` 完全不會重試，暫時性失敗變成永久結論；
   而那句「可能已被修改或刪除」還把人引去查「案件是不是被刪了」，方向完全錯。
   同一件上一輪判不出來、這一輪卻過了，正是暫時性失敗的證據。
2. 產出只有 Excel，沒有一份「這次跑得怎麼樣」的摘要。

### 修改內容
- `tools/ems-report/ekgVerify.mjs`：查不到案件改為 **`throw`**，交給既有的重試機制跑 3 次；
  檔頭與 `verifyWithRetry()` 的註解同步說明「這種失敗要重試」的理由
- 新增 `tools/ems-report/ekgSummary.mjs`：跑完寫出
  **`out/internal/心電圖執行報告-{YYYY-MM}.md`**
  - 順序是「結果數字 → **要你確認的事** → 申訴明細 → 判不出來的案件 → 產出檔案」
  - 待確認事項一律寫成「發生什麼事 → 你要做什麼」，並指出申訴表**第幾列**要修
  - 沒事要確認時直接寫「沒有」，不留空標題
  - TEMSIS 只寫末 4 碼（要逐案核對請開逐案判定表）
- `tools/ems-report/ekgAppeal.mjs`：`applyAppealSheet()` 一併回傳 `skipped`，報告才講得出哪幾列要修
- `tools/ems-report/index.mjs`：產出檔案清單改成先收集再一次印，並把它交給執行報告
- 新增 `ekgSummary.test.mjs`（8 項）

### 踩到的坑
測試會**間歇性整檔失敗**（`Unable to deserialize cloned data`），而且每次跑出來的
測試總數都不一樣。原因是 `node --test` 用子行程的 stdout 傳結果，
而 `writeRunSummary()` 印的紀錄會把那個通道弄亂。
比照 `loggerLive.test.mjs` 的作法，測試中把 `console.log` 靜音後解決。

### 驗證
`node --test "tools/ems-report/*.test.mjs"` → **258 項全過，連跑四次結果一致**。

---

## 2026-08-10　v1.19.0 分隊申訴表：把非個人因素沒能上傳的案件補回分子

### 問題描述
同仁可能因為**種種非個人因素**沒能順利上傳心電圖、或變成到院後才上傳。
使用者要求：只要他們把案件填進申訴表（到院前預警那份 Google 試算表的**第二個分頁**），
那一件就要算成「有在到院前傳」。

### 修改內容
- 新增 `tools/ems-report/ekgAppeal.mjs`（純函式為主，可單獨測試）
  - 讀 `.env` 的 `EMS_EKG_ADJUST_SHEET_URL`（gid 自網址抓）；**沒設定就整段略過**，不影響報表
  - **第一列是範例固定跳過**、只處理案件日期在查詢期間內的列
  - 比對順序：**TEMSIS（22 碼）→ 分隊＋發生地點＋時間相差 10 分鐘內**
  - 調整規則：找得到且已計入分子 → **不重複加**；找得到未計入 → 分子 +1；
    找不到 → 分母、分子、有處置未勾選各 +1
  - **TEMSIS 長度不對時絕不當成「查無此案」**：實測 30 筆有 4 筆是 17 碼，
    當成查無此案會讓分母分子平白各加 4 件，而它們多半只是打錯
  - 後備比對**配對到兩件以上時不選**，回報讓人自己看
  - 分隊由救護車編號推出（`平鎮91` → `平鎮分隊`）——那張表沒有分隊欄；
    推不出來的不猜，列出試算表列號請人補
- `normalizeSheetDateTime()`：接住人手填的時間寫法
  - **實測 30 列裡有 5 列因此被丟掉，其中一列還在查詢月份內**——申訴被默默漏掉，
    分隊卻以為填了就會算
  - `2026/07/08 0620`（4 碼沒冒號）、`2026/6/6 上午 7:03:00`（中文半日制）
  - 仍解析不出來的**列出試算表列號**請人回去修
- `tools/ems-report/config.mjs`
  - 新增 `EKG.appeal`（欄名候選、TEMSIS 長度、時間容差 10 分鐘、範例列數）
  - 新增 `PATHS.internalDir`（`out/internal/`）
- `tools/ems-report/ekgLedger.mjs`
  - 抽出 `buildDenominatorCases()`：逐案判定表與申訴比對共用同一份「分母是哪些案件」的定義
  - 逐案判定表改落 **`out/internal/`**（使用者 2026-08-10 要求）：
    `out/report/` 是要發給分隊的，這份含全局每一件的判定，不能給分隊看
  - 有申訴時多一個 **`申訴處理`** 分頁；**發生地點不寫進去**（只用來比對）
- `tools/ems-report/index.mjs`：`runEkgFlow()` 改為「查核 → 申訴 → 清冊 → 報表」的順序；
  新增 `mergeCounts()`（回傳新 Map，不就地改動 `union.counts`）
  - **查核不完整時不套用申訴**：那時多數案件還沒有查核結果，
    會把「還沒查」誤當成「查了沒過」而全部補進分子，數字會憑空變好看
- `tools/ems-report/ekgLists.mjs`：清冊可接受申訴補進來的案件（`appealRows`）
- 新增 `ekgAppeal.test.mjs`（18 項）、`ekgLedger.test.mjs` 補 2 項
- `docs/TOOLS_SPEC.md` 新增 3.14、改寫 3.7／3.7.1（升至 v1.19.0）

### 驗證
`node --test "tools/ems-report/*.test.mjs"` → 250 項全過。
以真實申訴表乾跑：欄位判定正確，2026-07 由 7 件變 **8 件**（修好時間寫法後不再漏）。

---

## 2026-08-10　v1.18.8 跑完月報表就留下「每一件算在哪」

### 問題描述
使用者要求：跑月報表時把每個案件的判定都留下來，之後有人來查直接看檔案，不必重跑。

在這之前三種紀錄沒有一種答得出「這一件算在哪」：
- 進度檔 `out/raw/{月份}-ekg-verify-progress.json`：有全部結果，但**跑完就刪**（含完整 TEMSIS）
- `out/last-run.log`：**每次執行整份覆寫**，上個月的早就不在了
- 待人工確認清單：**只收判不出來**的那幾件

實際代價：這次為了回答平鎮分隊「那 1 件是哪一件」，得另外加 `--squad` 再登入跑一次。

### 根本原因
產出設計成「只留需要人動手處理的東西」（判不出來的、漏勾處置的），
沒有一份是「完整交代」。分隊來對數字時要的正是完整交代。

### 修改內容
- 新增 `tools/ems-report/ekgLedger.mjs`
  - `buildLedgerRows()`（純函式）：把兩份匯出檔與查核結果併成一件一列，
    涵蓋**分母（聯集）全部案件**。欄位為
    `分隊｜案件日期｜TEMSIS｜勾EKG檢查｜有12導程｜到院時間｜上傳時間｜判定｜計入分子｜依據`
  - 判定欄**分得出「查了沒過」與「根本沒得查」**：只勾了 EKG檢查、沒有 12 導程的案件
    寫成 `沒有12導程，未查核`，不可以跟 `到院後` 混為一談（這正是分隊最容易誤會的地方）
  - **沒進分子的排前面**，同組內依案件日期排——來對數字的人要看的就是這些
  - `writeLedger()`：寫出 `out/report/心電圖逐案判定-{YYYY-MM}.xlsx`；
    檔案被 Excel 開著時翻成看得懂的話
- `tools/ems-report/ekgLists.mjs`：`buildListSheet()` 改為 export，兩份清冊與這份共用版面
- `tools/ems-report/index.mjs`：`runEkgFlow()` 保留 `result.outcomes`，
  在寫出正式報表的同一個分支寫這份表
  - **與正式報表同進退**：`--limit`／`--squad`／`--no-verify` 一律不寫。
    否則整批案件被標成「未查核」，擺在 `out/report/` 裡看起來像真的沒查到，比沒有更糟
- `tools/ems-report/ekgLedger.test.mjs`：新增 7 項測試，釘住三種歸屬分得出來、
  聯集不漏件、排序、以及 TEMSIS 完整顯示
- `docs/TOOLS_SPEC.md` 3.7 產出表補一列、新增 3.7.1（升至 v1.18.8）

### 驗證
`node --test "tools/ems-report/*.test.mjs"` → 230 項全過（新增 7 項）。

---

## 2026-08-10　v1.18.7 `ekg --squad=` 只查一個分隊，逐件印出判定

### 問題描述
平鎮分隊 2026-07 的分母 10 件、分子 7 件。扣掉 2 件「沒有 12 導程」的
（根本沒東西可傳，不可能進分子），剩 8 件有 12 導程，但只有 7 件計入分子——
使用者要知道**那 1 件是哪一件、為什麼沒算到**。

逐案查核的進度檔跑完就會刪（含完整 TEMSIS，屬個案明細），所以查不到歷史結果；
而重跑整月要一兩個小時，只為了看 8 件。

### 根本原因
逐案查核只能「全部跑」或「用 `--limit` 跑前 N 件」，沒有辦法指定範圍。
`--limit` 是照匯出檔順序取前 N 件，指定不到特定分隊。

### 修改內容
- `tools/ems-report/index.mjs`
  - 新增 `--squad=分隊名`：在 `buildCaseList()` 之後篩出該分隊的案件才進查核
  - `onlySquad()`：打錯分隊名稱**直接中止並列出實際有的分隊**。
    不擋的話會安靜地查核 0 件，跑完只說「到院前傳出 0 件」，
    看起來像是那個分隊真的一件都沒有
  - `printSquadOutcomes()`：逐件印出「案件日期／TEMSIS 末 4 碼／到院／上傳／判定與依據」，
    **到院後與判不出來的排前面**（會來對數字，要看的就是沒進分子的那些）
  - 比照 `--limit`／`--no-verify` 設定 `incomplete`，**不寫出正式報表**；
    另外**跳過「待人工確認清單」**——那份是整月的，只查一個分隊時寫出去會蓋成殘缺版本
- `docs/TOOLS_SPEC.md` 3.6 補上 `--squad` 與上述兩個「不寫檔」的理由（升至 v1.18.7）

### 驗證
`node --test "tools/ems-report/*.test.mjs"` → 223 項全過；
實跑 `ekg --squad=平鎮分隊`（2026-07）確認只查核 8 件、不產生正式報表。

---

## 2026-08-10　v1.18.6 診斷指令答得出「分母多的那一件是哪一件」

### 問題描述
平鎮分隊來問：報表寫他們 7 月「要做 EKG 處置」是 10 件，但他自己在系統查只找到 9 件，
想知道我們的搜尋條件是什麼。

心電圖報表的分母是**聯集**——「有勾 EKG檢查」**或**「有 12 導程心電圖」，
所以它必然比任何單一條件都多，分隊只用其中一個條件自己查一定會少。
問題是診斷指令 `ekg-diag` 只印得出「勾了 EKG檢查但沒有 12 導程：N 件」這個**數字**，
沒有列出是哪些案件，回答不了「那一件是哪一件」，只能再登入一次重查。

順帶查出一個沒被發現的問題：`ekg-diag` 產出「有處置未勾選清冊」時用的是
**不限救護狀態／送醫情形**的 A、B 兩份資料，但正式報表用的是「已結案＋送醫」。
兩者**檔名完全相同**，所以跑一次診斷就會把正式流程產出的那份蓋掉，
換成一份數字對不起來的版本。

### 根本原因
1. 差集只做了單向（12 導程 − EKG檢查），反方向只算件數不留清單——
   當初的用途是查「漏勾處置」的成因，沒想到之後會有分隊來對數字。
2. 診斷段落沿用一開始寫的 A／B（不限狀態），而正式流程後來（v1.16.4）
   改成限定「已結案＋送醫」時，沒有一起改過來。

### 修改內容
- `tools/ems-report/ekgLists.mjs`
  - 兩份差集清冊版面相同，抽出 `buildTallyWorkbook()` / `writeTallyList()` 共用，
    大標與件數欄的用語跟檔名放在同一個常數（`MISSING_PROCEDURE_LIST`、`EKG_ONLY_LIST`），
    改名時不會出現「檔名是新的、大標還是舊的」
  - 新增 `writeEkgOnlyList()` / `buildEkgOnlyWorkbook()`，產出
    **`心電圖-有EKG處置無12導程清冊-{YYYY-MM}.xlsx`**（各分隊件數＋逐案清單，含完整 TEMSIS）
  - `buildMissingProcedureWorkbook()` / `writeMissingProcedureList()` 改為委派，行為不變
- `tools/ems-report/ekgDiagnose.mjs`
  - 第四段（交叉分析）維持用 **A／B（不限狀態）**——資料先篩成「已結案＋送醫」的話，
    救護狀態與送醫情形每一件都長一樣，分析不出東西；這一段不再寫檔
  - 新增第五段 `reportDenominatorParts()`：用 **A2／B2（已結案＋送醫，與正式報表同口徑）**
    算出雙向差集，印出「分母 ＝ 兩者都有 ＋ 只有 12 導程 ＋ 只勾 EKG檢查」的拆解，
    並把兩塊各寫成一份清冊。**順便修掉上面說的蓋檔問題**
- `tools/ems-report/ekgLists.test.mjs`：新增一項，釘住新清冊的大標與件數欄名
  （不可以跟「漏勾件數」混用，否則會拿錯清單去提醒同仁）
- `docs/TOOLS_SPEC.md` 3.12 改寫（升至 v1.18.6）：補上第 5 項、分母三塊的拆解式、
  兩份清冊各自對應「誰會少算」的對照表，以及「必須用 A2／B2」的理由

### 驗證
`node --test "tools/ems-report/*.test.mjs"` → 223 項全過。

---

## 2026-08-09　v1.18.5 解鎖工單頁改用申請人聽得懂的說法

### 問題描述
1. 副標寫「救護科的電腦執行後結果會直接顯示在下面，不用另外打電話問」，
   沒有告訴分隊「什麼情況才需要找人」。
2. `noAction` 顯示成「本來就沒鎖」。「鎖」是操作那台電腦的人才有的概念，
   分隊看到只會困惑；他們真正要知道的是「這件還沒結案，直接改就好」。

### 根本原因
兩處文字都是照著**本機工具的內部用語**寫的，沒有換成申請人的視角。

### 修改內容
- `src/pages/UnlockPage.tsx`：副標改為
  「執行電腦有開啟就會自動偵測並解鎖。案件狀態若變為需人工處理，請通知救護科承辦人。」
- `src/config/constants.ts`
  - `UNLOCK_STATUS_LABELS.noAction` 的標籤：`本來就沒鎖` → **`案件未結案`**
  - `UNLOCK_RESULT_SUMMARY.noAction`：**`案件未結案，不需解鎖。有問題請洽救護科承辦人`**
  - `UNLOCK_RESULT_SUMMARY.failed`：**`請洽救護科承辦人處理`**
    （原本寫「這筆程式處理不了，救護科會人工接手」——申請人只需要知道去找誰）
- 本機工具的終端機用語**維持「本來就沒鎖」不動**：那是給操作電腦的人看的，
  與網頁面對的對象不同（同一件事在兩端各自用各自聽得懂的話）。
- `docs/SPEC.md` 2.8 狀態表同步（升至 v1.18.4）；
  `docs/TOOLS_SPEC.md` 5.5 對照表的「網頁顯示」欄同步（升至 v1.18.5）。

---

## 2026-08-09　v1.18.4 解鎖工單：結果只給一句話，管理員可重新送單／刪除

### 問題描述
1. 工單清單的結果欄直接把本機工具回寫的 `detail` 原文貼上去，內容像
   「第 3 張紀錄表的 TEMSIS 相符，對應同一列的第 3 個解鎖按鈕；已解鎖（畫面出現…）」。
   那是寫給維護的人看的，對送單的分隊只是雜訊。
2. 工單送出去之後就動不了了。像 v1.18.3 那種「程式自己出包」的案子，
   申請人只能重打一次編號再送一張；誤送、重複送的工單也沒辦法清掉。

### 根本原因
1. 結果欄沒有分「給申請人看」與「給維護看」兩種詳細度，一律顯示最詳細的那份。
2. 安全規則其實早就允許管理員刪除工單（`allow delete: if isAdmin()`），
   也允許 `isStaff()` 更新狀態，但**介面上沒有任何入口**。

### 修改內容
- `src/config/constants.ts`：新增 `UNLOCK_RESULT_SUMMARY`——每個狀態一句白話
  （「已解鎖，可以進系統修改了」「本來就沒有鎖，直接改就可以」…）。
- `src/pages/UnlockPage.tsx`
  - 結果欄改顯示：案件日期＋出勤車輛（分隊）、那一句話、處理時間與執行者。
    **`detail` 原文只有管理員看得到**（另起一塊「執行細節」）。
  - 管理員每一列多兩顆按鈕：**重新送單**（退回 `pending`、清空 `result`，
    「待處理」時停用）與**刪除**（無法復原）。兩者都先 `window.confirm`，
    執行期間鎖住該列，失敗訊息顯示在清單上方。
- `src/services/unlockRequestService.ts`：新增 `requeueUnlockRequest()` 與
  `deleteUnlockRequest()`。退回待處理時**狀態與結果一起改**，
  否則清單會出現「待處理卻掛著上次失敗說明」的矛盾畫面。
- `scripts/rules.test.mjs`：補 4 項——管理員可重新送單、管理員可刪除任何工單、
  一般使用者不可刪除、解鎖專用帳號不可刪除自己送的。**53/53 通過**。
  （安全規則本身沒有改動，這幾項是把既有規則釘住。）
- `docs/SPEC.md` 2.8 改寫結果欄與管理動作、安全規則段補上重新送單；升至 v1.18.3。
- `docs/TOOLS_SPEC.md` 5.5 註明「本機端不要為此縮減 `detail`」；升至 v1.18.4。

---

## 2026-08-09　v1.18.3 解鎖回報「查無案件」，其實是頁面還沒載完就填了條件

### 問題描述
常駐監看（`unlock-watch`）收到一筆 2026-08-08 的解鎖工單，查詢期間是
2026-06-09 ~ 2026-08-09，案件明明落在期間內，卻回報
`查無案件：這個 TEMSIS 在查詢期間內沒有結果`。同一筆使用者手動操作可以正常解鎖。

### 根本原因
`navigation.mjs` 的 `gotoRecordQuery` 用「內容框網址是否含 AP 代號」判斷有沒有切到查詢頁。
但這套系統以 POST 導頁、網址常常不變，而且內容框**本來就停在救護紀錄表查詢那一頁**，
所以 `waitForContentAp` 的第一次檢查（不花任何時間）就成立了——
`link.click()` 剛送出、新頁面還在路上，程式已經宣告「到站」。

`out/watch.log` 留下的時間戳是鐵證：「查詢救護紀錄表」到「偵測到日期格式」只隔 **54 毫秒**，
連一次伺服器往返都不夠。

後果是起日、迄日、TEMSIS 三個條件全填在**即將被替換掉的舊文件**上（填完回讀也都正常，
所以完全看不出異狀），新頁面一抵達就把欄位洗成空白，接著按下 `#_btnQuery`
等於**拿一張空白表單去查詢**，自然零筆結果，再被翻譯成「查無案件」。

這是時序競賽，所以時好時壞：新頁面若在填欄位之前就抵達，那一輪就正常。

`gotoMenuItem`（進案件列表用）靠「網址有沒有變」判斷，有同樣的不可靠性。

### 修改內容
- `tools/ems-report/navigation.mjs`
  - 新增 `stampContent()`／`waitForContentReplaced()`：換頁前在文件上蓋記號，
    **記號不見了才算換好**（新文件的 `window` 是全新的，一定沒有記號）。
    換頁途中執行環境被銷毀、`evaluate` 拋錯時視為「還在換」，繼續等。
  - 新增 `waitForQueryFormReady()`：再確認 `#_txtFromDate` 真的出現才回傳，
    等不到就中止並說明原因，不在半載入狀態硬填條件。
  - `gotoRecordQuery` 改用上述判定（點選單路徑抽成 `clickRecordQueryMenu`），
    新增 `formReadyTimeoutMs` 參數。
  - `gotoMenuItem` 的「等網址改變」換成同一套記號判定。
- `tools/ems-report/navigation.test.mjs`（新增）：以假的 page／frame 釘住四種情境，
  其中最關鍵的是「**網址從頭到尾相同時，仍必須等滿換頁時間才回傳**」。
- `docs/TOOLS_SPEC.md`：1.4 加入「不可用網址判斷換頁完成」的通則、
  1.8 踩坑表新增一列、2.9 補上這次的實跑紀錄；版本升為 v1.18.3。

---

## 2026-08-07　v1.18.2 近期提醒的 7 / 30 天也改成工作日，全站單位統一

### 問題描述
提醒卡上顯示的是「剩 N 個工作日」，但**決定哪些業務會出現在卡片上的 7 天 / 30 天視窗，
以及卡片標題與展開按鈕上的「7 天 / 30 天」，都還是日曆日**。同一張卡片上兩種「天」，
使用者看到的數字和篩選用的數字對不起來。業務詳情頁待辦事項的橙色警示（3 天內）也是日曆日。

### 根本原因
v1.11.8 只把「顯示的剩餘天數」換成工作日，視窗門檻刻意留在日曆日（當時的理由是
「避免視窗被假日壓縮」）。但這個理由站不住腳：使用者要的就是「還有幾天能上班處理」，
視窗跟著工作日走才對得上。`REMINDER_DAYS` 三個值中 urgent 是工作日、default/expanded
是日曆日，同一個常數兩種單位，是誤解的來源。

### 修改內容
- `src/config/constants.ts`：`REMINDER_DAYS` 改名為 **`REMINDER_WORKDAYS`**（default 7 /
  expanded 30 / urgent 3），註解寫明三者單位一律為工作日。
- `src/lib/workday.ts`：新增 **`isWithinWorkdays(deadline, calendar, limit, from)`**。
  等同 `workdaysUntil() <= limit`，但一超過門檻就中止掃描——提醒卡每次渲染都要對所有
  未完成業務判定一次，明年才到期的業務不該為了算出精確天數逐日跑上數百圈。
- `src/lib/taskLogic.ts`：`getReminderTasks(tasks, withinDays)` 改為
  `getReminderTasks(tasks, isWithinWindow)`，視窗判定以函式注入。
  taskLogic 是純邏輯模組、不該依賴假日清單，workday.ts 又反過來 import taskLogic
  （會形成循環相依），注入是唯一乾淨的解法。
- `src/components/ReminderPanel.tsx`：改傳 `isWithinWorkdays(...)`；標題改「（逾期 +
  N 個工作日內到期）」、按鈕改「展開（30 個工作日）」/「收合（7 個工作日）」，
  按鈕文字改由常數產生，不再寫死。
- `src/lib/checklistLogic.ts`：`checklistDeadlineToneClass(deadline, calendar)` 新增假日
  清單參數，橙色門檻改用 `workdaysUntil()`（逾期紅色仍以日曆日判定）。
- `src/components/ChecklistSection.tsx`：以 `useHolidays()` 取得假日索引並傳給每一列。

### 副作用（預期行為）
跨連假時，7 個工作日的視窗會涵蓋較多日曆日（例如中間卡到三天連假就是 10 個日曆日），
提醒卡上的項目會比改版前多一些。這正是這次要的：提醒的單位是「還有幾天能上班處理」。

### 驗證
`npm run build`（tsc -b + vite build）通過，無型別錯誤。

---

## 2026-08-08　v1.18.2 監看要邊跑邊落檔，否則掉線了也查不出原因

### 問題描述
使用者回報「昨天到最後好像又斷線了，斷線的原因？」——**我答不出來**。

查得到的：
- node 程序從 8/7 09:01 一直活到 8/8（快 24 小時）→ **程式沒有死，v1.18.1 的修正生效了**
- `.auth/state.json` 最後保存於 8/7 09:02（初次登入）→ 掉線後沒有人再登入過，
  監看一直停在「等你回來登入」
- Windows 電源事件：**沒有任何睡眠／喚醒紀錄**，AC 電源設定為永不睡眠 → 排除電腦睡眠
- 雲端工單：只有 8/7 09:02 成功的那一筆，之後沒有新申請

查不到的：**掉線的確切時間與當下的徵狀**。

### 根本原因
`writeLogFile` 是**程式結束時**才寫的。監看還活著 → 紀錄還在記憶體裡 → 磁碟上仍是前一晚那份。
而監看被結束的方式多半是「直接關掉視窗」，那時也來不及寫。
等於**這個指令從頭到尾沒有可用的紀錄**，偏偏它又是最需要事後追查的一個。

### 修改內容

| 檔案 | 內容 |
| --- | --- |
| `logger.mjs` | 新增 `enableLiveLog(filePath)`：啟用後每一行**立刻追加**到檔案。用 promise 串接序列化，確保順序；**失敗一律安靜吞掉**——紀錄寫不進去不該影響正在進行的解鎖 |
| `config.mjs` | 新增 `PATHS.watchLogFile`（`out/watch.log`），與 `last-run.log` 分開：一個是結束時整份覆寫，一個是即時追加 |
| `index.mjs` | `unlock-watch` 一開始就啟用即時落檔，並在畫面上告知檔案位置 |

刻意用**追加**而不是覆寫：跨多次執行的歷史才留得住，
事後要查「前天半夜到底發生什麼事」時才有東西可看。

### 測試
新增 `loggerLive.test.mjs` 5 項（立刻落檔、帶時間戳、追加不覆寫、沒啟用時不亂寫檔、
落檔失敗不影響主流程）。工具測試共 **217 項通過**。

### 追加：落檔改為**同步**寫入
使用者接著把那個視窗關掉了，結果證實了這個洞的嚴重程度：
關視窗在 Windows 上是把程序硬砍，`last-run.log` **完全沒有被更新**，
scrollback 裡的掉線訊息就此消失。

因此把即時落檔從 `appendFile`（非同步）改成 `appendFileSync`：
非同步寫入若還排在佇列裡，程序被砍時會一起消失——而那幾行往往正是掉線當下最關鍵的訊息。
這個檔案一小時只寫幾行，同步寫入的代價可以忽略。

### 還沒有答案的事
這次掉線的原因**仍然不明**，只能排除電腦睡眠（Windows 兩天內沒有任何睡眠事件，
AC 電源設定為永不睡眠）。前一晚量到的是 6 小時 46 分，
下次掉線時 `watch.log` 會留下確切時間，累積幾次就能看出是絕對上限還是每日排程。

---

## 2026-08-07　v1.18.1 整夜實跑：心跳撐了 6 小時 46 分，但掉線後監看會自己結束

### 實跑結果（2026-08-06 整夜，試跑模式）
**心跳有效，該系統確實是閒置逾時。**

| 項目 | 結果 |
| --- | --- |
| 登入 | 00:06（本地） |
| 心跳 | 每 5 分鐘一次，**81 次全部成功** |
| 連續登入 | **6 小時 46 分**，中間完全沒掉線 |
| 掉線 | 06:53，心跳切頁時 `找不到名為 contentSidemenu 的 frame`（被踢回登入頁） |

06:53 很可能是系統每日重啟或絕對逾時上限，一次資料判定不了；再跑幾天若都落在同一個
時間點，就是排程性的、可以預期。

### 問題描述
掉線之後的行為是錯的：

```
06:53  心跳失敗 → 判定掉線
06:53  ⚠ 請在瀏覽器完成登入…
07:03  ❌ 超過 10 分鐘仍未完成登入 → 程式整個結束
```

凌晨掉線時使用者在睡覺，程式等 10 分鐘就退出。早上看到的是一個**已經死掉的視窗**，
而那之後完全沒有在監看。

### 根本原因
`ensureSignedIn` 直接沿用一次性流程的 `LOGIN_TIMEOUT_MS`（10 分鐘），逾時就拋錯，
一路往上炸掉整個監看迴圈。**那個上限是給「人就在電腦前」的一次性執行用的**，
套到常駐監看身上語意完全不對——常駐的正確行為是一直等。

### 修改內容

| 檔案 | 內容 |
| --- | --- |
| `session.mjs` | `waitForLogin`／`performLogin` 加上可傳入的逾時；`ensureSignedIn` 改為回傳 `已登入`／`重新登入`／`等不到` 三種結果而不是拋錯——**等不到不是致命錯誤** |
| `unlockWatch.mjs` | 掉線後進入「等待登入」狀態：每 5 分鐘重試一次、**無限期**，每 30 分鐘再提醒一次並在終端機響一聲。這期間不做任何解鎖動作，新工單留在「待處理」，登入後一起處理 |
| `unlockWatch.mjs` | 「已連續登入多久」改從**最近一次登入**起算（`signedInSince`），不是程式啟動時間——掉線重登後那個數字要歸零，否則量不出真正的 session 壽命 |
| `config.mjs` | 新增 `reloginWaitMs`（5 分鐘，每次等多久）與 `reloginRemindEveryMs`（30 分鐘，多久再提醒一次） |

每一輪重試都會重新導向登入頁並代填帳密，因此使用者走回電腦前看到的一定是
「可以直接打驗證碼」的狀態，不會是一個過期的畫面。

### 測試
新增 2 項：「掉線後沒人來登入，監看不可以自己結束」「等到使用者回來登入之後要繼續正常監看」。
工具測試共 **212 項通過**。

---

## 2026-08-06　v1.18.0 常駐監看：有人送出申請就立刻處理，驗證碼只打一次

### 問題描述
使用者問：「電腦一直開著解鎖工單.bat，有人掛新的 TEMSIS 上去會立馬處理嗎？驗證碼怎麼弄？」
答案是不會——那支是一次性的，跑完就停在「按任意鍵關閉」。

### 為什麼原本沒做常駐
`docs/TODO.md` 原本就規劃常駐 worker，我在 v1.17.0 否決了，理由是登入會過期：
新工單來的時候多半已經掉線，要重新登入 → 要驗證碼 → 要人在電腦前，「常駐」省不到那個人。

**使用者指出該系統應為閒置逾時**。若是如此，定期做一次無害的操作就能讓登入不過期，
常駐就成立了——驗證碼只在最開始打一次。

### 做法

| 檔案 | 內容 |
| --- | --- |
| `unlockWatch.mjs` | **新檔**：監看主迴圈。每 20 秒問一次雲端有沒有新工單，每 5 分鐘切一次頁維持登入，每 30 分鐘報一次「還活著」（含已連續登入多久） |
| `session.mjs` | 新增 `isSignedIn` 與 `ensureSignedIn`。掉線時**在同一個瀏覽器視窗**請本人重新登入，不必整個重開；沿用既有的 `performLogin`，所以「驗證碼由本人輸入」這件事只有一個實作，不會因為多開一條路而被繞過 |
| `unlockQueue.mjs` | 新增 `resetToPending`（把工單退回待處理） |
| `config.mjs` | 新增 `UNLOCK.watch`（三個節拍都可調） |
| `index.mjs` | 新指令 `unlock-watch`，含 SIGINT／SIGTERM 收尾（不中斷正在處理的那一筆） |
| 捷徑 | `線上解鎖工單-自動監看.bat`（正式）、`不常用\線上解鎖工單-監看試跑.bat`（只維持登入不解鎖） |

### 這不是繞過驗證碼
驗證碼仍由使用者本人輸入過一次，之後只是**不讓那次登入過期**——等同自己開著分頁不關。
真的被伺服器踢掉時會停下來請本人再輸入一次，**絕不自動辨識**（TOOLS_SPEC 0.3 的鐵則不動）。

### 這個設計不賭「一定是閒置逾時」
萬一系統其實有絕對上限、心跳擋不住，掉線時照樣會請本人重新登入，程式不會壞掉，
只是要多打幾次驗證碼。而**試跑模式本身就是量測工具**：登入、心跳、監看但不解鎖，
放著跑就能看出登入到底能撐多久。

### 掉線時絕不可以把案件寫成失敗
處理到一半被踢掉的話，後面每一筆都會得到「查無案件」——但那是因為根本沒登入，
不是案件真的有問題。照實寫回去的話申請人看到「需人工處理」，而實際上什麼事都沒發生。
因此每一筆看起來失敗時會多做一次登入檢查，沒登入就把工單**退回待處理**，下一輪再跑。

### 測試
新增 `unlockWatch.test.mjs` 7 項。監看迴圈碰外部世界的四件事（查雲端、處理一批、心跳、
重新登入）都改成可注入替身，因此整個迴圈可以離線驗證：沒工單不動系統、試跑不處理、
雲端讀不到不會死掉、心跳掉線要重新登入、收到結束指示要停。工具測試共 **210 項通過**。

---

## 2026-08-06　v1.17.2 線上工單指令跑完不會結束：Firebase 連線沒關

### 問題描述
帳號設定好之後實測：連得上、登入成功、0.8 秒就讀完工單，
**但指令永遠不會結束**，黑色視窗一直卡著，看起來像當掉。

### 根本原因
Firebase 的連線會撐著 Node 的事件迴圈。程式邏輯早就跑完了，只是沒有人去關連線，
Node 就一直不肯退出。診斷方式：把「登入」與「讀取工單」拆開各自量測並加上逾時，
兩步都在 1 秒內完成——證明卡的不是連線，是**結束**。

### 修改內容

| 檔案 | 內容 |
| --- | --- |
| `unlockQueue.mjs` | 新增 `closeQueue()`：`terminate(db)` ＋ `deleteApp(app)`。關不掉只警告不拋錯——事情已經做完了，不該因為收尾失敗就讓整個指令算失敗 |
| `unlockQueue.mjs` | `connectQueue` 登入失敗時也要 `deleteApp`——app 在登入之前就建立了，那條路不關一樣會卡住 |
| `index.mjs` | 實際內容抽成 `processUnlockQueue`，外層用 `try`／`finally` 保證連線一定會關 |

修好之後同一個指令 **1.4 秒跑完並正常結束**。

---

## 2026-08-06　v1.17.1 線上工單的帳號設定：用 Google 登入的人要多做一步

### 問題描述
使用者第一次設定就卡住：「你要的信箱跟密碼是什麼？因為我都是用 Google 直接登入。」

### 根本原因
**Google 登入沒有密碼可以填。** 那組密碼是 Google 的，本系統拿不到也不該拿。
`.env.example` 與錯誤訊息當時只寫了「請到網頁註冊一組 email/密碼帳號」，
沒說清楚要註冊什麼、註冊完還要核准、Email 該填什麼——等於把最卡的一步留給使用者猜。

### 修改內容

| 檔案 | 內容 |
| --- | --- |
| `unlockQueue.mjs` | 抽出 `SETUP_STEPS`（四步驟），凡與這組帳密有關的錯誤一律附上；新增 `describeAuthError` 把 Firebase 錯誤碼翻成「該怎麼辦」（密碼錯／登入方式沒開／嘗試太多次／連不上網路各有專屬說明） |
| `unlockQueue.mjs` | 登入成功卻讀不到工單（`permission-denied`）時給專屬訊息，直接指出兩個真正的原因：帳號還沒核准、角色被設成「解鎖專用」 |
| `.env.example` | 改寫成四步驟，含「為什麼要另開一組而不是用你自己的」 |
| `ToolsPage.tsx`、`TOOLS_SPEC.md` 5.5 | 同步這四步 |

### 建議的作法：另開一組專用帳號
Email 用 Gmail 的 `+` 別名（例如 `你的帳號+unlock@gmail.com`）——
信一樣進原本的信箱，而且**不會**命中管理員白名單（完整字串比對），因此會是一般使用者。

`.env` 放在辦公室電腦上，萬一外流，被拿走的只是一個一般使用者帳號
（不能刪業務、不能管帳號），且隨時可在使用者管理停用它。

### 順帶確認
以 REST API 探測 Firebase 專案的登入方式：回 `INVALID_LOGIN_CREDENTIALS` 而非
`OPERATION_NOT_ALLOWED`，代表「電子郵件/密碼」登入**是啟用的**，可以直接註冊。

### 追加：把最常見的原因排到第一行
改完之後使用者仍然卡住，以為是密碼打錯。實際檢查 `.env` 才發現 `EMS_WEB_EMAIL`
填的是**他平常按 Google 登入的那個 email**——那個帳號在 Firebase 裡只有 Google 憑證、
**沒有密碼**，因此填什麼密碼都會回 `auth/invalid-credential`，換密碼再多次也沒用。

原本的訊息把這件事寫在第三行（「⚠ 用 Google 登入的帳號沒有密碼可以填在這裡」），
位置太後面，看起來像是補充說明而不是原因。改為**第一行就講**：
「最常見的原因：EMS_WEB_EMAIL 填成了你平常按『Google 登入』的那個 email」。

> 診斷方式（不需要看到密碼）：讀 `.env` 只印出 email 與密碼**長度**，
> 一看 email 就知道填錯了。這個作法值得留著——排查帳密問題不必也不該看密碼本身。

---

## 2026-08-06　v1.17.0 線上解鎖工單：分隊在網頁申請，救護科電腦統一處理，結果自動回寫

### 問題描述
使用者要求把解鎖搬上線。原始構想寫在 `docs/TODO.md` 第 1 項（2026-08-01 提出），
這次依當天確認的三個決定實作：**開放全部已核准使用者申請、不設核可關卡、工單永久保留**，
並新增一個權限最低的「解鎖專用」角色給各分隊用。

### 先講做不到的部分
**網頁本身不可能直接解鎖**，三個理由都是硬的：目標系統每次登入要驗證碼（本專案鐵則是
由本人辨識、不自動破解）；瀏覽器跨網域操作那套 frameset 系統會被 CORS 擋死；
搬到 Cloud Functions 就得把救護系統帳密存上雲。
**因此雲端只當「信箱」**，實際連線與解鎖永遠是救護科那台電腦。

### 修改內容（網頁端）

| 檔案 | 內容 |
| --- | --- |
| `types/unlockRequest.ts` | **新檔**：工單型別，兩端共用的資料契約 |
| `types/user.ts` | `UserRole` 加入 `unlocker`（解鎖專用，權限最低） |
| `lib/permissions.ts` | 新增 `canUseTaskSystem`／`canUseUnlockRequests`／`isUnlockOnly`／`canSeeAllUnlockRequests`。管理員一律放行業務系統——身分來自 email 白名單，文件的 role 被改壞也不能把唯一改得回來的人鎖在外面 |
| `services/unlockRequestService.ts` | **新檔**：送出、訂閱、TEMSIS 拆解（一行一個或整欄貼上皆可，重複只留一筆） |
| `pages/UnlockPage.tsx` | **新檔**：上半提出申請、下半即時工單清單 |
| `components/ProtectedRoute.tsx` | 新增 `requireTaskSystem` 參數；解鎖專用帳號進其他路徑一律導回 `/unlock` |
| `components/Layout.tsx` | 導覽列：解鎖專用帳號只看得到「解鎖工單」，業務入口全部隱藏 |
| `pages/UsersPage.tsx`、`services/userService.ts` | 管理員可指派角色（一般使用者 ⇄ 解鎖專用）。`admin` 刻意不在清單內——改文件的 role 並不會提權，列出來只會誤導 |
| `firebase/firestore.rules` | 新增 `isStaff()`（已核准且不是解鎖專用），業務資料全部改用它；新增 `unlockRequests` 規則 |

### 修改內容（本機工具）

| 檔案 | 內容 |
| --- | --- |
| `unlockQueue.mjs` | **新檔**：連 Firebase、拿待處理工單、逐筆回寫、狀態對照 |
| `unlock.mjs` | `runUnlockFlow` 加 `onCaseStart`／`onCaseDone` 兩個回呼。**回呼丟例外不會中斷解鎖**——案件已經解了，雲端寫不寫得進去是另一回事 |
| `index.mjs` | 新指令 `unlock-online`：**先拿工單、再開瀏覽器**，沒有待處理工單就不必白登入一次 |
| `捷徑\線上解鎖工單.bat` | 正式處理（`--execute`） |
| `捷徑\不常用\線上解鎖工單-試跑.bat` | 只列出待處理工單，不解鎖、不回寫、不開瀏覽器 |

### 與 TODO.md 原規劃的四處差異（都是刻意的）

| 原規劃 | 實際做法 | 為什麼 |
| --- | --- | --- |
| 一張工單包 `temsisList[]` ＋ `progress[]`／`results[]` | **一個 TEMSIS 一張工單** | 每筆狀態與結果各自獨立，網頁上能逐筆亮起來，也不必維護陣列索引 |
| 電腦端常駐 worker 監聽 Firestore | **手動雙擊捷徑** | 伺服器 session 只撐幾分鐘到幾十分鐘，常駐 worker 遇到新工單多半得重新登入，而登入要驗證碼、驗證碼要人在電腦前——「常駐」省不到那個人 |
| 以**服務帳號金鑰**連 Firestore | **一般帳號 email/密碼登入** | 服務帳號金鑰等於一把繞過所有安全規則的萬能鑰匙，放辦公室電腦風險太高。用一般帳號的話，這支程式受和網頁完全相同的規則約束 |
| 安全規則「僅管理員可建立與讀取」、工單完成後即刪 | 已核准者皆可建立、解鎖專用只讀自己的；**永久保留** | 使用者 2026-08-06 的決定：要開放給分隊、要留完整歷史 |

### Firestore 的取捨（TODO 1.7 要求必須明講，不可當作沒發生）
TEMSIS 編號會落到 Firestore——本機工具要拿它回系統查案件，遮蔽值查不到東西。
這是「不上雲」原則的**唯一明確例外**，已寫進 `TOOLS_SPEC.md` 0.3：

- **會上雲**：TEMSIS、事由、申請人、結果說明（案件日期／車輛／狀態）
- **不會上雲**：救護系統帳密與登入狀態、紀錄表全文、PDF、任何病患資料、任何匯出明細
- 解鎖專用帳號只讀得到自己送的那幾筆（規則強制，且 list 查詢沒帶條件會被直接拒絕）

### 測試
- 安全規則新增 16 項（解鎖專用帳號讀不到業務、不可冒名送單、不可自己回寫「已解鎖」、
  不可整包撈別人的工單、回寫時不可竄改申請內容…），**49/49 通過**。
- 工具端新增 `unlockQueue.test.mjs` 7 項，釘住**兩端之間的狀態契約**
  （對不上的話網頁會顯示成不明狀態，而且是靜悄悄地錯）與「回寫失敗不中斷解鎖」。
  工具測試共 **203 項通過**。

---

## 2026-08-06　v1.16.9 解鎖新增「無需處理」狀態：本來就沒鎖 ≠ 出問題

### 問題描述
使用者實跑 4 筆：3 筆成功解開、1 筆那張紀錄表本來就沒有鎖頭（已是未結案）。
程式卻寫成「共 4 筆：已解鎖 3 筆、**未處理 1 筆**」，那一筆還是用警告（⚠）呈現，
看起來像是有一筆出了問題。使用者要求把兩者在紀錄裡分開。

### 根本原因
狀態只有「已解鎖／已定位／需人工處理／查無案件／失敗」，沒有「不需要動作」這一類，
於是所有非成功的結果都被歸進「需人工處理」。但這兩件事的意義完全不同：

- **本來就沒鎖** → 正常結果，什麼都不用做
- **需人工處理** → 程式判斷不出來，要人接手

實際那一筆的判定路徑是：案件有 2 張紀錄表，第 1 張有鎖但 TEMSIS 不符、第 2 張沒鎖被略過。
案號是用該 TEMSIS 查出來的、案件不會錯，所以要找的那張只可能是沒鎖的第 2 張——
這是「不需要解鎖」，不是「不知道怎麼辦」。

### 修改內容

| 檔案 | 內容 |
| --- | --- |
| `unlock.mjs` | 新增 `無需處理` 狀態。三條路徑會回報它：①有鎖頭的都比對過都不相符、其餘本來就沒鎖 ②整件案子的紀錄表都沒鎖 ③沒有解鎖按鈕但看得到的紀錄表都沒鎖。紀錄裡改用一般訊息（不是警告）呈現 |
| `unlock.mjs` | 摘要改為「已解鎖 N 筆、本來就沒鎖 N 筆（不需動作）、**需要你接手** N 筆」；只有真的卡住時才提醒「請自行到系統處理」 |

**沒有解鎖按鈕**那條路另外補強：原本一律回報「可能已是未結案，或按鈕文字不同」，
現在會看紀錄表——都沒鎖就是 `無需處理`，連紀錄表都看不到才是真的有問題，
並附上該頁可點元素清單供排查。

### 順帶確認：新的解鎖判定在實盤上是對的
同一次執行的 3 筆成功案例中，2 筆兩個訊號都成立（訊息＋那一列鎖頭消失），
1 筆只有訊息成立——那筆的紀錄表**按之前就沒有鎖頭**，鎖頭訊號本來就不該成立，
判定邏輯（要求「本來鎖著、現在沒鎖」）運作正確。

### 測試
新增 5 項（三條 `無需處理` 路徑、打不開時仍須是需人工處理、摘要的三個數字要分開）。
另修正測試裡的一個錯誤假設：**沒有鎖頭的那一列一樣有「調整為未結案」按鈕**（實測）。
全部 **196 項通過**。

---

## 2026-08-06　v1.16.8 待人工確認清冊的 TEMSIS 也改為完整顯示

### 問題描述
使用者看過「心電圖待人工確認」的用途說明後決定：兩份清冊的 TEMSIS 都完整顯示。

### 為什麼合理
兩份的用途其實是同一件事——**拿著它回系統把案件叫出來**。
一份給各分隊核對漏勾的處置，一份給使用者自己判斷傳輸時間。
遮成末 4 碼的話，得先用日期與分隊查一輪再核對末 4 碼才找得到案件；
而看得到這些案件的人本來就看得到完整編號。

### 修改內容

| 檔案 | 內容 |
| --- | --- |
| `ekgLists.mjs` | 待人工確認的欄名由 `TEMSIS末4碼` 改為 `TEMSIS`，值不再 `maskCode`；檔頭的個資原則改寫 |

**其餘防線一律不動**：檔案仍只落在 `out/report/`（已 gitignore、不上雲），
**終端機畫面與 `last-run.log` 仍一律只印末 4 碼**——那些才是會被截圖、被貼出來的地方。

---

## 2026-08-06　v1.16.7 解鎖判定收斂為兩個訊號：鎖頭只認「按下去的那一列」，移除按鈕數量

### 問題描述
使用者對前一版的判定提出兩點：
1. 鎖頭應該比對**點下去的那一排**變成「救護紀錄」，而不是全頁的鎖頭總數。
2. 「解鎖按鈕變少」這個訊號**永遠不會成立**（該按鈕解完之後不會消失），
   留著會不會反而造成誤判？

### 根本原因
第 2 點會。那個條件是「按鈕數變少就算成功」，平常確實不會成立，但**畫面被導走時會**：
連線逾時或系統跳錯誤頁時，解鎖按鈕會從 N 個掉到 0 個，「變少了」於是成立，
一件根本沒解到的案子會被報成已解鎖。既然它驗不到任何東西又會製造誤判，直接移除。

第 1 點是驗證的嚴謹度：全頁鎖頭總數變少只能說明「有某張被解開」，
不能說明解開的是不是你按的那張。

### 修改內容

| 檔案 | 內容 |
| --- | --- |
| `unlock.mjs` | `readLockState`（數全頁鎖頭與按鈕）改為 `readTargetRecord`：以**解鎖按鈕的序號**當錨點，用 `findPairedRows` 找出同一列的紀錄表連結，比對前後文字有沒有從「救護紀錄(鎖)」變成「救護紀錄」。按鈕序號可以當錨點，正是因為那個按鈕不會消失。按完之後讀不到那一列（畫面被導走）時一律不算成功 |
| `config.mjs` | 補上「按鈕永遠不會消失」這件事實的註解 |

### 測試
`unlock.test.mjs` 的假頁面改成走 `pairs` 配對，新增「別張解開不算數」與
「按完之後找不到那一列不算成功」兩個情境。全部 **191 項通過**。

---

## 2026-08-05　v1.16.6 解鎖成功改看「系統訊息與鎖頭」；清冊改名、TEMSIS 完整顯示、版面修正

### 問題描述
使用者當天用正式解鎖，程式回報「無法確認是否解鎖」，但他到系統看**其實已經正確解鎖**。
同時提出三項清冊調整：大標改成「有處置未勾選清冊」、TEMSIS 完整顯示、標題兩列置中且欄寬別遮住文字。

### 根本原因

**1. 解鎖判定只看一個訊號，而那個訊號不可靠。**
舊版是「按下去之後，解鎖按鈕的數量有沒有變少」。實際上這套系統按完之後
**解鎖按鈕不一定會消失**，於是真的解開了也被判成「無法確認」。
使用者描述的成功畫面其實有兩個更明確的特徵：那一列的「救護紀錄**(鎖)**」變成「救護紀錄」，
以及左上角出現紅字「已修改為未結案並解鎖」——這兩個都沒有被程式看。

**2. 清冊欄寬只依欄名計算，不看內容。**
`案件日期` 欄名只有 4 個字，值卻是 `2026/07/01 09:27:02`（19 個字元），
照欄名給寬度就被截掉。正式報表那邊本來就有依內容算寬度，兩邊各寫各的，只修好了一邊。

### 修改內容

| 檔案 | 內容 |
| --- | --- |
| `sheetLayout.mjs` | **新檔**：Excel 版面計算的純函式（顯示寬度、依「欄名＋所有資料列」算欄寬、合併標題的寬度保證）。原本 `report.mjs` 與 `ekgLists.mjs` 各算各的，抽成同一份後兩邊一起修好 |
| `pageFinder.mjs` | 新增 `findPageMarker`（`pageMarkers` 模式）：找畫面上有沒有出現指定的系統訊息。只回傳命中的字樣與那一行文字，長數字已遮蔽 |
| `config.mjs` | 新增 `UNLOCK.successMarkers`（`已修改為未結案並解鎖` 等） |
| `unlock.mjs` | `performUnlock` 改看**三個訊號、任一成立即算解開**：①畫面新出現成功訊息 ②鎖著的紀錄表變少 ③解鎖按鈕變少。訊息會先記基準，本來就在畫面上的不算數；訊息可能在 header frame，故逐個 frame 找。三個都沒動時仍如實回報，並寫出各項分別是什麼狀況 |
| `ekgLists.mjs` | 大標改為「{月份}　有處置未勾選清冊」（兩個分頁都是）、逐案清單的 **TEMSIS 完整顯示**、標題兩列置中、欄寬依內容計算；檔名改為 `心電圖-有處置未勾選清冊-…`；`buildPendingWorkbook` / `buildMissingProcedureWorkbook` 拆出來，測試可在記憶體中檢查版面 |
| `report.mjs` | 改用 `sheetLayout.mjs`；補上「合併標題放不下就把欄位加寬」——合併儲存格放不下不會溢出到隔壁，而是**直接被切掉** |

### 為什麼兩份清冊的 TEMSIS 寫法不同
「有處置未勾選清冊」要發給各分隊逐案核對，遮成末 4 碼反而不好對，且分隊本來就看得到
自己案件的完整編號，故完整顯示（使用者 2026-08-05 決定）。
「待人工確認」只是給使用者自己看件數與原因，維持只寫末 4 碼。

### 舊檔名不代為刪除
清冊改名後，同月的舊檔（`心電圖-有12導程沒勾EKG-…`）**不會被程式刪掉**——那是使用者的檔案，
可能已經手動編輯過。改為在紀錄裡提醒「舊檔不會再更新，確認過內容後可自行刪除」。

### 測試
新增 `sheetLayout.test.mjs`（10 項）、`ekgLists.test.mjs`（7 項）；
`unlock.test.mjs` 補上三個訊號各自獨立成立的情境（含「本來就有的訊息不算數」）；
`pageFinderDom.test.mjs` 的假頁面加上那行紅字，實測 `findPageMarker`。
全部 **190 項通過**（原 167）。

---

## 2026-08-05　v1.16.5 「有12導程沒勾EKG」清單併入正式流程，用來提醒同仁點處置

### 問題描述
使用者要求：心電圖報表輸出時，把「有上傳 12 導程、但沒勾 EKG檢查」的案件
**單獨匯出一份表**，用來提醒同仁記得點選急救處置。

原本這份只有診斷指令 `ekg-diag` 才會產出，不會出現在每月的例行報表裡。

### 修改內容

| 檔案 | 內容 |
| --- | --- |
| `ekgLists.mjs` | **新檔**：心電圖流程的兩份附帶清單（待人工確認、有12導程沒勾EKG）。原本 `writePendingList` 住在 `ekgVerify.mjs`、另一份住在 `ekgDiagnose.mjs`，各寫各的；抽出來後正式流程與診斷指令共用同一支實作，格式不會兩邊各長各的 |
| `aggregate.mjs` | 新增 `rowsNotIn`（依某欄取差集的純函式）。**空鍵的列一律排除**——匯出檔常見表尾合計與空行，不排除的話一堆空鍵會被當成「不在另一份裡」而全部混進結果 |
| `index.mjs` | `runEkgFlow` 一併產出這份清單；結束時列出「這次產出的檔案」 |
| `ekgDiagnose.mjs` | 改用共用的 `rowsNotIn` 與 `writeMissingProcedureList`，刪掉自己那份 |

### 清單格式（因為用途是「提醒各分隊」，所以做兩個分頁）
| 分頁 | 內容 |
| --- | --- |
| `各分隊件數` | 合計 ＋ 各分隊漏勾件數，**依件數由多到少排序**——要提醒誰、提醒幾件，一眼看得到 |
| `逐案清單` | 分隊｜案件日期｜TEMSIS末4碼，拿去系統核對用 |

不必為了這份清單多查一次系統：兩份匯出檔在主流程裡本來就都在手上，取差集即可。

### 個資
清單放在 `out/report/`（該層的規範是「內容可以安全帶著走」），因此
**TEMSIS 只寫末 4 碼**——分隊＋案件日期＋末 4 碼已足以把案件找回來。

### 驗證
`npm run tool:ems:test` **167 項全數通過**（原 164 項）。
另以假資料實際產檔驗證：有勾 EKG檢查的案件確實被排除、統計分頁依件數排序、
TEMSIS 只留末 4 碼。

---

## 2026-08-05　v1.16.4 查詢條件改為限定「已結案＋送醫」

### 問題描述
使用者提出：查詢時應該比照第 1 章，在進階搜尋內選「送醫」、救護狀態選「已結案」。

### 為什麼要改（差的不是數字，是那一件）
實測差異極小——勾EKG檢查 243→242、12導程 285→284，**各只少 1 件**。
但使用者接著問了關鍵問題：待人工確認清單上那件「讀不到到院時間」的案子，
會不會就是因為沒送醫才沒有送達醫院時間？

兩邊都是「剛好 1 件」，極可能是同一件。未運送的案件本來就沒有到院時間可比，
留在母體裡只會變成「無法判定」，白白多一件要人工判的案子。
加上條件等於**順手解決掉唯一的資料問題**，同時與第 1 章同口徑，兩份報表的母體可互相對照。

### 修改內容

| 檔案 | 內容 |
| --- | --- |
| `config.mjs` | 新增 `EKG.baseCriteria`＝`{ rescueStatus: 已結案, transport: 送醫 }`，直接沿用 `QUERY_CRITERIA` 的代碼 |
| `ekgScrape.mjs` | `applyBaseCriteria` 的預設值改取自 `EKG.baseCriteria`；用 `??` 而非 `\|\|`，**空字串是「刻意不限」，不可被預設值蓋掉** |
| `ekgDiagnose.mjs` | 診斷要量「不限」與「加條件」兩種，因此兩邊都**明確指定**，不靠預設值——預設值哪天改了，量出來的東西就會變成另一件事 |
| `ekgVerify.test.mjs` | 新增 2 項設定守門測試（基準條件不可被改回不限、上傳只認檔案類型欄、重試次數 ≥2） |

### 順手修掉一個殭屍程序的 bug
使用者回報「網頁過期了」，查看時發現上一輪逾時後**留了兩個 node 程序與一個 Chrome 視窗**。

原因：`startSession()` 開了瀏覽器之後若登入逾時，錯誤往外拋，
而呼叫端 `withSession` 是在 try **之外**呼叫它的，那個 `finally` 根本不會執行——
於是沒有人關瀏覽器，readline 也沒關，事件迴圈一直有事做，
**訊息印完了程序卻不會結束**。這正是最常發生的失敗（等驗證碼逾時）。

兩處都補：`startSession` 從瀏覽器開起來那一刻起自己收拾；
`index.mjs` 最後的 `finally` 加上 `closePrompt()` 當最後一道保險。

### 驗證
`npm run tool:ems:test` **164 項全數通過**（原 162 項）。

實跑 `ekg --limit=5`（2026-07）確認新條件生效：

| 項目 | 結果 |
| --- | --- |
| 查詢條件 | `救護狀態＝已結案`、`送醫情形＝送醫` 都回讀確認 |
| 件數 | 有勾EKG檢查 **242**、有12導程 **284**（原 243／285，與診斷預測一致） |
| 分母（聯集） | **325 件**（原 326） |
| 逐案查核 | 5/5 判定為「到院前」 |
| 舊的待人工確認清單 | 正確自動刪除（這次 0 件待確認） |

⚠ v1.16.3 與本版的改動**尚未跑過完整月份**，需重跑一次月度報表才會得到最終數字。

---

## 2026-08-05　v1.16.3 上傳清單只認「檔案類型」欄；失敗自動重試；查明 83 件的成因

### 一、只認「檔案類型」欄（使用者指正）
原本判斷「這一列是不是 12 導程」是比對**整列文字**，這有洞。實測資料就有兩種會矇混過關：

| 列 | 檔案類型 | 檔案說明／備註 |
| --- | --- | --- |
| 3 | 12導程心電圖 | `ZOLL12導程附檔上傳(JSON檔)` ← 備註也含「12導程」 |
| 4 | **其他** | `12導程操作說明書` ← **會被誤算成有做** |

改為只認 `檔案類型` 欄的值（`EKG.verify.fileTypeColumns`）。
`findRowsWithColumnValue` 新增 `valueMarkers` 參數；`openPanelRows` 改為**注入式探測**，
比對規則交給呼叫端決定。DOM 測試加入第 4 列那種誘餌釘住。

### 二、逐案查核失敗自動重試
2026-08-04 跑完整月 285 件、8 件判定不出來，其中 **6 件是暫時性失敗**
（找不到查詢按鈕 ×3、連結在點擊當下消失 ×1、紀錄表 60 秒沒開出來 ×1、查不到案件 ×2）。
新增 `EKG.verify.maxAttemptsPerCase`＝3。**只重試「跑到一半出錯」**；
判定為「到院後」或「查不到案件」是結論不是失敗，不重試。

真正的資料問題只有 1 件：內壢某案的「送達醫院時間」是空白的，
抓值時抓到後面兩個欄位標題（`離開醫院時間 返隊待命時間`），沒有到院時間可比。

### 三、實測：加不加「已結案＋送醫」幾乎沒差
使用者提出查詢時是否該比照第 1 章限定條件，實測（2026-07）：

| 條件 | 不限 | ＋已結案＋送醫 | 差 |
| --- | --- | --- | --- |
| 勾 EKG檢查 | 243 | 242 | −1 |
| 12 導程心電圖 | 285 | 284 | −1 |

**各只差 1 件**，證實這批案件本來就幾乎全是已結案且送醫，加不加都不影響結果。

### 四、查明「有 12 導程卻沒勾 EKG檢查」83 件的成因
由第三段可直接推論：285 件裡只有 1 件不是已結案＋送醫，
因此**「未結案／未運送」的假設可以排除**——這 83 件幾乎全是已結案且送醫的正常案件。

成因是**急救處置漏勾**：ZOLL 監視器會自動把心電圖上傳（備註寫著「ZOLL介接心電圖」），
但**不會自動把急救處置的「EKG檢查」勾起來**，那要人手動勾。
83 件散在 32 個分隊（蘆竹 9、山峰 6、龜山 5、龍潭 5…），不集中在少數單位，
屬全局性的填寫習慣，不是某一隊的問題。

`ekg-diag` 新增第三、四段分析，並輸出
`out/report/心電圖-有12導程沒勾EKG-{月份}.xlsx`（分隊｜案件日期｜TEMSIS末4碼）供回系統抽查。

### 診斷指令的效率與可維護性
- 原本要跑 9 次查詢，合併重複條件後**只跑 5 次**，省下約 4 分鐘的等待。
- 新增 `out/probe/匯出檔欄名.txt`：匯出檔有 243 欄、欄名與畫面標籤未必相同，
  這次要找「救護狀態」欄就因為沒有這份清單而卡住。**只有欄名，不含資料**。
- 找不到欄位時會列出「名字相近的欄位」，不必再登入重跑一次。

### 驗證
`npm run tool:ems:test` **162 項全數通過**（原 158 項）。
`ekg-diag` 實跑通過，A/B/C 三個數字與 2026-08-04 完全一致（243／285／202），可重現。

---

## 2026-08-04　v1.16.2 心電圖分母改取聯集，查核順序改為「上傳為主、傳輸紀錄後備」

### 問題描述
v1.16.1 的診斷量出「EKG檢查 243 件、12導程 285 件、交集只有 202 件」——
兩個條件**互有出入，誰都不是誰的子集合**（83 件有做卻沒勾、41 件勾了卻沒 12 導程）。
用任一邊當分母，都會把另一邊獨有的案件排除在評比之外。

### 使用者決定（2026-08-04）
| 項目 | 決定 |
| --- | --- |
| 分母 | **取聯集**：有勾 EKG檢查「或」有 12 導程心電圖的案件數 |
| 上傳時間 | **上傳為主，上傳沒有才回頭查傳輸紀錄** |

### 修改內容

| 檔案 | 內容 |
| --- | --- |
| `aggregate.mjs` | 新增 `countUnionBySquad`：以 TEMSIS 去重取聯集（系統的查詢條件做不出 OR，只能在本機做）；分隊不一致時回報衝突而非默默挑一個 |
| `index.mjs` | 分母改用聯集；「分子比分母多」的檢查改為**數學不變式**（分子是分母的子集合，超過只可能是去重失敗） |
| `ekgVerify.mjs` | 查核順序改為「案件內部的上傳 → 傳輸紀錄」；新增 `readTransmissionEkgTime`，從傳輸紀錄的 **EKG 欄**取量測時間 |
| `pageFinder.mjs` | 新增 `findRowsWithColumnValue`：找「某一欄有值」的列（傳輸紀錄的 EKG 是欄位標題，用文字找列永遠找不到） |
| `config.mjs` | 新增 `transmissionEkgColumns`／`transmissionTimeLabels`；報表欄名改為「EKG或12導程案件」 |

### 為什麼傳輸紀錄要用「找欄位」而不是「找文字」
上傳清單是**一列一個檔案**，列裡直接寫著「12導程心電圖」，用文字找列即可；
傳輸紀錄是**生命徵象量測表**，EKG 是欄位標題、資料列裡放的是量測數值，
用文字找列一輩子也找不到（v1.16.0 就是栽在這裡）。

欄名比對用**完全相等**：`EKG` 若用包含比對會連「EKG判讀狀態」一起命中，
而那一欄每列都有值，會把整張表都當成做過心電圖（已由 DOM 測試釘住）。

### 效能
傳輸紀錄按下去會把查詢結果整個導走，因此排到最後。
先走它的話每件多花 30 秒逾時 ＋ 十幾秒重新查詢。
改序後**實測每件 18 秒**（原約 90 秒），285 件由 7~9 小時降到 **約 1.5 小時**。

### 驗證
`npm run tool:ems:test` **158 項全數通過**（原 149 項）。
新增 4 項聯集測試 ＋ 5 項 DOM 測試（傳輸紀錄的欄位定位、誘餌欄不誤中、只回傳指定欄位）。

### 實跑驗證（2026-08-04 晚間，2026-07 資料）
`ekg --limit=5` 全部通過：

| 項目 | 結果 |
| --- | --- |
| 分母（聯集） | **326 件**＝有勾EKG檢查 243 ∪ 有12導程 285（＝243+285−202，與診斷量到的交集完全吻合） |
| 逐案查核 | **5/5 判定為「到院前」**，全部走「案件內部的上傳」，沒有一件需要回頭查傳輸紀錄 |
| 每件耗時 | **18 秒**（改序前約 90 秒）→ 285 件約 **1.5 小時** |
| 試跑不寫檔 | 正確：只印終端機表格，沒有產生 xlsx |
| 原始明細 | 已自動刪除 |

順帶修掉一個小問題：這次 0 件待確認，但**上一輪失敗留下的「待人工確認」舊檔沒被清掉**，
一份寫著「5 件判定不出來」的清單躺在 `out/report/` 裡看起來像是最新結果。
改為沒有待確認案件時一併刪除舊檔。

---

## 2026-08-04　v1.16.1 心電圖流程首次實跑：修好逐案查核，並查明目標畫面的真面目

### 問題描述
v1.16.0 是在沒看過實際畫面的情況下寫的。第一次實跑（2026-08-04）**5 件全部判定失敗**，
訊息只有「讀不到 12 導程的上傳時間」，完全看不出原因。

### 根本原因
查詢條件區裡本來就有一個寫著「**12導程心電圖**」的勾選框。
程式按下「傳輸紀錄」後去畫面上找「含 12導程 的那幾列」，第一個就命中**查詢條件那一列**——
那一列當然沒有時間，於是每一件都失敗。錯誤訊息還把責任推給「讀不到上傳時間」，
與真正的原因（找錯了列）無關。

### 修改內容

| 檔案 | 內容 |
| --- | --- |
| `ekgVerify.mjs` | `openPanelRows` 先記下**按下去之前**畫面上有哪些命中列，之後只認「按下去之後才變出來的」；補上診斷訊息（按鈕找到沒、幾列、欄位叫什麼）；按了沒反應時留一次結構快照 |
| `pageFinder.mjs` | 新增 `listTableHeaders`（只取標題列，資料列不碰） |
| `index.mjs` | 分子不完整（`--limit`／`--no-verify`／中途中止）時**不寫出 Excel**；「分子比分母多」的檢查改用**原始件數** |
| `ekgDiagnose.mjs` | **新檔**：`ekg-diag` 指令，一次登入問完「條件關係」與「畫面長什麼樣」 |
| `捷徑/不常用/心電圖-查條件與畫面.bat` | **新增** |

修正後同一批案件 **3/3 全部判定成功**。

### 實跑量到的東西（2026-07 資料）

| 項目 | 值 |
| --- | --- |
| EKG檢查勾選框 | `#_chkCBG16`（旁邊文字完全相符） |
| 心電圖下拉 | `#_selEKG`，12導程心電圖＝value `1`；另有 全部／到院前OHCA／到院後OHCA |
| 匯出檔到院時間欄 | **「送達醫院時間」**（100% 解析得出時間） |
| A 有做 EKG檢查 | 243 件 |
| B 有 12 導程心電圖 | 285 件 |
| **C 交集** | **202 件** |
| 有 12 導程但沒勾 EKG檢查 | **83 件** |
| 勾了 EKG檢查但沒有 12 導程 | 41 件 |

**兩者互有出入，誰都不是誰的子集合**，分母要用哪一個是業務定義問題，待使用者決定。

### 查明「傳輸紀錄」與「上傳」的差別（本次最重要的發現）

| 畫面 | 實際內容 |
| --- | --- |
| 查詢結果列的**傳輸紀錄** | **生命徵象量測紀錄**：量測時間｜儀器｜呼吸｜脈搏｜血壓｜SpO2｜血糖值｜體溫｜**EKG**｜AI 判讀狀態｜AI 輔助判讀。EKG 是**一個欄位**，不是一列檔案 |
| 案件內部的**上傳** | 檔案清單：項次｜**上傳時間**｜**檔案類型**｜上傳者｜檔案連結｜檔案說明／備註。實測有兩列 `檔案類型=12導程心電圖`，備註寫著「ZOLL介接心電圖」 |

「ZOLL」是監視器廠牌，**證實設備自動上傳的東西也會出現在「上傳」裡**（與使用者的推測一致）。
另外實測**案件內部沒有「傳輸紀錄」按鈕**，它只存在於查詢結果那一列。

> ⚠ 因此原本「用文字找含 12導程 的列」的作法對傳輸紀錄無效：
> 它的 EKG 是欄位標題，資料列裡是量測數值。要用它必須改成
> 「找 EKG 那一欄有值的列，取量測時間」。

### 效能問題（待處理）
每件目前約 90 秒，其中 **30 秒白等傳輸紀錄逾時、十幾秒重新查詢**（它會把查詢結果導走）。
285 件約需 7~9 小時；改走「先看上傳」可降到 3~4 小時。

另外實測發現**登入狀態沿用實際上沒有作用**：相隔 7 分鐘再跑就顯示
「上次的登入狀態已失效（多半是伺服器端逾時）」，仍需重打驗證碼。

### 驗證
`npm run tool:ems:test` 149 項全數通過；離線另以假資料驗過
「解析匯出檔 → 分隊彙總 → 產出兩份 Excel」整條流程。

---

## 2026-08-03　v1.16.0 新增「12 導程心電圖到院前傳輸率」，與預警報表合併為月度報表輸出

### 問題描述
使用者要一份新的統計：**各分隊「12 導程心電圖在到院前就傳出去」的比率**，
並希望它與既有的救護預警統計合併成一個「月度報表輸出」的 `.bat`。

人工作法：查 EKG 檢查的件數當分母 → 查 12 導程的件數 → **每一件點開看到院時間，
再去傳輸紀錄或「救護紀錄(鎖)→上傳」看上傳時間**，上傳在到院後的就不算數。

### 根本原因（為什麼分子非得逐案查核不可）
系統的「12導程心電圖」查詢只回答「有沒有做」，**不回答「什麼時候傳出去的」**。
到院前與到院後傳輸在查詢結果上長得一模一樣，因此分子無法只靠查詢條件取得。

### 使用者決定的規則（2026-08-03）
| 項目 | 決定 |
| --- | --- |
| 分母查詢條件 | **救護狀態與送醫情形都不限**，只設查詢期間（與第 1 章的「已結案＋送醫」不同口徑） |
| 上傳時間兩處都找不到 | **另外列成清單交給人工判定**，先不計入分子 |
| 產出形式 | **兩個獨立的 Excel 檔**，既有預警報表的檔名與格式完全不動 |
| 增減試算表 | EKG 報表**不套用**（那份是為到院前預警維護的） |

### 修改內容

| 檔案 | 內容 |
| --- | --- |
| `tools/ems-report/config.mjs` | 新增 `EKG`（欄位定位字樣、查核設定）與 `REPORT_PROFILES`（alert／ekg 兩份報表的內容）；`REPORT_FORMAT` 改為只留共用樣式 |
| `tools/ems-report/ekgScrape.mjs` | **新檔**：定位 EKG 勾選框與心電圖下拉、設定兩次查詢條件、查詢與匯出 |
| `tools/ems-report/ekgVerify.mjs` | **新檔**：逐案查核、進度檔存讀、待人工確認清單、分隊彙總 |
| `tools/ems-report/timeParse.mjs` | **新檔**：日期時間解析與先後比較（純函式） |
| `tools/ems-report/caseFlow.mjs` | **新檔**：把 `unlock.mjs` 內通用的案件層級頁面操作抽出來共用 |
| `tools/ems-report/pageFinder.mjs` | 新增 `findCheckbox`／`findSelectByOption`／`findMarkedRows` 與兩個排查用清單 |
| `tools/ems-report/formFill.mjs` | 新增 `setCheckbox`（含回讀驗證、收合欄位直接寫入） |
| `tools/ems-report/report.mjs` | 改為吃 profile：版面共用，標題／分頁名／欄名依報表種類切換；比率欄改為「最後一欄」不寫死 |
| `tools/ems-report/aggregate.mjs` | 新增 `resolveColumnByNames`（通用欄名比對） |
| `tools/ems-report/probe.mjs` | 探測結果補上每個欄位／下拉**旁邊的文字**（沒有這個就無從得知哪個勾選框是 EKG） |
| `tools/ems-report/index.mjs` | 新增 `ekg`、`monthly` 兩個指令與 `--limit=N`、`--no-verify` |
| `tools/ems-report/scrape.mjs` | `runQuery`／`exportExcelWithRetry` 改為匯出，供心電圖流程共用 |
| `捷徑/月度報表輸出.bat` | **新增**（每月例行就用這個） |
| `捷徑/不常用/心電圖傳輸統計-試跑5件.bat` | **新增**：只查核 5 件，確認判斷正確再跑整月 |

### 實作上的重點取捨

**欄位定位**：「EKG檢查」勾選框與「心電圖」下拉都不在既有探測結果裡
（探測檔的 22 個下拉沒有心電圖；400 多個勾選框的 id 全是 `_scarcbc040102` 這種代碼）。
因此改以畫面文字定位，並用**選項文字反推**心電圖是哪一個下拉。

**逐案查核要能中斷續跑**：幾百件要跑一兩個小時，
每完成一件就寫一次進度檔，連續 5 件判定不出來就中止。

**看不懂就不猜**：時間解析在「樣式對上但數值不合理」「只有時分又相差過久（可能跨日）」
「兩個時間完全相同」時一律回報無法判定，進人工確認清單，而不是猜一個結果。

### 用假頁面測出來的兩個真 bug
新增 `pageFinderDom.test.mjs`：在**真的瀏覽器**裡用一張自己造的假頁面測定位邏輯
（目標系統不能拿來反覆試，而這段程式碼是送進瀏覽器執行的，一般單元測試涵蓋不到）。
第一次執行就抓到兩個會讓報表默默算錯的問題：

1. **勾選框選錯**：版面是 `<td><input A>氣管內管</td><td><input B>EKG檢查</td>`，
   A 讀得到隔壁格的「EKG檢查」，又排在 document 前面而搶先命中。
   → 比對分數加入**距離分級**：自己的標籤勝過隔壁格的標籤。
2. **把查詢表單當成上傳紀錄**：查詢頁的心電圖下拉本身就有一個叫「12導程心電圖」的選項，
   於是那一整列查詢條件被當成一筆 12 導程的上傳紀錄。
   → 取列文字時移除 `<select>/<option>`。

### 個資上的處理
- 進度檔含完整 TEMSIS，只落在 `out/raw/`，**與匯出明細一起刪除**。
- `findMarkedRows` 只回傳命中「12導程」的那幾列，每格截斷、長數字遮蔽。
- 待人工確認清單放在 `out/report/`，因此 **TEMSIS 只寫末 4 碼**；
  分隊＋案件日期＋末 4 碼已足以把案件找回來，不必讓完整編號進到會被轉寄的檔案。

### 驗證
`npm run tool:ems:test` **149 項全數通過**（原 110 項）。新增：
`timeParse.test.mjs` 14 項、`ekgVerify.test.mjs` 12 項、`pageFinderDom.test.mjs` 13 項，
並改寫 `report.test.mjs` 以涵蓋兩份 profile。

⚠ **尚未對實際系統實跑**：本章是在沒看過那兩個欄位與傳輸紀錄畫面的情況下寫的。
所有定位都寫成「找不到就中止並列出這一頁實際有什麼」，失敗時另存結構快照。
第一次請先跑 `不常用/心電圖傳輸統計-試跑5件.bat`，依回報調整 `config.mjs` 的 `EKG`。

### 連帶更新
`TOOLS_SPEC.md` 升至 v1.16.0：**新增第 3 章（心電圖）與第 4 章（月度報表輸出）**，
並更新 0.4 捷徑清單、1.2 指令表、1.5／1.6／2.8 各節。

網頁的 `/tools` 說明頁（`ToolsPage.tsx`）改列四項，並**更正兩處已經過時的說明**：
到院前預警的母數寫成「總案件數」（實際是「送醫案件數」，v1.11.2 起就加了送醫條件），
以及解鎖工具仍寫「試跑中、不會真的按下調整為未結案」（v1.14.0 已開放正式解鎖）。
`SPEC.md` 隨之升至 v1.12.3（第 4 章補上工具清單與「配置驅動」的說明）。

---

## 2026-08-02　v1.15.0 登入一次可沿用，短時間內再跑不必重打驗證碼

### 問題描述
使用者提出：驗證碼每次跑都要打，很煩，能不能改成由程式自動處理。

### 處理方式與取捨
**驗證碼自動辨識不做。** 那是來源系統用來確認「操作的是人」的機制，
把它自動解掉等於繞過對方的防自動化控制，這不是使用端能自行決定的事
（本專案自 `session.mjs` 建立起即載明此原則，TOOLS_SPEC 0.3 亦有）。

改為解決真正的痛點：**不必每一輪都重新登入**。

### 根本原因
每次執行都建立全新的 `BrowserContext`（沒有任何 cookie），
所以即使十分鐘前才登入過，系統一律視為未登入而再次要求驗證碼。
使用者本人其實已經解過驗證碼了，只是那個結果被丟掉。

### 修改內容

| 檔案 | 內容 |
| --- | --- |
| `tools/ems-report/config.mjs` | 新增 `SESSION_STATE`：檔案位置 `.auth/state.json`、保存上限 8 小時、沿用試探逾時 15 秒 |
| `tools/ems-report/session.mjs` | 新增 `loadSessionState` / `saveSessionState` / `clearSessionState` / `tryReuseSession`；`startSession(options)` 支援 `freshLogin`；登入邏輯抽成 `performLogin` |
| `tools/ems-report/index.mjs` | 新增 `--fresh-login`（任何指令皆可用），`withSession` 轉傳 |
| `.gitignore` | 新增 `tools/**/.auth/` |
| `scripts/make-portable.ps1` | 註解與訊息補上「不會複製 `.auth/`」 |
| `tools/ems-report/session.test.mjs` | 新增 9 個測試（總數 99 → 108） |

流程：進站後若帶著保存的狀態且**登入頁沒出現、主畫面 frameset 也建得起來**，
即判定沿用成功並跳過登入；否則安靜退回正常登入（刪舊檔、重新進站、本人輸入驗證碼）。
登入成功後寫一次檔，**關閉瀏覽器前再寫一次**（cookie 可能在這一輪被伺服器換過）。

### 安全上的處理
保存的 cookie 等同登入憑證，因此：

- 只寫到 `tools/ems-report/.auth/`，已加入 `.gitignore`；
- 可攜版打包只複製 `*.mjs` 與 README，天然不會帶走；
- 超過 8 小時即不再沿用（伺服器多半更早就讓 session 過期）；
- 狀態怪異時用 `--fresh-login` 強制重登。

### 驗證
`npm run tool:ems:test` 108 項全數通過。新增測試涵蓋：存讀往返、自動建資料夾、
檔案不存在、超過期限、內容毀損、重複刪除，以及 `tryReuseSession` 的三種情形
（登入頁還在／主畫面就緒／主畫面等不到）。

### 連帶更新
`TOOLS_SPEC.md` 升至 v1.15.0（0.3 表格、0.6 可攜版、**新增 0.8 節**、1.2 指令表、1.3 流程）；
`TODO.md` 第 1.6 節註記：遠端方案的「驗證碼轉發」可因本次變更**降級為之後才做的加強項**，
改以「沒有登入狀態就回報 `needsLogin`」起步，省下最難的一段。

---

## 2026-08-02　v1.14.1 整理捷徑資料夾

### 問題描述
捷徑累積到 8 個，使用者反映太多、想只留實際會用到的。

### 修改內容
使用者選擇「不常用的收進子資料夾，不要刪」，只有一個真的移除：

| 捷徑 | 處置 | 理由 |
| --- | --- | --- |
| `救護預警統計.bat` | 留在外層 | 每月報表 |
| `解鎖救護紀錄表.bat`（試跑） | 留在外層 | 系統改版或第一次跑時先試跑 |
| `正式解鎖救護紀錄表.bat` | 留在外層 | 實際解鎖 |
| `設定登入帳密.bat` | 留在外層 | 換電腦、改密碼時要用 |
| `建立可攜版.bat` | → `不常用/` | 要拿去不能裝 Node.js 的電腦時才用 |
| `救護預警統計-設定用.bat` | → `不常用/` | 目標系統改版才用 |
| `檢查增減試算表.bat` | → `不常用/` | 試算表讀不到時的排查 |
| `啟動業務管理系統.bat` | **移除** | 跑的是本機版網站（`npm start`），使用者日常一律開線上網址 |

- **搬動批次檔必須同步改相對路徑**：批次檔靠 `cd /d "%~dp0.."` 回到專案根目錄，
  多包一層資料夾就要寫成 `"%~dp0..\.."`；`建立可攜版.bat` 內呼叫 `.ps1` 的那行同理。
  已用 PowerShell 實際解析路徑驗證（`package.json`、`scripts/make-portable.ps1` 都找得到）。
- 新增 `捷徑/不常用/說明.txt`（UTF-8 with BOM，記事本開啟不亂碼）交代各自用途。
- 同步更新 `SPEC.md`（移除該捷徑的安裝說明）與 `TOOLS_SPEC.md`（0.4／1.2／2.3 的捷徑表）。

### 附帶確認（使用者詢問帳密安全性）
`設定登入帳密.bat` 存的是**緊急救護管理系統**（`emsdt.tyfd.gov.tw`）的登入帳密，
統計與解鎖兩個工具共用。確認結果：

- 存放位置：`tools/ems-report/.env`，**已被 `.gitignore` 排除**，
  且 `git log --all -- tools/ems-report/.env` 為空——**從未進過版控**。
- 目前該檔**根本不存在**（紀錄檔顯示「帳號：(未設定)（請自行輸入）」），使用者尚未設定。
- 紀錄檔只印遮蔽後的帳號（`maskAccount`，如 `a****9`），密碼完全不印。
- 可攜版打包時不會複製 `.env`（見 0.6），隨身碟遺失也不會外洩。
- 唯一風險是**檔案在本機是明文**：別人能操作這台電腦就看得到。不想留就別填，每次自己輸入。

---

## 2026-08-02　v1.14.0 開放正式解鎖，並在結束時列出「這次動了哪幾件」

### 背景
v1.13.11 之後的試跑（02:40）兩筆都正確定位：

```
✅ …0301  已定位  中壢92（中壢分隊）  第 1 張相符
        第 2 張「救護紀錄」沒有鎖頭，已是未結案，略過不開
✅ …3302  已定位  龍岡92（龍岡分隊）  第 2 張相符
共 2 筆：定位成功 2 筆、其餘 0 筆需確認
```

沒有任何一張「打不開」，第 1 筆從進入案件到比對完只花 3 秒（先前約 20 秒）。
使用者據此決定開放正式解鎖，並明確指定：**中途不要攔他確認**，
但**結束時要列出這次到底動了哪幾件**（日期時間＋車輛＋第幾張）。

### 修改內容
- 新增 `捷徑/正式解鎖救護紀錄表.bat`（純 ASCII）：呼叫 `unlock --execute`，
  畫面明確標示 LIVE MODE 與「無法復原」，並說明誤點沒關係——
  沒貼 TEMSIS、沒登入就什麼都不會發生。
- `unlock.mjs` 新增 `printUnlockedList()`：正式模式結束時單獨列出實際解鎖的幾筆，
  格式為「日期時間　車輛（分隊）　第 N 張紀錄表　TEMSIS 末 4 碼」。
  上方總表混著各種狀態、說明又長，動過的幾筆容易被淹沒。
- `unlock.test.mjs`：新增 2 個測試（解鎖清單要有日期／車輛／第幾張，
  且沒解鎖的案件不可混進清單；試跑不印清單並明說沒有解鎖）。

### 安全設計未變
「不確定就不動手」的每一條都保留：比對不到、多張都相符、相符那列沒按鈕、
有鎖頭的張數沒掃完——一律略過不解。解完仍會回讀確認按鈕數量真的變少。

### 驗證
`npm run tool:ems:test` → 99 tests / 99 pass。

---

## 2026-08-02　v1.13.11 那張打不開的紀錄表根本沒鎖，不是解鎖目標

### 問題描述
追查「同一件案子的第 2 張紀錄表怎麼點都打不開」。
使用者提出的關鍵反證：另一件案子的第 2 張正常開啟，而且正是目標——可見與第幾張無關。

### 根本原因
v1.13.10 補的兩行診斷一次講清楚了：

```
配對結果：第1張「救護紀錄(鎖)」、第2張「救護紀錄」、第3張「救護紀錄(鎖)」、第4張「救護紀錄(鎖)」
被導走後的畫面：救護紀錄｜上傳｜OHCA登錄｜回查詢頁面｜新增｜確定｜取消｜修改｜儲存｜匯出Pdf…
```

**第 2 張的按鈕沒有鎖頭**，其他三張都有。也就是：

| 按鈕文字 | 意義 | 點下去 |
| --- | --- | --- |
| `救護紀錄(鎖)` | 已結案，鎖住 | 另開視窗顯示 PDF |
| `救護紀錄` | **尚未結案** | 進入紀錄表**編輯畫面**（新增／修改／儲存），不會有 PDF |

所以那張「打不開」不是故障——它根本沒鎖，**也就不可能是解鎖目標**
（解鎖＝把已結案調整為未結案）。程式卻還是去點它，才會被帶進編輯畫面、
接著又得重新進入案件，白繞一大圈。

### 修改內容
- `config.mjs`：新增 `UNLOCK.buttonTexts.lockedRecordMarker`（`'鎖'`），
  並把上述兩種按鈕的差異寫進註解。只比對「鎖」字而不比對整個 `(鎖)`，
  是為了不被全形／半形括號的差異絆倒。
- `unlock.mjs`
  - 新增 `isLockedRecord()`：**讀不到按鈕文字時一律當成鎖住的**，
    寧可多開一張比對，也不要把真正的目標略過。
  - 逐張比對時，沒鎖頭的直接略過不點，並在紀錄檔說明原因。
  - 這些略過的張數**不影響能不能動手**（它們本來就不是候選），
    但會在結果說明中交代「第 N 張沒有鎖頭（已是未結案），不是解鎖目標故未比對」。
  - 整件案子都沒有鎖頭時，明說「沒有需要解鎖的對象」。
- `unlock.test.mjs`：新增 3 個測試（沒鎖頭不開它也不擋定位／讀不到文字時寧可多開／
  全部沒鎖頭）；既有兩個測試的假資料改用實際的 `救護紀錄(鎖)` 文字。

### 效果
使用者那筆（TEMSIS …0301）下次跑就會是 **✅ 已定位**：
第 1 張相符且有鎖頭，第 2 張略過不點（省下被導走與重進案件的 20 秒），
第 3、4 張照常比對。

### 驗證
`npm run tool:ems:test` → 97 tests / 97 pass。

---

## 2026-08-02　v1.13.10 補上「那一張為什麼打不開」的診斷線索

### 問題描述
v1.13.9 的修正已生效（試跑 02:11）：第 2 張 3 秒內就判定、自動重新進入案件、
第 3、4 張都正常比對完（`0303`／`0304` 不相符），出勤車輛也讀到了（中壢92）。
但**第 2 張本身仍然打不開**，且使用者提出關鍵疑問：
> 第 2 筆案件明明要開到第 2 張才抓得到，它為什麼開得起來？

### 現況判斷
「開不開得起來」與**第幾張無關**，是那一張本身的問題：

| 案件 | 張數 | 結果 |
| --- | --- | --- |
| …3012 | 4 張 | 第 1 張 ✅、**第 2 張打不開**、第 3、4 張都讀到（不相符） |
| …3016 | 2 張 | 第 1、2 張都讀到，**第 2 張正是目標** |

目前的紀錄檔還不足以指認那張哪裡不同（快照依個資規範只存表格結構，不存列內容），
因此本次先補齊診斷，不猜著改判斷邏輯。

### 修改內容
- `unlock.mjs`
  - 配對結果改為印出**每張紀錄表的按鈕文字**（`第1張「救護紀錄(鎖)」→第1個按鈕`）。
    某張打不開時，這是判斷「它跟其他張哪裡不同」的第一線索；文字屬畫面結構且已遮蔽長數字。
  - 畫面被導走時，先記下**被導走後那個畫面可點的東西**並存一份結構快照
    （`解鎖-紀錄表把畫面導走`），再回頭重新進入案件。
  - 「打得開的都不相符、且只剩一張沒掃到」時，明講**你要的很可能就是第 N 張**——
    仍然不動手（沒親眼比對過就不算數），但讓人知道該去看哪一張。
- `unlock.test.mjs`：新增 1 個測試（目標剛好是打不開那張時，說明要點出「很可能是第 N 張」）。

### 驗證
`npm run tool:ems:test` → 94 tests / 94 pass。

### 下一步
下次試跑的紀錄檔會直接顯示第 2 張的按鈕文字與被導往的畫面，屆時即可對症處理
（可能方向：那張若是「編輯中／未完成」的紀錄表，被導往的編輯畫面上通常就有 TEMSIS，
可以直接在該畫面比對，不必開 PDF）。

---

## 2026-08-02　v1.13.9 紀錄表按下去會把畫面導走，後面幾張因此連環失敗

### 問題描述
v1.13.8 上線後的試跑（16:16），紀錄檔終於把完整經過寫出來：

```
第 1 張：****0301  ✅ 相符
⚠ 第 2 張：打不開（按下「救護紀錄(鎖)」後 60 秒內沒有出現紀錄表）
⚠ 第 3 張：打不開（找不到第 3 個「救護紀錄(鎖)」按鈕，畫面可能已改版）
⚠ 第 4 張：打不開（找不到第 4 個「救護紀錄(鎖)」按鈕，畫面可能已改版）
⚠ 讀不到出勤車輛　案件內部表格的欄位：(讀不到表格)
```

### 根本原因
第 3、4 張是**立刻**失敗（時間戳只差 4 毫秒），而且連案件內部的表格都讀不到——
這代表點下第 2 張之後，**畫面已經不在案件內部了**。

也就是說：那一張紀錄表按下去不是另開視窗，而是把案件內部的畫面整個換掉。
於是第 2 張空等滿 60 秒（等一個永遠不會出現的新視窗），
第 3、4 張則是在已經被換掉的畫面上找按鈕，當然找不到；
最後要讀出勤車輛時，表格也早就不在了。

原本的「找不到按鈕→畫面可能已改版」訊息因此完全誤導——系統沒有改版。

### 修改內容
- `config.mjs`：新增 `abortCheckDelayMs`（3 秒），按下按鈕多久後開始檢查畫面是否被導走。
- `recordSheet.mjs`：`openRecordSheet()` 新增 `shouldAbort` 選項，等待迴圈每輪檢查一次，
  一旦回報「被導走」就立刻放棄等待並如實說明原因（不再空等 60 秒）。
- `unlock.mjs`
  - 新增 `hasCaseDetail()`（`waitForCaseDetail()` 改用它，不重複邏輯）：
    只回傳布林值，不把頁面內容帶出來。
  - 逐張比對時傳入 `shouldAbort`；某張把畫面導走後，**重新進入該案件再繼續比對下一張**。
  - 回不去案件內部時，剩下幾張記成「沒有比對到」而不是「不相符」——
    這兩者對「能不能動手」的意義完全不同。
  - 紀錄檔加一句白話說明：「同一件案子出動幾台車就有幾張紀錄表」。
- `unlock.test.mjs`：新增 2 個測試（導走後重進並掃完剩下幾張／回不去時其餘記為沒比對到）。

### 驗證
`npm run tool:ems:test` → 93 tests / 93 pass。

---

## 2026-08-02　v1.13.8 一張紀錄表打不開，不該讓整筆案件報廢

### 問題描述
2026-08-01 23:56 的試跑，2 筆有 1 筆失敗：
`按下「救護紀錄(鎖)」後 60 秒內沒有出現紀錄表（沒有新視窗、也沒有下載）`，
而且該筆的日期與出勤車輛全部顯示「讀不到」。
另外使用者回報：黑窗裡**按下 Enter 後，剛輸入的字會從畫面上消失**（值其實有讀到）。

### 根本原因
1. **系統的回話被靜靜吃掉**
   `openRecordSheet()` 沒有接手 `dialog` 事件。系統若用 `alert`／`confirm` 擋下
   （例如那張紀錄表根本開不出來），Playwright 預設會自動關閉且不留痕跡，
   程式只能傻等滿 60 秒，事後完全看不出系統其實有回話。
2. **單張失敗＝整筆報廢**
   逐張比對的迴圈沒有防護，任何一張拋錯就直接冒泡到 `processTemsis` 的 catch。
   該筆其實**第 1 張就已經比對相符**（log 有記到 `✅ 相符`），
   卻連同已讀到的案件日期一起被丟掉，才會顯示成「日期讀不到／車輛讀不到」。
3. **顯示問題**
   互動提示 `  [1]（貼完按 Enter 換行，空白行開始執行） ` 含全形字。
   conhost 上 readline 按 Enter 後會依提示字寬重繪該行，寬度對不上就把剛輸入的內容抹掉。

### 修改內容
- `tools/ems-report/recordSheet.mjs`
  - 監聽 `dialog`：把訊息（長數字遮蔽）記進紀錄檔，並**立刻結束等待**，不再空等 60 秒。
  - 動作維持預設的關閉／取消——開紀錄表是唯讀操作，按確定可能觸發沒預期的動作。
  - 錯誤訊息改為附上系統實際說的話。
- `tools/ems-report/unlock.mjs`
  - 逐張比對改為單張 `try/catch`：打不開的記進 `unopened` 後**繼續掃其餘各張**。
  - 結果判斷分三種說法：全部打不開／打得開的都不相符／有唯一相符但仍有打不開的。
  - **安全底線不變**：只要有打不開的張數，即使有唯一相符也回報「需人工處理」，不自動解鎖。
  - 車輛與分隊改為「只要知道是哪一列就讀」（含需人工處理），那正是人工核對要用的線索。
  - 互動提示改為純 ASCII `  [1] `，並在每收到一筆後補印「已收到 N 筆」當回條。
- `tools/ems-report/unlock.test.mjs`：新增 3 個測試釘住上述行為
  （單張打不開不整筆失敗且不自動解鎖、部分打不開的說明措辭、全部打不開）。

### 驗證
`npm run tool:ems:test` → 91 tests / 91 pass。

### 待確認
那張紀錄表打不開的**系統端原因**目前仍不明（快照只留結構，看不出該列狀態）。
下次試跑若再遇到，紀錄檔會直接寫出系統跳的訊息，屆時即可對症處理。

---

## 2026-08-01　v1.13.7 修正「一次貼上多行 TEMSIS，只有第一行進得去」

### 問題描述
使用者反映：開啟 `解鎖救護紀錄表.bat` 後**沒辦法把號碼複製貼上去，一個一個手打卻可以**。

### 根本原因
兩個獨立的原因疊在一起，都不是使用者電腦壞掉：

1. **程式面（主因，真的是 bug）**
   `logger.mjs` 的 `prompt()` 每次呼叫才 `readline.question()` 等一行。但 readline
   在**沒有 question 在等待**時照樣會把 stdin 讀走並發出 `line` 事件，沒有人接就直接丟棄。
   使用者一次貼上多行時，行與行之間沒有停頓、整批同時抵達：第一行被當下的 `question()`
   收走，其餘行落在兩次 `question()` 的空檔而**全部消失**。手打之所以正常，
   純粹是因為打字速度慢，每一行到達時剛好都有 `question()` 在等。
   實測（管線灌入 `A123\nB456 B457\n\n`）確認修正前只解析出 `["A123"]`。

2. **主控台面**
   CMD 的 `Ctrl+V` 常被中文輸入法攔走；在視窗內按**滑鼠右鍵**才是最可靠的貼上方式
   （已確認該機 `HKCU:\Console` 的 `QuickEdit=1`、`ForceV2=1`，右鍵貼上可用）。

### 修改內容
- `tools/ems-report/logger.mjs`
  - 抽出 `ensureInterface()`，建立 readline 時就掛上 `line` 監聽器。
  - 新增 `startLineBuffering()` / `stopLineBuffering()`：開啟期間所有 `line` 事件存進佇列。
  - `prompt()` 改為**先取佇列**再等新輸入；EOF 後也要先把佇列清完才回傳 `null`，
    否則整段一次灌入時會被誤判成「沒有輸入」。
  - 只在連續讀多行的情境開啟緩衝，避免使用者等待登入時誤按的 Enter 被留到後面才生效。
- `tools/ems-report/unlock.mjs`
  - `promptTemsisList()` 以 `try/finally` 包住緩衝的開關。
  - 提示文字改為「可以一次貼上整欄」，並加上「貼不上去就按滑鼠右鍵」。
- `tools/ems-report/unlock.test.mjs`
  - 新增兩個測試：開子行程真的餵多行輸入，確認 3 行都收得到、且一行多個號碼與去重仍正確。
    （這種「行到達時機」的 bug 只有實際跑過整條輸入路徑才抓得到）
- `捷徑/解鎖救護紀錄表.bat`：說明改為可整欄貼上，並提示右鍵貼上（維持純 ASCII）。

### 驗證
`npm run tool:ems:test` → 88 tests / 88 pass。

---

## 2026-07-31　v1.13.6 修正「沒真的進入案件內部就往下做」

### 問題描述
三筆試跑中有兩筆回報「案件內部找不到『調整為未結案』按鈕」，
且車輛與分隊也讀不到——但使用者確認畫面上一切正常。

### 根本原因
比對三筆的畫面結構快照後確認，那兩筆**根本沒進到案件內部**：

| 筆 | 快照中的表格 | 實際所在頁面 |
| --- | --- | --- |
| 1 | 項次／日期／案號／案件類別／… | ❌ 還停在案件列表 |
| 2 | 項次／日期／派遣車輛／梯次／派遣分隊／… | ✅ 案件內部 |
| 3 | 項次／日期／案號／案件類別／… | ❌ 還停在案件列表 |

點完「救護紀錄」後只固定等 `settleMs`（2.5 秒）就往下做，頁面尚未切換完成時，
程式便把案件列表的畫面當成案件內部。列表頁當然沒有解鎖按鈕，
車輛與分隊也因為「定位失敗就不會去讀」而連帶顯示讀不到。
第 2 筆純粹是剛好夠快才成功——**用固定秒數等待非同步換頁，必然時對時錯**。

### 修改內容
- `config.mjs`：新增 `caseDetailMarkers`（判斷「已進入案件內部」的特徵字：
  派遣車輛／救護表狀態／調整為未結案）與 `caseDetailTimeoutMs`。
- `unlock.mjs`：
  - 新增 `waitForCaseDetail()`：等到畫面真的出現案件內部的特徵字為止，
    而不是等固定秒數；只回傳布林值，不把頁面內容帶出來。
  - 點「救護紀錄」後確認換頁成功才繼續，沒成功會再點一次；兩次都失敗則存下快照、
    明確報錯，該筆標記失敗但不影響其他筆。
  - 新增 `findClickablesWithRetry()`：查詢結果一個都找不到時多等一輪再找，
    避免結果還沒回填就誤判成「查無案件」。

### 附帶確認
第 2 筆（正常進入案件內部者）**車輛與分隊都正確讀到了：`茄苳92（茄苳分隊）`**，
證明 v1.13.5 的欄位來源改對了。

### 驗證
`npm run tool:ems:test` 86 項全數通過；`npm run build` 通過。

## 2026-07-31　v1.13.5 出勤車輛改從案件內部那一列讀

### 問題描述
上一版改從查詢結果讀之後，日期正確了（`2026/07/02 12:44:08`），
但出勤單位仍顯示「受案單位」——查詢結果表格裡沒有單位欄，於是退回 PDF 的錯誤值。

### 根本原因與正確來源
查閱既有的畫面結構快照後確認各表格的欄位：

| 畫面 | 標題列 |
| --- | --- |
| 案件列表（查詢結果） | 項次／日期／案號／案件類別／案件地點／現場狀況／紀錄 |
| **案件內部** | 項次／日期／**派遣車輛**／梯次／**派遣分隊**／救護表狀態／… |

車輛資訊在**案件內部**那張表。而且那張表是「一列一張紀錄表」，
因此讀到的正是**要解鎖的那一張**所屬的車輛，而不是整件案子的——
一件案子可能出動兩台車（快照中就有「平鎮92 山峰93」），讀錯層級就會給錯資訊。

### 修改內容
- `config.mjs`：`UNLOCK.listColumns` 只留日期；新增 `UNLOCK.caseColumns`
  （派遣車輛／派遣分隊，取自實際探測到的欄名）。
- `unlock.mjs`：
  - 新增 `readCaseRowInfo()`，在**確定解哪一張之後**才讀該列的派遣車輛與派遣分隊。
  - 移除從 PDF 抓車輛的備援：它抓到的是隔壁欄位的標題，給錯的值比沒有更糟。
  - `UnlockOutcome` 新增 `recordIndex`／`squad`；摘要顯示為「平鎮92（平鎮分隊）」。
  - 讀不到時警告並列出該表格實際的欄位名稱。

### 驗證
`npm run tool:ems:test` 86 項全數通過；以快照中的實際標題列驗證欄名比對
（派遣車輛→第 2 欄、派遣分隊→第 4 欄）。`npm run build` 通過。

## 2026-07-31　v1.13.4 追查用的日期與出勤單位改從查詢結果表格讀取

### 問題描述
試跑輸出 `出勤車輛：受案單位（取自「出勤單位」）`——**值抓到的是隔壁欄位的標題**。

### 根本原因
PDF 抽出的文字順序是「標題1 標題2 標題3 … 值1 值2 值3」，並非「標題 值 標題 值」。
因此「取標籤後面接的文字」這個作法，在表頭那種一整排欄位的排版下，
抓到的是**下一個標題**而不是該欄的值。日期之所以正確，是因為它命中的
「受理時間」剛好是標籤與值相鄰的排版。

### 修改內容
改從**救護紀錄表查詢結果的那一列**讀取——HTML 表格有標題列可以對照，比 PDF 可靠：
- `pageFinder.mjs`：新增 `readRowFields()`，讀取「某個按鈕所在那一列」的指定欄位，
  以標題列比對欄名。**只回傳指定欄位的值**，其餘儲存格內容不帶出來；
  欄名（表格結構）則完整回傳，供欄名對不上時排查。
- `config.mjs`：新增 `UNLOCK.listColumns`（日期與出勤單位的欄名候選，
  含使用者提到的「受案單位」）。
- `unlock.mjs`：新增 `readListRowInfo()`，查詢結果優先，讀不到才退回 PDF 抽取的值；
  紀錄裡標明每個值的來源（查詢結果／紀錄表的哪個欄位）。

### 附帶驗證到的事
本次兩筆案件都是「案件內有 2 張紀錄表」，且**一筆命中第 2 張、一筆命中第 1 張**，
比對與配對邏輯完全正確。解鎖按鈕也都正確找到（各 2 個，配對為第1張→第1個、第2張→第2個）。
另一筆「查無案件」經使用者確認是隨意輸入的測試值，屬預期行為。

### 驗證
`npm run tool:ems:test` 86 項全數通過；`npm run build` 通過。

## 2026-07-31　v1.13.3 追查欄位對準紀錄表實際欄名（出勤單位）

### 問題描述
試跑結果：案件日期抓到了（`07-02 07:32`），但出勤車輛顯示「讀不到」。

### 根本原因
紀錄表上沒有「出勤車輛」這個欄位，它實際叫「**出勤單位**」，值像 `桃園91`、`楊梅95`
（使用者告知；與統計流程匯出檔的分隊欄同名，屬同一套用語）。
程式自動列出的欄位清單只列得到「有冒號」的欄位（主訴、檢傷分級那些），
表頭那排欄位沒有冒號，所以沒被列出來。

### 修改內容
- `config.mjs`：`vehicle` 候選改以「出勤單位」為首；`caseDate` 候選補上受理／出勤／出動等寫法。
- `sheetFields.mjs`：`extractLabeledValue` 新增 `singleToken` 選項。
  PDF 常把好幾欄排在同一行（`出勤單位 桃園91 出勤人員`），不限制的話會把下一欄也吃進來；
  車號本身不含空白故只取第一段，日期則因值裡有空白（`07-02 07:32`）而不能開這個選項。
- `unlock.mjs`：
  - 紀錄裡標示值是**從哪個欄位抓來的**（`07-02 07:32（取自「日期」）`），
    抓錯欄位時光看值不一定看得出來。
  - 執行結果摘要把**日期與車輛移到最前面**並對齊欄寬（中文字以兩倍寬計算），
    這是使用者事後追查時最先要找的兩個欄位。

### 附帶驗證到的事
這次第 2 筆命中的是「**第 2 張**紀錄表」，證明程式確實能開到第二張並認出它才是目標，
不是每次都開到第一張——這正是先前無法驗證的盲點。
另有 1 筆「查無案件」（該 TEMSIS 在近兩個月內查不到）。

### 驗證
`npm run tool:ems:test` 86 項全數通過（新增 2 項）；`npm run build` 通過。

## 2026-07-31　v1.13.2 解鎖維持試跑為預設，先確保追查欄位可靠

### 背景
v1.13.1 已把解鎖動作實作完成，但使用者決定**先退回試跑**：
「先一樣回試跑模式吧，把提供的日期跟車輛先完成再說。」
理由充分——那份「幾月幾號、哪一台車」的紀錄是他事後唯一的追查依據，
在它確定抓得正確之前，不該讓程式動系統資料。

### 修改內容
- `index.mjs`：`unlock` **預設為試跑**，要實際解鎖必須明確加 `--execute`
  （原本是預設執行、`--dry-run` 才試跑）。解鎖不可復原，預設值就該站在安全的那一邊。
- `unlock.mjs`：抓不到案件日期或出勤車輛時，改為**明確警告**並指出缺哪一個、
  列出紀錄表上實際有的欄位名稱，或說明該表沒有用冒號分隔、請人工告知欄位名稱。
- `sheetFields.mjs`：`listSheetLabels` 只認「有冒號」的欄位樣式。
  曾嘗試以「中文詞後面緊跟數字」作為備援，但實測發現它分不出標籤與值
  （`出勤車輛 桃園91` 抓到的是「桃園」而不是「出勤車輛」），既不可靠又可能帶出內容，
  因此刻意移除，並以測試把「寧可什麼都不給也不猜」這個決定釘住。
- 捷徑與網頁 `/tools` 說明改回試跑版措辭，避免誤導。

### 驗證
`npm run tool:ems:test` 84 項全數通過；`npm run build` 通過。

## 2026-07-31　v1.13.1 解鎖功能開放實際執行

### 背景
v1.13.0 的試跑版經三次實跑修正後，第三次三筆全部定位成功
（每件案子內有 2 張紀錄表，配對與比對都正確）。
使用者決定採**全自動**：「我也沒辦法逐筆比對，只能相信程式，
但每次解鎖要告訴我是幾月幾號的案件、出勤車輛是誰，寫在 log 裡。」

### 修改內容
- `unlock.mjs`：
  - 新增 `performUnlock()`：按下「調整為未結案」→ **接手系統的確認視窗**
    （Playwright 預設會自動按取消，不處理就會靜靜地什麼都沒解到卻像成功）
    → 回讀解鎖按鈕數量，**沒變少就不算成功**，改回報「請自行到系統確認」。
  - 比對改為**掃過每一張紀錄表**再決定，不是找到就停：
    這樣才驗證得了「序號真的有生效、每張讀到的內容不同」，
    也才發現得了「多張都相符」這種異常（一律略過不解）。
  - 每筆記錄**案件日期與出勤車輛**，寫入 `out/last-run.log` 與結果摘要。
  - `runUnlockFlow` 新增 `dryRun` 參數；只有狀態為「已定位」才會動手。
- `sheetFields.mjs`：新增 `extractLabeledValue()`（取非編號的值，如車輛名稱）
  與 `listSheetLabels()`（欄位抓不到時列出紀錄表實際有的欄位名稱，**只有欄名沒有內容**）。
- `config.mjs`：新增 `caseDate`／`vehicle` 的標籤候選（標籤未經確認，故列多個常見寫法）。
- `index.mjs`：`unlock` 預設實際解鎖，移除原本會被拒絕的 `--execute`，改為 `--dry-run`。
- `捷徑/解鎖救護紀錄表.bat`、`src/pages/ToolsPage.tsx`：說明改為正式版，
  明確標示「會真的解鎖」與「判斷不明確者一律略過」。

### 安全設計（不確定就不動手）
比對不到、多張都相符、相符那列沒有按鈕、查無案件——**一律略過並回報**，絕不用猜的。

### 驗證
`npm run tool:ems:test` 83 項全數通過（新增 6 項，含解鎖動作的三種結果：
按鈕變少＝成功、數量沒變＝不算成功、按不到＝拋錯不可靜默）。`npm run build` 通過。

---

## 2026-07-31　v1.13.0 新增「解鎖救護紀錄表」小工具（試跑版）＋可攜版打包

### 問題描述
使用者需要把指定 TEMSIS 的案件從「已結案」改回「未結案」，人工流程為：
救護紀錄表查詢（近兩個月＋TEMSIS）→ 開救護紀錄表抄下「救災救護指揮中心指派案號」→
案件列表（近兩個月＋派遣案號）→ 進入案件 → 按「調整為未結案」；
案件內有多張紀錄表時，還得逐張開啟比對 TEMSIS，才不會解到別張。
一次要處理多筆時非常耗時，且容易點錯。

### 設計取捨
1. **本版只定位、不解鎖**：解鎖是不可復原的寫入動作，且案件列表、案件內部、紀錄表這三個畫面
   都還沒探測過。故第一版做成試跑：查詢、比對、回報「該解哪一張」，**絕不按下按鈕**
   （`--execute` 會被明確拒絕）。等實跑確認判斷正確後才會開放。
2. **以畫面文字定位，不靠 id**：未探測過的頁面拿不到 id，且系統改版時 id 會變、文字不太會變。
   改用「找到標籤文字 → 取旁邊的欄位」這種近似人眼的方式（`pageFinder.mjs`）。
3. **多張紀錄表以「同一列」配對解鎖按鈕**：靠序號猜會解到別張，只有同一個 `<tr>` 才能確定
   按鈕屬於哪張紀錄表；比對不到相符的 TEMSIS 一律回報需人工處理，**不退而求其次挑一張**。

### 修改的檔案與內容
新增（`tools/ems-report/`）：
- `unlock.mjs`：解鎖主流程（查 TEMSIS → 讀指派案號 → 查案件列表 → 進案件 → 定位目標）。
- `pageFinder.mjs`：以畫面文字定位欄位與按鈕；所有頁面端邏輯集中在單一 `queryPage`，
  避免比對規則被複製多份。另提供找不到目標時的診斷（列出該頁實際有的欄位與可點文字）。
- `recordSheet.mjs`：開啟救護紀錄表並取得文字，同時支援「另開視窗的 PDF」「直接下載 PDF」
  「一般網頁」三種呈現方式；讀完立刻關閉視窗，**全文只在記憶體、不落檔**。
- `pdfText.mjs`：以 pdfjs-dist 把 PDF 轉文字（含中文 CID 字型所需的 cmaps，離線可用）。
- `sheetFields.mjs`：從紀錄表文字挑出指派案號與 TEMSIS 的純函式，含編號比對與遮蔽。
- `formFill.mjs`：自 `scrape.mjs` 抽出的表單填寫共用邏輯（含「填完回讀驗證」這道保護）。
- 測試：`unlock.test.mjs`、`sheetFields.test.mjs`、`pdfText.test.mjs`、`formFill.test.mjs`。

修改：
- `config.mjs`：新增 `UNLOCK` 設定區塊（查詢期間、選單文字、欄位標籤、按鈕文字皆可調）；
  瀏覽器改為依序嘗試 Chrome 與 Edge。
- `dateRange.mjs`：新增 `getRecentRange()`（今天往回推 N 個月，起日會夾到該月實際天數，
  避免 4/30 這類日子溢位成 3/2 而讓期間變短）。
- `navigation.mjs`：新增 `gotoMenuItem()`／`listMenuItems()`（導航失敗時列出實際選單項目）。
- `probe.mjs`：新增 `captureSnapshot()`，讓解鎖流程在關鍵步驟存下畫面結構供排查。
- `session.mjs`：瀏覽器啟動改為 Chrome → Edge 依序嘗試。
- `scrape.mjs`：改用 `formFill.mjs`，行為不變（僅移除重複程式碼）。
- `index.mjs`：新增 `unlock` 指令與 `--temsis=`；session 的開關與失敗診斷抽成 `withSession()`。
- `package.json`：新增 devDependency `pdfjs-dist`。

可攜版（給不能安裝軟體的電腦）：
- `scripts/make-portable.ps1`：把工具、必要套件與 Node.js 打包成單一資料夾，複製到隨身碟即可執行；
  **不複製 `.env` 與 `out/`**，帳密與個案資料不會被帶出去。
- `捷徑/解鎖救護紀錄表.bat`、`捷徑/建立可攜版.bat`。
- `.gitignore` 排除 `可攜版/`。

網頁：
- `src/pages/ToolsPage.tsx`：新增這個工具的說明卡片（含「目前是試跑版」提醒）與可攜版說明。

### 後續修正（同日）：批次檔一執行就狂噴「不是內部或外部命令」

**問題**：雙擊 `捷徑/解鎖救護紀錄表.bat` 後跳出一整串
`'ut' 不是內部或外部命令`、`'level' ...`、`'ERROR]' ...`，程式完全跑不起來。

**根本原因**：該批次檔的 `rem` 與 `echo` 行寫了中文（`"建立可攜版.bat"`）。
主控台是 DBCS 代碼頁（cp950），UTF-8 的中文位元組被當成 Big5 前導位元組，
**把後面的字元連同換行一起吃掉**，導致 `if errorlevel 1 (...)` 區塊被切碎、
殘餘片段被當成指令執行。專案規範早就寫明批次檔要維持純 ASCII，是這次違反了。

**修正**：
- `捷徑/解鎖救護紀錄表.bat`：中文改為英文，並在檔頭加註「keep this file pure ASCII」與原因。
- `scripts/make-portable.ps1`：改存為 **UTF-8 with BOM**。Windows PowerShell 5.1
  讀沒有 BOM 的檔案會用 ANSI 代碼頁解碼，檔案裡的中文（含輸出路徑字串）會壞掉。
- `docs/TOOLS_SPEC.md` 0.4 節補上這兩條規則。

**驗證**：以 `cmd /c` 實際執行批次檔，確認可正常跑到「請貼上 TEMSIS」；
實跑 `make-portable.ps1` 打包成功（214MB，Node.js v22.23.2），
並以可攜版內附的 `node.exe` 與其啟動捷徑各執行一次，確認完全不需系統的 Node.js。

### 後續修正（同日）：第一次實跑，卡在「讀不到救護紀錄表的內容」

**問題**：三筆 TEMSIS 全部失敗於 `紀錄表視窗開起來了，但頁面沒有任何文字`。
在此之前每一步都成功（期間、TEMSIS 欄位自動定位、查詢、按鈕都對）。

**根本原因**（三個一起造成）：
1. 只讀新視窗主文件的 `document.body` —— 這系統的頁面常是 **frameset，根本沒有 `<body>`**。
2. 一判斷「不是 PDF」就立刻放棄，實際只等了 4 秒（設定明明是 60 秒）；
   而視窗通常是先開好、內容才由後續的 POST 填進來。
3. PDF 判斷只看 `embed` 標籤，漏掉 Chrome 內建閱讀器的情形。

**修改的檔案與內容**：
- `tools/ems-report/recordSheet.mjs`：
  - 新增 `readAllFramesText()`，走訪視窗內**所有 frame** 取文字。
  - 等待改為「**拿到內容才結束**」，中途不再提早判定失敗。
  - 新增 `isPdfPage()`，以 `document.contentType === 'application/pdf'` 為主要判準。
  - 新增 `describeOpenedPages()`：失敗訊息附上每個視窗的結構
    （contentType／有無 body／frame 數／文字長度／readyState），只有結構、沒有內容。
- `tools/ems-report/config.mjs`：TEMSIS 標籤候選補上實測的「TEMSIS ID」並放首位。
- **個資漏洞修正**：`formFill.mjs` 的 `fillField()` 原本把填入值原樣寫進紀錄檔，
  導致完整 TEMSIS 出現在 `out/last-run.log`。新增 `displayValue` 參數，
  敏感欄位只顯示末 4 碼，**連回讀失敗的錯誤訊息也只說長度、不印原值**；
  `unlock.mjs` 填 TEMSIS 與派遣案號時一律傳入遮蔽值。新增測試釘住此行為。
- `tools/ems-report/unlock.mjs`、`formFill.test.mjs`、`docs/TOOLS_SPEC.md` 2.9 節同步更新。

**驗證**：`npm run tool:ems:test` 76 項全數通過。

### 再次修正（同日）：案件內部的紀錄表連結叫「救護紀錄(鎖)」

**第二次實跑結果**：整條流程只剩最後一步——PDF 讀取成功（確定是真 PDF，
以「同一登入狀態取回」的方式讀到，單張約 2,600 字元）、指派案號抽出成功、
案件列表以 `#_txtCASE_ID` 查到並進入案件內部。

**問題**：案件內部回報「有 2 個解鎖按鈕，但找不到可點開的『救護紀錄』」。

**根本原因**：案件內部的紀錄表連結文字是「**救護紀錄(鎖)**」（已結案帶鎖頭），
與案件列表上的「救護紀錄」不同字，而我原本兩處共用同一個設定且用完全相等比對。

**修改**：
- `config.mjs`：拆成兩個設定——`openCase`（案件列表，完全相等）與
  `openRecordInCase`（案件內部，包含比對，候選 `救護紀錄(鎖)`／`救護紀錄`）。
- `unlock.mjs`：案件內部一律改用 `openRecordInCase`，且**找序號與點擊的比對方式一致**；
  新增「配對結果」記錄（第幾張紀錄表對到第幾個按鈕，只有序號沒有內容）；
  紀錄表上讀不到 TEMSIS 時明確示警（多張時會無法比對）。

### 驗證
`npm run tool:ems:test` 75 項全數通過（新增 30 項）；`npm run build` 通過。
PDF 解析以程式現造的最小 PDF 實測，確認「位元組 → 文字 → 欄位」整條路徑可用。
`unlock --execute` 實測會被拒絕、不會開瀏覽器。
**尚未對真實系統實跑**，案件列表與案件內部的實際結構待使用者跑一次試跑後確認。

---

## 2026-07-29　v1.12.2 假日設定併入屬性管理頁，導覽列瘦身

### 問題描述
v1.12.0 為假日設定新增了獨立的導覽列項目，使頂部選項增加到六個，過於擁擠。

### 修改內容
把假日設定改為屬性管理頁的右欄，導覽列移除該項目：
- 新增 `src/components/HolidaySettings.tsx`：由原 `HolidaysPage` 改寫為可嵌入的區塊元件，
  自行管理狀態與錯誤訊息，不與屬性管理的狀態混在一起（頁面標題與整頁載入動畫改為區塊內呈現）。
- 刪除 `src/pages/HolidaysPage.tsx`。
- `src/pages/CategoriesPage.tsx`：版面由 `max-w-2xl` 單欄改為 `grid lg:grid-cols-2`，
  左欄為原本的業務屬性（新增／現有屬性），右欄為假日設定；
  窄螢幕自動改為上下堆疊，屬性在上。
- `src/components/Layout.tsx`：移除「假日設定」導覽項（回到五項）。
- `src/App.tsx`：`/holidays` 保留為導向 `/categories` 的重新導向，
  避免已存的書籤或分享連結失效。

### 驗證
`npm run build`（tsc + vite）通過。純版面調整，未更動假日資料模型、權限與工作日計算邏輯。

---

## 2026-07-29　v1.12.1 安全規則測試可在本機執行（補上 v1.12.0 未實跑的驗證）

### 問題描述
`npm run test:rules` 一直無法執行：firebase-tools 15 的 Firestore 模擬器要求 JDK 21，
本機只有 Java 8。v1.12.0 因此只做到「規則能被 Firebase 編譯通過」，測試沒有實跑。

### 根本原因與處理
1. **缺 JDK 21**：以 `winget install --id Microsoft.OpenJDK.21` 安裝，
   與既有的 Java 8 並存（未移除舊版，也未改動系統 JAVA_HOME）。
2. **裝了還是不生效**：firebase-tools 是直接呼叫 PATH 上的 `java`（原始碼中 binary 寫死為 "java"，
   不讀 JAVA_HOME），而 Oracle 的 `javapath` 捷徑目錄在系統 PATH 中排在 JDK 21 之前，
   所以 `java` 仍解析到 8。
3. **解法**：新增啟動器 `scripts/run-rules-test.mjs`，於執行時掃描常見安裝目錄找出
   JDK 21 以上，**只在該次子行程的環境變數**把它插到 PATH 最前面，
   不修改系統 PATH，也不影響其他仍需 Java 8 的程式。`package.json` 的 `test:rules` 改指向此啟動器。

### 修改的檔案與內容
- 新增 `scripts/run-rules-test.mjs`：JDK 版本偵測（相容 `1.8.0_291` 與 `21.0.11` 兩種版本字串）、
  自動挑選、缺少測試套件時提示安裝指令。
- `package.json`：`test:rules` 由直接呼叫 firebase 改為 `node scripts/run-rules-test.mjs`。
- `scripts/rules.test.mjs`：檔頭前置需求說明更新（不再是「尚未執行過」）。

### 實作時踩到的兩個坑（供日後參考）
- **Windows 的環境變數鍵名是 `Path` 不是 `PATH`**：`{...process.env}` 展開後直接寫 `env.PATH`
  會多出一個新鍵而非覆蓋，子行程拿到殘缺的 PATH，連 `npx` 都找不到。
  改為先找出實際鍵名再覆寫。
- `spawn()` 同時給 args 陣列與 `shell: true` 會觸發 DEP0190 警告，改為傳單一命令字串。

### 驗證
`npm run test:rules` → **32/32 項通過**，其中含 v1.12.0 新增的 4 項假日權限測試：
管理員可匯入/刪除假日清單、成員可讀但不可寫、待審核者不可讀。

---

## 2026-07-29　v1.12.0 工作日扣除國定假日，新增「假日設定」頁可自行匯入

### 問題描述
v1.11.8 的工作日只扣週六日，沒扣國定假日。跨到春節、連假時仍然高估：
例如 2/13（週五）看 2/23 到期的業務會顯示「剩 6 個工作日」，
但 2/16～2/20 是春節連假，實際只剩 1 個工作日。

同時，假日清單有個先天限制：政府通常每年年中才公布次年的辦公日曆表，
所以任何內建清單都只能涵蓋近一兩年，必須有辦法讓使用者自行更新。

### 做法
1. **內建 2026、2027 兩年的國定假日**（`src/config/holidays.ts`），
   資料由行政院人事行政總處「政府行政機關辦公日曆表」官方 CSV 轉出，未經人工修改。
2. **新增「假日設定」頁 `/holidays`**：管理員可匯入官方 CSV（選檔或貼上），
   解析後先顯示預覽，確認才寫入 Firestore，全裝置即時生效，**不需重新部署程式**。
3. **未涵蓋的年份退回「只扣週六日」**，不猜假日；滑鼠停留於天數會註明該年度尚未匯入。

### 修改的檔案與內容
- 新增 `src/types/holiday.ts`：`HolidayCalendar` / `HolidayEntry` 型別。
  只存「與預設不同的例外日」（平日放假、週末補班），一年約 20 筆，不存整年 365 天。
- 新增 `src/config/holidays.ts`：內建 2026（放假 120 天）、2027（放假 121 天）清單，
  兩年皆零補班日；另含官方下載連結供匯入頁顯示。
- 新增 `src/lib/workday.ts`：工作日計算純函式（`buildWorkdayCalendar`、`isWorkday`、
  `workdaysUntil`、`isYearCovered`）。`workdaysUntil` 由 taskLogic 移來並改為吃假日清單；
  另設 800 天掃描上限，避免使用者把期限誤植為 9999 年時在畫面渲染中爆迴圈
  （超過上限改用只扣週末的算式估算，那麼遠的年份本來就沒有假日資料）。
- 新增 `src/lib/holidayCsv.ts`：官方日曆表 CSV 解析純函式。
  日期容錯接受 `20270101`／`2027-01-01`／`2027/1/1`；不存在的日期略過；
  **整年不足 350 天的年度拒絕匯入並說明原因**（寧可不匯，也不要匯進殘缺清單而漏算假日）。
- 新增 `src/services/holidayService.ts`、`src/hooks/useHolidays.ts`：
  Firestore `holidays/{年}` 的讀寫與訂閱；hook 合併「內建 + 匯入」，同年以匯入版本為準。
  讀取失敗不阻擋畫面，仍以內建清單運作。
- 新增 `src/pages/HolidaysPage.tsx`：說明、匯入（選檔／貼上 → 預覽 → 確認）、
  年度清單與明細、刪除已匯入年度。所有人可看，匯入與刪除僅管理員。
- `firebase/firestore.rules`：新增 `holidays` 集合規則——已核准者可讀、僅管理員可寫。
- `src/components/ReminderPanel.tsx`、`src/pages/HomePage.tsx`：改由 `useHolidays` 取得
  假日索引後傳入面板（面板維持純顯示元件，不自行存取資料）。
- `src/components/Layout.tsx`、`src/App.tsx`：新增「假日設定」導覽項與 `/holidays` 路由。
- `scripts/rules.test.mjs`：新增 4 項假日集合的權限測試（管理員可匯入/刪除、
  成員可讀不可寫、待審核者不可讀）。

### 驗證
- `npm run build`（tsc + vite）通過。
- 邏輯自測 13 項全數通過（一次性編譯後以 `node --test` 執行，未併入版控）：
  含跨春節連假的天數、期限落在假日當天、未涵蓋年份的退化行為、極遠日期不爆迴圈，
  以及**用官方 2026／2027 CSV 反解回內建清單、逐筆比對完全一致**（確保內建資料沒抄錯）。
- ⚠️ `npm run test:rules` 在本機無法執行：firebase-tools 需要 JDK 21，目前環境版本過舊。
  安全規則已隨部署由 Firebase 編譯通過，但**規則測試尚未實跑**，待有 JDK 21 的環境補跑。
  → 已於 v1.12.1 補跑完成，32/32 通過。

### 已知限制
- 內建清單只到 2027 年底。2028 年的日曆表預計 2027 年年中公布，屆時請在「假日設定」頁匯入。
- 匯入需自行下載官方 CSV：瀏覽器有跨網域限制，直接連政府網站抓取需要額外後端，
  為一年一次的操作不值得增加會故障的機制。

---

## 2026-07-28　v1.11.8 首頁提醒卡剩餘天數改以「工作日」計算

### 問題描述
首頁上方提醒卡顯示的剩餘天數是日曆日。週五看到「下週一到期」的業務會顯示「剩 3 天」，
容易誤判還有餘裕，實際上中間隔著週末，只剩 1 個工作日可處理。

### 根本原因
`daysUntil()` 單純以日期相減得到日曆日數，提醒卡直接拿它來顯示與判定橙色警示，
沒有把週末排除。

### 修改的檔案與內容
- `src/config/constants.ts`：新增 `WORKDAY_WEEKDAYS`（工作日星期代碼，預設 `[1,2,3,4,5]`＝週一～週五）；
  `REMINDER_DAYS.urgent` 註解改為「剩餘工作日」語意，並註明 7/30 天視窗仍以日曆日計算。
- `src/lib/taskLogic.ts`：新增純函式 `workdaysUntil(deadline, from)`，
  統計 from（不含）到 deadline（含）之間的工作日數；整週部分以乘法計算，
  不足一週的餘數才逐日檢查（最多 6 次迴圈）。期限為今天或已逾期時回傳 0。
- `src/components/ReminderPanel.tsx`：改以 `{ calendarDays, workdays }` 兩個值判定顯示，
  未到期顯示「剩 N 個工作日」（滑鼠停留顯示日曆日天數），
  已逾期維持「逾期 N 天」（日曆日較直覺）、期限為今天維持「今天到期」；
  橙色急迫警示改依剩餘工作日判定；天數欄寬 `w-20` → `w-24` 以容納較長文字。

### 說明與限制
- 工作日目前僅排除週六、週日，**未排除國定假日**（需另建假日清單才能支援）。
- 納入提醒的 7 天 / 30 天視窗仍以日曆日計算，避免視窗被假日壓縮而漏掉項目。
- 業務詳情頁待辦事項的期限顏色維持原判定（該處未顯示天數）。

---

## 2026-07-28　v1.11.7 增減試算表試算驗證通過，並修正診斷訊息不一致

### 實跑驗證（使用者執行 check-sheet）
試算表讀取成功：199 列（含標題）、6 欄，欄位判定正確，使用者確認結果無誤。

| 項目 | 結果 |
| --- | --- |
| 日期欄 | 第 [1] 欄「時間」 |
| 分隊欄 | 第 [4] 欄「分隊」 |
| 期間內（2026-06） | 35 件，涵蓋 15 個分隊 |
| 期間外 | 160 件 |
| 無法判讀 | 3 件（該 3 列的「時間」為空白） |

### 問題一：診斷訊息與實際判定不一致
- **現象**：結構診斷沒有把「時間」欄標成「日期」，但程式卻正確把它判定為日期欄。
- **根本原因**：`describeSheet` 用的是較嚴格的正規表示式（只認 `-` 與 `/` 分隔），
  而實際判定用的是容錯較高的 `parseSheetDate`（另支援「年月日」寫法與民國年）。
  兩套規則不一致會讓人誤以為判定錯誤。
- **修正**：`describeSheet` 改用 `parseSheetDate`，兩者規則統一，並加測試釘住一致性。

### 問題二：空白日期列被靜默略過
- 有 3 列因「時間」空白而無法判斷是否屬於本期間，原本只反映在統計數字中。
- **修正**：`unparsable > 0` 時明確示警，說明這些列一律未扣除，
  若其實屬於本期間需在試算表補上日期後重跑。

### 修改的檔案
- `tools/ems-report/adjustSheet.mjs`：`describeSheet` 的日期判定改用 `parseSheetDate`。
- `tools/ems-report/index.mjs`：無法判讀的列數大於 0 時輸出警告。
- 測試新增 1 項（診斷與實際判定的一致性），共 36 項。

### 下次實跑的預期值（待匯出功能修復後對帳）
使用者既有人工報表的 6 月總計為 **送醫 7,701 件 / 預警 7,324 件**。
本工具扣除前的送醫件數應約為 **7,736**（7,701 + 35），扣除 35 件後應等於 7,701；
預警件數不受扣除影響，應約為 7,324。可作為驗收依據。

---

## 2026-07-28　v1.11.6 實作增減試算表的扣除，並修正 gid 導致的 HTTP 400

### 問題一：讀 Google 試算表回 HTTP 400
- **現象**：使用者填好網址後執行 `check-sheet`，紀錄檔顯示
  「試算表 ID 長度 44、分頁 gid=0」後隨即 `讀取 Google 試算表失敗（HTTP 400）`。
- **根本原因**：使用者的網址沒有 `#gid=`，程式便**預設帶 `gid=0`**；
  但第一個分頁的 gid 未必是 0（原始分頁被刪過就會變成別的數字），指定不存在的 gid 即回 400。
- **修正**：`buildCsvUrl` 在未指定 gid 時**不帶該參數**，Google 即回傳第一個分頁
  （正好是使用者要的）；若有指定 gid 而收到 400，會自動退回不帶 gid 再試一次。
  另針對 404 給出「找不到試算表」的明確訊息。

### 需求：扣除規則（使用者確認）
> 讀第一個分頁；每一列若**時間落在查詢期間內**，就把該列的分隊**總案件數減 1**。
> 只扣分母——會列在該表單上的案件，本來就不會是系統中登記有到院前預警的案件。

### 修改的檔案與內容摘要
- `tools/ems-report/adjustSheet.mjs`：
  - `buildCsvUrl`：gid 為空時不帶參數（見上）。
  - `parseSheetDate`：容錯 `2026-06-01`／`2026/6/1`／`2026年6月1日`／後接時間／
    **民國年 `115/6/1`**；不合理月份日期回傳 null。
  - `resolveAdjustColumns`：**以內容判定**日期欄與分隊欄（各需達 70%），不依賴欄名。
  - `countAdjustmentsBySquad`：統計期間內每個分隊要扣幾件，並回報期間外與無法判讀的筆數。
- `tools/ems-report/aggregate.mjs`：新增 `applyAdjustments`（純函式）——
  **只扣送醫案件數（分母），預警案件數（分子）不動**，並以扣除後的分母重算比率。
  分母不會變成負數；試算表寫「桃園」可對應到「桃園分隊」；
  **找不到的分隊與扣到分母小於分子的情形都會回報**，不默默套用。
- `tools/ems-report/index.mjs`：
  - `adjustStats` 串進主流程（未設定試算表時略過，不中斷）。
  - `check-sheet` 擴充為**試算模式**：除了欄位結構，還會列出指定期間內每個分隊會被扣幾件，
    可在匯出功能修復前先行驗證扣除邏輯。
- 測試新增 8 項（CSV 網址、日期容錯、欄位判定、期間篩選、扣除四種情境），共 35 項。
- `docs/TOOLS_SPEC.md`：1.3 流程加入扣除步驟；1.5 模組表新增 `adjustSheet.mjs`；
  1.7 新增「增減試算表的扣除規則」；1.8 新增 gid 一條；1.10 改為設定說明。

### 已驗證
- `npm run tool:ems:test`：35 項全數通過。
- 個資保護以測試斷言釘住：診斷輸出不含任何儲存格內容，且任何輸出皆不顯示試算表網址。

---

## 2026-07-28　v1.11.5 新增增減試算表的讀取模組與檢查指令

新增 `adjustSheet.mjs`（CSV 讀取與結構診斷）、`check-sheet` 指令與
`捷徑/檢查增減試算表.bat`，可在不開瀏覽器、不登入救護系統的情況下確認試算表能否讀取。
詳見 v1.11.6 條目（同日後續補強）。

---

## 2026-07-28　v1.11.4 報表格式比照既有人工報表（兩個分頁）

### 需求描述
使用者提供既有的人工報表 `6月份到院前預警比例.xlsx` 作為格式範本，要求：
1. 兩個分頁：第一頁為各大隊與其轄下分隊、第二頁為各分隊比較。
2. 第二頁依到院前預警率由高到低排列。
並詢問增減資料（Google Sheet）的網址要如何設定才不會外流。

### 修改的檔案與內容摘要
- `tools/ems-report/config.mjs`：
  - 新增 `BRIGADES`：4 個大隊與轄下 41 個分隊的對應表，順序取自使用者既有報表。
  - 新增 `REPORT_FORMAT`：分頁名稱、欄位標題、比率格式 `0.00%`、欄寬、未對應分組名稱。
- `tools/ems-report/aggregate.mjs`：
  - `summarize` 增加名稱參數，可用於大隊合計。
  - 新增 `groupByBrigade`：大隊合計列＋轄下分隊；**匯出檔中不在對應表內的單位會歸入
    「未對應大隊」並回報，不會被默默丟掉**。
  - 新增 `sortByRatioDesc`：預警率由高到低，同率時案件多者在前。
- `tools/ems-report/report.mjs`：改為輸出兩個分頁，標題跨 4 欄合併、
  欄位標題與比率格式比照範本；終端機改為先印各大隊、再印各分隊排名。
- `tools/ems-report/index.mjs`：串接分組與排序，未對應單位時提出警告。
- `tools/ems-report/.env` 與 `.env.example`：新增 `EMS_ADJUST_SHEET_URL`、`EMS_ADJUST_SHEET_GID`
  兩個參數（僅建立參數名稱與說明，讀取邏輯待規格確定後實作）。
- 測試新增 4 項（大隊分組、未對應單位、空大隊略過、預警率排序），共 24 項。

### 規格決定：大隊比率的算法（使用者確認）
比對範本檔後發現，範本的大隊比率是**各分隊比率的簡單平均**，而非加權：

| 大隊 | 各分隊比率平均（範本） | 總數相除（加權） |
| --- | --- | --- |
| 第一大隊 | 93.53% | 93.72% |
| 第二大隊 | 95.40% | 96.04% |
| 第三大隊 | 94.94% | 95.10% |
| 第四大隊 | 95.34% | 96.39% |

提請使用者確認後，**決定採用加權算法**（該大隊預警案件總數 ÷ 送醫案件總數），
因其符合「執行率」的一般定義，且不會出現「比率與同列的 2686/2866 對不上」的情形。
平均法會讓案件量小的分隊（如巴陵分隊 19 件）與大分隊（如三民分隊 410 件）權重相同。
**新舊報表的大隊數字因此不會完全相同，屬預期差異**，已記於 TOOLS_SPEC 1.7。

### 已驗證
- 以範本檔的 41 個分隊數字實跑本程式的分組邏輯，**四個大隊的案件數與範本完全一致**
  （2686/2866、2452/2553、1010/1062、1176/1220），未對應單位 0 個。
- 產出檔結構與範本比對一致：分頁名稱 `["到院前預警比例","排序"]`、
  標題 `本局6/1-6/30到院前預警案件執行率`、A1:D1 合併、比率欄格式 `0.00%`。
- 排序分頁確認由高到低（平鎮 100.00% → 永安 83.02%）。
- `npm run tool:ems:test`：24 項全數通過。

---

## 2026-07-28　v1.11.3 匯出失敗改為立即偵測並自動重試

### 問題描述
使用者實跑時頁面出現系統自身的錯誤 `Error!!! wap119.RPS64101030_1._btnExcel()`，
但程式沒有任何反應，仍持續執行，使用者無法判斷該不該繼續等。

### 根本原因
匯出在**伺服器端**拋出例外時不會產生任何下載，而程式只監聽下載事件，
因此必然乾等到 `DOWNLOAD_TIMEOUT_MS`（180 秒）才報「等待匯出檔案超過 180 秒仍未開始下載」。
執行紀錄顯示四項查詢條件（期間、救護狀態、送醫情形、院前預警）皆已回讀確認成功，
查詢本身也在 12.5 秒內完成，問題確實只發生在匯出動作。

### 修改的檔案與內容摘要
- `tools/ems-report/config.mjs`：新增 `SITE.errorMarker = 'Error!!!'`（系統錯誤訊息開頭字樣）。
- `tools/ems-report/scrape.mjs`：
  - 新增 `watchForSiteError`：每 2 秒檢查內容框是否出現 `Error!!!`，出現即立刻中止並回報該行訊息。
    **只取錯誤訊息那一行**，不讀取也不記錄頁面上的查詢結果內容（個資保護）。
  - `exportExcel` 改為與錯誤監看競賽，下載成功後以旗標停止監看。
  - 新增 `exportExcelWithRetry`：匯出失敗時重新查詢並再試一次。
    失敗現在能在數秒內偵測到，重試成本低，可省去使用者為重跑而重新登入。
- `docs/TOOLS_SPEC.md`：「實跑踩過的坑」新增一條。

### 待釐清
匯出失敗的根本原因尚未確定。使用者提到目標系統當天有改版。
需以「手動在瀏覽器操作相同條件並匯出」來區分是系統端問題或自動化問題。

### 需求描述
使用者補充：先前說明漏了一個條件——除了救護狀態＝「已結案」，
還須將**送醫／未運送**選為「**送醫**」，數據才正確。

### 影響說明（非程式缺陷，是查詢口徑錯誤）
原本只篩「已結案」，母數會把**未運送案件**（誤報、拒送、中途取消、未發現、
警察處理、現場死亡等）一併算入。這類案件不會有到院前預警，
留在母數裡會讓預警比率被稀釋而偏低。

因此 v1.11.1 記錄的實測基準（總案件 10,557 / 預警 7,290）自本版起不再適用；
新口徑的案件數會低於該值，屬預期變化，分隊數（41）不受影響。

### 修改的檔案與內容摘要
- `tools/ems-report/config.mjs`：
  - `SITE.queryFields` 新增 `transport: '#_selSPA11'`。
  - `QUERY_CRITERIA` 新增 `transportValue: '1'`／`transportLabel: '送醫'`
    （選項值取自探測結果：未運送＝`0`、送醫＝`1`），並註明少了這個條件會使母數偏高。
- `tools/ems-report/scrape.mjs`：`applyCommonCriteria` 補上送醫情形的設定，
  與其他條件一樣先 `ensureFieldVisible` 再選取，且**填完回讀驗證**；
  函式註解說明為何必須限定「送醫」。兩次查詢（總案件／預警案件）皆套用此條件。
- `docs/TOOLS_SPEC.md`：1.3 自動化流程改列三項共同條件；1.4 補上送醫情形欄位與選項值；
  1.8 標註舊基準值的適用口徑並說明新口徑待實跑後補上。

### 待驗證
- 需再實跑一次確認新口徑數字正確（分隊數仍應為 41，案件數會低於舊值）。

---

## 2026-07-26　v1.11.1 實跑驗證通過，並記錄後續規劃

### 驗證結果
使用者實跑並與自行核對的數據比對，**結果一致**，小工具功能確認完成。

| 項目 | 值 |
| --- | --- |
| 查詢期間 | 2026-06-01 00:00:00 ~ 2026-06-30 23:59:59 |
| 總案件（已結案） | 10,557 筆 |
| 到院前預警案件 | 7,290 筆 |
| 分隊數 | 41 個 |
| 分隊欄位判定 | 「出勤單位」，內容 100% 以分隊／大隊結尾 |
| 執行時間 | 約 3.5 分鐘 |

前一版誤判的「分隊 自行受理」確認為**勾選記號欄**（值為 V），與分隊無關；
改以內容判定後正確選中「出勤單位」。

### 修改的檔案與內容摘要
- `tools/ems-report/config.mjs`：`SQUAD_COLUMN_CANDIDATES` 補入實測欄名「出勤單位」並置於第一順位，
  註解標明「分隊 自行受理」是勾選欄不可誤用。
- `tools/ems-report/index.mjs`：匯出檔有 208 欄，原本每次都把完整欄名寫進紀錄檔，
  導致 log 難以閱讀；改為**只在分隊欄位判定沒把握（非內容判定）時才列出完整欄名**。
- `docs/TOOLS_SPEC.md`：1.4 補上匯出檔的分隊欄位與欄數；1.8 記錄實測基準值（可作日後回歸比對）；
  新增 1.9「後續規劃」。

### 後續規劃（使用者提出，細節待補）
- **嵌入另一份資料做數據增減**：使用者表示之後會再提供一份資料，用來對統計結果做增減調整。
  資料來源、格式、增減規則（調整分子／分母或另立欄位）待說明後規劃。
  預期改動範圍已記於 `docs/TOOLS_SPEC.md` 1.9 節。

---

## 2026-07-26　v1.11 登入輸入焦點修正、規格書拆分、根目錄整理

### 問題一：輸入驗證碼時焦點一直被搶走
- **現象**：使用者反映打驗證碼時，游標會在使用者／密碼／驗證碼三個欄位間跳動，難以輸入。
- **根本原因**：`waitForLogin` 的輪詢迴圈**每秒都呼叫一次代填**，每次都重寫帳密欄位
  並把焦點移到驗證碼欄，等於使用者每打一個字就被打斷一次。
- **修正**：`session.mjs` 的 `fillCredentialsIfPresent` 改為**只在帳密欄位為空時才動作**，
  一旦有值就完全不再碰；焦點也只在剛填完的那一次移動。
  登入失敗退回空白表單時（欄位變空）才會再代填一次，並記錄一行說明。

### 變更二：規格書拆分為兩本
- **原因**：小工具的細部規格（目標系統結構、模組職責、踩過的坑）越寫越長，
  再放在主系統 SPEC 裡會把網頁功能規格淹沒。
- **作法**：新增 `docs/TOOLS_SPEC.md`，把原 SPEC 第 4 章整章搬過去並擴充；
  `docs/SPEC.md` 第 4 章改為指向新檔的簡短說明，章節編號維持 1~7 不變。
  新檔結構為「第 0 章通則（所有小工具共用的定位與個資保護總則）」＋「每個工具一章」，
  日後新增工具直接加章節即可。
- 新檔另增「**實跑踩過的坑**」對照表（現象 → 真正原因 → 對策），共 9 條，
  供日後系統改版或接手者快速定位。
- `CLAUDE.md`：規格同步規範改為明確指出兩本規格書各自的適用範圍。

### 變更三：根目錄整理
- **原因**：四個 .bat 檔散在根目錄，與建置設定檔混在一起，不易辨識。
- **作法**：新增 `捷徑/` 資料夾收納全部批次檔，各檔的 `cd /d "%~dp0"` 改為 `cd /d "%~dp0.."`。
- **安全性確認**（使用者要求）：其餘根目錄檔案皆為工具鏈固定位置，一律不動——
  `index.html`／`vite.config.ts`／`tsconfig*.json`（Vite 建置入口）、
  `firebase.json`／`.firebaserc`（Firebase CLI 固定讀根目錄）、
  `package.json`／`.env`／`.gitignore`／`CLAUDE.md`。
- **已實測**：以 cmd 執行位於 `捷徑/` 的批次檔，確認工作目錄正確落在專案根目錄
  （`CWD=d:\ClaudeCode\EMS_System`），且 `package.json`、`tools/ems-report/index.mjs`、
  `tools/ems-report/.env.example`、`node_modules/playwright-core/` 四項相依路徑皆解析成功。
- 同步更新引用位置：`docs/SPEC.md` 目錄結構、`tools/ems-report/README.md`、
  `tools/ems-report/index.mjs` 檔頭說明、`src/pages/ToolsPage.tsx` 的操作說明。

### 已驗證
- `npm run tool:ems:test`：20 項全數通過。
- `npm run build`：TypeScript 編譯與打包成功。

---

## 2026-07-26　v1.10.1 實跑修正：日期含時間、分隊欄位誤判、登入時序與漏 import

首次對真實系統實跑，依序修正四個問題。

### 問題一：登入後主畫面尚未載入就往下走
- **現象**：`找不到名為 contentSidemenu 的 frame`，且失敗發生在「登入完成」後 1 毫秒。
- **原因**：以「驗證碼欄位消失」判定登入完成，但那只代表表單送出，
  系統此時還在組 frameset，各 frame 尚不存在。先前探測能過只是擷取動作恰好爭取到時間。
- **修正**：`session.mjs` 新增 `waitForAppReady`，等 `contentSidemenu` 與 `contentFrame`
  真正出現才繼續。

### 問題二：新增的常數漏 import
- **現象**：`APP_READY_TIMEOUT_MS is not defined`，實跑才爆。
- **原因**：常數只加進 `config.mjs`，忘了在 `session.mjs` import。
  `node --check` 只驗語法、不驗未定義引用，故未被擋下。
- **修正**：補上 import；新增 `session.test.mjs` 以假的 page 物件**實際執行**
  `waitForAppReady`，讓這類「跑到才現形」的錯誤能在測試階段暴露。

### 問題三：日期條件根本沒生效（最嚴重）
- **現象**：查詢期間設為 2026-06 卻撈到 10185 筆。
- **原因**：系統日期格式實際為 `yyyy-MM-dd HH:mm:ss`，
  而 `formatDateForSite` 只處理年月日，**`HH:mm:ss` 被原樣留在字串裡**，
  填進去的是「2026-06-01 HH:mm:ss」這種無效值。
- **修正**：`dateRange.mjs` 支援 `HH`／`mm`／`ss`（單次掃描取代，避免 MM 與 mm 互相污染），
  起日補 00:00:00、**迄日補 23:59:59**（否則會漏掉最後一天整天的案件）。
- **並補上防線**：`scrape.mjs` 的欄位填寫改為**填完一律回讀驗證**，值不符即中止，
  不再讓錯誤條件跑完整趟；唯讀欄位（日曆點選）也改為直接判定後寫入，省去兩次 10 秒逾時等待。

### 問題四：分隊欄位認錯，整份報表只算出一個「V」
- **現象**：報表只有一列，分隊名稱是「V」，26／34 件。
- **原因**：匯出檔沒有名為「分隊」的欄位，欄名模糊比對抓到了
  「分隊 自行受理」這個**勾選記號欄**（值為 V）。
- **修正**：`aggregate.mjs` 的 `resolveSquadColumn` 改為**以欄位內容為主要依據**——
  真正的分隊欄，值會大量以「分隊／大隊／中隊」結尾（門檻 80%）；
  內容判斷不出來時才退回欄名比對，且「包含」比對改取最短欄名以避開複合欄。
  回傳值改為 `{ column, reason }`，把判定依據一併記錄。
- **並補上防線**：`index.mjs` 在資料超過 100 筆卻只分出少於 3 個分隊時直接中止並列出實際欄名，
  同時**把匯出檔的完整欄名記入執行紀錄**（欄名屬檔案結構，非個人資料）。

### 修改的檔案
- `tools/ems-report/session.mjs`、`config.mjs`：等待主畫面、`APP_READY_TIMEOUT_MS`。
- `tools/ems-report/dateRange.mjs`：日期樣板支援時分秒與 `endOfDay`。
- `tools/ems-report/scrape.mjs`：回讀驗證、唯讀欄位處理、迄日 23:59:59。
- `tools/ems-report/aggregate.mjs`：分隊欄位改以內容判定。
- `tools/ems-report/index.mjs`：記錄完整欄名、分隊數量合理性檢查。
- 新增 `tools/ems-report/session.test.mjs`；`aggregate.test.mjs`／`dateRange.test.mjs` 補測試。
- 新增 `設定登入帳密.bat`、`tools/ems-report/.env`（已 gitignore，明示密碼為明文儲存）。
- `tools/ems-report/logger.mjs`、`config.mjs`：執行紀錄自動寫入 `out/last-run.log`。

### 已驗證
- `npm run tool:ems:test`：20 項全數通過（原 14 項）。
- 新增測試直接重現兩個實跑缺陷：含時間的日期樣板、被「分隊 自行受理」誤導的欄位判定。

---

## 2026-07-26　v1.10 小工具第二、三階段：查詢、匯出、分隊彙總統計

### 需求描述
完成「各分隊到院前預警比率」的自動化：查詢上個月已結案案件 → 匯出兩份 Excel
（全部／到院前傳送預警）→ 依分隊彙總並產出比較表。

### 探測發現與踩到的坑
1. **上方 header 那排報表連結，登入直後並不存在**（只有「首頁」），
   要進入報表系統後才會出現。原本用它導航必然逾時失敗，改走左側選單。
2. **「查詢」與「匯出EXCEL」不是標準表單按鈕**，而是 `<img id="_btnQuery">`／`<img id="_btnExcel">`，
   因此第一版探測器（只掃 input/button/select）完全掃不到。已擴充為掃描所有帶 onclick
   的元素與圖片，並同步加強遮蔽（資料列表內元素跳過、5 碼以上數字遮蔽）。
3. **兩個進階搜尋是同頁展開，不是彈出視窗**（`triggleTable()`／`triggleTable2()`）。
   展開函式是 toggle，盲目呼叫兩次會把已展開的區塊收起來，故改為「先檢查可見性再決定是否切換」。
4. **SheetJS 的 ESM 版本必須先 `set_fs(fs)`**，否則 `readFile`／`writeFile` 直接拋
   `cannot save file`。這個問題只有在實際讀寫檔時才會出現，已用整合測試釘住。

### 修改的檔案與內容摘要
- 新增 `tools/ems-report/navigation.mjs`：frame 查找（每次重查，因 POST 導頁會重建 frame）、
  導向查詢頁（左側選單為主、直接載入網址為備援）、`ensureFieldVisible` 確保欄位可見。
- 新增 `tools/ems-report/scrape.mjs`：偵測系統日期格式（讀 My97DatePicker 的 `dateFmt`）、
  填入期間與救護狀態、兩次查詢與匯出；下載監聽同時涵蓋主視窗與新開分頁，避免彈窗下載漏接。
- 新增 `tools/ems-report/workbook.mjs`：匯出檔解析，**自動定位標題列**
  （政府匯出檔上方常有報表名稱與查詢條件說明列）；`describeWorkbook` 只回報欄名與筆數。
- 新增 `tools/ems-report/aggregate.mjs`：`resolveSquadColumn`／`countBySquad`／
  `buildComparison`／`summarize`／`formatRatio`，全部為純函式。
- 新增 `tools/ems-report/report.mjs`：終端機對齊表格（中日韓字元寬度計算）與 Excel 報表輸出。
- 新增 `tools/ems-report/xlsxNode.mjs`：SheetJS 的 Node 包裝，統一處理 `set_fs`。
- 新增測試 `aggregate.test.mjs`、`workbook.test.mjs`（共 14 項，含寫出／讀回真實 Excel）。
- `tools/ems-report/dateRange.mjs`：`formatDateForSite` 由三種固定格式改為樣板轉換
  （支援 `yyyy`／`yy`／`ryyy` 民國年／`MM`／`dd`），配合執行時偵測到的系統格式。
- `tools/ems-report/probe.mjs`：抽出導航邏輯至 navigation.mjs；擴充可點擊元素擷取。
- `tools/ems-report/config.mjs`：補上 frame 名稱、AP 代號、備援網址產生器、查詢欄位與按鈕
  選擇器、下拉選項實際值、分隊欄名候選、下載逾時。
- `tools/ems-report/index.mjs`：串接完整流程；解析失敗時保留原始檔並輸出結構診斷。
- `package.json`：新增 `xlsx`（SheetJS 官方 CDN 版）；測試指令改為掃描 `*.test.mjs`；版本 → 1.10.0。
- `docs/SPEC.md`：新增 4.5 探測結果、4.7 統計規則，模組職責與進度同步更新。

### 個資防護（沿用並強化）
- 匯出的原始明細只落在 `out/raw/`，**統計成功後自動刪除**；解析失敗才保留供比對格式，並明確警告。
- 最終報表只有分隊名稱與數字；`describeWorkbook` 的輸出經測試斷言不含任何資料列內容。
- 探測模式新增兩道保險：資料列表（列數 > 5 的表格）內元素一律跳過、5 碼以上連續數字遮蔽。

### 已驗證
- `npm run tool:ems:test`：14 項全數通過。
- 以合成的「含說明列」Excel 做端對端驗證：標題列定位、分隊計數、比率計算、
  Excel 報表寫出與讀回皆正確（120/80/30 案件對應 24/4/0 預警，比率 20.0%／5.0%／0.0%，合計 12.2%）。

### 待驗證
- 尚未對真實系統實跑。日期格式與匯出檔的分隊欄名以實跑結果為準，
  若欄名不在 `SQUAD_COLUMN_CANDIDATES` 內，程式會列出實際欄名並保留原始檔以便補上。

---

## 2026-07-26　v1.9.1 小工具改為雙擊捷徑執行

### 問題描述
使用者反映兩點：(1) 不想自己打指令，原以為工具是直接做在網站上；
(2) 辦公室電腦連 Python 都沒有，不確定能否安裝東西，並詢問 Node.js 是否為電腦內建。

### 說明與根本原因
- **網頁做不到自動抓取**：瀏覽器同源政策禁止網站登入並讀取另一個網域（emsdt.tyfd.gov.tw）的內容，
  這是瀏覽器的安全設計，任何網站都不行。唯一繞法是架伺服器代抓，但那等於把個案明細送上雲端，
  與使用者的個資要求牴觸，故不採用。
- **Node.js 並非 Windows 內建**，須自行安裝；使用者選擇在家中電腦執行（已有 v24.16.0），
  必要時遠端回家處理，因此保留全自動方案。
- 打指令這點屬實可改：改用與既有「啟動業務管理系統.bat」相同的雙擊捷徑模式。

### 修改的檔案與內容摘要
- 新增 `救護預警統計.bat`：日常使用；檢查 Node.js、缺套件自動 `npm install`、執行 `run`。
- 新增 `救護預警統計-設定用.bat`：探測模式專用，畫面明示「只記錄欄位名稱、不記錄個案資料、不截圖」。
  兩支批次檔沿用既有慣例維持純 ASCII 訊息，避免主控台中文亂碼。
- `tools/ems-report/logger.mjs`：`prompt` 由自行監聽 stdin 改用 `node:readline/promises`
  （經 .bat → npm → node 多層轉手時相容性較好）；並修正 **輸入串流結束（EOF）時
  等待中的 `question()` 永遠不會 resolve 而卡死** 的問題——改為與 `close` 事件競賽，
  EOF 回傳 `null`；新增 `closePrompt()` 讓程式能正常結束。
- `tools/ems-report/probe.mjs`：`prompt` 回傳 `null` 時視同結束，避免 EOF 下無限擷取迴圈。
- `tools/ems-report/index.mjs`：結束時呼叫 `closePrompt()`。
- `docs/SPEC.md`：4.3 節改以雙擊捷徑為主要執行方式，指令列列為等價寫法；目錄結構補上兩支 .bat。

### 已驗證
- 以 `printf 'abc\nq\n' | node` 模擬 EOF：第一次輸入正確取得 `abc`，串流結束後回傳 `null`
  並正常結束（exit 0），修正前會拋出 unsettled top-level await 並卡住。
- `npm run tool:ems:test` 4 項測試維持通過。

---

## 2026-07-26　v1.9 本機小工具（第一階段）：救護紀錄表查詢 — 到院前預警比率統計

### 需求描述
使用者要做「第一個小工具」：登入桃園市政府消防局緊急救護管理系統
（`https://emsdt.tyfd.gov.tw/EmmWeb/ActionControlServlet`）的報表系統，
查詢上個月 1 號 ~ 最後一天、救護狀態「已結案」的救護紀錄表，
分別匯出「全部」與「院前預警＝到院前傳送預警」兩份 Excel，
再比較各分隊的「到院前預警案件數 / 總案件數」比值。
使用者另特別要求：**過程牽涉個人資料，設計時務必不能讓個資外洩**。

### 設計決定與理由
1. **做成本機 CLI，不做在網頁上**：網站是 Firebase Hosting 的靜態前端，
   瀏覽器端受同源政策限制，本來就無法登入外部系統、處理驗證碼與下載檔案；
   更關鍵的是匯出檔含個案明細，放在本機處理才能保證不上雲。
2. **驗證碼由使用者本人輸入，不做自動辨識**：自動破解等於繞過該系統的防自動化機制，
   不做；改為有頭瀏覽器 + 輪詢等待登入完成，帳密可代填以減少打字。
3. **用 `playwright-core` + 本機 Chrome**：避免下載上百 MB 的 Chromium。
4. **先做探測模式**：目標系統為 Java `ActionControlServlet` 架構、全站 POST 導頁，
   登入後的頁面結構在無帳號的情況下無法取得，故先提供 `probe` 讓使用者實跑取得結構，
   再據以撰寫查詢與匯出步驟。

### 個資防護作法（寫入 SPEC 第 4.2 節）
- 全程本機執行：不寫入 Firestore、不呼叫外部 API、不上傳檔案。
- 原始匯出檔只落在 `tools/ems-report/out/raw/`，統計後自動刪除（`--keep-raw` 才保留）。
- 最終報表僅含分隊、案件數、預警數、比率，無任何個人欄位。
- `.gitignore` 排除 `tools/**/out/`，原始檔與報表都不會進版控。
- log 只印流程與筆數；帳號輸出前以 `maskAccount` 遮蔽。
- `probe` 只擷取欄位／按鈕／下拉選項名稱，**不擷取任何表格資料列、不截圖**。
- 帳密只讀 `tools/ems-report/.env`（已 gitignore），並明文禁用 `VITE_` 前綴，
  避免誤放進根目錄 `.env` 而被 Vite 打包進公開的前端檔案。

### 修改的檔案與內容摘要
- 新增 `tools/ems-report/config.mjs`：網址、登入欄位選擇器、瀏覽器設定、輸出路徑、查詢條件文字。
- 新增 `tools/ems-report/dateRange.mjs`：`getMonthRange` / `getPreviousMonthRange` /
  `resolveMonthRange` / `formatDateForSite`，皆為純函式。
- 新增 `tools/ems-report/dateRange.test.mjs`：4 組 node:test 測試（含閏年、跨年、格式錯誤）。
- 新增 `tools/ems-report/session.mjs`：啟動本機 Chrome、代填帳密、輪詢等待登入完成
  （驗證碼打錯退回登入頁時會自動再補帳密）。
- 新增 `tools/ems-report/probe.mjs`：互動式頁面結構探測，逐 frame 擷取連結／輸入框／下拉／按鈕／表頭。
- 新增 `tools/ems-report/logger.mjs`：分階段輸出、錯誤含階段名稱、`maskAccount` 帳號遮蔽、終端機 prompt。
- 新增 `tools/ems-report/index.mjs`：CLI 進入點（`probe` / `run`，支援 `--month=` 與 `--keep-raw`）。
- 新增 `tools/ems-report/README.md`、`.env.example`。
- `.gitignore`：新增 `tools/**/out/`。
- `package.json`：新增 `tool:ems`、`tool:ems:test` 指令與 `playwright-core` 開發依賴；版本 → 1.9.0。
- `src/pages/ToolsPage.tsx`：由「保留區域」改為工具說明頁，載明本機執行與個資不上雲的理由。
- `docs/SPEC.md`：新增第 4 章「本機小工具」（目的、個資規範、指令、流程、模組職責、進度），
  原第 4~6 章順延為 5~7 章；路由表 `/tools` 說明、目錄結構、檔頭版本行同步更新。

### 已驗證
- `npm run tool:ems:test`：4 項測試全數通過。
- 以 headless Chrome 實連目標站：登入頁四個選擇器（帳號／密碼／驗證碼／登入鈕）皆各命中 1 個元素。

### 待辦（第二、三階段）
- 需使用者實跑 `npm run tool:ems -- probe` 取得「報表系統 → 救護紀錄表查詢」的實際頁面結構，
  才能實作日期填入、進階搜尋、匯出 Excel 與分隊彙總。目前執行 `run` 會明確報錯提示此事。

---

## 2026-07-26　v1.8.1 屬性與待辦公版的刪除一併限管理員

### 需求描述
v1.8 只鎖了「刪除業務」，使用者確認實測正常後要求：**屬性管理與待辦公版的刪除也要鎖成只有管理員能做**。

### 根本原因
需求變更（非缺陷）：v1.8 依當時指示僅鎖業務刪除，屬性與公版為共用設定，
一般使用者誤刪會影響所有人（刪屬性還會連帶把底下業務批次轉移），故一併收緊。

### 修改的檔案與內容摘要
- `firebase/firestore.rules`：`categories` 與 `checklistTemplates` 由 `allow update, delete: if isApproved()`
  拆為 `allow update: if isApproved()` + `allow delete: if isAdmin()`；檔頭權限模型註解同步更新。
- `src/lib/permissions.ts`：新增純函式 `canDeleteCategory`、`canDeleteTemplate`（皆等同 isAdmin）。
- `src/pages/CategoriesPage.tsx`：由 `useAuth()` 取得 isAdmin，透過新增的 `canDelete` prop 傳入
  `SortableCategoryRow`；非管理員不顯示「刪除」按鈕（改名、拖曳排序、新增不受影響）。
- `src/pages/ChecklistTemplatesPage.tsx`：同上，`TemplateCard` 新增 `canDelete` prop，
  非管理員不顯示「刪除」公版按鈕（改名、加項目、改項目、刪項目、拖曳排序不受影響）。
- `scripts/rules.test.mjs`：補上「管理員可刪除屬性」「成員不可刪除屬性」「成員可編輯公版」
  「成員不可刪除公版」四項測試，並在預置資料加入 cat-2 與 tpl-1。
- `package.json`：版本 `1.8.0` → `1.8.1`。

### 規格外決定
- 公版內「單一項目」的新增/修改/刪除仍屬編輯（Firestore 的 update），一般使用者可操作；
  受限的是刪除整份公版。若日後也要鎖項目層級，需改為由規則比對 items 陣列長度或改資料結構。

### 驗收
- `npm run build` 零錯誤；規則以 `firebase deploy` 編譯通過並發布。
- 線上實測（臨時非管理員帳號）：待審核者對 categories / checklistTemplates 的刪除皆回 403。

---

## 2026-07-25　v1.8 登入管制：帳號審核制 + 角色權限 + 資料改為多人共用

### 需求描述
1. **登入要有管制、要有使用者權限**。
2. 管理員為 `seansu1220@gmail.com`（權限最大）；其他人註冊後**必須經管理員允許才能成為正式帳號**。
3. 兩種帳號的差別：**只有管理員能刪除業務**，其他人不行。
4. 使用者補充：目前主要仍是他個人的業務，但同事代理時要能「點進來看他有什麼待辦、幫他新增業務」，
   故**資料為大家共用同一批**（未來擴充多人再調整邏輯）。

### 根本原因
需求變更（非缺陷）：原系統設計為「單一使用者、多裝置」，所有資料以 `ownerUid` 做硬隔離
（每個帳號只看得到自己的資料），既無角色概念，也無註冊審核；任何人都能自行註冊直接使用，
且任何人都能刪除自己看得到的業務。

### 修改的檔案與內容摘要

**A. 型別與設定（型別先行 / 配置驅動）**
- `src/types/user.ts`：新增 `UserRole`（admin | member）、`UserStatus`（pending | approved | rejected）；
  `AppUser` 新增 `role`、`status`、`reviewedAt`、`reviewedBy`。
- `src/config/constants.ts`：新增 `ADMIN_EMAILS`（管理員 email 白名單，註明須與 firestore.rules 同步）、
  `USER_STATUS_LABELS`（中文標籤 + 色調）、`USER_ROLE_LABELS`。
- `src/lib/permissions.ts`（新增，純函式）：`isAdminEmail`、`resolveRole`、`resolveInitialStatus`、
  `isAdmin`、`isApproved`、`canDeleteTask`、`canManageUsers`；管理員一律以 **email 白名單**認定，
  不看資料庫欄位（避免竄改文件提權）。

**B. 帳號審核流程**
- `src/services/authService.ts`：`ensureUserDoc` 建立文件時依 email 決定 `role/status`
  （管理員 → admin/approved；其他人 → member/**pending**），已有 status 則不覆寫；
  舊資料（無 status）自動補寫。`register` 同步寫入 role/status。
  新增 `subscribeUserProfile`（即時訂閱自己的帳號文件）、`mapUserData`（舊資料相容推導）。
- `src/context/AuthProvider.tsx`：改用 `subscribeUserProfile` **即時訂閱**——管理員核准後，
  待審核者的畫面自動解鎖，不需重新登入；`ensureDefaultCategories` 僅在帳號已核准時才呼叫
  （待審核帳號碰 categories 會被規則擋下）；context 新增 `isAdmin`、`isApproved` 兩個衍生旗標。
- `src/context/authContext.ts`：`AuthContextValue` 新增 `isAdmin`、`isApproved`。
- `src/components/ProtectedRoute.tsx`：未核准者顯示 `PendingApprovalPage`，不進入系統、不載入任何業務資料。
- `src/pages/PendingApprovalPage.tsx`（新增）：待審核 / 未通過的提示畫面（含帳號資訊與登出）。
- `src/pages/RegisterPage.tsx`：註冊表單上方加註「新帳號需經管理員核准後才能使用」。
- `src/services/userService.ts`（新增）：`subscribeUsers`（待審核排最前）、`setUserStatus`（核准/拒絕，
  記錄 reviewedAt / reviewedBy）。
- `src/pages/UsersPage.tsx`（新增）：`/users` 使用者管理頁（僅管理員，非管理員導回首頁）——
  帳號清單、狀態徽章、核准 / 停用（二次確認）、待審核數量提醒；管理員帳號不可在此調整。
- `src/App.tsx`、`src/components/Layout.tsx`：新增 `/users` 路由；導覽列「使用者管理」僅管理員可見，
  右上角顯示名稱後加「（管理員）」。

**C. 資料由「各自隔離」改為「全體共用」**
- `src/services/taskService.ts`、`categoryService.ts`、`checklistTemplateService.ts`：
  訂閱查詢移除 `where('ownerUid','==',uid)`（改讀整個集合），對應簽名去掉 ownerUid 參數；
  `countTasksInCategory` / `reassignTasksCategory` 同步移除 ownerUid 條件；
  `ensureDefaultCategories` 改為「整個集合為空」才建立（避免第二位使用者登入時重複建立預設屬性）。
  `ownerUid` 欄位保留，語意改為「**建立者**」並於檔頭註明。
- `src/hooks/useTasks.ts`、`useCategories.ts`、`useChecklistTemplates.ts`：配合新簽名。
- `src/pages/CategoriesPage.tsx`：配合新簽名。
- `src/pages/TaskDetailPage.tsx`：**刪除業務卡片僅管理員可見**；表單的 `ownerUid` 改傳「目前登入者」
  （原本傳業務建立者，會導致同事在他人業務內新增屬性時被規則擋下）。
- `src/components/ChecklistTemplateBar.tsx`：「另存為公版」的建立者改為目前登入者（同上原因）。

**D. 安全規則（權限最終防線）**
- `firebase/firestore.rules`：改寫。`isAdmin()` 以 `request.auth.token.email` 比對白名單；
  `isApproved()` = 管理員 or 自己的 users 文件 `status == 'approved'`；
  tasks/categories/checklistTemplates 讀取與更新須已核准、建立強制 `ownerUid == uid`、
  **tasks 的 delete 僅管理員**；users 拆成 `get`（本人或管理員）與 `list`（僅管理員），
  建立時強制 role/status 依 email 決定，更新時**本人不可改自己的 role/status**（不可自我核准）。
- `scripts/rules.test.mjs`（新增）：涵蓋管理員 / 成員 / 待審核 / 未登入 / 自我提權共 20 項規則測試。

### 規格外決定
- 管理員判定用 **email 白名單**而非 users 文件的 role 欄位：即使有人竄改自己的文件也無法提權；
  代價是白名單需在 `constants.ts` 與 `firestore.rules` 兩處手動同步（兩處皆已加註警語）。
- 管理員在 `isApproved()` 中短路（不查文件），確保即使自己的 users 文件缺欄位也不會被鎖在系統外。
- 屬性與待辦公版的**刪除未限管理員**（使用者只要求鎖「刪除業務」）；日後要收緊只需改規則與 permissions.ts。
- 帳號被停用（rejected）只擋登入使用，**不刪除**其建立的資料。
- 前端判斷管理員時，email 一律取自 Firebase 登入資訊（與安全規則使用的 token email 同源），
  不用 users 文件內的 email 欄位，避免舊文件欄位缺漏導致管理員被誤判為一般使用者。

### 驗收
- `npx tsc -b` 型別檢查零錯誤；`npm run build` 零錯誤（僅 bundle 體積 >500kB 常規警告）。
- `scripts/rules.test.mjs` **尚未實際執行**：firebase-tools 15 的模擬器需 JDK 21，本機僅有 Java 8
  （為避免影響本機既有 Java 環境未安裝新 JDK）。
- 改以**線上實測**替代：部署後以臨時測試帳號（非管理員）直接呼叫 Firestore REST API 實測 8 項，全數通過——
  可建立自己的 pending 文件 ✅／讀不到業務清單（403）✅／不可新增業務（403）✅／不可自我核准（403）✅／
  不可自我提權為 admin（403）✅／不可列出使用者清單（403）✅／可讀自己的文件 ✅／可改自己的顯示名稱 ✅。
  測試後已刪除該 Auth 帳號與其 Firestore 文件。
- **尚未實測**：「已核准的一般使用者」路徑（需管理員核准一個帳號才能測），
  待第一位同事註冊並核准後確認；規則上僅差 `status == 'approved'` 的字串比對。

---

## 2026-07-25　v1.7 說明欄加大 + 待辦流程控管（編輯期限/拖曳排序/進度）+ 待辦公版

### 需求描述
1. **業務詳情的「業務說明」欄位太小**，輸入長內容不好看也不好編輯。
2. **多流程業務（如標案）需要控管**：使用者希望把流程列成待辦事項逐項打勾，
   但一開始不知道各關卡期限，**待辦必須能事後編輯期限**。
3. **待辦公版**：能把做過的一套流程存成公版，之後新增業務時自動匯入成待辦，不必每次重打。

### 根本原因
需求變更（非缺陷）：
- 說明欄原為 `rows={3}` 且未開放調整高度。
- 原待辦（v1.1 起）只能新增/勾選/刪除，**無法編輯**，排序固定依期限，
  無法表達「流程先後」，也沒有整體完成度視覺回饋。
- 系統原無範本概念，重複性流程需逐筆重打。

### 修改的檔案與內容摘要

**功能 A：業務說明欄位加大**
- `src/components/ui.tsx`：新增 `TEXTAREA_CLASS`（＝`INPUT_CLASS` + `resize-y leading-relaxed`），
  多行欄位可自行拖曳右下角調整高度。
- `src/components/TaskForm.tsx`：業務說明 `rows` 3 → 10、備註 2 → 4，兩者改用 `TEXTAREA_CLASS`。
- `src/components/CompletionSection.tsx`：完成說明 `rows` 2 → 3、改用 `TEXTAREA_CLASS`。

**功能 B：待辦事項強化（多流程業務控管）**
- `src/types/task.ts`：`ChecklistItem` 新增 `sortOrder: number`（流程順序）。
- `src/lib/checklistLogic.ts`（新增，純函式）：`ChecklistSortMode`（'custom' | 'deadline'）與
  `CHECKLIST_SORT_MODES` 標籤配置；`withChecklistOrder`（舊資料無 sortOrder 時以索引遞補）、
  `nextChecklistSortOrder`、`sortChecklistItems(items, mode)`、`checklistProgress`（total/done/percent）、
  `checklistDeadlineToneClass`（逾期紅 / urgent 橙 / 其餘灰，沿用 `REMINDER_DAYS.urgent`）。
- `src/services/taskService.ts`：
  - `mapTaskData` 以 `withChecklistOrder` 補 sortOrder（舊資料相容）。
  - `buildChecklistItem` 加 `sortOrder`；`addChecklistItem` 以 `nextChecklistSortOrder` 接在最後。
  - 新增 `updateChecklistItem(existing, itemId, {content, deadline})`——編輯內容與期限
    （期限可由 null 補上，或清空回 null），不動勾選狀態與順序。
  - 新增 `reorderChecklistItems(existing, orderedIds)`——依給定順序重寫 sortOrder（0..n-1）。
- `src/components/ChecklistSection.tsx`：改寫。上方顯示**完成進度條**（已完成 N / 總數 + 百分比）；
  新增**排序模式切換**（流程順序 / 依期限）；「流程順序」模式且未鎖定、未編輯中時可**拖曳把手**排序
  （@dnd-kit，桌機滑鼠 5px、手機長按 200ms；本地 state 樂觀更新，失敗還原）；
  每列新增「編輯」進入行內編輯（內容 input + 期限 date + 儲存/取消）；
  無期限未勾項目顯示灰字「未定期限」；列拆為子元件 `ChecklistRow`（`useSortable`）。

**功能 C：待辦公版（範本）**
- `src/types/checklistTemplate.ts`（新增）：`ChecklistTemplateItem { id, content, sortOrder }`、
  `ChecklistTemplate { id, name, items, ownerUid, createdAt, updatedAt }`。
- `src/config/constants.ts`：`COLLECTIONS` 新增 `checklistTemplates`。
- `firebase/firestore.rules`：新增 `checklistTemplates/{templateId}` 規則（比照 tasks，僅 ownerUid 本人可存取）。
- `src/services/checklistTemplateService.ts`（新增）：`subscribeChecklistTemplates`（依名稱排序）、
  `createChecklistTemplate(name, contents, ownerUid)`、`renameChecklistTemplate`、
  `updateChecklistTemplateItems`（覆寫整份項目並重編 sortOrder 為 0..n-1）、`deleteChecklistTemplate`、
  `buildTemplateItems`；讀取時對缺 sortOrder 的項目以索引遞補。
- `src/hooks/useChecklistTemplates.ts`（新增）：比照 `useCategories` 的訂閱 hook。
- `src/services/taskService.ts`：新增 `buildChecklistItemsFromTemplate(templateItems, startSortOrder)`
  （期限一律 null）、`appendChecklistFromTemplate(existing, template)`（附加至現有待辦之後，
  空公版擋下並回中文錯誤）、`extractChecklistContents(existing)`（依流程順序取內容，供另存公版）；
  `createTask` 新增第三參數 `initialChecklistItems`（預設 `[]`）。
- `src/components/ChecklistTemplateBar.tsx`（新增）：待辦區塊上方工具列——選公版「套用公版」（二次確認）、
  「另存為公版」（名稱擋空白與重複、無待辦時擋下），並連結至 `/templates`。
- `src/pages/ChecklistTemplatesPage.tsx`（新增）：`/templates` 公版管理頁——新增/改名/刪除公版，
  公版項目可新增、就地改內容、刪除、拖曳排序（子元件 `TemplateCard`、`SortableTemplateItemRow`）。
- `src/pages/NewTaskPage.tsx`：新增「待辦公版」下拉（有公版時才顯示），建立業務時帶入初始待辦。
- `src/App.tsx`：新增受保護路由 `templates`；`src/components/Layout.tsx`：導覽列加「待辦公版」。
- `package.json`：版本 `1.6.0` → `1.7.0`。

### 規格外決定
- 「流程順序」模式下**已勾選項目不移到最後**（維持流程先後的閱讀順序）；「依期限」模式才把已勾項目排最後。
- 公版**不含期限欄位**（含相對天數亦未實作）：使用者建立流程時通常尚未確定各關卡日期，
  套用後於待辦列以「編輯」逐項補期限。
- 套用公版採**附加**而非覆蓋，避免誤刪既有待辦。

### 驗收
- `npm run build`（tsc -b && vite build）零錯誤（僅 bundle 體積 >500kB 常規警告）。
- 舊資料相容：既有待辦無 `sortOrder` 時以陣列索引遞補，不需資料遷移。
- **注意**：新集合 `checklistTemplates` 的安全規則需部署後才可使用（`npx firebase-tools deploy`）。

---

## 2026-07-24　v1.6 版本號顯示 + 小工具區改為保留區域

### 需求描述
1. **右上角顯示版本號**：使用者無法確認線上是否為最新版本，需在頁面右上角標註版本號（滑過顯示建置時間），確保有載入到最新版本。
2. **小工具區暫緩實作**：使用者希望先「保留區域」，待內部系統匯出規格確定後再評估作法，故移除先前的「表格轉 Excel」工具與 xlsx 依賴。

### 根本原因
需求變更（非缺陷）：v1.5 僅 commit 未部署，使用者線上看不到新版；且需一個可視的版本標記自我驗證。小工具的實際工具尚無確定規格。

### 修改的檔案與內容摘要
- `package.json`：版本號 `0.1.0` → `1.6.0`；移除 `xlsx` 依賴（bundle 由 ~1.15MB 降至 ~816KB）。
- `vite.config.ts`：建置期由 package.json 讀版本號、記錄建置時間，以 `define` 注入全域常數 `__APP_VERSION__`、`__BUILD_TIME__`。
- `src/vite-env.d.ts`：宣告上述兩個注入常數的型別。
- `src/config/constants.ts`：新增 `APP_VERSION`、`APP_BUILD_TIME`（ISO → 本地 yyyy-MM-dd HH:mm）。
- `src/components/Layout.tsx`：導覽列右側顯示 `v<版本>`（等寬字、灰色，title 顯示建置時間）。
- `src/pages/ToolsPage.tsx`：改寫為「保留區域」，僅列出規劃中的工具佔位卡（配置驅動的 `PLANNED_TOOLS`）。
- `src/lib/tableParse.ts`：移除（隨表格轉 Excel 工具一併移除）。

---

## 2026-07-24　v1.5 定期業務 + 小工具區（表格轉 Excel）

### 需求描述
兩項新功能：
1. **定期業務（週期性業務）**：業務可設定週期規則（每月固定日 / 每週固定星期 / 每 N 天 / 每年固定日期）。
   完成一期後同一筆業務的期限自動跳至下一期，並在進度紀錄自動寫一筆「本期完成」，歷史都留在同一張卡。
2. **小工具區**：新增 `/tools` 頁面，第一個工具「表格轉 Excel」——貼上從網頁 / 內部系統複製的表格文字即可匯出 .xlsx；
   另放一張「內部系統資料匯出（規劃中）」佔位卡。

### 根本原因
需求變更（非缺陷）：原 `Task` 僅支援單次 `deadline`，無法表達週期性業務；使用者另需一個匯出小工具集中區。

### 修改的檔案與內容摘要

**功能 A：定期業務**
- `src/types/task.ts`：新增可辨識聯集 `RecurrenceRule`（monthly/weekly/everyNDays/yearly）；
  `Task` 與 `TaskDraft` 各新增 `recurrence: RecurrenceRule | null`。
- `src/lib/recurrence.ts`（新增，純函式）：`nextOccurrence(rule, fromDate, {inclusive})` 回傳下一個週期日
  （monthly/yearly 以字串比較決定當期或次期、day 超界夾為月底、2/29 平年夾 2/28；weekly 取下一個該星期幾；
  everyNDays 一律 `addDaysToDate(fromDate, n)`）；`describeRecurrence(rule)` 中文描述；`isRecurring(task)`。
  日期運算重用 `taskLogic.addDaysToDate`（以 `T00:00:00` 建本地日期避免時區偏移）。
- `src/services/taskService.ts`：`mapTaskData` 加 `recurrence: data.recurrence ?? null`（舊資料相容）；
  新增 `completeRecurringCycle(existing, {date,time,note})`——單次 `updateDoc` 同時 append「本期完成 / 本期完成：<note>」
  進度並將 `deadline` 更新為 `nextOccurrence`（起算基準取現有期限與完成日期較大者），不設 completed；
  `recurrence` 為 null 時 throw 中文錯誤（標明位置）。
- `src/components/TaskForm.tsx`：`buildInitialDraft` 加 `recurrence`；新增「週期」區塊
  （select 型別 + 依選擇顯示 monthly 日 / weekly 星期 / everyNDays 天數 / yearly 月+日 輸入）；
  週期參數以字串狀態管理、送出時 `resolveRecurrence` 驗證（空 / 非正整數 / 超界擋下並顯示中文錯誤）；
  選了週期但期限留空時自動帶入 `nextOccurrence(rule, today(), {inclusive:true})`，並顯示提示小字；展期流程一併帶入週期。
- `src/components/CompletionSection.tsx`：依 `task.recurrence` 分流——定期業務主按鈕「完成本期」
  （`completeRecurringCycle`，confirm 說明期限將跳下一期，成功後清空 note、date/time 重設）＋次要 ghost 按鈕
  「結束定期並鎖定」（走原 `completeTask`）；單次業務維持原「標記完成」。
- `src/pages/TaskDetailPage.tsx`：`TaskForm` 的 initial 帶入 `recurrence`；完成卡標題 / 說明依是否定期切換文案。
- `src/lib/taskLogic.ts`：`ReminderItem` 新增選填 `recurrenceLabel?`；`getReminderTasks` 對 kind='task' 且
  定期業務帶入 `describeRecurrence` 結果（排序不變）。
- `src/pages/HomePage.tsx`、`src/components/ReminderPanel.tsx`：定期業務 / 提醒項顯示紫色（violet）「定期」徽章，
  HomePage 後綴顯示週期描述、ReminderPanel 以 title tooltip 顯示。

**功能 B：小工具區**
- `package.json`：新增依賴 `xlsx`（SheetJS 官方 CDN tarball `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`，
  版本 0.20.3；官方 registry 已停更，故用 CDN 版）。
- `src/lib/tableParse.ts`（新增，純函式）：`parseClipboardTable(text)` 依換行拆列（去尾端空列）、
  有 Tab 以 \t 拆欄，否則多數列含逗號時以逗號做簡易 CSV 拆（不處理引號跳脫，已註明限制），其餘每列單欄。
- `src/pages/ToolsPage.tsx`（新增）：頁首「小工具」；卡片一「表格轉 Excel」（可展開收合、貼上 textarea 為 monospace、
  前 20 列預覽 + 欄列統計、檔名輸入預設「匯出資料」、`XLSX.utils.aoa_to_sheet` + `XLSX.writeFile` 匯出、
  空資料 / 例外以 `ErrorBanner` 顯示）；卡片二「內部系統資料匯出（規劃中）」灰色佔位。
- `src/App.tsx`：受保護路由新增 `tools`；`src/components/Layout.tsx`：導覽列「屬性管理」後加「小工具」NavLink。

### 規格外決定
- `RecurrenceRule` 的 monthly `day` 於當月超界（如 2 月選 31 號）時，`nextOccurrence` 夾為該月最後一天，
  對應每年 2/29 於平年夾為 2/28；此為 SPEC 所要求的邊界處理，於此明記。
- 「定期」徽章使用 Tailwind violet 色系；因既有 `Badge` 元件的 `Tone` 未含 purple/violet，改以行內 `<span>` 呈現
  （比照 ReminderPanel 既有「待辦」藍色徽章寫法），未擴充 `Tone` 型別以免影響其他元件。
- xlsx 併入主 bundle 使其體積增大（>500kB 警告仍為常規警告，非錯誤）；未另做 code-split。

### 驗收
- `npm install`（xlsx 0.20.3 自 SheetJS CDN）成功；`npm run build`（tsc -b && vite build）零錯誤
  （僅 bundle 體積 >500kB 常規警告）。

---

## 2026-07-23　v1.4 無期限業務永遠顯示於提醒與列表頂端

### 問題描述
依 SPEC v1.4（2.2 節）：無期限的未完成業務容易被埋沒，需保證它們永遠曝光——
（1）首頁提醒卡永遠顯示無期限未完成業務（不受 7/30 天視窗限制），
（2）業務列表未完成之中將無期限者排到最上面。

### 根本原因
需求變更（非缺陷）：原邏輯將無期限業務排在最後或排除於提醒之外，
使用者反映這類「沒設期限」的業務反而最容易被遺忘，故調整為優先曝光。

### 修改的檔案與內容摘要
- `src/lib/taskLogic.ts`：
  - `ReminderItem.deadline` 型別由 `string` 改為 `string | null`（無期限業務為 null）。
  - `getReminderTasks`：未完成且無期限（deadline===null）的業務一律納入（kind='task'，
    不受 withinDays 限制）；排序改為有期限者在前（近到遠），無期限者集中排最後。
    待辦（checklist）來源邏輯不變（仍只納入未勾且有期限者）。
  - `sortTasks`：未完成之中改為「無期限在前 → 依期限近到遠 → 再依 updatedAt 新到舊」；
    已完成群組維持原規則（有期限近到遠、無期限最後）。以 doneA 判斷方向。
- `src/components/ReminderPanel.tsx`：
  - 將提醒拆為「有期限」與「無期限」兩段；無期限段以細分隔線 + 小標題「未定期限」區隔，
    排在有期限段之後，每筆以灰色「未定期限」徽章取代日期與剩餘天數欄位。
  - 抽出共用子元件 `ReminderTitle`（名稱 + 待辦徽章 + 屬性標籤）供兩段使用。
  - 有期限項目的顏色規則與「展開 30 天」切換行為不變；空狀態沿用 `reminders.length===0`
    判斷（無期限項目已計入陣列，有項目時不算空）。

---

## 2026-07-23　v1.3 屬性排序改拖曳

### 問題描述
依 SPEC v1.3（2.4 節）將屬性管理頁 `/categories` 的排序方式，
由「上移 ↑ / 下移 ↓」按鈕改為拖曳排序：桌機滑鼠拖曳、手機長按拖曳，
每列前方設拖曳把手，放開後依新順序批次寫入 `sortOrder`（0..n-1）。

### 根本原因
需求變更（非缺陷）：使用者調整排序操作模型，改用直覺的拖曳取代逐格移動。

### 修改的檔案與內容摘要
- `package.json`：新增依賴 `@dnd-kit/core`、`@dnd-kit/sortable`、`@dnd-kit/utilities`。
- `src/services/categoryService.ts`：移除 `swapCategoryOrder`（上移/下移用），
  新增 `reorderCategories(orderedIds: string[])`——以 `writeBatch` 將每筆屬性的
  `sortOrder` 依陣列索引重寫為 0..n-1，try-catch 中文錯誤含函式位置。
- `src/pages/CategoriesPage.tsx`：移除上移/下移按鈕與 `handleMove`、`IconButton`；
  以 `DndContext` + `SortableContext`（`verticalListSortingStrategy`）包住清單，
  抽出 `SortableCategoryRow` 元件（`useSortable`），每列加拖曳把手
  （⠿ 圖示、觸控目標 40px、`touch-none`、`cursor-grab`）。
  感測器：`PointerSensor`（distance 5）＋ `TouchSensor`（delay 200ms、tolerance 8），
  手機長按 200ms 才啟動拖曳以避免與捲動衝突。
  新增本地順序 state `orderedCategories`：`onDragEnd` 以 `arrayMove` 算新順序後
  樂觀更新畫面，再呼叫 `reorderCategories`；失敗顯示中文錯誤並還原為訂閱資料順序。
  以 `useEffect` 在「非拖曳且非儲存中」時才與 `useCategories` 即時訂閱同步，
  避免 Firestore 寫入回波把畫面閃回舊順序。改名／刪除／新增等既有功能維持不變。

### 驗收
- `npm install` 成功新增 4 個套件；`npm run build`（tsc -b && vite build）零錯誤
  （僅 Firebase bundle 體積 > 500kB 常規警告）。

---

## 2026-07-23　v1.2 功能調整與儲存按鈕修正

### 問題描述
依 SPEC v1.2 進行六項變更：
1. 進度紀錄新增「時間（時:分）」欄位，並調整排序（日期新→舊、同日時間新→舊、無時間排該日最後）。
2. 勾選待辦（false→true）時跳出確認框，可將該待辦一併寫入進度紀錄。
3. 完成區塊新增「完成時間（時:分）」，詳情頁已完成橫幅顯示「完成日期＋時間」。
4. 修正「儲存變更」按鈕成功後仍卡在「儲存中」的 bug，並新增「已儲存」提示。
5. 待辦清單已勾項目預設隱藏，底部提供「顯示已完成（N）」切換。
6. 期限新增「展期」按鈕（+1/+3/+7 天與自訂天數），確認後立即儲存整張表單。

### 根本原因
1、2、3、5、6 為需求變更（非缺陷）：使用者調整進度/待辦/完成的操作模型與時間顆粒度。
4 為缺陷：`TaskForm.handleSubmit` 僅在 catch 分支 `setSubmitting(false)`，成功路徑未重設 submitting 狀態，導致送出成功後按鈕永久停留在「儲存中」。

### 修改的檔案與內容摘要
- `src/types/task.ts`：`ProgressEntry` 新增 `time: string | null`；`Task` 新增 `completionTime: string | null`。
- `src/lib/taskLogic.ts`：新增純函式 `nowTime()`（當下 HH:mm）、`addDaysToDate(dateStr, days)`（字串安全加日、避免時區偏移）、
  `sortProgressEntries(entries)`（日期→時間→createdAt 排序，共用於 ProgressSection 與 HomePage）。
- `src/services/taskService.ts`：mapping 對舊資料 `progressEntries[].time` 與 `completionTime` 預設 null；
  `buildProgressEntry`/`addProgressEntry` 加入 time；`completeTask` 簽名新增 `completionTime`；
  新增 `completeChecklistItemWithProgress`（同一次 updateDoc 寫入 done=true 與一筆「完成待辦：…」進度）；
  `reopenTask` 維持不清 completionTime；createTask payload 補 `completionTime: null`。
- `src/components/ProgressSection.tsx`：新增列加 `<input type="time">`（可空）；改用 `sortProgressEntries`；顯示「日期 時間」。
- `src/components/ChecklistSection.tsx`：勾選（false→true）跳 `window.confirm`，確定走 `completeChecklistItemWithProgress`、
  取消走 `toggleChecklistItem`；取消勾選（true→false）不跳框；已勾項目預設隱藏，底部「顯示已完成（N）」切換。
- `src/components/CompletionSection.tsx`：新增「完成時間」`<input type="time">`（預設 `nowTime()`、可空），傳入 `completeTask`。
- `src/components/TaskForm.tsx`：修正成功路徑 `setSubmitting(false)` 並顯示 2 秒「已儲存」提示（useRef 計時器＋unmount clearTimeout）；
  重構 `submitDraft` 共用驗證/送出；新增 `showExtend` prop 與期限「展期」行內選單（快選/自訂天數→addDaysToDate→立即送出）。
- `src/pages/TaskDetailPage.tsx`：`TaskForm` 傳入 `showExtend`；已完成橫幅顯示完成日期＋時間。
- `src/pages/HomePage.tsx`：最新進度摘要改用 `sortProgressEntries`。

---

## 2026-07-23　v1.1 功能調整

### 問題描述
依 SPEC v1.1 進行四項需求變更：
1. 移除「優先度 priority」與「狀態 status」欄位，業務只分「進行中 / 已完成」。
2. 業務表單屬性下拉可即時新增屬性並自動選取。
3. 業務詳情頁新增「待辦事項（checklist）」區塊（獨立於進度紀錄）。
4. 業務詳情頁新增「完成區塊」＋完成後整筆鎖定；首頁提醒卡納入未勾掉的待辦事項。

### 根本原因
需求變更（非缺陷修正）：使用者調整業務管理模型，改以待辦清單與完成鎖定取代優先度/狀態。

### 修改的檔案與內容摘要
- `src/types/task.ts`：刪除 `TaskPriority`/`TaskStatus`，`Task`/`TaskDraft` 移除 priority/status；
  新增 `ChecklistItem` 型別與 `Task` 的 `checklistItems`、`completed`、`completionDate`、`completionNote`。
- `src/config/constants.ts`：刪除優先度/狀態選項、`DONE_STATUS`、`DEFAULT_PRIORITY`、`DEFAULT_STATUS`、
  `getPriorityOption`/`getStatusOption`、`Option` 型別；保留 `Tone`。
- `src/lib/taskLogic.ts`：`isDone` 改判斷 `task.completed`；新增 `ReminderItem` 型別；
  `getReminderTasks` 改回傳 `ReminderItem[]`（來源＝未完成業務期限＋未完成業務中未勾且有期限的待辦）。
- `src/services/taskService.ts`：mapping 對舊資料相容（`completed` 取 `data.completed ?? (data.status === 'done')`、
  checklistItems 預設 []、completionDate 預設 null、completionNote 預設 ''）；寫入不再含 priority/status；
  `updateTask` 移除 prevStatus 參數；新增 `addChecklistItem`/`toggleChecklistItem`/`removeChecklistItem`、
  `completeTask`、`reopenTask`。
- `src/components/TaskForm.tsx`：移除優先度/狀態欄位；屬性下拉新增「＋ 新增屬性…」行內建立
  （擋空白/重複、sortOrder 取最大值+1、帶入 ownerUid、成功後自動選取）；新增 `disabled` 鎖定與 `ownerUid` prop。
- `src/components/ProgressSection.tsx`：新增 `locked` prop，鎖定時隱藏新增/刪除。
- `src/components/ChecklistSection.tsx`（新增）：待辦清單新增/勾選/刪除，未勾在前（期限近到遠、無期限在後）、
  已勾在後（刪除線淡色）；逾期紅、urgent 天數內橙。
- `src/components/CompletionSection.tsx`（新增）：完成日期（預設今天）＋完成說明＋「標記完成」（二次確認）。
- `src/components/ReminderPanel.tsx`：改用 `ReminderItem`；待辦項顯示「待辦」徽章與所屬業務名稱，點擊跳轉業務。
- `src/pages/HomePage.tsx`：TaskRow 移除優先度/狀態徽章，改顯示「已完成」徽章與未完成待辦數（待辦 N）。
- `src/pages/TaskDetailPage.tsx`：`updateTask` 改兩參數；新增待辦與完成區塊；完成後鎖定
  （表單/進度/待辦停用、隱藏刪除與完成區塊、頂部綠色已完成橫幅＋「解除完成」二次確認）；傳入 ownerUid。
- `src/pages/NewTaskPage.tsx`：`TaskForm` 傳入 `ownerUid={user.uid}`。

### 與規格不同的決定
- 完成表單另拆為獨立元件 `CompletionSection.tsx`（SPEC 僅明列 ChecklistSection），
  以符合單一職責、與 ProgressSection 風格一致，未影響規格行為。

### 驗收
- `npm run build`（tsc -b && vite build）零錯誤（僅 Firebase bundle 體積 > 500kB 常規警告）。
- 全案搜尋確認 priority/status 僅剩 taskService 舊資料相容 mapping 與其註解。

---

## 2026-07-23　修正首次登入被誤判為未登入的競態問題

### 問題描述
啟用 Authentication 後仍無法登入：登入成功卻停在登入頁（F12 的
Cross-Origin-Opener-Policy 警告為 Firebase SDK 已知無害訊息，非原因）。

### 根本原因
登入成功瞬間 `onAuthStateChanged` 先觸發並讀取 `users/{uid}` 文件，
但首次登入時該文件是在登入「之後」才由 register/loginWithGoogle 建立，
讀到 null → `setUser(null)` → ProtectedRoute/LoginPage 判定未登入而踢回登入頁。

### 修改的檔案與內容
- `src/services/authService.ts`：`ensureUserDoc` 改為 export，供 AuthProvider 使用。
- `src/context/AuthProvider.tsx`：登入狀態變化時先 `ensureUserDoc` 再讀 profile；
  讀不到時以 Firebase 登入資訊組備援 profile，不再誤判未登入；
  `ensureDefaultCategories` 改用 uid 直接呼叫並獨立 try-catch（失敗不影響登入）。

### 驗收
- `npm run build` 零錯誤；已重新部署 Hosting。
- Email 註冊 API 實測正常（建立測試帳號後即刪除）；COOP 標頭確認部署正確。

---

## 2026-07-22　Firebase 專案建立與正式部署上線

### 需求 / 問題描述
使用者要求系統直接部署上網，手機開網址即可使用，不需在電腦啟動任何程式。

### 根本原因
初始建置僅有程式碼，尚未綁定實際 Firebase 專案與部署。

### 修改的檔案與內容摘要
- 以 Firebase CLI（已登入帳號）自動完成：建立專案 `ems-system-su1220`、
  註冊 Web 應用程式、產生設定碼寫入 `.env`（不進版控）、
  建立 Firestore 資料庫（asia-east1 台灣）、部署安全規則與 Hosting。
- `.firebaserc`：佔位字串改為實際專案 ID `ems-system-su1220`。
- 上線網址：**https://ems-system-su1220.web.app**
- GitHub 遠端建立並推送：https://github.com/seansu1220/EMS_System

### 待使用者手動一次性操作（Firebase 無 CLI/API 可自動開通）
1. 開 https://console.firebase.google.com/project/ems-system-su1220/authentication/providers
2. 按「開始使用」→ 啟用「電子郵件/密碼」。
3. （選用）同頁啟用「Google」登入（需選擇支援電子郵件）。

---

## 2026-07-22　初始建置

### 需求 / 問題描述
從零建立「救護科業務管理系統」網頁專案，依 `docs/SPEC.md` 規格實作，
並沿用既有專案 Case_Control 的技術架構與程式模式
（React 19 + TypeScript + Vite 6 + Tailwind CSS 4 + React Router 7 + Firebase Auth/Firestore）。

### 根本原因
初始建置（無既有程式碼）。

### 修改的檔案與內容摘要
- **建置設定**：`package.json`、`vite.config.ts`、`tsconfig.json` / `tsconfig.app.json` / `tsconfig.node.json`、
  `index.html`、`.env.example`、`.gitignore`、`啟動業務管理系統.bat`（比照 Case_Control）。
- **Firebase / 部署**：`firebase.json`、`.firebaserc`（專案 ID 留佔位字串 `your-project-id`）、
  `firebase/firestore.rules`（三集合 tasks/categories/users 皆限 `ownerUid == auth.uid`，
  建立時強制、users 限本人文件）、`firebase/firestore.indexes.json`（排序/篩選於用戶端完成，不需複合索引）。
- **型別（型別先行）**：`src/types/user.ts`、`category.ts`、`task.ts`。
- **配置（配置驅動）**：`src/config/constants.ts`
  （集合名稱、優先度/狀態選項含中文標籤與色調、提醒天數 7/30/urgent 3、預設屬性採購/系統/其他）。
- **核心邏輯（職責分離、不 import React）**：
  `src/lib/firebase.ts`（環境變數注入 + 缺漏檢查）、
  `src/lib/taskLogic.ts`（純函式：today/daysUntil/sortTasks/getReminderTasks/isOverdue）、
  `src/services/authService.ts`（Email 密碼 + Google 登入、users 文件建立）、
  `src/services/taskService.ts`（業務 CRUD、進度紀錄、狀態改已完成自動記/清 completedAt）、
  `src/services/categoryService.ts`（屬性 CRUD、預設屬性建立、排序交換、刪除前使用數檢查與批次轉移）。
- **狀態（hooks/context）**：`src/context/authContext.ts`、`AuthProvider.tsx`
  （登入監聽 + 首次登入建立預設屬性）、`src/hooks/useAuth.ts`、`useTasks.ts`、`useCategories.ts`。
- **元件（UI 純顯示）**：`src/components/ui.tsx`、`GoogleSignInButton.tsx`、`ProtectedRoute.tsx`、
  `Layout.tsx`、`ReminderPanel.tsx`（逾期紅/3 天內橙、7↔30 天展開切換、點擊跳轉）、
  `TaskForm.tsx`（新增/編輯共用）、`ProgressSection.tsx`（進度紀錄新增/刪除，新到舊）。
- **頁面**：`src/pages/LoginPage.tsx`、`RegisterPage.tsx`、`HomePage.tsx`
  （提醒卡 + 屬性頁籤 + 顯示已完成開關 + 關鍵字搜尋）、`NewTaskPage.tsx`、
  `TaskDetailPage.tsx`（編輯 + 進度 + 刪除二次確認）、`CategoriesPage.tsx`
  （新增/改名/上下移/刪除，刪除仍被使用的屬性須先選轉移目標批次轉移）。
- **入口**：`src/main.tsx`、`src/App.tsx`（路由）、`src/index.css`、`src/vite-env.d.ts`。

### 與 SPEC 不同的決定
- **新增 `/register` 公開路由與 `RegisterPage`**：SPEC 2.5 路由表僅列 `/login`，
  但 2.1 要求 Email/密碼「註冊」登入，且登入頁需有註冊入口，故補上獨立註冊頁（比照 Case_Control 模式）。

### 驗收
- `npm install`：成功（170 packages）。
- `npm run build`（tsc -b && vite build）：零錯誤通過（僅有 Firebase bundle 體積 > 500kB 的常規警告，非錯誤）。

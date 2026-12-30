# 修改這個技能時

目前版本：v14

改封面、大綱、標題、重點句相關程式（`ppt4g.js` 的 `cover`／`outline`／`content`／`lead`、`scripts/check_deck.py`、`illus_rules.js`）後，跑 `sh maintaining/tests/smoke.sh`（v10.17 起已含 `check_cover_outline.py`；也可單獨跑 `python3 maintaining/tests/check_cover_outline.py`，約 2 分鐘）：反向測試（故意違規必須被擋下）加實際渲染量測（標題與重點句文字中心須在 x=10.00 吋、封面標題不折行），全過才算數。

改 `ppt4g.js`、`diagrams.js` 前後各跑一次 `sh maintaining/tests/smoke.sh`：它會建出全部範例（含所有圖解類型、變體與 `D.graph`），跑 `check_deck`＋`visual_check`，與 `maintaining/tests/baseline.txt` 比對，出現新的警告就失敗；確認是改善後用 `sh maintaining/tests/smoke.sh --update` 更新基準。

**只動規格檔範例時不必跑完整 `smoke.sh`（v10.19）**：只改 `example_spec.json` 或 `maintaining/tests/*.json` 的文字內容（不增減頁數、不改頁序）時，跑 `node make.js <規格檔> --check`（0 警告、0 必修）加 `node make.js <規格檔>` 完整建置通過即可。改任何程式（`ppt4g.js`、`diagrams.js`、`make.js`、`scripts/`、`illus_rules.js` 等）、`.js` 範例（`example*.js`，基準比對靠它們）、或會讓規格檔頁數與頁碼變動的改動，仍跑完整 `smoke.sh`（v10.26 起在 2 核心的環境約 3.5 分鐘，原本約 9 分鐘；核心數少的環境改善幅度較小）。**`smoke.sh` 的平行段落（v10.26）**：`check_bg_recolor.py`、`check_cover_outline.py`、`check_readability_gate.py` 在技能的獨立複本上背景執行，與其餘測試同時跑，背景失敗時全測照樣失敗；新測試一律放前景，只有不寫技能根目錄、不搬動 `assets/`、也不依賴前景產物的長測試才可移進平行段落；插圖 SVG→PNG 快取（`PPT4G_SVG_CACHE`）只在 `smoke.sh` 裡設，一般建置不設。

**改圖解種類與次數門檻要兩處同步**：同一圖解類型最多 2 頁、圖解頁 3／6／9 頁至少 3／4／5 種、變體輪替這幾條邏輯各有一份：`ppt4g.js` 的 `checkDiagramVariety`（直接呼叫 `D.*` 的路線）與 `make.js` 的 `pickGate`（規格檔路線）。變體輪替只涵蓋有變體的 6 種類型（`process`、`tree`、`pyramid`、`kpi`、`timelineV`、`share`）；新增有變體的類型時兩處都要補。

**新增或修改圖解類型、新增配色主題、新增版面（`blocks[].type`）**：步驟在儲存庫的 `docs/新增圖解.md`、`docs/新增配色.md` 與 `docs/新增版面.md`（不隨技能包附上），動手前先讀。

**新增或修改規格欄位（尤其是必填欄位、`make.js` 新增必修檢查）**：動手前先 `grep -rn '欄位名' --include=*.md --include=*.js --include=*.sh --include=*.json --include=*.py .` 列出所有引用處，連同會被建置的規格檔一起列進動手前的說明：`example_spec.json`、`maintaining/tests/*.json`（目前有 `curve_spec.json`）、`smoke.sh` 與 `check_*` 測試裡臨時產生規格的地方；新增必填欄位時，這些規格檔都要補上，否則關卡會讓它們建置失敗。同時補一個反向測試（欄位缺少或不合格必須被擋下並有說明），並在 `references/spec.md` 寫明欄位與限制。（v9.22 新增 `meta.keyMessage` 時漏了 `curve_spec.json`，做到一半才發現。）

**新增或修改 `V.chart` 圖表類型（或任何會寫出圖表軸的程式）**：數值軸的最小值與最大值要成對寫明，不可只寫一邊，另一邊交給渲染器自動算（LibreOffice 與 PowerPoint 的結果不同：v9.26 的複合圖次軸只寫了 `min`，PowerPoint 算成 24%～624%，折線掉到底部，LibreOffice 渲染完全看不出）；範圍要涵蓋資料，有負值時下限也要跟著放寬。`check_deck.py` 會警告這兩種情況，新增圖表類型後先跑一次，並補一個故意違規的反向測試。改完用真正的 PowerPoint 開第一頁看，不能只看 LibreOffice 渲染。

**修改配色主題**：色票在 `themes.json`（每個主題的 primary、core、contrast、method、neutral、result、risk、cost 與 base、bg、chart）。改色後要重新確認色盲最差情況色差 ≥ 12、內文對比 ≥ 7:1（門檻見 `colors.md`），再跑 `sh maintaining/tests/smoke.sh`：它會把 8 個主題 × 兩種頁面比例各建一次，並檢查有沒有色盤外的顏色。

## 插圖規則

- 張數範圍、候選頁、版面衝突都在 `illus_rules.js`；`scripts/check_deck.py` 的 `illus_range` 要與其 `rangeFor` 保持一致。
- 驗收端的「插圖與「…」重疊」在 `check_deck.py` 的 `BLOCKING` 名單內，是必修。
- 新增可並排區塊時：`ppt4g.js` 該函式要支援 `o.w`，並把型別加進 `illus_rules.js` 的 `SIDE_OK` 與 `make.js` 的 `IR.SIDE_W` 傳遞。
- `maintaining/tests/check_illus_rules.js` 涵蓋規則；`sh maintaining/tests/smoke.sh` 會一併執行。

## 版本紀錄規則與工具

- **版號只用整數**（v10.39 之後從 v11 開始，每次發布加一：v11、v12…，沒有小數點，不分大改小改）；v10.39 以前的版號保留原文。
- **合併不等於發布**：平常的修改不改版本號，只在儲存庫的 `changes/` 加一個小檔案（寫法見 `changes/README.md`）；使用者說要發布時，才把累積的小檔案整理成一版，照下面的規則寫紀錄。
- 每次發布，同一條紀錄寫兩處：儲存庫根目錄 `CHANGELOG.md` 的最上面（標題 `## v版本號（日期）`），以及本檔的「版本紀錄」；並同步改檔案開頭的「目前版本」與 `SKILL.md` 標題下方的「版本」。`smoke.sh` 會檢查四處版本一致（安裝在 claude.ai 時沒有 `CHANGELOG.md`，那一項略過）。
- 本檔的「版本紀錄」只留最近 1 條：先確認舊條目已在 `CHANGELOG.md`，再換成新的。公開後的完整歷史在儲存庫根目錄的 `CHANGELOG.md`，不在技能包裡。每條建議 400 字內，照「改了什麼／驗證／限制」寫。
- 打包與發佈：合併到 main 後由 GitHub Actions（`.github/workflows/check.yml`）執行，呼叫 `maintaining/package.sh` 打 zip 並檢查檔案數，並以「目前版本」建立標籤與 Release；同版本已發佈過就不再打包上傳，所以沒換版號的合併不會發布，要發布就要換版號。發布頁的內容來自儲存庫根目錄的 `RELEASE_NOTES.md`（白話公告，寫法見儲存庫的 `CLAUDE.md`），`CHANGELOG.md` 的紀錄收合在下面；公告沒寫齊，開 PR 時的檢查會失敗。不要自己打包或推送標籤。
- 備用打包（Actions 不能用時）：`sh maintaining/package.sh <版本號，如 11>`（清快取、打 zip、數安裝檔的檔案數並與 99 比對、列出與同步目錄原檔不同的檔案）。
- **安裝檔只放做簡報會用到的檔案**：`release/exclude.txt` 列的（`maintaining/`、`scripts/gen_icons.js`、`example_*.js` 圖解範例）留在儲存庫、不進安裝檔。安裝檔裡的說明文件不可叫人去讀這些檔案，程式也不可依賴它們；`smoke.sh` 會把安裝檔解開，單獨建一份簡報來確認。
- 交付若有刪除或改名的檔案：用 `git diff --name-status --diff-filter=DR origin/main...HEAD -- ppt4g`（在儲存庫根目錄執行）列出，逐條寫進 PR 說明，並提醒使用者用「整個取代」方式上傳；覆蓋上傳會殘留舊檔、佔檔案數（上限 99），殘留的舊檔也不會被 `smoke.sh` 執行（v9.19 刪 6 個範例檔時發生過）。
- 改前改後的渲染比對：`python3 maintaining/render_compare.py build <資料夾> [範例…]` 建置並渲染成圖；`python3 maintaining/render_compare.py diff <前> <後>` 比對內嵌圖片雜湊與逐頁像素差異，只印摘要。確認「沒有外觀變化」時用它，不必逐頁看圖。
- 不要用 Read 或 Grep 內容模式讀 `assets/icons_png.json`、`assets/icons_svg.json`、`assets/schemas/`：單行數萬字，一次就吃掉大量 token；查圖示名稱用 `node scripts/find_icon.js`。
- 比對基準時，只有全份標題／重點句的「平均只有 X em」數字會被統一（`sh maintaining/tests/smoke.sh --norm-test` 自測）；頁面層級警告（含頁號）、錯誤、必修都照原文比對。

## 版本紀錄（只留最近 1 條；公開後的完整歷史在儲存庫根目錄的 `CHANGELOG.md`）

- v14：**改了什麼**：①新增 `scripts/check_bg.py`，叫出技能時先檢查自訂背景圖有沒有擋到文字，以圖片指紋記住處理結果（`bg_layout.json`），並可打包含紀錄的安裝檔（#58）；②封面、大綱、章節頁、結尾頁可套用建議位置或自己調整，`ppt4g.js` 建置時照用，`fix_pptx.py` 兩行章節標題改以版位中心計算（#58）；③結尾頁問與答卡片蓋住圖上內容時提醒，新增 `--closing=noqa｜blank`（#58）；④提醒文字依頁面合併、改成白話（#62）；⑤備忘稿小字避開頁尾的標誌與文字，往上移時 `LAYOUT.bottom` 跟著上移，`check_deck.py`、`visual_check.py` 的底線改看小字位置（#64）；⑥結尾頁以使用者的選擇優先，規格檔寫了 `meta.closing.qa` 也不印、只提醒；`make.js` 遇到看不懂的參數會停下；開場與重裝說明補清楚（#66）；⑦自動檢查設定檔 `release.yml` 改名 `check.yml`（#56）。**驗證**：新增 `check_bg_overlap.py`（合成圖、內附 10 張圖、只問一次、打包重裝、座標核對、故意弄壞）；完整 `smoke.sh`；一家公司的真實背景圖 10 張；使用者用 PowerPoint 開過成品，並在 claude.ai 重裝確認不再詢問（在 #64 修正之前）；全新的 AI 對話走過開場流程。**限制**：真實背景圖只測過一家公司，漏抓與誤報沒有正式算過；看不懂圖片內容，很淡、貼邊或往上延伸的圖案可能漏抓；圖案佔滿整頁時找不到建議位置；內容頁除了備忘稿小字、以及有問與答的結尾頁不能移動；小字往上移時內容區變矮，直接呼叫 `V.*` 又寫死座標的頁面不會自動縮；#64 的版面只在 LibreOffice 看過。

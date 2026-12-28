# ppt4g 維護規則

這個儲存庫只用來維護 ppt4g 技能，不在這裡做簡報，除非為了驗證修改。

## 開工
- 只改儲存庫裡的 `ppt4g/`。從帳號同步進來的 ppt4g 技能是舊的已安裝版，不可修改，也不可當成來源。
- 先讀 `ppt4g/maintaining/maintaining.md` 的「目前版本」與已知限制，告訴我版本。
- 動手前說明要改哪些檔案、為什麼。超過三個檔案或涉及規則變更，先等我確認。中途要多改清單外的檔案，先停下來說。
- 規則或規格欄位變更，先用 grep 列出所有引用處與測試規格檔。

## 修改
- 一律在新分支做，**絕對不直接推送到 main**，一律走 PR；合併照「交付」的「合併」。GitHub 不一定會擋，所以要靠自己遵守。
- 遵守 `ppt4g/maintaining/maintaining.md`。
- 安裝檔的檔案數不得超過 99（`release/exclude.txt` 列的不進安裝檔，不算；數量用 `sh ppt4g/maintaining/package.sh test` 看，看完刪掉產生的 zip）。新增檔案前先告訴我目前數量。只有維護時才用到的新檔案，放 `ppt4g/maintaining/` 或加進 `release/exclude.txt`。
- 新引入任何依賴（Python、Node、系統工具）都先問我：claude.ai 那邊也要有才能用。
- 不放金鑰、密碼或個人資料。

## 測試
- 完整測試：`cd ppt4g && sh maintaining/tests/smoke.sh`（約 5 分鐘，指令逾時設 10 分鐘）。
- 如實回報，失敗就說失敗。不可為了通過而放寬檢查或更新基準檔。
- 改到畫面的，附修改前後對照圖。

## 交付
合併不等於發布：平常的 PR 先累積，我說要發布時才開發布 PR。嚴重錯誤可以建議我立刻發布，但仍由我決定。

### 平常的 PR
- **不改版本號**，也不動 `CHANGELOG.md`、`RELEASE_NOTES.md` 和 `maintaining.md` 的版本紀錄。
- 改了 `ppt4g/` 就在 `changes/` 加一個小檔案，寫法見 `changes/README.md`；寫完跑 `python3 release/notes.py check`。
- 我問下一版有什麼，就跑 `python3 release/notes.py next`。

### 發布 PR（我說要發布才做）
- 只整理 `changes/` 裡累積的內容，不夾帶新的修改；整理完刪掉那些小檔案（留 `README.md`）。
- 版本號加一（v10.39 之後從 v11 開始，只用整數、沒有小數點，不分大改小改），更新 `maintaining.md` 的「目前版本」和 `SKILL.md` 標題下方的「版本」，並把同一條紀錄寫兩處：`CHANGELOG.md` 最上面加一條；`maintaining.md` 的「版本紀錄」只留這一條，刪舊條目前先確認已在 `CHANGELOG.md`。內容寫：改了什麼、怎麼驗證、已知限制。
- 在 `RELEASE_NOTES.md` 最上面加一段這一版的公告，合併後會自動放到發布頁。寫給沒寫過程式的人看：開頭先說 ppt4g 是什麼；每項都說以前怎樣、現在怎樣、對使用的人有什麼差別；分「第一次用」「已經在用舊版」「以前做過簡報」說要做什麼；不綁定任何一家 AI 工具；不用行話，看到新的行話就加進 `release/notes.py` 的 `JARGON`。以 v11 當範本。
- 公告寫完跑 `python3 release/notes.py check`；再請一個全新的 AI 對話只讀這段公告，回答「改了什麼、對我有什麼差別、我要做什麼、哪些詞看不懂」，答不出來就改寫；最後用 `python3 release/notes.py show 版本` 給我看，**我同意了才能合併**。

### 兩種 PR 都要
- 改了 `release/` 就跑 `python3 -m unittest discover -s release`。
- 開 PR：改動檔案、測試結果、已知限制、關閉的議題（`Closes #12`）；發布 PR 再加上傳步驟。有刪除或改名的檔案要列出，並提醒用整個取代的方式上傳。
- 打包、標籤與 Release 由 Actions 在發布 PR 合併到 main 後產生，不要自己打包或推送標籤；`package.sh` 只當備用。

### 合併
由你（AI）合併，用 squash。完整測試（有改 `ppt4g/` 時）和 PR 的自動檢查都通過才能合併；沒過就不合併。
- **平常的 PR**（修錯誤、補測試、改說明）：直接合併，再告訴我改了什麼。
- **畫面會變的**：先給我看前後對照圖，我同意後才合併。
- **改規則、刪除功能、放寬檢查**：先問我，我同意後才合併。
- **發布 PR**：先給我看公告，我同意後才合併。

## 議題
- 待辦都在 GitHub 議題。新發現的問題開議題，先搜尋有沒有重複。
- `gh issue`、`gh pr` 在雲端會被擋，用內建 GitHub 工具或 `gh api repos/{owner}/{repo}/issues`。

## 回覆
- 繁體中文，先講結論再講細節。
- 我的要求和現有規則衝突時，指出衝突並提出選項。

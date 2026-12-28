# 故障排除

腳本跑不起來、轉檔失敗時先查這張表。原則：**不為了通過而放寬檢查、不略過步驟、不用其他工具湊合**；環境缺東西就如實告訴使用者缺什麼、少做了什麼。各執行環境能不能連網不同，先確認；需要裝新套件的解法，先告訴使用者，不要硬做。

## 1. 依賴檢查（遇到轉檔類錯誤先跑這行）

    which soffice pdftoppm pdftotext; node -e "require('sharp')"; echo $NODE_PATH; fc-list | grep -i "noto.*cjk" | head -2

| 缺的東西 | 影響的腳本 |
|---|---|
| `soffice`（LibreOffice） | `visual_check.py`、`preview.sh`、`preview_html.py`、`readability_review.py prepare`、`theme_preview.py` 的渲染（都經 `scripts/soffice_run.py`） |
| `pdftoppm`、`pdftotext` | 同上（轉圖、抽字） |
| `sharp`（Node 套件） | `svg2png.js` |
| Noto Sans CJK TC 字型 | 渲染圖的字寬與換行（pptx 本身指定的字型不變） |

## 2. 症狀對照表（訊息皆為實測）

| 症狀／訊息 | 原因 | 處理 |
|---|---|---|
| `svg2png.js`：`Error: Cannot find module 'sharp'` | `NODE_PATH` 沒指到全域 node_modules（或真的沒裝） | 先 `echo $NODE_PATH`，有全域安裝就設好再跑。確實沒有 sharp：**不要改存全彩 PNG 或換別的轉檔工具**（插圖規格是透明調色盤 PNG，見 `illustrations.md`）；告訴使用者「插圖未轉檔」，該頁先用無插圖版面。 |
| `svg2png.js`：`Input buffer has corrupt header: glib: XML parse error: … line N column M …` | SVG 語法有誤（標籤沒閉合、非法字元） | 依訊息的行、欄修 SVG 再轉；不要用刪掉文字或元素來躲錯誤。 |
| `svg2png.js`：`Error: ENOENT: no such file or directory` 加一長串堆疊 | 輸入的 SVG 路徑不對 | 檢查路徑；不是 sharp 的問題。 |
| `gate.py`／`make.js` 印「提醒：視覺檢查未能執行（轉 PDF 失敗），文字重疊未驗證」，**結論行改印「關卡通過（視覺檢查未執行，文字重疊未驗證）」，結束碼仍為 0** | soffice 缺或轉檔失敗；視覺檢查沒跑，但其餘檢查通過所以回傳 0 | 這是**提醒，不是視覺通過**。交付時要告訴使用者「文字重疊未驗證」及原因，並盡量用 `check_deck.py --titles` 與人工看圖補。 |
| `gate.py` 印「提醒：schema 驗證未能執行（…）」 | schema 驗證器缺依賴 | 同上：交付時說明，不可說成已通過 OOXML 驗證。 |
| `visual_check.py`、`preview.sh`、`preview_html.py`、`readability_review.py prepare`、`theme_preview.py` 印「找不到 soffice（LibreOffice）：請安裝，並確認它在 PATH 裡」，結束碼 1（只有一行，沒有堆疊） | soffice 不存在 | 這六支都經 `scripts/soffice_run.py` 轉檔，缺 soffice 會先檢查。沒有 soffice 就無法產生預覽與審稿用的頁面圖：**審稿與交付關卡跑不完**，告訴使用者缺什麼，由使用者決定（見第 3 節）。 |
| 同上六支印「轉 PDF 失敗（找得到 soffice，但沒有產生 PDF）：…」，結束碼 1；後面的原因可能是「轉檔超過 300 秒沒有結束」或 soffice 自己的最後一行訊息 | soffice 存在但轉檔失敗或逾時（常見：被其他 soffice 程序佔住） | 腳本已用獨立設定資料夾並自動重試一次；仍失敗就確認 pptx 能被 python-pptx 開啟，再回頭看建置關卡輸出。注意：LibreOffice 對損壞的檔案不一定報錯，可能照樣產出 PDF，所以「轉檔成功」不代表 pptx 沒壞。 |
| `preview.sh` 印「找不到 pdftoppm（Poppler）：請安裝，並確認它在 PATH 裡」，結束碼 1 | pdftoppm 不存在 | 同上：沒有它就無法轉縮圖，告訴使用者缺什麼。 |
| `gate.py`／`schema_check.py` 印「必修 … 的關係 … 指向不存在的部件」「必修 部件 … 沒有登記 content type」或「必修 zip 內有重名項目」 | 套件不完整，PowerPoint 會要求修復（渲染預覽與 XSD 驗證都看不出來）；常見於後處理或 `--only` 合併之後 | 整份重新建置，不要手動改 zip。重建後仍出現就停下來告訴使用者，附上完整訊息。 |
| `deliver.py` 印「必修 沒有審稿驗收紀錄…」「交付關卡未通過」，結束碼 3 | 還沒做審稿或紀錄沒填完 | 這是設計如此，不是故障：依 `SKILL.md` 第 6、7 步補完。 |
| 沒有子代理可用（排程、無人值守），無法審稿 | 環境限制 | **沒有豁免，也不要自己審**：`readability_review.py prepare deck.pptx --pack`，把 `review_packet.zip` 交給使用者轉給別的審稿者（真人或另開的獨立 AI 對話），告訴使用者「簡報還沒驗收、不能交付」；結果 JSON 回來後用 `import --kind=人工` 匯入。 |
| `import` 或 `verify` 印「驗證碼不符」「審稿原始檔不在或被改過」「驗收紀錄與審稿原始檔不一致」「審稿者類型…不是子代理或人工」 | 審稿者沒看圖就交結果、紀錄被手改、或自審 | 設計如此：驗證碼印在圖片底下條帶。請獨立審稿者重審並用 `import` 匯入；不要手改紀錄、不要用其他方式繞過。 |
| `deliver.py --spec=…` 印「規格檔有 N 個內容頁，簡報有 M 個，對不上」，結束碼 3 | 給的不是建出這份簡報的規格檔，或規格改了沒重建 | 給正確的規格檔；改過規格就重建、重審改動頁再交付 |
| `make.js` 印「meta.planSnapshot：必填」 | 規格檔還沒凍結規劃快照（舊規格檔或剛寫好） | 確認規格檔照已確認的規劃寫好後，執行 `node make.js spec.json --freeze-plan` 一次 |
| `--only` 報「`--only` 模式需要既有的 …pptx，請先完整建置一次」 | 目標 pptx 還沒建過 | 先整份建置一次再用 `--only`；新增、刪除頁或調換頁序也要整份重建。 |
| `merge_pages.py`、`build_animation.py` 直接執行出現 `IndexError` | 缺參數；這兩支是內部腳本 | 不要手動跑：前者由 `--only` 模式呼叫，後者由 `V.create({ animate: 'build' })` 呼叫。出錯時查呼叫它們的那一步。 |
| 渲染圖中文變方框、字寬或換行與預期不同 | 缺 CJK 字型，LibreOffice 改用替代字型（通常如此，未逐一實測） | 只影響預覽圖與視覺檢查的準確度，pptx 內仍指定 Microsoft JhengHei。把這點寫進交付說明；字寬以規則內的字數估算為準，**不要為了讓預覽好看而改字型大小**。 |
| 預覽 HTML 與 PowerPoint 開啟的樣子有落差 | 預覽是 LibreOffice 渲染的圖片 | 已知限制，不是故障；以 PowerPoint 實際開啟為準，不要為了預覽微調排版。 |

## 3. 該停下來問使用者的情況

- 缺的依賴讓某道檢查完全沒跑（不只是預覽變醜）：先告訴使用者缺什麼、哪道檢查沒跑，由使用者決定要不要繼續。
- 要解決就得安裝新套件：不要硬做，說明缺什麼，請使用者調整網路設定（新對話才會套用）。
- 使用者沒同意前，不可自行設定 `PPT4G_ALLOW_VIOLATIONS=1`。沒有獨立審稿者可用時，交待審包給使用者，不要自己審、也不要偽造紀錄。

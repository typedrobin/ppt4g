# API 與腳本用法


## 工具與用法

**直接用資料夾內附的工具，不要重寫版面函式、不要自己產生圖示。** 本節用法已足夠一般簡報；需要某版面的寫法時再讀 `example.js`、`ppt4g.js`。用了自備背景圖時，看縮圖總表確認背景夠淺、文字清楚（指定主題時背景會轉色，以渲染結果為準，不是看原圖）。

| 檔案 | 用途 |
|---|---|
| `ppt4g.js` | 版面與元件 |
| `diagrams.js` | 圖解元件（見 diagrams.md） |
| `assets/my_bg16b9/`（16:9）、`assets/my_bg4b3/`（4:3） | 使用者自己的背景圖：有圖檔就用這些（規則見 SKILL.md 第四節） |
| `assets/bg16b9/`（16:9）、`assets/bg4b3/`（4:3） | 內附的預設背景圖：使用者沒放圖時才用；也沒有圖檔＝純白底 |
| `assets/icons_png.json`＋`assets/icons_svg.json`＋`icons.txt` | 129 個白色圖示，PNG 與 SVG 各合併成單一 JSON（`{名稱: 內容}`；要新圖示用 `scripts/gen_icons.js`，需要 sharp、react-icons）。取自 Font Awesome Free 5.15.4，改成白色並另存成 PNG 與 JSON；官方授權原文見 `assets/FontAwesome_LICENSE.txt` |
| `scripts/svg2png.js`、`assets/example/` | 手繪 SVG → 透明調色盤 PNG；插圖範本 |
| `scripts/check_deck.py`、`scripts/visual_check.py`、`scripts/preview.sh` | 驗收（XML＋渲染後視覺）；縮圖總表（6 頁一張） |
| `scripts/soffice_run.py` | 所有 LibreOffice 轉 PDF 的共用呼叫（獨立設定資料夾、失敗重試、缺 soffice 與逾時的一行訊息）；渲染類腳本都經它轉檔，不要各自呼叫 `soffice` |
| `scripts/schema_check.py` | 官方 schema 驗證，加套件完整性檢查（關係指向的部件存在、部件都登記 content type、zip 無重名項目） |
| `example.js`（版面型錄）、`example_flow.js`（流程與循環）、`example_timeline.js`（時間與規劃）、`example_hierarchy.js`（層級與樹）、`example_network.js`（關係與網路）、`example_compare.js`（比較與評估）、`example_data.js`（數據與指標） | 版面、圖解類型、變體與常見用途寫法的型錄（依「這頁要回答什麼問題」分檔；每頁標題就是圖解名稱或「用途：…」） |

```js
const V = require('<技能資料夾>/ppt4g.js');   // 需 NODE_PATH 指向全域 node_modules
V.create({ title, sections: ['一、…'], aspect: '16:9', theme: '葡萄紫' });   // theme：8 種配色主題之一（省略時：用色相最接近背景圖的主題，沒有背景圖用石墨灰）；V.ACC、V.NEUTRAL、V.GRAY 隨主題變，V.R('舊紫色碼') 取目前主題對應色；   // aspect:'4:3' → 20×15 吋；垂直位置請用 V.LAYOUT、V.zone() 取得，不要寫死 9.6       // effects:false 可關閉漸層與發光

// 固定頁面
V.cover({ title: ['主標', '副標'], author, date, sub: [...] });   // 封面不放插圖（v10.20 移除 illus 參數）；文字在右欄 x=9.0，左欄留給封面背景圖（有的話）或留白。標題各行不可折行：主標 72→60pt、副標 56→48pt 各自縮排，再長會被擋下
V.outline(['一、…', '二、…'], { illus: { file: 'illus_0_大綱.png', alt: '…' } });   // 大綱頁一定要有情境插圖（缺 illus 會被擋下）；文字在左側 8.8 吋、56pt 起（約 11 字一行，不分項數），單項可折 2 行，超過 2 行或放不下逐級縮到 44pt（約 13 字）
V.section('一、…', '說明');                    // 長簡報才需要
V.closing({ sub: 'Q&A' });   // 謝謝聆聽；加 qa:[{q,a}]（只放這一頁的幾題，上限 V.qaPerPage()）印預期的問與答，續頁加 cont:true；用規格檔建置時分頁由 make.js 處理，每頁各呼叫一次 V.closing（--only 選頁才能單獨重建）；字數限制見 V.QA_LIMITS、檢查用 V.qaProblems(qa)

// 內容頁：V.page 一次完成建頁＋重點句＋講者備忘稿（含頁面小字；標題 60pt 已設好）。notes 必填
// 第二個參數（重點句）可以省略／給 null：標題已經寫出結論就不要再加一句。省掉時 V.page 會把內容區上緣從 3.35 吋提到 2.20 吋（多 1.15 吋、約 31% 面積）。
let s = V.page('標題', '重點句（48pt，選填）', { icon, accent, notes, section, pick, firstOk, variantOk });
// 圖解頁（頁面上呼叫 D.*）要在選項寫 pick: { group:'問題群組名稱', why:'為什麼選這個、不選同組哪個（≥10 字）' }；選填 firstOk（消掉位置偏誤提醒）、variantOk（變體重複的放行理由，≥10 字）。v10.8.0 起直接呼叫 D.* 的路線也會擋（規則同規格檔，見 references/diagrams.md「強制選型」），存檔（V.save）前檢查：缺 pick、group 與實際圖解不符、變體重複是必修；理由沒寫好、位置偏誤只提醒；沒有 pick 的圖解頁會合併成一條訊息。變體以呼叫 D.* 時傳的 variant（tree 是 dir）為準
V.cards(s, [{ head, body, icon, accent, solid }, …], { cols, y, h, w, fit });   // n≤3 一列、4＝2×2、5+＝3 欄；w:12.4 為旁邊放插圖
// body 可以給 [{ label:'功能', text:'…' }, { label:'機制', text:'…' }]（最多 2 組）：標籤小一級粗體分類色、說明接下一行；用來把兩件事寫進同一張卡，少開一頁
// cards／compare 的卡片高度預設跟著內容走（同頁等高、在可用高度內垂直置中；內容少時不撐成又高又空的方塊）；fit:false 可關閉、回到撐滿可用高度。cards 另有 center:'zone'（沒有橫幅時在整個內容區置中，規格檔路徑沒有橫幅的頁面會自動帶）。
V.stat(s, x, y, w, h, '49.6%', '說明', { accent: 'highlight', solid: false, note: '這個數字所以呢（1–2 行、26pt）' });   // note 只放結論，不要把數字再講一次
V.chart(s, 'bar', [{ name, labels, values }], { x, y, w, h, highlight: 3 });   // 原生圖表；kind：bar／line／radar／area／stacked／combo
// highlight：單組資料時指定「本頁主角是第幾個資料點」（0 起算，可給陣列）。主角自動上 highlight 色、其餘轉 V.NEUTRAL 灰——主角要最亮不是最深。單組長條圖沒指定會警告；與 chartColors 同時給時以 chartColors 為準
V.chart(s, 'area', data, { stacked: true });    // 堆疊面積；percent:true 為 100%；不堆疊則淡色填滿加同色外框線，重疊也分得出每一組
V.chart(s, 'stacked', data, { percent: true }); // 堆疊長條（標籤置中、白字）；至少 2 組資料、至多 4 組（超過會擋下，除非自己給足夠的 chartColors）
V.chart(s, 'combo', [{ name, labels, values }, { name, labels, values, type:'line' }], { w:17.24, secondary:true, lineFormatCode:'0"%"' });   // 長條加折線；type:'line' 的組是折線，其餘是長條（各 1–2 組、labels 相同）；secondary:true 折線用右側次軸（會自動把長條壓在下半部、折線抬高，標籤才不互壓），lineMin／lineMax 可指定次軸範圍；長條標籤在長條底部、折線標籤在點上方；折線最低點離底部太近時自動抬高，數字不互疊；不能自動改橫條，類別標籤太長會擋下
V.table(s, rows, colW, y, rowH, fs);
V.illus(s, 'illus_3_名稱.png', { alt: '圖的替代文字' });   // 預設 x=15.0、w=3.75、h=3.92（右緣 18.75），y 依目前內容區垂直置中，名稱自動加 illus-
V.footStrip(s, '結論', 'risk');                    // 底部橫幅（色名省略＝淡底深字的結論橫幅；給色名＝實色），見 layout.md

// 其他區塊（內容區從 V.LAYOUT.top 起：有重點句 3.35、沒有 2.20；不要寫死）
V.compare(s, V.LAYOUT.top, h, { head, body, icon }, { head, body, icon }, { mid: 'arrow' | 'vs', fit });   // 左 contrast 淡底、右 result 實色
V.flow(s, V.LAYOUT.top, [{ head, body, icon }, …], { h, accent, final: 'result' });            // 3–4 步，最多 5 步；final＝最後一步（成果）改實色
V.timeline(s, y, [{ label, body }, …], { h, accent });                                       // 橫向時間軸，3–5 個節點

// 底層元件（自訂座標時）
V.card(s, x, y, w, h, '標題', '內文', { icon, accent, solid, iconTop });
V.grid(cols, rows, { x, y, w, h });       // 回傳各格 {x,y,w,h}
V.arrow(s, 'right', x, y, 0.6, 0.5, 'core');
V.T(s, [{ text: '節省 ' }, { text: '80%', options: { bold: true } }], { x, y, w, h });   // 文字（可含加粗片段）

await V.save('deck.pptx');
```

### 輔助腳本與進階選項

| 需求 | 做法 |
|---|---|
| 路徑 | build.js 不要寫死絕對路徑：技能資料夾用 `process.env.PPT4G_DIR` 或相對路徑 `require`；`V.HERE` ＝ build.js 所在資料夾（放插圖用），`V.here('檔名')` 組路徑，`V.save('x.pptx')` 的相對路徑也以 `V.HERE` 為基準（`PPT4G_OUT` 可覆寫輸出資料夾） |
| 找圖示 | `node scripts/find_icon.js 火箭`（中英文皆可，加 `--all` 看全部）；只能用 `icons.txt` 內的名稱 |
| 只改某幾頁 | `node build.js --only=7`（或 `--only=7,8`）：非指定頁的所有呼叫變成空操作，存檔時只把指定頁替換進既有 pptx（須已建置過一次；備份 `.bak`），沿用原頁版面。新增／刪除頁、調換頁序請整份重建 |
| 換頁淡入 | `V.create({ title, animate: true })`：每頁加淡入換頁效果（原生 `p:transition`）；v7.9 起經 `make.js` 建置時預設開啟，`meta.animate:false` 關閉 |
| 逐項出現 | `V.create({ title, animate: 'build' })`：內容頁的卡片、步驟、節點、數字卡、橫幅、插圖、圖表依由上到下、由左到右各自「點一下出現」（組內圖示與文字同時出現；每頁最多 10 次點擊）。標題與重點句不動 |
| 節點文字溢出 | 圖解有外框的節點（`node()`）放不下時，建置會列為必修「圖解文字可能溢出」並擋下，請縮短文字、加大節點或換圖解類型；沒有外框的標籤放不下仍只是 console 警告 |

- `accent`：分類色名（見 colors.md）；`solid`：整張實色（白字）；`iconTop`：圖示放標題上方。
- `V.ACC` 取分類色碼（main／tint／dk），`V.NEUTRAL` 為圖表基線用的灰。
- 省檔案：圖示、背景、插圖皆已最佳化（圖示 128px、背景 q75、插圖 800px 調色盤）；不要換成全彩大圖或嵌入未壓縮圖片。

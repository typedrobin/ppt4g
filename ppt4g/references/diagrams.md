# 圖解：圖解類型與元件用法


## 圖解

目的：讓簡報有「看圖就懂整體機制」的衝擊力。卡片只適合列舉；凡是有方向、層級、對照、時序的內容，都要畫成圖。

**規劃規則**

- 內容頁 6 頁以上時，**至少 40% 是圖解頁**（圖佔繪圖區 70% 以上，卡片退為節點與標註）；5 頁以上要有圖解頁。
- **先用有結構的圖解類型，最後才用 `D.graph`**：它的排版是演算法決定的，不如手工圖解類型整齊；用到時請看縮圖確認連線沒有穿過節點，節點超過 12 個就拆頁。
- **圖解類型要多樣（關卡強制）**：同一份簡報，同一圖解類型最多 2 頁；圖解頁 3 頁以上至少 3 種、6 頁以上至少 4 種、9 頁以上至少 5 種。先寫出這頁要回答的問題（規格檔 `ask`），再依下方「強制選型」選，不要預設用 `process`／`hub`。
- **變體要輪替（關卡強制）**：同一圖解類型用第二次時，有變體的類型必須換變體（例如前面用 chevron，後面用 vertical、snake 或 loop；`tree` 換 `dir`，`pyramid` 換是否 funnel）；步驟多就選 snake、說明長就選 vertical、可重複就選 loop。變體寫在區塊的 `variant`（`tree` 是 `dir`），沒寫視為預設值。內容適配優先：同一類型第二次的內容確實只適合同一變體時，頁面層級寫 `variantOk`（≥10 字）說明理由才放行。
- **有變體的圖解類型（輪替的範圍）**：`process`（`variant`：auto／cards／chevron／vertical／snake／loop）、`tree`（`dir`：h／v）、`pyramid`（`variant`：funnel）、`kpi`（`variant`：list）、`timelineV`（`variant`：zigzag／left）、`share`（`variant`：donut／bar）。內容適配優先：變體的適配條件不符時，不為了輪替而換。
- 一頁可組合兩種圖解類型（例：樹狀圖＋畫面解剖）；相鄰兩頁盡量用不同圖解類型；圖解頁預設不放手繪插圖；右側有空白、想放時，只有「可並排插圖」的圖解類型可以（見「外形與 4:3 高度」下方的說明）。
- 圖解頁仍要有標題、重點句、講者備忘稿；重點句寫「這張圖的結論」，不要重述節點文字。

### 強制選型（群組必修、理由只提醒；候選資料在 `diagram_shapes.json` 的「選型群組」）

選圖解類型時，**不要因為某個類型排在表的前面、或自己比較熟，就直接用它**。每個圖解頁依下列步驟選，並把結果寫進規格檔：

1. 先寫 `ask`（這頁要回答的問題）。
2. 在 `SKILL.md` 的「圖解速選」找出問題群組（共 20 組，每個圖解類型只屬於一組），讀同組每個候選的「適合條件」。**候選的列出順序沒有意義**。
3. 比較條件，選最適配的 `kind`；條件相近時，優先選本份簡報還沒用過的。
4. 在頁面層級寫 `pick`：`{ "group": "問題群組名稱", "why": "選它的理由，以及為什麼不選同組的哪一個（至少 10 字）" }`。群組有 2 個以上候選時，`why` 要提到同組另一個候選的 `kind`（例：「不選 flywheel：這裡沒有越轉越快」）；只有 1 個候選的群組（`對應`、`交集`）只要寫理由。

關卡會擋下：缺 `pick`、`group` 不存在、頁面的 `kind` 不屬於該群組、變體重複、種類不足。**只提醒、不擋**：`why` 少於 10 字、`why` 沒提到同組其他候選、位置偏誤。程式判斷不了理由好不好，所以不為了消掉提醒而湊字數；看到提醒時真的回頭比一次適合條件。

**兩條路線規則相同**：用規格檔（`make.js`）時，`pick`、`firstOk`、`variantOk` 寫在頁面層級；直接呼叫 `D.*`（自己寫建置腳本）時，寫在 `V.page` 的選項裡，存檔前檢查，變體以呼叫時傳給 `D.*` 的 `variant`（`tree` 是 `dir`）為準。沒有 `pick` 的圖解頁在直接路線會合併成一條必修訊息（範例型錄 `example*.js` 以 `PPT4G_ALLOW_VIOLATIONS=1` 建置，所以只是放行訊息）。

**位置偏誤（只提醒）**：每份簡報依標題算出一個輪替位置，每個有 2 個以上候選的群組各有一個「本份建議順序第一個」。圖解頁（限屬於這類群組的頁）4 頁以上時，選到該候選的頁數超過一半（無條件捨去）會提醒；確認真的最適合就不用改，想讓提醒消失可在頁面層級寫 `firstOk`（至少 10 字的理由）。建議順序每份簡報不同，所以不會永遠偏袒同一個類型。`node make.js spec.json --check` 會逐頁列出同組候選與本份建議順序，並列出本份還沒用過的圖解類型。

**新增圖解類型時**：把它加進 `diagram_shapes.json` 最適合的選型群組（只能屬於一組；找不到適合的群組就新增一組），並寫「適合條件」；`smoke.sh` 會比對「程式裡的圖解類型」與「選型群組」是否一致。

### 問題對照表（先問問題，再選圖解類型）

| 這頁要回答的問題 | 圖解類型 | 元件 | 外形 |
|---|---|---|---|
| 多個來源如何經過核心、到達多個目標？ | 閘道型 | `D.net({left, center, right})` |
| 一個來源如何分送給多個終點？ | 扇出型 | `D.net({left:[單一來源], right})` |
| 多個來源如何收斂成一份？ | 匯流型 | `D.net({left:[多個], right:[單一]})` |
| 兩端如何持續對齊？ | 雙向同步型 | `D.sync` |
| 一個中心如何連接許多周邊？ | 樞紐輻射型 | `D.hub` |
| 由哪幾層組成、層間如何相連？ | 分層堆疊型 | `D.stack` |
| 層級如何向下展開？ | 樹狀圖 | `D.tree`（葉子多時 `dir:'h'` 橫向） |
| 權限／規模如何逐級集中？／每一關流失多少？ | 金字塔型／漏斗型 | `D.pyramid`／`D.pyramid({variant:'funnel'})` |
| 由內到外有哪幾層防護／範圍？ | 洋蔥型 | `D.onion` |
| 畫面上有哪些區塊、各是什麼？ | 畫面解剖型 | `D.anatomy` |
| 一個人經過哪些系統、痛點與解法？ | 使用者旅程型 | `D.journey` |
| 如何分階段升級？ | 階梯型 | `D.stairs` |
| 週期性反覆的流程（含 PDCA）？ | 循環型 | `D.cycle`（3–5 步；6 步節點相擠，改用 `D.process` 或拆兩頁） |
| 兩種做法如何取捨、哪邊較重？ | 天秤型 | `D.balance` |
| 兩個維度切四類（含優先順序）？ | 2×2 象限型 | `D.quadrant` |
| 不同角色在各步驟如何分工、交接？ | 泳道圖 | `D.swimlane` |
| 幾個條件的交集才是目標？ | 文氏圖 | `D.venn` |
| 多條工作線跨季度怎麼排？ | 路線圖 | `D.roadmap` |
| 環環相扣、越轉越快的成長機制？ | 飛輪型 | `D.flywheel` |
| 依條件走不同路、結果各是什麼？ | 決策分支型 | `D.decision` |
| 三、四個關鍵數字一眼看完？ | 指標牆型 | `D.kpi` |
| 散亂的現況如何變成有序？ | 混亂→有序型 | `D.transform` |
| 一個議題有哪幾個面向、各有細項？ | 心智圖型 | `D.mindmap` |
| 3–5 項彼此相鄰的能力／模組？ | 蜂巢型 | `D.honeycomb` |
| 從現況到目標，要跨過哪幾步？ | 跨越鴻溝型 | `D.bridge` |
| 誰在哪段時間做什麼、進度到哪？ | 甘特圖 | `D.gantt` |
| 優勢劣勢機會威脅？ | SWOT | `D.swot` |
| 問題的原因分哪幾類？ | 魚骨圖 | `D.fishbone` |
| 從起點到終點，每項增減多少？ | 瀑布圖 | `D.waterfall` |
| 幾個方案在多個面向的輪廓？ | 雷達圖 | `D.radar` |
| 一次請求依序經過哪些系統？ | 時序圖 | `D.sequence` |
| 一個物件有哪些狀態、怎麼轉換？ | 狀態機 | `D.state` |
| 資料從哪來、被誰處理、存到哪？ | 資料流圖 | `D.dataflow` |
| 多個方案逐項比較符合程度？ | 比較矩陣（哈維球） | `D.harvey` |
| 一個人帶幾個人、誰向誰報告？ | 組織圖 | `D.org` |
| 各做法落在「A 端到 B 端」的哪個位置？ | 光譜量尺 | `D.spectrum` |
| 多個選項在兩個維度上各落在哪、規模多大？ | 定位氣泡圖 | `D.bubble` |
| 多項指標從基線進步到本法，各差多少？ | 前後差距圖（啞鈴） | `D.dumbbell` |
| 整體由哪幾塊組成、各佔多少？ | 組成佔比圖 | `D.share` |
| 數量從哪來、經過什麼、分到哪、流失多少？ | 分流流量圖（桑基） | `D.sankey` |
| 左邊的需求如何對應到右邊的功能（多對多）？ | 對應圖 | `D.matching` |
| 每項工作誰負責、誰核准、誰被告知？ | RACI 責任矩陣 | `D.raci` |
| 使用者與系統實際一來一往是什麼樣子？ | 對話範例 | `D.dialog` |
| 從全貌到局部再到細節，每層長什麼樣？ | 逐層放大圖 | `D.zoom` |
| 隨時間或投入怎麼變？階段拐點在哪？ | 趨勢曲線（S 曲線、學習曲線） | `D.curve` |
| 以上都不是，但有「節點＋連線」的關係 | 自動排版圖（後備） | `D.graph`：自動分層、處理環與跨層連線，層數太多時蛇形折行；建議 ≤12 個節點 |
| 步驟先後？ | 管線流程型 | `V.flow`（3–4 步等寬卡片）；`D.process`（依步數自動選卡片／箭頭條／蛇形／垂直／迴圈） |
| 前後差在哪？ | 前後對照型 | `V.compare` |
| 多面向逐列比較？ | 對照矩陣型 | `V.table` |
| 里程碑與時程？ | 時間軸型 | `V.timeline`（橫向 3–5 個）；`D.timelineV`（垂直，事件多或說明長） |
| 數據對比？ | 圖表型 | `V.chart`＋`V.stat` |
| 看得見的和看不見的各有什麼？ | 冰山圖 | `D.iceberg` |
| 很多項各占整體多大？ | 矩形樹狀圖 | `D.treemap` |
| 從進料到售後各環節如何創造價值？ | 價值鏈 | `D.valuechain` |
| 產業競爭受哪五種力量影響？ | 五力分析 | `D.forces` |
| 現有業務、成長業務、未來機會如何同時佈局、先後接力？ | 三個地平線（三條重疊的曲線） | `D.horizons` |
| 十個裡有幾個、幾位客戶裡有幾位（讓人一眼看出比例）？ | 象形圖 | `D.pictogram`（一排圖示，達成的上色；1–4 列） |
| 目前數值落在門檻的哪一段、離目標多遠？ | 儀表 | `D.gauge`（半圓儀表加指針，1–3 個；可加紅黃綠色帶） |
| 哪個時段、哪個類別的數值特別高或特別低？ | 熱力圖 | `D.heatmap`（列×欄的數字矩陣，顏色深淺代表大小） |
| 幾個方案放在同一組面向上，差在哪？ | 比較矩陣 | `D.matrix`（欄＝方案、列＝面向，每格一句短語；本方法那一欄整欄上 highlight 色）。要打分數用 `harvey`、要標角色用 `raci` |
| 輸入、處理、輸出三段各是什麼？ | 閘道型（IPO） | `D.net`，寫法見「常見用途寫法」 |
| 多個角色的簽核、審批路徑？ | 泳道圖 | `D.swimlane`（泳道＝角色，步驟依序 4–6 步） |
| 幾項工作同時進行、最後合併？ | 通用自動排版 | `D.graph`（一個起點、數條平行、一個合併點） |
| 一項技術或做法如何一代代演進？ | 階梯型 | `D.stairs`（每階 `label`＋`sub`，3–4 階） |
| 未來幾年各條工作線要做什麼？ | 路線圖 | `D.roadmap` |
| 哪些關係人影響力大、關注度高？ | 定位氣泡圖 | `D.bubble`（利害關係人圖），寫法見「常見用途寫法」 |
| 平台與哪幾類夥伴共生？ | 樞紐輻射型 | `D.hub`（周邊 ≤6） |
| 誰依賴誰、改一處會影響哪些？ | 通用自動排版 | `D.graph({dir:'TB'})`（5–6 個節點） |
| 成長路徑有哪幾種（市場×產品）？ | 2×2 象限型 | `D.quadrant`（安索夫矩陣） |
| 產品組合落在哪個位置（市占×成長）？ | 定位氣泡圖 | `D.bubble`（BCG 矩陣） |
| 目標與關鍵成果各是什麼？ | 分層堆疊型 | `D.stack`（OKR） |
| 四個構面各看哪些指標？ | 卡片 | `V.cards({cols:2})`（平衡計分卡） |
| 願景如何一路對齊到行動？ | 金字塔型 | `D.pyramid`（頂層要指定深色 `accent`） |
| 顧客側與價值側如何對應？ | 前後對照型 | `V.compare`（簡化版價值主張） |
| 優勢如何對應到機會（SWOT 策略）？ | 對應圖 | `D.matching` |
| 連問幾次為什麼才找到根因？ | 垂直流程 | `D.process({variant:'vertical'})`（每步只寫單行） |
| 已知、想知、學到各有什麼？ | 對照矩陣型 | `V.table`（3 欄，KWL） |

**尚無合適類型：Business Model Canvas（9 格）。** 在 24pt 下限內放不下，不做。（三個地平線已有 `D.horizons`；`D.curve` 只畫單一曲線，不要拿來畫三個地平線。）

圖解類型另有多種變體（流程、樹狀、金字塔／漏斗、指標牆、時間軸橫／直、組成佔比的環圖／橫條；範圍以上方「有變體的圖解類型」為準）；函式分 `D.*` 與 `V.*` 兩組（`net` 一個函式涵蓋閘道、扇出、匯流三種）；型錄依回答的問題分檔：`example_flow.js`（流程與循環）、`example_timeline.js`（時間與規劃）、`example_hierarchy.js`（層級與樹）、`example_network.js`（關係與網路）、`example_compare.js`（比較與評估）、`example_data.js`（數據與指標）。

### 圖解文字安全字數（比一般 ≤ 8 字更緊的欄位）

下表是用溢出估算器對範例內容逐字加長量出來的：該欄位的全形字數在表內數字以內不會觸發溢出檢查，多一字就會（有外框的節點是必修、擋下建置；沒有外框的標籤只是警告）。**前提**：節點數量是範例預設（節點更多、框更窄時安全字數更少）；這是估算器的結果，不是逐一渲染比對。沒列在表內的欄位至少 10 字以上（多數 ≥ 12），一般 ≤ 8 字就很安全。以建置時的溢出警告為準。

| 安全字數 | 類型：欄位 |
|---|---|
| ≤ 3 | `decision`：`tag`；`onion`：`rings` |
| ≤ 4 | `venn`：`center` |
| ≤ 5 | `kpi`：`num`；`transform`：`items`；`mindmap`：`label`、`kids` |
| ≤ 6 | `transform`：`title`；`fishbone`：`label`；`sequence`：`actors` |
| ≤ 7 | `stack`：`label`；`sankey`：`label`；`fishbone`：`items` |
| ≤ 8 | `org`：`name` |
| ≤ 9 | `gantt`：`label` |

`cycle`、`dataflow` 節點的選填 `sub`不在表內（範例不含選填欄位）：一行約 8 字，可寫到 2 行；超出時有外框的節點會被擋（溢出是必修），以建置時的警告為準。

`dataflow` 的節點標籤（沒寫 `sub`）安全字數**隨欄數（`layout` 的欄數）變**，所以不放進上表（v10.21，估算器結果）：3 欄約 12 字（外部實體、資料儲存約 14 字）、4 欄 6 字、5 欄處理 4 字、外部實體與資料儲存 6 字（連線標籤 2 字時；連線不寫標籤會更寬）、**6 欄以上只剩 2 字左右**。放不下時改成 3–4 欄、把流程拆成兩頁，或改用 `process`。節點標籤溢出一律是必修。

`onion` 的 `rings` 安全字數**隨層數與有無橫幅變**（越裡面的圈越窄；表內的 3 字適用 4 層以內），由外到內：

| 層數 | 16:9 有橫幅 | 16:9 無橫幅、4:3 |
|---|---|---|
| 3 層 | 6、5、4 | 8、6、4 |
| 4 層 | 4、4、3、4 | 6、5、4、4 |
| 5 層 | 3、3、3、2、4 | 5、4、4、3、4 |

`venn` 的 `sets`（`label`、`sub` 各一行）安全字數（16:9，有沒有 `sub` 都適用；放不下就是必修，沒有 `sub` 時有的圓可再多 1 字）：兩個圓各 6 字；三個圓由上、左下到右下，有橫幅 5、4、4，無橫幅 7、6、6。字越短，圓疊得越多。

超過字數或層數太多（16:9 有橫幅最多 5 層，其餘最多 6 層）是必修，訊息會寫出這個版位各圈最多幾個字；細節寫到 `notes`。

這張表由 `maintaining/tests/check_overflow.js` 對照估算器驗證（每格放得下、多一字就警告）；估算器或圖解版面改了，那個測試會先失敗，再回來改這張表。

### 外形與 4:3 高度

每個圖解類型有一個**外形**（來源檔 `diagram_shapes.json`，上表最後一欄）：

| 外形 | 意思 | 4:3 的高度上限（相對 16:9 內容區 5.65 吋） |
|---|---|---|
| 偏橫 | 沿水平方向展開，拉高也不會更好看（甘特、時序、泳道、路線圖、指標牆、流程…） | 1.0 倍：維持 16:9 的高度，垂直置中 |
| 通用 | 方形或圓形為主（象限、天秤、SWOT、雷達、氣泡、桑基…） | 1.25 倍，垂直置中 |
| 偏直 | 沿垂直方向展開（樹狀、堆疊、金字塔、組織、垂直時間軸、畫面解剖） | 1.6 倍，接近用滿 |

- 選圖解時的依循：4:3 簡報優先用偏直或通用；偏橫的在 4:3 會留白較多（建置時會提醒，只提醒、不擋）。16:9 不受影響。
- 內容很多、需要更高時（例如甘特或 RACI 的列很多），在區塊自己傳 `h`（例如 `h:7.5`），以區塊為準。
- 新增圖解類型時，要在 `diagram_shapes.json` 補上外形（`maintaining/tests/smoke.sh` 會檢查每個類型都有分類）。

### 圖解頁並排插圖（選用）

圖解預設吃滿內容區寬度，不放插圖。有些圖解類型本來就不寬，右側空著時可以放一張插圖：規格檔該頁寫 `illus`，程式會把圖解縮到左側 12.4 吋、插圖放右側（4:3 時兩者垂直置中）。

- **可並排**：`process`、`state`、`dataflow`、`sequence`、`gantt`、`roadmap`、`swimlane`、`spectrum`、`dumbbell`、`harvey`、`raci`、`matching`、`decision`、`bridge`、`fishbone`、`kpi`、`dialog`、`graph`、`journey`、`stack`、`tree`、`pyramid`、`org`、`timelineV`、`onion`、`quadrant`、`swot`、`venn`、`honeycomb`、`stairs`、`radar`、`bubble`、`zoom`、`waterfall`、`sankey`、`share`、`curve`、`iceberg`、`treemap`、`valuechain`、`forces`、`pictogram`、`gauge`、`heatmap`、`matrix`。這些都逐一渲染並通過關卡，縮寬後版面正常。
- **不可並排**：`net`、`sync`、`transform`、`flywheel`、`anatomy`、`hub`、`balance`、`mindmap`、`cycle`、`horizons`。縮寬後節點擠壓、文字直排或與插圖重疊，建置會擋下並說明。
- 限制：圖解頁放插圖時不能加 `strip` 橫幅，改成**重點句（`lead`）必填**（v10.16 必修：至少 8 字、不可與標題相同；完整句寫在重點句，見 `SKILL.md`「脫稿可讀」；沒有插圖的圖解頁則是 `strip` 必填）；有重點句時內容區上緣降到 3.35 吋，圖解可用高度少 1.15 吋；一頁多個圖解時不放插圖；插圖張數、不連續兩頁等規則照舊。
- 這是選用功能：插圖是用來幫觀眾記住重點，圖解頁本身視覺已強，右側不空就不必硬放。
- 清單來源是 `diagram_shapes.json` 的 `可並排插圖`；新增圖解類型時要渲染確認後才加進去。

### 元件用法

`const D = require('<技能資料夾>/diagrams.js')`。每個函式可傳 `x, y, w, h` 覆寫繪圖區，16:9 預設 `{x:1.51, y:3.95, w:17.24, h:5.65}`（4:3 的內容區較高，見下方「外形與 4:3 高度」）；下方要放橫幅時傳 `strip:'結論文字'`，元件會自動縮到 4.2 吋並排好橫幅，**不要手動算 y**。

```js
D.net(s, { left:[{title,items:[…],cols}] 或 [{label,icon,sub}], leftTitle, center:{label,sub,icon}, right:[…], rightTitle,
           colW, colWR, accentL, accentR, accentC,
           centerH, edgeL, edgeR });                           // 閘道／扇出／匯流
D.sync(s, {…同 net…});                                         // 雙向箭頭
D.hub(s, { center:{label,icon}, spokes:[{label,icon,sub}], accent });
// 節點建議 2～6 個：排成左右兩欄，節點不壓到中心方塊、連接線完整露出（maintaining/tests/check_hub_layout.js 把關）；7 個以上仍是舊的橢圓排法，會壓到中心方塊，請拆成兩頁或改用其他圖解
D.stack(s, { link:'API 串接', layers:[{ label, sub, accent, items:[{label,icon,sub}] }, …] });   // 由上到下
D.tree(s, { root:{ label, sub, icon, children:[…] } });
D.pyramid(s, { levels:[{ label, sub, accent }, …] });          // 由上（窄）到下（寬）
D.onion(s, { rings:['最外','…','核心'], notes:['…'] });
D.anatomy(s, { title, parts:[{ x,y,w,h(0–1), label, sub, accent, custom, deco:'bars'|'lines' }], callouts:[{ label, sub, part, accent }] });
D.journey(s, { stages:[{ label, pain, fix }], painLabel, fixLabel });
D.stairs(s, { steps:[{ label, sub }] });                       // 最後一階為實色成果
D.cycle(s, { steps:[{ label, sub, icon }], center });   // sub 選填：節點的一句說明（一行約 8 字、最多 2 行）；v10.16 補寫進文件（程式本來就支援）
D.balance(s, { left:{title,items:[…]}, right:{title,items:[…]}, tilt:4, solidHeavy:true });   // 正＝右側較重
D.quadrant(s, { xLabel, yLabel, cells:[左上,右上,左下,右下]各{title,sub,icon}, best:索引 });
D.swimlane(s, { lanes:[{label,icon,accent}], steps:[{ lane:索引, label, solid }] });          // 依序由左到右，跨泳道以曲線連接
D.venn(s, { sets:[{label,sub}]（2–3 個）, center:'交集名稱', notes:[{label,sub}] });
D.roadmap(s, { phases:['Q1','Q2'…], tracks:[{ label, bars:[{ from, to, label }] }] });          // from／to 為階段索引（含頭尾）
D.flywheel(s, { steps:[{label,sub,icon}]（3–6 段）, center });                                  // 環形弧段＋外圍編號標籤
D.decision(s, { question, branches:[{ tag:'是', label, sub, icon, accent }] });                 // 菱形＋分支＋標籤膠囊
D.kpi(s, { tiles:[{ num, label, delta, icon }]（3–4 個） });                                    // 第一格預設為 primary 主角
D.transform(s, { before:{title,items:[…]}, after:{title,items:[…]} });                           // 左散落歪斜、右整齊
D.mindmap(s, { center, branches:[{ label, kids:[…] }]（2–4 個，左右對分） });
D.honeycomb(s, { cells:[{label,sub,icon}]（3–5 個） });                                           // 左六角形簇＋右側逐項說明
D.bridge(s, { from:{label,sub}, to:{label,sub}, steps:['…'（2–4 個）] });   // 4 步時每步 4 字剛好一行
// 變體（同一種圖的不同樣子，範例見 example_flow.js、example_hierarchy.js、example_timeline.js、example_network.js、example_data.js；相鄰頁請換變體，不要連續用同一個樣子）
D.process(s, { steps:[{label,sub,icon}], variant:'auto'|'cards'|'chevron'|'vertical'|'snake'|'loop', loopLabel });   // 流程；auto：≤3 步 cards、4–5 步 chevron、6–8 步 snake
D.tree(s, { root, dir:'h' });                                   // 樹狀橫向（由左往右），葉子多時用
D.pyramid(s, { levels, variant:'funnel' });                      // 漏斗（上寬下窄，轉換率、篩選）
D.kpi(s, { tiles, variant:'list' });                             // 指標列表；tiles 超過 4 個自動改成多列小格
D.timelineV(s, { items:[{label,body}], variant:'zigzag'|'left' });   // 垂直時間軸（左右交錯／靠左）
// 補充圖解類型（範例見 example_flow.js、example_timeline.js、example_hierarchy.js、example_compare.js、example_data.js）
D.gantt(s, { periods:['1月',…], tasks:[{ label, from, to, done:0–1, accent }], milestones:[{ at, label }], today:3.4 });   // from／to 以「期」為單位，可用小數；任務 ≤6 列
D.swot(s, { S:[…], W:[…], O:[…], T:[…] });                      // 每格 ≤3 條；不加橫幅時最舒適
D.fishbone(s, { effect:'結果', causes:[{ label, items:['…'（≤3）] }] });   // 4–6 類，上下交錯
D.waterfall(s, { items:[{ label, value, total:true }], unit, decimals });   // value 為增減量；total:true 為起點或合計
D.radar(s, { axes:['…'], series:[{ name, values }], max, notes:[{ head, body }] });   // 原生雷達圖＋右側說明卡
D.sequence(s, { actors:['用戶','前端','後端'], messages:[{ from, to, label, back:true }] });   // from／to 為索引或名稱；back＝虛線回應
D.state(s, { nodes:[{ id, label, kind:'start'|'end', solid, accent }], edges:[{ from, to, label }], layout:[[id,…],[id,…]] });   // layout 每個陣列為一列
D.dataflow(s, { nodes:[{ id, label, sub, kind:'ext'|'proc'|'store' }], edges:[{ from, to, label }], layout:[[外部],[處理],[資料庫]] });   // 每個陣列為一欄；sub 選填：節點第二行的一句說明（28pt，一行約 8 字，最多 2 行）；有任何 sub 時節點加高到最多 2.0 吋，一欄放得下的節點數減少（一欄 3 個以上就要短）
D.harvey(s, { options:['方案 A',…], criteria:[{ label, scores:[0–4,…] }], best:索引 });   // 0＝不符合，4＝完全符合；best 高亮該欄
D.org(s, { root:{ name, title, children:[…] } });               // 組織圖（深度 ≤3）

// 範例見 example_compare.js、example_data.js、example_hierarchy.js、example_network.js、example_timeline.js）
D.spectrum(s, { left:'全人工', right:'全自動', points:[{ label, sub, at:0–1, accent, solid }]（≤6，上下交錯） });
D.raci(s, { roles:['產品','工程'…], tasks:[{ label, assign:['R','A','C','I' 或 ''（與 roles 對齊）] }], legend:false });   // R 執行、A 核准、C 諮詢、I 知會；每列只放一個 A
D.dialog(s, { turns:[{ who:'user'|'ai', text, note }]（≤4 輪） });                              // note＝右側便利貼標註
D.matching(s, { left:[{label,sub}], right:[…], links:[[左索引,右索引],…], leftTitle, rightTitle });
D.dumbbell(s, { items:[{ label, from, to }]（≤6）, fromLabel, toLabel, unit, decimals, min, max });   // 右側自動算差值，退步用 risk
D.bubble(s, { xLabel, yLabel, points:[{ label, x:0–1, y:0–1, size:0–1, accent, solid }]（≤7） });   // 標籤自動避讓
D.zoom(s, { levels:[{ label, items:['…'] }]（2–3 層，由全貌到細節） });
D.curve(s, { kind:'s'|'learning'|'hump', xLabel, yLabel, stages:[{ label, sub, from:0–1, to:0–1 }], marks:[{ at:0–1, label }] });
D.sankey(s, { columns:[[{ id, label, accent }]…]（2–4 欄）, flows:[{ from, to, value }], unit });   // 節點高度依流量自動換算；流量帶顏色跟隨來源
D.share(s, { parts:[{ label, value, sub, accent }]（2–6 項）, variant:'donut'|'bar', center:'中心文字', decimals });

// 範例見 example_hierarchy.js、example_compare.js、example_data.js）
D.iceberg(s, { above:[{ label, sub }]（1–3）, below:[…]（1–5；有 sub 的項目約佔一吋高，放不下會警告）, aboveTitle:'看得見', belowTitle:'看不見' });   // 項目文字約 16 字內
D.treemap(s, { items:[{ label, value, sub, accent }]（3–8，依大小自動排序與排版）, unit:'萬', decimals });          // 不給 unit 時顯示佔比；太小的方塊只放標籤與數字
D.valuechain(s, { primary:[{ label, sub }]（3–5，每項約 10 字內）, support:[{ label }]（2–4）, margin:'利潤' });   // 上方支援活動、下方主要活動（咬合箭頭）、右側利潤
D.forces(s, { center, top, bottom, left, right, sub:{ center, top, bottom, left, right } });                  // 五個方塊與四條指向中心的箭頭；sub 為選填的補充短句
// 範例見 example_timeline.js）
D.pictogram(s, { icon:'FaUser', rows:[{ label, value, total, accent }]（1–4 列）, total:10（每列預設總數，最多 30）, unit:'人' });   // 一排圖示，前 value 個用分類色、其餘中性灰；value 四捨五入成整數個圖示；右側顯示「value / total」；圖示須在圖示庫內；超過 10 個時自動排成多行
D.gauge(s, { gauges:[{ label, value, sub, min, max, unit, accent }]（1–3 個）, min:0, max:100, unit:'%', zones:[{ to, accent }] });   // 半圓儀表加指針；沒給 zones：達成的部分上色，給 zones：整圈依門檻上色（例如 to:60 risk、to:85 cost、to:100 result）；label 約 8 字內、sub 約 10 字內
D.heatmap(s, { rows:['列名'], cols:['欄名'], values:[[數字]]（列數×欄數，列 2–8、欄 2–8）, accent, unit, decimals, min, max, legend:false });   // 顏色由淺到深代表由小到大，格內直接寫數字，右下附 5 階色階；少數幾格遠高或遠低於其他格時，極端值自動用最深／最淺色並在色階另外標示，其他格才分得出深淺（自己指定 min／max 就照原比例）；values 的列數、欄數與 rows、cols 不符會報錯
D.matrix(s, { columns:[{ label, sub, highlight }]（2–4 欄）, rows:[{ label, cells:['短語', …] }]（2–6 列；cells 數量要等於欄數）, labelW });   // 文字比較矩陣；highlight:true 的那一欄整欄上主角色、其餘中性，每格 ≤ 10 字
D.horizons(s, { horizons:[{ label, sub }]（固定 3 個，由近到遠）, xLabel:'時間', yLabel:'貢獻' });   // 三條重疊曲線：1 現有業務先高後降、2 成長業務中段隆起、3 未來機會後段上升；下方三欄圖例。label 約 9 字內、sub 約 10 字內（欄寬約 5.2 吋）；不可並排插圖（縮寬後圖例折行）

// 通用自動排版（沒有對應圖解類型時的後備；範例見 example_network.js）
D.graph(s, { nodes:[{ id, label, sub, icon, accent, solid, layer }], edges:[{ from, to, label, dash, both }], dir:'LR'|'TB', perRow, strip });
// 連線預設為平滑弧線（net／hub／swimlane／mindmap），傳 curve:false 改直線
// 底層可自行組合：D.node / D.conn(s,x1,y1,x2,y2,{curve,both,dash,arrow,color,width}) / D.iso / D.core / D.lab
```

- **連線標籤與中心高度**：`edgeL`／`edgeR` 在連線上標關係名稱（連線標籤）：字串＝該側每條線同名，陣列＝逐條對應（空字串＝不標）；左欄以「群組」計（左欄放平面清單＝一個群組＝一條線），右欄以項目計。標籤固定 24pt、白底、放在連線區間正中；有標籤的那一側會依標籤寬度加寬區間，中心方塊跟著變窄，窄於 2.4 吋會警告，請縮短標籤（約 4 個全形字內最穩）或調小 `colW`／`colWR`。`centerH` 指定中心方塊**正面**高度（吋，不含頂面 0.4 吋）；省略＝自動（整顆最高 4.4 吋），超過繪圖區會被夾住，小到放不下內容會警告。兩者對 `D.sync` 與 `strip`、`D.split` 都適用。
- **兩跳架構**：`D.net(s, { left, mid: [{label, sub, icon}], center, right })`，`mid` 為左欄與核心之間的中間層（如閘道、快取），`midW` 可調寬；有 `mid` 時 `edgeL` 只標左欄→中間層這一段，中間層→核心不標。
- **一頁兩圖**：`D.split(s, topFn, bottomFn, { dir: 'vertical' | 'horizontal', ratio, gap, strip })`；每個 fn 收到 `(s, {x,y,w,h})`，把區域傳給圖解的 `area` 選項，例如 `(s, a) => D.net(s, { ...opts, ...a })`。小圖仍須遵守 24pt 字型大小下限，節點不要超過 3 個。
- 圖解元件全用原生形狀與文字，可在 PowerPoint 編輯；等角方塊用自訂幾何形狀畫三個面，顏色由主色自動衍生，色盤仍受控。
- 圖內物件名稱一律 `dg-` 開頭，驗收腳本據此辨識圖解頁。

### 常見用途寫法（用現有圖解類型；2026-11 逐頁渲染確認過）

```js
// 輸入處理輸出：左欄輸入、核心處理、右欄輸出
D.net(s, { leftTitle:'輸入', rightTitle:'輸出', left:[{ label, icon }]（≤3）, center:{ label, sub, icon }, right:[{ label, icon }]（≤3）, strip });
// 審批流程：泳道＝角色，步驟依序往右下走
D.swimlane(s, { lanes:[{ label, icon }]（≤4）, steps:[{ lane:0, label, solid }]（4–6 步，最後一步可 solid）, strip });
// 平行處理／依賴關係：起點→數條平行→合併點；依賴用 dir:'TB'（LR 連線會交錯）
D.graph(s, { dir:'TB', nodes:[{ id, label, solid, accent }], edges:[{ from, to, label }], strip });
// 利害關係人（x＝關注程度、y＝影響力）與 BCG（x＝相對市占、y＝市場成長率）
D.bubble(s, { xLabel:'關注程度 →', yLabel:'影響力 ↑', points:[{ label:'高層主管', x:0.85, y:0.85, size:0.5, accent:'result', solid:true }, …] });
// 安索夫矩陣：cells 順序＝左上、右上、左下、右下；軸名寫 4 字內
D.quadrant(s, { xLabel:'產品 →', yLabel:'市場 ↑', cells:[{ title:'市場開發', sub }, { title:'多角化', sub }, { title:'市場滲透', sub }, { title:'產品開發', sub }], best:3 });
// OKR：每個目標一層，關鍵成果放在 items
D.stack(s, { layers:[{ label:'目標：…', accent:'primary', items:[{ label:'KR1', sub:'…' }, …] }, …] });
// 平衡計分卡：用卡片，不要用 D.quadrant（它一定會畫出軸線）
V.cards(s, [{ head:'財務', body, icon, accent:'primary' }, …4 張], { cols:2 });
// 策略對齊：願景→目標→行動
D.pyramid(s, { levels:[{ label:'願景', sub, accent:'primary' }, { label, sub, accent:'core' }, { label, sub, accent:'contrast' }] });
// 價值主張（簡化版）：顧客側 3 行對價值側 3 行
V.compare(s, y, h, { head:'顧客側', body:'工作：…\n痛點：…\n獲益：…', icon }, { head:'價值側', body:'產品：…\n止痛：…\n增益：…', icon });
// 五個為什麼：每步單行 label
D.process(s, { variant:'vertical', steps:[{ label:'問題：…' }, { label:'為什麼 1：…' }, …, { label:'根因：…' }] });
// KWL：三欄表，字級 32、列高 1.4
V.table(s, [['已知 Know','想知 Want','學到 Learned'], […], […]], [5.74, 5.74, 5.76], 3.95, [1.0, 1.4, 1.4, 1.4], 32);
```

- **氣泡圖會重疊**：點數 ≤5、`size` 取 0.3–0.5。同一欄（`x` 相近）的兩點，`y` 要相差夠大，圓才不會相疊：兩點都是 `size` 0.3 時 ≥0.55，都是 0.4 時 ≥0.65，都是 0.5 時 ≥0.75（`maintaining/tests/check_trap_cases.js` 用圓心距驗證）。BCG 的「明星」與「金牛」最常見：例如 `y` 取 0.87 與 0.10。
- **五個為什麼不要加 `sub`**：垂直流程每列只有 0.89 吋高，`label`＋`sub` 會被切掉（`lab()` 的溢出檢查會警告）。
- **圖示**：圖示庫有 129 個，不在裡面的名稱會警告並省略圖示；先用 `node scripts/find_icon.js 中文詞` 查，查不到就改用 `FaLayerGroup`、`FaStar`。

### 圖解質感規則（避免「粗糙」）

- **節點＝卡片**：白底＋淡色細邊（主色混白 62%）＋柔影（blur 18、透明度 16%）＋左側色條標示分類；實色版整塊上色。圓角 0.2 吋以上，不用尖角。
- **連線有起點與終點**：起點小圓點、終點箭頭，線寬 4pt，弧線優先。
- **等角方塊要「落地」**：底下自動有地面陰影，頂面主色混白 45%，面與面之間用淡色細線。
- **柔影取代粗框**：2pt 以上粗框只留給強調與虛線（自訂、未完成）。
- **留白即質感**：遵守 layout.md 的間距；寧可少放一個節點，也不要讓卡片貼在一起。大面積舞台感可鋪極淡圓角底板（#F8F3FA、邊 #EADFF0），泳道圖與路線圖已內建。
- **漸層（`V.save()` 存檔時自動套用）**：寫檔後改 XML，依物件名稱加效果，仍是原生屬性、可在 PowerPoint 編輯。
  - 漸層：等角方塊三個面（上亮下暗）、決策菱形、心智圖中心、KPI primary 主角格、蜂巢六角形。
  - 不加發光（v10.32 拿掉：光暈色寫死成洋紅，在其他主題會出現粉紅邊）；主角靠最深的實色與大小凸顯。
  - 只用主色的明暗與相鄰色，不引入新色相。要擴充規則：在 `ppt4g.js` 的 `EFFECT_RULES` 加一列（名稱正則、停駐點函式）。

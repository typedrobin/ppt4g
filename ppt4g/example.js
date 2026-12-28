// 版面型錄：node example.js（需 NODE_PATH 指向全域 node_modules），產生 example.pptx。
// 建頁用 V.page（標題＋重點句＋講者備忘稿一次完成），卡片用 V.cards 自動排版，其餘版面見下。
// 每頁都要有 notes（講者備忘稿，200–300 字）；本檔為型錄，備忘稿以通用文字代替。
const V = require('./ppt4g.js');
(async () => {
  V.create({ title: '範例簡報', sections: ['開場', '內容', '收尾'] });
  const X0 = V.X0, sec = { section: '內容' };
  const NOTE = '這是範例頁，用來示範這個圖解類型的外觀與用法。實際製作時，請把這一段換成該頁的講者備忘稿：先講一句這頁的重點，再用白話解釋畫面上的關係或數字，必要時舉一個比喻，最後帶出下一頁的主題。備忘稿一律每頁都要寫，字數落在二百到三百字之間，約一分鐘的口說時間，並且與頁面底部的小字保持一致，方便閱讀與對照，也避免遺漏重要的說明內容。這樣的備忘稿也能讓別人代為報告時，清楚知道每一頁要傳達什麼、該強調哪個數字，以及要如何自然地銜接前後頁。';
  const page = (t, l, o) => V.page(t, l, Object.assign({ notes: NOTE }, o));
  V.cover({ title: ['簡報標題', '副標題'], author: '作者', date: '2026-10-22', section: '開場' });
  V.outline(['一、背景', '二、方法', '三、結果'], { section: '開場', illus: { file: require('path').join(__dirname, 'assets/example/illus_outline.png'), alt: '路標指向三個章節' } });
  V.section('一、背景', '為什麼要做', sec);

  // 1. 卡片頁：重點句＋2–4 張卡片＋結論橫幅（並列項目用淡底；實色只給重點）
  let s = page('卡片頁：一頁一個概念', '一句重點說清楚（≤20 字）', sec);
  V.cards(s, [
    { head: '搜尋', body: '淡底卡片（並列項目都用淡底）。', icon: 'FaSearch', accent: 'method' },
    { head: '成效', body: '實色卡片只給重點。', icon: 'FaCheckCircle', accent: 'result', solid: true },
  ], { h: 2.55 });
  V.strip(s, 7.0, '結論橫幅：一句話總結（可填分類色名，如 risk）', 1.3);

  // 2. 2×2 矩陣：4 張卡片自動排成 2×2
  s = page('矩陣頁：四類各有任務', '分類、優缺點、四象限用它', { icon: 'FaLayerGroup', ...sec });
  V.cards(s, [
    { head: '高影響・低成本', body: '先做', icon: 'FaBolt', accent: 'method' },
    { head: '高影響・高成本', body: '排程', icon: 'FaCalendarAlt', accent: 'core' },
    { head: '低影響・低成本', body: '順手做', icon: 'FaWrench', accent: 'contrast' },
    { head: '低影響・高成本', body: '不做', icon: 'FaBan', accent: 'method' },
  ]);

  // 3. 三欄：3 張卡片自動排成三欄（圖示放標題上方）
  s = page('三欄頁：三大支柱', '三個並列重點，各佔一欄', sec);
  V.cards(s, [
    { head: '速度', body: '一句話說明速度這根支柱。', icon: 'FaBolt', accent: 'method' },
    { head: '品質', body: '一句話說明品質這根支柱。', icon: 'FaShieldAlt', accent: 'core' },
    { head: '成本', body: '一句話說明成本這根支柱。', icon: 'FaCoins', accent: 'contrast' },
  ], { h: 4.6 });

  // 4. 左右對照：Before/After、做法 A vs B
  s = page('對照頁：新做法快四倍', '一幅圖畫出兩邊的差別', { icon: 'FaBalanceScale', ...sec });
  V.compare(s, 3.95, 4.3,
    { head: '以前', body: '手動整理\n耗時 4 小時', icon: 'FaClock' },
    { head: '現在', body: '自動產生\n耗時 1 小時', icon: 'FaRocket' });
  V.strip(s, 8.6, '右邊是本頁主角，才用實色；兩邊同級時改成淡底 + mid:"vs"', 1.0, 'result');

  // 5. 流程：方塊＋箭頭，最後一步（成果）可用實色
  s = page('流程頁：三步走到結果', '3–4 步最清楚，最多 5 步', { icon: 'FaRoute', ...sec });
  V.flow(s, 3.95, [
    { head: '收集', body: '先把資料集中', icon: 'FaFolderOpen' },
    { head: '整理', body: '依主題分組', icon: 'FaFilter' },
    { head: '產出', body: '成果交付', icon: 'FaFileAlt' },
  ], { final: 'result' });

  // 6. 時間軸：演進史、里程碑
  s = page('時間軸頁：三年三階段', '演進史與里程碑用橫向時間軸', { icon: 'FaCalendarAlt', ...sec });
  V.timeline(s, 4.3, [
    { label: '2024', body: '起步：小範圍試做' },
    { label: '2025', body: '擴大：全團隊導入' },
    { label: '2026', body: '成熟：流程制度化' },
  ]);

  // 7. 圖表＋數字卡
  s = page('圖表頁：分數高出 20', '圖表加數字卡', sec);
  V.chart(s, 'bar', [{ name: '分數', labels: ['A', 'B', 'C'], values: [10, 20, 30] }], { x: X0, y: 3.9, w: 11.6, h: 5.7, chartColors: [V.NEUTRAL, V.ACC.method.main, V.ACC.method.dk] });
  V.stat(s, 13.4, 3.95, 5.35, 2.65, '+20', '較基線提升', { ns: 64, nh: 1.1, accent: 'result', solid: true });

  // 8. 表格
  s = page('表格頁：重點對照表', '表格頁帶圖示', { icon: 'FaDatabase', ...sec });
  V.table(s, [['欄位一', '欄位二'], ['甲', '乙'], ['丙', '丁']], [8.62, 8.62], 3.95, [0.95, 1.2, 1.2]);

  // 9. 手繪插圖頁：卡片縮到左側 12.4 吋（w），圖放右側。概念頁、轉折頁、對照頁、流程頁、建議頁都適合；
  //    表格／圖表／數字卡頁不放。畫法見 references/illustrations.md，範本 assets/example/illus_style.svg
  s = page('插圖頁：一圖記住重點', '一張圖幫觀眾記住這頁的意義', { icon: 'FaLightbulb', ...sec });
  V.cards(s, [
    { head: '概念', body: '插圖畫的是重點句的比喻，不是裝飾。', icon: 'FaLightbulb', accent: 'core' },
    { head: '節制', body: '約每 3 頁 1 張，不連續兩頁。', icon: 'FaCheckCircle', accent: 'method' },
  ], { cols: 1, w: 12.4 });
  V.illus(s, __dirname + '/assets/example/illus_example.png', { alt: 'idea' });

  // 10. 結論與行動頁：結尾頁（Q&A）之前一定要有；重點句寫結論，流程或卡片寫下一步，橫幅收尾
  s = page('結論：三件事先做', '帶走一句話，與下一步', { icon: 'FaFlagCheckered', section: '收尾' });
  V.flow(s, 3.95, [
    { head: '本週', body: '確認範圍與負責人', icon: 'FaUsers' },
    { head: '本月', body: '完成第一版試做', icon: 'FaLaptopCode' },
    { head: '本季', body: '全面上線', icon: 'FaRocket' },
  ], { final: 'result', h: V.zone(true).h });
  V.footStrip(s, '一句話結論：說出觀眾離場後要記得的事');

  V.closing({ sub: 'Q&A' });
  await V.save('example.pptx');
})();

// 層級與樹範例：樹狀、金字塔、漏斗、堆疊、洋蔥、組織圖、冰山、價值鏈，以及 OKR 與策略對齊寫法。執行：node example_hierarchy.js
const V = require('./ppt4g.js'), D = require('./diagrams.js');
(async () => {
  V.create({ title: '層級與樹範例' });
  let s;
  {
    const NOTE = '這是範例頁，用來示範同一種圖的不同變體。實際製作時，請把這一段換成該頁的講者備忘稿：先講一句這頁的重點，再用白話解釋畫面上的關係或數字，必要時補一個生活中的比喻，最後用一句話帶到下一頁。字數落在二百到三百字之間，約一分鐘的口說時間，並且與頁面底部的小字保持一致，方便閱讀與對時間，也避免遺漏重要的說明內容。這樣的備忘稿也能讓別人代為報告時，清楚知道每一頁要傳達什麼、該強調哪個數字，以及要如何自然地銜接。';
    const pg = (t, l) => V.page(t, l, { icon: 'FaLayerGroup', accent: 'core', notes: NOTE });
    const S3 = [{ label: '蒐集', sub: '整理來源', icon: 'FaSearch' }, { label: '分析', sub: '找出規律', icon: 'FaChartLine' }, { label: '決策', sub: '選出方案', icon: 'FaCheckCircle' }];
    const S5 = [{ label: '提出', sub: '寫下想法' }, { label: '評估', sub: '看成本' }, { label: '試做', sub: '小範圍' }, { label: '檢討', sub: '看數字' }, { label: '推廣', sub: '全面上線' }];
    const S7 = ['申請', '審核', '簽核', '採購', '到貨', '驗收', '入帳'].map((l) => ({ label: l, sub: '步驟說明' }));
    const T = { label: '公司', children: [{ label: '研發', children: [{ label: '前端' }, { label: '後端' }] }, { label: '營運', children: [{ label: '客服' }, { label: '財務' }, { label: '法務' }] }] };
    const L = [{ label: '曝光', sub: '10 萬人' }, { label: '點擊', sub: '2 萬人' }, { label: '註冊', sub: '4 千人' }, { label: '付費', sub: '600 人' }];
    const K = [{ num: '98%', label: '準確率' }, { num: '2.6×', label: '用量' }, { num: '5.9×', label: '命中率' }, { num: '24%', label: '舊做法' }, { num: '92%', label: '新做法' }, { num: '1.4K', label: '題數' }];
    const M = [{ label: '2023 Q1', body: '啟動專案' }, { label: '2023 Q3', body: '內部試用' }, { label: '2024 Q1', body: '正式上線' }, { label: '2024 Q4', body: '擴及全公司' }];
    s = pg('樹狀：由上往下', '層數多、節點少時'); D.tree(s, { root: T });
    s = pg('樹狀：由左往右', '葉子多時，橫向展開'); D.tree(s, { root: T, dir: 'h' });
    s = pg('金字塔：由窄到寬', '底層是基礎'); D.pyramid(s, { levels: L, strip: '上窄下寬' });
    s = pg('漏斗：由寬到窄', '每一關都流失一部分'); D.pyramid(s, { levels: L, variant: 'funnel', strip: '漏斗：轉換率' });
  }
  {
    const NOTE = '這是範例頁，用來示範這個圖解類型的外觀與用法。實際製作時，請把這一段換成該頁的講者備忘稿：先講一句這頁的重點，再用白話解釋畫面上的關係或數字，必要時舉一個比喻，最後帶出下一頁的主題。備忘稿一律每頁都要寫，字數落在二百到三百字之間，約一分鐘的口說時間，並且與頁面底部的小字保持一致，方便閱讀與對照，也避免遺漏重要的說明內容。這樣的備忘稿也能讓別人代為報告時，清楚知道每一頁要傳達什麼、該強調哪個數字，以及要如何自然地銜接前後頁。';
    const pg = (t, l) => V.page(t, l, { icon: 'FaLayerGroup', accent: 'core', notes: NOTE });
    s = pg('分層堆疊型', '由幾層組成');
    D.stack(s, { link: 'API', layers: [{ label: '上層', accent: 'core', items: ['A', 'B', 'C'] }, { label: '下層', accent: 'primary', items: ['D', 'E'] }] });
    s = pg('樹狀圖', '層級向下展開');
    D.tree(s, { strip: '層層向下設定', root: { label: '租戶', children: [{ label: '公司 A', children: [{ label: '單位 1' }, { label: '單位 2' }] }, { label: '公司 B', children: [{ label: '單位 3' }] }] } });
    s = pg('金字塔型', '逐級集中');
    D.pyramid(s, { strip: '層層授權', levels: [{ label: '最高', sub: '說明 1' }, { label: '中層', sub: '說明 2' }, { label: '基層', sub: '說明 3' }] });
    s = pg('洋蔥型', '由內到外');
    D.onion(s, { rings: ['集團', '公司', '單位'], notes: ['租戶層', '公司層', '單位層'] });
    s = pg('畫面解剖型', '畫面上有哪些區塊');
    D.anatomy(s, { title: '首頁', parts: [{ x: 0, y: 0, w: 0.54, h: 0.54, label: '區塊 A', accent: 'core', deco: 'lines' }, { x: 0.58, y: 0, w: 0.42, h: 0.54, label: '區塊 B', accent: 'contrast' }, { x: 0, y: 0.6, w: 1, h: 0.4, label: '自製區塊', accent: 'result', custom: true, deco: 'bars' }], callouts: [{ label: '預設區塊', part: 0 }, { label: '自製區塊', part: 2 }] });
  }
  {
    const NOTE = '這是範例頁，用來示範這個圖解類型的外觀與用法。實際製作時，請把這一段換成該頁的講者備忘稿：先講一句這頁的重點，再用白話解釋畫面上的關係或數字，必要時補一個生活中的比喻，最後用一句話帶到下一頁。字數落在二百到三百字之間，約一分鐘的口說時間，並且與頁面底部的小字保持一致，方便閱讀與對時間，也避免遺漏重要的說明內容。這樣的備忘稿也能讓別人代為報告時，清楚知道每一頁要傳達什麼、該強調哪個數字，以及要如何自然地銜接。';
    const pg = (t, l) => V.page(t, l, { icon: 'FaLayerGroup', accent: 'core', notes: NOTE });
    s = pg('組織圖', '誰帶誰，一目了然');
    D.org(s, { root: { name: '王總經理', title: '總經理', children: [{ name: '李協理', title: '研發', children: [{ name: '陳經理', title: '前端' }, { name: '林經理', title: '後端' }] }, { name: '張協理', title: '營運', children: [{ name: '黃經理', title: '客服' }, { name: '吳經理', title: '財務' }] }] } });
  }
  {
    const NOTE = '這是範例頁，用來示範這個圖解類型的外觀與用法。實際製作時，請把這一段換成該頁的講者備忘稿：先講一句這頁的重點，再用白話解釋畫面上的關係或數字，必要時補一個生活中的比喻，最後用一句話帶到下一頁。字數落在二百到三百字之間，約一分鐘的口說時間，並且與頁面底部的小字保持一致，方便閱讀與對時間，也避免遺漏重要的說明內容。這樣的備忘稿也能讓別人代為報告時，清楚知道每一頁要傳達什麼、該強調哪個數字，以及要如何自然地銜接。';
    const pg = (t, l, icon) => V.page(t, l, { icon: icon || 'FaLayerGroup', accent: 'core', notes: NOTE });
    s = pg('從全貌放大到細節', '三層看懂一個工具的內部', 'FaSearch');
    D.zoom(s, { levels: [{ label: '整個系統', items: ['使用者', '代理', '知識庫'] }, { label: '代理的一輪', items: ['思考', '呼叫工具', '讀結果', '決定下一步'] }, { label: '工具：搜尋', items: ['一次 5 組問法', '最多回傳 10 筆', '結果寫入對話紀錄'] }] });
    s = pg('水面上只有 3 成，7 成藏在水下', '看得見的只是起點，隱性成本更重', 'FaEye');
    D.iceberg(s, { aboveTitle: '看得見', belowTitle: '看不見', above: [{ label: '營收成長' }, { label: '客戶數量' }, { label: '市占率' }], below: [{ label: '流程品質', sub: '返工與等待' }, { label: '團隊信任' }, { label: '技術債' }, { label: '知識傳承' }] });
    s = pg('5 個環節都靠 4 項支援撐起', '每個環節都在創造價值', 'FaLink');
    D.valuechain(s, { support: [{ label: '企業基礎設施' }, { label: '人力資源管理' }, { label: '技術開發' }, { label: '採購' }], primary: [{ label: '進料物流' }, { label: '生產營運' }, { label: '出貨物流' }, { label: '行銷銷售' }, { label: '售後服務' }], margin: '利潤' });
  }
  {
    const NOTE = '這是範例頁，用來示範這個圖解類型的外觀與用法。實際製作時，請把這一段換成該頁的講者備忘稿：先講一句這頁的重點，再用白話解釋畫面上的關係或數字，必要時舉一個比喻，最後帶出下一頁的主題。備忘稿一律每頁都要寫，字數落在二百到三百字之間，約一分鐘的口說時間，並且與頁面底部的小字保持一致，方便閱讀與對照，也避免遺漏重要的說明內容。這樣的備忘稿也能讓別人代為報告時，清楚知道每一頁要傳達什麼、該強調哪個數字，以及要如何自然地銜接前後頁。';
    const pg = (t, l) => V.page(t, l, { icon: 'FaLayerGroup', accent: 'core', notes: NOTE });
    s = pg('用途：OKR', '目標與關鍵成果'); D.stack(s,{layers:[{label:'目標：讓客戶更快得到答案',accent:'primary',items:[{label:'KR1',sub:'回應時間 30→10 秒'},{label:'KR2',sub:'滿意度達 4.5'},{label:'KR3',sub:'自助率達 60%'}]},{label:'目標：降低營運成本',accent:'core',items:[{label:'KR1',sub:'人工作業減 40%'},{label:'KR2',sub:'雲端費用降 20%'}]}]});
    s = pg('用途：策略對齊', '從願景到行動'); D.pyramid(s,{levels:[{label:'願景',sub:'成為客戶首選',accent:'primary'},{label:'策略目標',sub:'三年市占過半',accent:'core'},{label:'行動方案',sub:'每個部門的年度計畫',accent:'contrast'}]});
  }
  V.closing({ sub: 'Q&A' });
  await V.save('example_hierarchy.pptx');
})();

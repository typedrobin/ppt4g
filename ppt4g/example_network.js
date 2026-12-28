// 關係與網路範例：閘道、扇出、匯流、雙向、樞紐、自動排版、文氏、蜂巢、心智圖、對應，以及生態系與依賴寫法。執行：node example_network.js
const V = require('./ppt4g.js'), D = require('./diagrams.js');
(async () => {
  V.create({ title: '關係與網路範例' });
  let s;
  {
    const NOTE = '這是範例頁，用來示範這個圖解類型的外觀與用法。實際製作時，請把這一段換成該頁的講者備忘稿：先講一句這頁的重點，再用白話解釋畫面上的關係或數字，必要時舉一個比喻，最後帶出下一頁的主題。備忘稿一律每頁都要寫，字數落在二百到三百字之間，約一分鐘的口說時間，並且與頁面底部的小字保持一致，方便閱讀與對照，也避免遺漏重要的說明內容。這樣的備忘稿也能讓別人代為報告時，清楚知道每一頁要傳達什麼、該強調哪個數字，以及要如何自然地銜接前後頁。';
    const pg = (t, l) => V.page(t, l, { icon: 'FaLayerGroup', accent: 'core', notes: NOTE });
    s = pg('閘道型', '多個來源經核心，到達多個目標');
    D.net(s, { colW: 6.4, colWR: 4.4, center: { label: '單一登入', sub: 'SSO', icon: 'FaLock' }, left: [{ title: '驗證協議', items: ['CAS', 'SAML', 'OAuth2', 'OpenID'] }, { title: '身分來源', items: ['LDAP', 'Database', 'JWT', 'RADIUS'] }], right: ['應用程式 A', '應用程式 B', '應用程式 C'].map((l) => ({ label: l, icon: 'FaDesktop' })) });
    s = pg('扇出型', '一個來源分送多個終點');
    D.net(s, { strip: '一次推播，多路送達', center: { label: '訊息中心', icon: 'FaComments' }, left: [{ label: '應用程式', icon: 'FaCode', sub: '呼叫 API' }], right: ['Email', 'LINE', 'Teams'].map((l) => ({ label: l, icon: 'FaEnvelope' })) });
    s = pg('匯流型', '多個來源收斂成一份');
    D.net(s, { strip: '多個帳號系統，收斂成一份組織資料', center: { label: '組織庫', icon: 'FaDatabase' }, left: ['AD', 'HR 系統', 'Excel'].map((l) => ({ label: l, icon: 'FaServer' })), right: [{ label: '組織平台', icon: 'FaSitemap' }] });
    s = pg('雙向同步型', '兩端持續對齊');
    D.sync(s, { strip: '定期同步，不必兩邊維護', center: { label: '同步', icon: 'FaSyncAlt' }, left: [{ label: 'AD', icon: 'FaServer' }], right: [{ label: '組織平台', icon: 'FaSitemap' }] });
    s = pg('樞紐輻射型', '一個中心連接周邊');
    D.hub(s, { strip: '一個 API，連接所有應用', center: { label: 'API', icon: 'FaCode' }, spokes: ['組織', '入口', '應用', '資料'].map((l) => ({ label: l, icon: 'FaLink' })) });
  }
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
    s = pg('閘道型加標籤：關係寫在線上', '中心方塊可指定正面高度，讓線與方塊對得更整齊');
    D.net(s, { strip: '來源與目標的關係，直接寫在線上', centerH: 2.6, center: { label: 'API 閘道', sub: '統一入口', icon: 'FaLock' }, edgeL: '呼叫', left: [{ label: '使用者', icon: 'FaUser' }, { label: '合作夥伴', icon: 'FaUsers' }], edgeR: ['下單', '查庫存', '通知'], right: ['訂單服務', '庫存服務', '通知服務'].map((l) => ({ label: l, icon: 'FaServer' })) });
    s = pg('雙向與兩跳也能標：一線一個關係', '下一步：把需要解釋的箭頭，都改成直接標在線上');
    D.sync(s, { strip: '兩跳時，標籤只標左欄到中間層這一段', colW: 3.6, colWR: 3.6, midW: 3.2, center: { label: '同步', icon: 'FaSyncAlt' }, mid: [{ label: '閘道', sub: '轉換格式' }], edgeL: '讀取', left: [{ label: 'AD', icon: 'FaServer' }, { label: 'HR 系統', icon: 'FaDatabase' }], edgeR: '對齊', right: [{ label: '組織平台', icon: 'FaSitemap' }] });
  }
  {
    const NOTE = '這是範例頁，用來示範這個圖解類型的外觀與用法。實際製作時，請把這一段換成該頁的講者備忘稿：先講一句這頁的重點，再用白話解釋畫面上的關係或數字，必要時舉一個比喻，最後帶出下一頁的主題。備忘稿一律每頁都要寫，字數落在二百到三百字之間，約一分鐘的口說時間，並且與頁面底部的小字保持一致，方便閱讀與對照，也避免遺漏重要的說明內容。這樣的備忘稿也能讓別人代為報告時，清楚知道每一頁要傳達什麼、該強調哪個數字，以及要如何自然地銜接前後頁。';
    const pg = (t, l) => V.page(t, l, { icon: 'FaLayerGroup', accent: 'core', notes: NOTE });
    s = pg('文氏圖', '三個條件的交集');
    D.venn(s, { strip: '三者交集，才是理想客戶', sets: [{ label: '有預算' }, { label: '有需求' }, { label: '有決策權' }], center: '理想客戶', notes: [{ label: '有預算', sub: '今年已編列' }, { label: '有需求', sub: '現有系統不敷使用' }, { label: '有決策權', sub: '可在本季簽核' }] });
    s = pg('蜂巢型', '五項能力彼此相鄰');
    D.honeycomb(s, { strip: '五項能力，缺一不可', cells: [{ label: '搜尋', sub: '找候選', icon: 'FaSearch' }, { label: '找字', sub: '單份定位', icon: 'FaFilter' }, { label: '細讀', sub: '讀到該段', icon: 'FaBookOpen' }, { label: '筆記', sub: '濃縮重點', icon: 'FaClipboardList' }, { label: '引用', sub: '附出處', icon: 'FaQuoteRight' }] });
    s = pg('心智圖', '一個主題，多條分支');
    D.mindmap(s, { strip: '四個面向，一次看完', center: '導入成效', branches: [{ label: '效率', kids: ['查詢更快', '少跳系統'] }, { label: '品質', kids: ['答案有出處', '錯誤變少'] }, { label: '成本', kids: ['用量 2.6 倍', '可分流'] }, { label: '風險', kids: ['權限保留', '人工把關'] }] });
  }
  {
    const NOTE = '這是範例頁，用來示範這個圖解類型的外觀與用法。實際製作時，請把這一段換成該頁的講者備忘稿：先講一句這頁的重點，再用白話解釋畫面上的關係或數字，必要時補一個生活中的比喻，最後用一句話帶到下一頁。字數落在二百到三百字之間，約一分鐘的口說時間，並且與頁面底部的小字保持一致，方便閱讀與對時間，也避免遺漏重要的說明內容。這樣的備忘稿也能讓別人代為報告時，清楚知道每一頁要傳達什麼、該強調哪個數字，以及要如何自然地銜接。';
    const pg = (t, l) => V.page(t, l, { icon: 'FaProjectDiagram', accent: 'core', notes: NOTE });
    s = pg('分支與合流', '一個請求分兩路處理，再合併');
    D.graph(s, { nodes: [{ id: 'q', label: '收到問題', solid: true }, { id: 'a', label: '簡單題', sub: '傳統搜尋' }, { id: 'b', label: '複雜題', sub: '多輪查證' }, { id: 'r', label: '產生答案', accent: 'result' }], edges: [{ from: 'q', to: 'a', label: '判斷' }, { from: 'q', to: 'b' }, { from: 'a', to: 'r' }, { from: 'b', to: 'r' }], strip: '分流後再合併，簡單題不必花深查的成本' });
    s = pg('含迴圈與跨層連線', '查不夠就回頭再查；也能直接略過中間步驟');
    D.graph(s, { nodes: [{ id: '1', label: '提問' }, { id: '2', label: '搜尋' }, { id: '3', label: '判斷夠不夠', accent: 'contrast' }, { id: '4', label: '作答', accent: 'result' }], edges: [{ from: '1', to: '2' }, { from: '2', to: '3' }, { from: '3', to: '2', label: '不夠', dash: true }, { from: '3', to: '4', label: '夠了' }, { from: '1', to: '4', label: '已知答案', dash: true }] });
    s = pg('由上到下的架構', '三層服務，彼此呼叫');
    D.graph(s, { dir: 'TB', nodes: [{ id: 'u', label: '使用者' }, { id: 'g', label: '閘道', solid: true }, { id: 's1', label: '搜尋服務' }, { id: 's2', label: '模型服務' }, { id: 'd', label: '文件庫', accent: 'result' }], edges: [{ from: 'u', to: 'g' }, { from: 'g', to: 's1', label: '查文件' }, { from: 'g', to: 's2', label: '產生答案' }, { from: 's1', to: 'd' }, { from: 's2', to: 'd', dash: true }] });
    s = pg('較大的圖：9 個節點', '部署流程與回滾');
    D.graph(s, { nodes: ['提交', '建置', '單元測試', '部署測試', '人工驗收', '上線', '監控', '回滾', '通知'].map((l, i) => ({ id: 'n' + i, label: l, accent: i === 5 ? 'result' : i === 7 ? 'risk' : 'core' })), edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7, '異常'], [7, 5, '重新上線'], [6, 8], [4, 8]].map(([a, b, l]) => ({ from: 'n' + a, to: 'n' + b, label: l })) });
  }
  {
    const NOTE = '這是範例頁，用來示範這個圖解類型的外觀與用法。實際製作時，請把這一段換成該頁的講者備忘稿：先講一句這頁的重點，再用白話解釋畫面上的關係或數字，必要時補一個生活中的比喻，最後用一句話帶到下一頁。字數落在二百到三百字之間，約一分鐘的口說時間，並且與頁面底部的小字保持一致，方便閱讀與對時間，也避免遺漏重要的說明內容。這樣的備忘稿也能讓別人代為報告時，清楚知道每一頁要傳達什麼、該強調哪個數字，以及要如何自然地銜接。';
    const pg = (t, l, icon) => V.page(t, l, { icon: icon || 'FaLayerGroup', accent: 'core', notes: NOTE });
    s = pg('需求對到哪些功能', '三個功能各自服務多個需求', 'FaLink');
    D.matching(s, { leftTitle: '使用者需求', rightTitle: '系統功能', left: [{ label: '快速找到答案' }, { label: '答案要可信' }, { label: '少打字' }], right: [{ label: '語意搜尋' }, { label: '引用出處' }, { label: '自動補全' }], links: [[0, 0], [0, 2], [1, 1], [1, 0], [2, 2]], strip: '語意搜尋同時服務兩項需求' });
  }
  {
    const NOTE = '這是範例頁，用來示範這個圖解類型的外觀與用法。實際製作時，請把這一段換成該頁的講者備忘稿：先講一句這頁的重點，再用白話解釋畫面上的關係或數字，必要時舉一個比喻，最後帶出下一頁的主題。備忘稿一律每頁都要寫，字數落在二百到三百字之間，約一分鐘的口說時間，並且與頁面底部的小字保持一致，方便閱讀與對照，也避免遺漏重要的說明內容。這樣的備忘稿也能讓別人代為報告時，清楚知道每一頁要傳達什麼、該強調哪個數字，以及要如何自然地銜接前後頁。';
    const pg = (t, l) => V.page(t, l, { icon: 'FaLayerGroup', accent: 'core', notes: NOTE });
    s = pg('用途：生態系', '平台與六類夥伴'); D.hub(s,{strip:'平台靠六類夥伴共同成長',center:{label:'平台',icon:'FaLayerGroup'},spokes:['開發者','顧客','供應商','通路','社群','投資人'].map(l=>({label:l,icon:'FaLink'}))});
    s = pg('用途：依賴關係', '改一個，影響哪些'); D.graph(s,{dir:'TB',nodes:[{id:'o',label:'訂單服務',solid:true},{id:'a',label:'登入服務'},{id:'p',label:'付款服務'},{id:'n',label:'通知服務'},{id:'d',label:'資料庫',accent:'result'}],edges:[{from:'o',to:'a',label:'驗證'},{from:'o',to:'p',label:'付款'},{from:'o',to:'n'},{from:'a',to:'d'},{from:'p',to:'d'}]});
  }
  V.closing({ sub: 'Q&A' });
  await V.save('example_network.pptx');
})();

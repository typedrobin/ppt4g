// 流程與循環範例：流程、泳道、決策、狀態、資料流、時序、循環與飛輪，以及常見流程用途寫法。執行：node example_flow.js
const V = require('./ppt4g.js'), D = require('./diagrams.js');
(async () => {
  V.create({ title: '流程與循環範例' });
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
    s = pg('流程：3 步用大卡片', '步驟少時，每一步講透'); D.process(s, { steps: S3, strip: '3 步以內：卡片（auto）' });
    s = pg('流程：5 步用箭頭條', '步驟中等時，一眼看出方向'); D.process(s, { steps: S5, strip: '4–5 步：chevron（auto）' });
    s = pg('流程：7 步排成兩列', '步驟多時，蛇形折返'); D.process(s, { steps: S7, strip: '6–8 步：snake（auto）' });
    s = pg('流程：垂直清單', '每步有說明時，直式更好讀'); D.process(s, { steps: S5.slice(0, 4), variant: 'vertical' });
    s = pg('流程：可重複的迴圈', '做完再回到第一步'); D.process(s, { steps: S3, variant: 'loop', loopLabel: '每季重來一次', strip: 'loop：橫列加回頭箭頭' });
  }
  {
    const NOTE = '這是範例頁，用來示範這個圖解類型的外觀與用法。實際製作時，請把這一段換成該頁的講者備忘稿：先講一句這頁的重點，再用白話解釋畫面上的關係或數字，必要時舉一個比喻，最後帶出下一頁的主題。備忘稿一律每頁都要寫，字數落在二百到三百字之間，約一分鐘的口說時間，並且與頁面底部的小字保持一致，方便閱讀與對照，也避免遺漏重要的說明內容。這樣的備忘稿也能讓別人代為報告時，清楚知道每一頁要傳達什麼、該強調哪個數字，以及要如何自然地銜接前後頁。';
    const pg = (t, l) => V.page(t, l, { icon: 'FaLayerGroup', accent: 'core', notes: NOTE });
    s = pg('泳道圖', '不同角色在各步驟的分工');
    D.swimlane(s, { strip: '申請到核准，跨三個角色', lanes: [{ label: '申請人', icon: 'FaUser' }, { label: '主管', icon: 'FaUserShield' }, { label: '系統', icon: 'FaServer' }], steps: [{ lane: 0, label: '提出申請' }, { lane: 1, label: '審核' }, { lane: 2, label: '自動開通' }, { lane: 0, label: '收到通知', solid: true }] });
    s = pg('決策分支', '依條件走不同路');
    D.decision(s, { strip: '先判斷難度，再決定做法', question: '問題需要跨文件推理嗎？', branches: [{ tag: '是', label: '深度查證', sub: '多輪搜尋與細讀', icon: 'FaSearch' }, { tag: '否', label: '快速回答', sub: '單次搜尋即可', icon: 'FaBolt' }] });
    s = pg('混亂到有序', '整理前後的差別');
    D.transform(s, { strip: '把散落的資料，變成一致的組織', before: { title: '整理前', items: ['Excel 名單', 'AD 帳號', '紙本表單', 'HR 系統', 'Email 群組'] }, after: { title: '整理後', items: ['統一組織樹', '單一帳號', '自動同步', '一份名單'] } });
    s = pg('飛輪型', '環環相扣、越轉越快');
    D.flywheel(s, { strip: '每一圈都讓下一圈更容易', center: '成長飛輪', steps: [{ label: '更多使用者', icon: 'FaUsers' }, { label: '更多內容', icon: 'FaFileAlt' }, { label: '更好體驗', icon: 'FaHeart' }, { label: '口碑擴散', icon: 'FaRocket' }] });
  }
  {
    const NOTE = '這是範例頁，用來示範這個圖解類型的外觀與用法。實際製作時，請把這一段換成該頁的講者備忘稿：先講一句這頁的重點，再用白話解釋畫面上的關係或數字，必要時補一個生活中的比喻，最後用一句話帶到下一頁。字數落在二百到三百字之間，約一分鐘的口說時間，並且與頁面底部的小字保持一致，方便閱讀與對時間，也避免遺漏重要的說明內容。這樣的備忘稿也能讓別人代為報告時，清楚知道每一頁要傳達什麼、該強調哪個數字，以及要如何自然地銜接。';
    const pg = (t, l) => V.page(t, l, { icon: 'FaLayerGroup', accent: 'core', notes: NOTE });
    s = pg('時序圖', '一次請求經過哪些系統');
    D.sequence(s, { actors: ['使用者', '前端', '後端', '資料庫'], messages: [{ from: 0, to: 1, label: '送出問題' }, { from: 1, to: 2, label: '呼叫 API' }, { from: 2, to: 3, label: '查詢文件' }, { from: 3, to: 2, label: '回傳結果', back: true }, { from: 2, to: 1, label: '產生答案', back: true }, { from: 1, to: 0, label: '顯示並附出處', back: true }] });
    s = pg('狀態機', '一張工單有哪些狀態、怎麼轉換');
    D.state(s, { nodes: [{ id: 's', kind: 'start' }, { id: 'new', label: '新建' }, { id: 'doing', label: '處理中', solid: true }, { id: 'wait', label: '等待客戶' }, { id: 'done', label: '已結案', accent: 'result' }, { id: 'e', kind: 'end' }], edges: [{ from: 's', to: 'new' }, { from: 'new', to: 'doing', label: '指派' }, { from: 'doing', to: 'wait', label: '需補充' }, { from: 'wait', to: 'doing', label: '已回覆' }, { from: 'doing', to: 'done', label: '解決' }, { from: 'done', to: 'e' }], layout: [['s', 'new', 'doing'], ['e', 'done', 'wait']] });
    s = pg('資料流圖', '資料從哪來、被誰處理、存到哪');
    D.dataflow(s, { nodes: [{ id: 'u', label: '使用者', kind: 'ext' }, { id: 'p1', label: '檢索', kind: 'proc' }, { id: 'p2', label: '生成答案', kind: 'proc' }, { id: 'db', label: '文件庫', kind: 'store' }, { id: 'lg', label: '對話紀錄', kind: 'store' }], edges: [{ from: 'u', to: 'p1', label: '問題' }, { from: 'p1', to: 'db', label: '查詢' }, { from: 'p1', to: 'p2', label: '證據' }, { from: 'p2', to: 'u', label: '答案' }, { from: 'p2', to: 'lg', label: '存檔' }], layout: [['u'], ['p1', 'p2'], ['db', 'lg']] });
  }
  {
    const NOTE = '這是範例頁，用來示範這個圖解類型的外觀與用法。實際製作時，請把這一段換成該頁的講者備忘稿：先講一句這頁的重點，再用白話解釋畫面上的關係或數字，必要時舉一個比喻，最後帶出下一頁的主題。備忘稿一律每頁都要寫，字數落在二百到三百字之間，約一分鐘的口說時間，並且與頁面底部的小字保持一致，方便閱讀與對照，也避免遺漏重要的說明內容。這樣的備忘稿也能讓別人代為報告時，清楚知道每一頁要傳達什麼、該強調哪個數字，以及要如何自然地銜接前後頁。';
    const pg = (t, l) => V.page(t, l, { icon: 'FaLayerGroup', accent: 'core', notes: NOTE });
    s = pg('循環型', '週期性流程');
    D.cycle(s, { center: '持續優化', steps: ['盤點', '導入', '推廣', '檢討'].map((l) => ({ label: l })) });
  }
  {
    const NOTE = '這是範例頁，用來示範這個圖解類型的外觀與用法。實際製作時，請把這一段換成該頁的講者備忘稿：先講一句這頁的重點，再用白話解釋畫面上的關係或數字，必要時舉一個比喻，最後帶出下一頁的主題。備忘稿一律每頁都要寫，字數落在二百到三百字之間，約一分鐘的口說時間，並且與頁面底部的小字保持一致，方便閱讀與對照，也避免遺漏重要的說明內容。這樣的備忘稿也能讓別人代為報告時，清楚知道每一頁要傳達什麼、該強調哪個數字，以及要如何自然地銜接前後頁。';
    const pg = (t, l) => V.page(t, l, { icon: 'FaLayerGroup', accent: 'core', notes: NOTE });
    s = pg('用途：輸入、處理、輸出', '三段一眼看完'); D.net(s,{strip:'三種資料進來，兩個步驟處理，三份結果出去',center:{label:'訂單處理',sub:'檢查、配貨、出貨',icon:'FaCogs'},left:['訂單資料','庫存資料','客戶資料'].map(l=>({label:l,icon:'FaDatabase'})),right:['出貨單','發票','通知信'].map(l=>({label:l,icon:'FaFileAlt'})),leftTitle:'輸入',rightTitle:'輸出'});
    s = pg('用途：審批流程', '跨角色的簽核路徑'); D.swimlane(s,{strip:'超過一萬元，要多一道財務簽核',lanes:[{label:'申請人',icon:'FaUser'},{label:'主管',icon:'FaUserShield'},{label:'財務',icon:'FaCoins'},{label:'系統',icon:'FaServer'}],steps:[{lane:0,label:'提出申請'},{lane:1,label:'主管簽核'},{lane:2,label:'財務簽核'},{lane:3,label:'自動撥款',solid:true}]});
    s = pg('用途：平行處理', '三項審查同時進行'); D.graph(s,{strip:'三條線同時跑，全部通過才合併',nodes:[{id:'s',label:'提交文件',solid:true},{id:'a',label:'法務審查'},{id:'b',label:'資安審查'},{id:'c',label:'財務審查'},{id:'m',label:'彙整結果',accent:'result'}],edges:[{from:'s',to:'a'},{from:'s',to:'b'},{from:'s',to:'c'},{from:'a',to:'m'},{from:'b',to:'m'},{from:'c',to:'m'}]});
    s = pg('用途：三步循環', '週而復始'); D.cycle(s,{center:'持續精進',steps:['學習','實作','回顧'].map(l=>({label:l}))});
    s = pg('用途：PDCA 循環', '四步持續改善'); D.cycle(s,{center:'PDCA',steps:['計畫 Plan','執行 Do','檢查 Check','行動 Act'].map(l=>({label:l}))});
    s = pg('用途：五步循環', '五個階段'); D.cycle(s,{center:'產品週期',steps:['探索','定義','設計','開發','上線'].map(l=>({label:l}))});
    s = pg('用途：五個為什麼', '追到根本原因'); D.process(s,{variant:'vertical',steps:[{label:'問題：網站當機'},{label:'為什麼 1：伺服器過載'},{label:'為什麼 2：流量暴增'},{label:'為什麼 3：活動沒通知'},{label:'根因：活動沒有會審流程'}]});
  }
  V.closing({ sub: 'Q&A' });
  await V.save('example_flow.pptx');
})();

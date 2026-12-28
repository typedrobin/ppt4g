// 時間與規劃範例：時間軸、路線圖、甘特、階梯、趨勢曲線、旅程，以及演進與推演寫法。執行：node example_timeline.js
const V = require('./ppt4g.js'), D = require('./diagrams.js');
(async () => {
  V.create({ title: '時間與規劃範例' });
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
    s = pg('垂直時間軸：左右交錯', '事件多、說明長時'); D.timelineV(s, { items: M });
    s = pg('垂直時間軸：靠左', '像進度清單'); D.timelineV(s, { items: M, variant: 'left' });
  }
  {
    const NOTE = '這是範例頁，用來示範這個圖解類型的外觀與用法。實際製作時，請把這一段換成該頁的講者備忘稿：先講一句這頁的重點，再用白話解釋畫面上的關係或數字，必要時舉一個比喻，最後帶出下一頁的主題。備忘稿一律每頁都要寫，字數落在二百到三百字之間，約一分鐘的口說時間，並且與頁面底部的小字保持一致，方便閱讀與對照，也避免遺漏重要的說明內容。這樣的備忘稿也能讓別人代為報告時，清楚知道每一頁要傳達什麼、該強調哪個數字，以及要如何自然地銜接前後頁。';
    const pg = (t, l) => V.page(t, l, { icon: 'FaLayerGroup', accent: 'core', notes: NOTE });
    s = pg('路線圖', '多條軌道、跨季度');
    D.roadmap(s, { strip: '三季完成全面導入', phases: ['Q1', 'Q2', 'Q3', 'Q4'], tracks: [{ label: '平台', bars: [{ from: 0, to: 1, label: '建置' }, { from: 2, to: 3, label: '擴充' }] }, { label: '人員', bars: [{ from: 1, to: 2, label: '教育訓練' }] }, { label: '成效', bars: [{ from: 3, to: 3, label: '驗收' }] }] });
    s = pg('跨越鴻溝', '從現況到目標');
    D.bridge(s, { strip: '三步跨過去', from: { label: '現況', sub: '人工查找' }, to: { label: '目標', sub: 'AI 協助' }, steps: ['選試點', '設分流', '追蹤成效'] });
  }
  {
    const NOTE = '這是範例頁，用來示範這個圖解類型的外觀與用法。實際製作時，請把這一段換成該頁的講者備忘稿：先講一句這頁的重點，再用白話解釋畫面上的關係或數字，必要時補一個生活中的比喻，最後用一句話帶到下一頁。字數落在二百到三百字之間，約一分鐘的口說時間，並且與頁面底部的小字保持一致，方便閱讀與對時間，也避免遺漏重要的說明內容。這樣的備忘稿也能讓別人代為報告時，清楚知道每一頁要傳達什麼、該強調哪個數字，以及要如何自然地銜接。';
    const pg = (t, l) => V.page(t, l, { icon: 'FaLayerGroup', accent: 'core', notes: NOTE });
    s = pg('甘特圖', '誰在哪段時間做什麼，進度到哪');
    D.gantt(s, { periods: ['1月', '2月', '3月', '4月', '5月', '6月'], tasks: [{ label: '需求訪談', from: 0, to: 1.5, done: 1 }, { label: '系統設計', from: 1, to: 3, done: 0.8 }, { label: '開發', from: 2.5, to: 5, done: 0.3, accent: 'contrast' }, { label: '上線', from: 5, to: 6, accent: 'result' }], milestones: [{ at: 3, label: '設計定稿' }, { at: 5.9, label: '上線' }], today: 3.4, strip: '開發已過三成，仍在期限內' });
  }
  {
    const NOTE = '這是範例頁，用來示範這個圖解類型的外觀與用法。實際製作時，請把這一段換成該頁的講者備忘稿：先講一句這頁的重點，再用白話解釋畫面上的關係或數字，必要時舉一個比喻，最後帶出下一頁的主題。備忘稿一律每頁都要寫，字數落在二百到三百字之間，約一分鐘的口說時間，並且與頁面底部的小字保持一致，方便閱讀與對照，也避免遺漏重要的說明內容。這樣的備忘稿也能讓別人代為報告時，清楚知道每一頁要傳達什麼、該強調哪個數字，以及要如何自然地銜接前後頁。';
    const pg = (t, l) => V.page(t, l, { icon: 'FaLayerGroup', accent: 'core', notes: NOTE });
    s = pg('階梯型', '分階段升級');
    D.stairs(s, { strip: '逐步擴大', steps: [{ label: '盤點' }, { label: '試點' }, { label: '推廣' }] });
    s = pg('使用者旅程型', '一個人經過哪些步驟');
    D.journey(s, { stages: [{ label: '步驟 1', pain: '痛點', fix: '解法' }, { label: '步驟 2', pain: '痛點', fix: '解法' }, { label: '步驟 3', pain: '痛點', fix: '解法' }] });
  }
  {
    const NOTE = '這是範例頁，用來示範這個圖解類型的外觀與用法。實際製作時，請把這一段換成該頁的講者備忘稿：先講一句這頁的重點，再用白話解釋畫面上的關係或數字，必要時補一個生活中的比喻，最後用一句話帶到下一頁。字數落在二百到三百字之間，約一分鐘的口說時間，並且與頁面底部的小字保持一致，方便閱讀與對時間，也避免遺漏重要的說明內容。這樣的備忘稿也能讓別人代為報告時，清楚知道每一頁要傳達什麼、該強調哪個數字，以及要如何自然地銜接。';
    const pg = (t, l, icon) => V.page(t, l, { icon: icon || 'FaLayerGroup', accent: 'core', notes: NOTE });
    s = pg('導入分三個階段', '前兩季慢，第三季才爆發', 'FaChartLine');
    D.curve(s, { kind: 's', xLabel: '時間', yLabel: '採用人數', stages: [{ label: '試辦', sub: '10 人', from: 0, to: 0.3 }, { label: '擴散', sub: '部門', from: 0.3, to: 0.7 }, { label: '普及', sub: '全公司', from: 0.7, to: 1 }], marks: [{ at: 0.18, label: '第一批種子用戶' }, { at: 0.58, label: '轉折點' }] });
  }
  {
    const NOTE = '這是範例頁，用來示範這個圖解類型的外觀與用法。實際製作時，請把這一段換成該頁的講者備忘稿：先講一句這頁的重點，再用白話解釋畫面上的關係或數字，必要時舉一個比喻，最後帶出下一頁的主題。備忘稿一律每頁都要寫，字數落在二百到三百字之間，約一分鐘的口說時間，並且與頁面底部的小字保持一致，方便閱讀與對照，也避免遺漏重要的說明內容。這樣的備忘稿也能讓別人代為報告時，清楚知道每一頁要傳達什麼、該強調哪個數字，以及要如何自然地銜接前後頁。';
    const pg = (t, l) => V.page(t, l, { icon: 'FaLayerGroup', accent: 'core', notes: NOTE });
    s = pg('用途：演進歷程', '每一代解決上一代的問題'); D.stairs(s,{strip:'從人工到自動，每一階都在補前一階的缺口',steps:[{label:'人工整理',sub:'靠經驗'},{label:'關鍵字搜尋',sub:'找得到但不準'},{label:'語意搜尋',sub:'懂意思'},{label:'代理式',sub:'自己查證'}]});
    s = pg('用途：未來推演', '三年路線'); D.roadmap(s,{phases:['今年','明年','後年'],tracks:[{label:'產品',bars:[{from:0,to:1,label:'核心功能'},{from:2,to:2,label:'海外版'}]},{label:'平台',bars:[{from:1,to:2,label:'開放 API'}]},{label:'組織',bars:[{from:0,to:0,label:'補人'},{from:1,to:2,label:'設區域據點'}]}]});
    s = pg('三個地平線', '現在、成長、未來同時佈局'); D.horizons(s,{xLabel:'時間',yLabel:'貢獻',horizons:[{label:'地平線 1：現有業務',sub:'守住並榨出效率'},{label:'地平線 2：成長業務',sub:'放大已驗證的新模式'},{label:'地平線 3：未來機會',sub:'小額試探新方向'}]});
  }
  V.closing({ sub: 'Q&A' });
  await V.save('example_timeline.pptx');
})();

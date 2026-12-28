// 數據與指標範例：指標牆、瀑布、雷達、啞鈴、桑基、佔比、矩形樹狀。執行：node example_data.js
const V = require('./ppt4g.js'), D = require('./diagrams.js');
(async () => {
  V.create({ title: '數據與指標範例' });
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
    s = pg('指標牆：6 格', '五到六個數字一次看完'); D.kpi(s, { tiles: K });
    s = pg('指標牆：列表', '有先後或排名時'); D.kpi(s, { tiles: K.slice(0, 4), variant: 'list' });
  }
  {
    const NOTE = '這是範例頁，用來示範這個圖解類型的外觀與用法。實際製作時，請把這一段換成該頁的講者備忘稿：先講一句這頁的重點，再用白話解釋畫面上的關係或數字，必要時舉一個比喻，最後帶出下一頁的主題。備忘稿一律每頁都要寫，字數落在二百到三百字之間，約一分鐘的口說時間，並且與頁面底部的小字保持一致，方便閱讀與對照，也避免遺漏重要的說明內容。這樣的備忘稿也能讓別人代為報告時，清楚知道每一頁要傳達什麼、該強調哪個數字，以及要如何自然地銜接前後頁。';
    const pg = (t, l) => V.page(t, l, { icon: 'FaLayerGroup', accent: 'core', notes: NOTE });
    s = pg('指標牆', '關鍵數字一眼看完');
    D.kpi(s, { strip: '三項指標同步提升', tiles: [{ num: '49.6%', label: '第一名命中率', delta: '▲ 21.8 pt', icon: 'FaBullseye' }, { num: '0.96', label: '事實正確度', delta: '▲ 13%', icon: 'FaCheckCircle' }, { num: '92%', label: '財報答對率', delta: '▲ 68 pt', icon: 'FaChartLine' }] });
  }
  {
    const NOTE = '這是範例頁，用來示範這個圖解類型的外觀與用法。實際製作時，請把這一段換成該頁的講者備忘稿：先講一句這頁的重點，再用白話解釋畫面上的關係或數字，必要時補一個生活中的比喻，最後用一句話帶到下一頁。字數落在二百到三百字之間，約一分鐘的口說時間，並且與頁面底部的小字保持一致，方便閱讀與對時間，也避免遺漏重要的說明內容。這樣的備忘稿也能讓別人代為報告時，清楚知道每一頁要傳達什麼、該強調哪個數字，以及要如何自然地銜接。';
    const pg = (t, l) => V.page(t, l, { icon: 'FaLayerGroup', accent: 'core', notes: NOTE });
    s = pg('瀑布圖', '從起點到終點，每一項加了多少');
    D.waterfall(s, { items: [{ label: '去年營收', value: 100, total: true }, { label: '新客戶', value: 35 }, { label: '加購', value: 20 }, { label: '流失', value: -25 }, { label: '降價', value: -10 }, { label: '今年營收', value: 120, total: true }], unit: '', strip: '新客戶與加購抵過流失，淨成長 20' });
    s = pg('雷達圖', '三個方案在五個面向的表現');
    D.radar(s, { axes: ['成本', '速度', '準確', '易用', '安全'], series: [{ name: '現況', values: [3, 2, 3, 4, 3] }, { name: '新方案', values: [2, 4, 5, 4, 4] }], max: 5, notes: [{ head: '準確最明顯', body: '3 升到 5' }, { head: '成本變高', body: '3 降到 2' }] });
  }
  {
    const NOTE = '這是範例頁，用來示範這個圖解類型的外觀與用法。實際製作時，請把這一段換成該頁的講者備忘稿：先講一句這頁的重點，再用白話解釋畫面上的關係或數字，必要時補一個生活中的比喻，最後用一句話帶到下一頁。字數落在二百到三百字之間，約一分鐘的口說時間，並且與頁面底部的小字保持一致，方便閱讀與對時間，也避免遺漏重要的說明內容。這樣的備忘稿也能讓別人代為報告時，清楚知道每一頁要傳達什麼、該強調哪個數字，以及要如何自然地銜接。';
    const pg = (t, l, icon) => V.page(t, l, { icon: icon || 'FaLayerGroup', accent: 'core', notes: NOTE });
    s = pg('六項指標全面進步', '平均提升 18.4 點，經濟學最多', 'FaChartBar');
    D.dumbbell(s, { fromLabel: '傳統做法', toLabel: '本方法', unit: '', items: [{ label: '經濟學', from: 22.1, to: 55.1 }, { label: '機器人', from: 18.3, to: 52.0 }, { label: '心理學', from: 30.2, to: 55.8 }, { label: '生物', from: 28.6, to: 51.7 }, { label: '永續生活', from: 31.5, to: 50.1 }] });
    s = pg('客訴流向一眼看完', '機器人獨力解決 45%，真人補 30%', 'FaRoute');
    D.sankey(s, { unit: '件', columns: [[{ id: 'in', label: '客訴進線', accent: 'core' }], [{ id: 'bot', label: '機器人', accent: 'contrast' }, { id: 'agent', label: '真人客服', accent: 'core' }], [{ id: 'ok', label: '已解決', accent: 'result' }, { id: 'esc', label: '升級處理', accent: 'risk' }]], flows: [{ from: 'in', to: 'bot', value: 600 }, { from: 'in', to: 'agent', value: 400 }, { from: 'bot', to: 'ok', value: 450 }, { from: 'bot', to: 'esc', value: 150 }, { from: 'agent', to: 'ok', value: 300 }, { from: 'agent', to: 'esc', value: 100 }] });
    s = pg('七成營收來自兩項', '訂閱與加購合計佔 72%', 'FaChartPie');
    D.share(s, { center: '總營收\n100%', parts: [{ label: '訂閱', value: 48, sub: '月繳與年繳' }, { label: '加購', value: 24, sub: '進階功能' }, { label: '服務', value: 16, sub: '導入與教育' }, { label: '其他', value: 12 }] });
    s = pg('前三項佔 88% 營收，訂閱近半', '面積越大代表營收越高', 'FaChartPie');
    D.treemap(s, { items: [{ label: '訂閱', value: 48, sub: '月繳與年繳' }, { label: '加購', value: 24 }, { label: '服務', value: 16 }, { label: '其他', value: 7 }, { label: '授權', value: 5 }] });
    s = pg('同一組資料的長條版', '堆疊長條適合放在窄版面', 'FaChartPie');
    D.share(s, { variant: 'bar', parts: [{ label: '訂閱', value: 48, sub: '月繳與年繳' }, { label: '加購', value: 24, sub: '進階功能' }, { label: '服務', value: 16, sub: '導入與教育' }, { label: '其他', value: 12 }], strip: '前兩項已超過七成' });
    s = pg('續約率從 6 成升到 8 成', '象形圖：一個圖示代表一位客戶', 'FaUsers');
    D.pictogram(s, { icon: 'FaUser', unit: '位', rows: [{ label: '去年', value: 6, total: 10 }, { label: '今年', value: 8, total: 10, accent: 'result' }] });
    s = pg('三項指標，首次解決率仍在紅區', '儀表：指針是目前位置，色帶是門檻', 'FaTachometerAlt');
    D.gauge(s, { unit: '%', zones: [{ to: 60, accent: 'risk' }, { to: 85, accent: 'cost' }, { to: 100, accent: 'result' }], gauges: [{ label: '客戶滿意度', sub: '目標 85%', value: 82 }, { label: '準時交付率', sub: '目標 90%', value: 91 }, { label: '首次解決率', sub: '目標 80%', value: 55 }] });
    s = pg('甲專案完成 72%，乙專案只有 35%', '不給色帶時：達成的部分上色', 'FaTachometerAlt');
    D.gauge(s, { unit: '%', gauges: [{ label: '甲專案', sub: '預計下月底收尾', value: 72 }, { label: '乙專案', sub: '還在需求訪談', value: 35, accent: 'contrast' }] });
    s = pg('週五下午來電 95 通，週一中午只有 25 通', '熱力圖：顏色越深，來電越多', 'FaChartBar');
    D.heatmap(s, { rows: ['上午', '中午', '下午', '晚上'], cols: ['週一', '週二', '週三', '週四', '週五'], unit: '通', values: [[42, 38, 45, 50, 47], [25, 22, 28, 30, 35], [55, 48, 60, 88, 95], [18, 15, 20, 24, 30]] });
  }
  {
    const NOTE = '這是範例頁，用來示範原生圖表的面積圖與堆疊長條。實際製作時，請把這一段換成該頁的講者備忘稿：先講一句這頁的重點，再用白話解釋畫面上的趨勢或組成，必要時補一個生活中的比喻，最後用一句話帶到下一頁。字數落在二百到三百字之間，約一分鐘的口說時間，並且與頁面底部的小字保持一致，方便閱讀與對照，也避免遺漏重要的說明內容。這樣的備忘稿也能讓別人代為報告時，清楚知道每一頁要傳達什麼、該強調哪個數字，以及要如何自然地銜接前後頁。';
    const pg = (t, l) => V.page(t, l, { icon: 'FaChartBar', accent: 'core', notes: NOTE });
    const L = ['2023', '2024', '2025', '2026'];
    const mk = () => [{ name: '產品 A', labels: L.slice(), values: [120, 180, 240, 330] }, { name: '產品 B', labels: L.slice(), values: [100, 110, 150, 160] }, { name: '產品 C', labels: L.slice(), values: [90, 100, 120, 140] }];
    s = pg('三條產品線都在成長', '面積圖：半透明疊放，看各自的起伏');
    V.chart(s, 'area', mk(), {});
    s = pg('總量三年翻了近一倍', '堆疊面積：總量與組成同時看');
    V.chart(s, 'area', mk(), { stacked: true });
    s = pg('產品 A 的貢獻逐年擴大', '堆疊長條：每年的組成與合計');
    V.chart(s, 'stacked', mk(), {});
    s = pg('產品 A 佔比從 39% 升到 52%', '100% 堆疊：只看比例，不看總量');
    V.chart(s, 'stacked', mk(), { percent: true });
    s = pg('營收三年成長 2.75 倍，毛利率升到 38%', '長條加折線：金額與比率單位不同，折線用右側次軸');
    V.chart(s, 'combo', [{ name: '營收（億）', labels: L.slice(), values: [120, 180, 240, 330] }, { name: '毛利率', labels: L.slice(), values: [32, 35, 34, 38], type: 'line' }], { w: 17.24, secondary: true, lineFormatCode: '0"%"' });
    s = pg('實際營收 2025 年起超過目標', '長條加折線：同單位時折線與長條共用同一個刻度');
    V.chart(s, 'combo', [{ name: '目標', labels: L.slice(), values: [100, 150, 200, 300] }, { name: '實際', labels: L.slice(), values: [120, 140, 230, 310], type: 'line' }], { w: 17.24 });
  }
  V.closing({ sub: 'Q&A' });
  await V.save('example_data.pptx');
})();

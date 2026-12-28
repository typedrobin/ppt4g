// 比較與評估範例：天秤、象限、SWOT、魚骨、比較矩陣、光譜、RACI、對話、五力、定位，以及常見管理框架寫法。執行：node example_compare.js
const V = require('./ppt4g.js'), D = require('./diagrams.js');
(async () => {
  V.create({ title: '比較與評估範例' });
  let s;
  {
    const NOTE = '這是範例頁，用來示範這個圖解類型的外觀與用法。實際製作時，請把這一段換成該頁的講者備忘稿：先講一句這頁的重點，再用白話解釋畫面上的關係或數字，必要時舉一個比喻，最後帶出下一頁的主題。備忘稿一律每頁都要寫，字數落在二百到三百字之間，約一分鐘的口說時間，並且與頁面底部的小字保持一致，方便閱讀與對照，也避免遺漏重要的說明內容。這樣的備忘稿也能讓別人代為報告時，清楚知道每一頁要傳達什麼、該強調哪個數字，以及要如何自然地銜接前後頁。';
    const pg = (t, l) => V.page(t, l, { icon: 'FaLayerGroup', accent: 'core', notes: NOTE });
    s = pg('天秤型', '取捨');
    D.balance(s, { strip: '長期成本是關鍵', left: { title: '自行開發', items: ['彈性高', '維運成本高'] }, right: { title: '採用平台', items: ['快速導入', '可擴充'] }, solidHeavy: true });
    s = pg('象限型', '優先順序');
    D.quadrant(s, { strip: '先做右上角', xLabel: '容易度 →', yLabel: '影響 ↑', cells: [{ title: '規劃後做' }, { title: '優先導入' }, { title: '暫緩' }, { title: '順手做' }], best: 1 });
  }
  {
    const NOTE = '這是範例頁，用來示範這個圖解類型的外觀與用法。實際製作時，請把這一段換成該頁的講者備忘稿：先講一句這頁的重點，再用白話解釋畫面上的關係或數字，必要時補一個生活中的比喻，最後用一句話帶到下一頁。字數落在二百到三百字之間，約一分鐘的口說時間，並且與頁面底部的小字保持一致，方便閱讀與對時間，也避免遺漏重要的說明內容。這樣的備忘稿也能讓別人代為報告時，清楚知道每一頁要傳達什麼、該強調哪個數字，以及要如何自然地銜接。';
    const pg = (t, l) => V.page(t, l, { icon: 'FaLayerGroup', accent: 'core', notes: NOTE });
    s = pg('SWOT', '優勢、劣勢、機會、威脅各三項');
    D.swot(s, { S: ['品牌信任度高', '客服團隊成熟', '資料完整'], W: ['系統老舊', '人力吃緊'], O: ['AI 工具成熟', '客戶要求自助'], T: ['新對手進場', '法規收緊'] });
    s = pg('魚骨圖', '把問題的原因分類找出來');
    D.fishbone(s, { effect: '客訴率上升', causes: [{ label: '人員', items: ['新人比例高', '訓練不足'] }, { label: '流程', items: ['轉單太多次', '沒有標準答案'] }, { label: '系統', items: ['查詢太慢', '資料不同步'] }, { label: '產品', items: ['說明不清', '改版太頻繁'] }] });
    s = pg('比較矩陣', '三個方案，逐項比誰符合需求');
    D.harvey(s, { options: ['方案 A', '方案 B', '方案 C'], criteria: [{ label: '成本', scores: [4, 2, 1] }, { label: '速度', scores: [2, 4, 3] }, { label: '準確度', scores: [1, 3, 4] }, { label: '易維護', scores: [3, 3, 2] }], best: 1 });
  }
  {
    const NOTE = '這是範例頁，用來示範這個圖解類型的外觀與用法。實際製作時，請把這一段換成該頁的講者備忘稿：先講一句這頁的重點，再用白話解釋畫面上的關係或數字，必要時補一個生活中的比喻，最後用一句話帶到下一頁。字數落在二百到三百字之間，約一分鐘的口說時間，並且與頁面底部的小字保持一致，方便閱讀與對時間，也避免遺漏重要的說明內容。這樣的備忘稿也能讓別人代為報告時，清楚知道每一頁要傳達什麼、該強調哪個數字，以及要如何自然地銜接。';
    const pg = (t, l, icon) => V.page(t, l, { icon: icon || 'FaLayerGroup', accent: 'core', notes: NOTE });
    s = pg('做法落在哪一段光譜', '從全人工到全自動，我們在中間偏右', 'FaSlidersH');
    D.spectrum(s, { left: '全人工', right: '全自動', points: [{ label: '人工審核', sub: '每筆都看', at: 0.06 }, { label: '規則比對', sub: '固定條件', at: 0.3, accent: 'contrast' }, { label: '模型建議', sub: '人最後確認', at: 0.62, solid: true }, { label: '自動放行', sub: '異常才通知', at: 0.9, accent: 'result' }], strip: '多數案件走「模型建議，人最後確認」' });
    s = pg('誰負責、誰核准一目了然', '每項工作只有一位核准者', 'FaUsers');
    D.raci(s, { roles: ['產品', '工程', '設計', '法務'], tasks: [{ label: '需求定稿', assign: ['A', 'C', 'C', 'I'] }, { label: '系統開發', assign: ['I', 'A', 'C', ''] }, { label: '介面設計', assign: ['C', 'C', 'R', ''] }, { label: '合約審查', assign: ['R', '', '', 'A'] }] });
    s = pg('一問一答看出差別', '加上出處後，答案才可驗證', 'FaComments');
    D.dialog(s, { turns: [{ who: 'user', text: '退貨期限是幾天？' }, { who: 'ai', text: '購買後 7 天內可申請退貨，詳見《退換貨政策》第 3 條。', note: '附上條文出處' }, { who: 'user', text: '已經拆封還能退嗎？' }, { who: 'ai', text: '商品未使用且包裝完整才可退；已使用需評估瑕疵。', note: '說明限制條件' }] });
    s = pg('兩股議價力壓縮 30% 利潤', '供應商與買方是最大的外力', 'FaCompress');
    D.forces(s, { center: '產業內競爭', top: '新進入者', bottom: '替代品', left: '供應商議價', right: '買方議價', sub: { center: '價格戰激烈', left: '少數大廠', right: '集中採購' } });
    s = pg('四個方案的定位', '成本最低的未必最準', 'FaBullseye');
    D.bubble(s, { xLabel: '導入成本', yLabel: '準確度', points: [{ label: '傳統搜尋', x: 0.12, y: 0.2, size: 0.4 }, { label: '微調模型', x: 0.82, y: 0.72, size: 0.8, accent: 'contrast' }, { label: '代理式做法', x: 0.45, y: 0.9, size: 0.6, accent: 'result', solid: true }, { label: '人工整理', x: 0.9, y: 0.12, size: 0.3, accent: 'risk' }] });
  }
  {
    const NOTE = '這是範例頁，用來示範這個圖解類型的外觀與用法。實際製作時，請把這一段換成該頁的講者備忘稿：先講一句這頁的重點，再用白話解釋畫面上的關係或數字，必要時舉一個比喻，最後帶出下一頁的主題。備忘稿一律每頁都要寫，字數落在二百到三百字之間，約一分鐘的口說時間，並且與頁面底部的小字保持一致，方便閱讀與對照，也避免遺漏重要的說明內容。這樣的備忘稿也能讓別人代為報告時，清楚知道每一頁要傳達什麼、該強調哪個數字，以及要如何自然地銜接前後頁。';
    const pg = (t, l) => V.page(t, l, { icon: 'FaLayerGroup', accent: 'core', notes: NOTE });
    s = pg('用途：利害關係人', '影響力與關注度'); D.bubble(s,{xLabel:'關注程度 →',yLabel:'影響力 ↑',points:[{label:'高層主管',x:0.85,y:0.85,size:0.5,accent:'result',solid:true},{label:'財務部',x:0.3,y:0.75,size:0.4},{label:'一般員工',x:0.75,y:0.25,size:0.5,accent:'contrast'},{label:'外部顧問',x:0.15,y:0.2,size:0.3,accent:'risk'}]});
    s = pg('用途：安索夫矩陣', '四種成長路徑'); D.quadrant(s,{xLabel:'產品 →',yLabel:'市場 ↑',cells:[{title:'市場開發',sub:'現有產品進新市場'},{title:'多角化',sub:'新產品進新市場'},{title:'市場滲透',sub:'現有產品、現有市場'},{title:'產品開發',sub:'新產品給現有市場'}],best:3});
    s = pg('用途：BCG 矩陣', '產品組合'); D.bubble(s,{xLabel:'相對市占 →',yLabel:'市場成長率 ↑',points:[{label:'明星產品',x:0.78,y:0.87,size:0.5,accent:'result',solid:true},{label:'問題產品',x:0.22,y:0.85,size:0.4,accent:'contrast'},{label:'金牛產品',x:0.8,y:0.1,size:0.5},{label:'瘦狗產品',x:0.2,y:0.15,size:0.3,accent:'risk'}]});
    s = pg('用途：平衡計分卡', '四個構面'); V.cards(s,[{head:'財務',body:'營收成長、毛利率',icon:'FaCoins',accent:'primary'},{head:'客戶',body:'滿意度、留存率',icon:'FaUsers',accent:'core'},{head:'內部流程',body:'交期、良率',icon:'FaCogs',accent:'contrast'},{head:'學習與成長',body:'培訓時數、離職率',icon:'FaGraduationCap',accent:'result'}],{cols:2});
    s = pg('用途：價值主張', '顧客側對應價值側'); V.compare(s,3.95,4.3,{head:'顧客側',body:'工作：快速出貨\n痛點：缺貨、延遲\n獲益：準時、省心',icon:'FaUser'},{head:'價值側',body:'產品：即時庫存\n止痛：缺貨預警\n增益：準時到貨',icon:'FaStar'});
    s = pg('用途：SWOT 策略', '優勢對應機會'); D.matching(s,{leftTitle:'優勢（內部）',rightTitle:'機會（外部）',left:[{label:'品牌信任度高'},{label:'客服團隊成熟'},{label:'資料完整'}],right:[{label:'AI 工具成熟'},{label:'客戶要求自助'},{label:'政府補助'}],links:[[0,1],[1,1],[2,0],[2,2]],strip:'三組優勢可以直接轉成機會'});
    s = pg('用途：KWL', '已知、想知、學到'); V.table(s,[['已知 Know','想知 Want','學到 Learned'],['搜尋要靠關鍵字','怎麼讓機器懂意思','語意搜尋'],['答案要有出處','怎麼避免亂編','引用機制'],['資料要更新','更新要多快','增量索引']],[5.74,5.74,5.76],3.95,[1.0,1.4,1.4,1.4],32);
  }
  V.closing({ sub: 'Q&A' });
  await V.save('example_compare.pptx');
})();

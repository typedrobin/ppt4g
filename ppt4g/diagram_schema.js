// 圖解參數的事前驗證。
// 每個圖解類型有一份「最小可用範例」EXAMPLES：它同時是
//   1) 結構樣板：範例裡出現的欄位都視為必填，型別（字串／數字／陣列／物件）必須一致；
//      陣列範例若放 N 個元素，代表至少要 N 個；元素的欄位依第一個元素檢查。
//   2) 可直接複製的規格區塊（輸出為 references/diagram_blocks.json）。
// 範例裡沒有的欄位（strip、variant、accent、icon、sub…）都是選填，不檢查。
// '*' 代表任何值（只檢查有給）；'*arr' 代表非空陣列（元素不限）。
// 驗證在 make.js 建置前執行，一次列出全部問題；結構正確但內部仍出錯時，make.js 會再包一層 try/catch 補上提示。

const T = (label, extra) => Object.assign({ label }, extra || {});

const EXAMPLES = {
  net: { left: [T('使用者'), T('合作夥伴')], center: T('API 閘道'), right: [T('訂單服務'), T('庫存服務')] },
  sync: { left: [T('總部系統')], center: T('同步引擎'), right: [T('分店系統')] },
  hub: { center: T('平台'), spokes: [T('資料'), T('模型'), T('應用'), T('治理')] },
  stack: { layers: [{ label: '應用層', items: ['客服', '行銷'] }, { label: '模型層', items: ['語言模型', '檢索'] }, { label: '資料層', items: ['文件庫', '知識圖譜'] }] },
  tree: { root: { label: '策略', children: [{ label: '產品' }, { label: '市場' }] } },
  pyramid: { levels: [T('願景'), T('策略'), T('執行')] },
  onion: { rings: ['外部環境', '組織', '團隊', '核心任務'] },
  anatomy: { title: '裝置', parts: [{ x: 0.1, y: 0.1, w: 0.5, h: 0.5, label: '主體' }], callouts: [{ label: '重點', part: 0 }] },
  journey: { stages: [{ label: '查詢', pain: '找不到', fix: '統一入口' }, { label: '申請', pain: '流程長', fix: '線上簽核' }] },
  stairs: { steps: [T('起步'), T('成長'), T('成熟')] },
  cycle: { steps: [T('規劃'), T('執行'), T('檢討')] },
  balance: { left: { title: '速度', items: ['上線快', '成本低'] }, right: { title: '品質', items: ['穩定', '可維護'] } },
  quadrant: { xLabel: '難度', yLabel: '效益', cells: [{ title: '優先做' }, { title: '排程做' }, { title: '順手做' }, { title: '先放下' }] },
  swimlane: { lanes: [T('業務'), T('工程')], steps: [{ lane: 0, label: '提出需求' }, { lane: 1, label: '評估開發' }, { lane: 0, label: '驗收' }] },
  venn: { sets: [T('技術'), T('商業')], center: '可行方案' },
  roadmap: { phases: ['Q1', 'Q2', 'Q3'], tracks: [{ label: '產品', bars: [{ from: 0, to: 1, label: '圖解類型' }] }] },
  flywheel: { steps: [T('內容'), T('流量'), T('收益')] },
  decision: { question: '需要即時回應嗎？', branches: [{ tag: '是', label: '串流' }, { tag: '否', label: '批次' }] },
  kpi: { tiles: [{ num: '80%', label: '效率提升' }, { num: '3 倍', label: '產出' }, { num: '-40%', label: '成本' }] },
  transform: { before: { title: '現況', items: ['各自為政', '重複作業'] }, after: { title: '目標', items: ['統一平台', '自動化'] } },
  mindmap: { center: '主題', branches: [{ label: '面向一', kids: ['要點'] }, { label: '面向二', kids: ['要點'] }] },
  honeycomb: { cells: [T('速度'), T('品質'), T('成本')] },
  bridge: { from: T('現況'), to: T('目標'), steps: ['盤點', '整合'] },
  process: { steps: [T('蒐集'), T('分析'), T('決策')] },
  timelineV: { items: [{ label: '2025', body: '啟動' }, { label: '2026', body: '擴大' }] },
  gantt: { periods: ['1月', '2月', '3月'], tasks: [{ label: '設計', from: 0, to: 1 }, { label: '開發', from: 1, to: 3 }] },
  org: { root: { name: '總監', title: 'CTO', children: [{ name: '經理', title: '工程' }] } },
  swot: { S: ['技術強'], W: ['人力少'], O: ['市場大'], T: ['競爭多'] },
  fishbone: { effect: '交期延誤', causes: [{ label: '人員', items: ['訓練不足'] }, { label: '流程', items: ['簽核太多'] }, { label: '工具', items: ['系統分散'] }, { label: '環境', items: ['需求變動'] }] },
  waterfall: { items: [{ label: '年初', value: 100, total: true }, { label: '新增', value: 30 }, { label: '流失', value: -20 }, { label: '年底', value: 110, total: true }] },
  radar: { axes: ['速度', '品質', '成本', '彈性', '安全'], series: [{ name: '方案 A', values: [3, 4, 2, 5, 4] }] },
  sequence: { actors: ['用戶', '前端', '後端'], messages: [{ from: 0, to: 1, label: '送出請求' }, { from: 1, to: 2, label: '呼叫 API' }, { from: 2, to: 0, label: '回傳結果', back: true }] },
  state: { nodes: [{ id: 'a', label: '草稿', kind: 'start' }, { id: 'b', label: '審核' }, { id: 'c', label: '完成', kind: 'end' }], edges: [{ from: 'a', to: 'b', label: '送審' }, { from: 'b', to: 'c', label: '通過' }], layout: [['a', 'b', 'c']] },
  dataflow: { nodes: [{ id: 'u', label: '使用者', kind: 'ext' }, { id: 'p', label: '處理', kind: 'proc' }, { id: 'd', label: '資料庫', kind: 'store' }], edges: [{ from: 'u', to: 'p', label: '請求' }, { from: 'p', to: 'd', label: '寫入' }], layout: [['u'], ['p'], ['d']] },
  harvey: { options: ['方案 A', '方案 B'], criteria: [{ label: '成本', scores: [3, 2] }, { label: '品質', scores: [2, 4] }] },
  graph: { nodes: [{ id: 'a', label: '輸入' }, { id: 'b', label: '處理' }, { id: 'c', label: '輸出' }], edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }] },
  spectrum: { left: '全人工', right: '全自動', points: [{ label: '現況', at: 0.2 }, { label: '目標', at: 0.8 }] },
  raci: { roles: ['產品', '工程'], tasks: [{ label: '需求定義', assign: ['A', 'C'] }, { label: '開發', assign: ['I', 'R'] }] },
  dialog: { turns: [{ who: 'user', text: '幫我整理會議紀錄' }, { who: 'ai', text: '好的，已整理出三個重點' }] },
  matching: { left: [T('痛點一'), T('痛點二')], right: [T('功能一'), T('功能二')], links: [[0, 0], [1, 1]] },
  dumbbell: { items: [{ label: '準確率', from: 60, to: 85 }, { label: '速度', from: 40, to: 70 }] },
  bubble: { xLabel: '難度', yLabel: '效益', points: [{ label: '專案 A', x: 0.3, y: 0.7, size: 0.5 }, { label: '專案 B', x: 0.7, y: 0.4, size: 0.3 }] },
  zoom: { levels: [{ label: '全貌', items: ['系統'] }, { label: '細節', items: ['模組 A', '模組 B'] }] },
  curve: { stages: [{ label: '導入', from: 0, to: 0.3 }, { label: '成長', from: 0.3, to: 0.7 }, { label: '成熟', from: 0.7, to: 1 }] },
  sankey: { columns: [[{ id: 'a', label: '訪客' }], [{ id: 'b', label: '註冊' }, { id: 'c', label: '流失' }]], flows: [{ from: 'a', to: 'b', value: 60 }, { from: 'a', to: 'c', value: 40 }] },
  share: { parts: [{ label: '產品 A', value: 50 }, { label: '產品 B', value: 30 }, { label: '產品 C', value: 20 }] },
  iceberg: { above: [T('營收成長')], below: [T('流程品質'), T('團隊信任')] },
  treemap: { items: [{ label: '產品 A', value: 50 }, { label: '產品 B', value: 30 }, { label: '產品 C', value: 20 }] },
  valuechain: { primary: [T('進料'), T('生產'), T('出貨')], support: [T('採購'), T('人資')] },
  forces: { center: '產業內競爭', top: '新進入者', bottom: '替代品', left: '供應商', right: '買方' },
  horizons: { horizons: [T('現有業務'), T('成長業務'), T('未來機會')] },
  pictogram: { icon: 'FaUser', rows: [{ label: '已完成', value: 7, total: 10 }] },
  gauge: { gauges: [{ label: '滿意度', value: 82 }] },
  heatmap: { rows: ['華北', '華南'], cols: ['Q1', 'Q2', 'Q3'], values: [[12, 30, 45], [20, 25, 60]] },
  matrix: { columns: [{ label: '傳統做法' }, { label: '本方法', highlight: true }], rows: [{ label: '運作模式', cells: ['單向線性', '動態迭代'] }, { label: '建置成本', cells: ['低', '低（沿用既有索引）'] }] },
};

const KINDS = Object.keys(EXAMPLES);
const kindOf = (v) => (Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v);
// 這些欄位只在部分元素出現（例如 waterfall 只有合計列有 total），巢狀檢查時不當必填
const OPTIONAL = new Set(['total', 'kind', 'back', 'sub', 'icon', 'accent', 'solid', 'tag', 'note', 'done', 'delta', 'cols', 'custom', 'deco']);
const NAME = { array: '陣列 [...]', object: '物件 {...}', string: '文字', number: '數字', boolean: '布林值' };

// 依樣板逐層檢查；回傳問題字串陣列（路徑從區塊欄位開始，例如 layers[0].items）
// 文件明訂有最少數量的欄位（路徑為「圖解類型.欄位」）；其他陣列只要求非空
let MIN = {};
const MINS = { quadrant: { cells: 4 }, venn: { sets: 2 }, flywheel: { steps: 3 }, honeycomb: { cells: 3 }, mindmap: { branches: 2 }, bridge: { steps: 2 }, zoom: { levels: 2 }, sankey: { columns: 2 }, sequence: { actors: 2 }, treemap: { items: 3 }, valuechain: { primary: 3, support: 2 }, horizons: { horizons: 3 }, heatmap: { rows: 2, cols: 2 }, matrix: { columns: 2, rows: 2 } };
function walk(tpl, val, path, out) {
  if (val === undefined || val === null) { out.push(`缺 ${path}`); return; }
  if (tpl === '*') return;
  if (tpl === '*arr') { if (!Array.isArray(val) || !val.length) out.push(`${path} 必須是非空陣列`); return; }
  const tk = kindOf(tpl), vk = kindOf(val);
  if (tk !== vk) { out.push(`${path} 型別不對：需要${NAME[tk] || tk}，收到${NAME[vk] || vk}`); return; }
  if (tk === 'array') {
    const min = MIN[path] || 1;
    if (val.length < min) out.push(`${path} 至少要 ${min} 個元素（收到 ${val.length} 個）`);
    val.forEach((el, i) => walk(tpl[0], el, `${path}[${i}]`, out));
  } else if (tk === 'object') {
    Object.keys(tpl).forEach((k) => { if (!OPTIONAL.has(k)) walk(tpl[k], val[k], `${path}.${k}`, out); });
  }
}

// 傳回該區塊的問題清單（空陣列＝結構符合）。b 是規格檔的 diagram 區塊（含 type、kind）。
function validate(b) {
  const tpl = EXAMPLES[b.kind];
  if (!tpl) return [];
  const out = [];
  MIN = MINS[b.kind] || {};
  Object.keys(tpl).forEach((k) => walk(tpl[k], b[k], k, out));
  if (!out.length) return out;
  if (!Object.keys(tpl).some((k) => b[k] === undefined || b[k] === null)) return out;   // 頂層欄位都在，只是內層有問題：路徑訊息已足夠
  // 缺欄位時補一句「你給了什麼、該給什麼」，直接點出最常見的錯：拿別的圖解類型的欄位名稱來用
  const given = Object.keys(b).filter((k) => !['type', 'kind', 'strip', 'variant', 'x', 'y', 'w', 'h'].includes(k));
  const need = Object.keys(tpl);
  const hint = `需要的欄位：${need.join('、')}；你給的是：${given.join('、') || '（無）'}。正確範例：node make.js --block=${b.kind}`;
  return out.map((m) => m).concat([hint]);
}

// 內部執行時出錯（結構檢查沒抓到）時的說明：把原始 JS 錯誤翻成人話
function explainRuntime(b, err) {
  const need = EXAMPLES[b.kind] ? Object.keys(EXAMPLES[b.kind]).join('、') : '（見 references/diagrams.md）';
  const given = Object.keys(b).filter((k) => !['type', 'kind'].includes(k)).join('、') || '（無）';
  return `圖解「${b.kind}」執行時出錯：${String((err && err.message) || err)}。多半是欄位名稱或巢狀結構與該圖解類型不符。需要：${need}；你給的是：${given}。正確範例：node make.js --block=${b.kind}`;
}

module.exports = { EXAMPLES, KINDS, validate, explainRuntime };

// 直接執行：產生 references/diagram_blocks.json（每個圖解類型一個可複製的最小區塊）
if (require.main === module) {
  const fs = require('fs'), path = require('path');
  const blocks = {};
  KINDS.forEach((k) => { blocks[k] = Object.assign({ type: 'diagram', kind: k }, EXAMPLES[k]); });
  const file = path.join(__dirname, 'references', 'diagram_blocks.json');
  fs.writeFileSync(file, JSON.stringify(blocks, null, 1) + '\n');
  console.log(`已寫出 ${KINDS.length} 個圖解類型範例 → ${file}`);
}

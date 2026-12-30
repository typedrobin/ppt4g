#!/usr/bin/env node
// 單一建置入口：用 JSON 規格檔產生簡報。AI 只需要寫規格（每頁的標題、重點句、備忘稿、內容區塊），
// 排版、配色、字型大小、關卡都由程式負責；任何必守規則未通過，不會留下 pptx。
//
// 用法：
//   node make.js spec.json            建置（輸出路徑見 meta.output，相對於規格檔所在資料夾）
//   node make.js spec.json --check    只檢查規格與建置期規則，不寫檔（最快的回饋）
//   node make.js spec.json --plan     印出每頁的結構（標題、重點句、橫幅、區塊；圖解節點代號換成標籤），給重印規劃表用（v10.25）
//   node make.js spec.json --check --draft  規劃確認前檢查草稿；--plan-doc=檔.md 產生給使用者看的規劃表；--block=hub,… 查圖解類型；--example 印精簡範例（v10.35）
//   node make.js spec.json --freeze-plan  規劃確認後第一次寫好規格檔時執行一次：把結構快照寫進 meta.planSnapshot（已有就拒絕）（v10.25）
//   node make.js spec.json --plan-diff    以 JSON 印出規劃快照與目前規格的差異（deliver.py --spec 用）（v10.25）
//   node make.js --default-theme [--aspect=4:3]   印出沒指定 meta.theme 時會用的配色主題（v10.25）
//
// 規格格式見 references/spec.md；範例見 example_spec.json。
const fs = require('fs');
const path = require('path');

// 找不到 pptxgenjs 時，自動補上全域 node_modules（省去設定 NODE_PATH）
try { require.resolve('pptxgenjs'); } catch (e) {
  try {
    const root = require('child_process').execSync('npm root -g', { encoding: 'utf8' }).trim();
    process.env.NODE_PATH = [process.env.NODE_PATH, root].filter(Boolean).join(path.delimiter);
    require('module').Module._initPaths();
  } catch (e2) { /* 讓後面的錯誤訊息說明 */ }
}

// 命令列：node make.js spec.json [--check] [--theme=橄欖金] [--aspect=4:3] [--out=deck.pptx]
// --theme／--aspect／--out 會覆寫規格檔的 meta.theme／meta.aspect／meta.output（換主題或比例時不必複製規格檔）；也可寫成 --theme 橄欖金。
const rawArgs = process.argv.slice(2), args = [], CLI = {};
for (let i = 0; i < rawArgs.length; i++) {
  const m = /^--(theme|aspect|out|plan-doc|block)(?:=(.*))?$/.exec(rawArgs[i]);
  if (m) { CLI[m[1]] = m[2] !== undefined ? m[2] : rawArgs[++i]; } else args.push(rawArgs[i]);
}
{   // 打錯的參數以前會被忽略：例如漏寫 --out=，檔案就寫到別的地方
  const FLAGS = ['--check', '--draft', '--default-theme', '--example', '--plan', '--plan-diff', '--freeze-plan'], files = args.filter((a) => !a.startsWith('--'));
  const odd = args.filter((a) => a.startsWith('--') && !FLAGS.includes(a) && !/^--only=/.test(a)).concat(files.slice(1));
  if (odd.length) { console.error(`✖ 看不懂的參數：${odd.join('、')}。沒有建置。${files.length > 1 ? '一次只能給一個規格檔；要指定輸出位置，寫成 --out=檔名.pptx。' : ''}\n可用：--out=、--theme=、--aspect=、--block=、--plan-doc=、--only=、${FLAGS.join('、')}`); process.exit(2); }
  if ('out' in CLI && !CLI.out) { console.error('✖ --out 要寫輸出位置，例如 --out=簡報.pptx。沒有建置。'); process.exit(2); }
}
const specFile = args.find((a) => !a.startsWith('--'));
const CHECK_ONLY = args.includes('--check');
// v10.25：--default-theme（不用規格檔）印出沒指定 meta.theme 時會用的配色主題；規劃第一段的配色預設值照它填，不要用猜的
if (args.includes('--default-theme')) { const asp = CLI.aspect || '16:9'; console.log(require('./ppt4g.js').defaultTheme(asp)); process.exit(0); }
// v10.35（省 token）：--block=hub,pyramid 只印要用的圖解類型（範例、欄位、安全字數、外形），不必讀整份 diagrams.md 與 diagram_blocks.json；--example 印精簡版範例規格檔
if (CLI.block !== undefined) { printBlocks(CLI.block); process.exit(0); }
if (args.includes('--example')) { printExample(); process.exit(0); }
function printBlocks(list) {
  const DSC = require('./diagram_schema.js'), SH = require('./diagram_shapes.json'), md = fs.readFileSync(path.join(__dirname, 'references', 'diagrams.md'), 'utf8');
  const cut = (h) => { const i = md.indexOf('### ' + h); if (i < 0) return ''; const j = md.indexOf('\n### ', i + 4); return md.slice(i, j < 0 ? undefined : j); };
  const kinds = String(list || '').split(/[,，、\s]+/).filter(Boolean), unknown = kinds.filter((k) => !DSC.EXAMPLES[k]);
  if (!kinds.length || unknown.length) { console.error(`✖ --block=圖解類型（可用逗號列多個）${unknown.length ? '；不認得：' + unknown.join('、') : ''}\n可用：${DSC.KINDS.join('、')}`); process.exit(2); }
  const usage = cut('元件用法').split('\n'), safe = cut('圖解文字安全字數').split('\n').filter((l) => /^\| ≤/.test(l));
  [...new Set(kinds)].forEach((k) => {
    const g = Object.entries(SH['選型群組']).find(([, v]) => v['候選'].some((c) => c.kind === k)) || ['', { '候選': [] }], c = g[1]['候選'].find((x) => x.kind === k) || {};
    console.log(`\n■ ${k}｜群組「${g[0]}」｜適合：${c['適合'] || ''}｜外形 ${SH.shape[k]}｜${SH['可並排插圖'].includes(k) ? '可' : '不可'}並排插圖`);
    const others = g[1]['候選'].map((x) => x.kind).filter((x) => x !== k); if (others.length) console.log(`  同組候選：${others.join('、')}`);
    console.log('  範例：' + JSON.stringify(Object.assign({ type: 'diagram', kind: k }, DSC.EXAMPLES[k])));
    usage.forEach((l, i) => { if (!new RegExp(`^D\\.${k}\\(`).test(l)) return; let t = l; for (let n = i + 1; !/\);/.test(t) && n < usage.length; n++) t += ' ' + usage[n].trim(); console.log('  欄位：' + t); });
    const lim = safe.flatMap((l) => { const [, n, items] = l.split('|').map((x) => x.trim()); return items.split('；').filter((x) => x.startsWith('`' + k + '`')).map((x) => `${x.split('：')[1].replace(/`/g, '')} ${n} 字`); });
    console.log('  安全字數：' + (lim.length ? lim.join('；') + '；其餘欄位 ≤ 8 字' : '各欄位 ≤ 8 字'));
    const head = { net: ['- **連線標籤', '- **兩跳架構'], sync: ['- **連線標籤'], bubble: ['- **氣泡圖會重疊'], process: ['- **五個為什麼'], dataflow: ['`dataflow` 的節點標籤', '`cycle`、`dataflow`'], cycle: ['`cycle`、`dataflow`'] }[k] || [];   // 這個類型特有的注意事項（原文在 diagrams.md）
    md.split('\n').forEach((l) => { if (head.some((h) => l.startsWith(h))) console.log('  注意：' + l.replace(/^- /, '')); });
  });
  console.log('\n欄位說明裡的 D.xxx(s, {…}) 是程式寫法；規格檔把大括號內的欄位直接放在區塊層級，strip 寫在頁面層級。');
}
function printExample() {
  const ex = JSON.parse(fs.readFileSync(path.join(__dirname, 'example_spec.json'), 'utf8')); delete ex.meta.planSnapshot;
  const S = (x) => JSON.stringify(x);
  console.log('// 精簡版範例（第 2 頁起省略備忘稿與 plan 內容）；題材、文字與數字不可沿用');
  console.log('{"meta":' + S(ex.meta) + ',\n"slides":[\n' + ex.slides.map((sl, i) => S(i ? Object.assign({}, sl, { notes: '…（200–300 字，最後一句是過場）' }, sl.plan ? { plan: '…' } : {}) : sl)).join(',\n') + '\n]}');
}
const DRAFT = args.includes('--draft');   // v10.35：--check --draft＝規劃還沒確認、插圖還沒畫時先檢查字數與規則；只略過「確認、快照、插圖檔」三類，正式建置照擋
if (DRAFT && !CHECK_ONLY) { console.error('✖ --draft 只能和 --check 一起用（草稿不能建置）'); process.exit(2); }
const VAGUE_SOURCE = /(?:摘要|文中|本文|原文|素材|逐字稿)中?(?:所述|所示|所提|提到|提及|指出)|來源[：:](?:摘要|原文|本文|素材|逐字稿)$/;   // 議題 #8：沒說是哪份資料的來源寫法
const MODE = CLI['plan-doc'] !== undefined ? '--plan-doc' : ['--plan', '--plan-diff', '--freeze-plan'].find((m) => args.includes(m)) || '';   // v10.25：只印結構／只印差異 JSON／寫入規劃快照，都不建置
if (!specFile) { console.error('用法：node make.js spec.json [--check [--draft]|--plan|--plan-doc=規劃表.md|--plan-diff|--freeze-plan] [--theme=配色主題] [--aspect=16:9|4:3] [--out=輸出檔]；node make.js --default-theme [--aspect=4:3]；node make.js --block=圖解類型,…；node make.js --example'); process.exit(2); }

const fail = (msg) => { console.error('✖ ' + msg); process.exit(1); };
let spec, specRaw;
try { specRaw = fs.readFileSync(specFile, 'utf8'); spec = JSON.parse(specRaw); } catch (e) { fail(`讀不到或不是有效的 JSON：${specFile}（${e.message}）`); }
const specDir = path.dirname(path.resolve(specFile));
spec.meta = spec.meta || {};
if (CLI.theme !== undefined) spec.meta.theme = CLI.theme;
if (CLI.aspect !== undefined) spec.meta.aspect = CLI.aspect;
if (CLI.out !== undefined) spec.meta.output = path.resolve(CLI.out);

// ---------- 中文旁的半形標點自動轉全形（, : ; ? ! → ，：；？！） ----------
// 半形標點接在中文後面會顯示成「答案 ,救不回來」（多一個空格、位置偏）。規則：標點緊接在中日文字之後、或後面（可隔一個空格）緊接中日文字時轉換；
// 網址（https://）、時間（10:30）、英文句（Hello, world）不受影響。meta.fullwidthPunct:false 可關閉。
let _fwCount = 0;
(function normalizePunct() {
  if (spec.meta.fullwidthPunct === false) return;
  const CJK = '\\u3400-\\u9fff\\u3040-\\u30ff', FW = { ',': '，', ':': '：', ';': '；', '?': '？', '!': '！' };
  const r1 = new RegExp(`([${CJK}])([,:;?!])[ ]?`, 'g'), r2 = new RegExp(`([,:;?!])[ ]?(?=[${CJK}])`, 'g');
  const SKIP = new Set(['file', 'svg', 'alt', 'output', 'dataLabelFormatCode', 'valAxisLabelFormatCode', 'icon', 'kind', 'type', 'accent', 'layout']);
  const fix = (t) => t.replace(r1, (m, c, p) => { _fwCount++; return c + FW[p]; }).replace(r2, (m, p) => { _fwCount++; return FW[p]; });
  (function walk(o) {
    if (Array.isArray(o)) o.forEach((x, i) => { if (typeof x === 'string') o[i] = fix(x); else walk(x); });
    else if (o && typeof o === 'object') Object.keys(o).forEach((k) => { if (SKIP.has(k)) return; if (typeof o[k] === 'string') o[k] = fix(o[k]); else walk(o[k]); });
  })([spec.slides, spec.meta.cover, spec.meta.sections, spec.meta.closing]);   // 就地修改（陣列內的字串、物件欄位）
  if (typeof spec.meta.title === 'string') spec.meta.title = fix(spec.meta.title);
})();
if (_fwCount) console.log(`標點：已把中文旁 ${_fwCount} 處半形標點（, : ; ? !）自動改成全形；不想轉換請設 meta.fullwidthPunct:false`);

const V = require('./ppt4g.js');
const D = require('./diagrams.js');
const DS = require('./diagram_schema.js');
const SHAPES = require('./diagram_shapes.json');   // 圖解類型外形（偏橫／偏直／通用）與 4:3 高度上限
// v10.7.0 強制選型：選型群組（diagram_shapes.json）。v10.8.0 起資料與規則都在 ppt4g.js（pickCheckPage／pickCheckDeck），和直接呼叫 D.* 的路線共用。
const { PICK_GROUPS, KIND_GROUP } = V;
const groupOrder = (g) => V.pickOrder(g, (spec.meta && spec.meta.title) || '');   // 本份建議順序（第一個＝位置偏誤提醒的「第一個」）
const IR = require('./illus_rules.js');       // 插圖張數、候選頁、版面衝突（建置前擋下，不再只是驗收警告）   // 圖解參數的事前驗證（缺欄位時一次列出，不再丟出 undefined.length）

// ---------- v10.25：規劃快照（B）與結構列印（E） ----------
// 快照＝規劃確認時的結構：配色、比例、各章頁數、內容頁數、每頁主區塊種類、有沒有插圖、有沒有數字卡（stat）。不含標題（使用者決定不比對標題）。
// 由 --freeze-plan 從第一次寫好的規格檔產生（不靠手抄）；之後每次建置與 deliver.py --spec 印出差異，只列出、不擋建置。
const _contentSlides = (sp) => (sp.slides || []).filter((sl) => sl && sl.layout !== 'section');
const _kindOf = (sl) => { const bl = Array.isArray(sl.blocks) ? sl.blocks : []; const b = bl.find((x) => x && x.type !== 'stat') || bl[0]; return !b ? '（無區塊）' : b.type === 'diagram' ? 'diagram:' + b.kind : String(b.type); };
function planSnapshotOf(sp) {
  const m = sp.meta || {}, aspect = m.aspect || '16:9', cs = _contentSlides(sp), chap = [];
  cs.forEach((sl) => { const n = sl.section || ''; const last = chap[chap.length - 1]; if (last && last.name === n) last.pages++; else chap.push({ name: n, pages: 1 }); });
  (m.sections || []).forEach((n) => { if (!chap.some((c) => c.name === n)) chap.push({ name: n, pages: 0 }); });
  return { frozenAt: new Date().toISOString().slice(0, 10), theme: m.theme || V.defaultTheme(aspect), themeExplicit: !!m.theme, aspect, sections: chap, contentPages: cs.length,
    pages: cs.map((sl) => ({ kind: _kindOf(sl), illus: !!sl.illus, stat: (sl.blocks || []).some((b) => b && b.type === 'stat') })) };
}
const _kindName = (k) => ({ cards: '卡片', flow: '流程', compare: '對照', timeline: '時間軸', stat: '數字卡', chart: '圖表', table: '表格' }[k] || k);
function planDiff(snap, sp) {
  const now = planSnapshotOf(sp), L = [];
  if (!snap || typeof snap !== 'object' || !Array.isArray(snap.pages)) return { missing: true, lines: [], contentPages: now.contentPages };
  if (snap.theme !== now.theme) L.push(`配色：規劃 ${snap.theme} → 現在 ${now.theme}`);
  if (snap.aspect !== now.aspect) L.push(`頁面比例：規劃 ${snap.aspect} → 現在 ${now.aspect}`);
  const fmtC = (a) => a.map((c) => `${c.name || '（未分章）'} ${c.pages} 頁`).join('、');
  if (fmtC(snap.sections || []) !== fmtC(now.sections)) L.push(`章節：規劃 ${(snap.sections || []).length} 章（${fmtC(snap.sections || [])}）→ 現在 ${now.sections.length} 章（${fmtC(now.sections)}）`);
  if (snap.contentPages !== now.contentPages) L.push(`內容頁數：規劃 ${snap.contentPages} 頁 → 現在 ${now.contentPages} 頁`);
  // 逐頁對齊（編輯距離：同種類 0、換種類 1、增刪 1），頁數變了也對得上；頁碼用「內容頁第幾頁」
  const A = snap.pages, B = now.pages, n = A.length, m = B.length, D = [];
  for (let i = 0; i <= n; i++) { D.push(new Array(m + 1).fill(0)); D[i][0] = i; }
  for (let j = 0; j <= m; j++) D[0][j] = j;
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) D[i][j] = Math.min(D[i - 1][j] + 1, D[i][j - 1] + 1, D[i - 1][j - 1] + (A[i - 1].kind === B[j - 1].kind ? 0 : 1));
  const ops = []; let i = n, j = m;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && D[i][j] === D[i - 1][j - 1] + (A[i - 1].kind === B[j - 1].kind ? 0 : 1)) { ops.push(['pair', i - 1, j - 1]); i--; j--; }
    else if (i > 0 && D[i][j] === D[i - 1][j] + 1) { ops.push(['del', i - 1]); i--; }
    else { ops.push(['add', j - 1]); j--; }
  }
  ops.reverse().forEach(([op, x, y]) => {
    if (op === 'del') L.push(`規劃第 ${x + 1} 頁（${_kindName(A[x].kind)}）不見了`);
    else if (op === 'add') L.push(`現在第 ${x + 1} 頁（${_kindName(B[x].kind)}）是規劃裡沒有的頁`);
    else {
      const a = A[x], b = B[y], tag = x === y ? `第 ${y + 1} 頁` : `規劃第 ${x + 1} 頁（現在第 ${y + 1} 頁）`;
      if (a.kind !== b.kind) L.push(`${tag}：區塊 ${_kindName(a.kind)} → ${_kindName(b.kind)}`);
      if (a.illus !== b.illus) L.push(`${tag}：插圖 ${a.illus ? '拿掉了' : '新加的'}`);
      if (a.stat !== b.stat) L.push(`${tag}：數字卡 ${a.stat ? '拿掉了' : '新加的'}`);
    }
  });
  return { missing: false, frozenAt: snap.frozenAt || '', lines: L, contentPages: now.contentPages };
}
// E：把一個區塊寫成看得出結構的一行（圖解節點代號換成標籤；不印 pick、icon、accent 等版面欄位）
const _KEYN = { spokes: '連到', rings: '層', parts: '部分', callouts: '標注', sets: '集合', cells: '格', tracks: '軌道', question: '問題', branches: '分支', tiles: '指標', before: '之前', after: '之後', from: '起點', to: '終點', periods: '期間', tasks: '任務', effect: '結果', causes: '原因', axes: '軸', series: '系列', actors: '角色', messages: '訊息', options: '選項', criteria: '準則', points: '點', roles: '角色', turns: '對話', links: '對應', columns: '欄', flows: '流向', values: '數值', title: '標題', xLabel: 'X 軸', yLabel: 'Y 軸', left: '左', right: '右', center: '中心', steps: '步驟', items: '項目', nodes: '節點', layers: '層', levels: '層級', above: '水面上', below: '水面下', lanes: '泳道', children: '分支', root: '根', top: '上', bottom: '下', primary: '主要', support: '支援', rows: '列', cols: '欄', stages: '階段', phases: '階段', groups: '群組', pairs: '配對', gauges: '儀表', horizons: '曲線', leftTitle: '左標題', rightTitle: '右標題', aboveTitle: '上標題', belowTitle: '下標題', margin: '利潤' };
const _SKIPK = new Set(['type', 'kind', 'strip', 'pick', 'variant', 'accent', 'icon', 'solid', 'id', 'dash', 'both', 'layer', 'dir', 'perRow', 'colW', 'colWR', 'centerH', 'edgeL', 'edgeR', 'min', 'max', 'unit', 'zones', 'value', 'cols', 'layout', 'x', 'y', 'w', 'h']);
let _IDS = {};
function _lbl(o) { if (typeof o === 'string') return o; if (!o || typeof o !== 'object') return String(o); if (o.from !== undefined && o.to !== undefined && !o.label) return `${_IDS[o.from] || o.from} → ${_IDS[o.to] || o.to}${o.value !== undefined ? '（' + o.value + '）' : ''}`; const t = o.label || o.head || o.title || o.name || o.text || ''; const sub = o.sub || o.body || o.desc || ''; const kids = ['children', 'items'].map((k) => Array.isArray(o[k]) ? o[k] : null).find(Boolean); return (t || '') + (typeof sub === 'string' && sub ? `（${sub}）` : '') + (kids ? '〔' + kids.map(_lbl).join('、') + '〕' : ''); }
function blockStructure(b) {
  if (!b || typeof b !== 'object') return '';
  if (b.type === 'cards') return '卡片：' + (b.items || []).map(_lbl).join('｜');
  if (b.type === 'flow') return '流程：' + (b.steps || []).map(_lbl).join(' → ');
  if (b.type === 'timeline') return '時間軸：' + (b.items || []).map(_lbl).join(' → ');
  if (b.type === 'compare') return `對照：左＝${_lbl(b.left)}｜右＝${_lbl(b.right)}`;
  if (b.type === 'stat') return `數字卡：${b.num} ${b.label || ''}`;
  if (b.type === 'chart') return `圖表：${(b.data && b.data.type) || b.chartType || b.kind || ''}`.trim();
  if (b.type === 'table') return `表格：${(b.rows || []).length} 列`;
  if (b.type !== 'diagram') return b.type;
  const ids = _IDS = {};
  (function walk(o) { if (Array.isArray(o)) o.forEach(walk); else if (o && typeof o === 'object') { if (o.id !== undefined && (o.label || o.head)) ids[o.id] = o.label || o.head; Object.values(o).forEach(walk); } })(b);
  const parts = [];
  Object.keys(b).forEach((k) => {
    if (_SKIPK.has(k) || k === 'edges' || k === 'sub') return;
    const v = b[k], name = _KEYN[k] || k;
    if (k === 'links' && Array.isArray(v) && Array.isArray(b.left) && Array.isArray(b.right)) { parts.push('對應：' + v.map((l) => `${_lbl(b.left[l[0]])} ↔ ${_lbl(b.right[l[1]])}`).join('；')); return; }
    if (Array.isArray(v)) { if (v.length && Array.isArray(v[0])) parts.push(`${name}：` + v.map((r) => r.map((c) => ids[c] || _lbl(c)).join('、')).join('／')); else parts.push(`${name}：` + v.map(_lbl).join('｜')); }
    else if (v && typeof v === 'object') parts.push(`${name}：${_lbl(v)}`);
    else if (typeof v === 'string' && v) parts.push(`${name}：${v}`);
  });
  if (Array.isArray(b.edges) && b.edges.length) parts.push('連線：' + b.edges.map((e) => `${ids[e.from] || e.from} →${e.label ? '（' + e.label + '）' : ''} ${ids[e.to] || e.to}`).join('；'));
  return `圖解 ${b.kind}｜` + parts.join('；');
}
// v10.35：從規格檔產生給使用者確認的逐頁規劃表（寫成檔案，不經過對話），規劃內容只寫一次
if (MODE === '--plan-doc') {
  if (!CLI['plan-doc']) { console.error('✖ --plan-doc=檔案.md 要給輸出檔名'); process.exit(2); }
  const m = spec.meta, L = [], miss = [], terms = Object.entries(m.deckTerms || {}), seen = new Set(), hasOutline = (m.sections || []).length > 0;
  const strs = require('./deck_terms.js').strings, one = (t) => String(t === undefined || t === null || t === '' ? '（未填）' : t).replace(/\n/g, ' ');
  L.push(`# ${one(m.title)}：逐頁規劃表`, '', `- 核心訊息：${one(m.keyMessage)}`, `- 開場問題：${one(m.problem)}`, `- 全簡報統一用語：${m.naming && typeof m.naming === 'object' ? Object.entries(m.naming).map(([g, b]) => `${g}（不用：${[].concat(b).join('、')}）`).join('；') : one(m.naming)}`, `- 配色與比例：${m.theme || V.defaultTheme(m.aspect || '16:9') + '（預設）'}、${m.aspect || '16:9'}`, `- 大綱頁插圖：${one(m.outlineIllus && m.outlineIllus.alt)}`);
  let k = 0;
  (spec.slides || []).forEach((sl, i) => {
    if (sl.layout === 'section') { L.push('', `## 章節頁：${one(sl.title)}`, '', one(sl.desc)); return; }
    k++; const no = i + 2 + (hasOutline ? 1 : 0), p = sl.plan && typeof sl.plan === 'object' ? sl.plan : {}, last = !(spec.slides || []).slice(i + 1).some((x) => x.layout !== 'section');
    const txt = strs(sl, []).join('\n').toLowerCase(), fresh = terms.filter(([t]) => !seen.has(t) && txt.includes(t.toLowerCase())); fresh.forEach(([t]) => seen.add(t));
    const st = typeof sl.strip === 'string' ? sl.strip : (sl.strip && sl.strip.text) || '', gap = [['敘事角色', p.role], ['證據／出處', p.evidence], ['不看備忘稿的結論', p.takeaway]].filter(([, v]) => !v).map(([n]) => n);
    if (sl.illus && !p.illus) gap.push('插圖要幫觀眾記住什麼');
    if (gap.length) miss.push(`第 ${no} 頁：${gap.join('、')}`);
    L.push('', `## 第 ${no} 頁｜${one(sl.title)}`, '', `- 章節：${one(sl.section)}｜敘事角色：${one(p.role)}`, `- 要回答的問題：${one(sl.ask)}`, `- 重點句：${sl.lead ? one(typeof sl.lead === 'string' ? sl.lead : sl.lead.text) : '無'}`);
    (sl.blocks || []).forEach((b) => { L.push('- 內容：' + blockStructure(b)); if (b.type === 'chart') (b.data || []).forEach((d) => L.push(`  - ${d.name || '數列'}：` + (d.labels || []).map((x, j) => `${x} ${(d.values || [])[j]}`).join('｜'))); if (b.type === 'table') (b.rows || []).forEach((r) => L.push('  - ' + r.map((c) => (c && c.text) || c).join('｜'))); });
    if (st) L.push(`- 橫幅：${st}`);
    L.push(`- 插圖：${sl.illus ? one(sl.illus.alt) + '；' + one(p.illus) : '無'}`, `- 證據／出處：${one(p.evidence)}`, `- 來源標示：${p.source ? `畫面上寫「${one(p.source)}」` : '只在講稿'}`, `- 不看備忘稿的結論：${one(p.takeaway)}`, `- 本頁新名詞：${fresh.length ? fresh.map(([t, g]) => `${t}（${g}）`).join('、') : '無'}`, `- 過場：${last ? '（最後一頁）' : one(sl.bridge)}`, '', `> 備忘稿：${one(sl.notes)}`);
  });
  const qa = m.closing && m.closing.qa; L.push('', '## 預期的問與答', ''); if (Array.isArray(qa) && qa.length) qa.forEach((x) => L.push(`- **${one(x.q)}** ${one(x.a)}`)); else L.push(qa === false ? '（這份不印）' : '（未填）');
  fs.writeFileSync(path.resolve(CLI['plan-doc']), L.join('\n') + '\n');
  console.log(`已寫出規劃表：${path.resolve(CLI['plan-doc'])}（內容頁 ${k} 頁）。交給使用者看，等確認後才寫 meta.planConfirmed 並 --freeze-plan。`);
  if (m.naming === undefined) miss.unshift('整份：全簡報統一用語（meta.naming；沒有就寫 "無"）');
  if (miss.length) console.log('⚠ 規劃欄位沒填（頁面的補在該頁的 plan）：\n - ' + miss.join('\n - '));
  process.exit(0);
}
if (MODE === '--plan') {
  const _sec = (spec.meta.sections || []).length > 0;
  let k = 0;
  (spec.slides || []).forEach((sl, i) => {
    if (sl.layout === 'section') { console.log(`\n＝＝ 章節頁：${sl.title || ''} ＝＝`); return; }
    k++;
    const st = typeof sl.strip === 'string' ? sl.strip : (sl.strip && sl.strip.text) || '';
    console.log(`\n內容第 ${k} 頁（簡報第 ${i + 2 + (_sec ? 1 : 0)} 頁）｜${sl.section || ''}`);
    console.log(`  標題：${sl.title || ''}`);
    if (sl.lead) console.log(`  重點句：${typeof sl.lead === 'string' ? sl.lead : sl.lead.text || ''}`);
    (sl.blocks || []).forEach((b) => console.log('  ' + blockStructure(b)));
    if (st) console.log(`  橫幅：${st}`);
    console.log(`  插圖：${sl.illus ? (sl.illus.alt || sl.illus.svg || sl.illus.file || '有') : '無'}`);
  });
  process.exit(0);
}
if (MODE === '--plan-diff') { console.log(JSON.stringify(planDiff(spec.meta.planSnapshot, spec))); process.exit(0); }
if (MODE === '--freeze-plan') {
  const raw = JSON.parse(specRaw); raw.meta = raw.meta || {};
  if (raw.meta.planSnapshot !== undefined) { console.error('✖ 規格檔已經有 meta.planSnapshot（規劃快照只在規劃確認後凍結一次，之後的改動要靠差異表讓使用者看到）。確定要重新凍結（例如使用者確認了新的規劃），先手動刪掉這個欄位再執行，並在交付時說明。'); process.exit(1); }
  raw.meta.planSnapshot = planSnapshotOf(raw);
  const ind = ((/\n([ \t]+)"/.exec(specRaw)) || [0, '  '])[1];   // 沿用原檔縮排，避免整份重排
  fs.writeFileSync(specFile, JSON.stringify(raw, null, ind) + (specRaw.endsWith('\n') ? '\n' : ''));
  const ps = raw.meta.planSnapshot;
  console.log(`已寫入規劃快照（meta.planSnapshot）：配色 ${ps.theme}${ps.themeExplicit ? '' : '（沒指定，依背景圖推得）'}、${ps.aspect}、${ps.sections.length} 章、內容頁 ${ps.contentPages} 頁、插圖 ${ps.pages.filter((p) => p.illus).length} 頁、數字卡 ${ps.pages.filter((p) => p.stat).length} 頁`);
  process.exit(0);
}

// ---------- 規格驗證（在建置前一次列出全部問題） ----------
const problems = [];
const bad = (where, msg) => problems.push(`${where}：${msg}`);
// v10.2.0（B1）：規格檔文字不可用 \uXXXX 跳脫。手打跳脫碼會錯字（一份 38 頁的簡報約有 57 處），JSON 解析後又看不出來，所以掃原始文字；
// 前面有偶數個反斜線才算跳脫（\\u1234 是反斜線加文字，不算）。
{ const mm = specRaw.match(/(?:^|[^\\])(?:\\\\)*\\u[0-9a-fA-F]{4}/g);
  if (mm) bad('規格檔文字', `有 ${mm.length} 處 \\uXXXX 跳脫（例如 ${mm[0].replace(/^[^\\]?(?:\\\\)*/, '')}）；中文一律直接以 UTF-8 書寫，不使用 Unicode 跳脫（手打跳脫碼容易寫成錯字）`); }
const SLIDE_KEYS = ['layout', 'title', 'lead', 'icon', 'accent', 'section', 'notes', 'strip', 'illus', 'blocks', 'desc', 'ask', 'bridge', 'repeatOk', 'pick', 'firstOk', 'variantOk', 'plan'];
const BLOCKS = {
  cards: { need: ['items'] }, flow: { need: ['steps'] }, compare: { need: ['left', 'right'] }, timeline: { need: ['items'] },
  stat: { need: ['num', 'label'] }, chart: { need: ['data'] }, table: { need: ['rows'] }, diagram: { need: ['kind'] },
};
const meta = spec.meta || {};
if (!meta.title) bad('meta.title', '必填（簡報標題）');
if (meta.theme !== undefined && !require('./ppt4g.js').THEME_NAMES.includes(meta.theme)) bad('meta.theme', `只能是：${require('./ppt4g.js').THEME_NAMES.join('、')}（沒指定：色相最接近背景圖的配色主題，沒有背景圖＝石墨灰）`);
if (meta.aspect !== undefined && !['16:9', '4:3'].includes(meta.aspect)) bad('meta.aspect', "只能是 '16:9'（預設）或 '4:3'（20×15 吋）");
if (!(meta.planConfirmed === true || (typeof meta.planConfirmed === 'string' && [...meta.planConfirmed.trim()].length >= 4))) bad('meta.planConfirmed', '生成前必須先把「每頁的重點、標題、重點句、內容、插圖、區塊／圖解類型、講者備忘稿，以及配色主題與頁面比例」交給使用者檢視並取得確認，再寫 true；使用者說直接做或無法即時回覆時，寫明原因（例如 "使用者說直接做"）');
{   // 核心訊息：整份簡報只為證明的一句話（規劃檢視時與目標、觀眾一起確認）
  const km = typeof meta.keyMessage === 'string' ? meta.keyMessage.trim() : '', norm = (t) => String(t || '').replace(/[\s\n，。、：；！？,.:;!?「」『』]/g, '');
  const titles = [meta.title, ...(Array.isArray(meta.cover && meta.cover.title) ? meta.cover.title : [meta.cover && meta.cover.title]), ...(spec.slides || []).map((s) => s && s.title)].filter(Boolean).map(norm);
  if ([...km].length < 8) bad('meta.keyMessage', '必填：整份簡報只為證明的一句話（至少 8 個字，例如「規則寫死在程式，AI 只管內容，簡報品質才穩」）；規劃檢視時要先寫出「目標、核心訊息、觀眾與決策標準」並取得確認');
  else if (titles.includes(norm(km))) bad('meta.keyMessage', '不能只是簡報標題或某頁標題的重複；請寫成「聽完要相信或去做什麼」的一句完整結論');
}
if (meta.source !== undefined) {   // v10.25（D）：原文檔（逐字稿、論文、文章）；有寫就要找得到、要是 .md／.txt，審稿時會多一位原文比對審稿者
  const srcs = Array.isArray(meta.source) ? meta.source : [meta.source];
  if (!srcs.length || !srcs.every((x) => typeof x === 'string' && x.trim())) bad('meta.source', '要是原文檔路徑（字串）或路徑陣列，相對於規格檔所在資料夾');
  else srcs.forEach((x) => { const f = path.isAbsolute(x) ? x : path.resolve(specDir, x);
    if (!fs.existsSync(f)) bad('meta.source', `找不到原文檔「${x}」`);
    else if (!/\.(md|txt)$/i.test(f)) bad('meta.source', `原文檔只收 .md 或 .txt（「${x}」）；PDF、Word 先轉成文字檔`); });
}
{ const ps = meta.planSnapshot;   // v10.25（B）：規劃快照必填（由 --freeze-plan 產生，不手寫）；差異只列出、不擋
  if (ps === undefined) bad('meta.planSnapshot', `必填：規劃確認後第一次寫好規格檔時，執行 node make.js ${path.basename(specFile)} --freeze-plan 寫入規劃快照（配色、比例、各章頁數、每頁區塊、插圖、數字卡）；之後的改動會在建置與交付時列成差異表給使用者看。不要手寫這個欄位`);
  else if (!ps || typeof ps !== 'object' || !Array.isArray(ps.pages) || !Array.isArray(ps.sections)) bad('meta.planSnapshot', '格式不對：要由 --freeze-plan 產生；刪掉這個欄位後重新執行 --freeze-plan'); }
if (meta.deckTerms === undefined) bad('meta.deckTerms', '必填：這份簡報的專有名詞與一句白話解釋（{"RAG":"先找資料再回答的做法"}）；建置會檢查「每頁最多引入 2 個新名詞、第一個內容頁 0 個」與第一次出現有沒有就地註解');
else require('./deck_terms.js').check(spec, (i) => i + 2 + ((meta.sections || []).length > 0 ? 1 : 0)).errors.forEach((m) => problems.push(m));
require('./deck_terms.js').naming(spec, (i) => i + 2 + ((meta.sections || []).length > 0 ? 1 : 0)).errors.forEach((m) => problems.push(m));   // 議題 #9：全簡報統一用語
{   // 開場問題：這份簡報在解什麼問題（白話一句，不含專有名詞與數字；第一個內容頁用它開場）
  const pb = typeof meta.problem === 'string' ? meta.problem.trim() : '', ts = meta.deckTerms && typeof meta.deckTerms === 'object' ? Object.keys(meta.deckTerms) : [];
  if (!pb) bad('meta.problem', '必填：用一句白話寫「這份簡報在解什麼問題」，不含專有名詞與數字（例如「公司文件又長又多，AI 第一步找錯文件，後面答得再好也沒用」）；規劃檢視時要列出，第一個內容頁用它開場');
  else {
    const n = [...pb].length;
    if (n < 10 || n > 40) bad('meta.problem', `${n} 字；需 10–40 字，寫成一句完整的白話`);
    if (/[0-9０-９]/.test(pb)) bad('meta.problem', '不能含數字；開場先講問題，數字留到有前情的頁面');
    const hit = ts.filter((t) => pb.toLowerCase().includes(t.toLowerCase()));
    if (hit.length) bad('meta.problem', `含專有名詞（${hit.join('、')}）；改用沒讀過這份簡報的人也懂的白話`);
  }
}
{   // 結尾頁的預期的問與答：meta.closing.qa（[{ q, a }]）；false＝這份簡報明確不印；沒寫＝只提醒（預設要印，不擋建置）
  const cl = meta.closing;
  if (cl !== undefined && (cl === null || typeof cl !== 'object' || Array.isArray(cl))) bad('meta.closing', '要是物件，例如 { "sub": "Q&A", "qa": [{ "q": "問題", "a": "回答" }] }');
  else if (cl && Array.isArray(cl.qa) && cl.qa.length) V.qaProblems(cl.qa).forEach((m) => bad('meta.closing.qa', m));
  else if (cl && cl.qa !== undefined && cl.qa !== false && !(Array.isArray(cl.qa) && !cl.qa.length)) bad('meta.closing.qa', '要是 [{ "q": "問題", "a": "回答" }]，或 false（這份簡報不印）');
  if (!cl || cl.qa === undefined || (Array.isArray(cl.qa) && !cl.qa.length)) console.warn('⚠ [ppt4g 提醒] 結尾頁沒有「預期的問與答」（meta.closing.qa）。預設要印：請把規劃表的「預期的問與答」寫進去（每題 q 一行、a 兩行內）；這份簡報確定不印就寫 "qa": false。');
}
if (meta.notesOnSlide !== undefined && typeof meta.notesOnSlide !== 'boolean') bad('meta.notesOnSlide', '只能是 true（預設，備忘稿以小字印在每頁下方）或 false（只放在備忘稿欄）');
if (!Array.isArray(spec.slides) || !spec.slides.length) bad('slides', '必須是非空陣列');
const _hasOutline = ((meta.sections || []).length > 0);
const deckPage = (i) => i + 2 + (_hasOutline ? 1 : 0);   // 規格 slides[i] 在簡報裡的頁碼（封面 1、有章節時大綱 2）
const _noteRows = [];
// v10.1.0：過場（bridge）必填。每個內容頁都要寫「這頁留下、由下一頁回答的問題」（問句、8 字以上），最後一個內容頁除外。
// 過場從 v9.22 就是規劃表的必做欄位，但只靠自律、沒有程式檢查，重排頁數時整欄漏掉也沒人發現；現在寫進規格檔，由這裡擋下，整份層級審稿也會逐頁檢查下一頁有沒有接住。
{
  const cps = (spec.slides || []).map((sl, i) => ({ sl, i })).filter((x) => x.sl.layout !== 'section');
  cps.forEach(({ sl, i }, k) => {
    if (k === cps.length - 1) return;
    const w = `slides[${i}]（第 ${deckPage(i)} 頁「${sl.title || ''}」）`, b = typeof sl.bridge === 'string' ? sl.bridge.trim() : '';
    if (!b) bad(w, '缺 bridge（過場）：寫出這頁留下、由下一頁回答的問題（問句，例如「那補強手法為什麼還是不夠？」）；寫不出來代表兩頁之間有跳躍，先調頁序或補一頁');
    else if ([...b.replace(/\s/g, '')].length < 8) bad(w, `bridge（過場）太短（「${b}」）：至少 8 字，寫成一個完整的問句`);
    else if (!/[？?]$/.test(b)) bad(w, `bridge（過場）要是問句、以「？」結尾（「${b}」）：寫下一頁要回答的那個問題，不是這頁的摘要`);
  });
}
// v10.31：不是「數量」的數字（年份、標準編號、電話與 0 開頭的代碼）不加千分位；程式認不出的編號在 meta.numOk 寫 {"數字":"理由"}（至少 4 字）
const _numOk = meta.numOk && typeof meta.numOk === 'object' && !Array.isArray(meta.numOk) ? meta.numOk : {};
if (meta.numOk !== undefined && _numOk !== meta.numOk) bad('meta.numOk', '要寫成物件 {"數字":"為什麼不加逗號"}，例如 {"5566":"客服分機號碼"}');
Object.entries(_numOk).forEach(([n, why]) => {
  if (!/^\d{4,}$/.test(n)) bad('meta.numOk', `「${n}」要寫 4 位以上、不含逗號的數字`);
  if (!(typeof why === 'string' && [...why.replace(/\s/g, '')].length >= 4)) bad('meta.numOk', `「${n}」要寫理由（至少 4 字），說明它為什麼是編號、不是數量`);
});
const NUM_STD = /(?:^|[^A-Za-z])(?:ISO|IEC|IEEE|RFC|CNS|EN|DIN|ANSI|ASTM|UL|JIS|GB|NIST|FIPS|ASME|SAE|CVE|CWE)(?:\/[A-Z]+)*[ \u3000]?$/;
function numIsCode(str, at, n) {   // at＝數字在字串裡的起點
  const after = str.slice(at + n.length);
  if (n.length === 4 && ((+n >= 1900 && +n <= 2100) || (+n >= 1000 && /^\s?年(?!前(?!後)|內|之久|以上|的歷史)/.test(after)))) return true;
  return n[0] === '0' || NUM_STD.test(str.slice(0, at)) || Object.prototype.hasOwnProperty.call(_numOk, n);
}
// v10.2.0（A3）：相鄰兩個內容頁不可出現同一個數字（兩位數以上、小數、百分比、倍數；年份與黏在英文字母或連字號後的代號不算）。
// 審稿常抓到「同一個數字連著兩頁各講一次」：觀眾會以為是兩個不同的結果。後頁改成不同切面或刪掉；確實要回扣（例如結論頁重提關鍵數字）時，
// 在後一頁寫 repeatOk:"理由"（至少 4 字，說明為什麼要再講一次）。只看畫面文字（不含備忘稿）；圖表資料是數值、不在檢查範圍。
{
  const cps = (spec.slides || []).map((sl, i) => ({ sl, i })).filter((x) => x.sl.layout !== 'section');
  const NUM = /(?<![A-Za-z\-_.@\d第])(\d[\d,]*(?:\.\d+)?)(\s?[%％倍])?(?![A-Za-z\d])/g;
  const toks = (sl) => {
    const set = new Set();
    for (const str of require('./deck_terms.js').strings(sl, [])) for (const m of str.matchAll(NUM)) {
      const digits = m[1].replace(/,/g, ''), unit = m[2] ? m[2].replace(/[\s％]/g, (c) => (c === '％' ? '%' : '')) : '';
      if (!unit && /^\d{4,}$/.test(m[1]) && numIsCode(str, m.index, digits)) continue;
      if (unit || digits.includes('.') || digits.length >= 2) set.add(digits + unit);
    }
    return set;
  };
  for (let k = 1; k < cps.length; k++) {
    const A = toks(cps[k - 1].sl), B = cps[k].sl, rep = [...toks(B)].filter((t) => A.has(t));
    if (!rep.length) continue;
    const ok = typeof B.repeatOk === 'string' && [...B.repeatOk.replace(/\s/g, '')].length >= 4;
    if (!ok) bad(`slides[${cps[k].i}]（第 ${deckPage(cps[k].i)} 頁「${B.title || ''}」）`, `和前一個內容頁（第 ${deckPage(cps[k - 1].i)} 頁）出現同一個數字：${rep.slice(0, 5).join('、')}（必修）；後頁改成不同切面或刪掉，確實要回扣就在這頁寫 repeatOk:"為什麼要再講一次"（至少 4 字）`);
  }
}
const BRIDGE_CUES = ['接下來', '下一頁', '我們來看', '再來看', '來看看', '這就帶到', '這就引出', '換個角度', '回到', '緊接著', '帶著這個問題'];
const _noteEnds = [];   // 每個內容頁（最後一頁除外）備忘稿是否以問句收尾；問句太多時提醒句型單調
function noteEndsWithBridge(t) {
  const s = t.trim(); if (/[？?]$/.test(s)) return true;
  const parts = s.replace(/[。！!…]+$/, '').split(/[。！？!?]/); const last = (parts[parts.length - 1] || '').trim().replace(/^[「『（(]+/, '');
  return [...last.replace(/\s/g, '')].length >= 8 && BRIDGE_CUES.some((c) => last.startsWith(c));
}
const _lastContentIdx = (spec.slides || []).reduce((m, sl, i) => (sl.layout !== 'section' ? i : m), -1);
(spec.slides || []).forEach((sl, i) => {
  const w = `slides[${i}]`;
  Object.keys(sl).forEach((k) => { if (!SLIDE_KEYS.includes(k)) bad(w, `不認得的欄位「${k}」（可用：${SLIDE_KEYS.join('、')}）`); });
  if (!sl.title) bad(w, '缺 title');
  // v10.1.1：頁面的 strip 與圖解區塊裡的 strip 只能擇一。兩處都寫時，圖解會用區塊裡那一條，頁面那條被默默忽略，改了頁面的橫幅也不會生效。
  { const bs = (Array.isArray(sl.blocks) ? sl.blocks : []).filter((bk) => bk && typeof bk === 'object' && bk.strip !== undefined);
    if (sl.strip !== undefined && bs.length) bad(w, `底部橫幅（strip）同時寫在頁面與${bs.map((bk) => bk.type === 'diagram' ? '圖解「' + bk.kind + '」' : bk.type).join('、')}區塊裡：兩處只能留一處（建議留在頁面層級），否則只有區塊裡那條會顯示`);
    else if (bs.length > 1) bad(w, `底部橫幅（strip）寫在 ${bs.length} 個區塊裡：一頁只有一條橫幅，請只留一處（建議移到頁面層級）`); }
  if (sl.layout === 'section') return;
  // v10.14（C）：圖解頁必須有橫幅（strip）寫「所以呢」。圖解節點標籤 ≤ 8 字（cycle、dataflow 的 sub 只有一行說明），觀眾只看畫面時，
  // 能讀到的完整句只有橫幅。限制：這裡只檢查有寫、夠長、不等於標題或重點句，檢查不出橫幅寫的是不是「所以呢」（事實句也能過），仍靠審稿。
  // v10.16：圖解頁並排插圖時規則禁止加 strip（references/diagrams.md「圖解頁並排插圖」），改成重點句（lead）必填、至少 8 字、不同於標題，
  // 完整句放在重點句；限制同上：只查有寫、夠長、不等於標題，查不出是不是「所以呢」。（v10.14 原本豁免這類頁面。）
  if (sl.illus && (Array.isArray(sl.blocks) ? sl.blocks : []).some((bk) => bk && bk.type === 'diagram')) {
    const _ln = [...String(typeof sl.lead === 'string' ? sl.lead : '').replace(/\s/g, '')];
    if (_ln.length < 8) bad(w, `圖解頁有插圖時要有重點句（lead，至少 8 字）：這類頁面不能加橫幅，圖解的節點只有標籤，觀眾不看備忘稿時讀不到「所以呢」；用一句完整的話寫出這張圖的結論，寫在 lead（v10.16 必修）`);
    else if (typeof sl.title === 'string' && sl.title.replace(/\s/g, '') === _ln.join('')) bad(w, `圖解頁的重點句（lead）不可以和標題相同：重點句要補標題沒說的那一句「所以呢」`);
  }
  if (!sl.illus && (Array.isArray(sl.blocks) ? sl.blocks : []).some((bk) => bk && bk.type === 'diagram')) {
    const _bk = (sl.blocks || []).find((bk) => bk && bk.type === 'diagram' && bk.strip !== undefined);
    const _raw = sl.strip !== undefined ? sl.strip : (_bk ? _bk.strip : undefined);
    const _st = typeof _raw === 'string' ? _raw : (_raw && typeof _raw === 'object' ? _raw.text : '');
    const _sn = [...String(_st || '').replace(/\s/g, '')];
    const _same = (x) => typeof x === 'string' && x.replace(/\s/g, '') === _sn.join('');
    if (_sn.length < 8) bad(w, `圖解頁缺橫幅（strip，至少 8 字）：圖解的節點只有標籤，觀眾不看備忘稿時讀不到「所以呢」；用一句完整的話寫出這張圖的結論，寫在頁面層級的 strip（v10.14 必修）`);
    else if (_same(sl.title) || _same(sl.lead)) bad(w, `圖解頁的橫幅（strip）不可以和標題或重點句相同：橫幅要補標題與重點句沒說的那一句「所以呢」`);
  }
  if (!sl.notes) bad(w, '缺 notes（每個內容頁都要有 200–300 字講者備忘稿）');
  else {
    const nn = [...String(sl.notes).replace(/\s/g, '')].length;
    _noteRows.push(`第 ${deckPage(i)} 頁 ${nn}`);
    // v10.14（D）：過場問句要放在備忘稿結尾（spec.md 的 bridge 本來就這樣規定，但沒有程式檢查，結果 7/10 篇在問句後面又接一句總結，
    // 總結句拿掉就低於 200 字，等於拿它來湊字數）。限制：只檢查最後一個字是「？」，不檢查問句內容是否對應 bridge。
    // v10.25（C）：放寬成「問句，或過場詞開頭的陳述句」。每頁都用問句收尾，40 分鐘聽下來很單調（曾有一份 38 頁的簡報，每頁都用「那…？」收尾）；
    // 沒有過場詞的總結句仍擋（v10.14 要防的「用總結句湊字數」）。限制：不檢查陳述句是否真的對應 bridge。
    if (i !== _lastContentIdx && !noteEndsWithBridge(String(sl.notes))) bad(`${w}（第 ${deckPage(i)} 頁「${sl.title}」）`, `備忘稿最後一句必須是過場：以「？」結尾的問句，或以過場詞（${BRIDGE_CUES.join('、')}）開頭的陳述句；把這頁的 bridge 放在備忘稿結尾，後面不要再接總結句；字數不夠就在過場之前補實質內容（例子、比喻、白話解釋），不要用總結句湊字數（v10.14、v10.25）`);
    if (i !== _lastContentIdx) _noteEnds.push(/[？?]\s*$/.test(String(sl.notes)));
    if (nn < 200 || nn > 300) bad(`${w}（第 ${deckPage(i)} 頁「${sl.title}」）`, `講者備忘稿 ${nn} 字，必須 200–300 字（${nn < 200 ? '還缺約 ' + (200 - nn) : '超出約 ' + (nn - 300)} 字）`);
  }
  if (sl.plan !== undefined && (!sl.plan || typeof sl.plan !== 'object' || Array.isArray(sl.plan) || Object.keys(sl.plan).some((k) => !['role', 'evidence', 'source', 'takeaway', 'illus'].includes(k) || typeof sl.plan[k] !== 'string'))) bad(w, 'plan 要寫成 { "role": 敘事角色, "evidence": 證據／出處, "source": 畫面上的來源文字（選填）, "takeaway": 不看備忘稿的結論, "illus": 插圖要幫觀眾記住什麼 }，每項都是文字（只給規劃表用，不上畫面）');
  {   // 議題 #8：plan.source 寫了就要真的在畫面上；「摘要所述」這類沒說是哪份資料的寫法只提醒
    const flat = (t) => String(t).replace(/\s/g, ''), shown = require('./deck_terms.js').strings(sl, []), src = sl.plan && typeof sl.plan.source === 'string' ? flat(sl.plan.source) : '';
    if (src && !shown.some((t) => flat(t).includes(src)) && !flat(shown.join('')).includes(src)) bad(w, `plan.source 寫了來源「${sl.plan.source}」，但這頁畫面上找不到這段字：把它寫進卡片、重點句或橫幅；來源只放講稿就刪掉 plan.source`);
    const vague = [...shown, src].map((t) => flat(t).match(VAGUE_SOURCE)).find(Boolean);
    if (vague) console.warn(`⚠ [ppt4g 提醒] ${w}：畫面寫「${vague[0]}」，觀眾不知道是哪一份資料。要標來源就寫具體名稱（例如「2025 年客服信件紀錄」），不需要讓觀眾看到就移到備忘稿`);
  }
  if (typeof sl.ask !== 'string' || [...sl.ask.trim()].length < 6) bad(w, `缺 ask：每個內容頁都要先寫出「這一頁要回答的問題」（6 字以上，例如「一個中心如何連接許多周邊？」），再決定這頁的版面${(sl.blocks || []).some((b) => b.type === 'diagram') ? '；圖解頁再對照 references/diagrams.md 的問題對照表選圖解類型' : ''}`);
  (sl.blocks || []).forEach((b, j) => {
    const bw = `${w}.blocks[${j}]`;
    if (!BLOCKS[b.type]) { bad(bw, `不認得的 type「${b.type}」（可用：${Object.keys(BLOCKS).join('、')}）`); return; }
    BLOCKS[b.type].need.forEach((k) => { if (b[k] === undefined) bad(bw, `${b.type} 缺 ${k}`); });
    if (b.type === 'diagram' && typeof D[b.kind] !== 'function') bad(bw, `不認得的圖解 kind「${b.kind}」（見 SKILL.md 的圖解類型清單）`);
    if (b.type === 'diagram' && typeof D[b.kind] === 'function') DS.validate(b).forEach((m) => bad(bw, `圖解「${b.kind}」${m}`));
    if (b.type === 'diagram' && !['net', 'sync', 'hub', 'stack', 'tree', 'pyramid', 'onion', 'anatomy', 'journey', 'stairs', 'cycle', 'balance', 'quadrant', 'swimlane', 'venn', 'roadmap', 'flywheel', 'decision', 'kpi', 'transform', 'mindmap', 'honeycomb', 'bridge', 'process', 'timelineV', 'gantt', 'org', 'swot', 'fishbone', 'waterfall', 'radar', 'sequence', 'state', 'dataflow', 'harvey', 'graph', 'spectrum', 'raci', 'dialog', 'matching', 'dumbbell', 'bubble', 'zoom', 'curve', 'sankey', 'share', 'iceberg', 'treemap', 'valuechain', 'forces', 'horizons', 'pictogram', 'gauge', 'heatmap', 'matrix'].includes(b.kind)) bad(bw, `「${b.kind}」不是可直接用的圖解`);
  });
  // v10.7.0 強制選型：每個圖解頁都要寫 pick（問題群組＋理由），kind 必須屬於該群組；群組有 2 個以上候選時，理由要寫為什麼不選同組其他候選（v10.8.0 起規則在 ppt4g.js 的 pickCheckPage）
  { const dg = (Array.isArray(sl.blocks) ? sl.blocks : []).filter((b) => b && b.type === 'diagram' && KIND_GROUP[b.kind]);
    if (dg.length) { const r = V.pickSplit(V.pickCheckPage(dg, sl.pick)); r.hard.forEach((m) => bad(w, m)); r.soft.forEach((m) => console.log(`⚠ 圖解選型（只提醒）：${w}：${m}`)); }   // v10.34：理由類只提醒
    else if (sl.pick !== undefined || sl.firstOk !== undefined || sl.variantOk !== undefined) bad(w, 'pick／firstOk／variantOk 只用在圖解頁；這頁沒有圖解區塊，請刪掉');
  }
});
// ---------- 插圖：SVG 自動轉 PNG；張數、候選頁、版面衝突、檔案存在 ----------
const _abs = (f) => (path.isAbsolute(f) ? f : path.resolve(path.dirname(path.resolve(specFile)), f));
let _illusTmp = null, _illusN = 0;
function _convertIllus(il, where) {
  if (!il || il.file || !il.svg) return;
  const svg = _abs(il.svg);
  // 轉出的 PNG 放暫存資料夾，不寫回 SVG 旁邊（v10.10.0：避免建範例時改到 assets/example 的圖）
  if (!_illusTmp) { _illusTmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'ppt4g-illus-')); process.on('exit', () => { try { fs.rmSync(_illusTmp, { recursive: true, force: true }); } catch (e) {} }); }
  const png = path.join(_illusTmp, (_illusN++) + '_' + path.basename(svg).replace(/\.svg$/i, '') + '.png');
  if (!fs.existsSync(svg)) return;   // 找不到檔案由 analyze 回報
  // v10.26：PPT4G_SVG_CACHE＝快取資料夾（只給 smoke.sh 用，一般建置不設）：同一份 SVG＋主題＋轉檔程式轉出的 PNG 位元組相同，第二次起直接複製，省掉每次約 1.5 秒的 sharp 調色盤壓縮；轉檔失敗不寫快取
  const cdir = process.env.PPT4G_SVG_CACHE, thArg = meta.theme && meta.theme !== '葡萄紫' ? ['--theme=' + meta.theme] : [];
  let ckey = null;
  if (cdir) {
    const h = require('crypto').createHash('sha256');
    [svg, path.join(__dirname, 'scripts', 'svg2png.js'), path.join(__dirname, 'ppt4g.js'), path.join(__dirname, 'themes.json')].forEach((f) => h.update(fs.readFileSync(f)).update('\0'));
    ckey = path.join(cdir, h.update(thArg.join(' ')).digest('hex') + '.png');
    if (fs.existsSync(ckey)) { fs.copyFileSync(ckey, png); il.file = png; return; }
  }
  try {
    const gl = (() => { try { return require('child_process').execSync('npm root -g', { encoding: 'utf8' }).trim(); } catch (e) { return ''; } })();
    require('child_process').execFileSync(process.execPath, [path.join(__dirname, 'scripts', 'svg2png.js'), svg, png].concat(thArg), { env: Object.assign({}, process.env, { NODE_PATH: [process.env.NODE_PATH, gl].filter(Boolean).join(path.delimiter) }), stdio: 'pipe' });
    il.file = png;
    if (ckey) { try { fs.mkdirSync(cdir, { recursive: true }); const t = ckey + '.' + process.pid; fs.copyFileSync(png, t); fs.renameSync(t, ckey); } catch (e) { /* 快取寫不進去就算了，不影響建置 */ } }
  } catch (e) { bad(where, `插圖 SVG 轉 PNG 失敗：${String((e.stderr && e.stderr.toString()) || e.message).trim().split('\n').slice(-2).join(' ')}`); }
}
(spec.slides || []).forEach((sl, i) => _convertIllus(sl.illus, `slides[${i}]`));
_convertIllus(meta.outlineIllus, 'meta.outlineIllus');   // 大綱頁的情境插圖
const _ir = IR.analyze(spec, { fileOf: _abs, exists: fs.existsSync });
// 數字千分位：4 位以上的數字必須有逗號（年份、標準編號、0 開頭的號碼、meta.numOk 列出的編號、英數代號、小數位除外；見 numIsCode）
// v10.27：網址（有 http(s):// 或「網域/路徑」）先遮掉再比對，x.com/帳號/status/2128026328871952420 這類路徑裡的長數字不擋；網址只認半形字元，緊接的中文不會被一起遮掉
(function thousands() {
  const re = /(?<![0-9A-Za-z_\-.,$#])(\d{4,})(?![0-9A-Za-z_\-])/g;
  const url = /https?:\/\/[\x21-\x7E]+|\b[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}\/[\x21-\x7E]*/g;
  const SKIP = ['file', 'svg', 'alt', 'output', 'dataLabelFormatCode', 'valAxisLabelFormatCode', 'plan'];   // plan 只給規劃表用，不上畫面
  const hits = [];
  const scan = (str, p) => { const t = str.replace(url, ' '); let m; re.lastIndex = 0; while ((m = re.exec(t))) { const n = m[1]; if (numIsCode(t, m.index, n)) continue; hits.push(`${p}：「${n}」→ ${n.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`); } };
  // skip＝要略過的欄位名（slides 略過檔名、圖片說明、格式碼；封面與結尾頁全查）
  const walk = (o, p, skip) => {
    if (typeof o === 'string') scan(o, p);
    else if (Array.isArray(o)) o.forEach((x, i) => walk(x, `${p}[${i}]`, skip));
    else if (o && typeof o === 'object') Object.entries(o).forEach(([k, x]) => { if (!skip.includes(k)) walk(x, `${p}.${k}`, skip); });
  };
  walk(spec.slides || [], 'slides', SKIP); walk(meta.cover, 'meta.cover', []); walk(meta.closing, 'meta.closing', []);
  hits.slice(0, 12).forEach((h) => bad('數字千分位', h));
  if (hits.length > 12) bad('數字千分位', `還有 ${hits.length - 12} 處`);
  if (hits.length) bad('數字千分位', '若其中有編號、不是數量，不要加逗號，改在 meta.numOk 寫 {"數字":"理由"}');
})();
// 版面多樣性：頁數一多，不能每頁都是卡片列舉。主區塊＝頁內第一個非 stat 的區塊（圖解以「diagram:圖解類型」計）。
(function variety() {
  const pages = (spec.slides || []).map((sl, i) => ({ sl, i })).filter((p) => p.sl.layout !== 'section' && Array.isArray(p.sl.blocks) && p.sl.blocks.length);
  const kindOf = (sl) => { const b = sl.blocks.find((x) => x.type !== 'stat') || sl.blocks[0]; return b.type === 'diagram' ? 'diagram:' + b.kind : b.type; };
  const n = pages.length; if (n < 4) return;
  const kinds = pages.map((p) => kindOf(p.sl)), no = (p) => `第 ${p.i + 1} 張`;
  const cardsIdx = pages.filter((p, j) => kinds[j] === 'cards');
  const cap = Math.max(2, Math.floor(n * 0.3));
  if (n >= 5 && cardsIdx.length > cap) bad('版面多樣性', `內容頁 ${n} 頁中有 ${cardsIdx.length} 頁以卡片（cards）為主區塊（${cardsIdx.map(no).join('、')}），上限 ${cap} 頁；請對照 SKILL.md「圖解速選」，把有順序、因果、層級、對照、循環、關係的頁面改成流程、對照、時間軸、圖表或圖解類型`);
  for (let j = 1; j < n; j++) if (kinds[j] === kinds[j - 1]) bad('版面多樣性', `${no(pages[j - 1])}與${no(pages[j])}連續兩頁都是「${kinds[j]}」；相鄰兩頁要換不同版面（圖解類型不同才算不同）`);
  const need = n >= 6 ? Math.min(8, 3 + Math.floor(n / 5)) : 0, have = new Set(kinds).size;
  if (have < need) bad('版面多樣性', `內容頁 ${n} 頁只用了 ${have} 種版面（${[...new Set(kinds)].join('、')}），至少要 ${need} 種；請加入流程、對照、時間軸、圖表、數字卡或圖解類型`);
  // 可合併提醒（警告，不擋建置）：連續 3 頁以上屬於同一章節、每頁只有 1 個區塊、且都不是圖表或表格＝這幾頁大概可以併成一頁講完。
  // 一頁一個論證比一頁一個名詞有力；併頁之後版面放得下更多內容（見 SKILL.md「內容原則」）。
  // v10.0.1：圖解、圖表、表格本身就是一整頁的內容，不算偏薄；只看「內容少的區塊」：卡片少於 3 張、流程少於 3 步、對照、時間軸少於 3 個節點。
  // （v10.0.0 只看區塊數，任何連續 3 頁圖解頁都會觸發，10 頁的簡報響了 3 次，誤報太多會讓人習慣忽略。）
  const sparse = (b) => (b.type === 'cards' && (b.items || []).length < 3) || (b.type === 'flow' && (b.steps || []).length < 3) || b.type === 'compare' || (b.type === 'timeline' && (b.items || []).length < 3);
  const thin = (p) => p.sl.blocks.length <= 1 && p.sl.blocks.every(sparse);
  let run = [];
  const flush = () => {
    if (run.length >= 3) console.error(`⚠ [ppt4g 建議] ${run.map(no).join('、')} 同屬「${run[0].sl.section || '同一節'}」且每頁只有一個內容少的區塊（2 張卡片、2 步流程或左右對照），內容偏薄；考慮併成 1–2 頁（例如改用 cards 的「標籤＋說明」雙段落、compare 或 matrix 比較矩陣），讓每一頁講完一個完整論證。`);
    run = [];
  };
  pages.forEach((p) => { if (thin(p) && (!run.length || run[0].sl.section === p.sl.section)) run.push(p); else { flush(); if (thin(p)) run = [p]; } });
  flush();
})();
// v10.7.0 強制選型（整份層級）：①位置偏誤（v10.34 起只提醒）：選到「本份建議順序第一個」的頁數超過一半（圖解頁 4 頁以上才檢查；寫了 firstOk 的頁不算）；②變體輪替：同一圖解類型用兩次時，有變體的類型要換變體（不換要寫 variantOk）。
(function pickGate() {
  const pgs = [];
  (spec.slides || []).forEach((sl, i) => { if (sl.layout === 'section' || !Array.isArray(sl.blocks)) return;
    const dg = sl.blocks.filter((b) => b && b.type === 'diagram' && KIND_GROUP[b.kind]); if (!dg.length) return;
    pgs.push({ sl, i, dg, no: deckPage(i), pick: sl.pick, firstOk: sl.firstOk, variantOk: sl.variantOk }); });
  { const r = V.pickSplit(V.pickCheckDeck(pgs, (spec.meta && spec.meta.title) || '')); r.hard.forEach((m) => bad('圖解選型', m)); r.soft.forEach((m) => console.log('⚠ 圖解選型（只提醒）：' + m)); V.pickQuiet(); }   // 會補上每個元素的 g（pick.group）與 mine（這頁選用的圖解）
  // --check 不會實際畫圖解（ppt4g.js 的 checkDiagramVariety 看不到頁面），所以這裡依規格檔補上同樣的次數與種類門檻；完整建置時由 ppt4g.js 檢查
  if (CHECK_ONLY) { const cnt = {}; pgs.forEach((p) => p.dg.forEach((b) => { (cnt[b.kind] = cnt[b.kind] || []).push(p.no); }));
    Object.entries(cnt).forEach(([k, a]) => { if (a.length > 2) bad('圖解選型', `圖解類型「${k}」用了 ${a.length} 次（第 ${a.join('、')} 頁），同一圖解類型最多 2 次`); });
    const need = pgs.length >= 9 ? 5 : pgs.length >= 6 ? 4 : pgs.length >= 3 ? 3 : 0, kn = Object.keys(cnt).length;
    if (need && kn < need) bad('圖解選型', `圖解頁有 ${pgs.length} 頁卻只用了 ${kn} 種圖解類型（${Object.keys(cnt).join('、')}），至少要 ${need} 種`); }
  // --check／建置時印出：每頁同組候選（本份建議順序）與本份還沒用過的類型，讓選型有比較的依據
  if (pgs.length) {
    const lines = pgs.map((p) => { const g = p.g || (p.dg[0] && KIND_GROUP[p.dg[0].kind]); return `  第 ${p.no} 頁｜群組「${g}」｜用 ${(p.mine || p.dg[0]).kind}｜本份建議順序：${groupOrder(g).join(' > ')}`; });
    console.log('選型比較（同組候選，順序＝本份建議順序，一直選第一個＝位置偏誤）：\n' + lines.join('\n'));
    if (pgs.length >= 4) { const used = new Set(pgs.flatMap((p) => p.dg.map((b) => b.kind))); console.log('本份還沒用過的圖解類型：' + Object.keys(KIND_GROUP).filter((k) => !used.has(k)).join('、')); }
  }
})();
_ir.problems.forEach((m) => problems.push(m));
if (DRAFT) {   // 草稿：只略過還沒到那一步的三類，其餘照樣列成必修；插圖檔還沒畫的先用範例圖佔位，讓後面的版面檢查跑得完（--check 不寫檔）
  const skip = /^meta\.planConfirmed：|^meta\.planSnapshot：|找不到插圖檔/, later = problems.filter((m) => skip.test(m)), keep = problems.filter((m) => !skip.test(m));
  problems.length = 0; problems.push(...keep);
  if (later.length) console.log(`草稿檢查：先略過 ${later.length} 項（規劃確認、快照、插圖檔），正式 --check 與建置時仍會擋`);
  [meta.outlineIllus, ...(spec.slides || []).map((s) => s.illus)].forEach((il) => { if (il && !(il.file && fs.existsSync(_abs(il.file)))) il.file = path.join(__dirname, 'assets', 'example', 'illus_example.png'); });
}
if (problems.length) { console.error('規格有 ' + problems.length + ' 個問題：\n - ' + problems.join('\n - ')); process.exit(1); }

{ const pd = planDiff(meta.planSnapshot, spec);   // v10.25（B）：與規劃快照的差異（只列出、不擋；交付時 deliver.py --spec 也會列出）
  if (pd.lines.length) console.log(`與規劃快照（${pd.frozenAt || '日期未記'}）的差異 ${pd.lines.length} 項（只列出、不擋；交付摘要會列給使用者看）：\n  - ` + pd.lines.join('\n  - '));
  else if (!DRAFT) console.log('與規劃快照沒有差異（配色、比例、章節、頁數、每頁區塊、插圖、數字卡）'); }
if (_noteRows.length) console.log('備忘稿字數（需 200–300）：' + _noteRows.join('、'));
{ const q = _noteEnds.filter(Boolean).length;   // v10.25（C）：只提醒、不擋
  if (_noteEnds.length >= 6 && q / _noteEnds.length > 0.6) console.log(`⚠ 過場句型單調：${_noteEnds.length} 頁備忘稿有 ${q} 頁以問句收尾（${Math.round(q / _noteEnds.length * 100)}%，超過 60%）；連續聽到「那…？」會很單調，部分頁改用過場詞開頭的陳述句（${BRIDGE_CUES.slice(0, 5).join('、')}…），例如「接下來看決策引擎怎麼讓 IDE 重生。」`); }
console.log(_ir.info);
_ir.notes.forEach((m) => console.log('注意：' + m));
// 圖解選型對照（問題 → 圖解類型），讓人一眼看出每頁為何選這種圖
const _dg = []; (spec.slides || []).forEach((sl, i) => (sl.blocks || []).forEach((b) => { if (b.type === 'diagram') _dg.push(`  第 ${deckPage(i)} 頁「${sl.title}」｜${sl.ask}｜→ ${b.kind}`); }));
if (_dg.length) console.log('圖解選型（問題 → 圖解類型）：\n' + _dg.join('\n'));
if ((meta.aspect || 'x') === '4:3') {   // 偏橫的圖解在 4:3 不會被拉高，留白較多：只提醒，不擋建置
  const _wide = []; (spec.slides || []).forEach((sl, i) => (sl.blocks || []).forEach((b) => { if (b.type === 'diagram' && SHAPES.shape[b.kind] === '偏橫') _wide.push(`第 ${deckPage(i)} 頁 ${b.kind}`); }));
  if (_wide.length) console.log(`⚠ 4:3：以下圖解類型偏橫，畫面下方會留白（${_wide.join('、')}）；可改用偏直或通用的圖解類型，或維持 16:9。各類型外形見 SKILL.md「圖解速選」`);
}

// 脫稿可讀（只提醒、不擋）：卡片／流程／對照的內文過短，觀眾不看備忘稿就看不懂這一頁；
// v9.31：內文太長（可能溢出卡片底緣）也提醒。上限來自實際渲染量測（body 32pt，逐頁加長內文、量卡片底緣）：
// 各比例、張數、有無橫幅各一個上限（取「剛好放得下」的字數再打 85 折，留給標點與換行浪費）。
// 注意：建置關卡只擋「壓到最下方備忘稿區」的溢出；卡片內文溢出卡片底緣但沒碰到備忘稿區時關卡不會擋，只能靠這個提醒與審稿。
(() => {
  const short = [], long = [], MIN = 15, MIN_FLOW_ILLUS = 10;   // v10.14：卡片／對照 15 字（對齊「約 15–25 字」指引）；flow 旁邊有插圖時每步上限 12 字（實測 14 字起出現孤字），門檻降到 10
  const asp = meta.aspect || '16:9';
  const CAP = { '16:9': { n2: [100, 65], n3: [50, 30], n4: [25, 10], n6: [10, 10] }, '4:3': { n2: [100, 100], n3: [60, 60], n4: [50, 25], n6: [15, 10] } };   // [無橫幅, 有橫幅]
  const CAP_ILLUS = { '16:9': { n2: 65, n3: 25 }, '4:3': { n2: 65, n3: 35 } };   // 旁邊有插圖（卡片縮到左側 12.4 吋）
  const CAP_CMP = { '16:9': 100, '4:3': 150 };   // 左右對照每側
  const cap = (n, cols, sl) => {
    if (n < 2 || (cols !== undefined && n === 4 && cols !== 2)) return null;
    const k = n >= 5 ? 'n6' : 'n' + n, t = CAP[asp] || CAP['16:9'], v = t[k][sl.strip ? 1 : 0];
    return sl.illus && CAP_ILLUS[asp][k] !== undefined ? Math.min(v, CAP_ILLUS[asp][k]) : v;
  };
  const len = (t) => String(t || '').replace(/\s/g, '').length;
  (spec.slides || []).forEach((sl, i) => (sl.blocks || []).forEach((b) => {
    let items = [], limit = null;
    if (b.type === 'cards' || b.type === 'flow') {
      items = (b.items || b.steps || []).map((x) => x.body || '');
      if (b.type === 'cards') limit = cap(items.length, b.cols, sl);
    } else if (b.type === 'compare') { items = [b.left, b.right].filter(Boolean).map((x) => x.body || ''); limit = (CAP_CMP[asp] || 100) * (sl.illus ? 0.65 : 1); }
    const minLen = b.type === 'flow' && sl.illus ? MIN_FLOW_ILLUS : MIN;
    const n = items.filter((t) => len(t) < minLen).length;
    if (items.length && n) short.push(`第 ${deckPage(i)} 頁 ${n}/${items.length} 項`);
    const m = limit ? items.filter((t) => len(t) > limit).length : 0;
    if (m) long.push(`第 ${deckPage(i)} 頁 ${m}/${items.length} 項（上限 ${Math.round(limit)} 字）`);
  }));
  if (short.length) console.log(`⚠ 脫稿可讀：以下頁面的卡片／流程／對照內文偏短（卡片與對照少於 ${MIN} 字；流程旁邊有插圖時少於 ${MIN_FLOW_ILLUS} 字）（${short.join('、')}）；觀眾不看備忘稿要能看懂這頁，請把內文寫成一句完整的話（約 15–25 字），名詞第一次出現就在原位註解（v9.31：未註解是必修）`);
  if (long.length) console.log(`⚠ 內文過長：以下卡片／對照內文超過該排法在 ${asp} 放得下的字數，會溢出卡片底緣（${long.join('、')}）；建置關卡不一定擋得下。字型不縮：改用「兩張並排」或對照、拆成兩頁，或把內容移到橫幅（strip）`);
})();

// 專有名詞首次出現沒有就地註解、術語預算超標、meta.deckTerms／meta.problem 缺漏都是必修（上方 problems）；這裡只印摘要與「從未出現」提示
(() => {
  const r = require('./deck_terms.js').check(spec, deckPage);
  if (meta.problem) console.log('開場問題（meta.problem）：' + String(meta.problem).trim());
  if (r.budget && r.budget.length) console.log('術語預算（每頁新名詞，上限 2、第一個內容頁 0）：' + r.budget.map((b) => `第 ${b.page} 頁 ${b.terms.length}（${b.terms.join('、')}）`).join('；'));
  r.warnings.forEach((m) => console.log('⚠ 專有名詞：' + m));
})();

// ---------- 建置 ----------
const abs = (f) => (path.isAbsolute(f) ? f : path.resolve(specDir, f));
const out = V.ENV('OUT') ? path.resolve(V.ENV('OUT'), path.basename(meta.output || 'deck.pptx')) : abs(meta.output || 'deck.pptx');   // PPT4G_OUT 可覆寫輸出資料夾
const sections = meta.sections || [];
(async () => {
  V.create({ title: meta.title, author: (meta.cover && meta.cover.author) || '', sections, animate: meta.animate === undefined ? true : meta.animate, theme: meta.theme || undefined, aspect: meta.aspect || '16:9', notesOnSlide: meta.notesOnSlide !== false });
  const cv = meta.cover || {};
  V.cover({ title: cv.title || [meta.title], author: cv.author, date: cv.date, sub: cv.sub || [] });
  if (sections.length) V.outline(sections, { illus: meta.outlineIllus && meta.outlineIllus.file ? { file: abs(meta.outlineIllus.file), alt: meta.outlineIllus.alt || '大綱情境' } : undefined });   // 大綱頁必須有情境插圖（缺少會在建置前被 illus_rules 擋下）

  const runtimeProblems = [];
  for (const sl of spec.slides) {
    if (sl.layout === 'section') { V.section(sl.title, sl.desc || '', { section: sl.section }); continue; }
    const s = V.page(sl.title, sl.lead, { icon: sl.icon, accent: sl.accent, notes: sl.notes, section: sl.section, pick: sl.pick, firstOk: sl.firstOk, variantOk: sl.variantOk });
    const stripText = typeof sl.strip === 'string' ? sl.strip : sl.strip && sl.strip.text;
    const stripColor = sl.strip && typeof sl.strip === 'object' ? sl.strip.color : undefined;
    const blocks = sl.blocks || [];
    const hasDiagram = blocks.some((b) => b.type === 'diagram');
    const z = V.zone(!!stripText);
    // 4:3 的內容區比 16:9 高（9.4 吋 vs 5.65 吋）：圖表、流程、表格、數字卡、圖解隨內容區加高；卡片與對照最多加高 1.4 倍並垂直置中（再高就只是更空的大方塊）。16:9 時 K=1，行為與以前相同。
    const KFULL = V.zone(false).h / 5.65, EX2 = (V.zone(false).h - 5.65) / 2, TOP = V.LAYOUT.top;
    const grow = (base, cap = 1.4) => Math.min(z.h, base * Math.min(KFULL, cap)), midY = (h) => TOP + (KFULL > 1 ? (z.h - h) / 2 : 0);
    for (const b of blocks) {
      const { type, ...o } = b;
      if (type === 'cards') {
        const { items, ...rest } = o;
        const cc = rest.cols || (items.length <= 3 ? items.length : (items.length === 4 ? 2 : 3)), base = stripText || Math.ceil(items.length / cc) === 1 ? 4.2 : 5.4, ch = rest.h !== undefined ? rest.h : (rest.fit === false ? grow(base) : z.h);   // v10.0.1：卡片高度跟著內容走（fit）時，可用高度就是整個內容區；只有 fit:false 撐滿時才用 1.4 倍上限（避免又高又空）
        V.cards(s, items, Object.assign({ y: midY(ch), h: KFULL > 1 || stripText ? ch : undefined }, stripText ? {} : { center: 'zone' }, sl.illus ? { w: IR.SIDE_W } : {}, rest));
      } else if (type === 'flow') {
        const { steps, y, ...rest } = o;
        V.flow(s, y === undefined ? TOP : y, steps, Object.assign({ h: z.h }, sl.illus ? { w: IR.SIDE_W } : {}, rest));   // 卡片高度由 V.flow 依內容決定並在 z.h 內置中
      } else if (type === 'compare') {
        const { left, right, y, h, ...rest } = o;
        const chh = h !== undefined ? h : (rest.fit === false ? grow(stripText ? 4.2 : 5.65) : z.h);   // v10.0.1：同 cards
        V.compare(s, y === undefined ? midY(chh) : y, chh, left, right, Object.assign(sl.illus ? { w: IR.SIDE_W } : {}, rest));
      } else if (type === 'timeline') {
        const { items, y, ...rest } = o;
        V.timeline(s, y === undefined ? TOP + 0.35 + EX2 : y, items, Object.assign(sl.illus ? { w: IR.SIDE_W } : {}, rest));
      } else if (type === 'stat') {
        const { num, label, slot, x, y, w, h, ...rest } = o;
        const sh_ = h === undefined ? (z.h - 0.35) / 2 : h;   // 兩張數字卡上下排滿內容區（16:9＝2.65 吋，4:3 更高），與同頁圖表等高
        const yy = y !== undefined ? y : (slot === 2 ? TOP + sh_ + 0.35 : TOP);
        V.stat(s, x === undefined ? 13.4 : x, yy, w === undefined ? 5.35 : w, sh_, num, label, rest);
      } else if (type === 'chart') {
        const { kind, data, ...rest } = o;
        V.chart(s, kind || 'bar', data, Object.assign({ y: TOP, h: z.h }, rest));
      } else if (type === 'table') {
        const { rows, colW, y, rowH, fs } = o;
        V.table(s, rows, colW, y === undefined ? TOP : y, rowH || 0.6, fs || 28, undefined, Math.min(KFULL, 1.5));   // 4:3：放得下才加高列高，字級不變
      } else if (type === 'diagram') {
        const { kind, ...rest } = o;
        // 4:3 的內容區比 16:9 高：圖解不硬拉到底，依外形分類（diagram_shapes.json）限制高度並垂直置中；區塊自己傳 h／y 時以區塊為準
        const shp = SHAPES.shape[kind], dh = rest.h === undefined && rest.y === undefined && KFULL > 1 && shp ? Math.min(z.h, 5.65 * SHAPES.cap[shp]) : undefined;
        const fit = dh !== undefined && dh < z.h - 0.05 ? { h: dh, y: TOP + (z.h - dh) / 2 } : {};
        const sideW = sl.illus && rest.w === undefined ? { w: IR.SIDE_W } : {};   // 圖解頁有插圖：主體縮到 12.4 吋，插圖在右側
        try { V.grouped(s, () => D[kind](s, Object.assign({}, stripText ? { strip: stripText } : {}, fit, sideW, rest))); }
        catch (e) { runtimeProblems.push(`slides[${spec.slides.indexOf(sl)}].blocks[${blocks.indexOf(b)}]：${DS.explainRuntime(b, e)}`); }
      }
    }
    if (sl.illus) {
      const small = !!stripText;
      const dgPage = blocks.some((bb) => bb.type === 'diagram') && KFULL > 1 && !small;   // 4:3 圖解頁：插圖與（已置中的）圖解同高度置中
      V.illus(s, abs(sl.illus.file), Object.assign(dgPage ? { y: TOP + (z.h - 3.92) / 2 } : {}, small ? { x: 15.0, y: TOP + EX2, w: 3.75, h: V.zone(true).h - EX2 * 2 } : {}, { alt: sl.illus.alt || '' }, sl.illus.x !== undefined ? { x: sl.illus.x } : {}, sl.illus.y !== undefined ? { y: sl.illus.y } : {}, sl.illus.w !== undefined ? { w: sl.illus.w } : {}, sl.illus.h !== undefined ? { h: sl.illus.h } : {}));
    }
    if (stripText && !hasDiagram) V.footStrip(s, stripText, stripColor);
  }
  if (runtimeProblems.length) { console.error('圖解建置有 ' + runtimeProblems.length + ' 個問題：\n - ' + runtimeProblems.join('\n - ')); process.exit(1); }
  {   // 結尾頁：有預期的問與答就依每頁容量分頁（16:9 每頁 3 題、4:3 每頁 4 題），每頁各呼叫一次 V.closing（--only 選頁才能單獨重建）
    const cl = Object.assign({ sub: 'Q&A' }, meta.closing || {}), qaAll = Array.isArray(cl.qa) ? cl.qa : [];
    delete cl.qa;
    if (!qaAll.length) V.closing(cl);
    else for (let i = 0, n = V.qaPerPage(); i < qaAll.length; i += n) V.closing(Object.assign({}, cl, { qa: qaAll.slice(i, i + n), cont: i > 0 }));
  }

  if (CHECK_ONLY) {
    // 建置期規則（標題／重點句長度、備忘稿字數、表格與圖表範圍）已在上面逐頁檢查並印出；這裡只回報結果
    V.checkDiagramVariety();
    const n = V.violations ? V.violations().length : 0;
    if (n) { console.error(`\n--check：共 ${n} 項必修，請修正後再建置。`); process.exit(1); }
    console.log(`--check：規格與建置期規則通過（${spec.slides.length} 頁內容）。${DRAFT ? `草稿可以產生規劃表：node make.js ${specFile} --plan-doc=規劃表.md` : `尚未渲染檢查；請執行 node make.js ${specFile} 做完整建置與關卡。`}`);
    return;
  }
  await V.save(out);
  console.log(`✔ 已建置並通過關卡：${out}（共 ${V.pageCount()} 頁）`);
  // 建置只代表通過關卡，還沒驗收：脫稿可讀測試完成、交付關卡（scripts/deliver.py）通過之前，這份檔案不能交給使用者。
  console.log(`⚠ 尚未驗收（檔案屬性標著「未驗收」）：每一頁都要由獨立審稿者（子代理或人工，不能自己審）做視覺檢查與「脫稿可讀」，匯入結果後再用交付關卡放行；沒有任何豁免，不要直接交付這個檔案。\n   python3 ${path.join(__dirname, 'scripts', 'readability_review.py')} prepare ${out} --spec=${path.resolve(specFile)}   # 沒有子代理可用就加 --pack，把待審包交給使用者；規格檔有 meta.source 會多一份原文比對指令\n   審稿結果用 readability_review.py import 匯入、補完紀錄後：python3 ${path.join(__dirname, 'scripts', 'deliver.py')} ${out} --spec=${path.resolve(specFile)}`);
})().catch((e) => { console.error(String(e.message || e)); process.exit(1); });

// 圖解文字溢出估算（lab() 內的 _checkOverflow）的斷言：逐字模擬折行、中文不拆字、英數整段不拆、多段各自字級。
// 用法：node maintaining/tests/check_overflow.js（在技能根目錄的上一層或根目錄皆可）
const path = require('path');
const root = path.resolve(__dirname, '../..');
const V = require(path.join(root, 'ppt4g.js')), D = require(path.join(root, 'diagrams.js'));
V.create({ title: '溢出估算測試' });
const fake = { addText() {}, addShape() {}, addImage() {} };
let fail = 0;
function warns(text, w, h, fs, extra) {
  const got = []; const orig = console.warn; console.warn = (m) => got.push(String(m));
  try { D.lab(fake, text, 0, 0, w, h, Object.assign({ fontSize: fs }, extra || {})); } finally { console.warn = orig; }
  return got;
}
function expect(name, cond) { if (!cond) { fail++; console.log('FAIL ' + name); } else console.log('ok   ' + name); }

expect('em 已匯出且校準（全形 1.0、小寫 0.6、大寫 0.72）', typeof V.em === 'function' && V.em('字') === 1 && Math.abs(V.em('a') - 0.6) < 1e-9 && Math.abs(V.em('A') - 0.72) < 1e-9);
expect('單行短文字不警告', warns('價值鏈', 3, 1, 28).length === 0);
expect('單行單段、框很矮也不警告（只是留白小）', warns('價值鏈', 3, 0.2, 28).length === 0);
expect('中文折成多行且超出框高 → 警告', warns('一二三四五六七八九十', 1.5, 1.0, 28).length === 1);
expect('同樣文字框夠高 → 不警告', warns('一二三四五六七八九十', 1.5, 2.2, 28).length === 0);
expect('舊算法會誤報的案例（9 個中文字、寬 3.9 吋、28pt 一行放得下）→ 不警告', warns('營運管理與支援流程', 3.9, 0.5, 28).length === 0);
const w1 = warns('Observability Platform', 3.2, 0.5, 28);
expect('英數整段不拆：兩個英文字只折成 2 行', w1.length === 1 && /估計 2 行/.test(w1[0]));
const w2 = warns('Observability', 1.4, 0.4, 28);
expect('單一英數段比整行還寬：像渲染器一樣在字中間硬折（不低估）', w2.length === 1 && !/估計 1 行/.test(w2[0]));
expect('多段各自字級：高度不夠 → 警告', warns([{ text: '標題', options: { fontSize: 36, breakLine: true } }, { text: '說明文字', options: { fontSize: 28 } }], 3, 0.6, 36).length === 1);
expect('多段各自字級：高度夠 → 不警告', warns([{ text: '標題', options: { fontSize: 36, breakLine: true } }, { text: '說明文字', options: { fontSize: 28 } }], 3, 1.2, 36).length === 0);
expect('字串內的換行也算換段', warns('第一行\n第二行\n第三行', 3, 0.8, 28).length === 1);
expect('警告訊息帶框寬與字級（方便對照）', /框寬 1\.50 吋、28pt/.test(warns('一二三四五六七八九十', 1.5, 1.0, 28)[0] || ''));
expect('空字串、缺尺寸不丟例外', (() => { try { warns('', 3, 1, 28); warns('字', undefined, undefined, 28); return true; } catch (e) { return false; } })());
expect('ctx 欄位不會傳進 V.T', (() => { let seen; const s = { addText(t, o) { seen = o; } }; D.lab(s, '字', 0, 0, 3, 1, { ctx: 'x' }); return seen && !('ctx' in seen); })());
// v10.5.0：references/diagrams.md「圖解文字安全字數」表與估算器對照——每格放得下、多一字就警告（以各類型範例內容，把該欄位下所有中文短字串一起加長）。
{
  const SC = require(path.join(root, 'diagram_schema.js'));
  const FILL = '營運管理流程資料模型系統服務平台客戶訂單庫存分析決策支援規劃執行監控優化整合';
  const cjk = /[一-鿿]/;
  const collect = (o, p, out) => { if (typeof o === 'string') { if (cjk.test(o) && o.length <= 12) out.push(p); } else if (Array.isArray(o)) o.forEach((x, i) => collect(x, p.concat(i), out)); else if (o && typeof o === 'object') for (const k in o) collect(o[k], p.concat(k), out); return out; };
  const keyOf = (p) => { for (let i = p.length - 1; i >= 0; i--) if (typeof p[i] === 'string') return p[i]; return '(item)'; };
  const setp = (o, p, v) => { let c = o; for (let i = 0; i < p.length - 1; i++) c = c[p[i]]; c[p[p.length - 1]] = v; };
  const overflowCount = (k, ex) => { let n = 0; const w = console.warn, e = console.error; const hit = (m) => { if (/溢出/.test(String(m))) n++; }; console.warn = hit; console.error = hit; try { D[k](V.page('標題標題', '重點句', { notes: '測'.repeat(220) }), JSON.parse(JSON.stringify(ex))); } finally { console.warn = w; console.error = e; } return n; };
  const TABLE = [['decision', 'tag', 3], ['venn', 'center', 4], ['kpi', 'num', 5], ['transform', 'items', 5], ['mindmap', 'label', 5], ['mindmap', 'kids', 5], ['transform', 'title', 6], ['fishbone', 'label', 6], ['sequence', 'actors', 6], ['stack', 'label', 7], ['sankey', 'label', 7], ['fishbone', 'items', 7], ['org', 'name', 8], ['gantt', 'label', 9]];
  for (const [k, key, safe] of TABLE) {
    const ps = collect(SC.EXAMPLES[k], [], []).filter((p) => keyOf(p) === key);
    const at = (n) => { const ex = JSON.parse(JSON.stringify(SC.EXAMPLES[k])); ps.forEach((p) => setp(ex, p, FILL.slice(0, n))); return overflowCount(k, ex); };
    expect(`安全字數表：${k}.${key} 有欄位可量`, ps.length > 0);
    expect(`安全字數表：${k}.${key} ${safe} 字不溢出、${safe + 1} 字溢出`, ps.length > 0 && at(safe) === 0 && at(safe + 1) > 0);
  }
}
// v10.6.0：有外框的節點（node()）溢出 → 必修（記進 violations）；沒有外框的標籤（lab() 預設）仍只是警告。
{
  const capErr = (fn) => { const got = []; const e = console.error, w = console.warn; console.error = (m) => got.push(String(m)); console.warn = () => {}; try { fn(); } finally { console.error = e; console.warn = w; } return got; };
  const before = () => V.violations().length;
  let b = before();
  const e1 = capErr(() => D.node({ addText() {}, addShape() {}, addImage() {} }, 0, 0, 2, 0.7, '一二三四五六七八九十一二三四', { fontSize: 36 }));
  expect('node 文字超出外框 → 必修（console.error 與 violations 都有）', e1.some((m) => /必修/.test(m) && /溢出/.test(m)) && before() === b + 1);
  b = before();
  const e2 = capErr(() => D.node({ addText() {}, addShape() {}, addImage() {} }, 0, 0, 6, 1.2, '短標籤', { fontSize: 36 }));
  expect('node 放得下 → 沒有必修', e2.length === 0 && before() === b);
  b = before();
  const e3 = capErr(() => D.lab({ addText() {}, addShape() {}, addImage() {} }, '一二三四五六七八九十', 0, 0, 1.5, 1.0, { fontSize: 28 }));
  expect('沒有外框的 lab() 溢出 → 仍只是警告，不進 violations', e3.length === 0 && before() === b);
  expect('framed 旗標不會傳進 V.T', (() => { let seen; D.lab({ addText(t, o) { seen = o; } }, '字', 0, 0, 3, 1, { framed: true }); return seen && !('framed' in seen); })());
}
// v10.16：dataflow 節點選填 sub（第二行說明）：照常建出、沒有 sub 時外觀與文字不變、太長的 sub 擋下（有外框，必修）。
{
  const capErr = (fn) => { const got = []; const e = console.error, w = console.warn; console.error = (m) => got.push(String(m)); console.warn = () => {}; try { fn(); } finally { console.error = e; console.warn = w; } return got; };
  const texts = []; const rec = { addText(t) { texts.push(t); }, addShape() {}, addImage() {} };
  const mk = (sub) => ({ nodes: [{ id: 'u', label: '使用者', sub, kind: 'ext' }, { id: 'p', label: '處理', sub, kind: 'proc' }, { id: 'd', label: '資料庫', sub, kind: 'store' }], edges: [{ from: 'u', to: 'p' }, { from: 'p', to: 'd' }], layout: [['u'], ['p'], ['d']] });
  const b0 = V.violations().length;
  const e0 = capErr(() => D.dataflow(rec, mk('先輸入一句話')));
  expect('dataflow 有 sub 且短 → 沒有必修，第二行說明有印出', e0.length === 0 && V.violations().length === b0 && texts.some((t) => Array.isArray(t) && t.some((r) => r && r.text === '先輸入一句話')));
  texts.length = 0;
  capErr(() => D.dataflow(rec, mk(undefined)));
  expect('dataflow 沒有 sub → 節點文字維持單一字串（外觀不變）', texts.length > 0 && texts.every((t) => typeof t === 'string'));
  const b1 = V.violations().length;
  const e1 = capErr(() => D.dataflow(rec, mk('這是一段非常非常長的說明文字用來測試節點放不下的時候會被擋下來而不是默默溢出到框外面去')));
  expect('dataflow 的 sub 太長 → 必修（有外框的節點溢出）', e1.some((m) => /必修/.test(m) && /溢出/.test(m)) && V.violations().length > b1);
}
// v10.16：cycle 節點的 sub 程式本來就支援（只是文件沒寫）：3–5 步各帶 8 字說明都放得下。
{
  const capErr = (fn) => { const got = []; const e = console.error, w = console.warn; console.error = (m) => got.push(String(m)); console.warn = (m) => got.push(String(m)); try { fn(); } finally { console.error = e; console.warn = w; } return got; };
  const rec = { addText() {}, addShape() {}, addImage() {} };
  [3, 4, 5].forEach((n) => {
    const b = V.violations().length;
    const got = capErr(() => D.cycle(rec, { center: '循環', steps: Array.from({ length: n }, (_, i) => ({ label: '步驟' + (i + 1), sub: '先讀三篇範例做' })) }));
    expect(`cycle ${n} 步各帶 7 字 sub → 放得下`, got.filter((m) => /溢出/.test(m)).length === 0 && V.violations().length === b);
  });
}
// v10.21：dataflow 節點標籤（沒有 sub）的安全字數隨欄數變（references/diagrams.md「圖解文字安全字數」下方的說明）：4 欄 6 字、5 欄（連線有標籤）處理 4 字、其他 6 字不溢出，多一字就是必修。
{
  const FILL2 = '營運管理流程資料模型系統服務';
  const rec = { addText() {}, addShape() {}, addImage() {} };
  const over = (cols, kind, n) => {
    const nodes = [], layout = [], edges = [];
    for (let c = 0; c < cols; c++) { nodes.push({ id: 'n' + c, label: FILL2.slice(0, n), kind }); layout.push(['n' + c]); if (c) edges.push({ from: 'n' + (c - 1), to: 'n' + c, label: '流' }); }
    let k = 0; const w = console.warn, e = console.error; const hit = (m) => { if (/溢出/.test(String(m)) && /必修/.test(String(m))) k++; }; console.warn = hit; console.error = hit;
    try { D.dataflow(rec, { nodes, edges, layout }); } finally { console.warn = w; console.error = e; }
    return k;
  };
  [['proc', 4, 6], ['ext', 4, 6], ['store', 4, 6], ['proc', 5, 4], ['ext', 5, 6], ['store', 5, 6], ['proc', 3, 12]].forEach(([kind, cols, safe]) => {
    expect(`dataflow ${cols} 欄 ${kind} 標籤：${safe} 字不溢出、${safe + 1} 字溢出`, over(cols, kind, safe) === 0 && over(cols, kind, safe + 1) > 0);
  });
}
// bridge 4 步：每步 4 字要在同一行，橋面不壓到兩側方塊；有沒有橫幅都一樣。
// heatmap：有極端值時其他格仍分得出深淺；沒有極端值或自己指定 min／max 時照原比例上色。
{
  const draw = (fn, o) => { const t = [], sh = []; fn({ addText(x, p) { t.push([x, p]); }, addShape(k, p) { sh.push(p); }, addImage() {} }, o); return { t, sh }; };
  const L = V.LAYOUT, full = L.bottom - L.top;
  [full, full - L.stripH - L.gap].forEach((h) => {
    const g = draw(D.bridge, { from: { label: '現況' }, to: { label: '目標' }, steps: ['盤點信件', '指定負責', '建立範本', '每週檢討'], y: L.top, h });
    const w = g.t.filter(([x]) => x === '盤點信件')[0][1].w, deck = g.sh.find((p) => p.objectName === 'dg-deck'), top = L.top + h - 0.15 - 2.3;
    expect(`bridge 4 步（高 ${h.toFixed(2)} 吋）：4 字放得進一行、橋面在兩側方塊上方`, V.em('盤點信件') * 32 / 72 < w && deck.y + deck.h <= top);
  });
  const M = (v, x = {}) => { const g = draw(D.heatmap, Object.assign({ rows: ['甲', '乙', '丙'], cols: ['一', '二', '三', '四'], values: v, y: L.top, h: full }, x)); return { c: g.sh.filter((p) => p.objectName === 'dg-cell').map((p) => parseInt(p.fill.color.replace('#', '').slice(2, 4), 16)), n: g.sh.filter((p) => p.objectName === 'dg-legend').length }; };
  const out = [[12, 30, 45, 28], [20, 25, 60, 33], [18, 900, 41, 22]], a = M(out), b = M(out, { max: 900 }), c = M([[12, 30, 45, 28], [20, 25, 60, 33], [18, 95, 41, 22]]);
  expect('heatmap 有極端值：12 與 60 分得出深淺，900 仍是最深', a.c[0] - a.c[6] > 60 && a.c[9] === Math.min(...a.c) && a.c[6] - a.c[9] > 30);
  expect('heatmap 自己指定 max：照原比例上色', b.c[0] - b.c[6] < 20 && b.n === 5);
  expect('heatmap 沒有極端值：照原比例上色', c.n === 5);
}
// onion 各圈標籤的安全字數隨層數與版位高度變（references/diagrams.md「圖解文字安全字數」下方的表）：每圈剛好放得下，任一圈多一字就是必修；層數太多也是必修。
{
  const FILL3 = '營運管理流程資料模型系統服務';
  const got = (rings, h) => { const m = []; const e = console.error; console.error = (x) => m.push(String(x)); const b = V.violations().length; try { D.onion({ addText() {}, addShape() {}, addImage() {} }, { rings, y: 3.35, h }); } finally { console.error = e; } return { n: V.violations().length - b, m: m.join('') }; };
  const L = V.LAYOUT, full = L.bottom - L.top, strip = full - L.stripH - L.gap;
  [[strip, [6, 5, 4]], [strip, [4, 4, 3, 4]], [strip, [3, 3, 3, 2, 4]], [full, [8, 6, 4]], [full, [6, 5, 4, 4]], [full, [5, 4, 4, 3, 4]]].forEach(([h, safe]) => {
    const rings = safe.map((k) => FILL3.slice(0, k)), name = `onion ${safe.length} 層${h === strip ? '有' : '無'}橫幅`;
    expect(`${name}：${safe.join('、')} 字都放得下`, got(rings, h).n === 0);
    expect(`${name}：任一圈多一字就必修，並寫出上限`, safe.every((k, i) => { const r = got(rings.map((t, j) => (j === i ? FILL3.slice(0, k + 1) : t)), h); return r.n === 1 && r.m.includes(safe.join('、')); }));
  });
  expect('onion 層數太多 → 必修', got(Array(6).fill('層'), strip).n === 1 && got(Array(5).fill('層'), strip).n === 0 && got(Array(7).fill('層'), full).n === 1);
}
// venn 文氏圖：圓要真的交疊、標籤整段在自己的圓裡且不進別的圓；安全字數（references/diagrams.md）放得下，多一字就是必修（沒有說明時，上方的圓與無橫幅的兩圓可再多一字）。
{
  const FILL4 = '營運管理流程資料模型系統服務', L = V.LAYOUT, full = L.bottom - L.top, strip = full - L.stripH - L.gap;
  const got = (ks, h, sub, extra = {}) => {
    const el = [], tx = [], m = [], e = console.error, w = console.warn; console.error = (x) => m.push(String(x)); console.warn = (x) => m.push(String(x)); const b = V.violations().length;
    const s = { addText(t, o) { if (Array.isArray(t)) tx.push(o); }, addShape(k, o) { if (o.objectName === 'dg-venn') el.push({ x: o.x + o.w / 2, y: o.y + o.h / 2, r: o.w / 2 }); }, addImage() {} };
    try { D.venn(s, Object.assign({ y: 3.35, h, center: '可行方案', sets: ks.map((k) => Object.assign({ label: FILL4.slice(0, k) }, sub ? { sub: FILL4.slice(0, k) } : {})) }, extra)); } finally { console.error = e; console.warn = w; }
    const gw = (i) => ks[i] * 32 / 72 / 2, gh = (sub ? 2 : 1) * 32 / 72 * 1.25 / 2, mid = (o) => [o.x + o.w / 2, o.y + o.h / 2];
    const inside = tx.every((o, i) => { const [x, y] = mid(o); return [-1, 1].every((a) => [-1, 1].every((c) => Math.hypot(x + a * gw(i) - el[i].x, y + c * gh - el[i].y) <= el[i].r)); });
    const clear = tx.every((o, i) => { const [x, y] = mid(o); return el.every((q, j) => j === i || Math.hypot(Math.max(x - gw(i) - q.x, 0, q.x - x - gw(i)), Math.max(y - gh - q.y, 0, q.y - y - gh)) >= q.r); });
    const cx = el.reduce((t, q) => t + q.x, 0) / el.length, cy = el.reduce((t, q) => t + q.y, 0) / el.length;
    return { n: V.violations().length - b, m: m.join(''), inside, clear, meet: el.every((q) => Math.hypot(q.x - cx, q.y - cy) < q.r - 0.05), fits: el.every((q) => q.y - q.r >= 3.35 - 0.01 && q.y + q.r <= 3.35 + h + 0.01) };
  };
  [[full, [6, 6]], [strip, [6, 6]], [full, [7, 6, 6]], [strip, [5, 4, 4]]].forEach(([h, safe]) => [false, true].forEach((sub) => {
    const name = `venn ${safe.length} 圓${h === strip ? '有' : '無'}橫幅${sub ? '加說明' : ''}`, r = got(safe, h, sub), short = got(safe.map(() => 2), h, sub);
    expect(`${name}：${safe.join('、')} 字放得下，字在自己的圓裡`, r.n === 0 && !/溢出/.test(r.m) && r.inside && r.clear);
    expect(`${name}：圓都交疊到中心、沒有超出版位`, r.meet && r.fits && short.meet && short.fits && short.inside && short.clear);
    if (!(safe.length === 2 && !sub && h === full)) expect(`${name}：多一字就必修，並寫出上限`, safe.every((k, i) => { if (safe.length === 3 && i === 0 && !sub) return true;   /* 沒有說明時，上方的圓還能多放一字 */ const v = got(safe.map((q, j) => (j === i ? q + 1 : q)), h, sub); return v.n === 1 && v.m.includes(safe.join('、')); }));
  }));
  expect('venn 三圓加右側註解：圓仍交疊、字在圓裡', (() => { const r = got([4, 4, 4], strip, false, { notes: [{ label: '註' }, { label: '註' }, { label: '註' }] }); return r.n === 0 && r.inside && r.clear && r.meet; })());
}
if (fail) { console.log(fail + ' 項失敗'); process.exit(1); }
console.log('check_overflow 全過');

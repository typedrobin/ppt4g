// ppt4g 圖解元件（v4）：讓一頁的主角是「圖」，而不是卡片。
// 全部使用原生形狀與文字（可在 PowerPoint 內編輯），等角方塊以自訂幾何形狀繪製。
// 用法：const D = require('<技能資料夾>/diagrams.js');  D.gateway(s, {...})
// 預設繪圖區＝內容區 { x:1.51, y:3.95, w:17.24, h:5.65 }；每個函式都可傳 x、y、w、h 覆寫（例如下方要放 strip 時 h:4.4）。
// 版面節奏：任何函式傳 strip:'結論' 即自動排好橫幅與間距（不要手動算 y）。
// 所有圖內文字物件的名稱以 dg- 開頭；圖內標籤字型大小 ≥ 20pt（驗收腳本對 dg- 物件放寬到 18pt）。
const V = require('./ppt4g.js');
const { ACC, X0, W } = V;
const fmtN = (n, dec = 0) => Number(n).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });   // 數字一律千分位
const S = () => V.pres.ShapeType;
// 圖解配色規則（v4.1）：以「深紫、中紫、洋紅」同色相為主，單頁最多再加 1 個點綴色（result＝成果／目標、risk＝風險）。
// 不在圖解中使用 method（偏藍，與主題色的漸層不協調）。primary＝本頁唯一主角（該主題最深的色），只給「每頁的主角方塊」。連線一律用 contrast 色。
const acc = (k) => ACC[k || 'core'];
const SH_BASE = () => ({ type: 'outer', color: V.R('452772'), opacity: 0.16, blur: 18, offset: 6, angle: 90 });   // v5：更柔、更寬的陰影
const mkSH = () => ({ ...SH_BASE() });   // pptxgenjs 會就地把 blur／offset 換成 EMU，重複使用同一物件會連乘成天文數字（PowerPoint 會要求修復），所以每次都給新物件
// 繪圖區：預設為整個內容區；傳 strip:'結論文字'（可加 stripFill）會自動在最底畫橫幅，並把繪圖區縮為 4.2 吋、與橫幅留 0.45 吋空隙
const area = (o = {}, s) => {
  const L = V.LAYOUT; let h = o.h ?? (L.bottom - L.top);
  if (o.strip && s) { h = o.h ?? (L.bottom - L.top - L.stripH - L.gap); V.footStrip(s, o.strip, o.stripFill); }
  return { x: o.x ?? X0, y: o.y ?? L.top, w: o.w ?? W, h };
};
const mix = (a, b, t) => { const p = (h) => [0, 2, 4].map((i) => parseInt(h.substr(i, 2), 16)); const A = p(a), B = p(b); return A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('').toUpperCase(); };
const ink = (a) => a.ink || V.R('FFFFFF');

// ---------- 基本元件 ----------
// ③ 文字溢出估算（v9.16，放在共用的 lab()，所有圖解類型都會檢查）：逐字模擬折行——中文每字可斷行、英數整段（含標點）不拆、空白可斷；
// 寬度用 ppt4g.js 校準過的 em()，行高 1.2 倍字級。text 可以是字串（\n 換段）或 {text, options:{fontSize, breakLine}} 陣列。
function wrapLines(str, widthEm) {
  const WIDE = /[\u1100-\u115f\u2e80-\u303e\u3041-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]/;
  const toks = []; let cur = '';
  for (const ch of String(str)) {
    if (WIDE.test(ch)) { if (cur) toks.push(cur), cur = ''; toks.push(ch); }
    else if (/\s/.test(ch)) { if (cur) toks.push(cur), cur = ''; toks.push(' '); }
    else cur += ch;
  }
  if (cur) toks.push(cur);
  let lines = 1, w = 0;
  for (const t of toks) {
    const tw = V.em(t);
    if (t === ' ') { if (w > 0) w += tw; continue; }
    if (w > 0 && w + tw > widthEm + 1e-9) { lines++; w = 0; }
    if (tw > widthEm + 1e-9) {                 // 單一英數段比整行還寬：渲染器會在字中間硬折，逐字元累計
      for (const ch of t) { const cw = V.em(ch); if (w > 0 && w + cw > widthEm + 1e-9) { lines++; w = 0; } w += cw; }
    } else w += tw;
  }
  return lines;
}
function _checkOverflow(text, w, h, fontSize, ctx, framed) {
  const runs = Array.isArray(text) ? text : [{ text: text == null ? '' : String(text), options: {} }];
  const paras = []; let p = { str: '', fs: 0 };
  for (const r of runs) {
    const t = typeof r === 'string' ? r : (r.text || ''), op = (typeof r === 'object' && r.options) || {};
    const parts = String(t).split('\n');
    parts.forEach((seg, i) => {
      p.str += seg; p.fs = Math.max(p.fs, op.fontSize || fontSize);
      if (i < parts.length - 1 || op.breakLine) { paras.push(p); p = { str: '', fs: 0 }; }
    });
  }
  if (p.str) paras.push(p);
  if (!paras.length || !(w > 0) || !(h > 0)) return;
  let total = 0, nLines = 0;
  for (const q of paras) { const n = wrapLines(q.str, w * 72 / q.fs); nLines += n; total += n * q.fs * 1.2 / 72; }
  if (nLines <= 1 && paras.length <= 1) return;    // 單行單段：框矮只是留白小，不是折行溢出
  if (total > h * 1.05) {
    const msg = `[diagrams] 圖解文字可能溢出（${ctx}）：「${paras.map((q) => q.str).join('／').slice(0, 20)}…」估計 ${nLines} 行、高 ${total.toFixed(2)} 吋 > 框高 ${h.toFixed(2)} 吋（框寬 ${w.toFixed(2)} 吋、${fontSize}pt）`;
    // v10.6.0：有外框的節點（node()）文字超出外框是必修；沒有外框的標籤仍只是警告（超出框高不一定看得出來，容易誤報）。
    if (framed) V.violate(msg + '。這是有外框的節點：請縮短文字、加大節點或換圖解類型（安全字數：node make.js --block=類型）。');
    else console.warn('⚠ ' + msg);
  }
}
function lab(s, text, x, y, w, h, o = {}) {
  const fsz = o.fontSize || 28;
  _checkOverflow(text, w, h, fsz, o.ctx || `標籤「${(Array.isArray(text) ? text.map((t) => (t && t.text) || t).join('') : String(text)).slice(0, 12)}」`, !!o.framed);
  const opt = Object.assign({}, o); delete opt.ctx; delete opt.framed;
  V.T(s, text, Object.assign({ x, y, w, h, fontSize: 28, color: V.R('2B2233'), valign: 'middle', objectName: 'dg-label' }, opt));
}
// 圓角節點（v5 卡片風格）：白底＋細淡邊＋柔影；左側色條標示分類；實色版則整塊上色。o.accent、o.solid、o.icon、o.sub、o.fs
function node(s, x, y, w, h, label, o = {}) {
  const a = acc(o.accent), solid = !!o.solid, c = solid ? ink(a) : V.R('2B2233');
  s.addShape(S().roundRect, { x, y, w, h, fill: { color: solid ? a.main : V.R('FFFFFF') }, line: { color: solid ? a.main : mix(a.main, V.R('FFFFFF'), 0.62), width: 1.25 }, rectRadius: 0.2, shadow: o.flat ? undefined : mkSH(), objectName: 'dg-node' });
  let tx = x + 0.12, tw = w - 0.24;
  if (!solid) { s.addShape(S().roundRect, { x: x + 0.16, y: y + 0.2, w: 0.09, h: h - 0.4, fill: { color: a.main }, line: { color: a.main, width: 0 }, rectRadius: 0.045, objectName: 'dg-bar' }); tx = x + (o.tight ? 0.3 : 0.4); tw = w - (o.tight ? 0.38 : 0.55); }
  if (o.icon) { const d = h >= 1.2 ? 0.72 : 0.6; V.iconBadge(s, x + (solid ? 0.2 : 0.42), y + (h - d) / 2, o.icon, { d, color: solid ? a.dk : a.main }); tx = x + (solid ? 1.05 : 1.3); tw = w - (solid ? 1.15 : 1.4); }
  const fs = o.fs || 36;
  const body = o.sub ? [{ text: label, options: { bold: true, fontSize: fs, breakLine: true } }, { text: o.sub, options: { fontSize: o.sfs || Math.max(28, fs - 6), color: solid ? c : V.GRAY } }] : label;
  lab(s, body, tx, y, tw, h, { fontSize: fs, bold: !o.sub, color: c, align: (o.icon || !solid) && !o.center ? 'left' : 'center', framed: true });
}
// 連線（箭頭在終點；o.both 雙向；o.dash 虛線；o.arrow=false 無箭頭；o.curve=true 平滑弧線）
function conn(s, x1, y1, x2, y2, o = {}) {
  const line = { color: o.color || V.R('D05CA8'), width: o.width || 4, dashType: o.dash ? 'dash' : 'solid', endArrowType: o.arrow === false ? undefined : 'triangle', beginArrowType: o.both ? 'triangle' : (o.arrow === false || o.dot === false ? undefined : 'oval') };
  if (o.curve && Math.abs(y2 - y1) > 0.05) {
    const bx = Math.min(x1, x2), by = Math.min(y1, y2), w = Math.max(Math.abs(x2 - x1), 0.02), h = Math.max(Math.abs(y2 - y1), 0.02);
    const a = { x: x1 - bx, y: y1 - by }, b = { x: x2 - bx, y: y2 - by }, mx = (a.x + b.x) / 2;
    s.addShape(S().custGeom, { x: bx, y: by, w, h, fill: { color: V.R('FFFFFF'), transparency: 100 }, line, objectName: 'dg-conn',
      points: [{ x: a.x, y: a.y, moveTo: true }, { x: b.x, y: b.y, curve: { type: 'cubic', x1: mx, y1: a.y, x2: mx, y2: b.y } }] });
    return;
  }
  s.addShape(S().line, { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1), flipH: x2 < x1, flipV: y2 < y1, line, objectName: 'dg-conn' });
}
// 等角方塊（三個面：正面、頂面、側面）。回傳正面的文字區 { x, y, w, h }
function iso(s, x, y, w, h, o = {}) {
  const a = acc(o.accent), dx = o.dx ?? 0.7, dy = o.dy ?? 0.4;
  s.addShape(S().ellipse, { x: x + 0.2, y: y + h - 0.1, w: w - 0.2, h: 0.24, fill: { color: V.R('2B2233'), transparency: 84 }, line: { color: V.R('2B2233'), width: 0, transparency: 100 }, objectName: 'dg-ground' });
  const hs = o.hero ? '-hero' : '';
  const face = (pts, color, name) => s.addShape(S().custGeom, { x, y, w, h, fill: { color }, line: { color: mix(a.main, V.R('FFFFFF'), 0.55), width: 1 },
    points: pts.map((p, i) => (i === 0 ? { x: p[0], y: p[1], moveTo: true } : { x: p[0], y: p[1] })).concat([{ close: true }]), objectName: name });
  face([[w - dx, dy], [w, 0], [w, h - dy], [w - dx, h]], mix(a.main, V.R('2B2233'), 0.4), 'dg-iso-side' + hs);
  face([[0, dy], [dx, 0], [w, 0], [w - dx, dy]], mix(a.main, V.R('FFFFFF'), 0.45), 'dg-iso-top' + hs);
  face([[0, dy], [w - dx, dy], [w - dx, h], [0, h]], a.main, 'dg-iso-front' + hs);
  return { x, y: y + dy, w: w - dx, h: h - dy };
}
// 核心方塊：等角方塊＋圖示＋名稱＋說明
function core(s, x, y, w, h, o = {}) {
  const f = iso(s, x, y, w, h, Object.assign({ hero: true }, o)), a = acc(o.accent);
  // v10.32：圖示＋名稱＋說明整組在正面垂直置中；方塊夠高時圖示放大、名稱放大到 44pt（以一行放得下為限）
  const roomy = f.h >= 3, d = o.icon ? (roomy ? 1.3 : 0.9) : 0, gapI = o.icon ? 0.15 : 0, base = o.fs || 36;
  const oneLine = (pt) => V.em(String(o.label)) * pt / 72 <= (f.w - 0.3) * 0.92;
  const fs = roomy && !o.fs && oneLine(44) ? 44 : base, nl = Math.max(1, Math.ceil(V.em(String(o.label)) * fs / 72 / ((f.w - 0.2) * 0.95)));
  const ns = o.sub ? Math.max(1, Math.ceil(V.em(String(o.sub)) * 28 / 72 / ((f.w - 0.2) * 0.95))) : 0;
  const th = nl * fs * 1.25 / 72 + ns * 28 * 1.25 / 72;
  let ty = f.y + Math.max(0.2, (f.h - d - gapI - th) / 2);
  if (o.icon) { V.iconBadge(s, f.x + (f.w - d) / 2, ty, o.icon, { d, color: a.dk }); ty += d + gapI; }
  lab(s, [{ text: o.label, options: { bold: true, fontSize: fs, breakLine: !!o.sub } }].concat(o.sub ? [{ text: o.sub, options: { fontSize: 28 } }] : []), f.x + 0.1, ty, f.w - 0.2, f.y + f.h - ty - 0.1, { color: ink(a), align: 'center', valign: 'top' });
  return f;
}

// ---------- A. 流向與連接 ----------
// 欄位：groups＝[{ title, items:[字串或{label,icon,sub}], cols }]，回傳各群組外框與各項目矩形
function column(s, groups, x, w, A, accent) {
  const titleH = 0.45, gapG = 0.3, nt = groups.filter((g) => g.title).length;
  // 單欄放不下（列高 < 0.7 吋）時，自動把 3 個以上的群組改成雙欄，避免節點擠出繪圖區
  {
    const rows1 = groups.reduce((n, g) => n + Math.ceil(g.items.length / (g.cols || (g.items.length > 4 ? 2 : 1))), 0);
    const h1 = (A.h - nt * titleH - (rows1 - groups.length) * 0.28 - (groups.length - 1) * gapG) / rows1;
    if (h1 < 0.7) groups = groups.map((g) => (g.cols || g.items.length < 3 ? g : Object.assign({}, g, { cols: 2 })));
  }
  const gapR = groups.every((g) => (g.cols || (g.items.length > 4 ? 2 : 1)) === 1) ? 0.28 : 0.14;   // v4.2：單欄節點間距 ≥0.28 吋
  const colsOf = (g) => g.cols || (g.items.length > 4 ? 2 : 1), rowsOf = (g) => Math.ceil(g.items.length / colsOf(g));
  const tot = groups.reduce((n, g) => n + rowsOf(g), 0);
  const rowH = Math.max(0.55, Math.min(1.5, (A.h - nt * titleH - (tot - groups.length) * gapR - (groups.length - 1) * gapG) / tot));
  const H = nt * titleH + tot * rowH + (tot - groups.length) * gapR + (groups.length - 1) * gapG;
  let y = A.y + Math.max(0, (A.h - H) / 2);
  const items = [], boxes = [];
  groups.forEach((g) => {
    if (g.title) { lab(s, g.title, x, y, w, titleH, { fontSize: 24, bold: true, color: V.GRAY }); y += titleH; }
    const cols = colsOf(g), rows = rowsOf(g), cw = (w - (cols - 1) * 0.16) / cols, gy = y;
    g.items.forEach((it, i) => {
      it = typeof it === 'string' ? { label: it } : it;
      const cx = x + (i % cols) * (cw + 0.16), cy = y + Math.floor(i / cols) * (rowH + gapR);
      node(s, cx, cy, cw, rowH, it.label, { accent, icon: cols === 1 ? it.icon : undefined, sub: it.sub, fs: cols === 1 ? 36 : 32 });
      items.push({ x: cx, y: cy, w: cw, h: rowH });
    });
    y += rows * rowH + (rows - 1) * gapR;
    boxes.push({ x, y: gy, w, h: y - gy });
    y += gapG;
  });
  return { items, boxes };
}
// 閘道／扇出／匯流／雙向同步（四種圖解類型共用）
// o: { left, right, center:{label,sub,icon}, leftTitle, rightTitle, accentL, accentR, accentC, colW, colWR, mode:'oneway'|'sync', centerH, edgeL, edgeR }
// left／right 可為項目陣列，或群組陣列 [{ title, items, cols }]
// 兩跳架構：傳 mid:[{label,sub,icon,accent}] → 在中心方塊左側加一排中間層節點，連接左欄→中間層→核心
// centerH：中心方塊「正面」高度（吋）；內部再加頂面 dy。省略＝依繪圖區自動（整顆最高 4.4 吋）。
// edgeL／edgeR：連線標籤（關係名稱）。字串＝該側每條連線都標同一個名稱；陣列＝逐條連線對應（空字串＝不標）。
//   edgeL 陣列對應「左欄群組」（左欄放平面清單＝一個群組＝一條線）；edgeR 陣列對應右欄每個項目。有 mid 時 edgeL 只標「左欄→中間層」這一段。標籤放在連線中點、白底、24pt；有標籤的那一側會依標籤寬度加寬連線區間。
const EDGE_FS = 24;
const normCount = (g) => (g && g[0] && g[0].items ? g.reduce((n, x) => n + x.items.length, 0) : (g || []).length);
// 左欄連線＝每個群組一條（平面清單視為一個群組）；右欄連線＝每個項目一條
const groupCount = (g) => (g && g[0] && g[0].items ? g.length : (g && g.length ? 1 : 0));
function net(s, o) {
  const A = area(o, s), aL = o.accentL || 'core', aR = o.accentR || 'result', both = o.mode === 'sync';
  const norm = (g, t) => (g && g[0] && g[0].items ? g : [{ title: t, items: g || [] }]);
  // 有 mid 時，中心方塊往右縮，左側多一欄中間層
  const hasMid = Array.isArray(o.mid) && o.mid.length > 0;
  const cwL = o.colW || 4.8, cwR = o.colWR || o.colW || 4.8, gap = 1.3, dx = 0.7, dy = 0.4;
  const cwM = hasMid ? (o.midW || 3.8) : 0, gapM = hasMid ? 0.9 : 0;
  // 連線標籤：字串→每條同名；陣列→逐條；寬度估算與 _checkOverflow 相同（CJK 算全形）
  const edgeOf = (v, n) => (typeof v === 'string' ? Array(n).fill(v) : Array.isArray(v) ? v : []);
  const textW = (t) => { const c = (t.match(/[一-鿿぀-ヿ＀-￯]/g) || []).length; return ((t.length - c) * 0.6 + c) * EDGE_FS / 72 + 0.24; };
  const gapFor = (labels) => { const w = Math.max(0, ...labels.map((t) => (t ? textW(t) : 0))); return w ? Math.max(gap, w + 0.5) : gap; };
  const edgesL = edgeOf(o.edgeL, groupCount(o.left)), edgesR = edgeOf(o.edgeR, normCount(o.right));
  const gapL = gapFor(edgesL), gapR = gapFor(edgesR);
  if (typeof o.centerH === 'number') {
    const minFront = 0.3 + (o.center && o.center.icon ? 1.05 : 0) + 0.65 + (o.center && o.center.sub ? 0.5 : 0);
    if (o.centerH < minFront) console.warn(`[diagrams] ⚠ net 的 centerH=${o.centerH} 吋可能放不下中心方塊內容（建議至少 ${minFront.toFixed(2)} 吋）`);
  }
  const gh = typeof o.centerH === 'number' ? Math.min(A.h - 0.2, o.centerH + dy) : Math.min(A.h - 0.2, 4.4);
  const gw = A.w - cwL - cwR - gapL - gapR - cwM - gapM;
  if (gw < 2.4) console.warn(`[diagrams] ⚠ net 中心方塊只剩 ${gw.toFixed(2)} 吋寬：連線標籤太長或欄寬太大，請縮短標籤或調小 colW／colWR`);
  const gx = A.x + cwL + gapL + cwM + gapM, gy = A.y + (A.h - gh) / 2;
  // 連線標籤：固定放在「連線區間」（欄與核心／中間層之間的空隙）正中央，y 取連線在該 x 的高度；白底蓋住線。
  // 不用連線中點：欄位自動改雙欄時（項目 > 4），連到第二欄的線會穿過第一欄節點，中點會落在節點上。
  const yAt = (x1, y1, x2, y2, xc) => {
    if (o.curve === false || Math.abs(y2 - y1) <= 0.05) return y1 + (y2 - y1) * ((xc - x1) / (x2 - x1 || 1));
    const mx = (x1 + x2) / 2, bx = (u) => { const v = 1 - u; return v * v * v * x1 + 3 * v * v * u * mx + 3 * v * u * u * mx + u * u * u * x2; };
    let lo = 0, hi = 1;
    for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if ((bx(m) < xc) === (x2 > x1)) lo = m; else hi = m; }
    const u = (lo + hi) / 2, v = 1 - u;
    return v * v * v * y1 + 3 * v * v * u * y1 + 3 * v * u * u * y2 + u * u * u * y2;
  };
  const edgeLabel = (x1, y1, x2, y2, t, xa, xb) => {
    if (!t) return;
    const w = Math.min(textW(t), xb - xa - 0.1), h = 0.46, xc = (xa + xb) / 2, yc = yAt(x1, y1, x2, y2, xc);
    lab(s, t, xc - w / 2, yc - h / 2, w, h, { fontSize: EDGE_FS, bold: true, align: 'center', color: V.R('2B2233'), fill: { color: V.R('FFFFFF') }, objectName: 'dg-edge-label' });
  };
  const Lc = column(s, norm(o.left, o.leftTitle), A.x, cwL, A, aL);
  const Rc = column(s, norm(o.right, o.rightTitle), A.x + A.w - cwR, cwR, A, aR);
  const ca = o.accentC || 'primary';
  const f = core(s, gx, gy, gw, gh, Object.assign({ accent: ca, dx, dy }, o.center));
  const spread = (n, i) => f.y + 0.5 + (n === 1 ? (f.h - 1) / 2 : ((f.h - 1) * i) / (n - 1));
  if (hasMid) {
    // 中間層節點欄
    const mx = A.x + cwL + gapL, mn = o.mid.length, mnh = Math.min(1.3, (A.h - (mn - 1) * 0.25) / mn);
    const mTotH = mn * mnh + (mn - 1) * 0.25, my0 = A.y + (A.h - mTotH) / 2;
    const midRects = o.mid.map((m, i) => {
      const my = my0 + i * (mnh + 0.25);
      node(s, mx, my, cwM, mnh, m.label, { accent: m.accent || 'contrast', sub: m.sub, icon: m.icon, fs: 32 });
      return { x: mx, y: my, w: cwM, h: mnh };
    });
    // 左欄 → 中間層
    Lc.boxes.forEach((b, i) => { const x1 = b.x + b.w + 0.08, y1 = b.y + b.h / 2, x2 = mx - 0.05, y2 = my0 + (mn - 1 === 0 ? mTotH / 2 : (mTotH * i) / (Lc.boxes.length - 1 || 1)); conn(s, x1, y1, x2, y2, { color: V.R('D05CA8'), both, curve: o.curve !== false }); edgeLabel(x1, y1, x2, y2, edgesL[i], A.x + cwL, mx); });
    // 中間層 → 核心
    midRects.forEach((m, i) => conn(s, m.x + m.w + 0.05, m.y + m.h / 2, gx - 0.05, spread(midRects.length, i), { color: V.R('D05CA8'), both: false, curve: o.curve !== false }));
  } else {
    Lc.boxes.forEach((b, i) => { const x1 = b.x + b.w + 0.08, y1 = b.y + b.h / 2, x2 = gx - 0.05, y2 = spread(Lc.boxes.length, i); conn(s, x1, y1, x2, y2, { color: V.R('D05CA8'), both, curve: o.curve !== false }); edgeLabel(x1, y1, x2, y2, edgesL[i], A.x + cwL, gx); });
  }
  Rc.items.forEach((it, i) => { const x1 = gx + gw + 0.02, y1 = gy + 0.4 + (gh - 0.8) * (Rc.items.length === 1 ? 0.5 : i / (Rc.items.length - 1)), x2 = it.x - 0.08, y2 = it.y + it.h / 2; conn(s, x1, y1, x2, y2, { color: V.R('D05CA8'), both, curve: o.curve !== false }); edgeLabel(x1, y1, x2, y2, edgesR[i], gx + gw, A.x + A.w - cwR); });
}
// 樞紐輻射：中心核心＋周邊節點。o: { center:{label,sub,icon}, spokes:[{label,icon,sub}], accent, accentC }
function hub(s, o) {
  const A = area(o, s), n = o.spokes.length, cx = A.x + A.w / 2, cy = A.y + A.h / 2, rx = A.w / 2 - 2.6, ry = A.h / 2 - 0.65, nw = o.nodeW || 5.0;
  const cw = 3.8;
  let nh = 1.4, ch = 3.2, pos;
  if (n >= 2 && n <= 6) {
    // 左右兩欄：節點與中心方塊留固定水平間距，連接線一定看得見，節點不會壓到方塊
    // 順序：右欄由上到下、再左欄由下到上（順時針）；n=4 為左上、右上、左下、右下（維持原排法）
    const nR = Math.ceil(n / 2), nL = n - nR, dxs = cw / 2 + 0.75 + nw / 2;
    const k = Math.max(nR, nL, 2);
    nh = Math.min(1.4, (A.h - 0.2 - (k - 1) * 0.2) / k);
    ch = Math.min(3.2, A.h - 0.4);
    const col = (m, i) => (m === 1 ? cy : cy - (A.h / 2 - nh / 2 - 0.1) + (i * (A.h - nh - 0.2)) / (m - 1));
    if (n === 4) pos = o.spokes.map((_, i) => ({ x: cx + (i % 2 ? dxs : -dxs), y: col(2, i < 2 ? 0 : 1) }));
    else pos = o.spokes.map((_, i) => (i < nR ? { x: cx + dxs, y: col(nR, i) } : { x: cx - dxs, y: col(nL, nL - 1 - (i - nR)) }));
  } else {
    pos = o.spokes.map((_, i) => { const t = (-90 + 360 * i / n + (n % 2 ? 0 : 180 / n)) * Math.PI / 180; return { x: cx + rx * Math.cos(t), y: cy + ry * Math.sin(t) }; });
  }
  pos.forEach((p) => conn(s, cx, cy, p.x, p.y, { color: V.R('D05CA8'), arrow: false, both: false, width: 4 }));
  core(s, cx - cw / 2, cy - ch / 2 - 0.1, cw, ch, Object.assign({ accent: o.accentC || 'primary', fs: 30 }, o.center));
  o.spokes.forEach((sp, i) => node(s, pos[i].x - nw / 2, pos[i].y - nh / 2, nw, nh, sp.label, { accent: sp.accent || o.accent || 'core', icon: sp.icon, sub: sp.sub, fs: 34, sfs: 32 }));
}
// 循環：o: { steps:[{label,sub,icon}], center, accent }
function cycle(s, o) {
  const A = area(o, s), n = o.steps.length, cx = A.x + A.w / 2, cy = A.y + A.h / 2, rx = o.rx || 6.2, ry = A.h / 2 - 0.65, nw = o.nodeW || 5.0, nh = 1.4;
  const pos = o.steps.map((_, i) => { const t = (-90 + 360 * i / n) * Math.PI / 180; return { x: cx + rx * Math.cos(t), y: cy + ry * Math.sin(t) }; });
  // 箭頭：從節點邊緣出發、停在下一個節點邊緣外 0.1 吋（沿兩節點中心連線，與矩形邊界求交），避免箭頭被節點蓋住
  const edge = (c, dx, dy, k) => { const t = Math.min((nw / 2) / Math.max(Math.abs(dx), 1e-6), (nh / 2) / Math.max(Math.abs(dy), 1e-6)); const len = Math.hypot(dx, dy); return { x: c.x + dx * t + (dx / len) * k, y: c.y + dy * t + (dy / len) * k }; };
  pos.forEach((p, i) => { const q = pos[(i + 1) % n], dx = q.x - p.x, dy = q.y - p.y, a = edge(p, dx, dy, 0.1), b = edge(q, -dx, -dy, 0.1); conn(s, a.x, a.y, b.x, b.y, { color: V.R('D05CA8'), width: 5 }); });
  if (o.center) lab(s, o.center, cx - 2.2, cy - 0.8, 4.4, 1.6, { fontSize: 36, bold: true, color: V.R('452772'), align: 'center' });
  o.steps.forEach((st, i) => node(s, pos[i].x - nw / 2, pos[i].y - nh / 2, nw, nh, st.label, { accent: st.accent || o.accent || 'core', icon: st.icon, sub: st.sub, solid: i === 0 && o.solidFirst }));
}

// ---------- B. 結構與層級 ----------
// 分層堆疊：o: { layers:[{label,sub,items:[字串或{label,icon}],accent}], link:'API 串接' }（由上到下）
// v10.27：項目框高度跟著層高變矮、字級卻固定（32pt／28pt），層高不夠時文字會壓到框線與層的邊線，而單行標籤不進溢出估算，關卡擋不到。
// 先算每層項目框至少要多高（名稱一行 0.7 吋，有 sub 加 0.47、有 icon 加 0.85，上限 1.7）；放不下時先把層間距從 0.8 縮到 0.5 吋，仍不夠就是必修（--check 也會擋）。
const STACK_LINK = 0.8, STACK_LINK_MIN = 0.5, STACK_PAD = 0.82;   // STACK_PAD：層高 − 項目框高（上斜面 0.42 ＋ 框上下留白 0.4）
const stackNeed = (l) => Math.min(1.7, Math.max(0.7, ...(l.items || []).map((it) => { it = typeof it === 'string' ? { label: it } : (it || {}); return 0.7 + (it.sub ? 0.47 : 0) + (it.icon ? 0.85 : 0); }))) + STACK_PAD;   // 項目框最高 1.7 吋（icon 加 sub 本來就放不下，另由溢出估算警告）
function stack(s, o) {
  const A = area(o, s), L = o.layers, n = L.length, need = Math.max(...L.map(stackNeed)), avail = A.h - 0.2, dx = 0.9, dy = 0.42;
  let linkH = o.linkH ?? STACK_LINK;
  if (o.linkH == null && n > 1 && (avail - (n - 1) * linkH) / n < need) linkH = Math.max(STACK_LINK_MIN, (avail - n * need) / (n - 1));
  const lh = (avail - (n - 1) * linkH) / n;
  if (lh < need - 0.005) {
    const fit = Math.max(1, Math.floor((avail + STACK_LINK_MIN) / (need + STACK_LINK_MIN)));
    V.violate(`第 ${V.pres.slides.length} 頁堆疊圖（stack）層高不足：${n} 層、每層 ${lh.toFixed(2)} 吋，至少要 ${need.toFixed(2)} 吋，項目文字會壓到框線與層的邊線（渲染後的檢查抓不到）。這個版位最多放 ${fit} 層；請減少層數、拿掉項目的 sub／icon、拿掉橫幅（strip）或插圖，或改用 onion。`);
  }
  L.forEach((l, i) => {
    const y = A.y + i * (lh + linkH), a = acc(l.accent), f = iso(s, A.x, y, A.w, lh, { accent: l.accent, dx, dy });
    lab(s, [{ text: l.label, options: { bold: true, fontSize: 40, breakLine: !!l.sub } }].concat(l.sub ? [{ text: l.sub, options: { fontSize: 28 } }] : []), f.x + 0.3, f.y, 4.3, f.h, { color: ink(a) });
    const x0 = f.x + 4.8, cw = f.w - 5.1, m = l.items.length, gap = 0.22, chipW = (cw - (m - 1) * gap) / m, chipH = Math.min(1.7, f.h - 0.4);
    l.items.forEach((it, j) => {
      it = typeof it === 'string' ? { label: it } : it;
      const px = x0 + j * (chipW + gap), py = f.y + (f.h - chipH) / 2;
      s.addShape(S().roundRect, { x: px, y: py, w: chipW, h: chipH, fill: { color: V.R('FFFFFF') }, line: { color: V.R('FFFFFF'), width: 1 }, rectRadius: 0.12, objectName: 'dg-chip' });
      let ty = py, th = chipH;
      if (it.icon) { V.iconBadge(s, px + (chipW - 0.6) / 2, py + 0.15, it.icon, { d: 0.6, color: a.dk || a.main }); ty = py + 0.8; th = chipH - 0.85; }
      lab(s, [{ text: it.label, options: { bold: true, fontSize: 32, breakLine: !!it.sub } }].concat(it.sub ? [{ text: it.sub, options: { fontSize: 28, color: V.GRAY } }] : []), px + 0.08, ty, chipW - 0.16, th, { align: 'center' });
    });
    if (i < n - 1) {
      V.arrow(s, 'updown', A.x + A.w / 2 - 0.3, y + lh + 0.1, 0.6, linkH - 0.2, 'core');
      if (o.link) lab(s, o.link, A.x + A.w / 2 + 0.55, y + lh, 5, linkH, { fontSize: 26, bold: true, color: V.GRAY });
    }
  });
}
// 樹狀圖：o: { root:{label,sub,icon,children:[…]}, colors:['core','contrast','method','result'] }
function tree(s, o) {
  const A = area(o, s), cols = o.colors || ['primary', 'core', 'contrast'];
  if (o.dir === 'h') return treeH(s, o, A, cols);
  const lc = (n) => (n.children && n.children.length ? n.children.reduce((t, c) => t + lc(c), 0) : 1);
  const dep = (n) => 1 + (n.children && n.children.length ? Math.max(...n.children.map(dep)) : 0);
  const D = dep(o.root), nl = lc(o.root), lvH = A.h / D, nh = Math.min(o.nodeH || 1.15, lvH - 0.55), unit = A.w / nl, nw = Math.min(3.9, unit * 0.92);
  const nodes = [], edges = [];
  let leaf = 0;
  const place = (n, d) => {
    let cx;
    const kids = (n.children || []).map((c) => place(c, d + 1));
    if (kids.length) { cx = (kids[0].cx + kids[kids.length - 1].cx) / 2; kids.forEach((k) => edges.push({ p: { cx, y: A.y + d * lvH + nh }, k })); }
    else { cx = A.x + (leaf + 0.5) * unit; leaf++; }
    const me = { cx, y: A.y + d * lvH, n, d }; nodes.push(me); return me;
  };
  place(o.root, 0);
  edges.forEach((e) => { const ym = e.p.y + (e.k.y - e.p.y) / 2, c = V.R('9C3D99'); conn(s, e.p.cx, e.p.y, e.p.cx, ym, { arrow: false, color: c, width: 3 }); conn(s, e.p.cx, ym, e.k.cx, ym, { arrow: false, color: c, width: 3 }); conn(s, e.k.cx, ym, e.k.cx, e.k.y, { arrow: false, color: c, width: 3 }); });
  nodes.forEach((m) => node(s, m.cx - nw / 2, m.y, nw, nh, m.n.label, { accent: cols[Math.min(m.d, cols.length - 1)], solid: m.d <= 1, icon: m.n.icon && nw > 2.8 ? m.n.icon : undefined, sub: m.n.sub, fs: 32 }));
}
// 金字塔：o: { levels:[{label,sub,accent}] }（由上到下，上窄下寬），右側為說明
function pyramid(s, o) {
  const lum = (h) => [0.3, 0.59, 0.11].reduce((v, k, j) => v + k * parseInt(h.substr(j * 2, 2), 16), 0), mids = [V.R('9C3D99'), V.R('6F3270')].sort((a, b) => lum(b) - lum(a));   // v10.32：中間兩層由淺到深（各主題的深淺不同，當場排）
  const A = area(o, s), n = o.levels.length, Wp = o.pyW || 11.0, cx = A.x + Wp / 2, lh = (A.h - (n - 1) * 0.18) / n;
  o.levels.forEach((lv, i) => {
    const y = A.y + i * (lh + 0.18), a = lv.accent ? acc(lv.accent) : i === 0 ? acc('contrast') : { main: [V.R('D05CA8'), mids[0], mids[1], V.R('452772'), V.R('2B2233')][Math.min(i, 4)] };
    const fun = o.variant === 'funnel';   // 漏斗：上寬下窄（轉換率、篩選）
    const wt = Wp * (fun ? 1 - 0.78 * i / n : 0.22 + 0.78 * i / n), wb = Wp * (fun ? 1 - 0.78 * (i + 1) / n : 0.22 + 0.78 * (i + 1) / n);
    const wm = Math.max(wt, wb), wl = (fun ? Math.min(wt, wb) : wm) - 0.6;
    s.addShape(S().custGeom, { x: cx - wm / 2, y, w: wm, h: lh, fill: { color: a.main }, line: { color: V.R('FFFFFF'), width: 2 }, shadow: mkSH(), objectName: 'dg-pyr',
      points: [{ x: (wm - wt) / 2, y: 0, moveTo: true }, { x: (wm + wt) / 2, y: 0 }, { x: (wm + wb) / 2, y: lh }, { x: (wm - wb) / 2, y: lh }, { close: true }] });
    lab(s, lv.label, cx - wl / 2, y, wl, lh, { fontSize: 34, bold: true, color: ink(a), align: 'center' });
    if (lv.sub) {
      conn(s, cx + (wt + wb) / 4 + 0.1, y + lh / 2, A.x + Wp + 0.6, y + lh / 2, { arrow: false, dash: true, color: V.R('D05CA8'), width: 2.5 });
      lab(s, lv.sub, A.x + Wp + 0.8, y, A.w - Wp - 0.8, lh, { fontSize: 32 });
    }
  });
}
// 洋蔥（一層包一層）：o: { rings:['最外層','…','核心'], notes:[字串，對應各層] }
// 各圈底部對齊，把圈與圈的間隔集中到上方放標籤：同心圓的標籤落在圓最窄的頂端，4 個字就壓線，4 層以上還會被內圈切掉。
// 標籤沒有外框，lab() 的估算不知道圓有多窄，所以在這裡用標籤上緣（核心圈用上下緣）的弦長算每圈放得下幾個字。
const ONION_CORE = 2.1, ONION_BAND_MIN = 0.6;   // 核心圈直徑；相鄰兩圈頂端的最小間隔（吋），再小標籤會碰到內圈
function onionFit(H, n) {   // 各圈標籤的可用寬度（吋）與圈間隔
  const D = Math.min(H, 5.6), step = n > 1 ? (D - ONION_CORE) / (n - 1) : 0, gh = 32 / 72;
  const room = (d, t) => 2 * Math.sqrt(Math.max(0, t * (d - t))) - 0.12;
  return { D, step, w: Array.from({ length: n }, (_, i) => { const d = D - i * step; return i === n - 1 ? room(d, (d - gh) / 2) : room(d, step / 2 + 0.06 - gh / 2); }) };
}
function onion(s, o) {
  const A = area(o, s), n = o.rings.length, { D, step, w } = onionFit(A.h, n), cx = A.x + D / 2 + 0.3, base = A.y + A.h / 2 + D / 2, em = 32 / 72;
  if (n > 1 && step < ONION_BAND_MIN) {
    V.violate(`第 ${V.pres.slides.length} 頁洋蔥圖（onion）層數太多：${n} 層時圈與圈只隔 ${step.toFixed(2)} 吋，標籤會碰到內圈。這個版位最多放 ${Math.floor((D - ONION_CORE) / ONION_BAND_MIN) + 1} 層；請減少層數，或拿掉橫幅（strip）。`);
  } else {
    const over = o.rings.map((r, i) => [r, i]).filter(([r, i]) => V.em(String(r)) * em > w[i]);
    if (over.length) V.violate(`第 ${V.pres.slides.length} 頁洋蔥圖（onion）標籤太長，會壓到圓框線：${over.map(([r, i]) => `「${r}」`).join('、')}。這個版位由外到內各圈最多 ${w.map((x) => Math.floor(x / em)).join('、')} 個全形字；請縮短標籤，細節寫到 notes。`);
  }
  const cols = ['core', 'contrast', 'primary', 'result', 'core'];
  o.rings.forEach((r, i) => {
    const d = D - i * step, top = base - d, last = i === n - 1, a = acc(cols[i % cols.length]);
    s.addShape(S().ellipse, { x: cx - d / 2, y: top, w: d, h: d, fill: { color: last ? a.main : a.tint }, line: { color: a.main, width: 2.5 }, objectName: 'dg-ring' });
    lab(s, r, cx - 1.8, top + (last ? d / 2 : step / 2 + 0.06) - 0.3, 3.6, 0.6, { fontSize: 32, bold: true, align: 'center', color: last ? ink(a) : V.R('452772') });
    if (o.notes && o.notes[i]) {
      const ny = A.y + 0.2 + i * ((A.h - 1.2) / Math.max(1, n - 1));
      const ly = last ? d / 2 : step / 2 + 0.06;   // 虛線從圈的邊緣、標籤的高度出發，才不會碰到標籤
      conn(s, cx + Math.sqrt(ly * (d - ly)), top + ly, A.x + D + 1.5, ny + 0.5, { arrow: false, dash: true, color: a.main, width: 2.5 });
      lab(s, o.notes[i], A.x + D + 1.7, ny, A.w - D - 1.7, 1.0, { fontSize: 32 });
    }
  });
}

// ---------- C/D. 過程與成熟度 ----------
// 階梯／成熟度：o: { steps:[{label,sub}], accent }（最後一階為實色成果）
function stairs(s, o) {
  const A = area(o, s), n = o.steps.length, gap = 0.3, w = (A.w - (n - 1) * gap) / n;
  o.steps.forEach((st, i) => {
    const h = A.h * (0.42 + 0.58 * (i + 1) / n), x = A.x + i * (w + gap), y = A.y + A.h - h, last = i === n - 1, a = acc(last ? 'result' : (o.accent || 'core'));
    s.addShape(S().roundRect, { x, y, w, h, fill: { color: last ? a.main : a.tint }, line: { color: a.main, width: 2 }, rectRadius: 0.14, shadow: mkSH(), objectName: 'dg-step' });
    lab(s, [{ text: `${i + 1}`, options: { fontSize: 52, bold: true, color: last ? V.R('FFFFFF') : a.main, breakLine: true } }, { text: st.label, options: { fontSize: 36, bold: true, breakLine: !!st.sub } }].concat(st.sub ? [{ text: st.sub, options: { fontSize: 28 } }] : []), x + 0.25, y + 0.15, w - 0.5, h - 0.3, { color: last ? V.R('FFFFFF') : V.R('2B2233'), valign: 'top' });
  });
}
// 使用者旅程：o: { stages:[{label, pain, fix}], painLabel, fixLabel }
function journey(s, o) {
  const A = area(o, s), n = o.stages.length, lw = 2.4, cw = (A.w - lw) / n, hh = 0.95, body = A.h - hh - 0.3, ph = body * 0.46, fh = body - ph;
  const rows = [{ k: 'pain', y: A.y + hh + 0.15, h: ph, a: acc('risk'), t: o.painLabel || '痛點' }, { k: 'fix', y: A.y + hh + 0.15 + ph + 0.15, h: fh, a: acc('result'), t: o.fixLabel || '解法' }];
  rows.forEach((r) => { s.addShape(S().roundRect, { x: A.x, y: r.y, w: lw - 0.15, h: r.h, fill: { color: r.a.main }, line: { color: r.a.main, width: 0 }, rectRadius: 0.12, objectName: 'dg-rowlab' }); lab(s, r.t, A.x, r.y, lw - 0.15, r.h, { fontSize: 32, bold: true, color: V.R('FFFFFF'), align: 'center' }); });
  o.stages.forEach((st, i) => {
    const x = A.x + lw + i * cw;
    s.addShape(S().homePlate, { x, y: A.y, w: cw - 0.06, h: hh, fill: { color: acc('primary').main }, line: { color: V.R('FFFFFF'), width: 0 }, objectName: 'dg-stage' });
    lab(s, st.label, x + 0.1, A.y, cw - 0.45, hh, { fontSize: 32, bold: true, color: V.R('FFFFFF'), align: 'center' });
    rows.forEach((r) => { s.addShape(S().roundRect, { x: x + 0.05, y: r.y, w: cw - 0.2, h: r.h, fill: { color: r.a.tint }, line: { color: r.a.main, width: 1.5 }, rectRadius: 0.12, objectName: 'dg-cell' }); lab(s, st[r.k], x + 0.2, r.y, cw - 0.5, r.h, { fontSize: 32, align: 'center' }); });
  });
}

// ---------- E. 場景：畫面解剖（視窗外框＋區塊＋引線標註） ----------
// o: { title, parts:[{x,y,w,h(0–1 比例),label,sub,accent,custom,deco:'bars'|'lines'}], callouts:[{label,sub,part,accent}], frameW }
function anatomy(s, o) {
  const A = area(o, s), fw = o.frameW ?? 11.4;
  s.addShape(S().roundRect, { x: A.x, y: A.y, w: fw, h: A.h, fill: { color: V.R('FFFFFF') }, line: { color: V.R('D9D3DE'), width: 2 }, rectRadius: 0.15, shadow: mkSH(), objectName: 'dg-frame' });
  s.addShape(S().roundRect, { x: A.x, y: A.y, w: fw, h: 0.6, fill: { color: V.R('EEE7F3') }, line: { color: V.R('EEE7F3'), width: 0 }, rectRadius: 0.15, objectName: 'dg-bar' });
  [V.R('E05A7A'), V.R('FFC857'), V.R('139A86')].forEach((c, i) => s.addShape(S().ellipse, { x: A.x + 0.25 + i * 0.32, y: A.y + 0.19, w: 0.22, h: 0.22, fill: { color: c }, line: { color: c, width: 0 }, objectName: 'dg-dot' }));
  if (o.title) lab(s, o.title, A.x + 1.4, A.y, fw - 1.8, 0.6, { fontSize: 24, color: V.GRAY });
  const ix = A.x + 0.3, iy = A.y + 0.85, iw = fw - 0.6, ih = A.h - 1.15, rects = [];
  o.parts.forEach((p) => {
    const x = ix + p.x * iw, y = iy + p.y * ih, w = p.w * iw, h = p.h * ih, a = acc(p.accent); rects.push({ x, y, w, h });
    s.addShape(S().roundRect, { x, y, w, h, fill: { color: p.custom ? V.R('FFFFFF') : a.tint }, line: { color: a.main, width: p.custom ? 3 : 1.5, dashType: p.custom ? 'dash' : 'solid' }, rectRadius: 0.1, objectName: 'dg-part' });
    lab(s, [{ text: p.label, options: { bold: true, fontSize: 32, breakLine: !!p.sub } }].concat(p.sub ? [{ text: p.sub, options: { fontSize: 26, color: V.GRAY } }] : []), x + 0.15, y + 0.08, w - 0.3, 0.95, { valign: 'top' });
    if (p.deco === 'bars') [0.35, 0.6, 0.45, 0.8].forEach((r, k) => { const bw = (w - 0.6) / 7; s.addShape(S().rect, { x: x + 0.3 + k * bw * 1.75, y: y + h - 0.2 - (h - 1.2) * r, w: bw, h: (h - 1.2) * r, fill: { color: a.main }, line: { color: a.main, width: 0 }, objectName: 'dg-deco' }); });
    if (p.deco === 'lines') [0, 1, 2].forEach((k) => s.addShape(S().roundRect, { x: x + 0.2, y: y + 1.05 + k * 0.32, w: (w - 0.4) * (1 - k * 0.2), h: 0.12, fill: { color: a.main }, line: { color: a.main, width: 0 }, rectRadius: 0.05, objectName: 'dg-deco' }));
  });
  const cx = A.x + fw + 1.0, cw = A.w - fw - 1.0, n = (o.callouts || []).length, ch = Math.min(1.5, (A.h - (n - 1) * 0.2) / Math.max(1, n));
  (o.callouts || []).forEach((c, i) => {
    const y = A.y + i * (ch + 0.2) + (A.h - n * ch - (n - 1) * 0.2) / 2, r = rects[c.part], a = acc(c.accent || o.parts[c.part].accent);
    conn(s, r.x + r.w, r.y + r.h / 2, cx - 0.08, y + ch / 2, { arrow: false, color: a.main, width: 2.5, dash: true });
    s.addShape(S().ellipse, { x: r.x + r.w - 0.12, y: r.y + r.h / 2 - 0.12, w: 0.24, h: 0.24, fill: { color: a.main }, line: { color: V.R('FFFFFF'), width: 1.5 }, objectName: 'dg-dot' });
    node(s, cx, y, cw, ch, c.label, { accent: c.accent || o.parts[c.part].accent, sub: c.sub, fs: 30 });
  });
}

// ---------- C. 對照與取捨 ----------
// 天秤型（取捨／權衡）：o: { left:{title,items:[…],accent}, right:{…}, tilt:度數（正＝右側較重、較低；預設 6）, beamW }
function balance(s, o) {
  const A = area(o, s), cx = A.x + A.w / 2, tilt = o.tilt ?? 4, L = o.beamW || 11.4, th = tilt * Math.PI / 180;
  const dx = (L / 2) * Math.cos(th), dy = (L / 2) * Math.sin(th), y0 = A.y + 0.6 + dy, hang = 0.7, pw = o.panW || 6.4;
  const pTop = (side) => y0 + (side === 'right' ? dy : -dy) + hang;
  const ph = A.y + A.h - Math.max(pTop('left'), pTop('right')) - 0.05;   // 兩側托盤等高；以較低的一側為準，才不會讓較低的托盤超出繪圖區（tilt 為負時左側較低）
  s.addShape(S().triangle, { x: cx - 0.7, y: y0, w: 1.4, h: A.y + A.h - y0 - 0.05, fill: { color: acc('core').main }, line: { color: V.R('FFFFFF'), width: 1.5 }, shadow: mkSH(), objectName: 'dg-fulcrum' });
  s.addShape(S().roundRect, { x: cx - L / 2, y: y0 - 0.14, w: L, h: 0.28, rotate: tilt, fill: { color: acc('primary').main }, line: { color: V.R('FFFFFF'), width: 1.5 }, rectRadius: 0.1, shadow: mkSH(), objectName: 'dg-beam' });
  s.addShape(S().ellipse, { x: cx - 0.22, y: y0 - 0.22, w: 0.44, h: 0.44, fill: { color: acc('contrast').main }, line: { color: V.R('FFFFFF'), width: 2 }, objectName: 'dg-pivot' });
  ['left', 'right'].forEach((side) => {
    const c = o[side], a = acc(c.accent || (side === 'right' && tilt > 0 ? 'result' : 'core')), heavy = (side === 'right') === (tilt > 0) && tilt !== 0, solid = !!c.solid || (c.solid !== false && heavy && o.solidHeavy);
    const ex = Math.max(A.x + pw / 2, Math.min(A.x + A.w - pw / 2, cx + (side === 'right' ? dx : -dx))), ey = y0 + (side === 'right' ? dy : -dy), top = pTop(side);
    conn(s, ex, ey, ex, top, { arrow: false, color: acc('primary').main, width: 3 });
    s.addShape(S().roundRect, { x: ex - pw / 2, y: top, w: pw, h: ph, fill: { color: solid ? a.main : V.R('FFFFFF') }, line: { color: a.main, width: 2.5 }, rectRadius: 0.14, shadow: mkSH(), objectName: 'dg-node' });
    const col = solid ? ink(a) : V.R('2B2233');
    const runs = [{ text: c.title, options: { bold: true, fontSize: 36, color: solid ? ink(a) : a.dk === V.R('2B2233') ? V.R('452772') : a.main, breakLine: true } }]
      .concat((c.items || []).map((t, i) => ({ text: '•  ' + t, options: { fontSize: 32, color: col, breakLine: i < c.items.length - 1 } })));
    lab(s, runs, ex - pw / 2 + 0.3, top + 0.1, pw - 0.6, ph - 0.2, { valign: 'middle' });
  });
}
// 2×2 象限：o: { xLabel, yLabel, cells:[左上, 右上, 左下, 右下]（各 {title, sub, icon, accent, solid}）, best:索引（該格以實色強調） }
function quadrant(s, o) {
  const A = area(o, s), lx = 1.5, ly = 0.85, gap = 0.3, gx = A.x + lx, gw = A.w - lx, gh = A.h - ly, cw = (gw - gap) / 2, ch = (gh - gap) / 2;
  const defs = ['core', 'contrast', 'core', 'result'];
  o.cells.forEach((c, i) => {
    const x = gx + (i % 2) * (cw + gap), y = A.y + Math.floor(i / 2) * (ch + gap), a = c.accent || defs[i], solid = c.solid || o.best === i;
    node(s, x, y, cw, ch, c.title, { accent: a, solid, icon: c.icon, sub: c.sub, fs: 32, sfs: 28 });
  });
  const ay = A.y + A.h - 0.45;   // 橫軸與軸名都要在繪圖區內（軸名 0.42 吋高、底端對齊繪圖區底端），否則會落進備忘稿保留區
  conn(s, gx, ay, gx + gw, ay, { color: acc('primary').main, width: 3 });
  conn(s, gx - 0.3, A.y + gh, gx - 0.3, A.y, { color: acc('primary').main, width: 3 });
  lab(s, o.xLabel || '', gx, ay + 0.03, gw, 0.42, { fontSize: 24, bold: true, color: V.GRAY, align: 'center' });
  lab(s, o.yLabel || '', A.x, A.y, lx - 0.4, gh, { fontSize: 24, bold: true, color: V.GRAY, align: 'center' });
}


// ============================================================
// v5 新增圖解類型（第 21–30 種）
// ============================================================
const rr = (s, x, y, w, h, fill, line, o = {}) => s.addShape(S().roundRect, Object.assign({ x, y, w, h, fill: { color: fill }, line: { color: line || fill, width: o.lw ?? 1.25 }, rectRadius: o.r ?? 0.2, objectName: o.name || 'dg-box' }, o.extra || {}));
const pill = (s, text, cx, cy, w, accent = 'contrast', fs = 32) => { const a = acc(accent); rr(s, cx - w / 2, cy - 0.28, w, 0.56, a.main, a.main, { r: 0.28, name: 'dg-pill' }); lab(s, text, cx - w / 2, cy - 0.28, w, 0.56, { fontSize: fs, bold: true, color: ink(a), align: 'center' }); };

// 21. 泳道圖：o: { lanes:[{label,icon,accent}], steps:[{lane:索引,label}] }（依序由左到右，連續步驟以曲線連接）
// 折行後最後一行是不是只剩一個中文字（純英數的長字由溢出檢查處理）
function stepOrphan(text, widthEm) {
  const t = String(text), n = wrapLines(t, widthEm);
  return n > 1 && /[\u4e00-\u9fff]$/.test(t) && wrapLines(t.slice(0, -1), widthEm) < n;
}
function swimlane(s, o) {
  const A = area(o, s), n = o.lanes.length, m = o.steps.length, lw = 2.7, lh = (A.h - (n - 1) * 0.14) / n, cw = (A.w - lw) / m, nh = Math.min(1.3, lh - 0.3), pos = [];
  o.lanes.forEach((l, i) => {
    const y = A.y + i * (lh + 0.14), a = acc(l.accent || (i % 2 ? 'contrast' : 'core'));
    rr(s, A.x, y, A.w, lh, i % 2 ? V.R('FFFFFF') : V.R('F8F3FA'), V.R('EADFF0'), { name: 'dg-lane' });
    rr(s, A.x, y, lw - 0.1, lh, a.main, a.main, { name: 'dg-lanehead' });
    lab(s, l.label, A.x + 0.15, y, lw - 0.4, lh, { fontSize: 32, bold: true, color: ink(a), align: 'center' });
  });
  // 議題 #43：步驟多時一格常差一個字，「寫下議題」會拆成「寫下議／題」。最後一行只剩一個字時，全部步驟一起改用較小的內距與 28pt；還是拆字就提醒。
  const orphan = (fs, pad) => o.steps.filter((st) => stepOrphan(st.label, (cw - 0.3 - (st.solid ? 0.24 : pad)) * 72 / fs)), tight = orphan(32, 0.55).length > 0, bad = tight ? orphan(28, 0.38) : [];
  if (bad.length) console.warn(`[diagrams] ⚠ D.swimlane 步驟文字會拆成最後一行只剩一個字：${bad.map((st) => `「${st.label}」`).join('、')}；${m} 個步驟時一格約放 ${Math.floor((cw - 0.68) * 72 / 28)} 個字，請縮短或減少步驟`);
  o.steps.forEach((st, j) => {
    const lane = o.lanes[st.lane], a = acc(lane.accent || (st.lane % 2 ? 'contrast' : 'core')), x = A.x + lw + j * cw + 0.15, y = A.y + st.lane * (lh + 0.14) + (lh - nh) / 2;
    pos.push({ x, y, w: cw - 0.3, h: nh });
    node(s, x, y, cw - 0.3, nh, st.label, { accent: lane.accent || (st.lane % 2 ? 'contrast' : 'core'), solid: st.solid, fs: tight ? 28 : 32, tight, center: true });
  });
  pos.slice(0, -1).forEach((p, j) => { const q = pos[j + 1]; conn(s, p.x + p.w + 0.02, p.y + p.h / 2, q.x - 0.04, q.y + q.h / 2, { color: V.R('D05CA8'), curve: Math.abs(q.y - p.y) > 0.05, width: 3.5 }); });
}

// 22. 文氏圖：o: { sets:[{label,sub,accent}]（2 或 3 個）, center:'交集名稱', notes:[{label,sub,accent}]（右側說明，可省略） }
// 圓一定要真的交疊，標籤要整段落在自己的圓裡、不碰其他圓與中央膠囊。標籤沒有外框，lab() 的估算不知道圓有多窄，所以在這裡用弦長算每個圓放得下幾個字。
// need＝各標籤需要的寬度（吋）。交疊程度由多到少試，第一個全部放得下的就用；都放不下時用最鬆的那個，回傳的 w 就是上限。
function vennFit(H, W0, n, lines, need = []) {
  const PW = 2.1 / 2 + 0.08, PH = 0.76 / 2 + 0.05, hh = lines * 32 * 1.25 / 72 / 2; let out;
  for (const k of n === 2 ? [0.7, 0.75] : [0.62, 0.68, 0.74, 0.8]) {   // k＝圓心距離÷直徑
    const d = Math.min(H / (n === 2 ? 1 : 1 + k * 0.866), (W0 - 0.2) / (1 + k), n === 2 ? 5.0 : 5.2), e = d * k, r = d / 2, g = e * 0.866;
    const c = n === 2 ? [[-e / 2, 0], [e / 2, 0]] : [[0, -g * 2 / 3], [-e / 2, g / 3], [e / 2, g / 3]];   // 以交集中心為原點
    const at = (i, y) => {   // 標籤中心高度為 y 時，圓內可用的左右範圍
      const y0 = y - hh, y1 = y + hh, ym = Math.max(Math.abs(y0 - c[i][1]), Math.abs(y1 - c[i][1])); if (ym >= r) return null;
      const hc = Math.sqrt(r * r - ym * ym) - 0.08; let L = c[i][0] - hc, R = c[i][0] + hc;
      c.forEach((q, m) => { const dy = Math.max(y0, Math.min(y1, q[1])) - q[1]; if (m === i || Math.abs(dy) >= r) return; const z = Math.sqrt(r * r - dy * dy) + 0.04; if (q[0] > c[i][0]) R = Math.min(R, q[0] - z); else L = Math.max(L, q[0] + z); });
      if (y1 > -PH && y0 < PH) { if (n === 3 && i === 0) return null; if (c[i][0] < 0) R = Math.min(R, -PW); else L = Math.max(L, PW); }
      if (n === 3 && i === 0) { R = Math.min(-L, R); L = -R; }
      return { x: (L + R) / 2, y, w: R - L };
    };
    const put = (i, want) => {   // 放得下的高度裡，選最靠近圓外側中段的；都放不下就選最寬的
      const y = c[i][1] + (n === 2 ? 0 : i ? 0.13 * d : -0.2 * d), all = [];
      if (n === 2) all.push(at(i, y)); else for (let v = -r; v <= r; v += 0.05) all.push(at(i, c[i][1] + v));
      const ok = all.filter((b) => b && b.w > 0), fit = ok.filter((b) => b.w >= want);
      return fit.length ? fit.reduce((a, b) => (Math.abs(b.y - y) < Math.abs(a.y - y) ? b : a)) : ok.reduce((a, b) => (b.w > a.w ? b : a), { x: c[i][0], y, w: 0 });
    };
    const low = Math.max(need[1] || 0, need[2] || 0), box = c.map((_, i) => put(i, n === 3 && i ? low : need[i] || 0));   // 下面兩個圓用同一個高度
    out = { d, c, box, max: c.map((_, i) => put(i, Infinity).w), top: n === 2 ? -r : c[0][1] - r, bot: n === 2 ? r : c[1][1] + r };
    if (box.every((b, i) => b.w >= (need[i] || 0))) break;
  }
  return out;
}
function venn(s, o) {
  const A = area(o, s), n = o.sets.length, W0 = o.notes ? Math.min(9.0, A.w) : A.w, em = 32 / 72, lines = o.sets.some((st) => st.sub) ? 2 : 1;
  const need = o.sets.map((st) => Math.max(V.em(String(st.label)), V.em(String(st.sub || ''))) * em), { d, c, box, max, top, bot } = vennFit(A.h, W0, n, lines, need);
  const mx = A.x + W0 / 2, my = A.y + A.h / 2 - (top + bot) / 2, cols = ['core', 'contrast', 'result'];
  const over = o.sets.filter((st, i) => need[i] > max[i]);
  if (over.length) V.violate(`第 ${V.pres.slides.length} 頁文氏圖（venn）標籤太長，會壓到圓框線：${over.map((st) => `「${V.em(String(st.sub || '')) > V.em(String(st.label)) ? st.sub : st.label}」`).join('、')}。這個版位各圓的名稱與說明每行最多 ${max.map((x) => Math.floor(x / em)).join('、')} 個全形字；請縮短，細節寫到 notes。`);
  o.sets.forEach((st, i) => { const a = acc(st.accent || cols[i]); s.addShape(S().ellipse, { x: mx + c[i][0] - d / 2, y: my + c[i][1] - d / 2, w: d, h: d, fill: { color: a.main, transparency: 55 }, line: { color: a.main, width: 2.5 }, objectName: 'dg-venn' }); });
  o.sets.forEach((st, i) => {
    const b = box[i], w = b.w + 0.1;
    lab(s, [{ text: st.label, options: { bold: true, fontSize: 32, breakLine: !!st.sub } }].concat(st.sub ? [{ text: st.sub, options: { fontSize: 32 } }] : []), mx + b.x - w / 2, my + b.y - 0.6, w, 1.2, { align: 'center', color: V.R('2B2233') });
  });
  if (o.center) { rr(s, mx - 1.05, my - 0.38, 2.1, 0.76, V.R('FFFFFF'), V.R('452772'), { r: 0.38, lw: 2, name: 'dg-pill', extra: { shadow: mkSH() } }); lab(s, o.center, mx - 1.05, my - 0.38, 2.1, 0.76, { fontSize: 32, bold: true, color: V.R('452772'), align: 'center' }); }
  if (o.notes) { const nx = A.x + W0 + 0.5, nw = A.w - W0 - 0.5, m = o.notes.length, nh = Math.min(1.5, (A.h - (m - 1) * 0.25) / m); o.notes.forEach((nt, i) => node(s, nx, A.y + (A.h - m * nh - (m - 1) * 0.25) / 2 + i * (nh + 0.25), nw, nh, nt.label, { accent: nt.accent || cols[i], sub: nt.sub, fs: 34 })); }
}

// 23. 路線圖：o: { phases:['Q1','Q2',…], tracks:[{label,accent,bars:[{from,to,label}]}] }（from／to 為階段索引，含頭尾）
function roadmap(s, o) {
  const A0 = area(o, s), m = o.phases.length, n = o.tracks.length, lw = 2.6, cw = (A0.w - lw) / m, hh = 0.85;
  // 泳道高度跟著軌數走（最高 1.9 吋）、整組在可用高度內垂直置中；只有 1～2 條軌道時不再撐成又高又空的大泳道
  const rh = Math.min(1.9, (A0.h - hh - 0.15 - (n - 1) * 0.15) / n), tot = hh + 0.15 + n * rh + (n - 1) * 0.15, A = Object.assign({}, A0, { y: A0.y + (A0.h - tot) / 2, h: tot });
  o.phases.forEach((p, i) => { s.addShape(S().homePlate, { x: A.x + lw + i * cw, y: A.y, w: cw - 0.06, h: hh, fill: { color: i === m - 1 ? acc('result').main : acc('primary').main }, line: { color: V.R('FFFFFF'), width: 0 }, objectName: 'dg-stage' }); lab(s, p, A.x + lw + i * cw + 0.1, A.y, cw - 0.45, hh, { fontSize: 32, bold: true, color: V.R('FFFFFF'), align: 'center' }); });
  o.tracks.forEach((tr, k) => {
    const y = A.y + hh + 0.15 + k * (rh + 0.15), a = acc(tr.accent || (k % 2 ? 'contrast' : 'core'));
    rr(s, A.x + lw, y, A.w - lw, rh, k % 2 ? V.R('FFFFFF') : V.R('F8F3FA'), V.R('EADFF0'), { name: 'dg-lane' });
    lab(s, tr.label, A.x, y, lw - 0.15, rh, { fontSize: 32, bold: true, color: a.main === V.R('9C3D99') ? V.R('452772') : a.main, align: 'right' });
    tr.bars.forEach((b) => { const bx = A.x + lw + b.from * cw + 0.1, bw = (b.to - b.from + 1) * cw - 0.2; rr(s, bx, y + 0.17, bw, rh - 0.34, a.main, a.main, { r: (rh - 0.34) / 2, name: 'dg-bar', extra: { shadow: mkSH() } }); lab(s, b.label, bx + 0.15, y + 0.17, bw - 0.3, rh - 0.34, { fontSize: 32, bold: true, color: ink(a), align: 'center' }); });
  });
}

// 24. 飛輪／環形分段：o: { steps:[{label,sub,icon}]（3–6 段）, center:'中心字' }，各段以弧形色塊表示，外圍標籤
function flywheel(s, o) {
  const A = area(o, s), n = o.steps.length, D = Math.min(A.h, 4.2), cx = A.x + A.w / 2, cy = A.y + A.h / 2, nw = 5.0, nh = 1.3, gapDeg = 5;
  const shades = [V.R('452772'), V.R('6F3270'), V.R('9C3D99'), V.R('B54E9E'), V.R('D05CA8'), V.R('D79BC6')];
  o.steps.forEach((st, i) => {
    const a0 = -90 + (360 / n) * i + gapDeg / 2, a1 = -90 + (360 / n) * (i + 1) - gapDeg / 2, mid = ((a0 + a1) / 2) * Math.PI / 180;
    s.addShape(S().blockArc, { x: cx - D / 2, y: cy - D / 2, w: D, h: D, angleRange: [(a0 + 360) % 360, (a1 + 360) % 360], arcThicknessRatio: 0.3, fill: { color: shades[i % shades.length] }, line: { color: V.R('FFFFFF'), width: 1.5 }, objectName: 'dg-arc' });
    const rm = D / 2 * 0.85;
    lab(s, String(i + 1), cx + rm * Math.cos(mid) - 0.3, cy + rm * Math.sin(mid) - 0.3, 0.6, 0.6, { fontSize: 32, bold: true, color: V.R('FFFFFF'), align: 'center' });
    const right = Math.cos(mid) >= 0, ny = cy + Math.sin(mid) * (A.h / 2 - nh / 2 - 0.1) - nh / 2, nx = right ? cx + D / 2 + 0.9 : cx - D / 2 - 0.9 - nw;
    const nyc = Math.max(A.y, Math.min(A.y + A.h - nh, ny)); conn(s, cx + (D / 2) * Math.cos(mid), cy + (D / 2) * Math.sin(mid), right ? nx - 0.05 : nx + nw + 0.05, nyc + nh / 2, { color: V.R('D05CA8'), curve: true, width: 3 });
    node(s, nx, nyc, nw, nh, `${i + 1}  ${st.label}`, { accent: i === n - 1 ? 'result' : 'core', icon: st.icon, sub: st.sub, fs: 32 });
  });
  if (o.center) lab(s, o.center, cx - D * 0.3, cy - 0.6, D * 0.6, 1.2, { fontSize: 36, bold: true, color: V.R('452772'), align: 'center' });
}

// 25. 決策分支：o: { question:'問題', icon, branches:[{tag:'是／否', label, sub, accent, icon}] }
// 議題 #43：三個以上分支時，標籤排成一直欄、緊貼各自的方塊，連線只畫到標籤左邊；放在連線中間會彼此相疊、也被線壓過。兩個分支維持放在連線中間；四個時縮小間距與字級，說明文字和橫幅才能同時放得下。
function decision(s, o) {
  const A = area(o, s), n = o.branches.length, many = n >= 3, gap = n >= 4 ? 0.2 : 0.3, dw = 5.4, dh = Math.min(A.h - 0.2, 3.8), cy = A.y + A.h / 2, bx = A.x + dw + 3.3, bw = A.w - dw - 3.3, bh = Math.min(1.7, (A.h - (n - 1) * gap) / n);
  s.addShape(S().diamond, { x: A.x, y: cy - dh / 2, w: dw, h: dh, fill: { color: acc('primary').main }, line: { color: mix(V.R('452772'), V.R('FFFFFF'), 0.5), width: 1.5 }, shadow: mkSH(), objectName: 'dg-diamond' });
  lab(s, o.question, A.x + 1.2, cy - dh / 2 + 0.6, dw - 2.4, dh - 1.2, { fontSize: 34, bold: true, color: V.R('FFFFFF'), align: 'center' });
  o.branches.forEach((b, i) => {
    const y = A.y + (A.h - n * bh - (n - 1) * gap) / 2 + i * (bh + gap), by = y + bh / 2, ac = b.accent || (i === 0 ? 'result' : 'risk'), a = acc(ac), px = bx - 0.9;
    conn(s, A.x + dw + 0.02, cy, many ? px - 0.8 : bx - 0.05, by, { color: a.main, curve: Math.abs(by - cy) > 0.05, width: 4 });
    pill(s, b.tag, many ? px : A.x + dw + 1.2, many ? by : (cy + by) / 2 + (by < cy ? -0.05 : 0.05), 1.5, ac);
    node(s, bx, y, bw, bh, b.label, { accent: ac, solid: i === 0, icon: b.icon, sub: b.sub, fs: n >= 4 && b.sub ? 32 : 34 });
  });
}

// 26. 指標牆：o: { tiles:[{num,label,delta,icon,accent}]（3–4 個） }
function kpi(s, o) {
  const A0 = area(o, s);
  if (o.variant === 'list') return kpiList(s, o, A0);
  if (o.tiles.length > 4) return kpiGrid(s, o, A0);
  const A = A0, n = o.tiles.length, gap = 0.4, w = (A.w - (n - 1) * gap) / n;
  // 議題 #49：圖示、數字、標籤、增減當一組垂直置中（以前位置寫死，卡片高時下方空一大塊）。任一格有圖示或增減時，每一格都留同樣的位置，數字才會對齊。
  const icH = o.tiles.some((t) => t.icon) ? 0.85 : 0, dlH = o.tiles.some((t) => t.delta) ? 0.8 : 0, y0 = A.y + Math.max(0.15, (A.h - icH - 2.25 - dlH) / 2);
  o.tiles.forEach((t, i) => {
    const x = A.x + i * (w + gap), a = acc(t.accent || (i === 0 ? 'primary' : 'core')), solid = i === 0 && o.solidFirst !== false;
    rr(s, x, A.y, w, A.h, solid ? a.main : V.R('FFFFFF'), solid ? a.main : mix(a.main, V.R('FFFFFF'), 0.62), { r: 0.28, name: 'dg-tile', extra: { shadow: mkSH() } });
    if (t.icon) V.iconBadge(s, x + (w - 0.8) / 2, y0, t.icon, { d: 0.8, color: solid ? V.R('9C3D99') : a.main });
    lab(s, t.num, x + 0.15, y0 + icH, w - 0.3, 1.5, { fontSize: 72, bold: true, color: solid ? V.R('FFFFFF') : (a.main === V.R('9C3D99') ? V.R('9C3D99') : a.main), align: 'center' });
    lab(s, t.label, x + 0.25, y0 + icH + 1.5, w - 0.5, 0.75, { fontSize: 32, color: solid ? V.R('FFFFFF') : V.R('2B2233'), align: 'center' });
    if (t.delta) pill(s, t.delta, x + w / 2, Math.min(y0 + icH + 2.7, A.y + A.h - 0.5), Math.min(w - 0.6, 3.2), 'result', 28);
  });
}

// 27. 混亂→有序：o: { before:{title,items:[…]}, after:{title,items:[…]} }（左側散落歪斜、右側整齊排列）
function transform(s, o) {
  const A0 = area(o, s), pw = 7.6, gap = A0.w - 2 * pw, hh = 0.75;
  const bi = o.before.items, ai = o.after.items;
  // 面板高度跟著項目列數走（每列最多 2.1 吋）、在可用高度內垂直置中；項目少時不再撐成又高又空的大框
  const rows = Math.max(Math.ceil(bi.length / 2), Math.ceil(ai.length / 2), 1), pitch = Math.min(2.1, (A0.h - hh - 0.7) / rows), PH = Math.min(A0.h, hh + 0.7 + rows * pitch);
  const A = Object.assign({}, A0, { y: A0.y + (A0.h - PH) / 2, h: PH }), lx = A.x, rx = A.x + pw + gap;
  rr(s, lx, A.y, pw, A.h, V.R('FFFFFF'), V.R('BDB3C8'), { r: 0.25, lw: 2, name: 'dg-panel', extra: { line: { color: V.R('BDB3C8'), width: 2, dashType: 'dash' } } });
  rr(s, rx, A.y, pw, A.h, V.R('F3ECF8'), V.R('9C3D99'), { r: 0.25, lw: 2, name: 'dg-panel', extra: { shadow: mkSH() } });
  pill(s, o.before.title, lx + 1.4, A.y + 0.1, 2.6, 'risk', 28); pill(s, o.after.title, rx + 1.4, A.y + 0.1, 2.6, 'result', 28);
  const cw = 3.0, ch = 0.72, rot = [-7, 5, -4, 8, -6, 3], offs = [[0.35, 0.1], [3.55, 0.45], [0.7, 0.55], [3.2, 0.35], [0.3, 0.7], [3.7, 0.55]];
  bi.forEach((t, i) => { const col = i % 2, row = Math.floor(i / 2), x = lx + 0.45 + col * 3.15 + (i % 3 - 1) * 0.15, y = A.y + hh + 0.3 + row * ((A.h - hh - 0.7) / Math.ceil(bi.length / 2)) + (i % 2 ? 0.2 : 0);
    s.addShape(S().roundRect, { x, y, w: cw, h: ch, rotate: rot[i % rot.length], fill: { color: V.R('F1EDF5') }, line: { color: V.R('BDB3C8'), width: 1.25 }, rectRadius: 0.16, objectName: 'dg-chip' });
    lab(s, t, x, y, cw, ch, { fontSize: 32, color: V.R('6B6177'), align: 'center', rotate: rot[i % rot.length] }); });
  ai.forEach((t, i) => { const col = i % 2, row = Math.floor(i / 2), x = rx + 0.45 + col * 3.15, y = A.y + hh + 0.3 + row * ((A.h - hh - 0.7) / Math.ceil(ai.length / 2));
    node(s, x, y, cw, ch, t, { accent: 'core', fs: 32, center: true, flat: true }); });
  V.arrow(s, 'right', A.x + pw + (gap - 0.9) / 2, A.y + A.h / 2 - 0.4, 0.9, 0.8, 'core');
}

// 28. 心智圖：o: { center:'中心', branches:[{label,kids:[…]}]（2–4 個，左右對分） }
function mindmap(s, o) {
  const A = area(o, s), n = o.branches.length, cx = A.x + A.w / 2, cy = A.y + A.h / 2, cd = 2.8, bw = 2.7, bh = 0.95, kw = 3.1, kh = 0.75;
  s.addShape(S().ellipse, { x: cx - cd / 2, y: cy - cd / 2, w: cd, h: cd, fill: { color: acc('primary').main }, line: { color: mix(V.R('452772'), V.R('FFFFFF'), 0.5), width: 2 }, shadow: mkSH(), objectName: 'dg-core' });
  lab(s, o.center, cx - cd / 2 + 0.2, cy - cd / 2, cd - 0.4, cd, { fontSize: 36, bold: true, color: V.R('FFFFFF'), align: 'center' });
  const cols = ['core', 'contrast', 'result', 'core'];
  o.branches.forEach((b, i) => {
    const right = i % 2 === 0, k = Math.floor(i / 2), per = Math.ceil(n / 2), by = A.y + (A.h / per) * (k + 0.5) - bh / 2, bx = right ? cx + cd / 2 + 0.8 : cx - cd / 2 - 0.8 - bw, a = acc(cols[i % 4]);
    conn(s, right ? cx + cd / 2 - 0.1 : cx - cd / 2 + 0.1, cy, right ? bx : bx + bw, by + bh / 2, { color: a.main, arrow: false, curve: true, width: 4.5 });
    node(s, bx, by, bw, bh, b.label, { accent: cols[i % 4], solid: true, fs: 32, center: true });
    (b.kids || []).forEach((kd, j) => { const m = b.kids.length, ky = by + bh / 2 + (j - (m - 1) / 2) * (kh + 0.18) - kh / 2, kx = right ? bx + bw + 0.45 : bx - 0.45 - kw;
      conn(s, right ? bx + bw : bx, by + bh / 2, right ? kx : kx + kw, ky + kh / 2, { color: a.main, arrow: false, dot: false, curve: true, width: 2.5 });
      node(s, kx, ky, kw, kh, kd, { accent: cols[i % 4], fs: 32, center: true, flat: true }); });
  });
}

// 29. 蜂巢能力圖：o: { cells:[{label,sub,icon}]（3–5 個）, accent } 左側六角形圖示簇，右側逐項說明
function honeycomb(s, o) {
  const A = area(o, s), n = o.cells.length, hw = 2.3, hh = 2.0, cols = [[0, 0], [0, 1], [1, 0.5], [2, 0], [2, 1]];
  const order = n === 3 ? [[0, 0], [0, 1], [1, 0.5]] : n === 4 ? [[0, 0], [0, 1], [1, 0.5], [2, 0.5]] : cols;
  const bx = A.x + 0.3, by = A.y + (A.h - 2 * hh - 0.1) / 2, shades = [V.R('452772'), V.R('9C3D99'), V.R('D05CA8'), V.R('6F3270'), V.R('B54E9E')];
  order.forEach(([c, r], i) => {
    const x = bx + c * hw * 0.76, y = by + r * (hh + 0.06);
    s.addShape(S().hexagon, { x, y, w: hw, h: hh, fill: { color: shades[i] }, line: { color: V.R('FFFFFF'), width: 3 }, shadow: mkSH(), objectName: 'dg-hex' });
    if (o.cells[i].icon) V.iconBadge(s, x + hw / 2 - 0.4, y + hh / 2 - 0.65, o.cells[i].icon, { d: 0.8, color: V.R('2B2233') });
    lab(s, String(i + 1), x, y + hh / 2 + 0.2, hw, 0.6, { fontSize: 36, bold: true, color: V.R('FFFFFF'), align: 'center' });
  });
  const lx = bx + 2 * hw * 0.76 + hw + 0.8, lw = A.x + A.w - lx, nh = Math.min(1.25, (A.h - (n - 1) * 0.12) / n);
  o.cells.forEach((c, i) => { const y = A.y + (A.h - n * nh - (n - 1) * 0.15) / 2 + i * (nh + 0.15), tight = nh < 1.0; node(s, lx, y, lw, nh, tight && c.sub ? `${i + 1}  ${c.label}：${c.sub}` : `${i + 1}  ${c.label}`, { accent: i % 2 ? 'contrast' : 'core', sub: tight ? undefined : c.sub, fs: tight ? 30 : 32, sfs: 32 }); });
}

// 30. 跨越鴻溝：o: { from:{label,sub}, to:{label,sub}, steps:[…]（橋面上的 2–4 個關鍵步驟） }
function bridge(s, o) {
  const A = area(o, s), n = o.steps.length, pw = 3.9, ph = 2.3, gy = A.y + A.h - 0.15, deckY = Math.min(A.y + A.h * 0.55, n >= 4 ? gy - ph - 0.36 : Infinity), ext = n >= 4 ? 1.2 : 0.3, bx = A.x + pw - ext, bw = A.w - 2 * (pw - ext);   // 4 步時橋面往兩端多伸 0.9 吋（架在兩側的方塊上方），每個步驟框才放得下 4 個字
  const f = iso(s, A.x, gy - ph, pw, ph, { accent: 'core', dx: 0.6, dy: 0.35 }); lab(s, [{ text: o.from.label, options: { bold: true, fontSize: 34, breakLine: !!o.from.sub } }].concat(o.from.sub ? [{ text: o.from.sub, options: { fontSize: 32 } }] : []), f.x + 0.1, f.y, f.w - 0.2, f.h, { color: V.R('FFFFFF'), align: 'center' });
  const g = iso(s, A.x + A.w - pw, gy - ph, pw, ph, { accent: 'result', dx: 0.6, dy: 0.35 }); lab(s, [{ text: o.to.label, options: { bold: true, fontSize: 34, breakLine: !!o.to.sub } }].concat(o.to.sub ? [{ text: o.to.sub, options: { fontSize: 32 } }] : []), g.x + 0.1, g.y, g.w - 0.2, g.h, { color: V.R('FFFFFF'), align: 'center' });
  rr(s, bx, deckY, bw, 0.28, acc('primary').main, acc('primary').main, { r: 0.14, name: 'dg-deck', extra: { shadow: mkSH() } });
  const cw = bw / n;
  o.steps.forEach((t, i) => { const cx = bx + cw * (i + 0.5); rr(s, cx - 0.09, deckY + 0.28, 0.18, gy - deckY - 0.28, mix(V.R('452772'), V.R('FFFFFF'), 0.5), mix(V.R('452772'), V.R('FFFFFF'), 0.5), { r: 0.04, name: 'dg-pillar' }); node(s, cx - cw / 2 + 0.12, deckY - 1.55, cw - 0.24, 1.3, t, { accent: i === n - 1 ? 'result' : 'core', fs: 32, center: true }); });
}

// ⑤ 圖解組合頁：把繪圖區分成上下（或左右）兩個子區，各傳一個函式繪製。
// D.split(s, topFn, bottomFn, opts)
//   topFn / bottomFn：(slide, area) => void，area = { x, y, w, h }
//   opts.dir：'vertical'（上下，預設）| 'horizontal'（左右）
//   opts.gap：兩區間距（吋，預設 0.35）
//   opts.ratio：第一區佔比（0–1，預設 0.5）
//   opts.strip：底部橫幅文字（與 area() 一致）
//   各函式接到的 area 可直接傳給 D.* 的 x/y/w/h 參數
function split(s, topFn, bottomFn, opts = {}) {
  const L = V.LAYOUT;
  let baseH = L.bottom - L.top;
  if (opts.strip) { V.footStrip(s, opts.strip, opts.stripFill); baseH = L.bottom - L.top - L.stripH - L.gap; }
  const A = { x: opts.x ?? X0, y: opts.y ?? L.top, w: opts.w ?? W, h: baseH };
  const gap = opts.gap ?? 0.35;
  const ratio = opts.ratio ?? 0.5;
  if ((opts.dir || 'vertical') === 'vertical') {
    const h1 = (A.h - gap) * ratio, h2 = A.h - gap - h1;
    topFn(s, { x: A.x, y: A.y, w: A.w, h: h1 });
    bottomFn(s, { x: A.x, y: A.y + h1 + gap, w: A.w, h: h2 });
  } else {
    const w1 = (A.w - gap) * ratio, w2 = A.w - gap - w1;
    topFn(s, { x: A.x, y: A.y, w: w1, h: A.h });
    bottomFn(s, { x: A.x + w1 + gap, y: A.y, w: w2, h: A.h });
  }
}


// ================= 變體（同一種圖的不同樣子）=================
// 流程：D.process(s, { steps:[{label,sub,icon}], variant:'auto'|'cards'|'chevron'|'vertical'|'snake'|'loop', strip })
//   auto：3 步 cards、4–5 步 chevron、6–8 步 snake。loop＝橫列加回頭箭頭（可重複的流程，3–5 步）。
function process(s, o) {
  const A = area(o, s), st = o.steps, n = st.length;
  const v = o.variant && o.variant !== 'auto' ? o.variant : (n <= 3 ? 'cards' : n <= 5 ? 'chevron' : 'snake');
  const ac = (i) => o.accent || (i === n - 1 && o.final !== false ? 'result' : 'core');
  if (v === 'chevron') {
    const ch = Math.min(2.4, A.h * 0.5), ov = 0.18, cw = (A.w + (n - 1) * ov) / n;
    st.forEach((p, i) => {
      const a = acc(i === n - 1 && o.final !== false ? 'result' : (o.accent || 'core')), x = A.x + i * (cw - ov), last = i === n - 1;
      s.addShape(S().chevron, { x, y: A.y, w: cw, h: ch, fill: { color: last ? a.main : (i === 0 ? V.R('452772') : a.main) }, line: { color: V.R('FFFFFF'), width: 2 }, shadow: mkSH(), objectName: 'dg-step' });
      lab(s, [{ text: String(i + 1), options: { fontSize: 40, bold: true, breakLine: true } }, { text: p.label, options: { fontSize: 32, bold: true } }], x + 0.55, A.y, cw - 1.1, ch, { color: V.R('FFFFFF'), align: 'center' });
      if (p.sub) lab(s, p.sub, x + 0.25, A.y + ch + 0.3, cw - 0.5, A.h - ch - 0.3, { fontSize: 34, color: V.R('2B2233'), align: 'center', valign: 'top' });
    });
  } else if (v === 'vertical') {
    const gap = 0.3, rh = (A.h - (n - 1) * gap) / n, nw = A.w, dc = Math.min(1.0, rh), nfs = dc >= 1.0 ? 40 : Math.max(24, Math.min(40, Math.floor(dc * 72 / 1.2 / 2) * 2));
    st.forEach((p, i) => {
      const y = A.y + i * (rh + gap), a = acc(ac(i));
      node(s, A.x + 1.3, y, nw - 1.3, rh, p.label, { accent: ac(i), sub: p.sub, icon: p.icon, fs: 38, sfs: 32, solid: i === n - 1 && o.final !== false });
      // v10.8.0：序號圓直徑 = min(1.0, 列高)，列高不到 1 吋（6 列以上）時圓不再超出內容區上下緣；字級跟著縮（不低於 24pt）
      s.addShape(S().ellipse, { x: A.x, y: y + rh / 2 - dc / 2, w: dc, h: dc, fill: { color: a.main }, line: { color: V.R('FFFFFF'), width: 2 }, shadow: mkSH(), objectName: 'dg-step' });
      lab(s, String(i + 1), A.x, y + rh / 2 - dc / 2, dc, dc, { fontSize: nfs, bold: true, color: ink(a), align: 'center' });
      if (i < n - 1) conn(s, A.x + dc / 2, y + rh / 2 + dc / 2, A.x + dc / 2, y + rh + gap + rh / 2 - dc / 2, { color: V.R('D05CA8'), width: 4 });
    });
  } else if (v === 'snake') {
    const per = Math.ceil(n / 2), gap = 0.7, rowGap = 0.9, nh = Math.min(1.8, (A.h - rowGap) / 2), nw = (A.w - (per - 1) * gap) / per, pos = [];
    st.forEach((p, i) => {
      const r = Math.floor(i / per), c0 = i % per, c = r % 2 ? per - 1 - c0 : c0, x = A.x + c * (nw + gap), y = A.y + r * (nh + rowGap);
      pos.push({ x, y, r }); node(s, x, y, nw, nh, p.label, { accent: ac(i), sub: p.sub, icon: p.icon, fs: 34, sfs: 32, solid: i === n - 1 && o.final !== false });
    });
    pos.forEach((p, i) => {
      if (i === n - 1) return; const q = pos[i + 1];
      if (q.y !== p.y) conn(s, p.x + nw / 2, p.y + nh + 0.05, q.x + nw / 2, q.y - 0.05, { color: V.R('D05CA8'), width: 5 });
      else if (q.x > p.x) conn(s, p.x + nw + 0.05, p.y + nh / 2, q.x - 0.05, q.y + nh / 2, { color: V.R('D05CA8'), width: 5 });
      else conn(s, p.x - 0.05, p.y + nh / 2, q.x + nw + 0.05, q.y + nh / 2, { color: V.R('D05CA8'), width: 5 });
    });
  } else {   // cards / loop
    const gap = v === 'cards' ? 1.2 : 0.9, nh = v === 'loop' ? Math.min(2.2, A.h - 1.6) : Math.min(3.2, A.h), nw = (A.w - (n - 1) * gap) / n;
    st.forEach((p, i) => {
      const x = A.x + i * (nw + gap), y = A.y + (v === 'loop' ? 0 : (A.h - nh) / 2);
      node(s, x, y, nw, nh, p.label, { accent: ac(i), sub: p.sub, icon: p.icon, fs: 38, sfs: 32, solid: i === n - 1 && o.final !== false });
      if (i < n - 1) conn(s, x + nw + 0.05, y + nh / 2, x + nw + gap - 0.05, y + nh / 2, { color: V.R('D05CA8'), width: 5 });
    });
    if (v === 'loop') {
      const y0 = A.y + nh + 0.05, yb = A.y + A.h - 0.35, xs = A.x + nw / 2, xe = A.x + (n - 1) * (nw + gap) + nw / 2;
      conn(s, xe, y0, xe, yb, { arrow: false, color: V.R('D05CA8'), width: 5 }); conn(s, xe, yb, xs, yb, { arrow: false, color: V.R('D05CA8'), width: 5 }); conn(s, xs, yb, xs, y0 + 0.05, { color: V.R('D05CA8'), width: 5 });
      if (o.loopLabel) lab(s, o.loopLabel, xs + 0.5, yb - 0.75, xe - xs - 1, 0.6, { fontSize: 30, bold: true, color: V.R('9C3D99'), align: 'center' });
    }
  }
}

// 樹狀（橫向）：由左向右展開，適合層數少、葉子多的分類
function treeH(s, o, A, cols) {
  const lc = (n) => (n.children && n.children.length ? n.children.reduce((t, c) => t + lc(c), 0) : 1);
  const dep = (n) => 1 + (n.children && n.children.length ? Math.max(...n.children.map(dep)) : 0);
  const Dp = dep(o.root), nl = lc(o.root), unit = A.h / nl, nh = Math.min(1.05, unit * 0.85), gapX = 0.9, nw = (A.w - (Dp - 1) * gapX) / Dp;
  const nodes = [], edges = []; let leaf = 0;
  const place = (n, d) => {
    const kids = (n.children || []).map((c) => place(c, d + 1)); let cy;
    if (kids.length) { cy = (kids[0].cy + kids[kids.length - 1].cy) / 2; kids.forEach((k) => edges.push({ p: { x: A.x + d * (nw + gapX) + nw, cy }, k })); } else { cy = A.y + (leaf + 0.5) * unit; leaf++; }
    const me = { x: A.x + d * (nw + gapX), cy, n, d }; nodes.push(me); return me;
  };
  place(o.root, 0);
  edges.forEach((e) => { const xm = e.p.x + gapX / 2, c = V.R('9C3D99'); conn(s, e.p.x, e.p.cy, xm, e.p.cy, { arrow: false, color: c, width: 3 }); conn(s, xm, e.p.cy, xm, e.k.cy, { arrow: false, color: c, width: 3 }); conn(s, xm, e.k.cy, e.k.x, e.k.cy, { arrow: false, color: c, width: 3 }); });
  nodes.forEach((m) => node(s, m.x, m.cy - nh / 2, nw, nh, m.n.label, { accent: cols[Math.min(m.d, cols.length - 1)], solid: m.d === 0, sub: m.n.sub, fs: 32 }));
}

// 指標牆：5–6 個 → 3 欄兩列的小格；variant:'list' → 每列「大數字＋說明」（3–5 列，適合有先後或排名）
function kpiGrid(s, o, A) {
  const n = o.tiles.length, cols = n <= 6 ? 3 : 4, rows = Math.ceil(n / cols), gap = 0.35, w = (A.w - (cols - 1) * gap) / cols, h = (A.h - (rows - 1) * gap) / rows;
  o.tiles.forEach((t, i) => {
    const x = A.x + (i % cols) * (w + gap), y = A.y + Math.floor(i / cols) * (h + gap), a = acc(t.accent || (i === 0 ? 'primary' : 'core')), solid = i === 0 && o.solidFirst !== false;
    rr(s, x, y, w, h, solid ? a.main : V.R('FFFFFF'), solid ? a.main : mix(a.main, V.R('FFFFFF'), 0.62), { r: 0.24, name: 'dg-tile', extra: { shadow: mkSH() } });
    lab(s, t.num, x + 0.15, y + 0.15, w - 0.3, h * 0.5, { fontSize: 60, bold: true, color: solid ? V.R('FFFFFF') : a.main, align: 'center' });
    lab(s, t.label, x + 0.2, y + h * 0.52, w - 0.4, h * 0.42, { fontSize: 32, color: solid ? V.R('FFFFFF') : V.R('2B2233'), align: 'center', valign: 'top' });
  });
}
function kpiList(s, o, A) {
  const n = o.tiles.length, gap = 0.28, h = (A.h - (n - 1) * gap) / n, nw = 5.2;
  o.tiles.forEach((t, i) => {
    const y = A.y + i * (h + gap), a = acc(t.accent || (i === 0 ? 'primary' : 'core')), solid = i === 0 && o.solidFirst !== false;
    rr(s, A.x, y, nw, h, solid ? a.main : mix(a.main, V.R('FFFFFF'), 0.85), solid ? a.main : mix(a.main, V.R('FFFFFF'), 0.62), { r: 0.22, name: 'dg-tile', extra: { shadow: mkSH() } });
    lab(s, t.num, A.x + 0.1, y, nw - 0.2, h, { fontSize: 60, bold: true, color: solid ? V.R('FFFFFF') : a.main, align: 'center' });
    rr(s, A.x + nw + 0.25, y, A.w - nw - 0.25, h, V.R('FFFFFF'), mix(a.main, V.R('FFFFFF'), 0.62), { r: 0.22, name: 'dg-tile', extra: { shadow: mkSH() } });
    lab(s, t.label, A.x + nw + 0.6, y, A.w - nw - 0.95, h, { fontSize: 34, color: V.R('2B2233') });
  });
}

// 垂直時間軸：D.timelineV(s, { items:[{label, body}], variant:'zigzag'|'left' })（3–6 個；zigzag 左右交錯，left 軸在左）
function timelineV(s, o) {
  const A = area(o, s), it = o.items, n = it.length, zig = o.variant !== 'left', gap = 0.2, rh = (A.h - (n - 1) * gap) / n, cx = zig ? A.x + A.w / 2 : A.x + 0.6, cw = zig ? A.w / 2 - 1.0 : A.w - 1.8;
  s.addShape(S().rect, { x: cx - 0.04, y: A.y + 0.2, w: 0.08, h: A.h - 0.4, fill: { color: V.R('D79BC6') }, line: { color: V.R('D79BC6'), width: 0 }, objectName: 'dg-line' });
  it.forEach((m, i) => {
    const y = A.y + i * (rh + gap), a = acc(i === n - 1 ? 'result' : (o.accent || 'core')), right = zig ? i % 2 === 0 : true, x = right ? cx + 0.75 : cx - 0.75 - cw;
    node(s, x, y, cw, rh, m.label, { accent: i === n - 1 ? 'result' : (o.accent || 'core'), sub: m.body, fs: 36, sfs: 32, solid: i === n - 1 && o.final !== false });
    s.addShape(S().ellipse, { x: cx - 0.3, y: y + rh / 2 - 0.3, w: 0.6, h: 0.6, fill: { color: a.main }, line: { color: V.R('FFFFFF'), width: 3 }, shadow: mkSH(), objectName: 'dg-step' });
    conn(s, right ? cx + 0.3 : cx - 0.3, y + rh / 2, right ? x - 0.05 : x + cw + 0.05, y + rh / 2, { arrow: false, color: V.R('D05CA8'), width: 3 });
  });
}


// 組織圖：D.org(s, { root:{ name, title, children:[…] } })（深度 ≤3，每層節點兩行：姓名＋職稱）
function org(s, o) {
  const m = (n) => ({ label: n.name, sub: n.title, icon: n.icon, children: (n.children || []).map(m) });
  tree(s, Object.assign({}, o, { root: m(o.root), nodeH: 1.45 }));
}

// ================= 補充圖解類型：甘特／SWOT／魚骨／瀑布／雷達／時序／狀態／資料流／比較矩陣 =================
const _edgePt = (c, w, h, dx, dy, k = 0.08) => { const t = Math.min((w / 2) / Math.max(Math.abs(dx), 1e-6), (h / 2) / Math.max(Math.abs(dy), 1e-6)), len = Math.hypot(dx, dy) || 1; return { x: c.x + dx * t + (dx / len) * k, y: c.y + dy * t + (dy / len) * k }; };

// 甘特圖：o: { periods:['1月',…], tasks:[{label, from, to, done(0–1), accent}], milestones:[{at, label}], today(可為小數) }
//   from／to 以「期」為單位（from:0,to:2 ＝ 第 1、2 期）；done 為完成比例（深色填滿）。
function gantt(s, o) {
  const A = area(o, s), P = o.periods, np = P.length, tk = o.tasks, ms = o.milestones || [], lw = o.labelW || 4.2, hh = 0.7;
  const rows = tk.length + (ms.length ? 1 : 0), rh = Math.min(0.95, (A.h - hh - 0.15) / rows), gw = (A.w - lw) / np, gx = A.x + lw, gy = A.y + hh + 0.15;
  rr(s, gx, A.y, A.w - lw, hh, V.R('452772'), V.R('452772'), { r: 0.18, name: 'dg-head' });
  P.forEach((p, i) => lab(s, p, gx + i * gw, A.y, gw, hh, { fontSize: 26, bold: true, color: V.R('FFFFFF'), align: 'center' }));
  for (let i = 1; i < np; i++) s.addShape(S().line, { x: gx + i * gw, y: gy, w: 0, h: rows * rh, line: { color: V.R('EADFF0'), width: 1.5 }, objectName: 'dg-grid' });
  tk.forEach((t, i) => {
    const y = gy + i * rh, a = acc(t.accent || 'core');
    if (i % 2 === 0) rr(s, A.x, y, A.w, rh, V.R('F8F3FA'), V.R('F8F3FA'), { r: 0.1, name: 'dg-band' });
    lab(s, t.label, A.x + 0.15, y, lw - 0.3, rh, { fontSize: 30, bold: true, color: V.R('2B2233') });
    const bx = gx + t.from * gw + 0.04, bw = (t.to - t.from) * gw - 0.08, bh = rh * 0.52, by = y + (rh - bh) / 2;
    rr(s, bx, by, bw, bh, a.tint, a.main, { r: 0.12, name: 'dg-bar' });
    if (t.done) rr(s, bx, by, Math.max(0.2, bw * Math.min(1, t.done)), bh, a.main, a.main, { r: 0.12, name: 'dg-bar' });
  });
  if (ms.length) {
    const y = gy + tk.length * rh;
    lab(s, o.milestoneLabel || '里程碑', A.x + 0.15, y, lw - 0.3, rh, { fontSize: 30, bold: true, color: V.R('9C3D99') });
    ms.forEach((m) => {
      const cx = gx + m.at * gw;
      s.addShape(S().diamond, { x: cx - 0.24, y: y + rh / 2 - 0.24, w: 0.48, h: 0.48, fill: { color: V.R('D05CA8') }, line: { color: V.R('FFFFFF'), width: 2 }, shadow: mkSH(), objectName: 'dg-step' });
      const left = m.at > np - 1.6; lab(s, m.label, left ? cx - 3.1 : cx + 0.3, y, 2.8, rh, { fontSize: 26, color: V.R('2B2233'), align: left ? 'right' : 'left' });
    });
  }
  if (o.today != null) {
    const cx = gx + o.today * gw;
    s.addShape(S().line, { x: cx, y: A.y + hh, w: 0, h: tk.length * rh + 0.15, line: { color: V.R('D05CA8'), width: 3, dashType: 'dash' }, objectName: 'dg-conn' });
    lab(s, o.todayLabel || '今天', cx + 0.08, gy - 0.02, 1.4, 0.4, { fontSize: 26, bold: true, color: V.R('D05CA8') });
  }
}

// SWOT：o: { S:[…], W:[…], O:[…], T:[…]（各 ≤3 條）, titles:{S,W,O,T}可改名 }
function swot(s, o) {
  const A = area(o, s), g = 0.3, w = (A.w - g) / 2, h = (A.h - g) / 2;
  const defs = [['S', '優勢 Strengths', 'result'], ['W', '劣勢 Weaknesses', 'risk'], ['O', '機會 Opportunities', 'core'], ['T', '威脅 Threats', 'contrast']];
  defs.forEach(([k, title, accent], i) => {
    const x = A.x + (i % 2) * (w + g), y = A.y + Math.floor(i / 2) * (h + g), a = acc(accent), items = o[k] || [];
    rr(s, x, y, w, h, V.R('FFFFFF'), mix(a.main, V.R('FFFFFF'), 0.55), { r: 0.28, name: 'dg-node', extra: { shadow: mkSH() } });
    s.addShape(S().ellipse, { x: x + 0.3, y: y + 0.15, w: 0.8, h: 0.8, fill: { color: a.main }, line: { color: a.main, width: 0 }, objectName: 'dg-step' });
    lab(s, k, x + 0.3, y + 0.15, 0.8, 0.8, { fontSize: 40, bold: true, color: ink(a), align: 'center' });
    lab(s, (o.titles && o.titles[k]) || title, x + 1.3, y + 0.15, w - 1.6, 0.8, { fontSize: 32, bold: true, color: a.main === V.R('FFC000') ? V.R('2B2233') : a.main });
    lab(s, items.slice(0, 3).map((t, j, arr) => ({ text: t, options: { bullet: { indent: 24 }, breakLine: j < arr.length - 1 } })), x + 0.4, y + 1.05, w - 0.8, h - 1.12, { fontSize: 26, color: V.R('2B2233'), valign: 'top' });
  });
}

// 魚骨圖：o: { effect:'結果／問題', causes:[{label, items:['…'（≤3）]}]（4–6 類）}
function fishbone(s, o) {
  const A = area(o, s), cs = o.causes, hw = 3.4, sy = A.y + A.h / 2, sx0 = A.x + 0.2, sx1 = A.x + A.w - hw - 0.1;
  conn(s, sx0, sy, sx1 + 0.1, sy, { color: V.R('452772'), width: 8 });
  node(s, A.x + A.w - hw, sy - 0.85, hw, 1.7, o.effect, { accent: 'primary', solid: true, fs: 34, center: true });
  // 最右一組分岔線的接點要停在箭頭後方：箭頭長＝線寬 8pt × 3，再留 1 吋主幹，分岔線才不會疊在箭頭上
  const jEnd = sx1 + 0.1 - 8 * 3 / 72 - 1;
  const per = Math.ceil(cs.length / 2), span = (jEnd - sx0 - 0.3) / per, nh = 0.85, nw = Math.min(3.6, span - 0.3);
  cs.forEach((c, i) => {
    const top = i % 2 === 0, k = Math.floor(i / 2), jx = sx0 + 0.3 + (k + 1) * span, bx = jx - 1.1, by = top ? A.y + nh : A.y + A.h - nh;
    node(s, bx - nw / 2 + 0.2, top ? A.y : A.y + A.h - nh, nw, nh, c.label, { accent: ['core', 'contrast', 'result'][k % 3], fs: 32, center: true, flat: true });
    conn(s, bx, by, jx, sy, { arrow: false, color: V.R('9C3D99'), width: 4 });
    const items = c.items || [], n = items.length;
    items.forEach((t, j) => {
      const f = (j + 1) / (n + 1), px = bx + (jx - bx) * (top ? f : f), py = by + (sy - by) * f;
      conn(s, px - 0.35, py, px, py, { arrow: false, color: V.R('D79BC6'), width: 3 });
      lab(s, t, px - 0.45 - 2.7, py - 0.22, 2.7, 0.44, { fontSize: 26, color: V.R('2B2233'), align: 'right' });
    });
  });
}

// 瀑布圖：o: { items:[{label, value, total:true（起點或合計）}], unit:'萬元', decimals }（依序累加；負值為減少）
function waterfall(s, o) {
  const A = area(o, s), it = o.items, n = it.length, dec = o.decimals ?? 0, unit = o.unit || '', labH = 0.9, topPad = 0.7;
  let run = 0; const bars = it.map((m) => { const start = m.total ? 0 : run, end = m.total ? m.value : run + m.value; run = end; return { m, lo: Math.min(start, end), hi: Math.max(start, end), end }; });
  const max = Math.max(...bars.map((b) => b.hi)), min = Math.min(0, ...bars.map((b) => b.lo)), ph = A.h - labH - topPad, k = ph / (max - min || 1);
  const gap = 0.35, bw = (A.w - (n - 1) * gap) / n, y0 = A.y + topPad + max * k, Y = (v) => A.y + topPad + (max - v) * k;
  s.addShape(S().line, { x: A.x, y: Y(0), w: A.w, h: 0, line: { color: V.R('D9D3DE'), width: 2 }, objectName: 'dg-grid' });
  bars.forEach((b, i) => {
    const x = A.x + i * (bw + gap), a = acc(b.m.total ? 'primary' : (b.m.value >= 0 ? 'result' : 'risk')), h = Math.max(0.06, (b.hi - b.lo) * k);
    rr(s, x, Y(b.hi), bw, h, a.main, a.main, { r: 0.1, name: 'dg-bar' });
    const txt = (b.m.total ? '' : (b.m.value >= 0 ? '+' : '−')) + fmtN(Math.abs(b.m.value), dec) + unit;
    lab(s, txt, x - 0.2, Y(b.hi) - 0.62, bw + 0.4, 0.55, { fontSize: 30, bold: true, color: V.R('2B2233'), align: 'center' });
    lab(s, b.m.label, x - 0.15, A.y + A.h - labH + 0.1, bw + 0.3, labH - 0.1, { fontSize: 28, color: V.R('2B2233'), align: 'center', valign: 'top' });
    if (i < n - 1) s.addShape(S().line, { x: x + bw, y: Y(b.end), w: gap, h: 0, line: { color: V.R('BDB3C8'), width: 2, dashType: 'dash' }, objectName: 'dg-conn' });
  });
}

// 雷達圖：o: { axes:['…'], series:[{ name, values }], max, notes:[{head, body}] }（notes 放右側說明卡）
function radar(s, o) {
  const A = area(o, s), cw = o.notes ? A.w * 0.58 : A.w;
  V.chart(s, 'radar', o.series.map((m) => ({ name: m.name, labels: o.axes, values: m.values })), { x: A.x, y: A.y, w: cw, h: A.h, chartColors: o.colors || [V.R('452772'), V.R('D05CA8'), V.R('1FA88F')], valAxisMaxVal: o.max, valAxisMinVal: 0, catAxisLabelFontSize: 28 });
  if (o.notes) {
    const nx = A.x + cw + 0.4, nw = A.w - cw - 0.4, nh = (A.h - (o.notes.length - 1) * 0.25) / o.notes.length;
    o.notes.forEach((n, i) => node(s, nx, A.y + i * (nh + 0.25), nw, nh, n.head, { accent: n.accent || ['core', 'contrast', 'result'][i % 3], sub: n.body, fs: 34, sfs: 28 }));
  }
}

// 時序圖：o: { actors:['用戶','前端','後端'], messages:[{ from, to, label, back:true（虛線回應） }]}（from／to 為 actors 索引或名稱）
function sequence(s, o) {
  const A = area(o, s), ac = o.actors, n = ac.length, aw = Math.min(3.4, A.w / n - 0.4), ah = 0.95, step = A.w / n;
  const cx = (i) => A.x + step * (i + 0.5), idx = (v) => (typeof v === 'number' ? v : ac.indexOf(v));
  ac.forEach((t, i) => {
    s.addShape(S().line, { x: cx(i), y: A.y + ah, w: 0, h: A.h - ah, line: { color: V.R('D79BC6'), width: 2.5, dashType: 'dash' }, objectName: 'dg-conn' });
    node(s, cx(i) - aw / 2, A.y, aw, ah, t, { accent: i === 0 ? 'primary' : 'core', solid: i === 0, fs: 32, center: true, flat: true });
  });
  const m = o.messages, rh = (A.h - ah - 0.2) / m.length;
  m.forEach((g, i) => {
    const y = A.y + ah + 0.2 + rh * (i + 0.6), f = idx(g.from), t = idx(g.to), x1 = cx(f) + (t > f ? 0.08 : -0.08), x2 = cx(t) + (t > f ? -0.08 : 0.08);
    conn(s, x1, y, x2, y, { color: g.back ? V.R('BDB3C8') : V.R('D05CA8'), width: 4, dash: !!g.back });
    lab(s, g.label, Math.min(x1, x2), y - 0.52, Math.abs(x2 - x1), 0.5, { fontSize: 28, color: g.back ? V.GRAY : V.R('2B2233'), align: 'center', bold: !g.back });
  });
}

// 連線標籤的擺放（議題 #12）：線全部畫完才畫標籤，原位（線的中點）的字沒被節點或別的標籤蓋到就不動；蓋到了才沿線滑動，再不行就往線的兩側移。
// L：[{ text, accent, w, line:[{x,y}…]（由起點到終點的取樣點）, at:{x,y}（原位） }]；nodes：[{x,y,w,h}]；A：繪圖區。都擺不下時留在碰撞最少的位置，由畫面檢查擋下。
const PILL_H = 0.6;
const _pillW = (t) => Math.max(1.2, String(t).length * 0.34 + 0.5);
const _samples = (a, b, curve) => Array.from({ length: 21 }, (_, i) => { const t = i / 20, u = 1 - t, mx = (a.x + b.x) / 2; return curve ? { x: u * u * u * a.x + 3 * u * t * mx + t * t * t * b.x, y: (u * u * u + 3 * u * u * t) * a.y + (3 * u * t * t + t * t * t) * b.y } : { x: u * a.x + t * b.x, y: u * a.y + t * b.y }; });
function _placeLabels(s, L, nodes, A) {
  const done = [], box = (p, w) => ({ x: p.x - w / 2, y: p.y - PILL_H / 2, w, h: PILL_H });
  const area2 = (a, b, m) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) + m) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) + m);
  const hit = (r) => nodes.concat(done).reduce((k, b) => k + area2(r, b, 0.06), 0);
  const text = (r) => ({ x: r.x + 0.18, y: r.y + 0.08, w: r.w - 0.36, h: r.h - 0.16 });   // 字的範圍（標籤兩端的圓角與上下留白不算）
  L.forEach((g) => {
    let best = { p: g.at, hit: hit(box(g.at, g.w)), cost: 0 };
    if (nodes.concat(done).some((b) => area2(text(box(g.at, g.w)), b, 0) > 0)) {
      const n = g.line.length;
      for (let i = 2; i < n - 2; i++) {
        const c = g.line[i], q = g.line[i + 1], r = g.line[i - 1], d = Math.hypot(q.x - r.x, q.y - r.y) || 1, nx = -(q.y - r.y) / d, ny = (q.x - r.x) / d;
        for (let k = -16; k <= 16; k++) {
          const off = k * 0.1, p = { x: c.x + nx * off, y: c.y + ny * off }, b = box(p, g.w);
          if (b.x < A.x || b.y < A.y || b.x + b.w > A.x + A.w || b.y + b.h > A.y + A.h) continue;
          const cross = L.filter((o) => o !== g && o.line.some((v) => v.x > b.x && v.x < b.x + b.w && v.y > b.y && v.y < b.y + b.h)).length;   // 盡量不蓋到別條線
          const h = hit(b), cost = Math.hypot(c.x - g.at.x, c.y - g.at.y) * 0.6 + Math.abs(off) * 1.5 + cross * 0.5;
          if (h < best.hit - 1e-9 || (h <= best.hit + 1e-9 && cost < best.cost)) best = { p, hit: h, cost };
        }
      }
    }
    done.push(box(best.p, g.w));
    pill(s, g.text, best.p.x, best.p.y, g.w, g.accent || 'core', 26);
  });
}

// 通用節點圖（狀態機、資料流圖共用）：nodes 依 layout 排成列（或欄），edges 以邊界對邊界的箭頭連接
function _graph(s, o, A, shape) {
  const lay = o.layout, byCol = o.dir === 'cols', L = lay.length, M = Math.max(...lay.map((r) => r.length));
  const nw = o.nodeW || Math.min(3.7, ((byCol ? A.w / L : A.w / M) - 2.2)), nh = o.nodeH || Math.min(1.5, (byCol ? A.h / M : A.h / L) - 0.5);
  const pos = {};
  lay.forEach((row, r) => row.forEach((id, c) => {
    const nodeI = o.nodes.find((n) => n.id === id); if (!nodeI) return;
    const along = (idx, cnt, tot, size) => { const cell = tot / cnt; return idx * cell + cell / 2; };
    const cx = byCol ? (o.fill ? A.x + nw / 2 + r * (A.w - nw) / (L - 1) : A.x + along(r, L, A.w)) : A.x + along(c, row.length, A.w), cy = byCol ? A.y + along(c, row.length, A.h) : A.y + along(r, L, A.h);
    pos[id] = { x: cx, y: cy, n: nodeI };
  }));
  const pairs = {};
  o.edges.forEach((e) => { const k = [e.from, e.to].sort().join('|'); (pairs[k] = pairs[k] || []).push(e); });
  const sz = (n) => (n.kind === 'start' ? [0.6, 0.6] : n.kind === 'end' ? [0.8, 0.8] : [nw, nh]), labels = [];
  Object.values(pairs).forEach((arr) => arr.forEach((e) => {
    const p = pos[e.from], q = pos[e.to]; if (!p || !q || e.from === e.to) return;
    const dx = q.x - p.x, dy = q.y - p.y, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len, sp = sz(p.n), sq = sz(q.n);
    let a, b;
    if (arr.length > 1) {   // 來回兩條線：各往自己行進方向的同一側移（反向時側邊自然相反，所以兩條會分開），有標籤時分開到兩個標籤並排或上下放得下
      const w = Math.max(0, ...arr.map((x) => (x.label ? _pillW(x.label) + 0.15 : 0))), nx = Math.abs(uy), ny = Math.abs(ux);
      const need = w ? Math.min(nx > 0.01 ? w / 2 / nx : 9, ny > 0.01 ? (PILL_H + 0.15) / 2 / ny : 9) : 0.22;
      const room = Math.min(...[sp, sq].flatMap((z) => [nx > 0.01 ? (z[0] / 2 - 0.2) / nx : 9, ny > 0.01 ? (z[1] / 2 - 0.2) / ny : 9]));   // 線頭要留在節點的邊上
      const off = Math.max(0.1, Math.min(Math.max(0.22, need), room)), ox = -uy * off, oy = ux * off;
      // 從位移後的中心沿線走到節點邊框，再留 0.06 吋
      const exit = (c, z, vx, vy, kx, ky) => { const t2 = Math.min(vx ? ((vx > 0 ? 1 : -1) * z[0] / 2 - kx) / vx : 99, vy ? ((vy > 0 ? 1 : -1) * z[1] / 2 - ky) / vy : 99) + 0.06; return { x: c.x + kx + vx * t2, y: c.y + ky + vy * t2 }; };
      a = exit(p, sp, ux, uy, ox, oy); b = exit(q, sq, -ux, -uy, ox, oy);
    } else { a = _edgePt(p, sp[0], sp[1], dx, dy, 0.06); b = _edgePt(q, sq[0], sq[1], -dx, -dy, 0.06); }
    conn(s, a.x, a.y, b.x, b.y, { color: V.R('D05CA8'), width: 4, dash: !!e.dash });
    if (e.label) labels.push({ text: e.label, accent: e.accent, w: _pillW(e.label), line: _samples(a, b), at: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } });
  }));
  _placeLabels(s, labels, Object.values(pos).map((p) => { const z = sz(p.n); return { x: p.x - z[0] / 2, y: p.y - z[1] / 2, w: z[0], h: z[1] }; }), A);
  Object.values(pos).forEach((p) => shape(s, p.x - nw / 2, p.y - nh / 2, nw, nh, p.n));
}
// 狀態機：o: { nodes:[{id,label,kind:'start'|'end'|undefined}], edges:[{from,to,label}], layout:[[id,…],[id,…]]（每個陣列一列）}
function state(s, o) {
  const A = area(o, s);
  _graph(s, o, A, (s2, x, y, w, h, n) => {
    if (n.kind === 'start') { s2.addShape(S().ellipse, { x: x + w / 2 - 0.3, y: y + h / 2 - 0.3, w: 0.6, h: 0.6, fill: { color: V.R('452772') }, line: { color: V.R('452772'), width: 0 }, objectName: 'dg-node' }); return; }
    if (n.kind === 'end') { s2.addShape(S().ellipse, { x: x + w / 2 - 0.4, y: y + h / 2 - 0.4, w: 0.8, h: 0.8, fill: { color: V.R('FFFFFF') }, line: { color: V.R('452772'), width: 5 }, objectName: 'dg-node' }); s2.addShape(S().ellipse, { x: x + w / 2 - 0.2, y: y + h / 2 - 0.2, w: 0.4, h: 0.4, fill: { color: V.R('452772') }, line: { color: V.R('452772'), width: 0 }, objectName: 'dg-node' }); return; }
    node(s2, x, y, w, h, n.label, { accent: n.accent || 'core', solid: !!n.solid, fs: 32, center: true });
  });
}
// 資料流圖：o: { nodes:[{id,label,kind:'ext'|'proc'|'store'}], edges:[{from,to,label}], layout:[[id…],…], dir:'cols' }（外部＝方塊、處理＝橢圓、資料庫＝雙橫線）
function dataflow(s, o) {
  const A = area(o, s), o2 = Object.assign({ dir: 'cols' }, o);
  // v10.16：節點可選 sub（一句說明，第二行 28pt）；有任何 sub 時節點加高到最多 2.0 吋（沒指定 nodeH 時），一欄放得下的節點數跟著減少
  const hasSub = (o.nodes || []).some((n) => n && n.sub);
  if (hasSub && o2.nodeH === undefined) { const M = Math.max(...(o.layout || [[]]).map((r) => r.length)); o2.nodeH = Math.min(2.0, A.h / M - 0.5); }
  // 5 欄以上：原本每欄扣掉固定間距後，節點只剩約 1.4 吋（2 個字）。改成左右貼齊繪圖區，間距只留連線標籤需要的寬度，其餘都給節點
  const L = (o.layout || []).length;
  if (o2.dir === 'cols' && L >= 5 && o2.nodeW === undefined) {
    const pillW = Math.max(0, ...(o.edges || []).map((e) => (e.label ? Math.max(1.2, e.label.length * 0.34 + 0.5) : 0)));
    o2.nodeW = Math.min(3.7, (A.w - (L - 1) * (pillW ? pillW + 0.7 : 1.0)) / L); o2.fill = true;
  }
  const body = (n, color) => (n.sub ? [{ text: n.label, options: { bold: true, fontSize: 32, breakLine: true } }, { text: n.sub, options: { fontSize: 28, color } }] : n.label);
  _graph(s, o2, A, (s2, x, y, w, h, n) => {
    if (n.kind === 'proc') {
      s2.addShape(S().ellipse, { x, y, w, h, fill: { color: V.R('452772') }, line: { color: V.R('FFFFFF'), width: 2 }, shadow: mkSH(), objectName: 'dg-node' });
      lab(s2, body(n, V.R('FFFFFF')), x + 0.3, y, w - 0.6, h, { fontSize: 32, bold: !n.sub, color: V.R('FFFFFF'), align: 'center', framed: true });
    } else if (n.kind === 'store') {
      rr(s2, x, y, w, h, V.R('F3E9EF'), V.R('F3E9EF'), { r: 0.02, name: 'dg-node' });
      [y, y + h].forEach((yy) => s2.addShape(S().line, { x, y: yy, w, h: 0, line: { color: V.R('9C3D99'), width: 5 }, objectName: 'dg-conn' }));
      lab(s2, body(n, V.GRAY), x + 0.2, y, w - 0.4, h, { fontSize: 32, bold: !n.sub, color: V.R('2B2233'), align: 'center', framed: true });
    } else {
      rr(s2, x, y, w, h, V.R('FFFFFF'), V.R('D05CA8'), { r: 0.02, lw: 3, name: 'dg-node', extra: { shadow: mkSH() } });
      lab(s2, body(n, V.GRAY), x + 0.2, y, w - 0.4, h, { fontSize: 32, bold: !n.sub, color: V.R('2B2233'), align: 'center', framed: true });
    }
  });
}

// 比較矩陣（哈維球）：o: { options:['方案 A',…], criteria:[{ label, scores:[0–4,…] }], best:索引（高亮該欄）, legend:true }
function harvey(s, o) {
  const A = area(o, s), no = o.options.length, nc = o.criteria.length, lw = o.labelW || 5.2, hh = 0.9, cw = (A.w - lw) / no, rh = Math.min(1.0, (A.h - hh - (o.legend === false ? 0 : 0.7)) / nc);
  if (o.best != null) rr(s, A.x + lw + o.best * cw + 0.05, A.y, cw - 0.1, hh + nc * rh + 0.1, V.R('F3E9EF'), V.R('D05CA8'), { r: 0.2, lw: 2.5, name: 'dg-band' });
  o.options.forEach((t, i) => lab(s, t, A.x + lw + i * cw, A.y, cw, hh, { fontSize: 32, bold: true, color: i === o.best ? V.R('452772') : V.R('2B2233'), align: 'center' }));
  const ball = (cx, cy, d, v) => {
    s.addShape(S().ellipse, { x: cx - d / 2, y: cy - d / 2, w: d, h: d, fill: { color: V.R('FFFFFF') }, line: { color: V.R('452772'), width: 3 }, objectName: 'dg-ball' });
    if (v >= 4) s.addShape(S().ellipse, { x: cx - d / 2, y: cy - d / 2, w: d, h: d, fill: { color: V.R('452772') }, line: { color: V.R('452772'), width: 3 }, objectName: 'dg-ball' });
    else if (v > 0) s.addShape(S().pie, { x: cx - d / 2, y: cy - d / 2, w: d, h: d, fill: { color: V.R('452772') }, line: { color: V.R('452772'), width: 0 }, angleRange: [270, (270 + 90 * v) % 360], objectName: 'dg-ball' });
  };
  o.criteria.forEach((c, r) => {
    const y = A.y + hh + r * rh;
    s.addShape(S().line, { x: A.x, y, w: A.w, h: 0, line: { color: V.R('EADFF0'), width: 1.5 }, objectName: 'dg-grid' });
    lab(s, c.label, A.x + 0.15, y, lw - 0.3, rh, { fontSize: 32, color: V.R('2B2233') });
    c.scores.forEach((v, i) => ball(A.x + lw + i * cw + cw / 2, y + rh / 2, Math.min(0.75, rh * 0.7), v));
  });
  if (o.legend !== false) {
    const ly = A.y + A.h - 0.3, items = ['不支援', '部分', '一半', '大致', '完整'];
    lab(s, '符合程度：', A.x, ly - 0.25, 2.2, 0.5, { fontSize: 26, color: V.GRAY });
    items.forEach((t, i) => { ball(A.x + 2.6 + i * 2.7, ly, 0.42, i); lab(s, t, A.x + 3.0 + i * 2.7, ly - 0.25, 1.9, 0.5, { fontSize: 26, color: V.GRAY }); });
  }
}


// ================= 通用自動排版：D.graph（沒有對應圖解類型時的後備）=================
// 輸入「節點＋連線」，自動分層排版（分層圖）：先處理環、再依最長路徑分層、重心法減少交叉、長邊用中繼點繞開節點。
// o: { nodes:[{id,label,sub,icon,accent,solid,layer}], edges:[{from,to,label,dash,both}], dir:'LR'|'TB', strip, nodeW, nodeH }
//   dir 預設 LR（由左到右）；layer 可手動指定節點所在層（0 起算）。建議 ≤12 個節點；太多請拆頁。
function graph(s, o) {
  const A = area(o, s), N = o.nodes, id2i = new Map(N.map((n, i) => [n.id, i])), n = N.length;
  const E = (o.edges || []).filter((e) => id2i.has(e.from) && id2i.has(e.to) && e.from !== e.to).map((e) => Object.assign({ a: id2i.get(e.from), b: id2i.get(e.to) }, e));
  if (n > 14) console.warn(`[diagrams] ⚠ D.graph 有 ${n} 個節點，過多會擠；建議拆成兩頁或改用有結構的圖解類型`);
  // 1 去環：DFS 找回邊並反向（只影響分層，繪製仍照原方向）
  const adj = N.map(() => []); E.forEach((e, k) => adj[e.a].push([e.b, k]));
  const st = new Array(n).fill(0), rev = new Set();
  const dfs = (u) => { st[u] = 1; for (const [v, k] of adj[u]) { if (st[v] === 1) rev.add(k); else if (st[v] === 0) dfs(v); } st[u] = 2; };
  for (let i = 0; i < n; i++) if (!st[i]) dfs(i);
  const dag = E.map((e, k) => (rev.has(k) ? { a: e.b, b: e.a, k } : { a: e.a, b: e.b, k }));
  // 2 最長路徑分層
  const layer = N.map((x) => (x.layer != null ? x.layer : 0)), indeg = new Array(n).fill(0), out = N.map(() => []);
  dag.forEach((e) => { indeg[e.b]++; out[e.a].push(e.b); });
  const q = []; indeg.forEach((d, i) => { if (!d) q.push(i); }); const deg = indeg.slice();
  while (q.length) { const u = q.shift(); out[u].forEach((v) => { layer[v] = Math.max(layer[v], layer[u] + 1); if (--deg[v] === 0) q.push(v); }); }
  const L = Math.max(...layer) + 1;
  // 3 建立含中繼點的層結構
  const items = N.map((x, i) => ({ real: true, i, layer: layer[i], order: 0 }));
  const segs = [];   // 每條邊的點序列（含中繼）
  dag.forEach((e) => {
    const la = layer[e.a], lb = layer[e.b], lo = Math.min(la, lb), hi = Math.max(la, lb), chain = [la <= lb ? e.a : e.b];
    for (let l = lo + 1; l < hi; l++) { items.push({ real: false, layer: l, order: 0 }); chain.push(items.length - 1); }
    chain.push(la <= lb ? e.b : e.a);
    segs[e.k] = { chain, flip: la > lb };
  });
  const layers = Array.from({ length: L }, (_, l) => items.map((_, idx) => idx).filter((idx) => items[idx].layer === l));
  layers.forEach((arr) => arr.forEach((idx, o2) => { items[idx].order = o2; }));
  // 4 重心法排序（上下各掃 4 回）
  const nb = items.map(() => ({ up: [], down: [] }));
  segs.forEach((sg) => { if (!sg) return; for (let t = 0; t < sg.chain.length - 1; t++) { nb[sg.chain[t + 1]].up.push(sg.chain[t]); nb[sg.chain[t]].down.push(sg.chain[t + 1]); } });
  const sweep = (ls, key) => ls.forEach((l) => {
    const bc = (idx) => { const m = nb[idx][key]; return m.length ? m.reduce((t, j) => t + items[j].order, 0) / m.length : items[idx].order; };
    layers[l].sort((x, y) => bc(x) - bc(y)); layers[l].forEach((idx, o2) => { items[idx].order = o2; });
  });
  for (let r = 0; r < 4; r++) { sweep([...Array(L).keys()].slice(1), 'up'); sweep([...Array(L).keys()].slice(0, -1).reverse(), 'down'); }
  // 5 座標：主軸（層）等距；層數太多就「蛇形折行」成多個帶（奇數帶反向），交叉軸（同層）等分
  const LR = (o.dir || 'LR') !== 'TB', mainLen = LR ? A.w : A.h, crossLen = LR ? A.h : A.w;
  const K = Math.max(1, Math.min(L, o.perRow || Math.floor(mainLen / (LR ? 3.2 : 1.1)))), B = Math.ceil(L / K), bandCross = crossLen / B;
  const bandOf = (l) => Math.floor(l / K);
  const Mb = Array.from({ length: B }, (_, b2) => Math.max(...layers.slice(b2 * K, (b2 + 1) * K).map((x) => x.length)));
  const nw = o.nodeW || (LR ? Math.min(4.2, mainLen / K - 1.2) : Math.min(4.0, Math.min(...Mb.map((m) => bandCross / m)) - 0.4));
  const nh = o.nodeH || Math.max(0.7, LR ? Math.min(1.35, Math.min(...Mb.map((m) => bandCross / m)) - 0.35) : Math.min(1.3, mainLen / K - 0.5));
  if (nw < 2.0) console.warn(`[diagrams] ⚠ D.graph 節點寬度只有 ${nw.toFixed(1)} 吋，文字會很擠；請減少節點、改 dir 或拆頁`);
  const pos = items.map((it) => {
    const bd = bandOf(it.layer), cnt = layers[it.layer].length; let idx = it.layer % K; if (bd % 2) idx = K - 1 - idx;
    const along = (LR ? A.x : A.y) + (idx + 0.5) * (mainLen / K);
    const cross = (LR ? A.y : A.x) + bd * bandCross + (it.order + 0.5) * (bandCross / cnt);
    return LR ? { x: along, y: cross } : { x: cross, y: along };
  });
  // 6 連線（先畫線再畫節點，節點蓋住線頭）。同一帶內的長邊穿過中繼點；跨帶的邊直接以弧線連接
  const labels = [];
  E.forEach((e, k) => {
    const sg = segs[k], ch = sg.flip ? sg.chain.slice().reverse() : sg.chain;
    const sameBand = ch.every((idx) => bandOf(items[idx].layer) === bandOf(items[ch[0]].layer));
    let pts = ch.map((idx) => pos[idx]);
    if (!sameBand) pts = [pos[ch[0]], pos[ch[ch.length - 1]]];
    const line = [];
    for (let t = 0; t < pts.length - 1; t++) {
      const p = pts[t], q2 = pts[t + 1], dx = q2.x - p.x, dy = q2.y - p.y, first = t === 0, last = t === pts.length - 2;
      const a2 = first ? _edgePt(p, nw, nh, dx, dy, 0.06) : p, b2 = last ? _edgePt(q2, nw, nh, -dx, -dy, 0.06) : q2;
      conn(s, a2.x, a2.y, b2.x, b2.y, { color: V.R('D05CA8'), width: 4, arrow: last, both: last && !!e.both, dash: !!e.dash, curve: pts.length === 2 && (LR ? Math.abs(dy) > 0.2 : Math.abs(dx) > 0.2) });
      line.push(..._samples(a2, b2, pts.length === 2 && (LR ? Math.abs(dy) > 0.2 : Math.abs(dx) > 0.2)));
    }
    if (e.label) {
      const m = Math.floor((pts.length - 1) / 2), p = pts[m], q2 = pts[m + 1];
      labels.push({ text: e.label, accent: e.accent, w: _pillW(e.label), line, at: { x: (p.x + q2.x) / 2, y: (p.y + q2.y) / 2 } });
    }
  });
  _placeLabels(s, labels, N.map((x, i) => ({ x: pos[i].x - nw / 2, y: pos[i].y - nh / 2, w: nw, h: nh })), A);
  N.forEach((x, i) => node(s, pos[i].x - nw / 2, pos[i].y - nh / 2, nw, nh, x.label, { accent: x.accent || 'core', sub: x.sub, icon: nw > 2.8 ? x.icon : undefined, solid: !!x.solid, fs: nw < 3 ? 30 : 34, sfs: 28, center: true }));
}

// ================= 新增圖解類型（第 41–50 種）=================
// 共用小工具：中文字估寬（CJK＝1 em，半形＝0.55 em）與行數估算
const _em = (t) => [...String(t)].reduce((a, c) => a + (/[ -~]/.test(c) ? 0.55 : 1), 0);
const _nl = (t, w, fs) => Math.max(1, Math.ceil((_em(t) * fs / 72) / w));
const _ell = (s, cx, cy, d, fill, line, o = {}) => s.addShape(S().ellipse, { x: cx - d / 2, y: cy - d / 2, w: d, h: d, fill: o.fillObj || { color: fill }, line: { color: line || fill, width: o.lw ?? 3 }, objectName: o.name || 'dg-dot' });
const _poly = (s, pts, fill, o = {}) => {   // 以絕對座標（吋）畫封閉多邊形／曲線帶；pts: [{x,y,moveTo?,curve?:{x1,y1,x2,y2}}]
  const xs = pts.flatMap((p) => [p.x, ...(p.curve ? [p.curve.x1, p.curve.x2] : [])]), ys = pts.flatMap((p) => [p.y, ...(p.curve ? [p.curve.y1, p.curve.y2] : [])]);
  const bx = Math.min(...xs), by = Math.min(...ys), w = Math.max(Math.max(...xs) - bx, 0.02), h = Math.max(Math.max(...ys) - by, 0.02);
  const rel = pts.map((p, i) => { const q = { x: p.x - bx, y: p.y - by }; if (i === 0) q.moveTo = true; if (p.curve) q.curve = { type: 'cubic', x1: p.curve.x1 - bx, y1: p.curve.y1 - by, x2: p.curve.x2 - bx, y2: p.curve.y2 - by }; return q; });
  if (o.close !== false) rel.push({ close: true });
  s.addShape(S().custGeom, { x: bx, y: by, w, h, fill: fill ? { color: fill, transparency: o.transparency ?? 0 } : { color: V.R('FFFFFF'), transparency: 100 }, line: o.line || { color: V.R('FFFFFF'), width: 0, transparency: 100 }, points: rel, objectName: o.name || 'dg-poly' });
};

// 41. 光譜量尺：o: { left:'全人工', right:'全自動', points:[{label, sub, at:0–1, accent, solid}]（≤6 個，上下交錯排列）, cardW }
function spectrum(s, o) {
  const A = area(o, s), endW = 2.7, bx = A.x + endW + 0.2, bw = A.w - 2 * (endW + 0.2), by = A.y + A.h / 2, ch = o.cardH || 1.35, cw = o.cardW || 4.0, gap = 0.2;
  rr(s, bx, by - 0.14, bw, 0.28, V.R('EADFF0'), V.R('EADFF0'), { r: 0.14, name: 'dg-axis' });
  lab(s, o.left, A.x, by - 0.6, endW, 1.2, { fontSize: 32, bold: true, color: V.R('452772'), align: 'right' });
  lab(s, o.right, A.x + A.w - endW, by - 0.6, endW, 1.2, { fontSize: 32, bold: true, color: V.R('452772'), align: 'left' });
  const P = o.points.map((p) => ({ ...p })).sort((a, b) => a.at - b.at).map((p, k) => ({ ...p, up: k % 2 === 0, cx: bx + p.at * bw }));
  [true, false].forEach((up) => {
    const L = P.filter((p) => p.up === up); if (!L.length) return;
    L.forEach((p) => { p.x = p.cx - cw / 2; });
    for (let i = 1; i < L.length; i++) L[i].x = Math.max(L[i].x, L[i - 1].x + cw + gap);
    L[L.length - 1].x = Math.min(L[L.length - 1].x, A.x + A.w - cw);
    for (let i = L.length - 2; i >= 0; i--) L[i].x = Math.min(L[i].x, L[i + 1].x - cw - gap);
    L[0].x = Math.max(L[0].x, A.x);
  });
  P.forEach((p) => {
    const a = acc(p.accent), y = p.up ? by - 0.55 - ch : by + 0.55, sx = Math.min(Math.max(p.cx, p.x + 0.4), p.x + cw - 0.4);
    conn(s, p.cx, by + (p.up ? -0.21 : 0.21), sx, p.up ? y + ch : y, { arrow: false, dot: false, width: 3 });
    node(s, p.x, y, cw, ch, p.label, { accent: p.accent, solid: p.solid, sub: p.sub, fs: 32, center: true });
    _ell(s, p.cx, by, 0.42, a.main, V.R('FFFFFF'), { name: 'dg-marker' });
  });
}

// 42. RACI 責任矩陣：o: { roles:['PM','工程'…], tasks:[{label, assign:['R','A','C','I' 或 ''（與 roles 對齊）]}], legend:false 可關閉圖例 }
function raci(s, o) {
  const A = area(o, s), R = o.roles, T = o.tasks, lw = o.labelW || 6.2, cw = (A.w - lw) / R.length, hh = 0.9, legendH = o.legend === false ? 0 : 0.85;
  const rh = Math.min(1.05, (A.h - hh - legendH) / T.length);
  const K = { R: { fill: V.R('9C3D99'), line: V.R('9C3D99'), ink: V.R('FFFFFF'), name: '執行' }, A: { fill: V.R('452772'), line: V.R('452772'), ink: V.R('FFFFFF'), name: '核准' }, C: { fill: V.R('DDF3EE'), line: V.R('139A86'), ink: V.R('0C6B5D'), name: '諮詢' }, I: { fill: V.R('F3E9EF'), line: V.R('D9D3DE'), ink: V.R('6B6275'), name: '知會' } };
  R.forEach((r, i) => lab(s, r, A.x + lw + i * cw, A.y, cw, hh, { fontSize: 32, bold: true, color: V.R('452772'), align: 'center' }));
  T.forEach((t, r) => {
    const y = A.y + hh + r * rh;
    if (r % 2 === 0) rr(s, A.x, y + 0.04, A.w, rh - 0.08, V.R('F8F3FA'), V.R('F8F3FA'), { r: 0.16, name: 'dg-lane' });
    lab(s, t.label, A.x + 0.25, y, lw - 0.4, rh, { fontSize: 32, color: V.R('2B2233') });
    (t.assign || []).forEach((k, i) => {
      const c = K[k]; if (!c) return; const d = Math.min(0.72, rh * 0.72), cx = A.x + lw + i * cw + cw / 2, cy = y + rh / 2;
      _ell(s, cx, cy, d, c.fill, c.line, { name: 'dg-ball', lw: 2.5 }); lab(s, k, cx - d / 2, cy - d / 2, d, d, { fontSize: 32, bold: true, color: c.ink, align: 'center' });
    });
  });
  if (legendH) Object.keys(K).forEach((k, i) => {
    const x = A.x + 0.25 + i * 3.6, cy = A.y + A.h - 0.4, c = K[k];
    _ell(s, x + 0.25, cy, 0.5, c.fill, c.line, { name: 'dg-ball', lw: 2 }); lab(s, k, x, cy - 0.25, 0.5, 0.5, { fontSize: 28, bold: true, color: c.ink, align: 'center' });
    lab(s, `${k}：${c.name}`, x + 0.65, cy - 0.25, 2.7, 0.5, { fontSize: 28, color: V.GRAY });
  });
}

// 55. 文字比較矩陣：o: { columns:[{ label, sub, highlight }]（2–4 欄）, rows:[{ label, cells:[字串…] }]（2–6 列）, labelW }
// 用在「同一組面向，橫向比較幾個方案」——每格放一句短語而不是分數（要分數用 harvey、要角色用 raci）。
// highlight:true 的那一欄是本頁主角，整欄用 highlight 色；其餘欄位維持中性，視線才會先落在主角上。
function matrix(s, o) {
  const A = area(o, s), cols = o.columns || [], rows = o.rows || [];
  // 議題 #49：左欄依最長的列名加寬成一行（最多佔 36%，且各欄原本一行放得下的字仍要放得下）；手動給 labelW 就照用。
  const need = Math.max(0, ...rows.map((r) => V.em(String(r.label)) * 28 / 72)) * 1.03 + 0.37, lw0 = Math.min(4.2, A.w * 0.22);
  const colNeed = Math.max(0, ...cols.map((c) => Math.max(V.em(String(c.label)) * 30, V.em(String(c.sub || '')) * 24) / 72 * 1.03 + 0.38), ...rows.flatMap((r) => (r.cells || []).map((c) => V.em(String(c)) * 28 / 72 * 1.03 + 0.42)));
  const lw = o.labelW || Math.max(lw0, Math.min(need, A.w * 0.36, A.w - cols.length * colNeed)), cw = (A.w - lw) / cols.length;
  const long = rows.filter((r) => V.em(String(r.label)) * 28 / 72 * 1.03 + 0.37 > lw + 1e-6).map((r) => `「${r.label}」`);
  if (long.length) console.warn(`[diagrams] ⚠ D.matrix 左欄放不下一行：${long.join('、')} 會折行；請縮短到約 ${Math.floor((lw - 0.37) * 72 / 28 / 1.03)} 個字，或把說明移到重點句`);
  const hh = Math.min(1.25, A.h * 0.2), rh = (A.h - hh) / rows.length;
  const hi = acc('highlight'), nt = acc('neutral');
  if (rows.some((r) => (r.cells || []).length !== cols.length)) console.warn(`[diagrams] ⚠ D.matrix 每一列的 cells 數量要等於 columns 數量（${cols.length}）`);
  cols.forEach((c, i) => {
    const x = A.x + lw + i * cw, on = !!c.highlight, a = on ? hi : nt;
    rr(s, x + 0.06, A.y, cw - 0.12, hh - 0.1, on ? a.main : a.tint, on ? a.main : a.tint, { r: 0.16, name: 'dg-mx-head' });
    const txt = c.sub ? [{ text: String(c.label), options: { bold: true, fontSize: 30, breakLine: true } }, { text: String(c.sub), options: { fontSize: 24 } }] : String(c.label);
    lab(s, txt, x + 0.18, A.y, cw - 0.36, hh - 0.1, { fontSize: 30, bold: true, color: on ? ink(a) : V.R('2B2233'), align: 'center' });
  });
  rows.forEach((r, j) => {
    const y = A.y + hh + j * rh;
    if (j % 2 === 0) rr(s, A.x, y + 0.03, A.w, rh - 0.06, V.R('F8F3FA'), V.R('F8F3FA'), { r: 0.14, name: 'dg-lane' });
    lab(s, String(r.label), A.x + 0.2, y, lw - 0.35, rh, { fontSize: 28, bold: true, color: V.GRAY });
    (r.cells || []).forEach((cell, i) => {
      const on = !!(cols[i] && cols[i].highlight), x = A.x + lw + i * cw;
      if (on) rr(s, x + 0.06, y + 0.04, cw - 0.12, rh - 0.08, hi.tint, hi.tint, { r: 0.14, name: 'dg-mx-cell' });
      lab(s, String(cell), x + 0.2, y, cw - 0.4, rh, { fontSize: 28, color: V.R('2B2233'), align: 'center' });
    });
  });
}

// 43. 對話範例：o: { turns:[{ who:'user'|'ai', text, note }]（≤4 輪）, userLabel, aiLabel }；note 會在右側以便利貼標註重點
function dialog(s, o) {
  const A = area(o, s), hasNote = o.turns.some((t) => t.note), cwTot = hasNote ? 12.4 : A.w, maxW = Math.min(10.2, cwTot - 1.4), fs = 32, gap = 0.25;
  const sized = o.turns.map((t) => { const w = Math.min(maxW, Math.max(3.6, _em(t.text) * fs / 72 + 0.8)), n = _nl(t.text, w - 0.7, fs); return { ...t, w, h: n * 0.55 + 0.35 }; });
  const total = sized.reduce((a, t) => a + t.h, 0) + gap * (sized.length - 1);
  if (total > A.h + 0.05) console.warn(`[diagrams] ⚠ D.dialog 對話太長（需要 ${total.toFixed(2)} 吋 > 繪圖區 ${A.h.toFixed(2)} 吋）；請縮短文字或減少輪數`);
  let y = A.y;
  sized.forEach((t) => {
    const user = t.who === 'user', x = user ? A.x + cwTot - 1.2 - t.w : A.x + 1.2, a = acc(user ? 'core' : 'result');
    V.iconBadge(s, user ? A.x + cwTot - 0.95 : A.x, y + 0.05, user ? 'FaUser' : 'FaRobot', { d: 0.95, color: a.dk });
    rr(s, x, y, t.w, t.h, user ? a.main : V.R('FFFFFF'), user ? a.main : mix(a.main, V.R('FFFFFF'), 0.5), { r: 0.28, name: 'dg-bubble', extra: { shadow: mkSH() } });
    lab(s, t.text, x + 0.35, y, t.w - 0.7, t.h, { fontSize: fs, color: user ? V.R('FFFFFF') : V.R('2B2233'), align: 'left' });
    if (t.note) {
      const nx = A.x + cwTot + 0.4, nw = A.w - cwTot - 0.4, nh = Math.max(t.h, _nl(t.note, nw - 0.5, 26) * 0.45 + 0.4);
      conn(s, user ? x : x + t.w, y + t.h / 2, nx, y + t.h / 2, { arrow: false, dot: false, dash: true, width: 2.5 });
      rr(s, nx, y + t.h / 2 - nh / 2, nw, nh, V.R('FFF4D6'), V.R('FFC857'), { r: 0.2, name: 'dg-note' });
      lab(s, t.note, nx + 0.25, y + t.h / 2 - nh / 2, nw - 0.5, nh, { fontSize: 26, color: V.R('2B2233') });
    }
    y += t.h + gap;
  });
}

// 44. 對應圖（二分圖，多對多）：o: { left:[{label,sub}], right:[…], links:[[左索引,右索引],…], leftTitle, rightTitle }
function matching(s, o) {
  let A = area(o, s); const hasT = o.leftTitle || o.rightTitle, tH = hasT ? 0.8 : 0;
  A = { ...A, y: A.y + tH, h: A.h - tH };
  const nw = o.nodeW || 5.6, g = 0.3, nl = o.left.length, nr = o.right.length, hOf = (n) => Math.min(1.25, (A.h - (n - 1) * g) / n);
  const lh = hOf(nl), rh = hOf(nr), lx = A.x, rx = A.x + A.w - nw;
  const ly = (i) => A.y + (A.h - (nl * lh + (nl - 1) * g)) / 2 + i * (lh + g), ry = (i) => A.y + (A.h - (nr * rh + (nr - 1) * g)) / 2 + i * (rh + g);
  if (o.leftTitle) pill(s, o.leftTitle, lx + nw / 2, A.y - 0.4, nw - 0.4, 'core');
  if (o.rightTitle) pill(s, o.rightTitle, rx + nw / 2, A.y - 0.4, nw - 0.4, 'result');
  (o.links || []).forEach(([a, b]) => conn(s, lx + nw + 0.05, ly(a) + lh / 2, rx - 0.05, ry(b) + rh / 2, { curve: true, width: 3 }));
  o.left.forEach((x, i) => node(s, lx, ly(i), nw, lh, x.label, { accent: 'core', sub: x.sub, fs: 32, icon: x.icon }));
  o.right.forEach((x, i) => node(s, rx, ry(i), nw, rh, x.label, { accent: 'result', sub: x.sub, fs: 32, icon: x.icon }));
}

// 45. 前後差距圖（啞鈴圖）：o: { items:[{label, from, to}]（≤6 項）, fromLabel:'基線', toLabel:'本法', unit:'', decimals:1, min:0, max }
function dumbbell(s, o) {
  const A = Object.assign({}, area(o, s)), n = o.items.length, lw = o.labelW || 4.8, dw = 2.0, pad = 1.2, x0 = A.x + lw + pad, x1 = A.x + A.w - dw - pad, hh = 0.8, tall = V.LAYOUT.bottom > 9.7, rh = Math.min(tall ? 1.8 : 1.1, (A.h - hh) / n), dec = o.decimals ?? 1, u = o.unit || '';
  const all = o.items.flatMap((t) => [t.from, t.to]), mn = o.min ?? Math.min(0, ...all), mx = o.max ?? Math.max(...all) * 1.05, px = (v) => x0 + ((v - mn) / (mx - mn)) * (x1 - x0), f = (v) => fmtN(v, dec) + u;
  if (tall) A.y += Math.max(0, (A.h - hh - n * rh) / 2);   // 議題 #7：4:3 每列加高（最多 1.8 吋），剩下的空間上下平分；16:9 不變
  _ell(s, A.x + lw + 0.2, A.y + 0.4, 0.36, V.R('C8BFD2'), V.R('9C8FA8'), { lw: 2 }); lab(s, o.fromLabel || '基線', A.x + lw + 0.5, A.y + 0.15, 3.0, 0.5, { fontSize: 28, color: V.GRAY });   // 圖例寬度 3.0 吋：「DecisionRAG」這類 11 個英文字母在 28pt 約 2.5 吋，2.4 吋會被估成折行
  _ell(s, A.x + lw + 3.9, A.y + 0.4, 0.36, V.R('452772'), V.R('452772'), { lw: 2 }); lab(s, o.toLabel || '本法', A.x + lw + 4.2, A.y + 0.15, 3.0, 0.5, { fontSize: 28, color: V.GRAY });
  o.items.forEach((t, i) => {
    const cy = A.y + hh + i * rh + rh / 2, a = px(t.from), b = px(t.to), up = t.to >= t.from, d = t.to - t.from;
    if (i % 2 === 0) rr(s, A.x, cy - rh / 2 + 0.04, A.w, rh - 0.08, V.R('F8F3FA'), V.R('F8F3FA'), { r: 0.16, name: 'dg-lane' });
    lab(s, t.label, A.x + 0.25, cy - rh / 2, lw - 0.3, rh, { fontSize: 32, color: V.R('2B2233') });
    s.addShape(S().line, { x: Math.min(a, b), y: cy, w: Math.abs(b - a), h: 0, line: { color: V.R('D05CA8'), width: 6 }, objectName: 'dg-conn' });
    _ell(s, a, cy, 0.46, V.R('C8BFD2'), V.R('9C8FA8'), { lw: 2.5 }); _ell(s, b, cy, 0.52, V.R('452772'), V.R('452772'), { lw: 2.5 });
    lab(s, f(t.from), up ? a - 1.6 : a + 0.35, cy - 0.3, 1.25, 0.6, { fontSize: 28, color: V.GRAY, align: up ? 'right' : 'left' });
    lab(s, f(t.to), up ? b + 0.4 : b - 1.65, cy - 0.3, 1.25, 0.6, { fontSize: 32, bold: true, color: V.R('452772'), align: up ? 'left' : 'right' });
    lab(s, (d >= 0 ? '+' : '') + fmtN(d, dec) + u, A.x + A.w - dw, cy - rh / 2, dw - 0.2, rh, { fontSize: 32, bold: true, color: d >= 0 ? V.R('0C6B5D') : V.R('A8325A'), align: 'right' });
  });
}

// 46. 定位氣泡圖：o: { xLabel, yLabel, points:[{label, x:0–1, y:0–1, size:0–1, accent, solid}]（≤7 個） }；x 向右、y 向上
function bubble(s, o) {
  const A = area(o, s), px0 = A.x + 0.7, px1 = A.x + A.w - 0.3, py0 = A.y + 0.7, py1 = A.y + A.h - 0.75, pw = px1 - px0, ph = py1 - py0, dOf = (p) => 0.9 + (p.size ?? 0.5) * 1.5;
  rr(s, px0, py0, pw, ph, V.R('F8F3FA'), V.R('EADFF0'), { r: 0.25, name: 'dg-plate' });
  s.addShape(S().line, { x: px0 + pw / 2, y: py0, w: 0, h: ph, line: { color: V.R('EADFF0'), width: 2, dashType: 'dash' }, objectName: 'dg-grid' });
  s.addShape(S().line, { x: px0, y: py0 + ph / 2, w: pw, h: 0, line: { color: V.R('EADFF0'), width: 2, dashType: 'dash' }, objectName: 'dg-grid' });
  conn(s, px0 - 0.1, py1, px0 - 0.1, py0 - 0.1, { dot: false, width: 4 }); conn(s, px0, py1 + 0.1, px1 + 0.1, py1 + 0.1, { dot: false, width: 4 });
  lab(s, '↑ ' + (o.yLabel || ''), A.x, A.y, 8, 0.6, { fontSize: 32, bold: true, color: V.R('452772') });
  lab(s, (o.xLabel || '') + ' →', A.x + A.w - 8, A.y + A.h - 0.6, 8, 0.6, { fontSize: 32, bold: true, color: V.R('452772'), align: 'right' });
  const G = o.points.map((p) => { const d = dOf(p), r = d / 2; return { p, d, r, cx: px0 + r + 0.15 + p.x * (pw - 2 * r - 0.3), cy: py1 - r - 0.15 - p.y * (ph - 2 * r - 0.3) }; });
  const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h, placed = [];
  G.forEach((g) => {   // 標籤自動避讓：依序試右、左、上、下，選第一個不壓到其他氣泡或標籤的位置
    const w = Math.max(2.2, _em(g.p.label) * 32 / 72 + 0.3), h = 0.6;
    const cand = [{ x: g.cx + g.r + 0.1, y: g.cy - h / 2, al: 'left' }, { x: g.cx - g.r - 0.1 - w, y: g.cy - h / 2, al: 'right' }, { x: g.cx - w / 2, y: g.cy - g.r - h - 0.05, al: 'center' }, { x: g.cx - w / 2, y: g.cy + g.r + 0.05, al: 'center' }];
    const ok = (c) => c.x >= px0 && c.x + w <= px1 && c.y >= py0 && c.y + h <= py1 && !G.some((q) => q !== g && hit({ x: c.x, y: c.y, w, h }, { x: q.cx - q.r, y: q.cy - q.r, w: q.d, h: q.d })) && !placed.some((q) => hit({ x: c.x, y: c.y, w, h }, q));
    const c = cand.find(ok) || cand[0]; placed.push({ x: c.x, y: c.y, w, h });
    const a = acc(g.p.accent);
    _ell(s, g.cx, g.cy, g.d, a.main, g.p.solid ? a.main : a.dk, { fillObj: { color: a.main, transparency: g.p.solid ? 0 : 25 }, lw: 2, name: 'dg-bubble' });
    lab(s, g.p.label, c.x, c.y, w, h, { fontSize: 32, bold: true, color: V.R('2B2233'), align: c.al });
  });
}

// 47. 逐層放大圖：o: { levels:[{ label, items:['…'] }]（2–3 層，由全貌到細節）}；每層以虛線框標出被放大的部分
function zoom(s, o) {
  const A = area(o, s), n = o.levels.length, gapW = 1.3, fr = n === 2 ? [0.42, 0.58] : [0.26, 0.34, 0.40], tot = A.w - gapW * (n - 1), hf = n === 2 ? [0.7, 1] : [0.58, 0.78, 1];
  const boxes = o.levels.map((l, i) => { const w = tot * fr[i], h = A.h * hf[i]; return { l, w, h, x: A.x + fr.slice(0, i).reduce((a, b) => a + b * tot, 0) + i * gapW, y: A.y + (A.h - h) / 2 }; });
  boxes.forEach((b, i) => {
    const a = acc(i === n - 1 ? 'result' : 'core'), last = i === n - 1;
    rr(s, b.x, b.y, b.w, b.h, last ? a.tint : V.R('FFFFFF'), mix(a.main, V.R('FFFFFF'), 0.45), { r: 0.3, lw: 2, name: 'dg-node', extra: { shadow: mkSH() } });
    lab(s, b.l.label, b.x + 0.3, b.y + 0.2, b.w - 0.6, 0.9, { fontSize: 34, bold: true, color: a.dk });
    lab(s, (b.l.items || []).map((t, j, arr) => ({ text: t, options: { bullet: { indent: 24 }, breakLine: j < arr.length - 1 } })), b.x + 0.3, b.y + 1.15, b.w - 0.6, b.h - 1.5, { fontSize: 32, color: V.R('2B2233'), valign: 'top' });
    if (i < n - 1) {   // 放大光束：從本層被放大的小框，擴到下一層左緣
      const nx = boxes[i + 1], hw = Math.min(1.1, b.w * 0.3), hh = Math.min(1.0, b.h * 0.22), hx = b.x + b.w - hw - 0.3, hy = b.y + b.h - hh - 0.35;
      _poly(s, [{ x: hx + hw, y: hy }, { x: nx.x, y: nx.y + 0.1 }, { x: nx.x, y: nx.y + nx.h - 0.1 }, { x: hx + hw, y: hy + hh }], V.R('D79BC6'), { transparency: 55, name: 'dg-beam' });
      s.addShape(S().roundRect, { x: hx, y: hy, w: hw, h: hh, fill: { color: V.R('FFFFFF'), transparency: 100 }, line: { color: V.R('D05CA8'), width: 3, dashType: 'dash' }, rectRadius: 0.1, objectName: 'dg-focus' });
    }
  });
}

// 48. 趨勢曲線：o: { kind:'s'|'learning'|'hump', xLabel, yLabel, stages:[{label, sub, from:0–1, to:0–1}]（背景分段）, marks:[{at:0–1, label}]（曲線上的標記）}
function curve(s, o) {
  const A = area(o, s), px0 = A.x + 0.9, px1 = A.x + A.w - 0.3, py0 = A.y + 0.55, st = o.stages || [], bandH = st.length ? 1.55 : 0.2, py1 = A.y + A.h - bandH - 0.15, pw = px1 - px0, ph = py1 - py0;
  const F = { s: (t) => { const k = 9, g = (x) => 1 / (1 + Math.exp(-k * (x - 0.5))); return (g(t) - g(0)) / (g(1) - g(0)); }, learning: (t) => (1 - Math.exp(-3.2 * t)) / (1 - Math.exp(-3.2)), hump: (t) => Math.exp(-(((t - 0.5) / 0.22) ** 2)) }[o.kind || 's'];
  st.forEach((g, i) => {
    const x = px0 + g.from * pw, w = (g.to - g.from) * pw;
    rr(s, x, py0, w, ph, i % 2 ? V.R('F3E9EF') : V.R('F8F3FA'), i % 2 ? V.R('F3E9EF') : V.R('F8F3FA'), { r: 0.12, name: 'dg-band' });
    lab(s, [{ text: g.label, options: { bold: true, fontSize: 32, breakLine: !!g.sub } }].concat(g.sub ? [{ text: g.sub, options: { fontSize: 28, color: V.GRAY } }] : []), x + 0.05, py1 + 0.2, w - 0.1, bandH - 0.2, { align: 'center', valign: 'top' });
  });
  conn(s, px0, py1, px0, py0 - 0.15, { dot: false, width: 4 }); conn(s, px0, py1, px1 + 0.1, py1, { dot: false, width: 4 });
  lab(s, '↑ ' + (o.yLabel || ''), A.x, A.y - 0.05, 8, 0.55, { fontSize: 32, bold: true, color: V.R('452772') });
  lab(s, (o.xLabel || '') + ' →', px1 - 8, py1 - 0.65, 8, 0.55, { fontSize: 32, bold: true, color: V.R('452772'), align: 'right' });
  const N = 60, Y = (t) => py1 - 0.25 - F(t) * (ph - 0.9), pts = Array.from({ length: N + 1 }, (_, i) => { const t = i / N; return { x: px0 + 0.1 + t * (pw - 0.2), y: Y(t) }; });
  _poly(s, pts, null, { close: false, line: { color: V.R('D05CA8'), width: 7 }, name: 'dg-curve' });
  (o.marks || []).forEach((m, i) => {
    const cx = px0 + 0.1 + m.at * (pw - 0.2), cy = Y(m.at), w = Math.max(2.6, _em(m.label) * 32 / 72 + 0.5), up = i % 2 === 0, lx = Math.min(Math.max(cx - w / 2, px0 + 0.1), px1 - w);
    _ell(s, cx, cy, 0.42, V.R('452772'), V.R('FFFFFF'), { name: 'dg-marker' });
    const ly = up ? cy - 1.25 : cy + 0.6;
    conn(s, cx, cy + (up ? -0.21 : 0.21), cx, up ? ly + 0.6 : ly, { arrow: false, dot: false, width: 2.5 });
    rr(s, lx, ly, w, 0.6, V.R('FFFFFF'), V.R('D05CA8'), { r: 0.3, lw: 2, name: 'dg-pill', extra: { shadow: mkSH() } });
    lab(s, m.label, lx, ly, w, 0.6, { fontSize: 32, bold: true, color: V.R('452772'), align: 'center' });
  });
}

// 49. 分流流量圖（桑基圖）：o: { columns:[[{id,label,accent}], …]（2–4 欄，由左到右）, flows:[{from,to,value}], unit:'' }；節點高度依流量自動換算
function sankey(s, o) {
  const A = area(o, s), C = o.columns, nc = C.length, barW = 0.32, labW = o.labelW || 3.3, g = 0.3, u = o.unit || '';
  const nodes = {}; C.forEach((col, ci) => col.forEach((n) => { nodes[n.id] = { ...n, ci, out: 0, inn: 0 }; }));
  (o.flows || []).forEach((f) => { if (!nodes[f.from] || !nodes[f.to]) { console.warn(`[diagrams] ⚠ D.sankey 找不到節點：${f.from} → ${f.to}`); return; } nodes[f.from].out += f.value; nodes[f.to].inn += f.value; });
  Object.values(nodes).forEach((n) => { n.v = Math.max(n.out, n.inn); });
  const colTot = C.map((col) => col.reduce((a, n) => a + nodes[n.id].v, 0)), maxCol = Math.max(...colTot), k = (A.h - g * (Math.max(...C.map((c) => c.length)) - 1)) / maxCol;
  const x0 = A.x + labW + 0.2, x1 = A.x + A.w - labW - 0.2 - barW, xs = C.map((_, i) => (nc === 1 ? x0 : x0 + (x1 - x0) * i / (nc - 1)));
  C.forEach((col, ci) => { const tot = colTot[ci] * k + g * (col.length - 1); let y = A.y + (A.h - tot) / 2; col.forEach((n) => { const N = nodes[n.id]; N.x = xs[ci]; N.y = y; N.h = N.v * k; N.oy = 0; N.iy = 0; y += N.h + g; }); });
  (o.flows || []).forEach((f) => {   // 流量帶：顏色跟隨來源節點
    const a = nodes[f.from], b = nodes[f.to]; if (!a || !b) return;
    const h = f.value * k, ay = a.y + a.oy, by = b.y + b.iy, ax = a.x + barW, bx = b.x, mx = (ax + bx) / 2; a.oy += h; b.iy += h;
    _poly(s, [{ x: ax, y: ay }, { x: bx, y: by, curve: { x1: mx, y1: ay, x2: mx, y2: by } }, { x: bx, y: by + h }, { x: ax, y: ay + h, curve: { x1: mx, y1: by + h, x2: mx, y2: ay + h } }], acc(a.accent).main, { transparency: 62, name: 'dg-flow' });
  });
  Object.values(nodes).forEach((n) => {
    const a = acc(n.accent), first = n.ci === 0, last = n.ci === nc - 1, txt = `${fmtN(n.value ?? n.v, Number.isInteger(n.value ?? n.v) ? 0 : 1)}${u}`;
    rr(s, n.x, n.y, barW, Math.max(n.h, 0.12), a.main, a.main, { r: 0.06, name: 'dg-bar' });
    const body = [{ text: n.label, options: { bold: true, fontSize: 32, breakLine: true } }, { text: `${fmtN(n.v, Number.isInteger(n.v) ? 0 : 1)}${u}`, options: { fontSize: 28, color: V.GRAY } }];
    if (first) lab(s, body, A.x, n.y + n.h / 2 - 0.5, labW, 1.0, { align: 'right' });
    else if (last) lab(s, body, n.x + barW + 0.15, n.y + n.h / 2 - 0.5, labW, 1.0, { align: 'left' });
    else { const w = Math.max(2.2, _em(n.label) * 32 / 72 + 0.5); rr(s, n.x + barW + 0.12, n.y + n.h / 2 - 0.55, w, 1.1, V.R('FFFFFF'), mix(a.main, V.R('FFFFFF'), 0.5), { r: 0.2, name: 'dg-node', extra: { shadow: mkSH() } }); lab(s, body, n.x + barW + 0.12, n.y + n.h / 2 - 0.55, w, 1.1, { align: 'center' }); }
  });
}

// 50. 組成佔比圖：o: { parts:[{label, value, sub, accent}]（2–6 項）, variant:'donut'（預設）|'bar', center:'中心文字', decimals:0 }
function share(s, o) {
  const A = area(o, s), P = o.parts, tot = P.reduce((a, p) => a + p.value, 0), dec = o.decimals ?? 0, pct = (p) => ((p.value / tot) * 100).toFixed(dec) + '%', cols = ['core', 'contrast', 'result', 'cost', 'risk', 'method'];
  const col = (p, i) => acc(p.accent || cols[i % cols.length]);
  if (o.variant === 'bar') {
    const bh = 1.3, y = A.y + 0.2; let x = A.x;
    P.forEach((p, i) => {
      const w = (p.value / tot) * A.w, a = col(p, i);
      rr(s, x, y, Math.max(w, 0.05), bh, a.main, V.R('FFFFFF'), { r: i === 0 || i === P.length - 1 ? 0.3 : 0.02, lw: 3, name: 'dg-seg' });
      if (w > 1.5) lab(s, pct(p), x, y, w, bh, { fontSize: 34, bold: true, color: ink(a), align: 'center' });
      x += w;
    });
    const n = P.length, per0 = Math.min(n, n <= 4 ? 4 : 3), cw = (A.w - (per0 - 1) * 0.3) / per0, per = Math.min(n, n <= 4 ? 4 : 3);
    P.forEach((p, i) => {
      const a = col(p, i), cx = A.x + (i % per) * (cw + 0.3), cy = y + bh + 0.55 + Math.floor(i / per) * 1.35;
      rr(s, cx, cy + 0.12, 0.4, 0.4, a.main, a.main, { r: 0.1, name: 'dg-chip' });
      lab(s, [{ text: `${p.label}　${pct(p)}`, options: { bold: true, fontSize: 32, breakLine: !!p.sub } }].concat(p.sub ? [{ text: p.sub, options: { fontSize: 28, color: V.GRAY } }] : []), cx + 0.6, cy - 0.05, cw - 0.7, 1.2, { valign: 'top' });
    });
    return;
  }
  const d = Math.min(A.h - 0.1, 5.4), cx = A.x + d / 2 + 0.3, cy = A.y + A.h / 2; let cum = 0;
  P.forEach((p, i) => {
    const a = col(p, i), v = p.value / tot;
    if (P.length === 1) _ell(s, cx, cy, d, a.main, a.main, { name: 'dg-seg' });
    else s.addShape(S().pie, { x: cx - d / 2, y: cy - d / 2, w: d, h: d, fill: { color: a.main }, line: { color: V.R('FFFFFF'), width: 3 }, angleRange: [(270 + 360 * cum) % 360, (270 + 360 * (cum + v)) % 360], objectName: 'dg-seg' });
    cum += v;
  });
  _ell(s, cx, cy, d * 0.56, V.R('FFFFFF'), V.R('EADFF0'), { lw: 2, name: 'dg-hole' });
  if (o.center) lab(s, o.center, cx - d * 0.26, cy - 0.7, d * 0.52, 1.4, { fontSize: 32, bold: true, color: V.R('452772'), align: 'center' });
  const lx = A.x + d + 1.4, lw = A.w - d - 1.4, rh = Math.min(1.25, A.h / P.length);
  P.forEach((p, i) => {
    const a = col(p, i), y = cy - (P.length * rh) / 2 + i * rh;
    rr(s, lx, y + rh / 2 - 0.22, 0.44, 0.44, a.main, a.main, { r: 0.1, name: 'dg-chip' });
    lab(s, [{ text: p.label, options: { bold: true, fontSize: 32, breakLine: !!p.sub } }].concat(p.sub ? [{ text: p.sub, options: { fontSize: 28, color: V.GRAY } }] : []), lx + 0.7, y, lw - 3.2, rh, {});
    lab(s, pct(p), lx + lw - 2.4, y, 2.4, rh, { fontSize: 40, bold: true, color: a.dk, align: 'right' });
  });
}

// ================= 新增圖解類型（第 51–54 種，v9.17）=================
const _txt = (x) => (x && typeof x === 'object' ? x : { label: String(x) });   // 項目可寫字串或 { label, sub, accent }

// 51. 冰山圖：水面上看得見、水面下看不見。o: { above:[項目]（1–3）, below:[項目]（1–5）, aboveTitle:'看得見', belowTitle:'看不見' }；項目可寫字串或 { label, sub }，文字約 16 字內
function iceberg(s, o) {
  const A = area(o, s), ab = (o.above || []).map(_txt), be = (o.below || []).map(_txt);
  const ice = Math.min(7.2, A.w * 0.46), cx = A.x + ice / 2, wl = A.y + A.h * 0.38;   // 水面線
  const aTint = acc('core').tint, bMain = acc('primary').main;
  // 水面下：較寬的不規則多邊形；水面上：較小的山形
  _poly(s, [{ x: A.x + 0.1, y: wl, moveTo: true }, { x: A.x + ice - 0.1, y: wl }, { x: A.x + ice * 0.9, y: wl + A.h * 0.3 }, { x: cx + ice * 0.1, y: A.y + A.h }, { x: A.x + ice * 0.2, y: wl + A.h * 0.34 }], bMain, { name: 'dg-ice-below' });
  _poly(s, [{ x: cx - ice * 0.34, y: wl, moveTo: true }, { x: cx - ice * 0.14, y: A.y + A.h * 0.08 }, { x: cx + ice * 0.05, y: A.y + A.h * 0.2 }, { x: cx + ice * 0.2, y: A.y }, { x: cx + ice * 0.38, y: wl }], aTint, { name: 'dg-ice-above', line: { color: acc('core').main, width: 2 } });
  conn(s, A.x, wl, A.x + A.w, wl, { arrow: false, dot: false, dash: true, color: V.R('D05CA8'), width: 3 });
  if (o.aboveTitle) lab(s, o.aboveTitle, cx - ice * 0.22, wl - 0.75, ice * 0.44, 0.6, { fontSize: 28, bold: true, color: acc('core').dk, align: 'center' });
  if (o.belowTitle) lab(s, o.belowTitle, A.x + ice * 0.2, wl + 0.2, ice * 0.6, 0.6, { fontSize: 28, bold: true, color: V.R('FFFFFF'), align: 'center' });
  const rx = A.x + ice + 0.6, rw = A.x + A.w - rx;
  const rows = (items, y0, h0, accent, solid) => {
    const n = items.length, gap = 0.1, need = items.map((it) => (it.sub ? 1.1 : 0.62)), sum = need.reduce((x, y) => x + y, 0) + (n - 1) * gap;
    const k = sum > h0 ? (h0 - (n - 1) * gap) / (sum - (n - 1) * gap) : 1;   // 放不下就等比縮矮（lab() 的溢出檢查會提醒）
    let y = y0 + Math.max(0, (h0 - (sum - (n - 1) * gap) * k - (n - 1) * gap) / 2);
    items.forEach((it, i) => {
      const a = acc(it.accent || accent), rh = need[i] * k;
      rr(s, rx, y, rw, rh, solid ? a.main : a.tint, a.main, { r: 0.14, lw: 1.5, name: 'dg-row' });
      lab(s, it.sub ? [{ text: it.label, options: { bold: true, fontSize: 32, breakLine: true } }, { text: it.sub, options: { fontSize: 28, color: solid ? ink(a) : V.GRAY } }] : it.label, rx + 0.3, y, rw - 0.5, rh, { fontSize: 32, bold: !it.sub, color: solid ? ink(a) : V.R('2B2233'), align: 'left', ctx: `冰山「${it.label}」` });
      y += rh + gap;
    });
  };
  rows(ab, A.y, wl - A.y - 0.15, 'core', false);
  rows(be, wl + 0.15, A.y + A.h - wl - 0.15, 'primary', true);
}

// 52. 矩形樹狀圖：面積代表大小。o: { items:[{label, value, sub, accent}]（3–8，會依大小排序）, unit:'%'|'萬'…（預設顯示佔比）, decimals:0 }
function _squarify(items, x, y, w, h) {   // items: [{v, it}] 由大到小，v 總和＝w×h
  const out = []; let rest = items.slice();
  while (rest.length) {
    const side = Math.min(w, h);
    const worst = (row, sum) => { const mx = Math.max(...row.map((r) => r.v)), mn = Math.min(...row.map((r) => r.v)); return Math.max(side * side * mx / (sum * sum), sum * sum / (side * side * mn)); };
    let row = [rest[0]], sum = rest[0].v, i = 1;
    while (i < rest.length) { const nr = row.concat(rest[i]), ns = sum + rest[i].v; if (worst(nr, ns) <= worst(row, sum)) { row = nr; sum = ns; i++; } else break; }
    const th = sum / side; let off = 0;
    for (const r of row) { const len = r.v / th; out.push(w >= h ? { it: r.it, x, y: y + off, w: th, h: len } : { it: r.it, x: x + off, y, w: len, h: th }); off += len; }
    if (w >= h) { x += th; w -= th; } else { y += th; h -= th; }
    rest = rest.slice(row.length);
  }
  return out;
}
function treemap(s, o) {
  const A = area(o, s), items = o.items.slice().sort((a, b) => b.value - a.value), tot = items.reduce((a, p) => a + p.value, 0), dec = o.decimals ?? 0;
  const cols = ['primary', 'core', 'contrast', 'result', 'cost'];
  const rects = _squarify(items.map((it) => ({ v: it.value / tot * A.w * A.h, it })), A.x, A.y, A.w, A.h);
  rects.forEach((r, k) => {
    const it = r.it, a = acc(it.accent || cols[Math.min(k, cols.length - 1)]), val = o.unit ? fmtN(it.value, dec) + o.unit : ((it.value / tot) * 100).toFixed(dec) + '%';
    rr(s, r.x, r.y, r.w, r.h, a.main, V.R('FFFFFF'), { r: 0.06, lw: 3, name: 'dg-seg' });
    const big = r.w >= 2.6 && r.h >= 1.5, fs = r.w >= 2.6 && r.h >= 1.1 ? 32 : 28;
    const body = [{ text: it.label, options: { bold: true, fontSize: fs, breakLine: true } }, { text: val, options: { fontSize: big ? 36 : fs - 2, bold: big, breakLine: !!(it.sub && big) } }].concat(it.sub && big ? [{ text: it.sub, options: { fontSize: 26 } }] : []);
    lab(s, body, r.x + 0.15, r.y + 0.1, r.w - 0.3, r.h - 0.2, { fontSize: fs, color: ink(a), align: 'left', valign: 'top', ctx: `矩形樹狀圖「${it.label}」` });
  });
}

// 53. 價值鏈：上方支援活動、下方主要活動（人字箭頭）、右側利潤。o: { primary:[項目]（3–5，約 10 字內）, support:[項目]（2–4）, margin:'利潤'（4 字內）, primaryTitle, supportTitle }；項目可寫字串或 { label, sub }
function valuechain(s, o) {
  const A = area(o, s), pr = (o.primary || []).map(_txt), su = (o.support || []).map(_txt), mw = 2.0, bw = A.w - mw - 0.3;
  const nS = su.length, sh = Math.min(0.75, (A.h * 0.5 - (nS - 1) * 0.1) / nS), sTop = A.y, sBlock = nS * sh + (nS - 1) * 0.1;
  su.forEach((it, i) => {
    const a = acc(it.accent || (i % 2 ? 'contrast' : 'core')), y = sTop + i * (sh + 0.1);
    rr(s, A.x, y, bw, sh, a.tint, a.main, { r: 0.12, lw: 2, name: 'dg-support' });
    lab(s, it.label, A.x + 0.3, y, bw - 0.6, sh, { fontSize: 32, bold: true, color: a.dk, align: 'center', ctx: `價值鏈支援活動「${it.label}」` });
  });
  const py = sTop + sBlock + 0.3, ph = A.y + A.h - py, n = pr.length, d = Math.min(0.5, ph * 0.22), ov = d - 0.12, cw = (bw + (n - 1) * ov) / n;
  const tw0 = cw - d - 0.1 - d - 0.05, mxEm = Math.max(...pr.map((it) => V.em(it.label)));
  let pfs = 32; while (pfs > 24 && mxEm * pfs > tw0 * 72 * 0.97) pfs -= 4;   // 並排（縮寬）或項目多時，字級依箭頭寬度縮小，最低 24pt，避免把短詞折成兩行
  pr.forEach((it, i) => {
    const a = acc(it.accent || (i === 0 ? 'primary' : 'core')), x = A.x + i * (cw - ov), fl = i === 0;   // 第一個左側平直，其餘左側內凹、與前一個咬合
    _poly(s, [{ x, y: py, moveTo: true }, { x: x + cw - d, y: py }, { x: x + cw, y: py + ph / 2 }, { x: x + cw - d, y: py + ph }, { x, y: py + ph }].concat(fl ? [] : [{ x: x + d, y: py + ph / 2 }]), a.main, { name: 'dg-chain', line: { color: V.R('FFFFFF'), width: 3 } });
    const tx = x + (fl ? 0.2 : d + 0.1), tw = cw - (fl ? 0.2 : d + 0.1) - d - 0.05;
    lab(s, it.sub ? [{ text: it.label, options: { bold: true, fontSize: pfs, breakLine: true } }, { text: it.sub, options: { fontSize: Math.max(24, pfs - 4) } }] : it.label, tx, py, tw, ph, { fontSize: pfs, bold: !it.sub, color: ink(a), align: 'center', ctx: `價值鏈主要活動「${it.label}」` });
  });
  const mx = A.x + bw + 0.3, a = acc('result'), tip = 0.55, ah = A.h * 0.12;
  _poly(s, [{ x: mx, y: A.y + ah, moveTo: true }, { x: mx + mw - tip, y: A.y + ah }, { x: mx + mw - tip, y: A.y }, { x: mx + mw, y: A.y + A.h / 2 }, { x: mx + mw - tip, y: A.y + A.h }, { x: mx + mw - tip, y: A.y + A.h - ah }, { x: mx, y: A.y + A.h - ah }], a.main, { name: 'dg-margin', line: { color: V.R('FFFFFF'), width: 3 } });
  lab(s, o.margin || '利潤', mx + 0.1, A.y, mw - tip - 0.15, A.h, { fontSize: 32, bold: true, color: ink(a), align: 'center', ctx: '價值鏈利潤' });
}

// 54. 五力分析：中央是產業競爭，四方向外力指向中心。o: { center:'產業內競爭', top:'新進入者', bottom:'替代品', left:'供應商', right:'買方', sub:{ top, bottom, left, right, center }（各方向的補充短句，選填）}
function forces(s, o) {
  const A = area(o, s), sub = o.sub || {}, cw = Math.min(5.2, A.w * 0.32), cxw = A.x + (A.w - cw) / 2, sideW = (A.w - cw - 1.6) / 2;
  const th = Math.min(1.3, A.h * 0.24), ch = Math.min(2.0, A.h - 2 * th - 0.9), cy = A.y + (A.h - ch) / 2;
  const put = (key, x, y, w, h, label, accent, solid) => node(s, x, y, w, h, label, { accent, solid, sub: sub[key], fs: 32, center: true, flat: false });
  put('center', cxw, cy, cw, ch, o.center, 'primary', true);
  put('top', cxw, A.y, cw, th, o.top, 'core');
  put('bottom', cxw, A.y + A.h - th, cw, th, o.bottom, 'core');
  put('left', A.x, cy, sideW, ch, o.left, 'contrast');
  put('right', A.x + A.w - sideW, cy, sideW, ch, o.right, 'contrast');
  const mid = cy + ch / 2, mc = cxw + cw / 2, ac = { color: acc('contrast').main, width: 4 };
  conn(s, mc, A.y + th, mc, cy, ac); conn(s, mc, A.y + A.h - th, mc, cy + ch, ac);
  conn(s, A.x + sideW, mid, cxw, mid, ac); conn(s, A.x + A.w - sideW, mid, cxw + cw, mid, ac);
}

// ================= 新增圖解類型（第 55 種，v9.20）=================
// 55. 三個地平線：三條重疊的曲線（現有業務、成長業務、未來機會）。o: { horizons:[{ label, sub }]（固定 3 個，由近到遠）, xLabel:'時間', yLabel:'貢獻' }
function horizons(s, o) {
  const A = area(o, s), H = (o.horizons || []).slice(0, 3), bandH = 1.7, px0 = A.x + 0.9, px1 = A.x + A.w - 0.3, py0 = A.y + 0.55, py1 = A.y + A.h - bandH - 0.15, pw = px1 - px0, ph = py1 - py0;
  const F = [(t) => 0.3 + 0.65 * Math.exp(-2.4 * t), (t) => 0.06 + 0.84 * Math.exp(-(((t - 0.47) / 0.22) ** 2)), (t) => 0.04 + 0.9 / (1 + Math.exp(-9 * (t - 0.78)))];
  const KEYS = ['core', 'contrast', 'result'], AT = [0.03, 0.47, 0.97];
  const X = (t) => px0 + 0.1 + t * (pw - 0.2), Y = (i, t) => py1 - 0.85 - F[i](t) * (ph - 1.7);   // 曲線整體抬高，留出右下角「時間 →」的位置
  conn(s, px0, py1, px0, py0 - 0.15, { dot: false, width: 4 }); conn(s, px0, py1, px1 + 0.1, py1, { dot: false, width: 4 });
  lab(s, '↑ ' + (o.yLabel || ''), A.x, A.y - 0.05, 8, 0.55, { fontSize: 32, bold: true, color: V.R('452772') });
  lab(s, (o.xLabel || '') + ' →', px1 - 8, py1 - 0.65, 8, 0.55, { fontSize: 32, bold: true, color: V.R('452772'), align: 'right' });
  const N = 60;
  [2, 1, 0].forEach((i) => {   // 由遠到近畫，近期那條壓在最上面
    if (!H[i]) return;
    const a = acc(KEYS[i]), pts = Array.from({ length: N + 1 }, (_, k) => { const t = k / N; return { x: X(t), y: Y(i, t) }; });
    _poly(s, pts, null, { close: false, line: { color: a.main, width: 7 }, name: 'dg-curve' });
  });
  const colW = pw / 3;
  H.forEach((h, i) => {
    const a = acc(KEYS[i]), cx = X(AT[i]), cy = Y(i, AT[i]) + (i === 0 ? -0.55 : 0);   // 地平線 1 的圓放在線的上方，免得壓住座標軸
    _ell(s, cx, cy, 0.62, a.main, V.R('FFFFFF'), { name: 'dg-marker' });
    lab(s, String(i + 1), cx - 0.31, cy - 0.31, 0.62, 0.62, { fontSize: 32, bold: true, color: i === 1 ? V.R('452772') : V.R('FFFFFF'), align: 'center' });
    const x = px0 + i * colW + 0.1;
    _ell(s, x + 0.31, py1 + 0.2 + 0.31, 0.62, a.main, V.R('FFFFFF'), { name: 'dg-marker' });
    lab(s, String(i + 1), x, py1 + 0.2, 0.62, 0.62, { fontSize: 32, bold: true, color: i === 1 ? V.R('452772') : V.R('FFFFFF'), align: 'center' });
    lab(s, [{ text: h.label, options: { bold: true, fontSize: 32, breakLine: !!h.sub } }].concat(h.sub ? [{ text: h.sub, options: { fontSize: 28, color: V.GRAY } }] : []), x + 0.75, py1 + 0.12, colW - 0.95, bandH - 0.1, { valign: 'top', ctx: 'horizons' });
  });
}

// ================= 新增圖解類型（第 56–58 種，v9.25）：象形圖、儀表、熱力圖 =================
// 56. 象形圖：用一排圖示表達「10 個裡有 7 個」。o: { icon:'FaUser', rows:[{ label, value, total, accent }]（1–4 列）, total:10（每列預設總數，最多 30）, unit:'人', cols }
// 已達成的圖示用分類色，其餘用中性灰；value 四捨五入成整數個圖示，右側仍顯示原本的 value
function pictogram(s, o) {
  const A = area(o, s), R = (o.rows || []).slice(0, 4), n = Math.max(R.length, 1), unit = o.unit || '';
  const tot = (r) => Math.max(1, Math.min(30, Math.round(r.total ?? o.total ?? 10)));
  const T = Math.max(...R.map(tot));
  if (R.some((r) => r.value < 0 || r.value > tot(r))) throw new Error('pictogram：value 必須介於 0 到 total 之間');
  const cols = o.cols || (T <= 10 ? T : Math.ceil(T / Math.ceil(T / 10))), lines = Math.ceil(T / cols);
  const lw = 4.0, vw = 3.2, gx = A.x + lw + 0.2, gw = A.w - lw - vw - 0.4;
  const rowH = Math.min(A.h / n, 2.3), y0 = A.y + (A.h - rowH * n) / 2;
  const d = Math.min(1.0, (gw / cols) * 0.84, ((rowH - 0.3) / lines) * 0.86), pitch = Math.min(gw / cols, d * 1.22);
  R.forEach((r, i) => {
    const a = acc(r.accent || o.accent || 'core'), off = acc('neutral'), y = y0 + i * rowH, t = tot(r), k = Math.round(r.value);
    lab(s, r.label, A.x, y, lw, rowH, { fontSize: 36, bold: true, align: 'left', ctx: 'pictogram 標籤' });
    const gy = y + (rowH - ((lines - 1) * pitch + d)) / 2;
    for (let j = 0; j < t; j++) V.iconBadge(s, gx + (j % cols) * pitch, gy + Math.floor(j / cols) * pitch, o.icon, { d, color: j < k ? a.main : off.main });
    const dec = Number.isInteger(r.value) ? 0 : 1;
    const suf = ` / ${t}${unit}`, sw = V.em(suf) * 32 / 72 + 0.2;   // 數字與「/ 總數」分兩個文字框（同一框放兩種字級＋靠右對齊，pptxgenjs 會產生不合 OOXML 的段落）
    lab(s, suf, A.x + A.w - sw, y, sw, rowH, { fontSize: 32, color: V.GRAY, align: 'left', ctx: 'pictogram 總數' });
    lab(s, fmtN(r.value, dec), A.x + A.w - vw, y, vw - sw, rowH, { fontSize: 48, bold: true, color: a.dk, align: 'right', ctx: 'pictogram 數字' });
  });
}

// 57. 儀表：半圓儀表盤＋指針。o: { gauges:[{ label, value, min, max, unit, sub, accent, decimals }]（1–3 個）, min:0, max:100, unit:'%', zones:[{ to, accent }]（選填：分段色帶，例如紅黃綠）}
// 沒給 zones：淺色底弧＋達成的部分用分類色；給 zones：整圈依區段上色，指針指出目前位置
function _arcBand(s, cx, cy, r0, r1, a0, a1, fill, name) {   // 角度以度計：180＝左端、90＝正上、0＝右端；a0 > a1，由左往右
  const N = Math.max(6, Math.ceil(Math.abs(a0 - a1) / 4)), P = (r, a) => ({ x: cx + r * Math.cos((a * Math.PI) / 180), y: cy - r * Math.sin((a * Math.PI) / 180) });
  const pts = [];
  for (let k = 0; k <= N; k++) pts.push(P(r1, a0 + ((a1 - a0) * k) / N));
  for (let k = N; k >= 0; k--) pts.push(P(r0, a0 + ((a1 - a0) * k) / N));
  _poly(s, pts, fill, { name, line: { color: V.R('FFFFFF'), width: 2 } });
}
function gauge(s, o) {
  const A = area(o, s), G = (o.gauges || []).slice(0, 3), n = Math.max(G.length, 1), cw = A.w / n, below = 2.4;
  const R = Math.min(cw / 2 - 0.3, A.h - below, 3.6), t = R * 0.3, topY = A.y + (A.h - (R + below)) / 2, cy = topY + R, ang = (f) => 180 - 180 * f;
  const zones = (o.zones || []).slice().sort((a, b) => a.to - b.to);
  G.forEach((g, i) => {
    const cx = A.x + cw * (i + 0.5), lo = g.min ?? o.min ?? 0, hi = g.max ?? o.max ?? 100, unit = g.unit ?? o.unit ?? '';
    if (!(hi > lo)) throw new Error('gauge：max 必須大於 min');
    const f = Math.max(0, Math.min(1, (g.value - lo) / (hi - lo))), a = acc(g.accent || o.accent || 'core'), dec = g.decimals ?? o.decimals ?? (Number.isInteger(g.value) ? 0 : 1);
    if (zones.length) {
      let prev = 0;
      zones.forEach((z) => { const f1 = Math.max(prev, Math.min(1, (z.to - lo) / (hi - lo))); if (f1 > prev) _arcBand(s, cx, cy, R - t, R, ang(prev), ang(f1), acc(z.accent || 'core').main, 'dg-zone'); prev = f1; });
      if (prev < 1) _arcBand(s, cx, cy, R - t, R, ang(prev), ang(1), acc('neutral').main, 'dg-zone');
    } else {
      _arcBand(s, cx, cy, R - t, R, 180, 0, acc('neutral').tint, 'dg-track');
      if (f > 0) _arcBand(s, cx, cy, R - t, R, 180, ang(f), a.main, 'dg-fill');
    }
    const rn = R - t * 0.5, nx = cx + rn * Math.cos((ang(f) * Math.PI) / 180), ny = cy - rn * Math.sin((ang(f) * Math.PI) / 180);
    conn(s, cx, cy, nx, ny, { arrow: false, dot: false, width: 8, color: acc('primary').main });
    _ell(s, cx, cy, 0.4, acc('primary').main, V.R('FFFFFF'), { lw: 3, name: 'dg-hub' });
    const ex = R - t / 2;
    lab(s, fmtN(lo, 0), cx - ex - 0.6, cy + 0.08, 1.2, 0.6, { fontSize: 32, color: V.GRAY, align: 'center', ctx: 'gauge 最小值' });
    lab(s, fmtN(hi, 0), cx + ex - 0.6, cy + 0.08, 1.2, 0.6, { fontSize: 32, color: V.GRAY, align: 'center', ctx: 'gauge 最大值' });
    const vw = Math.max(1.8, Math.min(3.2, 2 * (R - t) - 0.3));
    lab(s, `${fmtN(g.value, dec)}${unit}`, cx - vw / 2, cy + 0.3, vw, 0.95, { fontSize: 54, bold: true, color: a.dk, align: 'center', ctx: 'gauge 數值' });
    lab(s, [{ text: g.label, options: { bold: true, fontSize: 34, breakLine: !!g.sub } }].concat(g.sub ? [{ text: g.sub, options: { fontSize: 32, color: V.GRAY } }] : []), cx - cw / 2 + 0.2, cy + 1.25, cw - 0.4, 1.15, { align: 'center', valign: 'top', ctx: 'gauge 標籤' });
  });
}

// 58. 熱力圖：列×欄的數值矩陣，顏色深淺代表大小。o: { rows:['列名'], cols:['欄名'], values:[[數字]]（列數×欄數）, accent, unit, decimals, min, max, legend:false }
// 列 2–8、欄 2–8；低值是淺色、高值是深色，格內直接寫數字；右下角附 5 階色階說明
function heatmap(s, o) {
  const A = area(o, s), rows = o.rows || [], cols = o.cols || [], V2 = o.values || [];
  if (V2.length !== rows.length || V2.some((r) => !Array.isArray(r) || r.length !== cols.length)) throw new Error(`heatmap：values 必須是 ${rows.length} 列 × ${cols.length} 欄的數字矩陣`);
  const flat = V2.flat(), lo = o.min ?? Math.min(...flat), hi = o.max ?? Math.max(...flat), a = acc(o.accent || 'core'), unit = o.unit || '';
  const dec = o.decimals ?? (flat.every(Number.isInteger) ? 0 : 1), gap = 0.07, hdr = 0.7, legH = o.legend === false ? 0 : 0.85;
  const lw = Math.min(4.5, Math.max(1.8, Math.max(...rows.map((r) => V.em(r))) * 32 / 72 + 0.4)), cw = (A.w - lw) / cols.length, ch = Math.min((A.h - hdr - legH - 0.1) / rows.length, 1.25);
  const gy = A.y + hdr + 0.1;
  // 極端值：少數幾格遠高（或遠低）於其他格時，照原比例上色會讓其他格幾乎同色。極端值固定用最深（最淺）色，其他格另外分深淺，色階也分開標示。自己指定 min／max 時不處理
  const sorted = flat.slice().sort((p, q) => p - q), at = (k) => sorted[Math.round((sorted.length - 1) * k)], iqr = at(0.75) - at(0.25);
  const auto = o.min === undefined && o.max === undefined && flat.length >= 6 && iqr > 0, core = auto ? sorted.filter((v) => v >= at(0.25) - 3 * iqr && v <= at(0.75) + 3 * iqr) : sorted;
  const split = auto && hi - lo > 3 * (core[core.length - 1] - core[0]), cLo = split ? core[0] : lo, cHi = split ? core[core.length - 1] : hi, outL = cLo > lo, outH = cHi < hi;
  const kLo = outL ? 0.25 : 0, kHi = outH ? 0.6 : 1;
  const shade = (v) => (v < cLo && outL ? 0 : v > cHi && outH ? 1 : kLo + (kHi - kLo) * Math.max(0, Math.min(1, cHi > cLo ? (v - cLo) / (cHi - cLo) : 0.5)));
  const heat = (k) => mix(a.main, 'FFFFFF', Math.round((0.88 - 0.83 * k) * 100) / 100);   // 由純白混向分類主色（1% 級距）：色盤檢查認得的衍生色是「主色與純白」的混色；不可用 V.R('FFFFFF')（主題內的白略有偏色，混出來會被當成非色盤顏色）
  cols.forEach((c, j) => lab(s, c, A.x + lw + j * cw, A.y, cw, hdr, { fontSize: 32, bold: true, align: 'center', color: V.R('452772'), ctx: 'heatmap 欄名' }));
  rows.forEach((r, i) => {
    lab(s, r, A.x, gy + i * ch, lw - 0.2, ch - gap, { fontSize: 32, bold: true, align: 'right', ctx: 'heatmap 列名' });
    V2[i].forEach((v, j) => {
      const t = shade(v);
      rr(s, A.x + lw + j * cw + gap / 2, gy + i * ch, cw - gap, ch - gap, heat(t), heat(t), { r: 0.08, lw: 0.5, name: 'dg-cell' });
      lab(s, fmtN(v, dec), A.x + lw + j * cw, gy + i * ch, cw, ch - gap, { fontSize: 32, bold: t > 0.74, color: t > 0.74 ? ink(a) : V.R('2B2233'), align: 'center', ctx: 'heatmap 數字' });
    });
  });
  if (legH && split) {   // 有極端值的色階：低極端值｜一般範圍｜高極端值
    const ly = gy + rows.length * ch + 0.2, sw = 0.7, tw = (v) => V.em(`${fmtN(v, dec)}${unit}`) * 32 / 72 + 0.3, items = [];
    if (outL) items.push(['t', lo, 'right'], ['g', 0.12], ['c', 0], ['g']);
    items.push(['t', cLo, 'right'], ['g', 0.12]); for (let k = 0; k < 4; k++) items.push(['c', kLo + (kHi - kLo) * k / 3]); items.push(['g', 0.06], ['t', cHi, 'left']);
    if (outH) items.push(['g'], ['c', 1], ['g', 0.06], ['t', hi, 'left']);
    const wOf = (i) => (i[0] === 't' ? tw(i[1]) : i[0] === 'c' ? sw : i[1] || 0.4);
    let x = A.x + A.w - items.reduce((sum, i) => sum + wOf(i), 0);
    items.forEach((i) => {
      if (i[0] === 't') lab(s, `${fmtN(i[1], dec)}${unit}`, x, ly, tw(i[1]), 0.6, { fontSize: 32, color: V.GRAY, align: i[2], ctx: 'heatmap 色階' });
      if (i[0] === 'c') rr(s, x, ly + 0.08, sw - 0.06, 0.4, heat(i[1]), heat(i[1]), { r: 0.06, lw: 0.5, name: 'dg-legend' });
      x += wOf(i);
    });
  } else if (legH) {
    const ly = gy + rows.length * ch + 0.2, sw = 0.7, lx = A.x + A.w - (5 * sw + 3.8);
    lab(s, `${fmtN(lo, dec)}${unit}`, lx, ly, 1.9, 0.6, { fontSize: 32, color: V.GRAY, align: 'right', ctx: 'heatmap 色階' });
    for (let k = 0; k < 5; k++) rr(s, lx + 2.0 + k * sw, ly + 0.08, sw - 0.06, 0.4, heat(k / 4), heat(k / 4), { r: 0.06, lw: 0.5, name: 'dg-legend' });
    lab(s, `${fmtN(hi, dec)}${unit}`, lx + 2.0 + 5 * sw + 0.1, ly, 1.9, 0.6, { fontSize: 32, color: V.GRAY, align: 'left', ctx: 'heatmap 色階' });
  }
}

// --only 選頁模式：非目標頁拿到的 slide 是 V.DUMMY，所有圖解呼叫直接略過
const _api = { balance, quadrant, node, conn, iso, core, lab, net, gateway: net, fan: net, funnel: net, sync: (s, o) => net(s, Object.assign({ mode: 'sync' }, o)), hub, cycle, stack, tree, pyramid, onion, stairs, journey, anatomy, swimlane, venn, roadmap, flywheel, decision, kpi, transform, mindmap, honeycomb, bridge, split, process, timelineV, gantt, org, swot, fishbone, waterfall, radar, sequence, state, dataflow, harvey, graph, spectrum, raci, dialog, matching, dumbbell, bubble, zoom, curve, sankey, share, iceberg, treemap, valuechain, forces, horizons, pictogram, gauge, heatmap, matrix };
// 記錄每頁用了哪種圖解類型（別名 gateway／fan／funnel 都算 net），供關卡檢查「同一圖解類型最多 2 次、圖解頁 3 頁以上至少 3 種」
const NOT_ARCHETYPE = new Set(['node', 'conn', 'iso', 'core', 'lab', 'split']);
const CANON = { gateway: 'net', fan: 'net', funnel: 'net' };
module.exports = Object.fromEntries(Object.entries(_api).map(([k, f]) => [k, typeof f === 'function'
  ? (...a) => { if (V.DUMMY && a[0] === V.DUMMY) return V.DUMMY; if (!NOT_ARCHETYPE.has(k) && V.noteDiagram) V.noteDiagram(CANON[k] || k, a[1]); return f(...a); }
  : f]));

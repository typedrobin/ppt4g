// ppt4g 簡報輔助程式。用法見 example.js（版面型錄）；圖解範例用 node make.js --block=類型 查。一個 process 只做一份簡報。
// const V = require('<skill 資料夾>/ppt4g.js'); const pres = V.create({ title, sections });
const path = require('path');
const pptxgen = require('pptxgenjs');
// 環境變數：只認 PPT4G_*。
const ENV = (n) => process.env['PPT4G_' + n];

// ⑤ 路徑：ROOT＝技能資料夾；HERE＝執行中的 build.js 所在資料夾；here(...) 以 HERE 為基準組路徑（插圖、輸出檔都用它，不寫死絕對路徑）
const ROOT = __dirname + path.sep;
const HERE = path.dirname(require.main ? require.main.filename : process.cwd() + '/x') + path.sep;
const here = (...p) => path.resolve(HERE, ...p);
const MY_BG_DIRS = { '16:9': path.join(__dirname, 'assets', 'my_bg16b9') + path.sep, '4:3': path.join(__dirname, 'assets', 'my_bg4b3') + path.sep };   // 使用者自己的背景圖，優先於 BG_DIRS（內附的預設圖）
const BG_DIRS = { '16:9': path.join(__dirname, 'assets', 'bg16b9') + path.sep, '4:3': path.join(__dirname, 'assets', 'bg4b3') + path.sep };
const PAGE_H = { '16:9': 11.25, '4:3': 15 };   // 頁面寬一律 20 吋；4:3 ＝ 20 × 15 吋
let NOTES_ON_SLIDE = true;
let EXTRA = 0, DY = 0, TDY = 0, LDY = 0;   // 4:3 時標題下移 TDY、重點句與內容區起點下移 LDY（避免重點句貼著標題）   // EXTRA＝比 16:9 多出的高度；DY＝垂直置中元素的位移（EXTRA/2）
// 圖示：129 個白色 PNG 合併成單一檔 assets/icons_png.json（{ 名稱: base64 }；技能包檔案數有上限），第一次用到時才讀入
const ICONS_PNG_FILE = path.join(__dirname, 'assets', 'icons_png.json');
let _ICONS_PNG = null;
function iconPng(name) {
  if (!_ICONS_PNG) {
    try { _ICONS_PNG = JSON.parse(require('fs').readFileSync(ICONS_PNG_FILE, 'utf8')); }
    catch (e) { throw new Error('[ppt4g] 讀不到圖示檔 assets/icons_png.json（' + e.message + '）；全部圖示都會失效，請確認技能資料夾完整'); }
  }
  return _ICONS_PNG[name];
}
const FONT = 'Microsoft JhengHei';
let GRAY = '6B6275';
const X0 = 1.51, W = 17.24; // 內容區左緣與寬度（吋）

const THEME = {
  name: 'ppt4g', headFontFace: FONT, bodyFontFace: FONT,
  colors: { dk1: '2B2233', lt1: 'FFFFFF', dk2: '452772', lt2: 'F3E9EF', accent1: '452772', accent2: '9C3D99', accent3: 'D05CA8', accent4: 'D79BC6', accent5: '1FA88F', accent6: '4A5BD0', hlink: '9C3D99', folHlink: '6B6275' },
};

let P, C, MASTERS = {}, DEFINED = {}, NO_EFFECTS = false, ANIMATE = false;

// ---------- 關卡：必守規則做不到就產不出檔案 ----------
// 文字寬度（em）：與 scripts/check_deck.py 的估算一致，係數見下方 em()
const WIDE = /[ᄀ-ᅟ⺀-〾ぁ-꓏가-힣豈-﫿︰-﹯＀-｠￠-￦]/;
// 實測校準（與 Noto Sans CJK TC 粗體實際量寬比對，29 個標題＋29 個重點句誤差在 3% 內）：全形 1.0、空白 0.25、大寫字母 0.72、半形標點 0.35、其他半形（小寫、數字、符號）0.6
function em(text) { let w = 0; for (const ch of String(text)) w += WIDE.test(ch) ? 1.0 : (/\s/.test(ch) ? 0.25 : /[A-Z]/.test(ch) ? 0.72 : /[.,:;!|'`\-_\/()\[\]]/.test(ch) ? 0.35 : 0.6); return w; }
// 自動縮排：在 [minPt, basePt] 之間找「一行放得下」的最大字型大小（每 2pt 一階，留 3% 餘裕）；放不下回傳 null。
function fitPt(text, widthIn, basePt, minPt) {
  const need = em(text), avail = widthIn * 0.97 * 72;
  for (let pt = basePt; pt >= minPt; pt -= 2) if (need * pt <= avail) return pt;
  return null;
}
// v10.11：貪婪折行模擬（章節頁標題、大綱項目用）。中文逐字可斷；連續的半形字母數字（如 NaiveRAG）整段不拆；空白可斷。
// 可用寬度打 97 折（與 fitPt 同一把尺）。hang＝第 2 行起的縮排（吋，v10.12 目錄頁懸掛縮排）。回傳行數（至少 1）；與 scripts/check_deck.py 的 wrap_lines 同一套規則。
function wrapLines(text, ptSize, widthIn, hang = 0) {
  const W0 = Math.max(widthIn * 0.97 * 72 / ptSize, 1), H = hang * 72 / ptSize;
  let n = 1, cur = 0, pend = 0;
  const cap = () => (n === 1 ? W0 : Math.max(W0 - H, 1));
  const toks = String(text).match(/\s+|[^\s\x00-\x7f]|[\x21-\x7e]+/g) || [];   // 空白｜非 ASCII 單字｜連續半形字
  for (const t of toks) {
    if (/^\s+$/.test(t)) { pend += 0.25 * t.length; continue; }
    const tw = em(t);
    if (cur + pend + tw <= cap() + 1e-9) cur += pend + tw;
    else { if (cur > 0) { n += 1; cur = 0; } if (tw > cap()) { const k = Math.ceil(tw / cap()); n += k - 1; cur = tw - (k - 1) * cap(); } else cur = tw; }
    pend = 0;
  }
  return n;
}
// v10.12：章節頁標題的斷點由程式決定（不交給渲染器）。一行放得下就不斷；放不下時只斷成 2 行：
// 只能斷在中文字之間或空白處（不拆英文名稱、不讓行首是標點、行尾是開括號），兩行都放得下才算，選整塊最窄的位置，
// 盡量不讓最後一行少於 2 個字寬（孤字）。v10.13：兩行時靠左並縮排——有序號（「二、」）的標題，第 2 行縮排一個序號寬，
// 所以第 2 行可用寬度要扣掉縮排；一行用 oneW（版位寬），兩行用 twoW（較寬的版位）。
// 回傳 { lines, hangEm, blockEm }（blockEm＝整塊最寬處，單位 em）；2 行也放不下時回傳 null（呼叫端再縮字或擋下）。
const SEC_PREF = /^[一二三四五六七八九十0-9]+[、.．]/;
function splitTitle(text, ptSize, oneW, twoW = oneW) {
  const str = String(text), W1 = Math.max(oneW * 0.97 * 72 / ptSize, 1), W2 = Math.max(twoW * 0.97 * 72 / ptSize, 1);
  if (em(str) <= W1) return { lines: [str], hangEm: 0, blockEm: em(str) };
  const toks = str.match(/\s+|[^\s\x00-\x7f]|[\x21-\x7e]+/g) || [];
  const pm = str.match(SEC_PREF), hangEm = pm ? em(pm[0]) : 0;
  let best = null;
  for (let k = 1; k < toks.length; k++) {
    const a = toks.slice(0, k).join('').trim(), b = toks.slice(k).join('').trim();
    if (!a || !b) continue;
    if (/^[、，。；：！？）」』》〉\]\)\.,;:!?]/.test(b) || /[（「『《〈\(\[]$/.test(a)) continue;
    const t0 = toks[k - 1], t1 = toks[k];
    if (!/\s/.test(t0) && !/\s/.test(t1) && /^[\x21-\x7e]+$/.test(t0) && /^[\x21-\x7e]+$/.test(t1)) continue;   // 兩個連續半形字不拆
    const wa = em(a), wb = em(b) + hangEm;
    if (wa > W2 || wb > W2) continue;
    const orphan = em(b) < 2 ? 1 : 0, score = [orphan, Math.max(wa, wb)];
    if (!best || score[0] < best.score[0] || (score[0] === best.score[0] && score[1] < best.score[1] - 1e-9)) best = { lines: [a, b], hangEm, blockEm: Math.max(wa, wb), score };
  }
  return best ? { lines: best.lines, hangEm: best.hangEm, blockEm: best.blockEm } : null;
}
const TITLE_PT = 60, TITLE_MIN = 48, TITLE_WIDTH = 17.08;   // 內容頁標題：60pt 起（約 19 個中文字），最小縮到 48pt（約 24 個中文字）。封面、大綱、章節頁仍是 72pt（COVER_PT、母片）
const LEAD_PT = 48, LEAD_MIN = 40;                          // 重點句：48pt 起（不帶圖示約 24 字、帶圖示約 21 字），最小縮到 40pt（約 29／25 字）。v10.1.1：原本 56pt 與標題 60pt 太接近，審稿者看成兩個並列標題
const NOTE_MIN = 200, NOTE_MAX = 300;                        // 內容頁講者備忘稿字數（不含空白）
let VIOLATIONS = [];
const ALLOW_WARN = () => (ENV('ALLOW_VIOLATIONS') || ENV('ALLOW_WARNINGS')) === '1';
function violate(msg) { VIOLATIONS.push(msg); console.error((ALLOW_WARN() ? '⚠ [ppt4g 必修・已放行] ' : '✖ [ppt4g 必修] ') + msg); }
let DIAGRAMS = [];
function noteDiagram(kind, o) {
  const pg = pageNo(), snap = { kind, page: pg };
  if (o && typeof o === 'object') { snap.variant = o.variant; snap.dir = o.dir; if (Array.isArray(o.steps)) snap.steps = o.steps; }   // 只留決定「實際生效變體」需要的欄位
  if (!DIAGRAMS.some((d) => d.kind === kind && d.page === pg)) DIAGRAMS.push(snap);
}
// ---------- v10.8.0 選型關卡（共用）：make.js 的規格檔路線與直接呼叫 D.* 的路線都走這裡 ----------
// 規格檔路線在建置前用規格內容檢查（pickCheckPage／pickCheckDeck）；直接呼叫 D.* 的路線在 V.page 的選項寫 pick／firstOk／variantOk，存檔前檢查（checkPicks）。
const PICK_GROUPS = require('./diagram_shapes.json')['選型群組'] || {}, PICK_NAMES = Object.keys(PICK_GROUPS);
const KIND_GROUP = {}; PICK_NAMES.forEach((g) => PICK_GROUPS[g]['候選'].forEach((c) => { KIND_GROUP[c.kind] = g; }));
let DECK_TITLE = '', PAGE_PICKS = {};
const pickSeed = (title) => [...String(title || '')].reduce((t, ch) => (t * 31 + ch.codePointAt(0)) % 9973, 7);
// 本份建議順序（第一個＝位置偏誤提醒的「第一個」）：群組候選順序沒有意義，起點依簡報標題輪替
const pickOrder = (g, title) => { const c = PICK_GROUPS[g]['候選'].map((x) => x.kind), r = (pickSeed(title) + PICK_NAMES.indexOf(g)) % c.length; return c.slice(r).concat(c.slice(0, r)); };
// 有變體的圖解類型：取實際生效的變體（沒寫＝預設值；process 的 auto 依步數決定）；b 是區塊或呼叫選項加上 kind
const effVariant = (b) => ({
  process: () => (b.variant && b.variant !== 'auto' ? b.variant : (((b.steps || []).length) <= 3 ? 'cards' : ((b.steps || []).length) <= 5 ? 'chevron' : 'snake')),
  tree: () => b.dir || 'v', pyramid: () => b.variant || 'pyramid', kpi: () => b.variant || 'grid', timelineV: () => b.variant || 'zigzag', share: () => b.variant || 'donut',
}[b.kind] || (() => null))();
const pickOk = (t) => typeof t === 'string' && [...t.trim()].length >= 10;
const pickGroupOf = (dg, pk) => { const g = pk && PICK_GROUPS[pk.group] ? pk.group : null; return { g, mine: (g && dg.find((b) => KIND_GROUP[b.kind] === g)) || null }; };
// v10.34：選圖「理由」類的檢查只提醒、不擋（填什麼都能過，擋了只逼出湊字數的理由）：訊息以 SOFT 開頭，呼叫端用 pickSplit 分流。
// 程式能客觀判斷的（缺 pick、群組不對、變體重複、種類不足）仍是必修
const SOFT = '〔提醒〕';
const pickSplit = (msgs) => ({ hard: msgs.filter((m) => !m.startsWith(SOFT)), soft: msgs.filter((m) => m.startsWith(SOFT)).map((m) => m.slice(SOFT.length)) });
let PICK_QUIET = false;   // make.js 已經印過提醒時設為 true，存檔時不再重複印
const pickQuiet = () => { PICK_QUIET = true; };
// 單頁：dg＝這頁的圖解（kind 在選型群組內者），pk＝這頁的 pick；回傳訊息陣列（空＝通過）
function pickCheckPage(dg, pk) {
  const out = [], hint = '（見 SKILL.md「圖解速選」；先找問題群組，再比同組候選的適合條件）';
  if (!pk || typeof pk !== 'object' || Array.isArray(pk)) { out.push(`缺 pick：每個圖解頁都要寫 pick: { "group": "問題群組名稱", "why": "為什麼選這個、不選同組哪個" }${hint}`); return out; }
  Object.keys(pk).forEach((k) => { if (!['group', 'why'].includes(k)) out.push(`pick 不認得的欄位「${k}」（只有 group、why）`); });
  const g = PICK_GROUPS[pk.group], why = typeof pk.why === 'string' ? pk.why.trim() : '';
  if (!g) { out.push(`pick.group「${pk.group}」不是問題群組（可用：${PICK_NAMES.join('、')}）${hint}`); return out; }
  const mine = dg.filter((b) => KIND_GROUP[b.kind] === pk.group);
  if (!mine.length) out.push(`pick.group「${pk.group}」裡沒有這頁用的圖解類型（${dg.map((b) => b.kind).join('、')} 屬於「${dg.map((b) => KIND_GROUP[b.kind]).join('、')}」）；group 要改成實際用的類型所屬的群組`);
  const others = g['候選'].map((c) => c.kind).filter((k) => !mine.some((b) => b.kind === k));
  if ([...why].length < 10) out.push(`${SOFT}pick.why 至少 10 字：寫為什麼選${mine.map((b) => b.kind).join('、') || '這個'}${others.length ? '、為什麼不選' + others.join('、') + '其中之一' : ''}`);
  else if (mine.length && others.length && !others.some((k) => new RegExp('(^|[^A-Za-z])' + k + '([^A-Za-z]|$)').test(why))) out.push(`${SOFT}pick.why 要提到同組另一個候選的 kind（${others.join('、')}），寫為什麼不選它；目前只寫了選這個的理由`);
  return out;
}
// 整份：pgs＝[{ no, dg, pick, firstOk, variantOk }]（只含有圖解的頁；no＝頁碼）。會在每個元素上補 g（pick.group）與 mine（這頁選用的圖解），回傳訊息陣列
function pickCheckDeck(pgs, title) {
  const out = [];
  pgs.forEach((p) => { const r = pickGroupOf(p.dg, p.pick); p.g = r.g; p.mine = r.mine; });
  pgs.forEach((p) => {
    if (p.firstOk !== undefined && !pickOk(p.firstOk)) out.push(`${SOFT}第 ${p.no} 頁 firstOk 至少 10 字，說明為什麼只有它適合`);
    if (p.variantOk !== undefined && !pickOk(p.variantOk)) out.push(`第 ${p.no} 頁 variantOk 至少 10 字，說明為什麼不換變體`);
  });
  const elig = pgs.filter((p) => p.mine && PICK_GROUPS[p.g]['候選'].length >= 2);
  if (elig.length >= 4) {
    const firsts = elig.filter((p) => p.mine.kind === pickOrder(p.g, title)[0]), allowed = Math.floor(elig.length / 2), bare = firsts.filter((p) => !pickOk(p.firstOk));
    if (firsts.length > allowed && bare.length) out.push(`${SOFT}位置偏誤：${elig.length} 個圖解頁（群組有 2 個以上候選）中有 ${firsts.length} 頁選到「本份建議順序第一個」（${firsts.map((p) => `第 ${p.no} 頁 ${p.mine.kind}`).join('、')}），建議不超過 ${allowed} 頁；請對照同組其他候選的適合條件，改選更適配的類型，或在確實只有它適合的頁寫 firstOk（≥10 字說明理由）。建議順序見 --check 輸出`);
  }
  const byKind = {}; pgs.forEach((p) => p.dg.forEach((b) => { const v = effVariant(b); if (v !== null) (byKind[b.kind] = byKind[b.kind] || []).push({ p, v }); }));
  Object.entries(byKind).forEach(([k, arr]) => { const seen = {};
    arr.forEach(({ p, v }) => { if (seen[v] && !pickOk(p.variantOk)) out.push(`第 ${seen[v]} 頁與第 ${p.no} 頁都用「${k}」的同一個變體「${v}」；第二次要換變體（可用的變體：node make.js --block=${k}），或在後一頁寫 variantOk（≥10 字）說明理由`); else if (!seen[v]) seen[v] = p.no; }); });
  return out;
}
// 直接呼叫 D.* 的路線：存檔前依 V.page 記下的 pick 檢查（沒有 pick 的圖解頁合併成一條訊息，避免範例型錄一次噴幾十行）
function checkPicks() {
  const byPage = {}; DIAGRAMS.forEach((d) => { (byPage[d.page] = byPage[d.page] || []).push(d); });
  const pgs = [], missing = [];
  Object.keys(byPage).map(Number).sort((a, b) => a - b).forEach((no) => {
    const dg = byPage[no].filter((d) => KIND_GROUP[d.kind]); if (!dg.length) return;
    const pp = PAGE_PICKS[no] || {}, r = pickSplit(pickCheckPage(dg, pp.pick)), at = `第 ${no} 頁${pp.title ? '「' + pp.title + '」' : ''}：`;
    if (r.hard.length && /^缺 pick/.test(r.hard[0])) missing.push(no); else r.hard.forEach((m) => violate(at + m));
    if (!PICK_QUIET) r.soft.forEach((m) => console.warn('⚠ 圖解選型（只提醒）：' + at + m));
    pgs.push({ no, dg, pick: pp.pick, firstOk: pp.firstOk, variantOk: pp.variantOk });
  });
  if (missing.length) violate(`缺 pick：第 ${missing.slice(0, 12).join('、')} 頁${missing.length > 12 ? `等共 ${missing.length} 頁` : ''}有圖解卻沒有 pick；每個圖解頁都要在 V.page 的選項寫 pick: { group: '問題群組名稱', why: '為什麼選這個、不選同組哪個' }（見 SKILL.md「圖解速選」；先找問題群組，再比同組候選的適合條件）`);
  { const r = pickSplit(pickCheckDeck(pgs, DECK_TITLE)); r.hard.forEach((m) => violate('圖解選型：' + m)); if (!PICK_QUIET) r.soft.forEach((m) => console.warn('⚠ 圖解選型（只提醒）：' + m)); }
  Object.keys(PAGE_PICKS).map(Number).forEach((no) => { const pp = PAGE_PICKS[no]; if ((pp.pick !== undefined || pp.firstOk !== undefined || pp.variantOk !== undefined) && !pgs.some((p) => p.no === no)) violate(`第 ${no} 頁「${pp.title || ''}」：pick／firstOk／variantOk 只用在圖解頁；這頁沒有圖解，請刪掉`); });
}
// 圖解多樣性關卡：同一圖解類型最多 2 頁；圖解頁 3 頁以上至少 3 種、6 頁以上至少 4 種、9 頁以上至少 5 種（v10.7.0）；變體輪替與 pick 在 make.js
function checkDiagramVariety() {
  const byKind = {}; DIAGRAMS.forEach((d) => { (byKind[d.kind] = byKind[d.kind] || []).push(d.page); });
  Object.entries(byKind).forEach(([k, pgs]) => { if (pgs.length > 2) violate(`圖解類型「${k}」用了 ${pgs.length} 次（第 ${pgs.join('、')} 頁），同一圖解類型最多 2 次；請對照 SKILL.md「圖解速選」，換成其他能回答該頁問題的圖解類型`); });
  const pages = new Set(DIAGRAMS.map((d) => d.page)).size, kinds = Object.keys(byKind).length;
  const need = pages >= 9 ? 5 : pages >= 6 ? 4 : pages >= 3 ? 3 : 0;   // v10.7.0：3 頁以上至少 3 種、6 頁以上至少 4 種、9 頁以上至少 5 種
  if (need && kinds < need) violate(`圖解頁有 ${pages} 頁卻只用了 ${kinds} 種圖解類型（${Object.keys(byKind).join('、')}），至少要 ${need} 種；請對照 SKILL.md「圖解速選」的問題群組挑選`);  checkPicks();   // v10.8.0：選型（pick）、位置偏誤、變體輪替
}
const pageNo = () => (P && P.slides ? P.slides.length : 0);
function useMaster(name) { if (!DEFINED[name]) { P.defineSlideMaster(MASTERS[name]); DEFINED[name] = true; } return name; }

// v3 分類色：色相貼近紫色背景；紫色仍是主色，其餘依「語意」使用（成效=result、成本或重點=cost、風險=risk、方法=method）。
// main：圖示圓圈／數字／實色底；tint：淡底；dk：實色卡上的圖示圓圈；
// ink：實色底上的字色（省略＝白字）；circle：淡底卡上的圖示圓圈色（省略＝main）；num：淡底數字卡的數字色（省略＝main）。
const ACC = {
  core:     { main: '9C3D99', tint: 'F3E9EF', dk: '452772' },
  contrast: { main: 'D05CA8', tint: 'FBE6F2', dk: '9E3A7F' },
  method:   { main: '6C4FD0', tint: 'EAE6FA', dk: '4A34A6' },
  result:   { main: '139A86', tint: 'DDF3EE', dk: '0C6B5D' },
  cost:     { main: '84663C', tint: 'F7E9D6', dk: '402C0C' },   // 成本、投入、耗用（配角；原本的亮黃讓位給 highlight）
  neutral:  { main: 'C8BFD2', tint: 'F3F0F6', dk: '6B6275', circle: '6B6275', num: '6B6275', ink: '2B2233' },   // 配角、次要說明、補充資訊、不重要的節點（主色＝V.NEUTRAL）
  primary:  { main: '452772', tint: 'EDE7F4', dk: '2B2233' },   // 本頁唯一主角（深紫）；與 core（中紫、核心概念、預設）不同，一頁只放一個實色
  risk:     { main: 'E05A7A', tint: 'FCE6EC', dk: 'A8325A' },
  highlight:{ main: 'E9A034', tint: 'FFE7CB', dk: '6B4300', ink: '1F1F1F' },   // 本頁主角：圖表、圖解、數字卡裡「最該被看見的那一個」；一頁只有一個
};
const accOf = (k) => { if (!k) return null; if (!ACC[k]) throw new Error('[ppt4g] 未知分類色：' + k + '（可用：' + Object.keys(ACC).join('、') + '）'); return ACC[k]; };
let NEUTRAL = 'C8BFD2'; // 圖表基線／對照用的中性灰（隨配色主題，見 applyPalette）

// ---------- 配色主題（meta.theme）：八個配色主題，色票放在 themes.json ----------
// 程式裡原本寫死的紫色色碼一律經 R()（舊色碼 → 目前配色主題的對應色）取色；沒有明確對應的紫系衍生色（淡色、陰影色）以「換色相、保留明度」轉換。
const THEMES = require('./themes.json');
const THEME_NAMES = Object.keys(THEMES);
// DEFAULT_THEME＝模組載入時的預設色票（程式內的舊色碼以葡萄紫為基準換色，所以載入時先套葡萄紫）。實際建置時沒指定 meta.theme：背景圖資料夾是空的用石墨灰，有圖檔就依圖的色相挑（見 themeFromBg）。
const BG_ART_HUE = 290;
const DEFAULT_THEME = THEME_NAMES.filter(n => THEMES[n].roles.core && THEMES[n].hue != null && n !== '石墨灰')
  .map(n => [n, Math.abs(((THEMES[n].hue - BG_ART_HUE + 540) % 360) - 180)]).sort((a, b) => a[1] - b[1])[0][0];
const _s2l = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const _l2s = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
function hex2lch(h) {
  const [r, g, b] = [0, 2, 4].map((i) => _s2l(parseInt(h.substr(i, 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.0883024619 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(A, B), (Math.atan2(B, A) * 180 / Math.PI + 360) % 360];
}
function lch2hex(L, C, H) {
  for (let k = 1; k >= 0; k -= 0.05) {
    const a = C * k * Math.cos(H * Math.PI / 180), b = C * k * Math.sin(H * Math.PI / 180);
    const l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3), m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3), s = Math.pow(L - 0.0894841775 * a - 1.291485548 * b, 3);
    const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
    if (rgb.every((x) => x >= -0.0005 && x <= 1.0005)) return rgb.map((x) => Math.round(Math.min(1, Math.max(0, _l2s(Math.min(1, Math.max(0, x))))) * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
  }
  return R('FFFFFF');
}
const LEGACY_CORE_H = hex2lch('9C3D99')[2], LEGACY_CORE_C = hex2lch('9C3D99')[1];
// 舊色碼（原紫色色盤）→ 配色主題內的位置
const LEGACY_MAP = {
  'FFFFFF': () => 'FFFFFF',   // 純白不換色相：換算誤差會讓它變成帶色的白（湖水藍為 FAFEFF），混色後就不在色盤裡
  '452772': (t) => t.roles.primary.main, '2B2233': (t) => t.base.text, '6B6275': (t) => t.base.caption, '6B6177': (t) => t.base.caption,
  'D9D3DE': (t) => t.base.border, '9C3D99': (t) => t.roles.core.main, 'D05CA8': (t) => t.roles.contrast.main, 'F3E9EF': (t) => t.base.card,
  'D79BC6': (t) => t.base.tableHead, 'C8BFD2': (t) => t.roles.neutral.main, 'FFC857': (t) => t.roles.highlight.main, 'FFF4D6': (t) => t.roles.highlight.tint,   // v10.0.1：插圖的金色點綴、便利貼、燈號黃燈是「亮色」，跟著 highlight；cost 在 v10 已改成低彩度沙色
  '139A86': (t) => t.roles.result.main, '1FA88F': (t) => t.roles.result.main, '0C6B5D': (t) => t.roles.result.dk, 'DDF3EE': (t) => t.roles.result.tint,
  'E05A7A': (t) => t.roles.risk.main, 'FCE6EC': (t) => t.roles.risk.tint, 'A8325A': (t) => t.roles.risk.dk, 'FBE6F2': (t) => t.roles.contrast.tint,
  '9E3A7F': (t) => t.roles.contrast.dk, 'F3F0F6': (t) => t.roles.neutral.tint, 'EDE7F4': (t) => t.roles.primary.tint, 'EAE6FA': (t) => t.roles.method.tint,
  '6C4FD0': (t) => t.roles.method.main, '4A5BD0': (t) => t.roles.method.main, '4A34A6': (t) => t.roles.method.dk,
};
let PAL = null; const _rc = {};
function R(hex) {
  const k = String(hex).toUpperCase(); if (!PAL) return k;
  const ck = PAL.__name + k; if (_rc[ck]) return _rc[ck];
  let out;
  if (LEGACY_MAP[k]) out = LEGACY_MAP[k](PAL);
  else {
    const [L, C, H] = hex2lch(k);
    out = (C < 0.01 || !/^[0-9A-F]{6}$/.test(k)) ? k : lch2hex(L, C * (PAL.coreC / LEGACY_CORE_C), (PAL.hue + (H - LEGACY_CORE_H) + 360) % 360);   // 換色相、保留明度；灰階配色主題 coreC＝0 → 全部變灰
  }
  return (_rc[ck] = out);
}
function applyPalette(name) {
  if (!THEMES[name]) throw new Error('[ppt4g] 未知配色主題：' + name + '（可用：' + THEME_NAMES.join('、') + '）');
  const t = THEMES[name]; t.__name = name; t.coreC = hex2lch(t.roles.core.main)[1]; PAL = t;
  for (const r of Object.keys(t.roles)) ACC[r] = Object.assign({}, t.roles[r]);
  GRAY = t.base.caption; NEUTRAL = t.roles.neutral.main;
  Object.assign(THEME.colors, { dk1: t.base.text, dk2: t.roles.primary.main, lt2: t.base.card, accent1: t.roles.primary.main, accent2: t.roles.core.main, accent3: t.roles.contrast.main, accent4: t.base.tableHead, accent5: t.roles.result.main, accent6: t.roles.method.main, hlink: t.roles.core.main, folHlink: t.roles.primary.main });
}

// ---------- 背景圖：載入時依資料夾內容即時判斷（每次建置都重新檢查，不快取） ----------
// 使用者的圖放 assets/my_bg16b9（16:9）、assets/my_bg4b3（4:3）；內附的預設圖在 assets/bg16b9、assets/bg4b3。兩種比例各自判斷，見 chooseBg：
//   使用者的資料夾有圖檔 → 只用使用者的圖，不和預設圖混用；沒有 → 用預設圖；兩個都沒有圖檔（jpg／jpeg／png）→ 每一頁純白底；
//   資料夾有圖檔 → 用那些圖當背景。檔名對應頁面：cover（封面）、outline（大綱）、section（章節）、content（內容頁）、closing（結尾），副檔名 jpg／jpeg／png、大小寫不拘；
//     缺其中某個名字 → 該類頁面沿用 content 的圖，連 content 也沒有就純白底；
//     一張都不叫這五個名字 → 取檔名排序第一張，所有頁面共用。
// 沒指定配色主題：圖檔原樣使用（主題由圖的色相決定）；使用者明確指定主題：背景圖依主題轉色（見 recolorBg）。文字與圖形的顏色一律跟配色主題走，背景圖請用夠淺的圖，深色字才讀得清楚。
const BG_ROLES = ['cover', 'outline', 'section', 'content', 'closing'];
const BG_EXT = /\.(jpe?g|png)$/i;
function scanBg(dir) {
  const fs = require('fs');
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => !f.startsWith('.') && BG_EXT.test(f) && fs.statSync(dir + f).isFile()).sort(); } catch (e) { files = []; }
  let ignored = [];
  try { ignored = fs.readdirSync(dir).filter((f) => !f.startsWith('.') && !BG_EXT.test(f) && /\.(webp|gif|bmp|tiff?|svg|heic|avif)$/i.test(f)).sort(); } catch (e) { ignored = []; }
  const named = {};
  for (const f of files) { const r = f.replace(BG_EXT, '').toLowerCase(); if (BG_ROLES.includes(r) && !named[r]) named[r] = f; }
  const fallback = Object.keys(named).length ? named.content : files[0];
  const pick = {}; BG_ROLES.forEach((r) => { pick[r] = named[r] || fallback || null; });
  return { dir, files, ignored, pick };
}
// 這個比例要用哪個資料夾的圖。note＝要提醒使用者「放了圖卻沒用到」的情況
function chooseBg(aspect) {
  const mine = scanBg(MY_BG_DIRS[aspect] || MY_BG_DIRS['16:9']);
  if (mine.files.length) return { ...mine, mine: true };
  const bg = scanBg(BG_DIRS[aspect] || BG_DIRS['16:9']), rel = (d) => path.relative(ROOT, d);
  const other = aspect === '4:3' ? '16:9' : '4:3', then = bg.files.length ? '改用預設背景圖' : '改用純白底';
  if (mine.ignored.length) bg.note = `${rel(mine.dir)} 裡的 ${mine.ignored.join('、')} 格式不支援（只支援 jpg、jpeg、png，請先轉檔），這次${then}。`;
  else if (scanBg(MY_BG_DIRS[other]).files.length) bg.note = `使用者只準備了 ${other} 的背景圖，${rel(mine.dir)} 沒有圖檔，這次${then}；要用自己的圖，請把 ${aspect} 的圖放進去。`;
  return bg;
}
function bgNote(msg) { console.warn('⚠ [ppt4g 提醒] ' + msg); }
// 建置前檢查背景圖：不支援的格式被略過、圖檔讀不出來、圖的長寬比與頁面差太多（PowerPoint 會把圖拉伸成整頁，變形）。只提醒、不擋建置。
function checkBg(bg, aspect) {
  if (bg.ignored.length) bgNote(`${path.relative(ROOT, bg.dir)} 有 ${bg.ignored.length} 個檔案格式不支援、已略過：${bg.ignored.join('、')}（只支援 jpg、jpeg、png，請先轉檔）。`);
  const used = [...new Set(Object.values(bg.pick).filter(Boolean))];
  if (!used.length) return;
  const py = "import sys,json\nfrom PIL import Image\nr={}\nfor p in sys.argv[1:]:\n    try:\n        r[p.split('/')[-1]]=list(Image.open(p).size)\n    except Exception:\n        r[p.split('/')[-1]]=None\nprint(json.dumps(r))\n";
  let sizes;
  try { sizes = JSON.parse(require('child_process').execFileSync('python3', ['-I', '-c', py].concat(used.map((f) => bg.dir + f)), { stdio: ['ignore', 'pipe', 'ignore'] }).toString()); }
  catch (e) { bgNote('無法檢查背景圖（python3 或 Pillow 不可用）：圖照用，但不檢查比例，也無法依圖的色相挑配色主題（會用石墨灰）。'); return; }
  const want = 20 / PAGE_H[aspect];
  for (const f of used) {
    const z = sizes[f];
    if (!z) bgNote(`背景圖 ${f} 讀不出來（檔案毀損或不是圖檔），PowerPoint 開啟時可能顯示空白。`);
    else if (Math.abs(z[0] / z[1] / want - 1) > 0.03) bgNote(`背景圖 ${f} 是 ${z[0]}×${z[1]}（比例 ${(z[0] / z[1]).toFixed(2)}），${aspect} 頁面是 ${want.toFixed(2)}，會被拉伸變形；請改用 ${aspect} 的圖。`);
  }
}
// 使用者自己的背景圖有沒有擋到文字：叫出技能時就該用 scripts/check_bg.py 檢查並請使用者選擇；這裡只補前面漏掉的，處理過的圖不再提醒，也不擋建置。
function checkBgOverlap(bg, aspect) {
  if (!bg.mine) return;
  try {
    const out = require('child_process').execFileSync('python3', [path.join(ROOT, 'scripts', 'check_bg.py'), '--build', '--aspect=' + aspect], { stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, PYTHONIOENCODING: 'utf-8' } }).toString().trim();
    if (out) bgNote(out);
  } catch (e) { bgNote('無法檢查背景圖有沒有擋到文字，請在縮圖總表確認字看得清楚。'); }
}
// 使用者調整過的文字位置（bg_layout.json，由 check_bg.py 寫入）：只有自己的背景圖、指紋又相符才用；先看工作目錄，再看圖片資料夾。
// { dx, dy } 是整組位移（吋）；封面另有 w（文字寬），大綱另有 w（項目文字寬）與 flip（插圖換到左邊）；內容頁只移備忘稿小字，另有 w（小字寬），往上移多少內容區就矮多少。數值不合理就當作沒調整。算法要和 check_bg.py 的 boxes() 一致。
function readBgLayout(bg, aspect) {
  const fs = require('fs'), out = {}; BG_CLOSING = ''; if (!bg.mine) return out;
  const pagesOf = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')).pages || {}; } catch (e) { return {}; } };
  const recs = [pagesOf(path.join(process.cwd(), `bg_layout_${aspect === '4:3' ? '4b3' : '16b9'}.json`)), pagesOf(bg.dir + 'bg_layout.json')];
  for (const role of ['cover', 'outline', 'section', 'content', 'closing']) {
    if (!bg.pick[role]) continue;
    let sha; try { sha = require('crypto').createHash('sha256').update(fs.readFileSync(bg.dir + bg.pick[role])).digest('hex'); } catch (e) { continue; }
    const hit = recs.map((r) => r[role]).find((r) => r && r.sha256 === sha && ['clear', 'keep', 'layout'].includes(r.choice)), l = hit && hit.choice === 'layout' && hit.layout;
    if (role === 'closing' && hit && ['noqa', 'blank'].includes(hit.closing)) BG_CLOSING = hit.closing;
    const num = (v, lo, hi) => typeof v === 'number' && v >= lo && v <= hi;
    if (l && num(l.dx, -9, 9) && num(l.dy, -9, 9) && (role !== 'outline' || num(l.w, 6, 8.8)) && (role !== 'cover' || num(l.w, 8.25, 10.25)) && (role !== 'content' || (num(l.dx, 0, 1.5) && num(l.dy, -1, 0) && num(l.w, 14.5, 15.6) && l.dx + l.w <= 16))) out[role] = { dx: l.dx, dy: l.dy, w: l.w, flip: l.flip === true };
  }
  return out;
}
let BG_MOVE = {};   // create() 依紀錄設定
let BG_CLOSING = '';   // 使用者替結尾圖選過：noqa＝不印問與答、blank＝完全不印字（圖上已經有感謝語）；規格檔仍寫了問與答也不印，只提醒
const moveOf = (role) => BG_MOVE[role] || { dx: 0, dy: 0 };
// 背景圖的色相（沒指定配色主題時用來挑主題；指定主題時用來決定要轉多少）：取背景圖裡「有色彩的像素」（OKLCH 彩度 0.025 以上，淡色底也算）的平均色相，
// 選色相最接近的配色主題（themes.json 的 hue 同為標準 OKLCH）。背景圖幾乎沒有色彩（白、灰、黑白，有色彩的像素不到 3%）就是「無色彩」。
// 色相在 Python（PIL）裡算，避免與 hex2lch 的近似混在一起。回傳 { colored, hue, nearest }；讀不出來回傳 null。
const OKLAB_PY = [
  'import sys,json,math', 'from PIL import Image', 'lin=lambda c:c/12.92 if c<=0.04045 else ((c+0.055)/1.055)**2.4',
  'tot=0;n=0;x=0.0;y=0.0',
  'for p in sys.argv[1:]:', '    try:', "        im=Image.open(p).convert('RGB'); im.thumbnail((48,48))", '    except Exception:', '        continue',
  '    for r,g,b in im.getdata():', '        tot+=1; r,g,b=lin(r/255),lin(g/255),lin(b/255)',
  '        l=(0.4122214708*r+0.5363325363*g+0.0514459929*b)**(1/3); m=(0.2119034982*r+0.6806995451*g+0.1073969566*b)**(1/3); s=(0.0883024619*r+0.2817188376*g+0.6299787005*b)**(1/3)',
  '        A=1.9779984951*l-2.428592205*m+0.4505937099*s; B=0.0259040371*l+0.7827717662*m-0.808675766*s; c=math.hypot(A,B)',
  '        if c>=0.025: n+=1; x+=A; y+=B',
  "print(json.dumps({'tot':tot,'n':n,'hue':math.degrees(math.atan2(y,x))%360}))",
].join('\n');
function bgHue(bg) {
  try {
    const files = [...new Set(Object.values(bg.pick).filter(Boolean))].map((f) => bg.dir + f);
    const r = JSON.parse(require('child_process').execFileSync('python3', ['-I', '-c', OKLAB_PY].concat(files), { stdio: ['ignore', 'pipe', 'ignore'] }).toString());
    if (!r.tot || r.n / r.tot < 0.03) return { colored: false, hue: null, nearest: '石墨灰' };
    const nearest = THEME_NAMES.filter((n) => n !== '石墨灰' && THEMES[n].hue != null)
      .map((n) => [n, Math.abs(((THEMES[n].hue - r.hue + 540) % 360) - 180)]).sort((a, c) => a[1] - c[1])[0][0];
    return { colored: true, hue: r.hue, nearest };
  } catch (e) { return null; }
}
// v10.25：沒指定 meta.theme 時會用哪個主題（與 create() 同一套規則）；規劃第一段的配色預設值用 node make.js --default-theme 查，不要用猜的
function defaultTheme(aspect = '16:9') { const bg = chooseBg(aspect); return bg.files.length ? themeFromBg(bg) : '石墨灰'; }
function themeFromBg(bg) {
  const h = bgHue(bg);
  if (!h) { bgNote('讀不出背景圖的色相（Pillow 不可用或圖檔毀損），配色主題退回石墨灰；要別的主題請用 meta.theme 指定。'); return '石墨灰'; }
  return h.nearest;
}
// 使用者明確指定配色主題、資料夾又有背景圖時：把背景圖轉成該主題的色相（OKLab 平面上旋轉 a、b，亮度不動，所以文字對比不變）。
//   - 指定的主題就是從圖偵測到的主題 → 不轉；背景圖幾乎沒有色彩（算不出色相）→ 維持原圖；
//   - 指定石墨灰、圖有色彩 → 去飽和成灰（石墨灰沒有真正的色相，旋轉會很怪）；
//   - 轉色後的圖寫在暫存資料夾（程式結束時刪除），資料夾裡的原圖不動；需要 Pillow 與 numpy，缺任何一個就維持原圖並提醒。
// 回傳 { 原檔名: 轉色後的完整路徑 }（沒有要轉的就是空物件）與一行說明。
const RECOLOR_PY = [
  'import sys,json,math,os', 'import numpy as np', 'from PIL import Image',
  'out,mode,val=sys.argv[1],sys.argv[2],float(sys.argv[3]); files=sys.argv[4:]',
  'def lin(c): return np.where(c<=0.04045,c/12.92,((c+0.055)/1.055)**2.4)',
  'def gam(c): c=np.clip(c,0,1); return np.where(c<=0.0031308,c*12.92,1.055*np.power(c,1/2.4)-0.055)',
  'M1=np.array([[0.4122214708,0.5363325363,0.0514459929],[0.2119034982,0.6806995451,0.1073969566],[0.0883024619,0.2817188376,0.6299787005]])',
  'M2=np.array([[0.2104542553,0.7936177850,-0.0040720468],[1.9779984951,-2.4285922050,0.4505937099],[0.0259040371,0.7827717662,-0.8086757660]])',
  'I2=np.linalg.inv(M2); I1=np.linalg.inv(M1)',
  'res={}',
  'for p in files:',
  "    im=Image.open(p); fmt='PNG' if p.lower().endswith('.png') else 'JPEG'",
  "    a=np.asarray(im.convert('RGB'),dtype=np.float64)/255.0",
  '    lab=(lin(a)@M1.T)**(1/3)@M2.T',
  "    if mode=='gray': lab[...,1]=0; lab[...,2]=0",
  '    else:',
  '        d=math.radians(val); c,s=math.cos(d),math.sin(d); A=lab[...,1].copy(); B=lab[...,2].copy()',
  '        lab[...,1]=A*c-B*s; lab[...,2]=A*s+B*c',
  '    rgb=gam(((lab@I2.T)**3)@I1.T)',
  '    o=os.path.join(out,os.path.basename(p)); u=(rgb*255+0.5).astype(np.uint8)',
  "    Image.fromarray(u,'RGB').save(o,fmt,**({'quality':95,'subsampling':0} if fmt=='JPEG' else {})); res[os.path.basename(p)]=o",
  'print(json.dumps(res))',
].join('\n');
function recolorBg(bg, theme) {
  const none = { map: {}, note: '' };
  if (!bg.files.length) return none;
  const h = bgHue(bg);
  if (!h) { bgNote('讀不出背景圖的色相（Pillow 不可用或圖檔毀損），背景圖維持原樣、不依主題轉色。'); return none; }
  if (!h.colored) return { map: {}, note: '；背景圖幾乎沒有色彩，維持原圖（不依主題轉色）' };
  if (h.nearest === theme) return { map: {}, note: '；背景圖色系已是此主題，不轉色' };
  const fs = require('fs'), os = require('os');
  const gray = theme === '石墨灰';
  const delta = gray ? 0 : (((THEMES[theme].hue - h.hue + 540) % 360) - 180);
  try {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ppt4g_bg_'));
    process.on('exit', () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* 忽略 */ } });
    const files = [...new Set(Object.values(bg.pick).filter(Boolean))].map((f) => bg.dir + f);
    const map = JSON.parse(require('child_process').execFileSync('python3', ['-I', '-c', RECOLOR_PY, dir, gray ? 'gray' : 'rot', String(delta)].concat(files), { stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 24 }).toString());
    return { map, note: gray ? '；背景圖去飽和成灰（依主題轉色）' : `；背景圖色相 ${Math.round(h.hue)}° → ${Math.round(THEMES[theme].hue)}°（依主題轉色）` };
  } catch (e) { bgNote('背景圖轉色失敗（需要 Pillow 與 numpy），背景圖維持原樣。'); return none; }
}
function create({ title = '', author = '', sections = [], effects = true, animate = false, theme, aspect = '16:9', notesOnSlide = true } = {}) {
  if (ENV('ASPECT')) aspect = ENV('ASPECT');   // 命令列 --aspect 或測試覆寫
  if (!(aspect in PAGE_H)) throw new Error("[ppt4g] aspect 只能是 '16:9'（預設）或 '4:3'");
  // 背景圖：即時判斷資料夾（見上方「背景圖」說明）。使用者的圖優先，沒有就用預設圖，都沒有＝純白底。沒指定配色主題時：純白底用石墨灰，有圖檔就依圖的色相挑最接近的主題。
  const bg = chooseBg(aspect);
  if (bg.note) bgNote(bg.note);
  checkBg(bg, aspect);
  checkBgOverlap(bg, aspect);
  const explicitTheme = !!theme;
  if (!theme) theme = bg.files.length ? themeFromBg(bg) : '石墨灰';
  const recolor = explicitTheme ? recolorBg(bg, theme) : { map: {}, note: '' };   // 只有使用者明確指定主題才轉背景色
  HAS_COVER_ART = !!bg.pick.cover;
  BG_MOVE = readBgLayout(bg, aspect);
  if (notesOnSlide === false) delete BG_MOVE.content;   // 不印小字就不用讓位
  if (Object.keys(BG_MOVE).length) console.log(`[ppt4g] 套用使用者為背景圖調整過的文字位置：${Object.keys(BG_MOVE).map((r) => ({ cover: '封面', outline: '大綱', section: '章節頁', content: '內容頁的備忘稿小字', closing: '結尾頁' })[r]).join('、')}`);
  console.log(`[ppt4g] 背景：${path.relative(ROOT, bg.dir)} ${bg.files.length ? '有 ' + bg.files.length + ' 張圖檔 → 使用' + (bg.mine ? '使用者自己的' : '這些') + '背景圖' : '沒有圖檔 → 純白底'}；配色主題：${theme}${recolor.note}`);
  NOTES_ON_SLIDE = notesOnSlide !== false;
  applyPalette(theme);
  EXTRA = PAGE_H[aspect] - 11.25; DY = EXTRA / 2; TDY = 0; LDY = EXTRA ? 0.4 : 0;
  LAYOUT.bottom = 9.6 + EXTRA; LAYOUT.top = TOP_WITH_LEAD + LDY;
  const om = { w: 8.8, flip: false, ...moveOf('outline') };   // 沒調整＝原位置：文字 x=4.4 寬 8.8、插圖 x=13.68
  OUTLINE_TEXT.w = om.w; OUTLINE_TEXT.x = (om.flip ? 7.87 : 4.4) + om.dx; OUTLINE_ILLUS.x = (om.flip ? 3.75 : 13.68 - (8.8 - om.w)) + om.dx;
  OUTLINE_TEXT.y = 2.98 + DY + om.dy; OUTLINE_ILLUS.y = 3.84 + DY + om.dy;
  OUTLINE_TEXT.h = Math.min(7.25, LAYOUT.bottom - OUTLINE_TEXT.y);   // v10.27：大綱文字框底緣不超過內容區底線（16:9 為 9.6 吋，6.62 吋高），容量估算才不會把文字算進備忘稿保留區（y>9.7）；4:3 仍是 7.25
  LAYOUT.bottom += moveOf('content').dy;   // 備忘稿小字往上移時，內容區跟著變矮（大綱頁沒有小字，不受影響，所以放在大綱之後）
  const bgOf = (role) => (bg.pick[role] ? { path: recolor.map[bg.pick[role]] || (bg.dir + bg.pick[role]) } : { color: 'FFFFFF' });
  NO_EFFECTS = effects === false; ANIMATE = animate;
  VIOLATIONS = []; DIAGRAMS = []; PAGE_PICKS = {}; DECK_TITLE = title;
  P = new pptxgen();
  P.defineLayout({ name: 'W20_' + aspect.replace(':', 'x'), width: 20, height: PAGE_H[aspect] });
  P.layout = 'W20_' + aspect.replace(':', 'x');
  P.title = title; P.author = author;
  P.theme = { headFontFace: FONT, bodyFontFace: FONT };
  C = P.SchemeColor;
  const ph = (x, y, w, h, fs, align = 'left', valign = 'middle') => ({ placeholder: { options: { name: 'title', type: 'title', x, y, w, h, fontSize: fs, bold: true, color: C.text2, align, valign, margin: 0 }, text: '' } });
  // 母片延遲定義：用到哪種頁面才定義（pptxgenjs 會把已定義母片的背景圖嵌入檔案，沒用到的也一樣會佔空間）。
  MASTERS = {
    COVER: { title: 'COVER', background: bgOf('cover'), objects: [ph(COVER_X(), 1.29 + DY + moveOf('cover').dy, COVER_W(), 4.33, 72)] },
    OUTLINE: { title: 'OUTLINE', background: bgOf('outline'), objects: [ph(OUTLINE_TEXT.x - 0.65, 1.05 + om.dy, 10.83, 1.83, 72)] },
    SECTION: { title: 'SECTION', background: bgOf('section'), objects: [ph(4.0 + moveOf('section').dx, 3.7 + DY + moveOf('section').dy, 12.0, 2.4, 72, 'center')] },   // v10.11：框高 1.8→2.4（中心不動 4.9），72pt 兩行放得下
    CONTENT: {
      title: 'CONTENT', background: bgOf('content'), objects: [ph(1.46, TDY, 17.08, TITLE_H, TITLE_PT, 'center')],   // 標題水平置中（版位中心 x=10.00＝頁面正中央）
      slideNumber: { x: 17.2, y: 10.2 + EXTRA, w: 1.8, h: 0.7, fontSize: 28, color: GRAY, align: 'right', fontFace: FONT },
    },
    CLOSING: { title: 'CLOSING', background: bgOf('closing') },
  };
  DEFINED = {};
  sections.forEach((t) => P.addSection({ title: t }));
  return P;
}

// ---------- 基本元件 ----------
function T(s, text, o = {}) {
  s.addText(text, Object.assign({ isTextBox: true, margin: 0, valign: 'top', fontSize: 28, color: C.text1 }, o));
}
const lines = (arr, o = {}) => arr.map((t, i) => ({ text: t, options: Object.assign({ breakLine: i < arr.length - 1 }, o) }));
const bl = (arr) => arr.map((t, i) => ({ text: t, options: { bullet: true, breakLine: i < arr.length - 1 } }));
function box(s, x, y, w, h, fill, name = 'box') {
  s.addShape(P.ShapeType.roundRect, { x, y, w, h, fill: { color: fill }, rectRadius: 0.12, objectName: name });
}
// ---------- 群組標記（可編輯性）：在 fn 內對 s 加的圖形，名稱都加上 @g<編號>| 前綴；存檔後由 scripts/enhance_pptx.py 包成一個群組並移除前綴 ----------
// 卡片、數字卡、橫幅、流程步驟、時間軸項目、每個圖解各是一組：點一下選整組，搬移／縮放／複製一次完成。可重入：已在群組內就沿用外層編號。
let GID = 0;
function grouped(s, fn) {
  if (!s || s.__gid) return fn();
  const id = ++GID, orig = { addShape: s.addShape, addText: s.addText, addImage: s.addImage };
  const pre = (o) => Object.assign({}, o, { objectName: '@g' + id + '|' + ((o && o.objectName) || 'part').replace(/^@g\d+\|/, '') });
  s.__gid = id;
  s.addShape = function (t, o) { return orig.addShape.call(s, t, pre(o)); };
  s.addText = function (t, o) { return orig.addText.call(s, t, pre(o)); };
  s.addImage = function (o) { return orig.addImage.call(s, pre(o)); };
  try { return fn(); } finally { delete s.addShape; delete s.addText; delete s.addImage; delete s.__gid; }
}
function arrow(s, dir, x, y, w = 0.6, h = 0.5, accent) {
  const t = { right: 'rightArrow', down: 'downArrow', updown: 'upDownArrow' }[dir];
  const a = accOf(accent);
  s.addShape(P.ShapeType[t], { x, y, w, h, fill: { color: a ? a.main : C.accent3 }, objectName: 'arrow' });
}

// ---------- 圖示（assets/icons_png.json 的 <名稱>，可用名稱見 icons.txt） ----------
function iconBadge(s, x, y, name, { d = 0.72, dark = false, color, circleName } = {}) {
  const b64 = iconPng(name);
  if (!b64) { console.warn('[ppt4g] 找不到圖示', name); return; }
  grouped(s, () => {
    s.addShape(P.ShapeType.ellipse, { x, y, w: d, h: d, fill: { color: color || (dark ? C.accent3 : C.accent2) }, objectName: circleName || 'icon-circle' });
    const g = d * 0.55;
    s.addImage({ data: 'image/png;base64,' + b64, x: x + (d - g) / 2, y: y + (d - g) / 2, w: g, h: g, altText: name, objectName: '@svg' + name + '|icon-img' });
  });
}

// ---------- 手繪插圖（見 SKILL.md「手繪插圖」；檔案由 SVG 轉出的 PNG） ----------
// 預設放內容區右側（與數字卡同位置）。圖片名稱與 altText 一律以 illus- 開頭，供 check_deck.py 辨識。
// 縮成原來的 70%：3.75 × 3.92 吋，靠右（右緣 18.75）、在內容區（V.LAYOUT.top–bottom）內垂直置中；與 12.4 吋寬的主體相距 1.09 吋。
function illus(s, file, { x = 15.0, y = LAYOUT.top + (LAYOUT.bottom - LAYOUT.top - 3.92) / 2, w = 3.75, h = 3.92, alt = '' } = {}) {
  const fs = require('fs');
  if (!fs.existsSync(file)) { console.warn('[ppt4g] 找不到插圖', file); return; }
  const tag = 'illus-' + (alt || path.basename(file, path.extname(file)));
  s.addImage({ path: file, x, y, w, h, altText: tag, objectName: tag, sizing: { type: 'contain', w, h } });
}

// ---------- 頁面 ----------
const sec =(o) => (o && o.section ? { sectionTitle: o.section } : {});
// 封面標題不可折行：主標、副標各占一行（最多 2 行），每行都要在 10.25 吋內放得下。
// 主標 72pt、副標 56pt，兩行各自縮排：主標最小 60pt（約 11 字）、副標最小 48pt（約 14 字）；再長就是必修錯誤，請改寫成更短的主標／副標，不要折行。
const COVER_PT = 72, COVER_MIN = 60, COVER_SUB_PT = 56, COVER_SUB_MIN = 48;
const COVER_W = () => moveOf('cover').w || 10.25;   // 使用者為自己的背景圖調整過才可能變窄（最窄 8.25 吋）；標題照樣縮字或擋下
let HAS_COVER_ART = true;   // create() 依 bg.pick.cover 設定：有封面背景圖＝文字靠右（圖在左）；沒有＝版位相同、左側留白（v10.32：主標改靠左，與作者對齊）
const COVER_X = () => 9.0 + moveOf('cover').dx;   // 封面一律左圖右文（使用者為自己的背景圖調整過才會移動）；版位寬平常是 10.25 吋
// v10.20：封面不放插圖（使用者決定）；左欄留給封面背景圖（有的話）或留白，文字一律在 x=9.0 起的右欄。
function cover({ title, author, date, sub = [], section } = {}) {
  const s = P.addSlide(Object.assign({ masterName: useMaster('COVER') }, sec({ section })));
  const ls = (Array.isArray(title) ? title : [title]).map(String);
  if (ls.length > 2) violate(`第 ${pageNo()} 頁封面標題有 ${ls.length} 行；封面標題最多 2 行（主標、副標各一行），其餘說明請放進 sub。`);
  const pts = ls.map((t, i) => {
    const [base, min] = i === 0 ? [COVER_PT, COVER_MIN] : [COVER_SUB_PT, COVER_SUB_MIN];
    const p = fitPt(t, COVER_W(), base, min);
    if (p === null) violate(`第 ${pageNo()} 頁封面${i === 0 ? '主標' : '副標'}「${t}」太長（${[...t].length} 字，約 ${em(t).toFixed(1)} em）。封面標題不可折行，${i === 0 ? '主標' : '副標'}每行最多約 ${Math.floor(COVER_W() * 0.97 * 72 / min)} 個中文字（超過 ${Math.floor(COVER_W() * 0.97 * 72 / base)} 字會自動縮到 ${min}–${base - 2}pt），請改寫成更短的${i === 0 ? '主標' : '副標'}，較長的描述放進 sub。`);
    return p || base;
  });
  // 字型大小寫在 run 上（母片的 72pt 會蓋掉段落層級設定）；主標、副標各自一個大小
  s.addText(ls.map((t, i) => ({ text: t, options: { fontSize: pts[i], breakLine: i < ls.length - 1 } })), { placeholder: 'title' });
  const cw = COVER_W();
  if (cw < 10.25) {   // 文字區變窄時，作者、日期、說明小字不縮字，放不下就請使用者改短（沒調整過的版面不受影響）
    const room = (pt) => Math.floor(cw * 0.97 * 72 / pt), tip = '（封面文字區為了避開背景圖變窄了），請改短，或重新調整封面位置。';
    for (const [n, t] of [['作者', author], ['日期', date]]) if (t && wrapLines(String(t), 48, cw) > 1) violate(`第 ${pageNo()} 頁封面${n}「${t}」一行放不下，最多約 ${room(48)} 個中文字${tip}`);
    if (sub.length && sub.reduce((k, t) => k + wrapLines(String(t), 26, cw), 0) > Math.max(2, sub.length)) violate(`第 ${pageNo()} 頁封面說明小字放不下，每行最多約 ${room(26)} 個中文字${tip}`);
  }
  T(s, author || '', { x: COVER_X(), y: 5.38 + DY + moveOf('cover').dy, w: cw, h: 0.88, fontSize: 48, bold: true, color: ACC.core.main, valign: 'middle', align: 'left' });
  T(s, date || '', { x: COVER_X() + 0.02, y: 6.3 + DY + moveOf('cover').dy, w: HAS_COVER_ART ? Math.min(8.39, cw) : 10.25, h: 0.66, fontSize: 48, bold: true, color: GRAY, valign: 'middle', align: 'left' });
  if (sub.length) T(s, lines(sub), { x: COVER_X() + 0.02, y: 7.3 + DY + moveOf('cover').dy, w: cw, h: 1.1, fontSize: 26, color: GRAY, align: 'left' });
  return s;
}
// 大綱頁一定要有「情境插圖」（表現這份簡報所處的場景或要解決的問題；與內容頁插圖不同，不計入張數）。
// o.illus = { file, alt }；沒有就是必修錯誤。插圖固定放右側（x=13.68、寬 3.64 吋），項目文字縮到左側 8.2 吋，字型大小 56pt 起（約 10 字一行）、不夠寬時逐級縮到 44pt（約 13 字）。
const OUTLINE_PT = 56;
const OUTLINE_TEXT = { x: 4.4, w: 8.8, y: 2.98, h: 7.25 },   // y、h 依頁面比例在 create() 重設
      OUTLINE_ILLUS = { x: 13.68, y: 3.84, w: 3.64, h: 3.92 };   // 原 5.2 × 5.6 吋的 70%，在原欄位內置中
function outline(items, { section, illus: il } = {}) {
  const s = P.addSlide(Object.assign({ masterName: useMaster('OUTLINE') }, sec({ section })));
  s.addText('大綱', { placeholder: 'title' });
  // v10.11：56pt 起；單項最多 2 行（英文名稱整段不拆）且總高度放得下，否則逐級縮到 44pt；縮到底仍不行才擋下
  // v10.12：項目各自成段、項目間加段落間距（OUTLINE_GAP），帶序號（「一、」「2.」）的項目折行時第 2 行懸掛縮排到文字對齊（縮排由 fix_pptx.py 寫入）
  const prefOf = (t) => (String(t).match(/^[一二三四五六七八九十0-9]+[、.．]/) || [''])[0];
  const hangOf = (t, p) => (prefOf(t) ? em(prefOf(t)) * p / 72 : 0);
  const rowsAt = (p) => items.map((t) => wrapLines(t, p, OUTLINE_TEXT.w, hangOf(t, p)));
  const hAt = (p, r) => (r.reduce((a, b) => a + b, 0) * Math.round(p * 1.43) + (items.length - 1) * OUTLINE_GAP) / 72;
  const okAt = (p) => { const r = rowsAt(p); return r.every((n) => n <= 2) && hAt(p, r) <= OUTLINE_TEXT.h; };
  let pt = OUTLINE_PT;
  while (pt > 44 && !okAt(pt)) pt -= 2;
  const ls = Math.round(pt * 1.43);
  if (!okAt(pt)) { const r = rowsAt(pt); violate(`第 ${pageNo()} 頁大綱太長（${items.length} 項、各項 ${r.join('／')} 行，${pt}pt 仍放不下）：每項最多 2 行、含項目間距的總高度不超過 ${OUTLINE_TEXT.h.toFixed(2)} 吋；請減少項目或縮短文字（每項約 ${2 * Math.floor(OUTLINE_TEXT.w * 0.97 * 72 / 44)} 個字寬內）。`); }
  T(s, lines(items, { paraSpaceAfter: OUTLINE_GAP }).map((r, i, a) => { if (i === a.length - 1) r.options.paraSpaceAfter = 0; return r; }), { x: OUTLINE_TEXT.x, y: OUTLINE_TEXT.y, w: OUTLINE_TEXT.w, h: OUTLINE_TEXT.h, fontSize: pt, bold: true, color: C.text1, lineSpacing: ls, objectName: 'outline-items' });
  if (!il || !il.file) violate(`第 ${pageNo()} 頁大綱頁缺情境插圖。大綱頁一定要有一張情境插圖（表現這份簡報的場景或要解決的問題，不是裝飾）：照 references/illustrations.md 畫成 SVG，在規格檔 meta 加 "outlineIllus": {"svg": "illus_0_大綱.svg", "alt": "…"}；手寫 build.js 則呼叫 V.outline(items, { illus: { file, alt } })。`);
  else illus(s, il.file, Object.assign({ alt: il.alt || '大綱情境' }, OUTLINE_ILLUS));
  return s;
}
// 章節頁容量（v10.11）：標題版位寬 10 吋、72pt 起，可折成 2 行（英文名稱整段不拆）；超過 2 行逐級縮到 44pt，縮到底仍超過才擋下。
// 副標 48pt、寬 10 吋（約 14 個全形字寬，框高可放 2 行）；標題折行時副標往下推，不壓到標題。標題同時出現在大綱頁。
const SEC_W = 10.0, SEC_W2 = 12.0, SEC_PT = 72, SEC_MIN = 44, OUTLINE_GAP = 12;   // SEC_W：一行與副標的版位寬；SEC_W2（v10.13）：兩行時整塊較寬（靠左、第 2 行縮排）；OUTLINE_GAP：大綱項目間的段落間距（pt，v10.12）
function section(title, desc = '', { section: sc } = {}) {
  let pt = SEC_PT, sp = splitTitle(title, pt, SEC_W, SEC_W2);
  while (pt > SEC_MIN && !sp) { pt -= 2; sp = splitTitle(title, pt, SEC_W, SEC_W2); }   // v10.12：斷點由程式決定，放不下才逐級縮字
  const parts = sp && sp.lines, nl = parts ? parts.length : 3, two = nl === 2;
  if (!parts) violate(`第 ${pageNo() + 1} 頁章節標題太長（約 ${em(title).toFixed(1)} em）：「${title}」。章節頁標題最多 2 行（${SEC_MIN}pt 兩行各約 ${Math.floor(SEC_W2 * 0.97 * 72 / SEC_MIN)} 個全形字寬，第 2 行還要扣掉序號縮排；含英文名稱以 0.6–0.72 估算），這個字串同時會出現在大綱頁，請改短。`);
  if (desc && wrapLines(desc, 48, SEC_W) > 2) violate(`第 ${pageNo() + 1} 頁章節副標太長（約 ${em(desc).toFixed(1)} em）：「${desc}」。48pt 兩行最多約 ${Math.floor(2 * SEC_W * 0.97 * 72 / 48)} 個全形字寬，英文名稱整個不拆、放不下會整個換行，請改短。`);
  else if (desc && wrapLines(desc, 48, SEC_W) > 1) console.error(`⚠ 第 ${pageNo() + 1} 頁章節副標約 ${em(desc).toFixed(1)} em，一行（約 ${Math.floor(SEC_W * 0.97 * 72 / 48)} 個全形字寬）放不下會折成兩行，請確認不會斷在詞中間。`);
  const s = P.addSlide(Object.assign({ masterName: useMaster('SECTION') }, sec({ section: sc })));
  // v10.13：兩行時整塊在頁面正中央、行內靠左；版位左緣（＝整塊左緣，右緣固定 16 吋）與第 2 行縮排由 scripts/fix_pptx.py 補（pptxgenjs 對版位文字忽略 x／w，也只有項目符號才寫縮排）。這裡算 x0 只為了副標對齊，與 fix_pptx 的 _em() 同一套字寬
  const runs = (parts || [title]).map((t, i, a) => ({ text: t, options: Object.assign({ breakLine: i < a.length - 1, align: two ? 'left' : 'center' }, pt < SEC_PT ? { fontSize: pt } : {}) }));   // 母片的 72pt 會蓋掉段落層級設定，縮字寫在 run 上
  const blockIn = two ? sp.blockEm * pt / 72 : 0, x0 = two ? 10 - blockIn / 2 : 0;
  s.addText(runs, { placeholder: 'title' });
  const titleH = Math.min(nl, 2) * 1.2 * pt / 72;
  const descY = nl > 1 ? Math.max(6.0, 4.9 + titleH / 2 + 0.3) : 6.0;   // 一行時位置不變
  const mv = moveOf('section');
  if (desc) T(s, desc, two ? { x: x0 + mv.dx, y: descY + DY + mv.dy, w: 10.0, h: 1.64, fontSize: 48, bold: true, color: C.text1, align: 'left' } : { x: 5.0 + mv.dx, y: descY + DY + mv.dy, w: 10.0, h: 1.64, fontSize: 48, bold: true, color: C.text1, align: 'center' });
  return s;
}
function content(title, { section: sc } = {}) {
  const s = P.addSlide(Object.assign({ masterName: useMaster('CONTENT') }, sec({ section: sc })));
  const pt = fitPt(title, TITLE_WIDTH, TITLE_PT, TITLE_MIN);
  if (pt === null) violate(`第 ${pageNo()} 頁標題太長（${[...title].length} 字，約 ${em(title).toFixed(1)} em）：「${title}」。標題最多約 24 個中文字（超過 19 字會自動縮到 48–58pt，超過 24 字放不下一行），請改寫成更短的洞察句，不要縮字或拆行。`);
  // placeholder 層級的 fontSize 會被母片的 72pt 蓋掉，所以縮排時改成 run 層級指定字型大小
  // align:'center' 明確寫在每一頁的標題段落上（不只靠母片），驗收腳本才讀得到
  if (pt && pt < TITLE_PT) s.addText([{ text: title, options: { fontSize: pt, align: 'center' } }], { placeholder: 'title' });
  else s.addText(title, { placeholder: 'title', align: 'center' });
  return s;
}
// 結尾頁。沒有 qa：「謝謝聆聽」置中（原樣）。
// 有 qa（預期的問與答，[{ q, a }]，只放這一頁要印的幾題）：標題在上、問與答在下，一題一張卡片；
// cont:true＝問與答放不下時的續頁（標題改「問與答（續）」、不放副標）。分頁由呼叫端依 qaPerPage() 切（make.js 已處理），
// 每一頁各呼叫一次 closing，所以 --only 選頁模式也能單獨重建某一頁。
// 版面避開背景左下角的 logo／QR（16:9 約 y>8.9 吋、4:3 約 y>12.6 吋）：16:9 每頁 3 題、4:3 每頁 4 題。
const QA_LIMITS = { qMaxEm: 30, aMaxEm: 64, maxItems: 9 };   // 問題一行（32pt）、回答最多兩行（28pt）；實測見 maintaining.md v9.34.0
const QA_Y0 = 2.55, QA_ITEM_H = 1.8, QA_PITCH = 2.05, QA_Q_PT = 32, QA_A_PT = 28;
function qaPerPage() { return EXTRA ? 4 : 3; }
function qaProblems(qa) {   // 回傳問題清單（空陣列＝合格）；make.js 建置前與 closing() 直接呼叫時共用
  const P_ = [];
  if (!Array.isArray(qa) || !qa.length) return ['qa 要是非空陣列，每題 { "q": "問題", "a": "回答" }'];
  if (qa.length > QA_LIMITS.maxItems) P_.push(`問與答 ${qa.length} 題，最多 ${QA_LIMITS.maxItems} 題；留下觀眾最可能問的幾題，其餘放備忘稿`);
  qa.forEach((it, i) => {
    const w = `第 ${i + 1} 題`;
    if (!it || typeof it.q !== 'string' || typeof it.a !== 'string' || !it.q.trim() || !it.a.trim()) { P_.push(`${w}：要有 q（問題）與 a（回答）兩個非空字串`); return; }
    if (em(it.q) > QA_LIMITS.qMaxEm) P_.push(`${w}問題太長（約 ${em(it.q).toFixed(1)} 個字寬，上限 ${QA_LIMITS.qMaxEm}，一行放得下）：「${it.q}」`);
    if (em(it.a) > QA_LIMITS.aMaxEm) P_.push(`${w}回答太長（約 ${em(it.a).toFixed(1)} 個字寬，上限 ${QA_LIMITS.aMaxEm}，兩行放得下）：「${it.a.slice(0, 20)}…」；較長的說明放備忘稿`);
  });
  return P_;
}
function closing({ text = '謝謝聆聽', sub = '', qa, cont = false } = {}) {
  if (qa && qa.length && BG_CLOSING) {   // 使用者的選擇優先；續頁整頁都是問與答，不建
    if (cont) return undefined;
    bgNote(`使用者替這張結尾圖選過「${BG_CLOSING === 'blank' ? '結尾頁什麼字都不放' : '不印問與答'}」，所以規格檔裡的問與答這次沒有印。交付時告訴使用者；他想印就執行 python3 scripts/check_bg.py --keep=closing 再重新建置。`);
    qa = undefined;
  }
  const s = P.addSlide({ masterName: useMaster('CLOSING') });
  if (!qa || !qa.length) {
    if (BG_CLOSING === 'blank') return s;
    const mv = moveOf('closing');
    T(s, text, { x: 7.0 + mv.dx, y: 5.37 + DY + mv.dy, w: 8.0, h: 0.99, fontSize: 60, bold: true, color: C.text1, align: 'center', valign: 'middle' });
    if (sub) T(s, sub, { x: 7.0 + mv.dx, y: 6.5 + DY + mv.dy, w: 8.0, h: 0.8, fontSize: 40, bold: true, color: C.accent2, align: 'center', valign: 'middle' });
    return s;
  }
  qaProblems(qa).forEach((m) => violate(`第 ${pageNo()} 頁結尾頁的問與答：${m}`));
  if (qa.length > qaPerPage()) violate(`第 ${pageNo()} 頁結尾頁一頁最多放 ${qaPerPage()} 題問與答（目前 ${qa.length} 題）；請分頁（make.js 會自動分）`);
  T(s, cont ? '問與答（續）' : text, { x: PAGE_CX - 4.0, y: 0.6, w: 8.0, h: 1.0, fontSize: 60, bold: true, color: C.text1, align: 'center', valign: 'middle' });
  if (sub && !cont) T(s, sub, { x: PAGE_CX - 4.0, y: 1.55, w: 8.0, h: 0.8, fontSize: 40, bold: true, color: C.accent2, align: 'center', valign: 'middle' });
  const oneRow = qa.every((it) => wrapLines(String(it.a), QA_A_PT, W - 1.4) === 1);
  qa.forEach((it, i) => grouped(s, () => {
    let y = QA_Y0 + i * QA_PITCH; const x = X0, w = 17.24;
    box(s, x, y, w, QA_ITEM_H, C.background2, 'qa-card');
    y += oneRow ? 0.2 : 0;   // v10.32：這頁每題回答都只有一行時，整組往下移到卡片正中（同頁一致）
    T(s, 'Q', { x: x + 0.3, y: y + 0.12, w: 0.7, h: 0.62, fontSize: QA_Q_PT, bold: true, color: C.accent2, align: 'center', valign: 'middle', objectName: 'qa-label' });
    T(s, it.q, { x: x + 1.1, y: y + 0.12, w: w - 1.4, h: 0.62, fontSize: QA_Q_PT, bold: true, color: C.text1, valign: 'middle', objectName: 'qa-q' });
    T(s, 'A', { x: x + 0.3, y: y + 0.78, w: 0.7, h: 0.5, fontSize: QA_A_PT, bold: true, color: C.accent2, align: 'center', valign: 'top', objectName: 'qa-label' });
    T(s, it.a, { x: x + 1.1, y: y + 0.78, w: w - 1.4, h: QA_Y0 + i * QA_PITCH + 1.74 - y - 0.78, fontSize: QA_A_PT, color: C.text1, valign: 'top', objectName: 'qa-a' });
  }));
  return s;
}

// 內容區頂端的重點句（48pt）。icon 為選填；表格頁建議帶 icon。
// 水平置中：文字框中心固定在頁面正中央（x=10.00）、段落置中。有圖示時，圖示貼在文字左側（間距 0.25 吋），
// 圖示所需的左右空間（各 1.15 吋）從可用寬度扣掉，所以帶圖示的重點句容量略少（48pt 約 21 字、40pt 約 25 字）。
// v10.1.1：中文與英文、數字相鄰處，LibreOffice 會自動加約 1/4 字寬的間距（PowerPoint 也有類似的自動間距），
// em() 沒算進去，文字框又只比文字寬 1 吋，混排的重點句會被擠到折行、圖示也會壓到第一個字。leadEm() 把這些間距算進去。
// 「%」實際寬約 0.92 字，em() 只算 0.6；實測連同旁邊的間距，每個少算 0.32–0.39，所以各補 0.35（議題 #4：圖示壓到第一個字）。只補在這裡，不改 em()，標題與圖解的估算不變。
const LEAD_AUTOSPACE = 0.25, PCT_EXTRA = 0.35;
function leadEm(text) {
  let n = 0, prev = null;
  for (const ch of String(text)) {
    if (/\s/.test(ch)) continue;
    const cls = WIDE.test(ch) ? 'w' : (/[A-Za-z0-9%]/.test(ch) ? 'n' : null);
    if (cls && prev && cls !== prev) n++;
    if (cls) prev = cls;
  }
  return em(text) + n * LEAD_AUTOSPACE + (String(text).match(/%/g) || []).length * PCT_EXTRA;
}
const PAGE_CX = 10.0, LEAD_BOX_W = 17.0, ICON_D = 0.9, ICON_GAP = 0.25, LEAD_Y = 2.00, LEAD_H = 1.1, LEAD_ICON_DY = 0.02;
function lead(s, text, { icon, accent } = {}) {
  const side = icon ? ICON_D + ICON_GAP : 0;
  const maxW = LEAD_BOX_W - 2 * side;
  const need = leadEm(text), avail = maxW * 0.97 * 72;
  let pt = null; for (let q = LEAD_PT; q >= LEAD_MIN; q -= 2) if (need * q <= avail) { pt = q; break; }
  if (pt === null) violate(`第 ${pageNo()} 頁重點句太長（${[...text].length} 字，約 ${need.toFixed(1)} em，含中英混排的自動間距）：「${text}」。重點句最多約 ${Math.floor(maxW * 0.97 * 72 / LEAD_MIN)} 個中文字${icon ? '（有圖示；不放圖示可到 ' + Math.floor(LEAD_BOX_W * 0.97 * 72 / LEAD_MIN) + ' 字）' : ''}（超過 ${Math.floor(maxW * 0.97 * 72 / LEAD_PT)} 字會自動縮到 ${LEAD_MIN}–${LEAD_PT - 2}pt），請改寫成更短的一句。`);
  const size = pt || LEAD_PT;
  const tw = Math.min(maxW, need * size / 72 + 1.0);   // 文字框只比文字寬一點，圖示才不會落在框內；仍以 x=10 為中心（寬度含中英混排的自動間距）
  // 圖示與文字垂直對齊：文字框垂直置中，圖示圓圈中心對齊文字框中心（LEAD_ICON_DY 為實測出的視覺微調，單位吋）
  T(s, text, { x: PAGE_CX - tw / 2, y: LEAD_Y + LDY, w: tw, h: LEAD_H, fontSize: size, bold: false, color: C.text1, align: 'center', valign: 'middle', objectName: 'lead' });
  if (icon) iconBadge(s, Math.max(0.3, PAGE_CX - (need * size / 72) / 2 - ICON_GAP - ICON_D), LEAD_Y + LDY + LEAD_H / 2 - ICON_D / 2 + LEAD_ICON_DY, icon, { d: ICON_D, color: accOf(accent) && accOf(accent).main, circleName: 'lead-icon' });
}

// 卡片。icon 必填（名稱）；dark: 深紫底；iconTop: 圖示在標題上方（窄卡片或長標題）。
// v2：accent（分類色名）→ 淡底＋該色圖示圓圈；accent + solid → 整張實色卡（白字、深色圖示圓圈）。
function card(s, x, y, w, h, head, body, o = {}) { return grouped(s, () => cardBody(s, x, y, w, h, head, body, o)); }
function cardBody(s, x, y, w, h, head, body, o = {}) {
  if (!o.icon && !o.noIcon) console.warn('[ppt4g] 卡片缺圖示：', head);
  const a = accOf(o.accent), solid = !!(a && o.solid), light = solid || (!a && o.dark);
  box(s, x, y, w, h, a ? (solid ? a.main : a.tint) : (o.dark ? C.text2 : C.background2), 'card');
  const hh = o.hh || 0.85, d = o.id || 0.72;
  const top0 = y; y += o.dy || 0;   // v10.32：o.dy＝內容整組下移量（同列卡片共用同一個值，標題仍對齊），由 cards／compare 算
  let hx = x + 0.3, hy = y + 0.22, hw = w - 0.6, by = y + 0.22 + hh;
  if (o.icon) {
    iconBadge(s, x + 0.3, o.iconTop ? y + 0.25 : y + 0.2, o.icon, { d, dark: !!o.dark, color: a ? (solid ? a.dk : (a.circle || a.main)) : undefined });
    if (o.iconTop) { hy = y + 0.38 + d; by = hy + hh - 0.1; } else { hx = x + 0.3 + d + 0.25; hw = w - 0.6 - d - 0.25; }
  }
  T(s, head, { x: hx, y: hy, w: hw, h: hh - 0.1, fontSize: o.hs || 32, bold: true, color: solid ? (a.ink || C.background1) : (light ? C.background1 : C.text2), valign: o.icon && !o.iconTop ? 'middle' : 'top' });
  if (body) {
    const ink = solid ? (a.ink || C.background1) : (light ? C.background1 : C.text1);
    const lab = solid ? (a.ink || C.background1) : (light ? C.background1 : (a ? (a.circle || a.main) : ACC.core.main));
    T(s, labelledBody(body, o.bs || 32, ink, lab), { x: x + 0.3, y: by, w: w - 0.6, h: top0 + h - by - 0.2, fontSize: o.bs || 32, color: ink, paraSpaceAfter: 6 });
  }
}
// 卡片內文的「標籤＋說明」寫法：body 給 [{ label, text }, …] 時，標籤用小一級的粗體分類色、說明接在下一行。
// 一張卡最多 2 組（再多就該拆成兩張卡）；body 是字串時維持原樣。
const isLabelled = (b) => Array.isArray(b) && b.length > 0 && b.every((it) => it && typeof it === 'object' && 'label' in it && 'text' in it);
function labelledBody(body, bs, ink, lab) {
  if (!isLabelled(body)) return body;
  const out = [];
  body.forEach((it, i) => {
    out.push({ text: String(it.label), options: { fontSize: Math.max(24, bs - 6), bold: true, color: lab, breakLine: true } });
    out.push({ text: String(it.text), options: { fontSize: bs, color: ink, breakLine: i < body.length - 1, paraSpaceAfter: i < body.length - 1 ? 8 : 0 } });
  });
  return out;
}

// 數字大卡（已屬視覺元素，可不加圖示）。v2：accent → 淡底＋該色數字；accent + solid → 實色底＋白字。
function stat(s, x, y, w, h, num, label, o = {}) { return grouped(s, () => statBody(s, x, y, w, h, num, label, o)); }
function statBody(s, x, y, w, h, num, label, o = {}) {
  const a = accOf(o.accent), solid = !!(a && o.solid);
  box(s, x, y, w, h, a ? (solid ? a.main : a.tint) : C.background2, 'stat');
  const note = o.note ? String(o.note) : '';
  const ink = solid ? (a.ink || C.background1) : C.text1, numColor = solid ? (a.ink || C.background1) : (a ? (a.num || a.main) : C.accent2);
  if (!note) {
    // v10.32：數字與標籤當一組垂直置中；卡片夠高時數字自動放大（沒指定 ns 時 48–88pt，以寬度放得下為限）
    // 議題 #45：標籤只差一點放不進一行時，縮到 33 或 32pt 排成一行；否則估成兩行、畫面卻是一行，數字會變小、整組偏上。wrapLines 已含 3% 安全值，不再多打折。
    const rowsOf = (pt) => wrapLines(String(label), pt, w - 0.5), ls = o.ls || [34, 33, 32].find((pt) => rowsOf(pt) === 1) || 34, labH = rowsOf(ls) * ls * 1.3 / 72 + 0.05;
    const ns = o.ns || Math.max(48, Math.min(88, Math.floor((h - labH - 0.4) * 72 / 1.45), Math.floor((w - 0.5) * 0.95 * 72 / Math.max(em(num), 0.1))));
    const nh = Math.min(ns * 1.45 / 72, Math.max(0.5, h - labH - 0.2)), ty0 = y + Math.max(0.1, (h - nh - labH) / 2);
    T(s, num, { objectName: 'stat-num', x: x + 0.2, y: ty0, w: w - 0.4, h: nh, fontSize: ns, bold: true, color: numColor, align: 'center', valign: 'middle' });
    T(s, label, { objectName: 'stat-label', x: x + 0.25, y: ty0 + nh, w: w - 0.5, h: labH, fontSize: ls, color: ink, align: 'center' });
    return;
  }
  // v10.0.1：有 note 時由下往上排——先依字數算出 note 要幾行、標籤要幾行，剩下的高度才給數字，數字跟著縮字。
  // （v10.0.0 用固定比例切高度，頁面有橫幅、數字卡變矮時 note 會掉到卡片外，關卡也抓不到。）
  const PT = 0.12, PB = 0.14, GAP = 0.06, LH = 1.3, tw = (w - 0.56) * 0.97, lw = (w - 0.5) * 0.97;
  const linesOf = (t, pt, wid) => Math.max(1, Math.ceil(em(t) * pt / 72 / wid));
  const fit = (nts) => {
    const ls = o.ls || 28, labH = linesOf(label, ls, lw) * ls * LH / 72, noteH = linesOf(note, nts, tw) * nts * LH / 72;
    const numH = h - PT - PB - labH - noteH - 2 * GAP;
    const ns = Math.min(o.ns || 60, Math.floor(numH * 72 / 1.2), Math.floor((w - 0.4) * 0.97 * 72 / Math.max(em(num), 0.1)));
    return { nts, ls, labH, noteH, numH, ns };
  };
  let L = fit(o.nts || 26);
  if (L.ns < 40 && !o.nts) L = fit(24);
  if (L.ns < 40) violate(`第 ${pageNo()} 頁數字卡「${num}」放不下 note「${note}」：卡片高 ${h.toFixed(2)} 吋，note 要 ${linesOf(note, L.nts, tw)} 行，數字只剩 ${Math.max(0, L.numH).toFixed(2)} 吋（縮到 40pt 仍放不下）。請把 note 縮到一行（約 ${Math.floor(tw * 72 / L.nts)} 個字寬），或拿掉這頁的橫幅讓數字卡變高。`);
  // 議題 #49：數字只佔自己需要的高度，三行當一組垂直置中（以前多的高度全給數字，note 被擠到卡片下緣）
  const nH = Math.min(Math.max(L.numH, 0.4), Math.max(L.ns, 24) * 1.2 / 72), slack = Math.max(0, h - PT - PB - nH - L.labH - L.noteH - 2 * GAP);
  const ny = y + PT + slack / 2, ly = ny + nH + GAP, ty = ly + L.labH + GAP;
  T(s, num, { objectName: 'stat-num', x: x + 0.2, y: ny, w: w - 0.4, h: nH, fontSize: Math.max(L.ns, 24), bold: true, color: numColor, align: 'center', valign: 'middle' });
  T(s, label, { objectName: 'stat-label', x: x + 0.25, y: ly, w: w - 0.5, h: L.labH, fontSize: L.ls, color: ink, align: 'center', valign: 'top' });
  T(s, note, { objectName: 'stat-note', x: x + 0.28, y: ty, w: w - 0.56, h: L.noteH, fontSize: L.nts, color: ink, align: 'center', valign: 'top' });
}
// 橫幅（結論句）
// fill：十六進位色，或分類色名（'result'、'risk'…）；省略或 primary＝淡底深字。
function strip(s, y, text, h = 1.3, fill) { return grouped(s, () => stripBody(s, y, text, h, fill)); }
function stripBody(s, y, text, h = 1.3, fill) {
  const fa = fill && ACC[fill];
  // v10.32：預設（結論）改成淡底深字＋實色圓圈箭頭，不再是一整條近黑色塊；指定 fill（分類色或色碼）仍是實色底
  const soft = !fill || fill === 'primary', d = Math.min(0.64, h * 0.64);
  box(s, X0, y, W, h, soft ? ACC.primary.tint : (fa ? fa.main : fill), 'strip');
  iconBadge(s, X0 + 0.32, y + (h - d) / 2, 'FaArrowRight', { d, color: soft ? ACC.core.main : (fa ? fa.dk : C.text2), circleName: 'strip-icon' });
  T(s, text, { x: X0 + 1.25, y, w: W - 1.65, h, fontSize: 32, bold: true, color: soft ? ACC.primary.main : ((fa && fa.ink) || C.background1), valign: 'middle' });
}

// ---------- 版面節奏（v10.0）：標題版位高 1.80；有重點句時內容區 3.35–9.6，沒有重點句時 2.20–9.6（多拿 1.15 吋）；有橫幅時再扣掉橫幅與 0.45 吋空隙 ----------
const TITLE_H = 1.80, TOP_WITH_LEAD = 3.35, TOP_NO_LEAD = 2.20;
const LAYOUT = { top: TOP_WITH_LEAD, bottom: 9.6, gap: 0.45, stripH: 1.0 };
// V.setTop(hasLead)：由 V.page 在畫內容前呼叫；內容區上緣跟著這頁有沒有重點句移動
function setTop(hasLead) { LAYOUT.top = (hasLead ? TOP_WITH_LEAD : TOP_NO_LEAD) + LDY; return LAYOUT.top; }
// V.zone(true) → { x, y, w, h }：有橫幅時的內容區（h=4.2）；V.zone(false)＝整個內容區（h=5.65）
function zone(withStrip) { return { x: X0, y: LAYOUT.top, w: W, h: LAYOUT.bottom - LAYOUT.top - (withStrip ? LAYOUT.stripH + LAYOUT.gap : 0) }; }
// V.footStrip(s, '結論', 色名)：橫幅固定放在內容區最底（y=8.6、h=1.0），與上方元素自動保持 0.45 吋
function footStrip(s, text, fill) { strip(s, LAYOUT.bottom - LAYOUT.stripH, text, LAYOUT.stripH, fill); }

// ---------- 省字寫法：建頁＋重點句＋講者備忘稿一次完成；卡片自動排版 ----------
// V.page('洞察型標題', '重點句', { icon, accent, notes, section, pick, firstOk, variantOk }) → 回傳 s（內容頁，已寫入重點句、講者備忘稿，並把備忘稿小字印在頁碼左側）
// v10.8.0：圖解頁要帶 pick: { group, why }（問題群組與選型理由），選填 firstOk、variantOk；存檔前由 checkPicks 檢查，規則同 make.js 的規格檔路線（見 references/api.md）
function page(title, leadText, o = {}) {
  const s = content(title, { section: o.section });
  PAGE_PICKS[pageNo()] = { title, pick: o.pick, firstOk: o.firstOk, variantOk: o.variantOk };   // v10.8.0：圖解頁的選型（直接呼叫 D.* 的路線）
  setTop(!!leadText);   // 沒有重點句的頁面，內容區上緣從 3.35 提到 2.20（見 LAYOUT）
  if (leadText) lead(s, leadText, { icon: o.icon, accent: o.accent });
  if (!o.notes) throw new Error('V.page：內容頁一定要寫講者備忘稿（notes，200–300 字）：「' + title + '」');
  const nn = [...String(o.notes).replace(/\s/g, '')].length;
  if (nn < NOTE_MIN || nn > NOTE_MAX) violate(`第 ${pageNo()} 頁「${title}」講者備忘稿 ${nn} 字，必須 ${NOTE_MIN}–${NOTE_MAX} 字（${nn < NOTE_MIN ? '還缺約 ' + (NOTE_MIN - nn) : '超出約 ' + (nn - NOTE_MAX)} 字）。時間不夠時請減少頁數，不要縮短備忘稿。`);
  s.addNotes(o.notes);
  // 同一份內容也以小字印在頁面底部、頁碼左側（供閱讀版與投影時對照）；物件名稱 notes-line，驗收腳本據此豁免字型大小規則
  if (NOTES_ON_SLIDE) T(s, o.notes, { x: X0 + moveOf('content').dx, y: 9.8 + EXTRA + moveOf('content').dy, w: moveOf('content').w || 15.6, h: 1.35, fontSize: 16, color: GRAY, valign: 'top', objectName: 'notes-line' });   // meta.notesOnSlide:false 時不印（講者備忘稿仍在備忘稿欄）
  return s;
}
// 卡片需要的高度（吋）：標題區＋內文行數估算＋底部留白；cards／compare 用它讓卡片跟著內容走，內容少時不再撐成又高又空的方塊。
function cardNeed(w, it, optimistic = false) {   // optimistic＝不打折的估計，只用來判斷要不要警告
  const bs = it.bs || 32, top = it.icon && it.iconTop ? 0.38 + (it.id || 0.72) + (it.hh || 0.85) - 0.1 : 0.22 + (it.hh || 0.85), cw = Math.max((w - 0.6) * 0.97, 1);
  if (isLabelled(it.body)) {   // 標籤＋說明：標籤各占一行（小一級），說明依寬度折行
    const ls = Math.max(24, bs - 6);
    let hgt = 0;
    it.body.forEach((e, i) => {
      hgt += ls * 1.25 / 72;
      // v10.0.1：說明常是中英數混排、帶全形標點，LibreOffice 會提早折行（實測估 3 行、渲染 4 行），寬度打 88 折估計，寧可卡片高一點
      hgt += Math.max(1, Math.ceil(em(String(e.text)) * bs / 72 / (cw * (optimistic ? 1 : 0.88)))) * bs * 1.25 / 72;
      if (i < it.body.length - 1) hgt += 8 / 72;
    });
    return top + hgt + 0.1 + 0.35;
  }
  const lines = it.body ? String(it.body).split('\n').reduce((n, ln) => n + Math.max(1, Math.ceil(em(ln) * bs / 72 / cw)), 0) : 0;
  return top + (lines ? lines * bs * 1.25 / 72 + 0.1 + (lines - 1) * 6 / 72 : 0) + 0.35;
}
// v10.32：卡片比內容高時，內容整組垂直置中（上限 0.9 吋）；同一列用同一個下移量，標題才會對齊
const cardDy = (h, need) => Math.max(0, Math.min(EXTRA ? 1.5 : 0.9, (h - need) / 2));
// 議題 #7：4:3 頁面比較高，卡片、對照、流程的高度拉到「內容需要的 1.4 倍」，但最多佔可用高度的八成（再高就是又高又空的方塊）；內容本來就更高時照內容。16:9 不變。
const tallH = (need, avail) => (EXTRA ? Math.min(avail, Math.max(need, Math.min(need * 1.4, avail * 0.8))) : need);
// v10.32：字少的卡片自動放大一級（標題 32→38、圖示在上方時圖示 0.72→1.0 吋；內文 32→36）：不增加行數、標題仍是一行、高度放得下才放大。
// 內文放大會多折一行時只放大標題與圖示；有指定字級或雙段落寫法就不動
function cardsBigger(items, w, chAvail, cols) { return cardsTry(items, w, chAvail, cols, 36) || cardsTry(items, w, chAvail, cols, 32); }
function cardsTry(items, w, chAvail, cols, bs) {
  const it2 = items.map((it) => { const o = Object.assign({ iconTop: cols >= 3 }, it, { hs: 38, bs, hh: 0.95 }); if (o.icon && o.iconTop) o.id = 1.0; return o; });
  const ok = items.every((it, i) => {
    if (it.hs || it.bs || it.hh || isLabelled(it.body)) return false;
    const hw = (it2[i].icon && !it2[i].iconTop ? w - 1.57 : w - 0.6) * 0.92, cw = (w - 0.6) * 0.92;
    const n = (pt) => String(it.body || '').split('\n').reduce((k, l) => k + wrapLines(l, pt, cw), 0);
    // 4:3 高度有餘：放大後可以多折一行，但最後一行至少要有 3 個字寬
    const roomy = EXTRA && n(bs) <= 6 && String(it.body || '').split('\n').every((l) => { const c = cw * 72 / bs, m = em(l) % c; return em(l) <= c || m >= 3; });
    return leadEm(String(it.head)) * 38 / 72 <= hw && (roomy || (n(bs) <= n(32) && n(bs) <= 4)) && cardNeed(w, it2[i]) <= chAvail;
  });
  return ok ? it2 : null;
}
// V.cards(s, [{ head, body, icon, accent, solid }, …], { cols, y, h, w })：依張數自動排成 1×n／2×2／3 欄，不必算座標。
// 預設 n≤3 一列 n 欄、n=4 為 2×2、n≥5 為 3 欄多列；欄數≥3 時圖示自動放標題上方，高度不夠時改放標題左邊。
// o.w＝可用寬度（旁邊要放插圖時填 12.4）、o.y＝起始 y（預設 3.95）、o.h＝總高（預設單列 4.2、多列 5.4）。
// o.center:'zone'＝沒有橫幅的頁面，卡片縮矮後在整個內容區（5.65 吋）垂直置中，不偏上（有橫幅時不要用，會壓到橫幅）。
function cards(s, items, o = {}) {
  const n = items.length, cols = o.cols || (n <= 3 ? n : (n === 4 ? 2 : 3)), rows = Math.ceil(n / cols);
  let gy = o.y || LAYOUT.top + (EXTRA - LDY) / 2, gh = o.h || (rows === 1 ? 4.2 : 5.4);
  if (o.center === 'zone') { if (o.h === undefined) gh = LAYOUT.bottom - LAYOUT.top; }   // 整個內容區（沒有橫幅時）：可用高度 5.65 吋，卡片縮矮後在這個範圍內置中；有橫幅的頁面不要用
  if (EXTRA && o.y === undefined && o.h === undefined && o.center !== 'zone') { const g = gh * (rows === 1 ? 1.4 : 1.33); gy -= (g - gh) / 2; gh = g; }   // 直接呼叫、沒指定位置時：以原本的中心往上下加高，仍在橫幅上方
  const gw = o.w || W, gap = 0.44; let dy = 0;
  if (o.fit !== false) {   // 卡片高度跟著內容走（同頁等高），在可用高度內垂直置中；o.fit:false 可關閉
    const cwid = (gw - gap * (cols - 1)) / cols, chAvail = (gh - gap * (rows - 1)) / rows;
    // 圖示放標題上方會多占約 0.8 吋；高度不夠時改放標題左邊（整組一起改，標題才對齊）。標題放不下一行、或自己指定 iconTop 的不動；內文太長時改了仍可能放不下，下面照樣警告。
    const tall = (it) => cardNeed(cwid, Object.assign({ iconTop: cols >= 3 }, it), true) > chAvail + 0.05;
    if (cols >= 3 && items.some(tall) && items.every((it) => it.iconTop === undefined && !it.hs && !it.bs && !it.hh)) {
      const side = items.map((it) => Object.assign({}, it, { iconTop: false }));
      if (side.every((it) => leadEm(String(it.head)) * 32 / 72 <= (it.icon ? cwid - 1.57 : cwid - 0.6) * 0.95)) items = side;
    }
    items = cardsBigger(items, cwid, chAvail, cols) || items;
    const need = Math.max(...items.map((it) => cardNeed(cwid, Object.assign({ iconTop: cols >= 3 }, it)))), hmin = cols >= 3 ? (rows === 1 && chAvail >= 5.5 ? 4.0 : 3.4) : 2.6;
    const ch = Math.min(chAvail, Math.max(tallH(need, chAvail), hmin)), total = ch * rows + gap * (rows - 1);
    const needLo = Math.max(...items.map((it) => cardNeed(cwid, Object.assign({ iconTop: cols >= 3 }, it), true)));   // 卡片高度用保守估計，警告用樂觀估計，避免誤報
    if (needLo > chAvail + 0.05) console.warn(`[ppt4g] ⚠ 第 ${pageNo()} 頁卡片內容估計要 ${needLo.toFixed(2)} 吋高，可用只有 ${chAvail.toFixed(2)} 吋，文字可能超出卡片底緣；請刪字、減少張數，或拿掉橫幅／插圖`);
    gy += (gh - total) / 2; gh = total; dy = cardDy(ch, need);
  }
  const gs = grid(cols, rows, { x: X0, y: gy, w: gw, h: gh });
  items.forEach((it, i) => card(s, gs[i].x, gs[i].y, gs[i].w, gs[i].h, it.head, it.body, Object.assign({ iconTop: cols >= 3, dy }, it)));
}

// ---------- 版面輔助（內容區 y＝V.LAYOUT.top 起、底部約 9.6；見 SKILL.md「版面與配色」） ----------
// 網格：回傳 cols×rows 個矩形 {x,y,w,h}（由左到右、由上到下），拿去配 card()。2×2 矩陣、三欄都用它。
function grid(cols, rows, { x = X0, y = LAYOUT.top, w = W, h = LAYOUT.bottom - LAYOUT.top, gap = 0.44 } = {}) {
  const cw = (w - gap * (cols - 1)) / cols, ch = (h - gap * (rows - 1)) / rows, out = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) out.push({ x: x + c * (cw + gap), y: y + r * (ch + gap), w: cw, h: ch });
  return out;
}

// 左右對照（Before/After、A vs B）。L、R：{ head, body, icon, accent, solid, iconTop }。
// 預設：左 contrast 淡底、右 result 實色（右邊是本頁主角；兩邊同級時請自行傳 accent 並取消 solid）。
// o.mid：'arrow'（預設，表示轉變）｜'vs'（表示並列比較）。
function compare(s, y, h, L, R, o = {}) {
  const mid = 1.0, TW = o.w || W, cw = (TW - mid) / 2, mx = X0 + cw;
  let L2 = Object.assign({ accent: 'contrast' }, L), R2 = Object.assign({ accent: 'result', solid: true }, R);
  if (o.fit !== false) {   // 卡片高度跟著內容走，在給定高度內垂直置中；o.fit:false 可關閉
    if (EXTRA && !L2.iconTop && !R2.iconTop) { const big = cardsBigger([L2, R2], cw, h, 2); if (big) { L2 = big[0]; R2 = big[1]; } }   // 4:3 字少時跟卡片一樣放大一級
    const need = Math.max(cardNeed(cw, L2), cardNeed(cw, R2)), hn = Math.min(h, Math.max(tallH(need, h), 2.6)); y += (h - hn) / 2; h = hn; L2.dy = R2.dy = cardDy(h, need);
  }
  card(s, X0, y, cw, h, L2.head, L2.body, L2);
  card(s, X0 + cw + mid, y, cw, h, R2.head, R2.body, R2);
  if ((o.mid || 'arrow') === 'vs') T(s, 'VS', { x: mx, y: y + h / 2 - 0.35, w: mid, h: 0.7, fontSize: 36, bold: true, color: GRAY, align: 'center', valign: 'middle' });
  else arrow(s, 'right', mx + 0.2, y + h / 2 - 0.25, 0.6, 0.5, 'core');
}

// 流程方塊＋箭頭（建議 3–4 步，最多 5 步，步驟名稱要短）。steps：字串或 { head, body, icon }。
// o.accent：方塊色（v10.32 起預設 core，跟著主題色；原本的 method 在綠、藍主題是紫色，看起來突兀），箭頭一律 contrast；o.final：最後一步改實色的分類色名（例如 'result'＝成果；不給＝全部淡底）。
function flow(s, y, steps, o = {}) {
  const n = steps.length, gap = 0.8, hAvail = o.h || 4.4, hs = n <= 3 ? 40 : 36, bs = n <= 3 ? 36 : 32, accent = o.accent || 'core', w = ((o.w || W) - gap * (n - 1)) / n;
  // 卡片高度跟著內容走（標題＋內文行數估算，至少 3.2 吋），在可用高度內垂直置中；內容少時不再撐成又高又空的大方塊。o.fit:false 可關閉
  let h = hAvail, dy = 0;
  if (o.fit !== false) {
    const need = Math.max(...steps.map((st0) => {
      const st = typeof st0 === 'string' ? { head: st0 } : st0, hy = st.icon ? 1.1 : 0.3;
      const headLines = Math.max(1, Math.ceil(em(String(st.head)) * hs / 72 / Math.max(w - 0.4, 1)));
      const bodyLines = st.body ? Math.max(1, Math.ceil(em(String(st.body)) * bs / 72 / Math.max(w - 0.5, 1))) : 0;
      return hy + 0.1 + headLines * 0.8 + (st.body ? 0.05 + bodyLines * bs * 1.25 / 72 : 0) + 0.45;
    }));
    h = Math.min(hAvail, Math.max(tallH(need, hAvail), 3.2)); y += (hAvail - h) / 2; if (EXTRA) dy = cardDy(h, need);
  }
  steps.forEach((st, i) => {
    st = typeof st === 'string' ? { head: st } : st;
    const x = X0 + i * (w + gap), fin = o.final && i === n - 1, a = accOf(fin ? o.final : accent);
    grouped(s, () => {
    box(s, x, y, w, h, fin ? a.main : a.tint, 'step');
    const ink = fin ? (a.ink || C.background1) : C.text1, headInk = fin ? ink : C.text2;
    let hy = y + dy + 0.3;
    if (st.icon) { iconBadge(s, x + (w - 0.72) / 2, y + dy + 0.25, st.icon, { d: 0.72, color: fin ? a.dk : (a.circle || a.main) }); hy = y + dy + 1.1; }
    T(s, st.head, { x: x + 0.2, y: hy, w: w - 0.4, h: 0.8, fontSize: hs, bold: true, color: headInk, align: 'center', valign: 'middle' });
    if (st.body) T(s, st.body, { x: x + 0.25, y: hy + 0.85, w: w - 0.5, h: y + h - hy - 1.0, fontSize: bs, color: ink, align: 'center' });
    });
    if (i < n - 1) arrow(s, 'right', x + w + (gap - 0.6) / 2, y + h / 2 - 0.25, 0.6, 0.5, 'contrast');
  });
}

// 時間軸（演進史、里程碑，建議 3–5 個）。items：{ label, body }；label 是時間或階段名（粗體），body 是說明。
function timeline(s, y, items, o = {}) {
  const TW = o.w || W, n = items.length, cw = TW / n, d = 1.0, ls = n <= 3 ? 42 : 38, bs = n <= 3 ? 36 : 34, a = accOf(o.accent || 'core'), cy = y + d / 2;
  s.addShape(P.ShapeType.rect, { x: X0 + cw / 2, y: cy - 0.03, w: TW - cw, h: 0.06, fill: { color: C.accent4 }, objectName: 'timeline-line' });
  items.forEach((it, i) => {
    const cx = X0 + i * cw + cw / 2;
    grouped(s, () => {
    s.addShape(P.ShapeType.ellipse, { x: cx - d / 2, y, w: d, h: d, fill: { color: a.main }, objectName: 'node' });
    T(s, String(i + 1), { x: cx - d / 2, y, w: d, h: d, fontSize: 36, bold: true, color: a.ink || C.background1, align: 'center', valign: 'middle' });
    T(s, it.label, { x: cx - cw / 2 + 0.15, y: y + d + 0.3, w: cw - 0.3, h: 0.8, fontSize: ls, bold: true, color: C.text2, align: 'center', valign: 'middle' });
    if (it.body) T(s, it.body, { x: cx - cw / 2 + 0.2, y: y + d + 1.1, w: cw - 0.4, h: o.h || 3.0, fontSize: bs, color: C.text1, align: 'center' });
    });
  });
}

// 原生圖表。kind: 'bar'（長條）｜'line'（折線）｜'radar'（雷達）｜'area'（面積；stacked:true 堆疊、percent:true 100% 堆疊）｜'stacked'（堆疊長條；percent:true 為 100% 堆疊）｜'combo'（長條＋折線；data 每組加 type:'line' 即為折線，secondary:true 讓折線用次軸，lineFormatCode 指定折線標籤格式）；data 為 pptxgenjs 格式 [{name, labels, values}]
// 折線圖的數字放哪裡：每個點各自放上面或下面，避開同一個類別的其他數字與其他線的點；32pt 放不下改 24pt，還是放不下回傳 null（改顯示刻度）。
// 回傳 { pt, min, max, pos }：min／max 是配合數字高度留出上下空間的軸範圍（上方沒留空間時，PowerPoint 會把最高的數字往下擠、壓到點），pos[組][點] 為 't' 或 'b'
function lineLabels(data, o, labLen) {
  const all = data.flatMap((d) => d.values), lo = Math.min(...all), hi = Math.max(...all), span = hi - lo || Math.abs(hi) * 0.1 || 1, k = data.length, n = data[0].values.length;
  const H = Math.max(1, o.h - 0.75 - (o.showLegend ?? k > 1 ? 0.95 : 0.1)), head = Math.min(0.3, 0.8 / H), foot = lo < 0 ? head : 0;
  let min = lo >= 0 && span > hi / 6 ? 0 : lo - span * (lo < 0 ? 0 : 0.6);
  const R = (hi + (hi === lo ? span : 0) - min) / (1 - head - foot); if (lo < 0) min = lo - R * foot;
  const rd = (v) => Number(v.toPrecision(6)); min = o.valAxisMinVal ?? rd(min); const max = o.valAxisMaxVal ?? rd(min + R);
  if (!(max > min) || k > 6) return null;
  const Y = data.map((d) => d.values.map((v) => (v - min) / (max - min) * H));
  for (const pt of (o.dataLabelFontSize ? [o.dataLabelFontSize] : [32, 24])) {
    if (n > 1 && labLen * 0.6 * pt / 72 > o.w / n * 0.95) continue;
    const near = 0.2, far = near + pt / 72 * 1.15, pos = data.map(() => []); let ok = true;
    for (let p = 0; p < n && ok; p++) {
      const y = Y.map((r) => r[p]), box = (i, up) => (up ? [y[i] + near, y[i] + far] : [y[i] - far, y[i] - near]);
      const prefer = y.map((v, i) => {   // 沒有衝突時的偏好：離較近的那條線遠一點；只有一條線時，低谷放下面、其餘放上面
        const up = Math.min(...y.filter((w, j) => j !== i && w >= v).map((w) => w - v), Infinity), dn = Math.min(...y.filter((w, j) => j !== i && w < v).map((w) => v - w), Infinity);
        return up === dn ? ![p - 1, p + 1].filter((q) => q >= 0 && q < n).every((q) => Y[i][q] > v) : up > dn;
      });
      let best = null;
      for (let m = 0; m < 2 ** k; m++) {
        const ups = y.map((_, i) => !!(m >> i & 1)), bx = ups.map((u, i) => box(i, u));
        const hit = bx.some((b, i) => b[0] < (ups[i] ? -1 : 0.08) || bx.some((c, j) => j > i && b[0] < c[1] && c[0] < b[1]) || y.some((v, j) => j !== i && v > b[0] - 0.05 && v < b[1] - 0.05));
        if (hit) continue;
        const cost = ups.filter((u, i) => u !== prefer[i]).length;
        if (!best || cost < best.cost) best = { cost, ups };
      }
      if (best) best.ups.forEach((u, i) => { pos[i][p] = u ? 't' : 'b'; }); else ok = false;
    }
    if (ok) return { pt, min, max, pos };
  }
  return null;
}
const LINE_POS = {};   // 折線圖資料 → 每個數字的位置；pptxgenjs 只能整張圖設同一個位置，存檔後由 applyLineLabels 逐點寫入
const lineKey = (rows) => rows.map((r) => r.map(Number).join(',')).join('|');
async function applyLineLabels(file) {
  if (!Object.keys(LINE_POS).length) return;
  const fs = require('fs'), zip = await loadJSZip().loadAsync(fs.readFileSync(file));
  for (const n of Object.keys(zip.files)) {
    if (!/^ppt\/charts\/chart\d+\.xml$/.test(n)) continue;
    const x0 = await zip.file(n).async('string');
    if (!/<c:lineChart>/.test(x0) || /<c:(bar|area)Chart>/.test(x0)) continue;
    const sers = x0.match(/<c:ser>[\s\S]*?<\/c:ser>/g) || [], num = (x, t) => (x.match(new RegExp('<c:' + t + ' val="([^"]*)"')) || [])[1];
    const pos = LINE_POS[[lineKey(sers.map((x) => [...((x.match(/<c:val>[\s\S]*?<\/c:val>/) || [''])[0]).matchAll(/<c:v>([^<]*)<\/c:v>/g)].map((m) => m[1]))), num(x0, 'min'), num(x0, 'max')].join('#')];
    if (!pos) continue;
    let i = 0;
    const x1 = x0.replace(/<c:ser>[\s\S]*?<\/c:ser>/g, (ser) => { const row = pos[i++]; return ser.replace(/<c:dLbls>([\s\S]*?)<\/c:dLbls>/, (all, inner) => {
      const one = inner.replace(/<c:showLeaderLines[^>]*\/>/, '');
      return '<c:dLbls>' + row.map((q, p) => (q === 'b' ? `<c:dLbl><c:idx val="${p}"/>${one.replace(/<c:dLblPos val="\w+"\/>/, '<c:dLblPos val="b"/>')}</c:dLbl>` : '')).join('') + inner + '</c:dLbls>';
    }); });
    zip.file(n, x1);
  }
  fs.writeFileSync(file, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
}

function chart(s, kind, data, o = {}) {
  // 防呆：先整理選項與資料，避免產生 PowerPoint 會要求修復的圖表，或超出內容區的圖
  o = Object.assign({}, o);
  if ('catAxisLabelFrequency' in o) { delete o.catAxisLabelFrequency; console.warn('[ppt4g] V.chart 不支援 catAxisLabelFrequency（會產生無效 XML），已忽略；標籤放不下時請縮短文字或讓圖自動改橫條'); }
  for (const k of ['catAxisLabelFontSize', 'valAxisLabelFontSize', 'dataLabelFontSize', 'legendFontSize']) {
    if (o[k] !== undefined && o[k] < 24) { console.warn(`[ppt4g] V.chart ${k}=${o[k]} 低於 24pt 下限，已提高為 24`); o[k] = 24; }
  }
  const KINDS = ['bar', 'line', 'radar', 'area', 'stacked', 'combo'];
  const userFmt = o.dataLabelFormatCode;   // combo 的長條與折線各自決定數字格式，要知道使用者有沒有指定
  if (kind !== undefined && !KINDS.includes(kind)) console.warn(`[ppt4g] V.chart 不認得的 kind「${kind}」，已當成 'bar'（可用：${KINDS.join('、')}）`);
  const wantStack = !!o.stacked, wantPct = !!o.percent; delete o.stacked; delete o.percent;   // 這兩個是 V.chart 自己的選項，不傳給 pptxgenjs
  if (!Array.isArray(data) || !data.length) throw new Error('V.chart：data 必須是 [{ name, labels, values }, …]');
  if (kind === 'stacked' && data.length < 2) console.warn(`[ppt4g] ⚠ 第 ${pageNo()} 頁堆疊長條只有 1 組資料，等於一般長條；請用 kind:'bar' 或補上第二組`);
  if ((kind === 'stacked' || kind === 'area') && data.length > 4) {   // 預設只有 4 色，第 5 組起會和第 1 組同色、看圖會認錯 → 必修；自己給足夠顏色時只提醒
    const msg = `第 ${pageNo()} 頁${kind === 'area' ? '面積圖' : '堆疊長條'}有 ${data.length} 組資料；`;
    if (new Set(Array.isArray(o.chartColors) ? o.chartColors : []).size >= data.length) console.warn(`[ppt4g] ⚠ ${msg}超過 4 組標籤難讀，建議合併成 4 組以內`);
    else violate(`${msg}超過 4 組時顏色會重複、分不出是哪一組，請合併成 4 組以內（例如把小項合成「其他」）`);
  }
  data.forEach((d, i) => {
    if (!Array.isArray(d.labels) || !Array.isArray(d.values) || d.labels.length !== d.values.length || !d.values.every((v) => Number.isFinite(v)))
      throw new Error(`V.chart：第 ${i + 1} 組資料的 labels 與 values 長度必須相同，且 values 必須全是數字（labels ${d.labels && d.labels.length}、values ${d.values && d.values.length}）`);
  });
  const z = zone(false);
  o.x = o.x === undefined ? X0 : o.x; o.y = o.y === undefined ? z.y : o.y; o.w = o.w === undefined ? 11.6 : o.w; o.h = o.h === undefined ? z.h : o.h;
  if (o.y + o.h > LAYOUT.bottom + 0.05) violate(`第 ${pageNo()} 頁圖表底端 ${(o.y + o.h).toFixed(2)} 吋超出內容區（上限 ${LAYOUT.bottom} 吋）；有橫幅時請用 V.zone(true).h 當高度`);
  // v10：本頁主角。單組資料時用 highlight 指定「最該被看見的是第幾個資料點」（0 起算，可給陣列）：
  // 主角上 highlight 色，其餘一律中性灰。主角要的是「最亮」而不是「最深」，深色在淺底上只是重，不會把視線吸過去。
  if (o.highlight !== undefined) {
    const hi = (Array.isArray(o.highlight) ? o.highlight : [o.highlight]).map(Number);
    if (data.length !== 1) console.warn(`[ppt4g] ⚠ 第 ${pageNo()} 頁 V.chart 的 highlight 只在單組資料時有效（這頁有 ${data.length} 組）；多組資料請用 chartColors 指定每一組的顏色`);
    else if (o.chartColors !== undefined) console.warn(`[ppt4g] ⚠ 第 ${pageNo()} 頁 V.chart 同時給了 highlight 與 chartColors，以 chartColors 為準`);
    else if (hi.some((i) => !Number.isInteger(i) || i < 0 || i >= data[0].values.length)) console.warn(`[ppt4g] ⚠ 第 ${pageNo()} 頁 V.chart 的 highlight 超出範圍（資料點 0–${data[0].values.length - 1}）；這次不上主角色`);
    else o.chartColors = data[0].values.map((_, i) => (hi.includes(i) ? ACC.highlight.main : NEUTRAL));
    delete o.highlight;
  } else if (data.length === 1 && data[0].values.length >= 3 && (kind === 'bar' || kind === undefined) && o.chartColors === undefined) {
    console.warn(`[ppt4g] ⚠ 第 ${pageNo()} 頁單組長條圖沒有指定 highlight（本頁主角是第幾根柱子）；每根一樣色，觀眾不知道要看哪一根。加 "highlight": 索引（0 起算）讓主角上色、其餘轉中性灰`);
  }
  // 縱向長條圖的類別標籤放不下（一個類別的寬度容不下最長標籤）→ 自動改成橫條圖
  const labelPt = o.catAxisLabelFontSize || 28;
  if ((kind === 'bar' || kind === 'stacked' || kind === undefined) && o.barDir === undefined) {
    const n = data[0].labels.length, slot = o.w / n, longest = Math.max(...data[0].labels.map((l) => em(String(l))));
    if (longest * labelPt / 72 > slot * 0.92) { o.barDir = 'bar'; if (o.catAxisOrientation === undefined) o.catAxisOrientation = 'maxMin'; }
  }
  // 橫條圖每一類分到的高度不夠時，類別名稱會被跳著顯示（少掉名稱、沒有任何提示）：先把字縮到 24pt，仍放不下就是必修。
  // 每類約需 字級×0.0182 吋（28pt 約 0.51、24pt 約 0.44），另留邊距；有圖例時圖例約占 0.95 吋。數字來自實際渲染量測（LibreOffice）。
  if (o.barDir === 'bar' && (kind === 'bar' || kind === 'stacked' || kind === undefined) && !o.catAxisHidden) {
    const n = data[0].labels.length, pad = (o.showLegend === undefined ? data.length > 1 : o.showLegend) ? 0.95 : 0.1, cap = (pt) => Math.floor((o.h - pad) / (pt * 0.0182) + 1e-6);
    if (n > cap(labelPt)) {
      if (o.catAxisLabelFontSize === undefined) { o.catAxisLabelFontSize = 24; if (o.dataLabelFontSize === undefined) o.dataLabelFontSize = 24; }
      if (n > cap(o.catAxisLabelFontSize)) violate(`第 ${pageNo()} 頁橫條圖有 ${n} 類，圖高 ${o.h.toFixed(2)} 吋放不下全部類別名稱，有些名稱會消失；這個高度最多放 ${Math.max(0, cap(24))} 類（24pt）。請減少或合併類別、加高圖（h）、拿掉橫幅，或拆成兩頁`);
    }
  }
  // 橫條圖要「第一項在最上面」：不用 maxMin 軸反向（Google 簡報會忽略，順序變反），改成直接反轉資料與顏色；內嵌 Excel 也是這個順序，編輯資料不會翻回去
  if (o.catAxisOrientation === 'maxMin' && o.barDir === 'bar' && (kind === 'bar' || kind === 'stacked' || kind === undefined)) {
    delete o.catAxisOrientation;
    data = data.map((d) => Object.assign({}, d, { labels: d.labels.slice().reverse(), values: d.values.slice().reverse() }));
    if (data.length === 1 && Array.isArray(o.chartColors) && o.chartColors.length > 1) o.chartColors = o.chartColors.slice().reverse();
  }
  // 直立長條圖：每根柱子的寬度容不下資料標籤（例如 6 組雙柱的「0.97」）時，先把柱距縮到 20%、標籤降到 24pt；仍不夠就警告（改橫條、減少組數或加寬圖）
  if ((kind === 'bar' || kind === undefined) && (o.barDir === undefined || o.barDir === 'col') && o.showValue !== false) {
    const k = data.length, nCat = data[0].labels.length, fmt = String(o.dataLabelFormatCode || (data.flatMap((d) => d.values).every(Number.isInteger) ? '#,##0' : '#,##0.0')), dec = (fmt.split('.')[1] || '').replace(/[^0#]/g, '').length;
    const maxLab = Math.max(...data.flatMap((d) => d.values.map((v) => String(Number(v).toFixed(dec)).length)));
    const fits = (gap, fs) => (o.w * 0.9 / nCat) / (k + gap / 100) >= maxLab * 0.6 * fs / 72 * 1.08;
    if (!fits(o.barGapWidthPct ?? 55, o.dataLabelFontSize ?? 32)) {
      if (o.barGapWidthPct === undefined) o.barGapWidthPct = 20;
      if (o.dataLabelFontSize === undefined) o.dataLabelFontSize = 24;
      if (!fits(o.barGapWidthPct, o.dataLabelFontSize)) console.warn(`[ppt4g] ⚠ 第 ${pageNo()} 頁長條圖：${nCat} 組 × ${k} 柱太擠，資料標籤會互相碰到；請減少組數、加寬圖（w）、改橫條（barDir:'bar'）或拆成兩頁`);
    }
  }
  const base = {
    catAxisLabelFontSize: 28, valAxisLabelFontSize: 28, catAxisLabelColor: R('2B2233'), valAxisLabelColor: GRAY,
    catAxisLabelFontFace: '+mn-lt', valAxisLabelFontFace: '+mn-lt',
    valGridLine: { style: 'none' }, catGridLine: { style: 'none' }, valAxisHidden: true,
    catAxisLineColor: R('D9D3DE'), valAxisLineColor: R('D9D3DE'), // pptxgenjs 預設是 888888（不在色盤），明確指定為色盤的邊框色
    showValue: true, dataLabelFontSize: 32, dataLabelColor: R('2B2233'), dataLabelFontFace: '+mn-lt', dataLabelPosition: 'outEnd',
    showLegend: false, showTitle: false, barGapWidthPct: 55, barDir: 'col',
    chartColors: [R('452772'), R('9C3D99'), R('D05CA8'), R('D79BC6'), R('1FA88F')],
  };
  const lg = data.length > 1 ? { showLegend: true, legendPos: 'b', legendFontSize: 30, legendColor: R('2B2233'), legendFontFace: '+mn-lt' } : {};
  const type = kind === 'line' ? P.charts.LINE : kind === 'radar' ? P.charts.RADAR : kind === 'area' ? P.charts.AREA : P.charts.BAR;
  const grp = wantPct ? 'percentStacked' : 'stacked';
  if (kind === 'stacked') Object.assign(base, {   // 堆疊長條：資料標籤必須放在方塊內（outEnd 在堆疊圖是無效值，PowerPoint 會要求修復）；深色底配白字
    barGrouping: grp, dataLabelPosition: 'ctr', dataLabelColor: R('FFFFFF'), dataLabelFontSize: 28,
    chartColors: [R('452772'), R('9C3D99'), R('1FA88F'), R('D05CA8')],
  });
  if (kind === 'area') Object.assign(base, {   // 面積圖：預設不標資料（面積上的數字很擠），改顯示數值軸與淡色格線
    barGrouping: wantPct ? 'percentStacked' : wantStack ? 'stacked' : 'standard', showValue: false, valAxisHidden: false,
    valGridLine: { style: 'solid', color: R('D9D3DE'), size: 1 }, chartColors: [R('452772'), R('D05CA8'), R('1FA88F'), R('9C3D99')],
  });
  if ((kind === 'stacked' || kind === 'area') && wantPct) base.valAxisLabelFormatCode = '0%';
  if (kind === 'area' && !wantStack && !wantPct && data.length > 1) base.chartColorsOpacity = 35;   // 不堆疊的面積圖會互相遮住：填色調淡，靠同色的細外框線辨認（外框線由 fix_pptx.py 補，pptxgenjs 的面積圖不能設）
  if (kind === 'stacked') {   // 堆疊方塊太矮放不下 28pt 的數字標籤（約 0.4 吋）→ 標籤會互相碰到
    const nCat = data[0].labels.length, tot = Array.from({ length: nCat }, (_, i) => data.reduce((a, d) => a + d.values[i], 0)), plotH = Math.max(o.h - 1.3, 1);
    const denom = wantPct ? null : Math.max(...tot), small = [];
    data.forEach((d) => d.values.forEach((v, i) => { if (v > 0 && v / (wantPct ? tot[i] : denom) * plotH < 0.4) small.push(`${d.name}／${data[0].labels[i]}`); }));
    if (small.length && o.showValue !== false) console.warn(`[ppt4g] ⚠ 第 ${pageNo()} 頁堆疊長條有 ${small.length} 個方塊太矮（約低於 0.4 吋，例如「${small[0]}」），資料標籤會互相碰到；請合併小項、改用 100% 堆疊（percent:true），或設 showValue:false`);
  }
  if (kind === 'line') {
    base.lineSize = 5; base.lineDataSymbolSize = 12;   // 和複合圖的折線一致；預設的線太細，投影看不清楚
    if (o.showValue !== false && o.dataLabelPosition === undefined) {
      const all = data.flatMap((d) => d.values), dec = userFmt ? ((userFmt.split('.')[1] || '').match(/^[0#]+/) || [''])[0].length : all.every(Number.isInteger) ? 0 : 1;
      const fit = lineLabels(data, o, Math.max(...all.map((v) => v.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }).length)) + (/%/.test(userFmt || '') ? 1 : 0));
      if (fit) {
        Object.assign(o, { dataLabelPosition: 't', dataLabelFontSize: fit.pt, valAxisMinVal: fit.min, valAxisMaxVal: fit.max });
        LINE_POS[[lineKey(data.map((d) => d.values)), fit.min, fit.max].join('#')] = fit.pos;
      } else if (o.showValue === undefined) {   // 線太擠：不寫數字，改顯示左邊的刻度
        const lo = Math.min(...all), hi = Math.max(...all), span = hi - lo || Math.abs(hi) * 0.1 || 1, raw = span * 1.3 / 4, e = Math.pow(10, Math.floor(Math.log10(raw))), step = [1, 2, 5, 10].find((m) => raw / e <= m + 1e-9) * e, rd = (v) => Number(v.toPrecision(12));
        const min = o.valAxisMinVal ?? rd(lo >= 0 && span > hi / 2 ? 0 : Math.floor((lo - span * 0.2) / step) * step), max = o.valAxisMaxVal ?? rd(Math.ceil((hi + span * 0.1) / step) * step);
        Object.assign(base, { showValue: false, valAxisHidden: false, valGridLine: { style: 'solid', color: R('D9D3DE'), size: 1 }, valAxisLabelFormatCode: userFmt || (Number.isInteger(rd(step)) ? '#,##0' : '#,##0.0###') });
        Object.assign(o, { valAxisMinVal: lo >= 0 ? Math.max(0, min) : min, valAxisMaxVal: max, valAxisMajorUnit: o.valAxisMajorUnit ?? rd(step) });
        console.warn(`[ppt4g] ⚠ 第 ${pageNo()} 頁折線圖太擠，數字會互相重疊，已改成不寫數字、顯示左邊刻度；要看得到數字，請減少線或類別、加高或加寬圖`);
      } else console.warn(`[ppt4g] ⚠ 第 ${pageNo()} 頁折線圖太擠，數字會互相重疊；請拿掉 showValue 讓程式改顯示刻度，或減少線或類別`);
    }
  }
  if (kind === 'radar') Object.assign(base, { showValue: false, radarStyle: 'standard', lineSize: 3, catGridLine: { style: 'solid', color: R('D9D3DE'), size: 1 }, valGridLine: { style: 'solid', color: R('D9D3DE'), size: 1 } });
  if (kind === 'radar' && o.layout === undefined) o.layout = { x: 0.1, y: 0.14, w: 0.8, h: data.length > 1 ? 0.68 : 0.74 };   // 四周留空間給類別名稱；不指定時 Google 簡報會把最上面的名稱切掉
  if (kind === 'radar') {   // 雷達圖的軸範圍也要成對寫明（v9.27）：只寫最小值時，最大值交給渲染器自動算，PowerPoint 的結果不可預期；最大值小於資料時，超出的部分會被截掉
    const dv = data.flatMap((d) => d.values), dLo = Math.min(...dv), dHi = Math.max(...dv);
    const niceCeil = (v) => { if (!(v > 0)) return 1; const e = Math.pow(10, Math.floor(Math.log10(v))), m = v / e; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * e; };
    if (o.valAxisMinVal === undefined) o.valAxisMinVal = dLo < 0 ? -niceCeil(-dLo) : 0;
    if (o.valAxisMaxVal === undefined) o.valAxisMaxVal = Math.max(niceCeil(dHi), o.valAxisMinVal + 1);
    else if (o.valAxisMaxVal < dHi) console.warn(`[ppt4g] ⚠ 第 ${pageNo()} 頁雷達圖的最大值 ${o.valAxisMaxVal} 小於資料中的 ${dHi}，超出的部分會被截掉；請調高 max，或不指定讓程式依資料決定`);
  }
  if (o.dataLabelFormatCode === undefined) { const vals = data.flatMap((d) => d.values); o.dataLabelFormatCode = vals.every((x) => Number.isInteger(x)) ? '#,##0' : '#,##0.0'; }   // 數字一律千分位
  if (Array.isArray(o.chartColors)) o.chartColors = o.chartColors.map(c => {   // 語意名（core/neutral…）→ 目前主題的主色；舊版紫色色盤色碼 → 換成主題對應色；其他色碼原樣
    const k = String(c).replace(/^#/, '');
    if (ACC[k] && ACC[k].main) return ACC[k].main.replace(/^#/, '');
    return LEGACY_MAP[k.toUpperCase()] ? R(k) : k;
  });
  if (kind === 'combo') {   // 長條＋折線複合圖：data 每組用 type:'bar'（預設）或 type:'line'；secondary:true 時折線用右側次軸（兩者單位不同時用，例如營收與成長率）
    const isLine = (d) => d.type === 'line', plain = (d) => ({ name: d.name, labels: d.labels, values: d.values });
    const bars = data.filter((d) => !isLine(d)), lines = data.filter(isLine);
    if (!bars.length || !lines.length) throw new Error("V.chart combo：data 需要至少一組長條（type:'bar' 或不寫）與一組折線（type:'line'）；只有一種請改用 kind:'bar' 或 'line'");
    if (bars.length > 2 || lines.length > 2) console.warn(`[ppt4g] ⚠ 第 ${pageNo()} 頁複合圖有 ${bars.length} 組長條、${lines.length} 組折線；各超過 2 組顏色與標籤會太擠，請合併或拆頁`);
    if (data.some((d) => d.labels.join('|') !== data[0].labels.join('|'))) throw new Error('V.chart combo：每一組資料的 labels 必須完全相同（同一條橫軸）');
    const nCat = data[0].labels.length, longest = Math.max(...data[0].labels.map((l) => em(String(l))));
    if (longest * labelPt / 72 > (o.w / nCat) * 0.92) violate(`第 ${pageNo()} 頁複合圖的類別標籤太長（${nCat} 類、圖寬 ${o.w} 吋放不下，會變成斜的），複合圖不能自動改橫條；請縮短標籤、減少類別或加寬圖`);
    const fmtOf = (arr) => (arr.flatMap((d) => d.values).every((x) => Number.isInteger(x)) ? '#,##0' : '#,##0.0');
    const lighten = (hex, k) => { const h = String(hex).replace(/^#/, ''); return [0, 2, 4].map((i) => { const v = parseInt(h.substr(i, 2), 16); return Math.round(v + (255 - v) * k).toString(16).padStart(2, '0'); }).join('').toUpperCase(); };
    const sec = !!o.secondary; delete o.secondary;
    const lineFmt = o.lineFormatCode; delete o.lineFormatCode;
    // 長條用淡色（深色折線與標籤疊在上面仍清楚）；折線用深色
    const barOpt = { chartColors: [lighten(ACC.contrast.main, 0.5), lighten(ACC.core.main, 0.5)].slice(0, Math.max(bars.length, 1)), dataLabelPosition: 'inBase', dataLabelColor: R('2B2233'), dataLabelFontSize: 28, dataLabelFormatCode: userFmt || fmtOf(bars), barGapWidthPct: o.barGapWidthPct ?? 55 };
    const lineOpt = { chartColors: [ACC.primary.main.replace(/^#/, ''), ACC.result.main.replace(/^#/, '')].slice(0, Math.max(lines.length, 1)), lineSize: 5, lineDataSymbolSize: 12, dataLabelPosition: 't', dataLabelColor: R('2B2233'), dataLabelFontSize: 28, dataLabelFormatCode: lineFmt || userFmt || fmtOf(lines) };
    if (sec) { lineOpt.secondaryValAxis = true; lineOpt.secondaryCatAxis = true; }
    delete base.barDir; delete base.barGapWidthPct;
    // 次軸要顯示出來（不隱藏）：隱藏次軸時 LibreOffice 會把折線改畫到主軸上，與 PowerPoint 的結果不同；顯示讓兩邊看到一樣的圖，讀者也才知道折線的刻度
    // 主軸也不可用 valAxisHidden（XML 會變成 delete=1）：Google 簡報會不理會它的範圍，長條改用右側次軸的刻度而全部衝到頂端；改成留著軸、只藏字與線
    // 用次軸時把長條壓在下半部、折線抬到上方，標籤才不會互相壓住：長條軸上限 = 最大值 ×1.6（軸已隱藏；有負值時下限也跟著放寬）；折線軸下限往下延伸（取整齊的刻度，資料沒有負值就不為負）
    // 兩條軸的最小值、最大值一律「成對」寫明（v9.27）：只寫一邊時，另一邊交給渲染器自動算，LibreOffice 與 PowerPoint 的結果不同（PowerPoint 曾把右軸拉到 24%～624%，折線掉到底部、標籤壓在長條標籤上）
    const bv = bars.flatMap((d) => d.values), lv = lines.flatMap((d) => d.values), niceDown = (v, span) => { const st = Math.pow(10, Math.floor(Math.log10(Math.max(span, 1e-9) * 1.2))); return Math.floor(v / st) * st; };
    const rd = (v) => Number(v.toPrecision(12)), niceStep = (range, n) => { const raw = range / n, e = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / e; return rd((m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * e); };
    const sc = {};
    {
      const lo = Math.min(...lv), hi = Math.max(...lv), span = hi - lo || Math.max(Math.abs(lo), 1) * 0.1, st = Math.pow(10, Math.floor(Math.log10(Math.max(span, 1e-9) * 1.2)));
      let lMin = o.lineMin !== undefined ? o.lineMin : (lo >= 0 ? Math.max(0, niceDown(lo - span * 1.2, span)) : niceDown(lo - span * 1.2, span));
      let lMax = o.lineMax !== undefined ? o.lineMax : Math.ceil((hi + span * 0.15) / st) * st;   // 資料最大值上方留 15% 的資料幅度，折線標籤放得下
      if (o.lineMax !== undefined && o.lineMin !== undefined && !(o.lineMax > o.lineMin)) throw new Error(`V.chart combo：lineMax（${o.lineMax}）必須大於 lineMin（${o.lineMin}）`);
      if (!(lMax > lMin)) lMax = lMin + st;
      const step = niceStep(lMax - lMin, 4);
      if (o.lineMax === undefined) lMax = lMin + Math.ceil((lMax - lMin) / step - 1e-9) * step;   // 預設的最大值對齊刻度；使用者自己指定的 lineMax 不動
      // 折線最低點太靠近底部（離底 15% 以內）時，標籤會和長條底部的數字疊在一起：下限再往下一格（多出來的負刻度照樣顯示：Google 簡報不理會隱藏負數的格式，會印成沒有負號的數字，反而看錯）
      const low = (lo - lMin) / (lMax - lMin) < 0.15;
      if (low && o.lineMin === undefined) { while ((lo - lMin) / (lMax - lMin) < 0.15) lMin -= step; }
      else if (low && sec) console.warn(`[ppt4g] ⚠ 第 ${pageNo()} 頁複合圖指定了 lineMin ${o.lineMin}，折線最低點太靠近底部，標籤可能和長條的數字疊在一起；請不要指定 lineMin，或改小一點`);
      Object.assign(sc, { valAxisMinVal: rd(lMin), valAxisMaxVal: rd(lMax), valAxisMajorUnit: step });
    }
    delete o.lineMin; delete o.lineMax;
    const bMin = Math.min(...bv), bLo = bMin < 0 ? bMin * 1.15 : 0, bTop = bLo + (Math.max(...bv) - bLo) * 1.6, lift = { valAxisMinVal: rd(bLo), valAxisMaxVal: rd(bTop > bLo ? bTop : bLo + 1) };
    const axes = sec ? { valAxes: [Object.assign({ valAxisHidden: false, valAxisLabelPos: 'none', valAxisLineShow: false }, lift), Object.assign({ valAxisHidden: false, valAxisLabelFormatCode: lineOpt.dataLabelFormatCode, valAxisLabelColor: GRAY }, sc)], catAxes: [{}, { catAxisHidden: true }] } : {};
    const opts = Object.assign(base, lg, o, axes);
    delete opts.dataLabelFormatCode; delete opts.chartColors;
    s.addChart([{ type: P.charts.BAR, data: bars.map(plain), options: barOpt }, { type: P.charts.LINE, data: lines.map(plain), options: lineOpt }], opts);
    return;
  }
  s.addChart(type, data, Object.assign(base, lg, o));
}

function table(s, rows, colW, y, rowH, fs = 26, tw = W, grow = 1) {
  // 防呆：欄數一致、字型大小不低於 24、估算實際高度（含折行），超出內容區就必修；列數太多提醒改圖表或拆頁
  if (!Array.isArray(rows) || rows.length < 2) throw new Error('V.table：rows 至少要有標題列與一列資料');
  const nc = rows[0].length;
  rows.forEach((r, i) => { if (r.length !== nc) throw new Error(`V.table：第 ${i + 1} 列有 ${r.length} 欄，標題列有 ${nc} 欄；每列欄數必須相同`); });
  if (fs < 24) { console.warn(`[ppt4g] V.table 字型大小 ${fs} 低於 24pt 下限，已提高為 24`); fs = 24; }
  if (!Array.isArray(colW) || colW.length !== nc) colW = Array(nc).fill(tw / nc);
  const sum = colW.reduce((a, b) => a + b, 0);
  if (Math.abs(sum - tw) > 0.05) colW = colW.map((w) => w * tw / sum);
  const est = (g) => {
    const rhg = (i) => ((Array.isArray(rowH) ? rowH[i] : rowH) || 0.6) * g;
    let t = 0;
    rows.forEach((r, i) => {
      const lines = Math.max(...r.map((c, k) => Math.max(1, Math.ceil(em(String(c)) * fs / 72 / Math.max(colW[k] - 0.3, 0.5)))));
      t += Math.max(rhg(i), lines * fs * 1.25 / 72 + 0.16);
    });
    return t;
  };
  // grow>1（4:3 內容區較高）：列高放大，放不下就退回原列高
  if (grow > 1 && y + est(grow) > LAYOUT.bottom - 0.2) grow = 1;
  if (grow > 1) rowH = Array.isArray(rowH) ? rowH.map((v) => v * grow) : (rowH || 0.6) * grow;
  const rh = (i) => (Array.isArray(rowH) ? rowH[i] : rowH) || 0.6;
  let total = 0;
  rows.forEach((r, i) => {
    const lines = Math.max(...r.map((c, k) => Math.max(1, Math.ceil(em(String(c)) * fs / 72 / Math.max(colW[k] - 0.3, 0.5)))));
    total += Math.max(rh(i), lines * fs * 1.25 / 72 + 0.16);
  });
  if (rows.length - 1 > 6) console.warn(`[ppt4g] 第 ${pageNo()} 頁表格有 ${rows.length - 1} 列資料；超過 6 列通常太擠，建議改成圖表（V.chart）或拆成兩頁`);
  if (y + total > LAYOUT.bottom + 0.05) violate(`第 ${pageNo()} 頁表格估計底端 ${(y + total).toFixed(2)} 吋，超出內容區（上限 ${LAYOUT.bottom} 吋，含折行）；請減少列數、縮短儲存格文字、拆成兩頁，或改用圖表。不要縮小字型大小`);
  const data = rows.map((r, i) => r.map((c) => ({ text: c, options: i === 0
    ? { bold: true, color: R('FFFFFF'), fill: { color: R('452772') }, fontSize: fs, valign: 'middle' }
    : { color: R('2B2233'), fill: { color: i % 2 ? R('FFFFFF') : R('F3E9EF') }, fontSize: fs, valign: 'middle' } })));
  s.addTable(data, { x: X0, y, w: tw, colW, rowH, border: { type: 'solid', pt: 0.75, color: R('D9D3DE') }, margin: [0.08, 0.15, 0.08, 0.15] });
}

// ---------- 寫入主題色（不依賴其他技能；jszip 隨 pptxgenjs 安裝） ----------
const SLOTS = ['dk1', 'lt1', 'dk2', 'lt2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'];
function loadJSZip() {
  try { return require(require.resolve('jszip', { paths: [require.resolve('pptxgenjs')] })); }
  catch (e) { throw new Error('找不到 pptxgenjs 附帶的 jszip；請確認 pptxgenjs 已安裝，或把 NODE_PATH 指向其 node_modules。'); }
}
async function applyTheme(file, theme) {
  const fs = require('fs');
  const zip = await loadJSZip().loadAsync(fs.readFileSync(file));
  const part = 'ppt/theme/theme1.xml';
  if (!zip.file(part)) throw new Error(file + ' 沒有 ' + part + '（僅支援 pptxgenjs 產生的檔案）');
  for (const k of SLOTS) if (!/^[0-9A-Fa-f]{6}$/.test(String(theme.colors[k]))) throw new Error('主題色 ' + k + ' 必須是 6 位十六進位、不加 #');
  const scheme = '<a:clrScheme name="' + theme.name + '">' + SLOTS.map((k) => '<a:' + k + '><a:srgbClr val="' + theme.colors[k].toUpperCase() + '"/></a:' + k + '>').join('') + '</a:clrScheme>';
  let xml = (await zip.file(part).async('string'))
    .replace(/<a:clrScheme\b[\s\S]*?<\/a:clrScheme>/, () => scheme)
    .replace(/(<a:(?:theme|fontScheme)\b[^>]*?\bname=")[^"]*"/g, (_, h) => h + theme.name + '"');
  if (!xml.includes(scheme)) throw new Error('主題檔找不到 clrScheme 可取代');
  zip.file(part, xml);
  // 字型：英文（latin）、東亞（ea）、複雜字元（cs）全部指定為主題字型，並把繁中（Hant）備援也改成同一字型。
  // 這樣在 PowerPoint 的「設計 → 變化 → 字型 → 自訂字型」才改得動中文；不留空白的 ea，也不依賴「新細明體」備援。
  const fontOf = { majorFont: theme.headFontFace, minorFont: theme.bodyFontFace };
  xml = xml.replace(/<a:(majorFont|minorFont)>[\s\S]*?<\/a:\1>/g, (blk, k) => {
    const f = fontOf[k];
    return blk
      .replace(/<a:latin typeface="[^"]*"/, '<a:latin typeface="' + f + '"')
      .replace(/<a:ea typeface="[^"]*"/, '<a:ea typeface="' + f + '"')
      .replace(/<a:cs typeface="[^"]*"/, '<a:cs typeface="' + f + '"')
      .replace(/(<a:font script="Hant" typeface=")[^"]*"/, '$1' + f + '"');
  });
  zip.file(part, xml);
  // 內容中寫死的字型（例如頁碼）改成引用主題字型，讓換字型時一起變。
  for (const n of Object.keys(zip.files)) {
    if (!/^ppt\/(slides|slideLayouts|slideMasters)\/[^/]+\.xml$/.test(n)) continue;
    const s0 = await zip.file(n).async('string');
    const s1 = s0
      .replace(/<a:latin typeface="[^"]*"/g, '<a:latin typeface="+mn-lt"')
      .replace(/<a:ea typeface="[^"]*"/g, '<a:ea typeface="+mn-ea"')
      .replace(/<a:cs typeface="[^"]*"/g, '<a:cs typeface="+mn-cs"');
    if (s1 !== s0) zip.file(n, s1);
  }
  // 檢查：把 scheme 色誤傳給只吃 hex 的選項，會寫出非 6 位的 srgbClr
  for (const n of Object.keys(zip.files)) {
    if (!n.endsWith('.xml')) continue;
    const bad = (await zip.file(n).async('string')).match(/<a:srgbClr val="((?![0-9A-Fa-f]{6}")[^"]*)"/);
    if (bad) throw new Error(n + ' 有非法顏色 "' + bad[1] + '"（多半是 scheme 色傳給只吃 hex 的選項，如格線、陰影或單系列圖表色）');
  }
  await dedupeMedia(zip);
  fs.writeFileSync(file, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 9 } }));
}

// 合併內容完全相同的媒體檔（例如同一個圖示放了很多次，pptxgenjs 每次都會各存一份），並改寫所有 .rels 的指向。
async function dedupeMedia(zip) {
  const crypto = require('crypto');
  const seen = {}, remap = {};
  for (const n of Object.keys(zip.files).filter((k) => /^ppt\/media\/[^/]+$/.test(k)).sort()) {
    const h = crypto.createHash('sha1').update(await zip.file(n).async('nodebuffer')).digest('hex');
    if (seen[h]) { remap[n.split('/').pop()] = seen[h]; zip.remove(n); } else seen[h] = n.split('/').pop();
  }
  if (!Object.keys(remap).length) return;
  for (const n of Object.keys(zip.files).filter((k) => /^ppt\/.*\.rels$/.test(k))) {
    const s0 = await zip.file(n).async('string');
    const s1 = s0.replace(/(Target="[^"]*\/media\/)([^"\/]+)"/g, (m, pre, f) => (remap[f] ? pre + remap[f] + '"' : m));
    if (s1 !== s0) zip.file(n, s1);
  }
}

// ---------- 質感後處理（v5.1）：漸層（pptxgenjs 不支援，存檔後改 XML；仍是原生形狀屬性，可在 PowerPoint 編輯） ----------
// 依物件名稱套用：等角方塊三個面＝上亮下暗的細微漸層（v10.32 拿掉寫死的洋紅光暈，不論哪個主題都會出現粉紅邊）；
// 只用既有色盤主色的明暗與相鄰色，不引入新色相。傳 { effects:false } 給 V.create 可關閉。
const EFFECT_RULES = [
  { re: /^dg-iso-(front|top|side)(-hero)?$/, g: (c) => [mixHex(c, R('FFFFFF'), 0.16), mixHex(c, R('2B2233'), 0.16), 5400000] },
  { re: /^dg-(diamond|core)$/, g: (c) => [mixHex(c, R('FFFFFF'), 0.15), mixHex(c, R('2B2233'), 0.2), 5400000] },
  { re: /^dg-hex$/, g: (c) => [mixHex(c, R('FFFFFF'), 0.14), mixHex(c, R('2B2233'), 0.14), 5400000] },
  { re: /^dg-tile$/, g: (c) => (c === R('FFFFFF') ? null : [mixHex(c, R('FFFFFF'), 0.12), mixHex(c, R('2B2233'), 0.2), 5400000]) },
];
function mixHex(a, b, t) { const p = (h) => [0, 2, 4].map((i) => parseInt(h.substr(i, 2), 16)); const A = p(a), B = p(b); return A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('').toUpperCase(); }
// ⑨ 換頁淡入：V.create({ animate: true }) → 每頁加 <p:transition><p:fade/>（PowerPoint／Keynote 皆可播放）
async function applyAnimate(file) {
  const fs = require('fs');
  const zip = await loadJSZip().loadAsync(fs.readFileSync(file));
  const TR = '<p:transition spd="med"><p:fade/></p:transition>';
  for (const n of Object.keys(zip.files)) {
    if (!/^ppt\/slides\/slide\d+\.xml$/.test(n)) continue;
    const x0 = await zip.file(n).async('string');
    if (/<p:transition\b/.test(x0)) continue;
    const x1 = /<\/p:clrMapOvr>/.test(x0) ? x0.replace('</p:clrMapOvr>', '</p:clrMapOvr>' + TR) : x0.replace('</p:cSld>', '</p:cSld>' + TR);
    zip.file(n, x1);
  }
  fs.writeFileSync(file, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
}
async function applyEffects(file) {
  const fs = require('fs');
  const zip = await loadJSZip().loadAsync(fs.readFileSync(file));
  for (const n of Object.keys(zip.files)) {
    if (!/^ppt\/slides\/slide\d+\.xml$/.test(n)) continue;
    const x0 = await zip.file(n).async('string');
    const x1 = x0.replace(/<p:sp>[\s\S]*?<\/p:sp>/g, (blk) => {
      const nm = (blk.match(/<p:cNvPr[^>]*\bname="([^"]*)"/) || [])[1];
      const rule = nm && EFFECT_RULES.find((r) => r.re.test(nm));
      if (!rule) return blk;
      let out = blk;
      const m = out.match(/<a:solidFill><a:srgbClr val="([0-9A-Fa-f]{6})"\s*\/><\/a:solidFill>/);
      if (m) {
        const g = rule.g(m[1].toUpperCase());
        if (g) out = out.replace(m[0], '<a:gradFill rotWithShape="1"><a:gsLst><a:gs pos="0"><a:srgbClr val="' + g[0] + '"/></a:gs><a:gs pos="100000"><a:srgbClr val="' + g[1] + '"/></a:gs></a:gsLst><a:lin ang="' + g[2] + '" scaled="0"/></a:gradFill>');
      }
      return out;
    });
    if (x1 !== x0) zip.file(n, x1);
  }
  fs.writeFileSync(file, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
}

// 存檔後結構清理（PowerPoint 比 LibreOffice 嚴格，下列問題只有 PowerPoint 會報「需要修復」）
function fixPackage(file) {
  try { require('child_process').execFileSync('python3', [path.join(ROOT, 'scripts', 'fix_pptx.py'), file], { stdio: 'inherit' }); }
  catch (e) { console.warn('⚠ fix_pptx 未能執行（需要 python3）；請手動執行：python3 scripts/fix_pptx.py ' + file); }
}

// 可編輯性增強：scripts/enhance_pptx.py（群組、連接線、SVG 備援）。build 動畫會逐個圖形加動畫，群組內的圖形不能單獨動畫，所以 animate:'build' 時不群組。
function enhance(file) {
  const args = [path.join(ROOT, 'scripts', 'enhance_pptx.py'), file].concat(ANIMATE === 'build' ? ['--no-group'] : []);
  try { require('child_process').execFileSync('python3', args, { stdio: 'inherit' }); }
  catch (e) { console.warn('⚠ enhance_pptx 未能執行（需要 python3 與 lxml）；圖形不會成組、連接線不會接上：python3 scripts/enhance_pptx.py ' + file); }
}

async function save(file) {
  file = path.isAbsolute(file) ? file : path.resolve(ENV('OUT') || HERE, file);   // 相對路徑以 build.js 所在資料夾為基準（PPT4G_OUT 可覆寫）
  await P.writeFile({ fileName: file });
  await applyLineLabels(file);   // 折線圖每個數字放上面或下面
  enhance(file);      // 群組、連接線、SVG 備援（可編輯性）；要在其他步驟之前，才能先把名稱前綴清掉
  await applyTheme(file, THEME);
  if (!NO_EFFECTS) await applyEffects(file);
  if (ANIMATE) await applyAnimate(file);
  if (ANIMATE === 'build') require('child_process').execFileSync('python3', [path.join(ROOT, 'scripts', 'build_animation.py'), file], { stdio: 'inherit' });
  fixPackage(file);   // 清掉重複 id／異常陰影／圖表元素順序，避免 PowerPoint 開啟時要求修復
  runGate(file);      // 必守規則未通過就刪檔並中止
}

// 關卡：先看建置期收集的違規，再跑 scripts/gate.py（check_deck --gate ＋ visual_check --gate）。
// 未通過：刪除剛寫出的檔案並丟出錯誤，列出全部必修項目。PPT4G_ALLOW_VIOLATIONS=1 只降級為警告（僅限使用者明確同意時）。
function runGate(file) {
  const fs = require('fs'), cp = require('child_process');
  const allow = ALLOW_WARN();
  if (!ENV('ONLY') && !process.argv.some((x) => /^--only=/.test(x))) checkDiagramVariety();
  let msgs = VIOLATIONS.slice();
  if (!ENV('ONLY') && !process.argv.some((x) => /^--only=/.test(x))) {
    const e = cp.spawnSync('python3', [path.join(ROOT, 'scripts', 'gate.py'), file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 << 20 });
    if (e.status === 3) msgs = msgs.concat(String(e.stdout || '').split('\n').filter((l) => l.startsWith('必修 ')).map((l) => l.slice(3)));
    else if (e.status !== 0) console.warn('⚠ 關卡腳本未能完整執行（需要 python3；視覺檢查另需 soffice／pdftoppm）：' + String(e.stderr || (e.error && e.error.message) || '').split('\n')[0]);
    String(e.stderr || '').split('\n').filter((l) => l.startsWith('提醒：')).forEach((l) => console.warn('⚠ ' + l));   // 議題 #15：以前通過時不轉印，視覺檢查沒跑也看不出來
  }
  // 建置期已回報過「第 N 頁標題／重點句太長」的，不再重複列出檢查腳本的同頁同類訊息
  const told = new Set(VIOLATIONS.map((m) => (m.match(/^第 (\d+) 頁(標題|重點句)太長/) || []).slice(1, 3).join('|')).filter((k) => k));
  msgs = [...new Set(msgs)].filter((m) => { const k = (m.match(/^第(\d+)頁：(標題|重點句)超過一行/) || []).slice(1, 3).join('|'); return !(k && told.has(k)); });
  if (!msgs.length) return;
  if (allow) { console.warn('⚠ PPT4G_ALLOW_VIOLATIONS=1：以下 ' + msgs.length + ' 項必修規則未通過，但依設定仍保留檔案。交付時必須向使用者說明。\n' + msgs.map((m) => '放行 ' + m.replace(/\s*\n\s*/g, ' ')).join('\n')); return; }
  try { fs.unlinkSync(file); } catch (e) { /* ignore */ }
  throw new Error('關卡未通過，已刪除 ' + file + '。請修正以下 ' + msgs.length + ' 項後重新建置：\n - ' + msgs.join('\n - '));
}

// ⑥ 增量修改：只更新目標 pptx 的第 pageIdx 頁（0-based）。
// 用法：await V.patchPage(buildSingleSlide, target, pageIdx)
//   buildSingleSlide：async (V) => {} ── 用 V.page() 等建出單一頁，不呼叫 V.create／V.save
//   target：要更新的 pptx 路徑；pageIdx：0-based 頁面索引
// 也支援 CLI：node build.js --page 3（0-based）→ 自動呼叫 module.exports.patchBuilder(V, targetFile)
async function patchPage(buildFn, targetFile, pageIdx) {
  const fs = require('fs'), os = require('os'), path = require('path');
  const tmp = path.join(os.tmpdir(), '_ppt4g_patch_' + Date.now() + '.pptx');
  // 用目前的 P 建一張暫存投影片（buildFn 已事先建好 slides）
  await P.writeFile({ fileName: tmp });
  await applyTheme(tmp, THEME);
  if (!NO_EFFECTS) await applyEffects(tmp);
  const JSZip = loadJSZip();
  const src = await JSZip.loadAsync(fs.readFileSync(tmp));
  const dst = await JSZip.loadAsync(fs.readFileSync(targetFile));
  // 找暫存 pptx 的第一頁（slide1.xml）與對應 rels
  const srcSlideXml = await src.file('ppt/slides/slide1.xml').async('string');
  const srcRelsFile = src.file('ppt/slides/_rels/slide1.xml.rels');
  const srcRels = srcRelsFile ? await srcRelsFile.async('string') : null;
  // 決定目標頁的 slide 檔案名稱（需從 ppt/presentation.xml 的 sldIdLst 取順序）
  const presXml = await dst.file('ppt/presentation.xml').async('string');
  const ids = [...presXml.matchAll(/r:id="(rId\d+)"/g)].map((m) => m[1]);
  const presRels = await dst.file('ppt/_rels/presentation.xml.rels').async('string');
  const slideFiles = ids.map((id) => { const m = presRels.match(new RegExp('Id="' + id + '"[^/]*Target="([^"]*)"')); return m ? m[1].replace(/^\.\.\//, 'ppt/') : null; }).filter(Boolean).filter((f) => /slides\/slide\d+\.xml$/.test(f));
  if (pageIdx >= slideFiles.length) throw new Error(`patchPage: pageIdx ${pageIdx} 超過頁數 ${slideFiles.length}`);
  const dstSlide = slideFiles[pageIdx];
  // 複製媒體檔（src 新增的）到 dst，並修正 rels 中的媒體路徑
  const mediaMap = {};
  const srcMedia = Object.keys(src.files).filter((k) => /^ppt\/media\//.test(k));
  const dstMedia = new Set(Object.keys(dst.files).filter((k) => /^ppt\/media\//.test(k)).map((k) => k.split('/').pop()));
  const crypto = require('crypto');
  const contentMap = {};
  for (const m of Object.keys(dst.files).filter((k) => /^ppt\/media\//.test(k))) {
    const h = crypto.createHash('sha1').update(await dst.file(m).async('nodebuffer')).digest('hex');
    contentMap[h] = m.split('/').pop();
  }
  for (const m of srcMedia) {
    const buf = await src.file(m).async('nodebuffer');
    const h = crypto.createHash('sha1').update(buf).digest('hex');
    if (contentMap[h]) { mediaMap[m.split('/').pop()] = contentMap[h]; continue; }
    let name = m.split('/').pop(); let i = 1;
    while (dstMedia.has(name)) { name = m.split('/').pop().replace(/(\.\w+)$/, '_p' + (i++) + '$1'); }
    dst.file('ppt/media/' + name, buf); dstMedia.add(name); mediaMap[m.split('/').pop()] = name; contentMap[h] = name;
  }
  // 更新目標頁的 rels（替換媒體檔名）
  if (srcRels) {
    const newRels = srcRels.replace(/(Target="[^"]*\/media\/)([^"\/]+)"/g, (m, pre, f) => pre + (mediaMap[f] || f) + '"');
    dst.file(dstSlide.replace('.xml', '.xml').replace('slides/', 'slides/_rels/').replace(/\/slide(\d+)\.xml$/, '/_rels/slide$1.xml.rels'), newRels);
  }
  // 替換投影片 XML（同樣修正媒體路徑）
  const newSlideXml = srcSlideXml.replace(/(r:embed="[^"]*"\s+[^>]*\/media\/)([^"]+)"/g, (m, pre, f) => pre + (mediaMap[f] || f) + '"');
  dst.file(dstSlide, newSlideXml);
  fs.writeFileSync(targetFile, await dst.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 9 } }));
  fixPackage(targetFile);
  fs.unlinkSync(tmp);
  console.log(`已更新第 ${pageIdx + 1} 頁 → ${targetFile}`);
}

// ⑥③ 選頁模式：node build.js --only=7[,8]（或環境變數 PPT4G_ONLY）→ 只真正建立指定頁，其餘頁的所有呼叫變成空操作；
// V.save 時把這幾頁替換進既有 pptx（沿用原頁版面與備忘稿欄位）。新增／刪除頁、改頁序請整份重建。
const ONLY = (() => {
  const a = process.argv.find((x) => /^--only=/.test(x)) || (ENV('ONLY') ? '--only=' + ENV('ONLY') : '');
  const set = new Set(a.replace(/^--only=/, '').split(',').map(Number).filter((n) => n > 0));
  return set.size ? set : null;
})();
const DUMMY = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => '' : DUMMY), apply: () => DUMMY, set: () => true });
let PAGE_NO = 0;
applyPalette(DEFAULT_THEME);
const _all = module.exports = { _lineLabels: lineLabels, em, grouped, violate, violations: () => VIOLATIONS.slice(), pageCount: pageNo, noteDiagram, checkDiagramVariety, pickCheckPage, pickCheckDeck, pickSplit, pickQuiet, pickGroupOf, pickOrder, effVariant, PICK_GROUPS, PICK_NAMES, KIND_GROUP, QA_LIMITS, qaPerPage, qaProblems, ROOT, HERE, here, LAYOUT, setTop, zone, footStrip, ACC, get NEUTRAL() { return NEUTRAL; }, R, ENV, THEMES, THEME_NAMES, DEFAULT_THEME, defaultTheme, applyPalette, create, cover, outline, section, content, closing, lead, card, stat, strip, page, cards, grid, compare, flow, timeline, chart, table, box, arrow, iconBadge, illus, T, lines, bl, save, patchPage, X0, W, get GRAY() { return GRAY; }, THEME, get C() { return C; }, get pres() { return P; } };
const _pageFns = ['cover', 'outline', 'section', 'content', 'closing', 'page'];
const _wrapped = {};
for (const k of Object.keys(Object.getOwnPropertyDescriptors(_all))) {
  const d = Object.getOwnPropertyDescriptor(_all, k);
  if (d.get) { Object.defineProperty(_wrapped, k, { get: d.get, enumerable: true }); continue; }
  let v = d.value;
  if (typeof v === 'function' && _pageFns.includes(k)) {
    const f = v;
    v = (...a) => { PAGE_NO++; if (ONLY && !ONLY.has(PAGE_NO)) return DUMMY; return f(...a); };
  } else if (typeof v === 'function' && !['create', 'save', 'patchPage', 'here'].includes(k)) {
    const f = v;
    v = (...a) => (a[0] === DUMMY ? DUMMY : f(...a));
  }
  _wrapped[k] = v;
}
_wrapped.ONLY = ONLY; _wrapped.DUMMY = DUMMY;
const _origSave = _wrapped.save;
_wrapped.save = async function (file) {
  if (!ONLY) { PAGE_NO = 0; return _origSave(file); }
  const fs = require('fs'), os = require('os'), cp = require('child_process');
  const target = path.isAbsolute(file) ? file : path.resolve(ENV('OUT') || HERE, file);
  if (!fs.existsSync(target)) throw new Error('--only 模式需要既有的 ' + target + '，請先完整建置一次');
  const tmp = path.join(os.tmpdir(), '_ppt4g_only_' + process.pid + '.pptx');
  await _origSave(tmp);
  const out = cp.execFileSync('python3', [path.join(ROOT, 'scripts', 'merge_pages.py'), tmp, target, [...ONLY].sort((a, b) => a - b).join(',')], { encoding: 'utf8' });
  console.log(out.trim());
};
module.exports = _wrapped;

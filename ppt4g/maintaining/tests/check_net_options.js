// net 圖解新選項測試：centerH（中心方塊正面高度）、edgeL／edgeR（連線標籤）。
// 涵蓋：沒傳選項時版面不變、正面高度換算與上限、標籤數量與對應、標籤不壓節點／中心方塊／彼此、字型大小、
// 有 mid 時只標第一段、sync 可用，以及反向測試（標籤太長必須警告）。
process.env.PPT4G_ALLOW_VIOLATIONS = '1';
const path = require('path');
const root = path.resolve(__dirname, '..', '..');
const V = require(path.join(root, 'ppt4g.js'));
const D = require(path.join(root, 'diagrams.js'));
V.create({ title: 't', author: '', sections: [], animate: false });
const hit = (a, b) => a.x < b.x + b.w - 1e-6 && b.x < a.x + a.w - 1e-6 && a.y < b.y + b.h - 1e-6 && b.y < a.y + a.h - 1e-6;
const box = (x) => ({ x: +x.options.x, y: +x.options.y, w: +x.options.w, h: +x.options.h });
let bad = 0;
const fail = (m) => { console.error('FAIL ' + m); bad++; };

// 建一頁並回傳該頁的圖解物件；同時收集 console.warn
function render(fn, name, o) {
  const s = V.page('標題標題', '重點句', { notes: '測'.repeat(220) });
  const warns = [];
  const w0 = console.warn; console.warn = (...a) => warns.push(a.join(' '));
  try { fn(s, o); } finally { console.warn = w0; }
  const objs = s._slideObjects.filter((x) => x.options && /^dg-/.test(x.options.objectName || ''));
  const by = (re) => objs.filter((x) => re.test(x.options.objectName));
  const core = by(/^dg-iso-front-hero$/).map(box)[0];
  return { objs, warns, core, nodes: by(/^dg-node$/).map(box), labels: by(/^dg-edge-label$/), name };
}
const L3 = ['A', 'B', 'C'].map((l) => ({ label: l }));
const base = { center: { label: '核心' }, left: [{ label: '來源' }], right: L3 };

// 1. 沒傳新選項（或傳空字串）時，版面與原本完全相同、沒有標籤
{
  const a = render(D.net, 'plain', base), b = render(D.net, 'empty', { ...base, edgeL: '', edgeR: ['', '', ''] });
  if (a.labels.length || b.labels.length) fail('沒有標籤文字時不該畫標籤');
  if (JSON.stringify(a.nodes) !== JSON.stringify(b.nodes) || JSON.stringify(a.core) !== JSON.stringify(b.core)) fail('空標籤改變了版面');
  const ghDefault = a.core.h;
  if (Math.abs(ghDefault - 4.4) > 0.01) fail(`預設中心方塊整顆高度應為 4.4，實際 ${ghDefault}`);
}

// 2. centerH：正面高度 = 整顆高度 − 頂面 0.4；超過繪圖區要夾住；太小要警告
{
  const a = render(D.net, 'centerH', { ...base, centerH: 2.6 });
  if (Math.abs(a.core.h - 3.0) > 0.01) fail(`centerH=2.6 時整顆應為 3.0，實際 ${a.core.h}`);
  const big = render(D.net, 'big', { ...base, centerH: 20 });
  const cap = V.zone(false).h - 0.2;   // v10：繪圖區高度隨「有沒有重點句」變動，上限跟著 V.zone 算，不寫死
  if (big.core.h > cap + 0.01) fail(`centerH 過大必須夾在繪圖區內（整顆 ≤ ${cap.toFixed(2)}），實際 ${big.core.h}`);
  const small = render(D.net, 'small', { ...base, centerH: 0.8, center: { label: '核心', sub: '說明', icon: 'FaLock' } });
  if (!small.warns.some((w) => /centerH/.test(w))) fail('centerH 小到放不下內容時應警告');
}

// 3. 標籤數量與對應：字串＝每條線都標；陣列＝逐條；左欄以群組計
{
  const r1 = render(D.net, 'R-string', { ...base, edgeR: '送達' });
  if (r1.labels.length !== 3) fail(`edgeR 字串應標 3 條，實際 ${r1.labels.length}`);
  const r2 = render(D.net, 'R-array', { ...base, edgeR: ['甲', '', '丙'] });
  if (r2.labels.length !== 2) fail(`edgeR 陣列 ['甲','','丙'] 應標 2 條，實際 ${r2.labels.length}`);
  const g = { ...base, left: [{ title: 'G1', items: ['a', 'b'] }, { title: 'G2', items: ['c'] }], edgeL: ['讀', '寫'] };
  const r3 = render(D.net, 'L-groups', g);
  if (r3.labels.length !== 2) fail(`左欄 2 個群組、edgeL 陣列 2 項，應標 2 條，實際 ${r3.labels.length}`);
  const r4 = render(D.net, 'L-flat', { ...base, left: L3, edgeL: '呼叫' });
  if (r4.labels.length !== 1) fail(`左欄平面清單視為一個群組，只有 1 條線，實際 ${r4.labels.length}`);
}

// 4. 標籤不壓節點、不壓中心方塊、彼此不重疊；字型 ≥ 24pt；在頁面內
{
  const cases = {
    gateway: [D.net, { colW: 6.4, colWR: 4.4, center: { label: '單一登入', sub: 'SSO', icon: 'FaLock' }, left: [{ title: '驗證協議', items: ['CAS', 'SAML', 'OAuth2', 'OpenID'] }, { title: '身分來源', items: ['LDAP', 'Database', 'JWT', 'RADIUS'] }], right: ['應用程式 A', '應用程式 B', '應用程式 C'].map((l) => ({ label: l })), edgeL: ['協議', '身分'], edgeR: '授權' }],
    fan5: [D.net, { ...base, right: ['A', 'B', 'C', 'D', 'E'].map((l) => ({ label: l })), edgeR: ['一', '二', '三', '四', '五'], centerH: 3.2 }],
    sync: [D.sync, { ...base, edgeL: '同步', edgeR: ['寫回', '', '通知'] }],
    withStrip: [D.net, { ...base, strip: '結論', edgeL: '呼叫', edgeR: '送達' }],
  };
  Object.keys(cases).forEach((k) => {
    const [fn, o] = cases[k], r = render(fn, k, o), lb = r.labels.map(box);
    if (!lb.length) { fail(`${k}：應有標籤`); return; }
    r.labels.forEach((x) => { if (!(x.options.fontSize >= 24)) fail(`${k}：標籤字型 ${x.options.fontSize}pt < 24pt`); });
    lb.forEach((a, i) => {
      r.nodes.forEach((n) => { if (hit(a, n)) fail(`${k}：標籤 ${i} 壓到節點`); });
      if (hit(a, r.core)) fail(`${k}：標籤 ${i} 壓到中心方塊`);
      lb.slice(i + 1).forEach((b, j) => { if (hit(a, b)) fail(`${k}：標籤 ${i} 與 ${i + 1 + j} 重疊`); });
      if (a.w <= 0 || a.h <= 0 || a.x < 0 || a.x + a.w > 20) fail(`${k}：標籤 ${i} 尺寸或位置異常 ${JSON.stringify(a)}`);
    });
  });
}

// 5. 兩跳：edgeL 只標左欄→中間層（標籤全落在左欄與中間層之間）
{
  const r = render(D.net, 'mid', { ...base, colW: 3.6, colWR: 3.6, midW: 3.2, mid: [{ label: '閘道' }], edgeL: '讀取', edgeR: '送達' });
  const midBox = r.nodes.find((n) => Math.abs(n.w - 3.2) < 0.01);
  if (!midBox) { fail('找不到中間層節點'); }
  else {
    const left = r.labels.map(box).filter((b) => b.x + b.w <= midBox.x + 1e-6);
    if (left.length !== 1) fail(`兩跳時左側標籤應只有 1 個（左欄→中間層），實際 ${left.length}`);
    if (r.labels.length !== 1 + 3) fail(`兩跳時總標籤應為 1（左）＋3（右），實際 ${r.labels.length}`);
  }
}

// 6. 反向：標籤太長、中心方塊被擠到 2.4 吋以下，必須警告
{
  const r = render(D.net, 'too-long', { colW: 6.4, colWR: 4.4, center: { label: '核心' }, left: [{ label: '來源' }], right: L3, edgeL: '這是一段非常長的關係名稱', edgeR: '這也是一段非常長的關係名稱' });
  if (!r.warns.some((w) => /中心方塊只剩/.test(w))) fail('標籤太長把中心方塊擠窄時必須警告');
}

if (bad) { console.error(`net 新選項測試失敗：${bad} 項`); process.exit(1); }
console.log('net 新選項（centerH、edgeL、edgeR）測試通過');

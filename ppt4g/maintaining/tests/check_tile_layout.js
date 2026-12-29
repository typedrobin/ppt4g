// 議題 #49：大數字卡（D.kpi）整組置中、數字卡（V.stat）有 note 時整組置中、比較表（D.matrix）左欄依字數加寬。
// 量的是實際排出來的位置，兩種頁面比例都量。用法：node maintaining/tests/check_tile_layout.js [16:9|4:3]（不給就兩種都跑）
const path = require('path'), cp = require('child_process');
const root = path.resolve(__dirname, '..', '..');
const aspect = process.argv[2];
if (!aspect) {   // 一個 process 只能有一種比例
  let bad = 0;
  for (const a of ['16:9', '4:3']) bad |= cp.spawnSync('node', [__filename, a], { stdio: 'inherit' }).status;
  process.exit(bad ? 1 : 0);
}
const V = require(path.join(root, 'ppt4g.js')), D = require(path.join(root, 'diagrams.js'));
V.create({ title: 't', aspect });
let bad = 0;
const ok = (name, cond, more = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} [${aspect}] ${name}${cond ? '' : '：' + more}`); if (!cond) bad++; };
function render(fn, lead = '') {
  const s = V.page('標題標題', lead, { icon: 'FaStar', notes: '測'.repeat(220) }), warns = [], w0 = console.warn;
  console.warn = (...a) => warns.push(a.join(' '));
  try { fn(s); } finally { console.warn = w0; }
  const all = s._slideObjects.filter((x) => x.options), named = (re) => all.filter((x) => re.test(x.options.objectName || '')).map((x) => ({ x: +x.options.x, y: +x.options.y, w: +x.options.w, h: +x.options.h, fs: +x.options.fontSize }));
  const text = (t) => { const f = all.find((x) => x.text && (Array.isArray(x.text) ? x.text.map((r) => r.text).join('') : String(x.text)) === t); if (!f) throw new Error('找不到文字：' + t); const o = f.options; return { x: +o.x, y: +o.y, w: +o.w, h: +o.h }; };
  return { named, text, warns };
}
const gap = (box, top, bottom) => ({ up: top - box.y, down: box.y + box.h - bottom });
const f2 = (g) => `上 ${g.up.toFixed(2)}、下 ${g.down.toFixed(2)} 吋`;

// 1. kpi：每種欄位組合，整組上下留白相同
const K = [['1.1%', '兩招一起用'], ['5.1%', '只定期換新'], ['6.8%', '只加假查詢'], ['34.7%', '完全不防護']].map(([num, label]) => ({ num, label }));
for (const [name, tiles, strip] of [['四張只有數字', K, '結論'], ['三張只有數字、沒有橫幅', K.slice(0, 3), ''], ['有增減標籤', K.slice(0, 3).map((t) => ({ ...t, delta: '▲ 13%' })), '結論']]) {
  const r = render((s) => D.kpi(s, { tiles, ...(strip ? { strip } : {}) })), box = r.named(/^dg-tile$/)[0], n = r.text('1.1%'), pill = r.named(/^dg-pill$/)[0], l = r.text('兩招一起用');
  const g = gap(box, n.y, pill ? pill.y + pill.h : l.y + l.h);
  ok(`大數字卡置中：${name}`, Math.abs(g.up - g.down) < 0.15, f2(g));
}
{
  const r = render((s) => D.kpi(s, { strip: '結論', tiles: [{ ...K[0], icon: 'FaStar' }, K[1], K[2]] }));
  ok('只有一張有圖示時，數字仍在同一條線上', Math.abs(r.text('1.1%').y - r.text('5.1%').y) < 1e-6);
  const box = r.named(/^dg-tile$/)[0], l = r.text('兩招一起用');
  ok('有圖示時不超出卡片', l.y + l.h <= box.y + box.h, '標籤超出下緣');
}

// 2. stat：有 note 時整組置中，三行順序不變、都在卡片裡
for (const h of [2.4, 2.65, 4.5]) {
  const r = render((s) => V.stat(s, 1, 4, 5.35, h, '0.53', '找回率降的百分點', { accent: 'core', note: '該找到的找到幾成' }));
  // 數字在框裡垂直置中，框比字高時要換算成字實際的位置（只量框會看不出 note 被擠到底）
  const nb = r.named(/stat-num$/)[0], nh = Math.min(nb.h, nb.fs * 1.2 / 72), n = { y: nb.y + (nb.h - nh) / 2, h: nh }, l = r.named(/stat-label$/)[0], t = r.named(/stat-note$/)[0], g = gap({ y: 4, h }, n.y, t.y + t.h);
  ok(`數字卡小字置中：卡片高 ${h}`, Math.abs(g.up - g.down) < 0.1 && g.down >= 0.12, f2(g));
  ok(`數字卡三行緊鄰：卡片高 ${h}`, l.y - (n.y + n.h) < 0.1 && t.y - (l.y + l.h) < 0.1 && l.y >= n.y + n.h && t.y >= l.y + l.h, '三行分太開或相疊');
}

// 3. matrix：短的維持原寬、稍長的加寬成一行、右邊放不下時不搶空間並提醒、labelW 照用
const mx = (label, cells, more = {}) => render((s) => D.matrix(s, { columns: cells.map((_, i) => ({ label: '做法' + i })), rows: [{ label, cells }, { label: '費用', cells }], ...more }));
const lw = (r, label) => r.text(label).w + 0.35, one = (r, label) => r.text(label).w >= V.em(label) * 28 / 72;
const base = lw(mx('費用高低', ['低', '高']), '費用高低'), L = '找回率（該找的有幾成）', LONG = '這一列的名稱實在太長了所以怎麼排都不可能放進一行裡面';
{
  const r = mx(L, ['短', '短']); ok('左欄稍長時加寬成一行', one(r, L) && lw(r, L) > base && !r.warns.length, `寬 ${lw(r, L).toFixed(2)}，${r.warns.join('')}`);
  const four = mx(L, ['短一點的字', '短一點的字', '短一點的字', '短一點的字']); ok('四欄時也能加寬成一行', one(four, L), `寬 ${lw(four, L).toFixed(2)}`);
  const c = '這一格的說明字數比較多一點', full = mx(L, [c, c, c, c].slice(0, 3)); const cell = full.text(c);
  ok('右邊放不下時不搶空間', lw(full, L) <= Math.max(base, 17.24 * 0.36) + 0.01 && (cell.w >= V.em(c) * 28 / 72 || Math.abs(lw(full, L) - base) < 0.01), `左欄 ${lw(full, L).toFixed(2)}、格寬 ${cell.w.toFixed(2)}`);
  const w = mx(LONG, ['短', '短']); ok('太長放不下時提醒並點名', w.warns.some((m) => /左欄放不下一行/.test(m) && m.includes(LONG)), w.warns.join('') || '沒有提醒');
  const m = mx('費用高低', ['低', '高'], { labelW: 5 }); ok('手動給 labelW 時照用', Math.abs(lw(m, '費用高低') - 5) < 0.01);
}
process.exit(bad ? 1 : 0);

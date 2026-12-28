// 插圖規則單元測試（不渲染）。
const path = require('path');
const IR = require(path.resolve(__dirname, '..', '..', 'illus_rules.js'));
let bad = 0; const ok = (c, m) => { if (!c) { console.error('FAIL', m); bad++; } };
const cards = (extra) => Object.assign({ title: 't', blocks: [{ type: 'cards', items: [1, 2] }] }, extra || {});
const mk = (n, f, meta) => ({ meta: Object.assign({}, meta || {}), slides: Array.from({ length: n }, (_, i) => f(i)) });
const A = (s) => IR.analyze(s, { exists: () => true });
ok(IR.rangeFor(12)[0] === 5 && IR.rangeFor(18)[1] === 9, '張數範圍');
ok(A(mk(8, () => cards())).problems.some((m) => m.includes('少於下限')), '沒插圖要擋下');
ok(!A(mk(8, () => cards(), { noIllus: '全是資料表格頁面' })).problems.length, '豁免要放行');
// v10.20：封面不放插圖，meta.coverIllus 已移除：沒寫不擋；舊規格檔還寫著（任何值）要擋下並說明已移除
ok(!A({ meta: {}, slides: [cards()] }).problems.some((m) => m.includes('coverIllus')), '封面沒寫 coverIllus：不擋');
ok(A({ meta: { coverIllus: { svg: 'c.svg', alt: '封面情境' } }, slides: [cards()] }).problems.some((m) => m.includes('coverIllus') && m.includes('已在 v10.20 移除')), '舊規格檔寫了 coverIllus 要擋下並說明已移除');
ok(A(mk(8, () => cards())).candidates.length === 8, '候選頁');
const il = { svg: 'a.svg' };
ok(A(mk(6, (i) => (i % 2 ? cards() : cards({ illus: il })))).problems.length === 0, '隔頁插圖 3 張應通過');
ok(A(mk(6, (i) => (i < 3 ? cards({ illus: il }) : cards()))).problems.some((m) => m.includes('連續')), '連續頁');
ok(A(mk(6, (i) => cards({ illus: i === 0 ? il : undefined, blocks: [{ type: 'flow', steps: [1, 2, 3, 4] }] }))).problems.some((m) => m.includes('流程最多 3 步')), '流程 4 步');
ok(A(mk(6, (i) => cards({ illus: i === 0 ? il : undefined, blocks: [{ type: 'diagram', kind: 'hub' }] }))).problems.some((m) => m.includes('不能與插圖並排')), '圖解頁（清單外類型 hub）擋下');
ok(!A(mk(6, (i) => cards({ illus: i === 0 ? il : undefined, blocks: [{ type: 'diagram', kind: 'tree' }] }))).problems.some((m) => m.includes('並排')), '圖解頁（清單內類型 tree）放行');
ok(A(mk(6, (i) => cards({ illus: i === 0 ? il : undefined, strip: 'x', blocks: [{ type: 'diagram', kind: 'tree' }] }))).problems.some((m) => m.includes('strip')), '圖解頁插圖不可加 strip');
ok(A(mk(6, (i) => cards({ illus: i === 0 ? il : undefined, blocks: [{ type: 'stat', num: '1', label: 'x' }] }))).problems.some((m) => m.includes('stat')), 'stat');
ok(IR.analyze(mk(6, () => cards({ illus: il })), { exists: () => false }).problems.some((m) => m.includes('找不到插圖檔')), '缺檔');
if (bad) process.exit(1);
console.log('插圖規則測試通過');

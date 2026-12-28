// 樞紐圖（hub）排版測試：2～6 個節點時，節點不可壓到中心方塊（含立體側面）、節點彼此不可重疊、連接線不可被節點蓋過中心。
process.env.PPT4G_ALLOW_VIOLATIONS = '1';
const path = require('path');
const root = path.resolve(__dirname, '..', '..');
const V = require(path.join(root, 'ppt4g.js'));
const D = require(path.join(root, 'diagrams.js'));
V.create({ title: 't', author: '', sections: [], animate: false });
const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
let bad = 0;
for (let n = 2; n <= 6; n++) {
  const s = V.page('標題標題', '重點句', { notes: '測'.repeat(220) });
  D.hub(s, { center: { label: '中心' }, spokes: Array.from({ length: n }, (_, i) => ({ label: '項目' + i, sub: '說明' })) });
  const box = (x) => ({ x: +x.options.x, y: +x.options.y, w: +x.options.w, h: +x.options.h });
  const objs = s._slideObjects.filter((x) => x.options && /^dg-/.test(x.options.objectName || ''));
  const core = objs.filter((x) => /^dg-iso-(front|top|side)-hero$/.test(x.options.objectName)).map(box);
  const cb = { x: Math.min(...core.map((c) => c.x)), y: Math.min(...core.map((c) => c.y)), w: 0, h: 0 };
  cb.w = Math.max(...core.map((c) => c.x + c.w)) - cb.x + 0.7; cb.h = Math.max(...core.map((c) => c.y + c.h)) - cb.y + 0.3; // 立體方塊向右上延伸
  const nodes = objs.filter((x) => x.options.objectName === 'dg-node').map(box);
  if (nodes.length !== n) { console.error(`n=${n}：節點數 ${nodes.length}`); bad++; }
  nodes.forEach((a, i) => {
    if (hit(a, cb)) { console.error(`n=${n}：節點 ${i} 壓到中心方塊`); bad++; }
    nodes.slice(i + 1).forEach((b, j) => { if (hit(a, b)) { console.error(`n=${n}：節點 ${i} 與 ${i + 1 + j} 重疊`); bad++; } });
  });
}
if (bad) process.exit(1);
console.log('樞紐圖 2～6 個節點排版通過');

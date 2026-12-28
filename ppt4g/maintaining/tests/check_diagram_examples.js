// 檢查 diagram_schema.js 的所有範例：通過驗證、且能實際呼叫對應的圖解函式（不寫檔）。
process.env.PPT4G_ALLOW_VIOLATIONS = '1';
const path = require('path');
const root = path.resolve(__dirname, '..', '..');
const V = require(path.join(root, 'ppt4g.js'));
const D = require(path.join(root, 'diagrams.js'));
const SC = require(path.join(root, 'diagram_schema.js'));
V.create({ title: 't', author: '', sections: [], animate: false });
let bad = 0;
for (const k of SC.KINDS) {
  const b = Object.assign({ type: 'diagram', kind: k }, SC.EXAMPLES[k]);
  const v = SC.validate(b);
  if (v.length) { console.error('驗證未通過', k, v); bad++; }
  const s = V.page('標題標題', '重點句', { notes: '測'.repeat(220) });
  const { type, kind, ...o } = b;
  try { D[k](s, o); } catch (e) { console.error('執行出錯', k, e.message); bad++; }
}
// 反向：缺欄位必須被抓到
if (!SC.validate({ type: 'diagram', kind: 'stack', steps: [{ label: 'a' }] }).length) { console.error('stack 缺 layers 沒被抓到'); bad++; }
if (bad) process.exit(1);
console.log(`圖解範例 ${SC.KINDS.length} 個全部通過`);

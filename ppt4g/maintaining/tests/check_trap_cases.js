// 已知陷阱的斷言（v9.19，批 2 試做時踩到的）：
//   1. 五個為什麼（垂直流程）加 sub 會被切掉 → 溢出檢查必須警告；每步單行則不警告
//   2. 定位氣泡圖（利害關係人、BCG）的圓不可相疊：文件寫的點位不相疊；舊的大尺寸點位必須被偵測出來
//   3. 文件與範例引用的圖示都要在圖示庫（icons.txt）；文件明講「沒有」的圖示不算；PNG、SVG、icons.txt 三處要一致，中文查得到新圖示
//   4. V.chart（v9.21 加面積圖、堆疊長條）：舊 bar／line／radar 不帶新選項；堆疊標籤位置不可是 outEnd；分組值正確
// 用法：node maintaining/tests/check_trap_cases.js
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '../..');
const V = require(path.join(root, 'ppt4g.js')), D = require(path.join(root, 'diagrams.js'));
V.create({ title: '陷阱斷言' });
let fail = 0;
const expect = (name, cond) => { if (!cond) { fail++; console.log('FAIL ' + name); } else console.log('ok   ' + name); };
const NOTE = '這是測試頁，不會被交付，所以備忘稿只是用來湊足字數，避免建置時一直出現備忘稿太短的必修警告。'.repeat(5);
const page = () => V.page('測試', '測試', { icon: 'FaLayerGroup', accent: 'core', notes: NOTE });
function capture(fn) {   // 收集 console.warn 與 console.error（v10.6.0 起有外框的節點溢出走必修，印在 console.error）
  const got = []; const orig = console.warn, origE = console.error; console.warn = (m) => got.push(String(m)); console.error = (m) => got.push(String(m));
  try { fn(); } finally { console.warn = orig; console.error = origE; }
  return got;
}

// ---- 1. 五個為什麼 ----
const labels = ['問題：網站當機', '為什麼 1：伺服器過載', '為什麼 2：流量暴增', '為什麼 3：活動沒通知', '根因：活動沒有會審流程'];
const overflowOf = (steps) => capture(() => D.process(page(), { variant: 'vertical', steps })).filter((m) => /溢出/.test(m));
expect('五個為什麼：每步單行 → 沒有溢出警告', overflowOf(labels.map((label) => ({ label }))).length === 0);
expect('五個為什麼：每步加 sub → 溢出檢查要警告（反向測試）', overflowOf(labels.map((label) => ({ label, sub: '再補一行說明文字' }))).length > 0);

// ---- 2. 氣泡圖相疊 ----
function bubbleOverlaps(points) {
  const s = page(), rec = [], orig = s.addShape.bind(s);
  s.addShape = (t, o) => { if (o && o.objectName === 'dg-bubble') rec.push(o); return orig(t, o); };
  D.bubble(s, { xLabel: 'x →', yLabel: 'y ↑', points });
  let n = 0;
  for (let i = 0; i < rec.length; i++) for (let j = i + 1; j < rec.length; j++) {
    const a = rec[i], b = rec[j], dx = (a.x + a.w / 2) - (b.x + b.w / 2), dy = (a.y + a.h / 2) - (b.y + b.h / 2);
    if (process.env.TRAP_DEBUG) console.log('      d=' + Math.hypot(dx, dy).toFixed(2) + ' r1+r2=' + ((a.w + b.w) / 2).toFixed(2) + ' ' + i + '-' + j);
    if (Math.hypot(dx, dy) < (a.w + b.w) / 2) n++;   // 圓心距小於半徑和 = 相疊
  }
  return { count: rec.length, overlaps: n };
}
// 點位與 example_compare.js、references/diagrams.md 的寫法一致
const stakeholder = [{ label: '高層主管', x: 0.85, y: 0.85, size: 0.5, accent: 'result', solid: true }, { label: '財務部', x: 0.3, y: 0.75, size: 0.4 }, { label: '一般員工', x: 0.75, y: 0.25, size: 0.5, accent: 'contrast' }, { label: '外部顧問', x: 0.15, y: 0.2, size: 0.3, accent: 'risk' }];
const bcg = [{ label: '明星產品', x: 0.78, y: 0.87, size: 0.5, accent: 'result', solid: true }, { label: '問題產品', x: 0.22, y: 0.85, size: 0.4, accent: 'contrast' }, { label: '金牛產品', x: 0.8, y: 0.1, size: 0.5 }, { label: '瘦狗產品', x: 0.2, y: 0.15, size: 0.3, accent: 'risk' }];
const bcgBig = [{ label: '明星產品', x: 0.78, y: 0.85, size: 0.7, accent: 'result', solid: true }, { label: '問題產品', x: 0.2, y: 0.8, size: 0.4, accent: 'contrast' }, { label: '金牛產品', x: 0.8, y: 0.25, size: 0.8 }, { label: '瘦狗產品', x: 0.2, y: 0.18, size: 0.3, accent: 'risk' }];
const sameCol = [{ label: 'A', x: 0.5, y: 0.5, size: 0.5 }, { label: 'B', x: 0.5, y: 0.6, size: 0.5 }];
let r = bubbleOverlaps(stakeholder);
expect('氣泡：利害關係人點位不相疊（4 個圓）', r.count === 4 && r.overlaps === 0);
r = bubbleOverlaps(bcg);
expect('氣泡：BCG 點位不相疊（4 個圓）', r.count === 4 && r.overlaps === 0);
expect('氣泡：幾何檢查抓得到相疊（反向：同欄 y 只差 0.1）', bubbleOverlaps(sameCol).overlaps === 1);
r = bubbleOverlaps(bcgBig);
console.log('     （資訊）舊的大尺寸 BCG 點位相疊 ' + r.overlaps + ' 對；文件的建議值是 size 0.3–0.5');

// ---- 重點句含「%」時，圖示不可壓到第一個字（議題 #4）----
// 寬度是 LibreOffice 渲染後量到的實際值（單位：字寬）；圖示右緣到文字左緣應約 0.25 吋
for (const [text, real] of [['機器人獨力解決 45%，真人補 30%', 16.63], ['訂閱與加購合計佔 72%', 10.62], ['100% 堆疊：只看比例，不看總量', 15.17], ['關鍵數字一眼看完', 8.0]]) {
  const s = V.content('測試'), rec = [], add = s.addShape.bind(s);
  s.addShape = (t, o) => { if (o && /(^|\|)lead-icon$/.test(o.objectName)) rec.push(o); return add(t, o); };
  V.lead(s, text, { icon: 'FaRoute' });
  const gap = rec.length === 1 ? 10 - real * 48 / 72 / 2 - (rec[0].x + rec[0].w) : NaN;
  expect(`重點句圖示不壓字：「${text}」間距 ${gap.toFixed(2)} 吋`, gap >= 0.2 && gap <= 0.4);
}

// ---- 連線標籤（議題 #12）：來回兩條線要分開；標籤的字不可被節點或別的標籤蓋到 ----
{
  const n = (a) => a.map(([id, label, kind]) => ({ id, label, kind })), e = (a) => a.map(([from, to, label]) => ({ from, to, label }));
  const draw = (kind, o) => { const s = page(), k0 = s._slideObjects.length; D[kind](s, o); const all = s._slideObjects.slice(k0).filter((x) => x.options), by = (re) => all.filter((x) => re.test(x.options.objectName || '')).map((x) => x.options); return { pills: by(/dg-pill$/), nodes: by(/dg-node$/), conns: by(/dg-conn$/) }; };
  const over = (a, b, m) => a.x + 0.18 < b.x + b.w - m && b.x + m < a.x + a.w - 0.18 && a.y + 0.08 < b.y + b.h && b.y < a.y + a.h - 0.08;
  const clear = (r) => r.pills.every((p, i) => !r.nodes.some((b) => over(p, b, 0)) && !r.pills.some((b, j) => j !== i && over(p, b, 0.18)));
  const two = e([['a', 'b', '需補充'], ['b', 'a', '已回覆']]), ab = n([['a', '處理中'], ['b', '等待客戶']]);
  const v = draw('state', { nodes: ab, edges: two, layout: [['a'], ['b']] }), h = draw('state', { nodes: ab, edges: two, layout: [['a', 'b']] });
  expect('連線標籤：狀態圖上下來回，兩條線左右分開、標籤不相疊', Math.abs(v.conns[0].x - v.conns[1].x) > 0.4 && v.pills.length === 2 && clear(v));
  expect('連線標籤：狀態圖左右來回，兩條線上下分開、標籤不相疊', Math.abs(h.conns[0].y - h.conns[1].y) > 0.4 && h.pills.length === 2 && clear(h));
  expect('連線標籤：資料流圖說明比間隔長，移開不被節點蓋到', clear(draw('dataflow', { nodes: n([['u', '使用者', 'ext'], ['p', '處理', 'proc'], ['d', '資料庫', 'store']]), edges: e([['u', 'p', '請求延伸測試文字'], ['p', 'd', '寫入延伸測試文字']]), layout: [['u'], ['p'], ['d']] })));
  const g = draw('graph', { nodes: n([['a', '前台'], ['b', '後台'], ['c', '金流']]), edges: e([['a', 'b', '訂單'], ['b', 'a', '狀態'], ['b', 'c', '請款'], ['c', 'b', '結果']]) });
  expect('連線標籤：關係圖來回四個說明都看得到', g.pills.length === 4 && clear(g));
  const one = draw('state', { nodes: ab, edges: e([['a', 'b', '送出']]), layout: [['a', 'b']] }), c = one.conns[0], p = one.pills[0];
  expect('連線標籤：沒碰到東西時留在線的中點', Math.abs(p.x + p.w / 2 - c.x - c.w / 2) < 0.01 && Math.abs(p.y + p.h / 2 - c.y - c.h / 2) < 0.01);
}

// ---- 3. 圖示都在圖示庫 ----
const have = new Set((fs.readFileSync(path.join(root, 'icons.txt'), 'utf8').match(/Fa[A-Z][A-Za-z0-9]+/g) || []));
function missingIcons(files) {
  const miss = new Set();
  for (const f of files) for (const ln of fs.readFileSync(f, 'utf8').split('\n')) {
    if (/沒有/.test(ln)) continue;   // 文件明講「沒有某圖示」的說明行
    for (const m of ln.match(/Fa[A-Z][A-Za-z0-9]+/g) || []) if (!have.has(m)) miss.add(m);
  }
  return [...miss];
}
const docs = fs.readdirSync(path.join(root, 'references')).filter((f) => f.endsWith('.md')).map((f) => path.join(root, 'references', f));
const examples = fs.readdirSync(root).filter((f) => /^example.*\.js$/.test(f)).map((f) => path.join(root, f));
const miss = missingIcons([path.join(root, 'SKILL.md'), ...docs, ...examples]);
expect('圖示庫有 90 個以上圖示（icons.txt 讀得到）', have.size >= 90);
expect('文件與範例引用的圖示都在圖示庫' + (miss.length ? '（缺：' + miss.join('、') + '）' : ''), miss.length === 0);
const tmp = path.join(require('os').tmpdir(), 'trap_icon_test.md'); fs.writeFileSync(tmp, '用 FaNoSuchA 畫方塊\n沒有 FaNoSuchB\n');
expect('圖示檢查：抓得到庫外圖示，並略過「沒有」說明行（反向）', JSON.stringify(missingIcons([tmp])) === '["FaNoSuchA"]');
fs.unlinkSync(tmp);
{
  const png = require(path.join(root, 'assets', 'icons_png.json')), svg = require(path.join(root, 'assets', 'icons_svg.json')), list = [...have].sort().join();
  expect('PNG、SVG、icons.txt 的圖示名稱一致', Object.keys(png).sort().join() === list && Object.keys(svg).sort().join() === list);
  expect('每個 PNG 都是有效的圖檔', Object.values(png).every((b) => Buffer.from(b, 'base64').subarray(1, 4).toString() === 'PNG'));
  const first = (q) => (require('child_process').execFileSync('node', [path.join(root, 'scripts', 'find_icon.js'), q], { encoding: 'utf8' }).match(/1\. (\w+)/) || [])[1];
  const want = { 工廠: 'FaIndustry', 汽車: 'FaCar', 筆: 'FaPen', 水: 'FaTint', 電話: 'FaPhone', 上升: 'FaArrowUp', 火箭: 'FaRocket' }, wrong = Object.keys(want).filter((q) => first(q) !== want[q]);
  expect('中文找圖示：第一個就是對的' + (wrong.length ? '（不對：' + wrong.join('、') + '）' : ''), wrong.length === 0);
}

// ---- 4. 圖表 ----
{
  const L = ['一月', '二月', '三月', '四月'];
  const mk = () => [{ name: 'A', labels: L.slice(), values: [10, 20, 15, 30] }, { name: 'B', labels: L.slice(), values: [5, 12, 18, 22] }];
  const xmlOf = (kind, data, o) => {   // 取出 chart 的 XML（攔截 addChart 的參數）
    const s = page(); let got = null; const orig = s.addChart.bind(s);
    s.addChart = (t, d, op) => { got = JSON.stringify({ t: String(t), op: { ...op, objectName: undefined } }); return orig(t, d, op); };
    capture(() => V.chart(s, kind, data, o)); return got;
  };
  const cfg = (kind, o, data) => JSON.parse(xmlOf(kind, data || mk(), o || {}));
  const st = cfg('stacked'), pc = cfg('stacked', { percent: true }), ar = cfg('area'), as = cfg('area', { stacked: true }), ap = cfg('area', { percent: true });
  expect('圖表：堆疊長條 barGrouping=stacked、標籤置中（不可 outEnd）', st.op.barGrouping === 'stacked' && st.op.dataLabelPosition === 'ctr');
  expect('圖表：100% 堆疊 barGrouping=percentStacked、軸格式 0%', pc.op.barGrouping === 'percentStacked' && pc.op.valAxisLabelFormatCode === '0%');
  expect('圖表：面積圖 standard／stacked／percentStacked 三種分組', ar.op.barGrouping === 'standard' && as.op.barGrouping === 'stacked' && ap.op.barGrouping === 'percentStacked');
  expect('圖表：不堆疊的面積圖淡色填滿', ar.op.chartColorsOpacity === 35 && as.op.chartColorsOpacity === undefined);
  const bar = cfg('bar'), line = cfg('line'), radar = cfg('radar');
  expect('圖表：舊 bar 不帶 barGrouping／半透明（沒被新功能影響）', bar.op.barGrouping === undefined && line.op.barGrouping === undefined && radar.op.chartColorsOpacity === undefined);
  // 橫條圖高度不夠時類別名稱會消失：先縮到 24pt，仍放不下是必修（高度＝16:9 無橫幅、有橫幅、半高）
  const hz = (n, h, k = 1, o = {}) => {
    const b = V.violations().length, labels = Array.from({ length: n }, (_, i) => '類別' + (i + 1)), c = cfg(k > 1 ? 'stacked' : 'bar', Object.assign({ barDir: 'bar', h, y: 3.35 }, o), Array.from({ length: k }, (_, j) => ({ name: '組' + j, labels, values: labels.map((_, i) => i + 1) })));
    return { pt: c.op.catAxisLabelFontSize, v: V.violations().slice(b).filter((m) => /類別名稱/.test(m)) };
  };
  [[6.25, 1, 12, 14], [4.8, 1, 9, 10], [2.65, 1, 5, 5], [6.25, 3, 10, 12], [4.8, 3, 7, 8]].forEach(([h, k, big, cap]) => {
    const x = hz(big, h, k), y = hz(cap, h, k), over = hz(cap + 1, h, k);
    expect(`圖表：橫條圖高 ${h} 吋${k > 1 ? '有圖例' : ''}，${big} 類維持 28pt、${cap} 類放得下、${cap + 1} 類必修`, x.pt === 28 && !x.v.length && !y.v.length && (cap === big || y.pt === 24) && over.v.length === 1 && over.v[0].includes(`最多放 ${cap} 類`));
  });
  expect('圖表：直條圖與自己指定字級的橫條圖不被改字級', cfg('bar', { barDir: 'col', h: 2 }).op.catAxisLabelFontSize === 28 && hz(5, 2.65, 1, { catAxisLabelFontSize: 26 }).pt === 26);
  const small = capture(() => V.chart(page(), 'stacked', [{ name: 'A', labels: L.slice(), values: [100, 100, 100, 100] }, { name: 'B', labels: L.slice(), values: [100, 100, 100, 3] }], {}));
  expect('圖表：堆疊方塊太矮要警告（反向）', small.some((m) => /太矮/.test(m)));
  expect('圖表：堆疊方塊夠高不警告', capture(() => V.chart(page(), 'stacked', mk(), {})).filter((m) => /太矮/.test(m)).length === 0);
  expect('圖表：堆疊只有 1 組資料要警告', capture(() => V.chart(page(), 'stacked', [mk()[0]], {})).some((m) => /1 組/.test(m)));
  const vio = (fn, re) => { const b = V.violations().length; capture(fn); return V.violations().slice(b).filter((m) => re.test(m)).length; };
  const five = () => [0, 1, 2, 3, 4].map((i) => ({ name: 'S' + i, labels: L.slice(), values: [1, 2, 3, 4] }));
  expect('圖表：堆疊與面積圖超過 4 組是必修（顏色會重複），4 組不擋', ['area', 'stacked'].every((k) => vio(() => V.chart(page(), k, five(), {}), /4 組/) === 1 && vio(() => V.chart(page(), k, five().slice(0, 4), {}), /4 組/) === 0));
  expect('圖表：超過 4 組但自己給足夠顏色，只警告不擋', vio(() => V.chart(page(), 'stacked', five(), { chartColors: ['core', 'primary', 'result', 'contrast', 'cost'] }), /4 組/) === 0);
  {
    const LL = ['等待客服認領信件', '轉給其他部門處理', '重複查找相同資料', '每個人回覆不一致', '事後沒有完整紀錄', '客戶無法追蹤進度'], co = (labels) => [{ name: 'A', labels, values: labels.map((_, i) => i + 1) }, { name: 'B', labels, values: labels.map((_, i) => i + 2), type: 'line' }];
    expect('圖表：複合圖類別標籤太長是必修，短的不擋', vio(() => V.chart(page(), 'combo', co(LL), { w: 17 }), /標籤太長/) === 1 && vio(() => V.chart(page(), 'combo', co(L.slice()), { w: 17 }), /標籤太長/) === 0);
  }
  expect('圖表：不認得的 kind 要警告', capture(() => V.chart(page(), 'pie', mk(), {})).some((m) => /不認得/.test(m)));
  // combo（v9.26）：長條＋折線
  const comboOf = (data, o) => { const s = page(); let got = null; const orig = s.addChart.bind(s); s.addChart = (ty, d, op) => { got = { ty, op: op || d }; return orig(ty, d, op); }; capture(() => V.chart(s, 'combo', data, o || {})); return got; };
  const cd = () => [{ name: '營收', labels: L.slice(), values: [10, 20, 15, 30] }, { name: '毛利率', labels: L.slice(), values: [30, 32, 31, 35], type: 'line' }];
  const c1 = comboOf(cd()), c2 = comboOf(cd(), { secondary: true });
  expect('圖表：combo 產生一組長條＋一組折線', Array.isArray(c1.ty) && c1.ty.length === 2 && c1.ty[0].data.length === 1 && c1.ty[1].data.length === 1 && c1.ty[0].type !== c1.ty[1].type);
  expect('圖表：combo 不用次軸時折線與長條同軸（沒有 valAxes）', !c1.ty[1].options.secondaryValAxis && c1.op.valAxes === undefined);
  expect('圖表：combo 用次軸時折線掛次軸、次軸要顯示（不可隱藏，LibreOffice 會改畫到主軸）', c2.ty[1].options.secondaryValAxis === true && c2.op.valAxes.length === 2 && c2.op.valAxes[1].valAxisHidden === false && c2.op.catAxes[1].catAxisHidden === true);
  expect('圖表：combo 長條標籤放底部（不與折線標籤互壓）', c1.ty[0].options.dataLabelPosition === 'inBase' && c1.ty[1].options.dataLabelPosition === 't');
  expect('圖表：combo 資料組的 type 欄位不傳給 pptxgenjs', c1.ty[1].data[0].type === undefined);
  let thrown = '';
  try { V.chart(page(), 'combo', mk(), {}); } catch (e) { thrown = e.message; }
  expect('圖表：combo 沒有折線要報錯（反向）', /至少一組長條.*一組折線/.test(thrown));
  thrown = ''; try { V.chart(page(), 'combo', [mk()[0], { name: 'X', labels: ['a', 'b', 'c', 'd'], values: [1, 2, 3, 4], type: 'line' }], {}); } catch (e) { thrown = e.message; }
  expect('圖表：combo 各組 labels 不同要報錯（反向）', /labels 必須完全相同/.test(thrown));
  expect('圖表：combo 長條超過 2 組要警告', capture(() => V.chart(page(), 'combo', [0, 1, 2].map((i) => ({ name: 'B' + i, labels: L.slice(), values: [1, 2, 3, 4] })).concat([{ name: 'L', labels: L.slice(), values: [1, 2, 3, 4], type: 'line' }]), {})).some((m) => /超過 2 組/.test(m)));
  // 軸範圍成對（v9.27）：只寫 min 或只寫 max 時，另一邊交給渲染器自動算；LibreOffice 算得正常，PowerPoint 曾把次軸算成 24%～624%（折線掉到底部、標籤壓在長條標籤上）
  // 這類問題 LibreOffice 渲染看不出來，所以在設定值層級擋：用次軸的 combo 與雷達圖，最小值與最大值必須成對且涵蓋資料
  const paired = (ax) => !!ax && typeof ax.valAxisMinVal === 'number' && typeof ax.valAxisMaxVal === 'number' && ax.valAxisMaxVal > ax.valAxisMinVal;
  const covers = (ax, vals) => paired(ax) && Math.min(...vals) >= ax.valAxisMinVal && Math.max(...vals) <= ax.valAxisMaxVal;
  const lineOf = (v, bars) => [{ name: '營收', labels: L.slice(), values: bars || [10, 20, 15, 30] }, { name: '毛利率', labels: L.slice(), values: v, type: 'line' }];
  const sec = (v, o, bars) => comboOf(lineOf(v, bars), Object.assign({ secondary: true }, o || {}));
  const d1 = sec([30, 32, 31, 35]);
  expect('軸：combo 次軸預設要成對寫明 min／max／刻度，且涵蓋折線資料', covers(d1.op.valAxes[1], [30, 32, 31, 35]) && d1.op.valAxes[1].valAxisMajorUnit > 0 && paired(d1.op.valAxes[0]));
  expect('軸：combo 次軸只給 lineMin 也要補上 max', paired(sec([30, 32, 31, 35], { lineMin: 20 }).op.valAxes[1]) && sec([30, 32, 31, 35], { lineMin: 20 }).op.valAxes[1].valAxisMinVal === 20);
  expect('軸：combo 次軸只給 lineMax 也要補上 min', paired(sec([30, 32, 31, 35], { lineMax: 60 }).op.valAxes[1]) && sec([30, 32, 31, 35], { lineMax: 60 }).op.valAxes[1].valAxisMaxVal === 60);
  {
    const pos = (v, o) => { const x = sec(v, o).op.valAxes[1]; return { x, f: (Math.min(...v) - x.valAxisMinVal) / (x.valAxisMaxVal - x.valAxisMinVal) }; };
    const z = pos([0, 25, 13, 6]), n = pos([30, 32, 31, 35]);
    expect('軸：combo 折線從 0 開始，最低點要離底部 15% 以上，負刻度照實顯示（Google 簡報藏不掉）', [[0, 25, 13, 6], [1, 100, 50, 60], [0, 0.2, 0.5, 0.9]].every((v) => pos(v).f >= 0.15 - 1e-9) && z.x.valAxisMinVal < 0 && !/;/.test(z.x.valAxisLabelFormatCode));
    const main = sec([0, 25, 13, 6]).op.valAxes[0];
    expect('軸：combo 主軸不可刪除（Google 簡報會讓長條衝到頂端），只藏字與線', main.valAxisHidden === false && main.valAxisLabelPos === 'none' && main.valAxisLineShow === false);
    expect('圖表：雷達圖四周留空間給類別名稱，自己指定 layout 照用', cfg('radar').op.layout.y > 0.1 && cfg('radar', { layout: { x: 0, y: 0, w: 1, h: 1 } }).op.layout.y === 0);
    expect('軸：combo 折線原本就離底部夠遠時不變', n.x.valAxisMinVal >= 0);
    expect('軸：combo 自己指定 lineMin 照用，太靠近底部要警告', sec([0, 25, 13, 6], { lineMin: 0 }).op.valAxes[1].valAxisMinVal === 0 && capture(() => V.chart(page(), 'combo', lineOf([0, 25, 13, 6]), { secondary: true, lineMin: 0 })).some((m) => /lineMin/.test(m)));
  }
  {   // 折線圖的數字：放點的上面或下面、不互疊、上方留空間；太擠改顯示刻度
    const ln = (rows, o) => { const op = () => Object.assign({ w: 17, h: 6.25, y: 3.35 }, o), da = () => rows.map((values, i) => ({ name: 'S' + i, labels: values.map((_, j) => '第' + j), values })), r = cfg('line', op(), da()), w = capture(() => V.chart(page(), 'line', da(), op())); return { o: r.op, w: w.filter((m) => /折線圖太擠/.test(m)) }; };
    const place = (rows, o) => V._lineLabels(rows.map((values) => ({ values })), Object.assign({ w: 17, h: 6.25 }, o), 2);
    const three = [[60, 70, 80, 75, 90], [30, 35, 42, 40, 50], [20, 40, 30, 55, 45]], a3 = ln(three), p3 = place(three);
    expect('圖表：折線的數字不放在點的右邊、線加粗、上方留空間', a3.o.dataLabelPosition === 't' && a3.o.lineSize === 5 && (a3.o.valAxisMaxVal - 90) / (a3.o.valAxisMaxVal - a3.o.valAxisMinVal) > 0.15 && !a3.w.length);
    expect('圖表：折線靠近時，高的放上面、低的放下面', p3.pos[1][4] === 't' && p3.pos[2][4] === 'b' && p3.pos[2][1] === 't' && p3.pos[1][1] === 'b');
    expect('圖表：折線低谷放下面、靠近底部放上面、負數下方留空間', place([[60, 82, 55, 75, 90]]).pos[0][2] === 'b' && place([[0, 12, 5, 30, 22]]).pos[0][0] === 't' && place([[-8, 5, 12, -3, 20]]).min < -10);
    const tight = ln([[52, 55, 58, 54, 60], [50, 53, 55, 56, 57], [48, 54, 53, 55, 58], [51, 50, 56, 53, 55]]);
    expect('圖表：折線太擠時不寫數字、改顯示刻度並警告', tight.o.showValue === false && tight.o.valAxisHidden === false && tight.o.valAxisMinVal <= 48 && tight.o.valAxisMaxVal >= 60 && tight.w.length === 1);
    expect('圖表：折線自己指定的位置、範圍照用', ln(three, { dataLabelPosition: 'r' }).o.valAxisMaxVal === undefined && ln(three, { valAxisMaxVal: 200 }).o.valAxisMaxVal === 200);
    const tmp = require('fs').mkdtempSync(path.join(require('os').tmpdir(), 'p4line-'));   // 實際存檔：位置要真的寫進 XML
    require('child_process').execFileSync('node', ['-e', `const V=require(${JSON.stringify(path.join(root, 'ppt4g.js'))});V.create({title:'t'});const s=V.page('t','l',{icon:'FaEnvelope',accent:'core',notes:'x'});V.chart(s,'line',${JSON.stringify(three)}.map((values,i)=>({name:'S'+i,labels:['a','b','c','d','e'],values})),{w:17});V.save(${JSON.stringify(path.join(tmp, 'a.pptx'))}).catch(()=>process.exit(1));`], { env: Object.assign({}, process.env, { PPT4G_ALLOW_VIOLATIONS: '1' }), stdio: 'ignore' });
    const got = require('child_process').execFileSync('python3', ['-c', `import sys,zipfile,re
x=zipfile.ZipFile(sys.argv[1]);t=[x.read(n).decode() for n in x.namelist() if n.startswith('ppt/charts/chart')][0]
print('|'.join(''.join(re.findall(r'<c:dLbl>\\s*<c:idx val="(\\d)"',s)) for s in re.findall(r'<c:ser>.*?</c:ser>',t,re.S)))`, path.join(tmp, 'a.pptx')], { encoding: 'utf8' }).trim();
    require('fs').rmSync(tmp, { recursive: true });
    expect('圖表：折線存檔後，放下面的數字逐點寫進檔案' + `（${got}）`, got === p3.pos.map((r) => r.map((q, i) => (q === 'b' ? i : '')).join('')).join('|') && /\d/.test(got));
    expect('圖表：折線數字全部相同也能畫', ln([[50, 50, 50]]).o.valAxisMaxVal > 50);
  }
  {   // 存檔後的修正（fix_pptx.py）：沒有圖例的補一個清空的圖例（Google 簡報才會載入中文字型）；半透明的面積圖補同色外框線
    const wrap = (tag, alpha, legend) => `<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><c:chart><c:plotArea><c:${tag}><c:ser><c:idx val="0"/><c:order val="0"/><c:spPr><a:solidFill><a:srgbClr val="452772">${alpha ? '<a:alpha val="35000"/>' : ''}</a:srgbClr></a:solidFill></c:spPr></c:ser></c:${tag}></c:plotArea>${legend}<c:plotVisOnly val="1"/></c:chart></c:chartSpace>`;
    const fix = (x) => require('child_process').execFileSync('python3', ['-c', 'import sys,collections;sys.path.insert(0,sys.argv[1]);import fix_pptx as f;d=sys.stdin.buffer.read();sys.stdout.buffer.write(f.fix_chart(d,collections.Counter()))', path.join(root, 'scripts')], { input: x, encoding: 'utf8' });
    const none = fix(wrap('barChart', false, '')), has = fix(wrap('barChart', false, '<c:legend><c:legendPos val="r"/></c:legend>')), ar2 = fix(wrap('areaChart', true, ''));
    expect('存檔修正：沒有圖例的圖表補清空的圖例，位置在 plotArea 後面', /<\/c:plotArea><c:legend[ >].*<c:legendEntry><c:idx val="0"\/><c:delete val="1"\/><\/c:legendEntry>.*<\/c:legend><c:plotVisOnly/.test(none));
    expect('存檔修正：原本有圖例的不動', (has.match(/<c:legend>/g) || []).length === 1 && !/legendEntry/.test(has));
    expect('存檔修正：半透明的面積圖補同色外框線，不透明的長條不補', /<a:ln w="25400"><a:solidFill><a:srgbClr val="452772"\/>/.test(ar2) && !/<a:ln/.test(none));
  }
  expect('軸：combo 折線有負值，次軸仍要成對且涵蓋', covers(sec([-5, 3, 4, 8]).op.valAxes[1], [-5, 3, 4, 8]));
  expect('軸：combo 長條有負值，主軸要成對、涵蓋長條、下限為負', covers(sec([30, 32, 31, 35], {}, [-20, 30, 45, 60]).op.valAxes[0], [-20, 30, 45, 60]) && sec([30, 32, 31, 35], {}, [-20, 30, 45, 60]).op.valAxes[0].valAxisMinVal < 0);
  expect('軸：combo 折線全相同或全為 0，次軸仍要成對', paired(sec([30, 30, 30, 30]).op.valAxes[1]) && paired(sec([0, 0, 0, 0]).op.valAxes[1]));
  expect('軸：combo 長條全為 0，主軸仍要成對', paired(sec([30, 32, 31, 35], {}, [0, 0, 0, 0]).op.valAxes[0]));
  expect('軸（反向）：只有 min 的軸會被判為不成對', !paired({ valAxisMinVal: 24 }) && !paired({ valAxisMaxVal: 40 }) && !paired({ valAxisMinVal: 5, valAxisMaxVal: 5 }));
  thrown = ''; try { V.chart(page(), 'combo', lineOf([30, 32, 31, 35]), { secondary: true, lineMin: 50, lineMax: 40 }); } catch (e) { thrown = e.message; }
  expect('軸（反向）：lineMax 不大於 lineMin 要報錯', /lineMax.*必須大於.*lineMin/.test(thrown));
  const R = (vals, o) => cfg('radar', o, [{ name: 'A', labels: vals.map((_, i) => 'a' + i), values: vals }]);
  expect('軸：雷達圖沒給 max（只固定 min=0）要依資料補上 max', covers(R([3, 4, 2, 5, 4], { valAxisMinVal: 0, valAxisMaxVal: undefined }).op, [3, 4, 2, 5, 4]) && covers(R([3, 4.6, 2]).op, [3, 4.6, 2]) && R([3, 4.6, 2]).op.valAxisMaxVal === 5);
  expect('軸：雷達圖資料超過 5 時，自動的 max 要涵蓋資料', covers(R([3, 8, 2]).op, [3, 8, 2]));
  expect('軸：雷達圖 max 小於資料要警告會截掉（反向）', capture(() => V.chart(page(), 'radar', [{ name: 'A', labels: ['a', 'b', 'c'], values: [3, 8, 2] }], { valAxisMinVal: 0, valAxisMaxVal: 5 })).some((m) => /截掉/.test(m)));
  expect('軸：雷達圖 max 足夠不警告', capture(() => V.chart(page(), 'radar', [{ name: 'A', labels: ['a', 'b', 'c'], values: [3, 4, 2] }], { valAxisMinVal: 0, valAxisMaxVal: 5 })).filter((m) => /截掉/.test(m)).length === 0);
}

if (fail) { console.log(fail + ' 項失敗'); process.exit(1); }
console.log('check_trap_cases 全過');

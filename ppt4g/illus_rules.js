// 手繪插圖規則：張數範圍、候選頁、版面衝突、檔案存在。make.js 在建置前呼叫 analyze(spec, { fileOf })。
// 直接執行可看插圖計畫：node illus_rules.js spec.json
// 為什麼要有這支：早期插圖只是「驗收警告」，AI 沒被要求就不畫；而且只有 cards 會替插圖讓位，
// 其他區塊（對照、流程、時間軸…）會被插圖壓住。現在張數不足與版面衝突都在建置前擋下。

const SHAPES = require('./diagram_shapes.json');   // 外形分類、4:3 高度上限、可並排插圖的圖解類型
const SIDE_W = 12.4;   // 旁邊放插圖時，主體可用寬度（插圖在 x=15.0、寬 3.75，與主體相距 1.09 吋）

// 內容頁數 n → [下限, 上限]（與 scripts/check_deck.py 的 illus_range 相同）
function rangeFor(n) {
  if (n <= 4) return [0, 2];
  if (n <= 9) return [3, 4];
  if (n <= 15) return [5, 7];
  return [6, Math.floor(n / 2)];
}

const DIAGRAMISH = new Set(['chart', 'flow', 'timeline', 'compare', 'diagram']);   // 計入「圖解頁 40%」的區塊
const SIDE_OK = new Set(['cards', 'compare', 'flow', 'timeline']);                  // 可以和插圖並排的區塊

function analyze(spec, opts = {}) {
  const fileOf = opts.fileOf || ((f) => f);
  const exists = opts.exists || (() => true);
  const slides = spec.slides || [];
  const meta = spec.meta || {};
  const problems = [], notes = [];
  const content = slides.map((sl, i) => ({ sl, i })).filter((x) => x.sl.layout !== 'section');
  const n = content.length;
  const [lo, hi] = rangeFor(n);
  const withIllus = content.filter((x) => x.sl.illus);
  const diagramPages = content.filter((x) => (x.sl.blocks || []).some((b) => DIAGRAMISH.has(b.type))).length;

  // v10.20：封面不放插圖（使用者決定），meta.coverIllus 欄位已移除；舊規格檔還寫著就擋下並說明，不默默忽略
  if (meta.coverIllus !== undefined) problems.push('meta.coverIllus：封面插圖已在 v10.20 移除（封面不放插圖），請整個刪掉這個欄位；大綱頁插圖 meta.outlineIllus 不受影響');
  // 大綱頁情境插圖：有章節（會產生大綱頁）就一定要有；不計入內容頁張數與上限
  if ((meta.sections || []).length) {
    const oi = meta.outlineIllus;
    if (!oi || (!oi.file && !oi.svg)) problems.push('meta.outlineIllus：大綱頁一定要有情境插圖。畫一張表現這份簡報場景或要解決的問題的 SVG（不是裝飾，見 references/illustrations.md「大綱頁情境插圖」），加 "outlineIllus": {"svg": "illus_0_大綱.svg", "alt": "…"}');
    else {
      const f = oi.file || oi.svg;
      if (!exists(fileOf(f))) problems.push(`meta.outlineIllus：找不到插圖檔「${f}」；沒有圖就會缺大綱插圖，請補上檔案`);
      if (!oi.alt || [...String(oi.alt).trim()].length < 2) problems.push('meta.outlineIllus.alt：請寫替代文字（這張圖表現什麼情境，至少 2 字）');
    }
  }
  // 逐頁：版面衝突、檔案
  withIllus.forEach(({ sl, i }) => {
    const w = `slides[${i}]`, types = (sl.blocks || []).map((b) => b.type);
    const il = sl.illus;
    if (!il.file && !il.svg) problems.push(`${w}：illus 必須有 file（PNG）或 svg（SVG 原稿，建置時自動轉 PNG）`);
    else {
      const f = il.file || il.svg;
      if (!exists(fileOf(f))) problems.push(`${w}：找不到插圖檔「${f}」；沒有圖就不要寫 illus（找不到檔案時插圖會被默默略過，頁面看起來像沒畫）`);
    }
    (sl.blocks || []).forEach((b) => {   // 圖解頁：只有「可並排插圖」的圖解類型才能放（主體縮到 12.4 吋、插圖在右側）；其餘類型縮寬會變形或擠字
      if (b.type !== 'diagram') return;
      const okKinds = SHAPES['可並排插圖'] || [];
      if (!okKinds.includes(b.kind)) problems.push(`${w}：圖解類型「${b.kind}」不能與插圖並排（縮寬後會擠壓）；可並排的有：${okKinds.join('、')}；或這頁不放插圖`);
      if (sl.strip) problems.push(`${w}：圖解頁放插圖時不能同時加底部橫幅 strip（橫幅會與插圖搶位置）；擇一`);
      if ((sl.blocks || []).filter((x) => x.type === 'diagram').length > 1) problems.push(`${w}：一頁有多個圖解時不放插圖`);
    });
    if (types.includes('stat')) problems.push(`${w}：stat（x=13.4、寬 5.35）與 illus 都佔右側，不能同頁；擇一`);
    if (types.includes('chart') || types.includes('table')) problems.push(`${w}：圖表頁／表格頁不放插圖`);
    (sl.blocks || []).forEach((b) => {
      if (b.type === 'flow' && (b.steps || []).length > 3) problems.push(`${w}：插圖頁的流程最多 3 步（右側 3.75 吋被插圖佔用，主體只剩 ${SIDE_W} 吋，4 步以上文字放不下）；減為 3 步、或這頁不放插圖`);
      if (b.type === 'timeline' && (b.items || []).length > 4) problems.push(`${w}：插圖頁的時間軸最多 4 個節點；減少節點、或這頁不放插圖`);
      if (b.type === 'cards' && (b.items || []).length > 4) problems.push(`${w}：插圖頁的卡片最多 4 張（主體寬 ${SIDE_W} 吋）；拆頁或這頁不放插圖`);
      if (!SIDE_OK.has(b.type) && !['stat', 'diagram', 'chart', 'table'].includes(b.type)) problems.push(`${w}：區塊「${b.type}」不支援與插圖並排`);
    });
  });
  // 連續兩頁不放插圖（以簡報順序計，章節頁會把兩頁隔開）
  withIllus.forEach((a, k) => { const b = withIllus[k + 1]; if (b && b.i === a.i + 1) problems.push(`slides[${a.i}]、slides[${b.i}]：連續兩頁都有插圖；隔頁交錯`); });

  // 張數
  const k = withIllus.length;
  const waiver = typeof meta.noIllus === 'string' && [...meta.noIllus.trim()].length >= 6 ? meta.noIllus.trim() : '';
  const exempt = diagramPages >= 0.4 * n;
  const floor = exempt ? 1 : lo;   // 圖解頁占 40% 以上時放寬下限，但內容頁 5 頁以上仍至少 1 張
  if (k > hi) problems.push(`插圖 ${k} 張，超過上限 ${hi} 張（內容頁 ${n} 頁）；刪掉最不重要的 ${k - hi} 張`);
  if (n >= 5 && k < floor) {
    if (waiver) notes.push(`插圖 ${k} 張，少於下限 ${floor} 張；已依 meta.noIllus 略過（原因：${waiver}）。交付時必須向使用者說明這個原因。`);
    else problems.push(`插圖 ${k} 張，少於下限 ${floor} 張（內容頁 ${n} 頁）。插圖是預設要做的，使用者沒提也要畫：照下面「候選頁」挑頁、畫 SVG、在該頁加 "illus"。確實不適合時，在 meta 加 "noIllus": "原因（至少 6 字）"，並在交付時說明。`);
  }

  // 候選頁：只有 cards／compare／flow(≤3)／timeline(≤4)，不與已有插圖的頁相鄰
  const taken = new Set(withIllus.map((x) => x.i));
  const candidates = content.filter(({ sl, i }) => {
    if (sl.illus) return false;
    if (taken.has(i - 1) || taken.has(i + 1)) return false;
    const bs = sl.blocks || [];
    if (!bs.length || !bs.every((b) => SIDE_OK.has(b.type) || (b.type === 'diagram' && (SHAPES['可並排插圖'] || []).includes(b.kind) && !sl.strip))) return false;
    return bs.every((b) => !(b.type === 'flow' && (b.steps || []).length > 3) && !(b.type === 'timeline' && (b.items || []).length > 4) && !(b.type === 'cards' && (b.items || []).length > 4));
  }).map(({ sl, i }) => `slides[${i}]「${sl.title}」`);
  const need = n >= 5 ? Math.max(0, floor - k) : 0;
  const info = `插圖計畫：內容頁 ${n} 頁 → 需要 ${floor}–${hi} 張${exempt ? '（圖解頁占 40% 以上，下限放寬為 1 張）' : ''}；目前 ${k} 張${need ? `，還差 ${need} 張` : ''}。` +
    (candidates.length && (need || k < hi) ? `\n  可放插圖的候選頁（隔頁挑，優先選抽象概念、案例開場、轉折、對照取捨頁）：\n   - ${candidates.join('\n   - ')}` : '');
  return { problems, notes, info, range: [lo, hi], count: k, need, candidates };
}

module.exports = { analyze, rangeFor, SIDE_W };

if (require.main === module) {
  const fs = require('fs'), path = require('path');
  const f = process.argv[2];
  if (!f) { console.error('用法：node illus_rules.js spec.json'); process.exit(2); }
  const spec = JSON.parse(fs.readFileSync(f, 'utf8')), dir = path.dirname(path.resolve(f));
  const r = analyze(spec, { fileOf: (x) => path.resolve(dir, x), exists: fs.existsSync });
  console.log(r.info);
  r.notes.forEach((m) => console.log('注意：' + m));
  r.problems.forEach((m) => console.log('必修：' + m));
  process.exit(r.problems.length ? 1 : 0);
}

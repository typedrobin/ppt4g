// meta.deckTerms：這份簡報自己的專有名詞清單（生成時期、每份簡報各自列）。
// 檢查每個詞「第一次出現的那頁」畫面上有沒有就地註解；沒有就是必修（v9.31 起擋建置）。v9.31.3：該頁正文（不含橫幅 strip）也必須用到這個詞，只在橫幅解釋一個沒人用的詞是必修。v10.24：第一次出現的詞在橫幅或重點句寫成定義句是必修（這兩處留給結論），註解改放括號或圖解 sub。
'use strict';
const MAX_NEW = 2;   // 一頁最多引入幾個新名詞（第一個內容頁固定是 0）
const SKIP = new Set(['notes', 'ask', 'bridge', 'icon', 'kind', 'type', 'variant', 'accent', 'svg', 'alt', 'file', 'section', 'layout', 'illus', 'plan']);
function strings(x, out, skipStrip) {
  if (typeof x === 'string') out.push(x);
  else if (Array.isArray(x)) x.forEach((v) => strings(v, out, skipStrip));
  else if (x && typeof x === 'object') Object.keys(x).forEach((k) => { if (!SKIP.has(k) && !(skipStrip && k === 'strip')) strings(x[k], out, skipStrip); });
  return out;
}
const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function annotated(term, gloss, sl, texts) {
  const t = esc(term);
  if (texts.some((s) => new RegExp(t + '\\s*[（(][^）)]{2,}[）)]', 'i').test(s))) return true;                 // RAG（先找資料再回答）
  if (texts.some((s) => new RegExp(t + '[^。\\n]{0,30}(是|指|代表|即|＝|=|：|:|意思)', 'i').test(s))) return true; // RAG 是…／token：…
  const g = String(gloss || '').replace(/\s/g, '');
  if (g.length >= 4 && texts.some((s) => s.replace(/\s/g, '').includes(g))) return true;                      // 畫面上有清單裡的白話解釋
  for (const b of sl.blocks || []) if (b.type === 'table' && Array.isArray(b.rows))                              // 名詞速查表：詞獨占一格、同列還有解釋
    if (b.rows.some((r) => Array.isArray(r) && r.length >= 2 && r.some((c) => String(c).trim().toLowerCase() === term.toLowerCase()))) return true;
  return false;
}
// v10.2.0（A3）：命名不一致。清單裡的詞（meta.deckTerms 的鍵）在畫面上若換了寫法（大小寫、全半形、空白、連字號、底線不同）就是必修：
// 同一個詞整份簡報只用一種寫法，觀眾才不會以為是兩個東西。比對時先把兩邊正規化（NFKC、轉小寫、去空白與連字號），再拿命中處的原文與清單寫法比；
// 英數開頭或結尾的詞要求前後不是英數（RAG 不會誤中 storage，也不會誤中 AgenticRAG）。換成另一個說法要靠 meta.naming（見下方 naming），兩邊都沒列的由審稿者判斷。
const SEP = /[\s\-_\u2010-\u2015\u00b7\u30fb]/, ALNUM = /[a-z0-9]/;
function nrm(s) {
  let t = ''; const map = [];
  for (let i = 0; i < s.length; i++) for (const c of s[i].normalize('NFKC').toLowerCase()) { if (SEP.test(c)) continue; t += c; map.push(i); }
  return { t, map };
}
function nameVariants(terms, slides, texts, pageOf) {
  const errors = [];
  for (const term of Object.keys(terms)) {
    const nt = nrm(term).t; if (nt.length < 2) continue;
    const found = new Map();   // 變體寫法 → 頁碼集合
    texts.forEach((list, j) => list.forEach((str) => {
      const n = nrm(str); let from = 0, at;
      while ((at = n.t.indexOf(nt, from)) >= 0) {
        from = at + 1;
        if (ALNUM.test(nt[0]) && at > 0 && ALNUM.test(n.t[at - 1])) continue;
        const end = at + nt.length; if (ALNUM.test(nt[nt.length - 1]) && end < n.t.length && ALNUM.test(n.t[end])) continue;
        const orig = str.slice(n.map[at], n.map[end - 1] + 1);
        if (orig !== term) { if (!found.has(orig)) found.set(orig, new Set()); found.get(orig).add(pageOf(slides[j].i)); }
      }
    }));
    if (found.size) errors.push(`命名不一致（必修）：清單裡的「${term}」在畫面上還有別的寫法：${[...found].map(([v, pg]) => `「${v}」（第 ${[...pg].join('、')} 頁）`).join('、')}；整份簡報同一個詞只用一種寫法，其餘改成「${term}」`);
  }
  return errors;
}
// 回傳 { errors:[…格式錯誤與術語預算], warnings:[…], budget:[{page, terms}] }；pageOf(i) 把 slides 索引換成簡報頁碼
// 術語預算（v9.30）：每頁「第一次出現」的清單詞數，有沒有註解都算；第一個內容頁必須是 0 個，其他頁最多 2 個（見 MAX_NEW）
function check(spec, pageOf) {
  const terms = (spec.meta || {}).deckTerms, errors = [], warnings = [];
  if (terms === undefined) return { errors, warnings, absent: true };
  if (!terms || typeof terms !== 'object' || Array.isArray(terms) || !Object.keys(terms).length || !Object.values(terms).every((v) => typeof v === 'string' && v.trim()))
    return { errors: ['meta.deckTerms：必須是 { "專有名詞": "一句白話解釋" } 且每項都有解釋'], warnings, absent: false };
  const slides = (spec.slides || []).map((sl, i) => ({ sl, i })).filter(({ sl }) => sl.layout !== 'section');
  const texts = slides.map(({ sl }) => strings(sl, []));
  const body = slides.map(({ sl }) => strings(sl, [], true));   // 正文＝不含橫幅（strip）；只出現在橫幅不算「這頁用到這個詞」
  const intro = slides.map(() => []);
  for (const [term, gloss] of Object.entries(terms)) {
    const k = slides.findIndex((_, j) => texts[j].some((s) => s.toLowerCase().includes(term.toLowerCase())));
    if (k < 0) { warnings.push(`「${term}」在畫面上從未出現（只在備忘稿？或清單多列了）；觀眾看不到就不必列，若是這份簡報的關鍵詞請放進畫面並加註解`); continue; }
    intro[k].push(term);
    if (!body[k].some((x) => x.toLowerCase().includes(term.toLowerCase()))) { errors.push(`第 ${pageOf(slides[k].i)} 頁：「${term}」只出現在橫幅註解，這頁的標題、副標與內文都沒用到（必修）；請把它放進標題或內文，或移到真正用到它的頁面再解釋`); continue; }
    if (!annotated(term, gloss, slides[k].sl, texts[k])) errors.push(`第 ${pageOf(slides[k].i)} 頁：「${term}」第一次出現沒有就地註解（必修）；依序選一種：①在標題、重點句或卡片內文用括號寫成「${term}（${gloss}）」；②寫進圖解節點的 sub 說明行（解釋太長就把 deckTerms 的解釋寫短）；③觀眾本來就懂的詞從 deckTerms 拿掉。橫幅（strip）與重點句（lead）要寫這頁的結論，不要寫成名詞解釋`);
    // v10.24：橫幅與重點句是「所以呢」的位置。第一次出現的詞在這兩處寫成定義句（「詞＋是／指／代表／：…」開頭）是必修，
    // 否則結論被名詞解釋擠掉（實際做過的簡報裡常見這種情況）。括號夾在結論句中間（「用路由器（依任務挑模型）…」）不擋。
    const sl = slides[k].sl, re = new RegExp('^' + esc(term) + '\\s*(是|指|代表|即|就是|意思是|＝|=|：|:)', 'i');
    for (const [name, v] of [['橫幅（strip）', sl.strip], ['重點句（lead）', sl.lead]]) {
      const t = typeof v === 'string' ? v : (v && typeof v === 'object' && typeof v.text === 'string' ? v.text : '');
      if (re.test(t.trim())) errors.push(`第 ${pageOf(slides[k].i)} 頁：${name}「${t.trim()}」寫成「${term}」的名詞解釋（必修，v10.24）；這個位置要寫這頁的結論（所以呢），名詞解釋改用括號放進標題、重點句或內文（如「…${term}（${gloss}）…」），或寫進圖解節點的 sub，觀眾本來就懂的詞從 deckTerms 拿掉`);
    }
  }
  errors.push(...nameVariants(terms, slides, texts, pageOf));
  const budget = [];
  intro.forEach((list, j) => {
    const page = pageOf(slides[j].i);
    if (list.length) budget.push({ page, terms: list });
    if (j === 0 && list.length >= 1) errors.push(`術語預算：第 ${page} 頁是第一個內容頁，卻引入 ${list.length} 個新名詞（${list.join('、')}）；開場頁先用白話講「這份簡報在解什麼問題」（meta.problem），名詞留到後面的頁面再引入`);
    else if (list.length > MAX_NEW) errors.push(`術語預算：第 ${page} 頁一次引入 ${list.length} 個新名詞（${list.join('、')}），上限 ${MAX_NEW} 個；把其中幾個移到別頁，或先用白話描述`);
  });
  return { errors, warnings, absent: false, budget };
}
// 議題 #9：全簡報統一用語 meta.naming：{ "統一用的詞": ["不要用的說法", …] }，沒有容易混用的詞就寫 "無"。不要用的說法出現在畫面任何地方就是必修。
// 比對方式與 nameVariants 相同（不分大小寫、全半形、空白、連字號；英數詞要求前後不是英數）；先遮掉統一用的詞，「客服中心」才不會被不要用的「客服」誤中。
function naming(spec, pageOf) {
  const m = spec.meta || {}, v = m.naming, errors = [];
  if (typeof v === 'string' && v.trim() === '無') return { errors, pairs: [] };
  const how = '寫成 { "統一用的詞": ["不要用的說法"] }，例如 {"召回率":["命中率"]}；整份真的沒有容易混用的詞，才寫 "無"';
  if (v === undefined || !v || typeof v !== 'object' || Array.isArray(v) || !Object.keys(v).length) return { errors: [`meta.naming（全簡報統一用語）：必填，${how}${v === undefined ? '。以前做的簡報沒有這一欄，補上才能重新建置' : ''}`], pairs: [] };
  const pairs = Object.entries(v), used = new Map(pairs.map(([k]) => [nrm(k).t, k]));
  for (const [good, bads] of pairs) {
    if (!good.trim() || !Array.isArray(bads) || !bads.length || !bads.every((b) => typeof b === 'string' && nrm(b).t.length >= 2)) { errors.push(`meta.naming 的「${good}」：要列出至少一個不要用的說法（每個至少 2 字）；${how}`); continue; }
    bads.forEach((b) => { if (used.has(nrm(b).t)) errors.push(`meta.naming：「${b}」被列為不要用的說法，卻也是統一用的詞「${used.get(nrm(b).t)}」；同一個詞只能是其中一種`); });
  }
  if (errors.length) return { errors, pairs };
  const cl = m.closing && typeof m.closing === 'object' ? m.closing : {}, cv = m.cover || {};
  const places = [['封面', strings([cv.title, cv.sub], [])], ['大綱（章節名稱）', strings(m.sections || [], [])], ['結尾頁', strings([cl.sub, cl.qa], [])]];
  (spec.slides || []).forEach((sl, i) => places.push([`第 ${pageOf(i)} 頁`, strings(sl, [])]));
  const goods = [...used.keys()].filter(Boolean).sort((a, b) => b.length - a.length);
  for (const [good, bads] of pairs) for (const bad of bads) {
    const nb = nrm(bad).t, hit = [];
    for (const [where, list] of places) if (list.some((str) => {
      let t = nrm(str).t; goods.forEach((g) => { t = t.split(g).join('\u0000'.repeat(g.length)); });
      for (let at = t.indexOf(nb); at >= 0; at = t.indexOf(nb, at + 1)) {
        if (ALNUM.test(nb[0]) && at > 0 && ALNUM.test(t[at - 1])) continue;
        const end = at + nb.length; if (ALNUM.test(nb[nb.length - 1]) && end < t.length && ALNUM.test(t[end])) continue;
        return true;
      }
      return false;
    })) hit.push(where);
    if (hit.length) errors.push(`統一用語（必修）：${hit.join('、')}用了「${bad}」，整份簡報統一叫「${good}」（meta.naming）；改成「${good}」。如果指的不是同一個東西，就把 meta.naming 裡的說法寫得更完整，或拿掉它`);
  }
  return { errors, pairs };
}
module.exports = { check, naming, MAX_NEW, strings };

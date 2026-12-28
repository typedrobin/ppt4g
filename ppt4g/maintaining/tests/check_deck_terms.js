// meta.deckTerms 首次出現註解檢查：正向、反向、格式錯誤。用法：node maintaining/tests/check_deck_terms.js
const path = require('path');
const { check } = require(path.join(__dirname, '..', '..', 'deck_terms.js'));
const ann = (r) => r.errors.filter((m) => m.includes('就地註解'));
let bad = 0; const eq = (name, ok) => { if (!ok) { console.log('FAIL ' + name); bad = 1; } };
const pg = (i) => i + 3;
const mk = (terms, slides) => ({ meta: { deckTerms: terms }, slides });
// 沒提供 → absent
eq('未提供應標 absent', check({ meta: {}, slides: [] }, pg).absent === true);
// 格式錯誤
eq('空物件應報錯', check(mk({}, []), pg).errors.length === 1);
eq('值非字串應報錯', check(mk({ RAG: 1 }, []), pg).errors.length === 1);
eq('陣列應報錯', check(mk(['RAG'], []), pg).errors.length === 1);
// 第一次出現沒註解 → 必修（v9.31），且指向第一次出現的頁
let r = check(mk({ RAG: '先找資料再回答的做法' }, [{ title: 'A', lead: '無關', blocks: [] }, { title: 'RAG 先搜尋再生成', lead: '候選固定', blocks: [] }, { title: '再提 RAG', lead: 'x', blocks: [] }]), pg);
eq('未註解應報必修並指向第 4 頁', ann(r).length === 1 && ann(r)[0].includes('第 4 頁') && ann(r)[0].includes('必修') && r.warnings.length === 0);
// 括號註解通過
r = check(mk({ RAG: '先找資料再回答的做法' }, [{ title: 'RAG（先找資料再回答）的限制', lead: 'x', blocks: [] }]), pg);
eq('括號註解應通過', ann(r).length === 0 && r.warnings.length === 0);
// 「是」句型通過
r = check(mk({ token: '模型處理文字的計量單位' }, [{ title: 'token 是模型處理文字的單位', lead: 'x', blocks: [] }]), pg);
eq('「是」句型應通過', ann(r).length === 0 && r.warnings.length === 0);
// 畫面有清單的白話解釋原文通過
r = check(mk({ token: '模型處理文字的計量單位' }, [{ title: 't', lead: 'x', blocks: [{ type: 'cards', items: [{ head: 'token', body: '模型處理文字的計量單位，約半個字' }] }] }]), pg);
eq('白話解釋原文應通過', ann(r).length === 0 && r.warnings.length === 0);
// 名詞速查表通過
r = check(mk({ 召回率: '找回了多少正確文件' }, [{ title: 't', lead: 'x', blocks: [{ type: 'table', rows: [['名詞', '白話'], ['召回率', '找回了多少正確文件']] }] }]), pg);
eq('速查表應通過', ann(r).length === 0 && r.warnings.length === 0);
// 只在備忘稿出現 → 視為從未出現
r = check(mk({ RAG: '先找資料再回答' }, [{ title: 't', lead: 'x', notes: 'RAG 是什麼', blocks: [] }]), pg);
eq('只在備忘稿應提示從未出現', r.warnings.length === 1 && r.warnings[0].includes('從未出現'));
// 章節頁不算
r = check(mk({ RAG: '先找資料再回答' }, [{ layout: 'section', title: 'RAG', desc: 'x' }, { title: 'RAG（先找資料再回答）', lead: 'x', blocks: [] }]), pg);
eq('章節頁不算首次出現', ann(r).length === 0 && r.warnings.length === 0);
// 英文不分大小寫
r = check(mk({ rag: '先找資料再回答' }, [{ title: 'RAG 先搜尋', lead: 'x', blocks: [] }]), pg);
eq('不分大小寫仍應報必修', ann(r).length === 1);
// ---- v9.30 術語預算：每頁最多引入 2 個新名詞，第一個內容頁 0 個（有沒有註解都算）----
const T3 = { 甲: '甲的白話', 乙: '乙的白話', 丙: '丙的白話' };
r = check(mk({ 甲: '甲的白話' }, [{ title: '甲（甲的白話）', lead: 'x', blocks: [] }]), pg);
eq('第一個內容頁引入 1 個詞（有註解）仍應報錯', r.errors.length === 1 && r.errors[0].includes('第一個內容頁'));
r = check(mk({ 甲: '甲的白話' }, [{ layout: 'section', title: '甲', desc: 'x' }, { title: '無名詞', lead: 'x', blocks: [] }, { title: '甲是甲的白話', lead: 'x', blocks: [] }]), pg);
eq('章節頁不算第一個內容頁、第二頁引入 1 個詞應通過', r.errors.length === 0 && r.budget.length === 1);
r = check(mk(T3, [{ title: '無名詞', lead: 'x', blocks: [] }, { title: '甲是甲的白話', lead: '再看乙（乙的白話）', blocks: [] }]), pg);
eq('一頁引入 2 個詞應通過', r.errors.length === 0 && r.budget[0].terms.length === 2);
r = check(mk(T3, [{ title: '無名詞', lead: 'x', blocks: [] }, { title: '甲是甲的白話', lead: '再看乙（乙的白話）', blocks: [{ type: 'cards', items: [{ head: '丙', body: '丙是丙的白話' }] }] }]), pg);
eq('一頁引入 3 個詞（都有註解）應報錯並指出上限', r.errors.length === 1 && r.errors[0].includes('上限 2') && r.errors[0].includes('3 個'));
r = check(mk(T3, [{ title: '無名詞', lead: 'x', blocks: [] }, { title: '甲是甲的白話', lead: 'x', blocks: [] }, { title: '乙是乙的白話', lead: '再看丙（丙的白話）', blocks: [] }]), pg);
eq('詞分散在不同頁應通過', r.errors.length === 0 && r.budget.length === 2);
r = check(mk({ 甲: '甲的白話' }, [{ title: '無名詞', lead: 'x', notes: '甲 甲 甲', blocks: [] }, { title: 'y', lead: 'x', blocks: [] }]), pg);
eq('只在備忘稿出現的詞不算預算', r.errors.length === 0 && r.budget.length === 0);
// ---- v9.31：未註解是必修，且與術語預算各自獨立 ----
r = check(mk(T3, [{ title: '無名詞', lead: 'x', blocks: [] }, { title: '甲是甲的白話', lead: '乙', blocks: [] }]), pg);
eq('一頁兩個詞、其中一個沒註解：只報未註解、不報預算', ann(r).length === 1 && ann(r)[0].includes('「乙」') && r.errors.length === 1);
r = check(mk({ 甲: '甲的白話' }, [{ title: '無名詞', lead: 'x', blocks: [] }, { title: '甲', lead: 'x', blocks: [] }, { title: '再提甲是甲的白話', lead: 'x', blocks: [] }]), pg);
eq('只有第一次出現要註解，之後頁有註解也不能補救', ann(r).length === 1 && ann(r)[0].includes('第 4 頁'));
r = check(mk({ 甲: '甲的白話' }, [{ title: '無名詞', lead: 'x', blocks: [] }, { title: '甲（甲的白話）', lead: 'x', blocks: [] }, { title: '再提甲', lead: 'x', blocks: [] }]), pg);
eq('第一次出現有註解、之後不用再註解', r.errors.length === 0);
// v9.31.3：詞只出現在橫幅（strip）→ 必修；放進標題、內文或名詞速查表則通過
const F = { title: '開場', lead: 'x', blocks: [] };
const only = (r) => r.errors.filter((m) => m.includes('只出現在橫幅'));
r = check(mk({ RAG: '先找資料再回答的做法' }, [F, { title: '搜一次就交卷', lead: '挑錯就沒救', strip: 'RAG＝先找資料再回答', blocks: [] }]), pg);
eq('詞只在橫幅應報必修並指向第 4 頁', only(r).length === 1 && only(r)[0].includes('第 4 頁') && only(r)[0].includes('必修'));
r = check(mk({ RAG: '先找資料再回答的做法' }, [F, { title: 'RAG（先找資料再回答）搜一次就交卷', lead: '挑錯就沒救', strip: '所以檢索那一步最值得投資', blocks: [] }]), pg);
eq('詞在標題括號註解、橫幅寫結論應通過', r.errors.length === 0);
r = check(mk({ RAG: '先找資料再回答的做法' }, [F, { title: 't', lead: 'x', strip: '只搜一次就交卷，錯了沒救', blocks: [{ type: 'diagram', kind: 'cycle', steps: [{ label: 'RAG', sub: '先找資料再回答的做法' }] }] }]), pg);
eq('詞在圖解節點、sub 寫清單解釋應通過', r.errors.length === 0);
r = check(mk({ RAG: '先找資料再回答的做法' }, [F, { title: 't', lead: 'x', blocks: [{ type: 'table', rows: [['名詞', '白話'], ['RAG', '先找資料再回答']] }] }]), pg);
eq('名詞速查表獨立格子算正文', r.errors.length === 0);
// v10.24：第一次出現的詞，在同一頁的橫幅或重點句寫成定義句是必修（這兩處留給結論）；括號夾在句中、不是第一次出現、較長的詞都不擋
const df = (r) => r.errors.filter((m) => m.includes('名詞解釋（必修，v10.24）'));
const G = { RAG: '先找資料再回答的做法' };
r = check(mk(G, [F, { title: 'RAG 搜一次就交卷', lead: '挑錯就沒救', strip: 'RAG＝先找資料再回答', blocks: [] }]), pg);
eq('橫幅寫「詞＝…」應報必修並指向第 4 頁', df(r).length === 1 && df(r)[0].includes('第 4 頁') && df(r)[0].includes('橫幅') && r.errors.length === 1);
r = check(mk(G, [F, { title: 'RAG 搜一次就交卷', lead: '挑錯就沒救', strip: { text: 'RAG 是先找資料再回答的做法', color: 'risk' }, blocks: [] }]), pg);
eq('物件形式橫幅寫「詞 是…」應報必修', df(r).length === 1);
r = check(mk(G, [F, { title: 'RAG 搜一次就交卷', lead: 'rag：先找資料再回答的做法', blocks: [] }]), pg);
eq('重點句寫「詞：…」（不分大小寫）應報必修', df(r).length === 1 && df(r)[0].includes('重點句'));
r = check(mk(G, [F, { title: 'RAG 搜一次就交卷', lead: 'RAG 就是先找資料再回答', strip: 'RAG 指先找資料再回答的做法', blocks: [] }]), pg);
eq('橫幅與重點句都寫定義句應各報一次', df(r).length === 2);
r = check(mk(G, [F, { title: '搜一次就交卷', lead: 'x', strip: '所以 Copilot 用 RAG（先找資料再回答的做法）就夠', blocks: [{ type: 'cards', items: [{ head: 'RAG 的限制', body: '只搜一次' }] }] }]), pg);
eq('括號夾在橫幅結論句中間應通過', df(r).length === 0 && r.errors.length === 0);
r = check(mk(G, [F, { title: 'RAG（先找資料再回答）', lead: 'x', blocks: [] }, { title: '再看 RAG', lead: 'x', strip: 'RAG 是先找資料再回答的做法', blocks: [] }]), pg);
eq('不是第一次出現的頁不擋', df(r).length === 0);
r = check(mk({ token: '計費單位', 'token 資本': '累積下來的 AI 資源' }, [F, { title: 'token（計費單位）會累積成 token 資本', lead: 'x', strip: 'token 資本：花在 AI 上、累積成知識', blocks: [] }]), pg);
eq('較長的詞開頭不算短詞的定義句，但長詞本身要擋', df(r).length === 1 && df(r)[0].includes('「token 資本」'));
// v10.2.0（A3）：命名不一致——清單裡的詞在畫面上換了寫法（大小寫、全半形、空白、連字號）是必修；不誤中較長的詞或英文單字內部
const nm = (r) => r.errors.filter((m) => m.includes('命名不一致'));
const Fa = { title: 'AgenticRAG（會自己回頭找的做法）', lead: 'x', blocks: [] };
r = check(mk({ AgenticRAG: '會自己回頭找的做法' }, [Fa, { title: 'Agentic RAG 的成效', lead: 'x', blocks: [] }]), pg);
eq('空白寫法應報命名不一致並指向第 4 頁', nm(r).length === 1 && nm(r)[0].includes('「Agentic RAG」') && nm(r)[0].includes('第 4 頁') && nm(r)[0].includes('必修'));
r = check(mk({ AgenticRAG: '會自己回頭找的做法' }, [Fa, { title: 'x', lead: 'agenticrag 的成效', blocks: [] }]), pg);
eq('大小寫寫法應報命名不一致', nm(r).length === 1 && nm(r)[0].includes('「agenticrag」'));
r = check(mk({ RAG: '先找資料再回答的做法' }, [{ title: 'RAG（先找資料再回答的做法）', lead: 'x', blocks: [] }, { title: 'ＲＡＧ 的限制', lead: 'x', blocks: [] }]), pg);
eq('全形寫法應報命名不一致', nm(r).length === 1 && nm(r)[0].includes('「ＲＡＧ」'));
r = check(mk({ 'GPT-5-mini': '小型模型' }, [{ title: 'GPT-5-mini（小型模型）', lead: 'x', blocks: [] }, { title: 'x', lead: 'GPT5 mini 的成效', blocks: [] }]), pg);
eq('連字號與空白差異應報命名不一致', nm(r).length === 1 && nm(r)[0].includes('「GPT5 mini」'));
r = check(mk({ RAG: '先找資料再回答的做法', AgenticRAG: '會自己回頭找的做法' }, [{ title: 'RAG（先找資料再回答的做法）', lead: 'x', blocks: [] }, { title: 'AgenticRAG（會自己回頭找的做法）', lead: 'storage 與 RAG 並用', blocks: [] }]), pg);
eq('較長的詞與英文單字內部不算變體；寫法一致不報', nm(r).length === 0);
r = check(mk({ RAG: '先找資料再回答的做法' }, [{ title: 'RAG（先找資料再回答的做法）', lead: 'x', notes: 'rag 與 Rag 寫法不同', blocks: [] }]), pg);
eq('備忘稿不在檢查範圍', nm(r).length === 0);
console.log(bad ? 'check_deck_terms 未通過' : 'check_deck_terms 全部通過');
process.exit(bad);

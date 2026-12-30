#!/usr/bin/env python3
"""驗收 ppt4g 簡報：python3 check_deck.py deck.pptx
檢查：內容頁需有圖示/圖表/圖形；字型大小（<18 錯誤、18–23 警告）；頁碼只在內容頁；元素不超出頁面；
色盤白名單（投影片與圖表裡的十六進位色必須出現在 ppt4g.js 裡，否則警告；只警告；其中屬於關卡的項目見下方 BLOCKING，--gate 時會擋下）。
講者備忘稿（每份簡報都必須有：內容頁沒有備忘稿為錯誤，不在 200–300 字為警告；頁面底部、頁碼左側須有同內容的小字 notes-line）。
手繪插圖（圖片名稱或 altText 以 illus- 開頭；張數依內容頁數限制、不連續兩頁、不放在表格／圖表頁與非內容頁；只警告，不擋下）。
文字版面（v4，皆為依字數估算的警告）：標題與重點句不得超過一行；單一文字框不超過 4 行、不溢出文字框；標題不可只寫名詞（如「市場分析」）；
內容頁 6 頁以上時，結尾前要有「結論／下一步」頁；內容頁 5 頁以上要有圖解頁（流程、時間軸、對照、矩陣、圖表）。
用法：python3 check_deck.py deck.pptx [--titles] [--gate] [--spec=規格檔]（--spec：讀取 meta.numOk，放行的編號不警告）
結束碼：有錯誤 1，否則 0。"""
import sys, re, os, math, unicodedata
from collections import Counter
from pptx import Presentation
from pptx.util import Emu
from pptx.enum.shapes import MSO_SHAPE_TYPE, PP_PLACEHOLDER
from pptx.enum.text import PP_ALIGN

OK_NAMES = ('stat', 'node', 'step', 'icon-circle', 'lead-icon', 'strip', 'dg-')
NOTE_MIN, NOTE_MAX = 200, 300  # 內容頁講者備忘稿字數範圍（不含空白）
TITLE_PT, TITLE_W = 60, 17.08   # 內容頁標題字型大小（60pt；讀不到實際字級時的備用值）與版位寬（吋）；一行約 19 個中文字
PAGE_CX, CENTER_TOL = 10.0, 0.15   # 標題與重點句要水平置中（頁面寬 20 吋；文字框中心與頁面中心的容許誤差，吋）
MAX_LINES = 4                   # 單一文字框行數上限
# 關卡（--gate）：這些警告不是建議，是必修；有任何一項就回傳 3。其餘警告（洞察型標題、估算溢出等）仍只是警告。
PLACEHOLDER_RE = re.compile(r'lorem|ipsum|x{4,}|placeholder|click to|\bTBD\b|\bTODO\b|\bundefined\b|\bNaN\b|\[object Object\]|待補|請輸入|點擊此處|範例文字|此處填|佔位|在此輸入', re.I)
def _walk_shapes(shapes):
    for sh in shapes:
        yield sh
        if sh.shape_type == 6:
            yield from _walk_shapes(sh.shapes)

def flatten_groups(prs):
    """把群組（p:grpSp）攤平成頂層圖形，讓下面依圖形名稱與位置的檢查看得到群組內的圖形。
    enhance_pptx.py 建立的群組座標系與頁面相同（chOff＝off、chExt＝ext），攤平後位置不變；只改記憶體中的物件，不寫回檔案。"""
    for sl in prs.slides:
        tree = sl.shapes._spTree
        for g in [e for e in tree if e.tag.endswith('}grpSp')]:
            idx = list(tree).index(g)
            kids = [e for e in g if not e.tag.endswith('}nvGrpSpPr') and not e.tag.endswith('}grpSpPr')]
            for k in kids: tree.insert(idx, k); idx += 1
            tree.remove(g)

def all_text(slide, notes=True):
    out = []
    def walk(shapes):
        for sh in shapes:
            if sh.shape_type == MSO_SHAPE_TYPE.GROUP: walk(sh.shapes)
            if sh.has_text_frame: out.append(sh.text_frame.text)
            if getattr(sh, 'has_table', False) and sh.has_table:
                for r in sh.table.rows:
                    for c in r.cells: out.append(c.text)
    walk(slide.shapes)
    if notes and slide.has_notes_slide: out.append(slide.notes_slide.notes_text_frame.text or '')
    return '\n'.join(out)
BLOCKING = re.compile(r'插圖與「|標題超過一行|重點句超過一行|講者備忘稿|封面標題折行|封面標題超過 2 行|標題未水平置中|重點句圖示未垂直對齊|重點句未水平置中|文字溢出文字框|大綱頁缺情境插圖|大綱插圖與「|結尾頁前最後一張內容頁看不出|殘留佔位文字|下緣超出內容區')
HALF_PUNCT_RE = re.compile(r'(?<=[\u3400-\u9fff\u3040-\u30ff])[,:;?!]\s?|[,:;?!]\s?(?=[\u3400-\u9fff\u3040-\u30ff])')   # 與 make.js 的 fullwidthPunct 規則一致
# v9.32：空洞詞（只警告；詞表刻意收緊，只收「換任何公司都成立、沒說做什麼」的詞；改寫成「做什麼、代替誰做、做到什麼程度」）
VAGUE_RE = re.compile(r'賦能|無縫整合|顛覆(性|式)|數位轉型|全方位|一站式|提升效能')
GENERIC_TITLE = re.compile(r'^[^：:，,\d]{1,8}(分析|介紹|概述|簡介|概況|說明|總覽|現況|背景|摘要)$')
# ① 洞察型標題評分：有以下任一訊號就算「有洞察」
INSIGHT_STRONG = re.compile(
    r'\d'                                      # 數字（百分比、倍數、排名…）
    r'|[？?]'                                    # 問句
    r'|從.+到|不.+而|先.+再|由.+轉|比.+更|少.+多|越.+越'   # 對比或轉變結構
    r'|大幅|顯著|首次|領先|超越|勝過|取代|省下|節省|翻倍|歸零'  # 明確成果詞
    r'|不如|反而|而非|卻|但是?|才(能|值得|算|會)|就(會|失效|無法|不)|只(給|留|需|要|有|能)|不(寫|用|必|再).{1,8}只|沒有.{1,8}就'   # 對比、條件、取捨的說法
)
def two_clause(t):
    # 兩段式標題（以逗號、頓號、冒號分成兩段，每段至少 3 個字）本身就在表達「A，所以／但是 B」
    parts = [x.strip() for x in re.split(r'[，,：:；;]', t) if x.strip()]
    return len(parts) >= 2 and all(len(x.replace(' ', '')) >= 3 for x in parts)
INSIGHT_WEAK = re.compile(r'[：:，,！!]|讓|使|幫|能|可以|做到|達到|成為|解決|避免|實現|最|關鍵|核心|風險|挑戰|機會')  # 單獨出現不算洞察，只算「有立場」
INSIGHT_SIGNALS = INSIGHT_STRONG
CTA_WORDS = ('結論', '總結', '下一步', '行動', '建議', '重點回顧', 'Takeaway', 'Next')

# ② 備忘稿填充句黑名單
NOTE_FILLER = [
    r'如圖所示', r'正如前面提到', r'如前所述', r'如前文所述', r'誠如前述',
    r'如同前面說的', r'接下來我們', r'接下來來看', r'接下來請看',
    r'這頁我們看', r'這一頁', r'這張投影片',
    r'大家可以看到', r'大家看一下', r'請大家看',
    r'謝謝大家', r'以上就是', r'這就是.*全部', r'好的，那',
    r'嗯，', r'呃，', r'所以嘛', r'其實.*就是.*說',
    r'基本上就是', r'簡單來說就是說', r'也就是說，簡單說',
]
NOTE_FILLER_RE = re.compile('|'.join(NOTE_FILLER))
# 4 位以上的數字要有千分位逗號（年份、標準編號、0 開頭的號碼、英數代號、小數位除外）
THOUS_RE = re.compile(r'(?<![0-9A-Za-z_\-.,$#])(\d{4,})(?![0-9A-Za-z_\-])')
NUM_STD_RE = re.compile(r'(?:^|[^A-Za-z])(?:ISO|IEC|IEEE|RFC|CNS|EN|DIN|ANSI|ASTM|UL|JIS|GB|NIST|FIPS|ASME|SAE|CVE|CWE)(?:/[A-Z]+)*[ \u3000]?$')
NUM_YEAR_RE = re.compile(r'\s?年(?!前(?!後)|內|之久|以上|的歷史)')
NUM_OK = set()   # 規格檔 meta.numOk 放行的編號（--spec=規格檔 才讀得到；沒帶就照樣警告）
def load_num_ok(path):
    import json
    ok = (json.load(open(path, encoding='utf-8')).get('meta') or {}).get('numOk') or {}
    if isinstance(ok, dict): NUM_OK.update(n for n, why in ok.items() if isinstance(why, str) and len(re.sub(r'\s', '', why)) >= 4)   # 理由至少 4 字，與 make.js 相同
def num_is_code(text, m):   # 與 make.js 的 numIsCode 同一套規則
    n = m.group(1)
    if n in NUM_OK: return True
    if len(n) == 4 and (1900 <= int(n) <= 2100 or (int(n) >= 1000 and NUM_YEAR_RE.match(text, m.end(1)))): return True
    return n[0] == '0' or bool(NUM_STD_RE.search(text[:m.start(1)]))
def thousands_hits(text):
    return [m.group(1) for m in THOUS_RE.finditer(text) if not num_is_code(text, m)]

def is_illus(sh):
    """插圖＝圖片名稱或 altText（descr）以 illus- 開頭；圖示的 altText 是圖示名稱，不會誤判。"""
    if sh.shape_type != MSO_SHAPE_TYPE.PICTURE: return False
    if sh.name.startswith('illus-'): return True
    return any(d.startswith('illus-') for d in sh._element.xpath('.//p:cNvPr/@descr'))

def illus_range(n):
    """內容頁數 n → (下限, 上限)。1–4 頁 1–2；5–9 頁 3–4；10–15 頁 5–7；16 頁以上 6～n//2。"""
    if n <= 4: return 0, 2
    if n <= 9: return 3, 4
    if n <= 15: return 5, 7
    return 6, n // 2

def flat(text):
    return re.sub(r'\s+', ' ', text.strip())

def em(text):
    """文字寬度（單位：em）。實測校準（與 Noto Sans CJK TC 粗體比對，誤差 3% 內）：全形／中日韓字 1.0，空白 0.25，大寫字母 0.72，半形標點 0.35，其他半形 0.6。"""
    w = 0.0
    for ch in text:
        if unicodedata.east_asian_width(ch) in ('W', 'F'): w += 1.0
        elif ch.isspace(): w += 0.25
        elif 'A' <= ch <= 'Z': w += 0.72
        elif ch in ".,:;!|'`-_/()[]": w += 0.35
        else: w += 0.6
    return w

def est_lines(text, pt, width_in):
    """估算段落折行數（每段至少 1 行）；width_in 為文字框可用寬度（吋）。"""
    per_line = max(width_in * 72 / pt, 1)
    return max(1, math.ceil(em(text) / per_line))

# v10.8.0：文字框溢出估算改用「逐字量測寬度＋貪婪折行」。寬度是 LibreOffice（Noto Sans CJK TC）實際渲染量到的半形字元寬度（單位 em，正體與粗體各一份）；
# 沒量過的字退回 em() 的粗估。校準：72 個文字框，舊算法（連續填滿）56 個行數相符、16 個少估；新算法 70 個相符、0 個少估，另留 72 個樣本 68 個相符。
# 用在 tf_lines（文字溢出文字框）；v10.22 起標題、重點句、封面標題也改用 wrap_lines（粗體）；只有章節副標（警告）還用上面的 est_lines。
_W_REG = {"!": 0.323, "#": 0.555, "%": 0.921, "&": 0.68, "'": 0.278, "(": 0.338, ")": 0.338, "*": 0.467, "+": 0.555, ",": 0.278, "-": 0.347, ".": 0.278, "/": 0.392, "0": 0.555, "1": 0.555, "2": 0.555, "3": 0.555, "4": 0.555, "5": 0.555, "6": 0.555, "7": 0.555, "8": 0.555, "9": 0.555, ":": 0.278, ";": 0.278, "@": 0.946, "A": 0.608, "B": 0.657, "C": 0.638, "D": 0.688, "E": 0.589, "F": 0.552, "G": 0.689, "H": 0.728, "I": 0.293, "J": 0.535, "K": 0.646, "L": 0.543, "M": 0.812, "N": 0.723, "O": 0.742, "P": 0.633, "Q": 0.742, "R": 0.635, "S": 0.596, "T": 0.599, "U": 0.721, "V": 0.575, "W": 0.878, "X": 0.573, "Y": 0.531, "Z": 0.603, "[": 0.338, "]": 0.338, "_": 0.559, "`": 0.606, "a": 0.563, "b": 0.618, "c": 0.51, "d": 0.62, "e": 0.554, "f": 0.325, "g": 0.564, "h": 0.607, "i": 0.275, "j": 0.275, "k": 0.552, "l": 0.284, "m": 0.926, "n": 0.61, "o": 0.606, "p": 0.62, "q": 0.62, "r": 0.388, "s": 0.468, "t": 0.377, "u": 0.607, "v": 0.521, "w": 0.802, "x": 0.498, "y": 0.521, "z": 0.475, "|": 0.27}
_W_BOLD = {"!": 0.37, "#": 0.59, "%": 0.963, "&": 0.74, "'": 0.325, "(": 0.378, ")": 0.378, "*": 0.507, "+": 0.59, ",": 0.325, "-": 0.37, ".": 0.325, "/": 0.387, "0": 0.59, "1": 0.59, "2": 0.59, "3": 0.59, "4": 0.59, "5": 0.59, "6": 0.59, "7": 0.59, "8": 0.59, "9": 0.59, ":": 0.325, ";": 0.325, "@": 1.007, "A": 0.641, "B": 0.681, "C": 0.656, "D": 0.714, "E": 0.615, "F": 0.585, "G": 0.717, "H": 0.757, "I": 0.33, "J": 0.568, "K": 0.686, "L": 0.578, "M": 0.853, "N": 0.749, "O": 0.77, "P": 0.667, "Q": 0.77, "R": 0.682, "S": 0.624, "T": 0.625, "U": 0.748, "V": 0.619, "W": 0.915, "X": 0.627, "Y": 0.58, "Z": 0.613, "[": 0.378, "]": 0.378, "_": 0.567, "`": 0.626, "a": 0.591, "b": 0.644, "c": 0.527, "d": 0.644, "e": 0.581, "f": 0.372, "g": 0.597, "h": 0.64, "i": 0.304, "j": 0.306, "k": 0.604, "l": 0.315, "m": 0.964, "n": 0.641, "o": 0.626, "p": 0.644, "q": 0.644, "r": 0.436, "s": 0.495, "t": 0.421, "u": 0.637, "v": 0.576, "w": 0.863, "x": 0.562, "y": 0.574, "z": 0.511, "|": 0.296}

def char_em(ch, bold=False):
    if unicodedata.east_asian_width(ch) in ('W', 'F'): return 1.0
    w = (_W_BOLD if bold else _W_REG).get(ch)
    return w if w is not None else em(ch)

def _wrap_tokens(text, wide=''):
    """斷行單位：空白（可斷、行尾丟掉）、全形字（逐字可斷）、半形字詞（不可拆；連字號後可斷）。"""
    toks, word = [], ''
    for ch in text:
        if ch == ' ':
            if word: toks.append(('w', word)); word = ''
            toks.append(('s', ch))
        elif unicodedata.east_asian_width(ch) in ('W', 'F') or ch in wide:
            if word: toks.append(('w', word)); word = ''
            toks.append(('c', ch))
        elif ch == '-':
            word += ch; toks.append(('w', word)); word = ''
        else: word += ch
    if word: toks.append(('w', word))
    return toks

def wrap_lines(text, pt, width_in, bold=False, k=None, gap=0.0):
    """貪婪折行模擬（一個段落，至少 1 行）。k＝可用寬度折數：含半形字的行打 97 折（LibreOffice 邊界上的字會提早折行）；
    全是全形字的行不打折（每字剛好 1 em，剛好放滿一行時實測仍是一行；例如 4 個字放在剛好 4 em 寬的框）。
    gap（v10.22，標題、重點句、封面標題用）：中文與半形字相鄰（沒有空白）時每個交界加 gap em（LibreOffice 的中英自動間距，實測約 0.24 em），
    並把「—」「…」當全形字（寬 1 em；估算表沒量到、原本退回 0.6 em）；這時 k 預設 1.0（間距已另外算，不再打 97 折）。gap＝0 時行為與以前完全相同。"""
    total = 0; wide = '—…' if gap else ''
    for seg in re.split(r'[\v\n]', text) or ['']:
        kk0 = k if k is not None else (1.0 if (gap or all(unicodedata.east_asian_width(c) in ('W', 'F') or c == ' ' for c in seg)) else 0.97)
        W = max(width_in * 72 / pt * kk0, 1.0)
        cur, n, pend, prev = 0.0, 1, 0.0, None
        for kind, s in _wrap_tokens(seg, wide):
            if kind == 's': pend += 0.25; prev = None; continue
            tw = sum(1.0 if c in wide else char_em(c, bold) for c in s)
            true_cjk = kind == 'c' and s not in wide
            if gap and prev is not None and ((prev == 'w' and true_cjk) or (prev == 'cjk' and kind == 'w')): tw += gap
            prev = 'cjk' if true_cjk else ('w' if kind == 'w' else 'x')
            if cur + pend + tw <= W + 1e-9: cur += pend + tw
            else:
                if cur > 0: n += 1; cur = 0.0
                if tw > W: kk = math.ceil(tw / W); n += kk - 1; cur = tw - (kk - 1) * W
                else: cur = tw
            pend = 0.0
        total += n
    return max(total, 1)

def all_centered(tf):
    """每個有字的段落都明確設成置中。"""
    ps = [p for p in tf.paragraphs if p.text.strip()]
    return bool(ps) and all(p.alignment == PP_ALIGN.CENTER for p in ps)

def box_cx(sh):
    return ((sh.left or 0) + (sh.width or 0) / 2) / 914400

def para_pt(p, default):
    sizes = [r.font.size.pt for r in p.runs if r.font.size]
    return max(sizes) if sizes else default

def tf_lines(tf, width_in, default_pt):
    """文字框總行數與估算高度（吋；行高 1.2 倍字型大小）。v10.8.0 起逐字量測寬度、貪婪折行（見 wrap_lines）；段落內有粗體就用粗體寬度。"""
    n, hh = 0, 0.0
    for p in tf.paragraphs:
        pt = para_pt(p, default_pt); bold = any(r.font.bold for r in p.runs)
        k = wrap_lines(''.join(r.text for r in p.runs) or p.text, pt, width_in, bold)
        n += k; hh += k * pt * 1.2 / 72
    return n, hh

def note_len(slide):
    if not slide.has_notes_slide: return 0
    return len(re.sub(r'\s', '', slide.notes_slide.notes_text_frame.text or ''))

def detect_theme(path):
    """從簡報的佈景色（accent1＝primary 主色）反查是哪個配色主題；查不到回傳 None。"""
    import zipfile, json
    tj = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'themes.json')
    if not os.path.exists(tj): return None, None
    themes = json.load(open(tj, encoding='utf-8'))
    try:
        z = zipfile.ZipFile(path); x = z.read('ppt/theme/theme1.xml').decode('utf8', 'ignore')
        m = re.search(r'<a:accent1>\s*<a:srgbClr val="([0-9A-Fa-f]{6})"', x); acc1 = m.group(1).upper() if m else None
    except Exception: return None, themes
    for n, t in themes.items():
        if t['roles']['primary']['main'].upper() == acc1: return n, themes
    return None, themes

def load_palette(path=None):
    """白名單 = 該簡報配色主題的全部顏色（themes.json）＋ ppt4g.js／diagrams.js 內所有色碼經 R() 轉成該配色主題後的結果＋分類色衍生的亮面暗面。
    配色主題由簡報佈景色反查；查不到就視為色盤檢查不適用（回傳 None）。"""
    import json, subprocess
    here = os.path.dirname(os.path.abspath(__file__))
    name, themes = detect_theme(path) if path else (None, None)
    if not name: return None
    t = themes[name]; pal = set()
    def walk(o):
        if isinstance(o, str):
            if re.fullmatch(r'[0-9A-Fa-f]{6}', o): pal.add(o.upper())
        elif isinstance(o, dict):
            for v in o.values(): walk(v)
        elif isinstance(o, list):
            for v in o: walk(v)
    walk({k: v for k, v in t.items() if k != 'hue'})
    lits = set()
    for f in ('ppt4g.js', 'diagrams.js'):
        p = os.path.join(here, '..', f)
        if os.path.exists(p): lits |= {m.upper() for m in re.findall(r"['\"]([0-9A-Fa-f]{6})['\"]", open(p, encoding='utf-8').read())}
    try:
        js = "const V=require(%s);V.applyPalette(%s);console.log(JSON.stringify(%s.map(h=>V.R(h))))" % (json.dumps(os.path.join(here, '..', 'ppt4g.js')), json.dumps(name, ensure_ascii=False), json.dumps(sorted(lits)))
        env = dict(os.environ); out = subprocess.run(['node', '-e', js], capture_output=True, text=True, env=env, timeout=60)
        pal |= {x.upper() for x in json.loads(out.stdout.strip().splitlines()[-1])}
    except Exception: pal |= lits
    def mixt(h, t2, k): return ''.join('%02X' % int(int(h[i:i+2], 16) + (int(t2[i:i+2], 16) - int(h[i:i+2], 16)) * k + 0.5) for i in (0, 2, 4))
    mains = {r['main'].upper() for r in t['roles'].values()} | {t['base']['text'].upper()}
    der = set()
    for m in mains:   # 等角方塊亮面（白混）與暗面（內文色混）
        for k in (0.12, 0.14, 0.15, 0.16, 0.35, 0.45, 0.5, 0.55, 0.62, 0.85): der.add(mixt(m, "FFFFFF", k))
        for k in (0.14, 0.16, 0.2, 0.4, 0.45): der.add(mixt(m, t['base']['text'].upper(), k))
        for dk in (t['base']['title'].upper(), t['roles']['primary']['main'].upper()):
            for k in (0.14, 0.15, 0.16, 0.2, 0.4, 0.45, 0.85): der.add(mixt(m, dk.lstrip('#'), k))
    # 色塊的淺色／暗色層次（圖解、圖表的 tint）：主色與白、內文色、其他主色以 1% 為級距的混色都算同一主題的衍生色
    for m in mains:
        for k in range(5, 96):
            der.add(mixt(m, "FFFFFF", k / 100)); der.add(mixt(m, t['base']['text'].upper(), k / 100))
        for m2 in mains:
            if m2 != m: der.add(mixt(m, m2, 0.5))
    for h in der:   # 混色的進位誤差（每色頻 ±1）視為同一色
        r, g, b = (int(h[i:i+2], 16) for i in (0, 2, 4))
        for dr in (-1, 0, 1):
            for dg in (-1, 0, 1):
                for db in (-1, 0, 1): pal.add('%02X%02X%02X' % (min(255, max(0, r + dr)), min(255, max(0, g + dg)), min(255, max(0, b + db))))
    return pal

def slide_colors(slide):
    """該頁投影片與其圖表裡用到的 srgbClr，回傳 Counter。"""
    xml0 = re.sub(r'<a:gradFill\b.*?</a:gradFill>', '', slide._element.xml, flags=re.S)   # 漸層停駐點由效果後處理依主色產生，不逐一檢查
    xml0 = re.sub(r'<a:glow\b.*?</a:glow>', '', xml0, flags=re.S)
    c = Counter(m.upper() for m in re.findall(r'srgbClr val="([0-9A-Fa-f]{6})"', xml0))
    for rel in slide.part.rels.values():
        if rel.reltype.endswith('/chart') and not rel.is_external:
            blob = rel.target_part.blob.decode('utf-8', 'ignore')
            c.update(m.upper() for m in re.findall(r'srgbClr val="([0-9A-Fa-f]{6})"', blob))
    return c
def chart_axis_warns(slide):
    """圖表數值軸的範圍檢查（v9.28）：(1) 最小值與最大值只寫了一邊，另一邊交給渲染器自動算（LibreOffice 與 PowerPoint 的結果不同，PowerPoint 曾把次軸算成 24%～624%，折線掉到底部；LibreOffice 渲染看不出來）；
    (2) 軸範圍沒有涵蓋資料，超出的部分會被截掉。兩邊都沒寫＝完全交給渲染器，不算違規。只警告，回傳訊息清單（不含頁碼）。"""
    out = []; POS = {'l': '左側', 'r': '右側', 'b': '下方', 't': '上方'}
    for rel in slide.part.rels.values():
        if not rel.reltype.endswith('/chart') or rel.is_external: continue
        x = rel.target_part.blob.decode('utf-8', 'ignore')
        axes = {}
        for m in re.finditer(r'<c:valAx>(.*?)</c:valAx>', x, re.S):
            v = m.group(1); sc = re.search(r'<c:scaling>(.*?)</c:scaling>', v, re.S); sc = sc.group(1) if sc else ''
            mn = re.search(r'<c:min val="([^"]+)"', sc); mx = re.search(r'<c:max val="([^"]+)"', sc)
            pos = re.search(r'<c:axPos val="(\w)"', v)
            axes[re.search(r'<c:axId val="(\d+)"', v).group(1)] = (float(mn.group(1)) if mn else None, float(mx.group(1)) if mx else None, POS.get(pos.group(1), '') if pos else '')
        for aid, (mn, mx, pos) in axes.items():
            if (mn is None) != (mx is None):
                have = f'最小值 {mn:g}' if mn is not None else f'最大值 {mx:g}'
                out.append(f'圖表{pos}數值軸只固定了{have}、另一邊交給渲染器自動算（PowerPoint 與 LibreOffice 的結果可能不同，曾把次軸算成 24%～624%）；請同時寫明最小值與最大值')
        for m in re.finditer(r'<c:(barChart|lineChart|areaChart|radarChart)>(.*?)</c:\1>', x, re.S):
            blk = m.group(2); ids = re.findall(r'<c:axId val="(\d+)"', blk)
            if len(ids) < 2 or ids[1] not in axes: continue
            mn, mx, pos = axes[ids[1]]
            if mn is None and mx is None: continue
            grp = re.search(r'<c:grouping val="(\w+)"', blk); grp = grp.group(1) if grp else 'standard'
            if grp == 'percentStacked': continue
            sers = [[float(t) for t in re.findall(r'<c:v>(-?[\d.eE+-]+)</c:v>', sm.group(1))] for sm in re.finditer(r'<c:val>(.*?)</c:val>', blk, re.S)]
            sers = [sr for sr in sers if sr]
            if not sers: continue
            if grp == 'stacked':
                n = max(len(sr) for sr in sers)
                pos_sum = [sum(max(sr[i], 0) for sr in sers if i < len(sr)) for i in range(n)]; neg_sum = [sum(min(sr[i], 0) for sr in sers if i < len(sr)) for i in range(n)]
                lo, hi = min(neg_sum + [0]), max(pos_sum + [0])
            else:
                vals = [t for sr in sers for t in sr]; lo, hi = min(vals), max(vals)
            if (mn is not None and lo < mn - 1e-9) or (mx is not None and hi > mx + 1e-9):
                out.append(f'圖表{pos}數值軸範圍 {"-∞" if mn is None else format(mn, "g")}～{"∞" if mx is None else format(mx, "g")} 沒有涵蓋資料（{lo:g}～{hi:g}），超出的部分會被截掉')
    return out
def main(path):
    prs = Presentation(path); flatten_groups(prs); W, H = prs.slide_width, prs.slide_height
    LS = (H / 914400 - 11.25) * (0.4 / 3.75)   # 4:3 時重點句與內容區起點下移量
    errs, warns = [], []
    palette = load_palette(path)
    illus_pages, content_pages, content_text, diagram_pages = [], [], {}, []
    titles = []
    if palette is None: warns.append('找不到 ppt4g.js，略過色盤檢查')
    deck_notes_line = any(sh.name == 'notes-line' for sl in prs.slides for sh in sl.shapes)   # 整份都沒有備忘稿小字＝使用者選了 meta.notesOnSlide:false，不當作缺漏
    for i, s in enumerate(prs.slides, 1):
        lay = s.slide_layout.name; xml = s._element.xml
        content = lay == 'CONTENT'
        outline = lay == 'OUTLINE'
        cover = lay == 'COVER'   # v10：封面也要有一張情境插圖（與大綱頁同一種，不計入內容頁張數）
        if lay == 'SECTION':   # 章節頁標題 72pt 起、版位寬 10 吋，最多 2 行（v10.11，超過逐級縮到 44pt）；副標 48pt（一行約 14 個）。程式建置時也會擋，這裡再驗一次（含手作簡報）
            for sh in s.shapes:
                if not sh.has_text_frame or not sh.text_frame.text.strip() or sh.name == 'notes-line': continue
                txt = flat(sh.text_frame.text); w_in = (sh.width or 0) / 914400 or 10.0
                if sh.is_placeholder and sh.placeholder_format.type == PP_PLACEHOLDER.TITLE:
                    szs = [r.font.size.pt for p_ in sh.text_frame.paragraphs for r in p_.runs if r.font.size]   # v10.11：縮字寫在 run 上；沒寫就是母片的 72pt
                    t_pt = min(szs) if szs else 72
                    t_lines = sum(wrap_lines(p_.text, t_pt, w_in, bold=True, k=0.97) for p_ in sh.text_frame.paragraphs if p_.text.strip())   # v10.12：斷點由程式插入，逐段落算
                    if t_lines > 2: errs.append(f'第{i}頁：章節標題超過 2 行（{t_pt:.0f}pt 折成 {t_lines} 行，約 {em(txt):.1f} em，版位寬 {w_in:.1f} 吋）「{txt}」，縮到 44pt 仍放不下請改短')
                elif est_lines(txt, 48, w_in * 0.97) > 1:
                    warns.append(f'第{i}頁：章節副標超過一行（約 {em(txt):.1f} em），請確認斷行位置不在詞中間「{txt[:14]}」')
        for m in chart_axis_warns(s): warns.append(f'第{i}頁：{m}')
        has_sn = 'type="sldNum"' in xml or 'slidenum' in xml.lower()
        if content and not has_sn: warns.append(f'第{i}頁：內容頁沒有頁碼')
        if not content and has_sn: errs.append(f'第{i}頁：非內容頁不應顯示頁碼')
        pics = charts = marks = 0
        n_illus = has_tbl = 0
        notes_line = ''
        body_all = body_small = 0
        for sh in s.shapes:
            if sh.has_text_frame and sh.name != 'notes-line' or sh.name == 'notes-line':
                for hit in thousands_hits(sh.text_frame.text if sh.has_text_frame else ''):
                    warns.append(f'第{i}頁：數字 {hit} 沒有千分位逗號（數量應為 {int(hit):,}；已列在 meta.numOk 的編號不用改，加 --spec=規格檔 就不會警告）')
            if getattr(sh, 'has_table', False) and sh.has_table:
                for row in sh.table.rows:
                    for cell in row.cells:
                        for hit in thousands_hits(cell.text_frame.text): warns.append(f'第{i}頁：表格數字 {hit} 沒有千分位逗號（應為 {int(hit):,}）')
            if sh.left is not None and (sh.left < 0 or sh.top < 0 or sh.left + sh.width > W + 9525 or sh.top + sh.height > H + 9525):
                errs.append(f'第{i}頁：「{sh.name}」超出頁面')
            if sh.name == 'notes-line':
                notes_line = sh.text_frame.text; continue   # 備忘稿小字：不套用字型大小、版面規則
            if sh.shape_type == MSO_SHAPE_TYPE.PICTURE: pics += 1
            if is_illus(sh): n_illus += 1
            if getattr(sh, 'has_table', False) and sh.has_table: has_tbl += 1
            if getattr(sh, 'has_chart', False) and sh.has_chart: charts += 1
            if sh.name.startswith(OK_NAMES): marks += 1
            frames = []
            if sh.has_text_frame: frames.append(sh.text_frame)
            if getattr(sh, 'has_table', False) and sh.has_table:
                frames += [c.text_frame for r in sh.table.rows for c in r.cells]
            for tf in frames:
                for p in tf.paragraphs:
                    for r in p.runs:
                        if r.font.size and r.text.strip():
                            pt = r.font.size.pt
                            if 18 <= pt < 60 and content and sh.name != 'lead':
                                body_all += len(r.text.strip())
                                if pt < 32: body_small += len(r.text.strip())
                            if pt < 18: errs.append(f'第{i}頁：字型大小 {pt:g}pt <18「{r.text[:12]}」')
                            elif pt < 24: warns.append(f'第{i}頁：字型大小 {pt:g}pt <24「{r.text[:12]}」（限圖表標籤與註腳）')
        if content:   # 內容區下緣：任何圖形（備忘稿小字、頁碼除外）不得超過內容區底部（16:9＝9.6 吋；4:3＝13.35 吋），否則會壓到備忘稿小字
            limit = min([9.6 + (H / 914400 - 11.25)] + [sh.top / 914400 - 0.2 for sh in s.shapes if sh.name == 'notes-line' and sh.top]) + 0.05   # 小字為了避開頁尾的標誌往上移時，底線跟著上移
            for sh in s.shapes:
                if sh.name == 'notes-line' or sh.top is None or sh.height is None: continue
                if sh.is_placeholder and sh.placeholder_format.type in (PP_PLACEHOLDER.SLIDE_NUMBER, PP_PLACEHOLDER.FOOTER, PP_PLACEHOLDER.DATE): continue
                if (sh.width or 0) / 914400 > 19.0 and sh.height / 914400 > 10.5: continue   # 整頁底圖
                bot = (sh.top + sh.height) / 914400
                if bot > limit:
                    lab_ = sh.text_frame.text.strip()[:10] if sh.has_text_frame and sh.text_frame.text.strip() else sh.name
                    warns.append(f'第{i}頁：「{lab_}」下緣 {bot:.2f} 吋超出內容區底部 {limit - 0.05:.2f} 吋，會壓到備忘稿小字；請縮小圖解高度（傳 h）或減少內容')
                    break
        if content:   # 中文旁的半形標點（, : ; ? !）會顯示成「答案 ,救」這種多一個空格的斷句；make.js 會自動轉全形，手作簡報請改用全形
            for sh in s.shapes:
                if sh.name == 'notes-line' or not sh.has_text_frame: continue
                if HALF_PUNCT_RE.search(sh.text_frame.text):
                    warns.append(f'第{i}頁：中文旁有半形標點「{HALF_PUNCT_RE.search(sh.text_frame.text).group().strip()}」，請改成全形（，：；？！）')
                    break
        if content and body_all >= 20 and body_small / body_all > 0.5:
            warns.append(f'第{i}頁：{body_small*100//body_all}% 的內文小於 32pt（20 吋寬頁面建議內文 32pt 以上），請加大字型大小或精簡文字')
        if content:
            title_txt, lead_txt = '', ''
            has_named_lead = any(sh.name == 'lead' for sh in s.shapes)   # v10：ppt4g 建置的簡報一律有名稱，不必靠字級猜
            for sh in s.shapes:
                if sh.name == 'notes-line' or sh.name.startswith('stat'): continue
                if not sh.has_text_frame or not sh.text_frame.text.strip(): continue
                is_title = sh.is_placeholder and sh.placeholder_format.type == PP_PLACEHOLDER.TITLE
                tf = sh.text_frame; w_in = (sh.width or 0) / 914400
                if is_title:
                    title_txt = tf.text.strip()
                    if abs(box_cx(sh) - PAGE_CX) > CENTER_TOL or not all_centered(tf):
                        warns.append(f'第{i}頁：標題未水平置中（文字框中心 {box_cx(sh):.2f} 吋，頁面中心 {PAGE_CX:g} 吋；段落需設為置中）「{title_txt[:14]}」')
                    t_sizes = [r.font.size.pt for pp in tf.paragraphs for r in pp.runs if r.font.size and r.text.strip()]
                    if wrap_lines(title_txt, max(t_sizes) if t_sizes else TITLE_PT, w_in or TITLE_W, bold=True, gap=0.24) > 1:   # v10.22：逐字量測寬度的貪婪折行（原 est_lines 連續填滿，剛好折行時會少估）
                        warns.append(f'第{i}頁：標題超過一行（60pt 約 19 字；V.page 會自動縮到最小 48pt，約 24 字，再長就必須改寫）「{title_txt[:14]}」')
                    if GENERIC_TITLE.match(title_txt):
                        warns.append(f'第{i}頁：標題偏名詞「{title_txt}」，建議改成洞察型（寫出觀點或數字）')
                    # ① 洞察型標題：超過 4 個字、沒有數字或動詞訊號就警告
                    elif len(title_txt.replace(' ', '')) > 4 and not INSIGHT_STRONG.search(title_txt) and not two_clause(title_txt):
                        hint = '只有立場詞、沒有具體對比或數字' if INSIGHT_WEAK.search(title_txt) else '缺乏洞察訊號'
                        warns.append(f'第{i}頁：標題「{title_txt}」{hint}（提示：加入數字、對比、問句、兩段式或明確成果，讓觀眾一眼知道結論；不必為了通過檢查硬塞數字）')
                    continue
                if not sh.shape_type == MSO_SHAPE_TYPE.TEXT_BOX and not (sh.shape_type == MSO_SHAPE_TYPE.AUTO_SHAPE): continue
                sizes = [r.font.size.pt for p in tf.paragraphs for r in p.runs if r.font.size and r.text.strip()]
                if not sizes or w_in <= 0: continue
                # 重點句：以物件名稱 lead 為準。v10 起內容區上緣會隨「有沒有重點句」移動（3.35／2.20 吋），
                # 內容裡的大字會落在以前的重點句帶裡，所以只有「整頁都沒有 lead 物件」的外來簡報才退回用字級與位置推測。
                if (sh.name == 'lead' or (not has_named_lead and max(sizes) >= 56 and (sh.top or 0) / 914400 <= 3.1 + LS)) and len(tf.paragraphs) == 1:
                    lead_txt = tf.text.strip()
                    if abs(box_cx(sh) - PAGE_CX) > CENTER_TOL or not all_centered(tf):
                        warns.append(f'第{i}頁：重點句未水平置中（文字框中心 {box_cx(sh):.2f} 吋，頁面中心 {PAGE_CX:g} 吋；段落需設為置中）「{lead_txt[:14]}」')
                    if wrap_lines(lead_txt, max(sizes), w_in, bold=True, gap=0.24) > 1:   # v10.22：同上
                        warns.append(f'第{i}頁：重點句超過一行（48pt 約 24 字、帶圖示約 21 字；V.page 會自動縮到最小 40pt，約 29／25 字，再長就必須改寫）「{lead_txt[:14]}」')
                    continue
                n_l, h_est = tf_lines(tf, w_in, max(sizes))
                if n_l > MAX_LINES and sh.name != 'strip':
                    warns.append(f'第{i}頁：文字框約 {n_l} 行，超過 {MAX_LINES} 行「{flat(tf.text)[:10]}」（拆頁、刪字或改成卡片）')
                if sh.height and h_est > sh.height / 914400 * 1.08 + 0.05:
                    # v10.8.0：估算的行數多出框放得下的行數至少 1 整行（且不只一行）是必修；其餘（框只比單行字略矮、差不到 1 行）仍是警告。
                    # 單行字不擋：框高低於一行高度時，字形仍畫在框內（實測單行字形底部約 1.29 倍字級，框高比行高小 20% 也沒有溢出）。
                    line_h = max(sizes) * 1.2 / 72; extra = (h_est - sh.height / 914400) / line_h
                    if n_l >= 2 and extra >= 0.99:
                        warns.append(f'第{i}頁：文字溢出文字框（估 {n_l} 行約 {h_est:.1f} 吋，框高 {sh.height / 914400:.1f} 吋，多出約 {extra:.1f} 行）「{flat(tf.text)[:10]}」；請縮短文字、加大文字框或拆頁')
                    else:
                        warns.append(f'第{i}頁：文字可能溢出文字框（估 {h_est:.1f} 吋 > 框高 {sh.height / 914400:.1f} 吋）「{flat(tf.text)[:10]}」')
            if title_txt and lead_txt:
                bg = lambda t: {t[k:k+2] for k in range(len(t) - 1)}
                a, b = bg(re.sub(r'\W', '', title_txt)), bg(re.sub(r'\W', '', lead_txt))
                if a and b and len(a & b) / min(len(a), len(b)) > 0.6:
                    warns.append(f'第{i}頁：標題與重點句內容重複（標題是結論，重點句應補充數字或場景）')
            titles.append((i, title_txt, lead_txt))
            content_text[i] = title_txt + ' ' + lead_txt
        if i == 1:   # 封面標題不可折行：以實際字型大小估算每個段落（主標、副標）是否一行放得下，且最多 2 行
            for sh in s.shapes:
                if sh.name == 'notes-line': continue
                if sh.is_placeholder and sh.placeholder_format.type == PP_PLACEHOLDER.TITLE and sh.has_text_frame:
                    w_in = (sh.width or 0) / 914400 or 10.25
                    paras = [pg for pg in sh.text_frame.paragraphs if pg.text.strip()]
                    wrapped = [pg.text for k, pg in enumerate(paras) if wrap_lines(pg.text, para_pt(pg, 72 if k == 0 else 56), w_in, bold=True, gap=0.24) > 1]   # v10.22：同上
                    if wrapped:
                        warns.append(f'第1頁：封面標題折行（「{wrapped[0][:10]}」一行放不下，主標每行約 9 字、縮排後最多約 11 字；副標約 12 字、最多約 14 字）；封面標題不可折行，請縮短主標、副標，或把說明移到 sub')
                    if len(paras) > 2:
                        warns.append(f'第1頁：封面標題超過 2 行（{len(paras)} 行）；主標、副標各一行，其餘放進 sub')
        if content:   # v4.2 版面節奏：橫幅（strip）與上方元素至少 0.3 吋
            for st in [x for x in s.shapes if x.name == 'strip']:
                st_top = st.top / 914400; best = None
                for sh in s.shapes:
                    if sh.name == 'notes-line': continue
                    try:
                        if sh is st or sh.name == 'strip' or sh.top is None or sh.height is None or sh.left is None: continue
                        top = sh.top / 914400; bot = (sh.top + sh.height) / 914400
                        if top >= st_top - 0.01 or top < 3.6 + LS: continue
                        if sh.left + sh.width <= st.left or sh.left >= st.left + st.width: continue
                        best = bot if best is None else max(best, bot)
                    except Exception: continue
                if best is not None and st_top - best < 0.3:
                    warns.append(f'第{i}頁：橫幅與上方元素間距 {st_top - best:.2f} 吋，小於 0.3 吋（太擠；用 strip 選項或 V.footStrip 自動排版）')
        if content:   # v4.2：同級圖形（節點、卡片、階梯…）不可貼在一起：相鄰間距 <0.12 吋視為太擠
            names = ('dg-node', 'dg-part', 'dg-chip', 'dg-step', 'dg-pyr', 'card', 'step', 'stat')
            rs = []
            for sh in s.shapes:
                if sh.name == 'notes-line': continue
                try:
                    if sh.name in names and sh.width and sh.height: rs.append((sh.left / 914400, sh.top / 914400, (sh.left + sh.width) / 914400, (sh.top + sh.height) / 914400))
                except Exception: pass
            bad = 0
            for a in range(len(rs)):
                for b in range(a + 1, len(rs)):
                    A, B = rs[a], rs[b]
                    gx = max(B[0] - A[2], A[0] - B[2]); gy = max(B[1] - A[3], A[1] - B[3])
                    ox = min(A[2], B[2]) - max(A[0], B[0]); oy = min(A[3], B[3]) - max(A[1], B[1])
                    if (0 <= gx < 0.12 and oy > 0.2) or (0 <= gy < 0.12 and ox > 0.2):
                        bad += 1
            if bad: warns.append(f'第{i}頁：{bad} 組相鄰圖形間距小於 0.12 吋（貼太近；同級圖形間距至少 0.25 吋，雙欄小標籤 0.14 吋）')
        if content:
            vg = sorted(set(m_.group() for m_ in VAGUE_RE.finditer(all_text(s, notes=False))))
            if vg: warns.append(f'第{i}頁：畫面有空洞詞「{"、".join(vg)}」（換任何公司都成立；改寫成做什麼、代替誰做、做到什麼程度）')
        m = PLACEHOLDER_RE.search(all_text(s))
        if m: warns.append(f'第{i}頁：殘留佔位文字「{m.group()}」（頁面或備忘稿中），請改成實際內容')
        if palette:
            for col, n in sorted(slide_colors(s).items()):
                if col not in palette:
                    warns.append(f'第{i}頁：非色盤顏色 #{col}（{n} 處）')
        if content:
            n = note_len(s)
            if n == 0: errs.append(f'第{i}頁：內容頁沒有講者備忘稿（應 {NOTE_MIN}–{NOTE_MAX} 字）')
            elif n < NOTE_MIN: warns.append(f'第{i}頁：講者備忘稿 {n} 字，少於 {NOTE_MIN} 字')
            elif n > NOTE_MAX: warns.append(f'第{i}頁：講者備忘稿 {n} 字，多於 {NOTE_MAX} 字')
            # ② 填充句偵測
            if n:
                notes_raw = s.notes_slide.notes_text_frame.text or ''
                m = NOTE_FILLER_RE.search(notes_raw)
                if m: warns.append(f'第{i}頁：備忘稿含填充句「{m.group()}」，建議改寫為實質內容或刪除')
            if n and deck_notes_line and re.sub(r'\s', '', notes_line) != re.sub(r'\s', '', s.notes_slide.notes_text_frame.text or ''):
                warns.append(f'第{i}頁：頁面底部缺少與講者備忘稿相同的小字（notes-line），或內容不一致')
        if content and not (pics or charts or marks):
            errs.append(f'第{i}頁：內容頁缺少圖示、圖表或圖形')
        if content:   # 圖解頁的圖要佔繪圖區 70% 左右：以 dg- 物件外框對繪圖區（17.24 × 4.2 吋，有無橫幅皆以較小者為準）
            # v10：內容區上緣隨「有沒有重點句」移動（3.35／2.20 吋），門檻跟著算，否則圖解的上半部會被排除在外、佔比被低估
            zone_top = (3.35 if has_named_lead else 2.20) + LS
            dg = [x for x in s.shapes if x.name.startswith('dg-') and x.width and x.height and x.top / 914400 >= zone_top - 0.35]
            if len(dg) >= 4:
                x0 = min(x.left for x in dg) / 914400; x1 = max(x.left + x.width for x in dg) / 914400
                y0 = min(x.top for x in dg) / 914400; y1 = max(x.top + x.height for x in dg) / 914400
                has_illus = any(x.name.startswith('illus-') for x in s.shapes)   # 圖解頁放插圖時繪圖區寬度為 12.4 吋
                cov = (x1 - x0) * (y1 - y0) / ((12.4 if has_illus else 17.24) * 4.2)
                if cov < 0.6: warns.append(f'第{i}頁：圖解只佔繪圖區約 {cov*100:.0f}%（建議 70% 以上；放大節點、加寬欄距或改用更滿的圖解類型）')
        if content:
            content_pages.append(i)
            nm = [sh.name for sh in s.shapes]   # 圖解頁＝圖表、流程、時間軸、對照箭頭，或 4 張以上卡片（矩陣）
            if charts or any(x.startswith(('step', 'timeline-line', 'arrow')) for x in nm) or nm.count('card') >= 4 or sum(x.startswith('dg-') for x in nm) >= 4: diagram_pages.append(i)
        if n_illus and content:
            # 插圖外框不得壓到任何其他元素（卡片、文字、流程方塊…）。v6.3 以前只有文字互壓會被擋，圖片壓在卡片上抓不到。
            def _box(sh): return (sh.left / 914400, sh.top / 914400, (sh.left + sh.width) / 914400, (sh.top + sh.height) / 914400)
            for ill in [sh for sh in s.shapes if is_illus(sh) and sh.width and sh.height]:
                A = _box(ill)
                for sh in s.shapes:
                    if sh is ill or is_illus(sh) or sh.name == 'notes-line' or not sh.width or not sh.height or sh.left is None: continue
                    if sh.is_placeholder and sh.placeholder_format.type in (PP_PLACEHOLDER.SLIDE_NUMBER, PP_PLACEHOLDER.FOOTER, PP_PLACEHOLDER.DATE): continue
                    B = _box(sh)
                    if (B[2] - B[0]) > 19.0 and (B[3] - B[1]) > 10.5: continue   # 整頁底圖
                    ox = min(A[2], B[2]) - max(A[0], B[0]); oy = min(A[3], B[3]) - max(A[1], B[1])
                    if ox > 0.1 and oy > 0.1:
                        label = (sh.text_frame.text.strip()[:10] if sh.has_text_frame and sh.text_frame.text.strip() else sh.name)
                        errs_or = f'第{i}頁：插圖與「{label}」重疊 {ox:.1f}×{oy:.1f} 吋；主體要縮到左側 12.4 吋以內（cards／flow／compare／timeline 傳 w:11.4），或這頁不放插圖'
                        warns.append(errs_or); break
        if content:   # 重點句的圖示要與文字垂直對齊（圓圈中心與文字框中心相差 ≤ 0.08 吋）
            ld = [sh for sh in s.shapes if sh.name == 'lead' and sh.height]
            # 圖示圓圈在群組裡（enhance_pptx 會群組化），要遞迴找；群組子形狀座標與頁面相同。
            # v10：內容區上緣會隨「有沒有重點句」移動，固定 y 區間會挑錯圖示，改成由 V.lead 把圓圈命名為 lead-icon。
            ics = [sh for sh in _walk_shapes(s.shapes) if sh.name == 'lead-icon' and sh.height]
            for L in ld:
                for ic in ics:
                    dy = abs((ic.top + ic.height / 2) - (L.top + L.height / 2)) / 914400
                    if dy > 0.08: warns.append(f'第{i}頁：重點句圖示未垂直對齊（圖示中心與文字中心相差 {dy:.2f} 吋；應 ≤ 0.08）')
        if outline:   # 大綱頁一定要有情境插圖，且不得壓到項目文字；不計入內容頁插圖張數與「連續兩頁」
            if not n_illus: warns.append(f'第{i}頁：大綱頁缺情境插圖（大綱頁一定要有一張表現簡報場景的插圖）')
            def _ob(sh): return (sh.left / 914400, sh.top / 914400, (sh.left + sh.width) / 914400, (sh.top + sh.height) / 914400)
            for ill in [sh for sh in s.shapes if is_illus(sh) and sh.width and sh.height]:
                A = _ob(ill)
                for sh in s.shapes:
                    if sh is ill or is_illus(sh) or not sh.width or not sh.height or sh.left is None or not (sh.has_text_frame and sh.text_frame.text.strip()): continue
                    B = _ob(sh)
                    if min(A[2], B[2]) - max(A[0], B[0]) > 0.1 and min(A[3], B[3]) - max(A[1], B[1]) > 0.1:
                        warns.append(f'第{i}頁：大綱插圖與「{sh.text_frame.text.strip()[:10]}」重疊；項目文字要縮到插圖左側'); break
        elif n_illus:   # v10.21：封面不放插圖（v10.20），舊的「封面插圖右緣」分支已刪；封面若有插圖，落到這裡報「非內容頁不放手繪插圖」
            illus_pages.append(i)
            if not content: warns.append(f'第{i}頁：非內容頁不放手繪插圖')
            elif charts or has_tbl: warns.append(f'第{i}頁：圖表頁／表格頁不放手繪插圖')
    n = len(content_pages)
    if n >= 6 and not any(w in content_text.get(content_pages[-1], '') for w in CTA_WORDS):
        warns.append(f'第{content_pages[-1]}頁：結尾頁前最後一張內容頁看不出是「結論／下一步」（標題或重點句宜含：{"、".join(CTA_WORDS[:5])}）')
    if n >= 6 and len(diagram_pages) < 0.4 * n:
        warns.append(f'圖解頁 {len(diagram_pages)}／{n} 頁，低於 40%（圖表、流程、時間軸、對照、D.* 皆算）；請把卡片列舉頁改成有方向或關係的圖')
    if n >= 5 and not diagram_pages:
        warns.append(f'內容頁 {n} 頁，卻沒有圖解頁（流程、時間軸、對照、矩陣、圖表）；至少放 1–2 頁，用圖形表達關係')
    lo, hi = illus_range(n)
    k = len([p for p in illus_pages if p in content_pages])
    if k > hi: warns.append(f'手繪插圖 {k} 張，超過上限 {hi} 張（內容頁 {n} 頁）')
    if n >= 5 and k < lo and len(diagram_pages) < 0.4 * n: warns.append(f'手繪插圖 {k} 張，少於 {lo} 張（內容頁 {n} 頁）；若確實找不到合適頁面，交付時須說明原因')
    for a, b in zip(illus_pages, illus_pages[1:]):
        if b == a + 1: warns.append(f'第{a}、{b}頁：連續兩頁都有手繪插圖')
    if len(titles) >= 5:   # 標題與重點句容量利用率：上限是天花板不是目標；整份都偏短通常是名詞短語、沒有寫出結論
        t_avg = sum(em(t) for _, t, _ in titles) / len(titles)
        l_vals = [em(l) for _, _, l in titles if l]
        if t_avg < 11: warns.append(f'全份標題平均只有 {t_avg:.1f} em（60pt 一行約 19 em）；字數少本身不是問題；請確認標題含結論（觀點或數字），不要寫成名詞短語（建議 12–16 em）')
        if l_vals and sum(l_vals) / len(l_vals) < 14: warns.append(f'全份重點句平均只有 {sum(l_vals)/len(l_vals):.1f} em（48pt 一行約 24 em，帶圖示約 21 em）；請確認重點句補充標題未說的支撐，並給出完整結論（建議 16–21 em）')
    if '--titles' in sys.argv:
        print('── 標題／重點句清單（請自評：只看標題能否知道結論？標題與重點句是否各司其職？）')
        for pg, t, l in titles: print(f'  {pg:>2}. {t}｜{l}')
    print(f'共 {len(prs.slides)} 頁；錯誤 {len(errs)}，警告 {len(warns)}')
    for m in errs: print('錯誤', m)
    seen = set()
    for m in warns:
        if m not in seen: print('警告', m); seen.add(m)
    if '--gate' in sys.argv:
        blocked = [m for m in dict.fromkeys(warns) if BLOCKING.search(m)]
        for m in blocked: print('必修', m)
        if blocked: print(f'關卡未通過：{len(blocked)} 項必修'); return 3
    return 1 if errs else 0
args = [a for a in sys.argv[1:] if not a.startswith('--')]
if not args: sys.exit('用法：python3 check_deck.py deck.pptx [--spec=規格檔]')
for a in sys.argv[1:]:
    if a.startswith('--spec='):
        try: load_num_ok(a[7:])
        except (OSError, ValueError, AttributeError) as e: sys.exit(f'讀不到規格檔「{a[7:]}」：{e}')
sys.exit(main(args[0]))

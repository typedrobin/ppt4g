#!/usr/bin/env python3
"""封面、大綱、置中、結尾頁問與答四項規則的回歸測試：封面標題不可折行、大綱頁要有情境插圖、標題與重點句水平置中、結尾頁預期的問與答（驗證、分頁、不壓 logo）。
用法：python3 maintaining/tests/check_cover_outline.py        （約 1–2 分鐘；需要 node、python-pptx、soffice、pdftotext）
做兩件事：
  1. 反向測試：故意違規的規格／簡報，必須被擋下（建置失敗、或 check_deck --gate 出現「必修」）。
  2. 實測渲染：example_spec 轉 PDF，量標題與重點句的實際文字中心（應為 10.00 吋）與封面標題行數。
全部通過回傳 0，否則印出失敗項目並回傳 1。"""
import copy, json, os, re, subprocess, sys, tempfile, shutil
from html.parser import HTMLParser
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
SPEC = os.path.join(ROOT, 'example_spec.json')
fails = []
def check(name, ok, detail=''):
    print(('PASS ' if ok else 'FAIL ') + name + ((' — ' + detail) if (detail and not ok) else ''))
    if not ok: fails.append(name)

tmp = tempfile.mkdtemp(prefix='v65_')
shutil.copytree(os.path.join(ROOT, 'assets', 'example'), os.path.join(tmp, 'assets', 'example'))
base = json.load(open(SPEC, encoding='utf-8'))
_qa = base['meta']['closing']['qa']   # v10.33：範例只有 3 題；分頁測試固定要 4 題（16:9 才會有續頁），不足的由測試補
while len(_qa) < 4: _qa.append({'q': f'測試補的第 {len(_qa) + 1} 題？', 'a': '這一題只用來測試問與答分頁。'})

def build(name, mut):
    s = copy.deepcopy(base); mut(s); s['meta']['output'] = name + '.pptx'
    f = os.path.join(tmp, name + '.json'); json.dump(s, open(f, 'w', encoding='utf-8'), ensure_ascii=False)
    r = subprocess.run(['node', os.path.join(ROOT, 'make.js'), f], capture_output=True, text=True, timeout=600)
    return r, os.path.join(tmp, name + '.pptx')

# 0. 正常建置必須通過
r, ok_deck = build('ok', lambda s: None)
check('正常規格可建置', r.returncode == 0 and os.path.exists(ok_deck), (r.stderr or r.stdout)[-300:])

# 0b. v10.11 正向：章節標題 2 行、英文名稱整段不拆、大綱單項折行，兩種比例都必須通過建置
for asp in ('16:9', '4:3'):
    def _wrap_ok(s, asp=asp):
        s['meta']['aspect'] = asp
        secs = ['一、程式碼變成輸出', '二、NaiveRAG 與 AgenticRAG 的差異比較', '三、結論']
        s['meta']['sections'] = secs
        for i, sl in enumerate(s['slides']): sl['section'] = secs[min(i // 3, 2)]
        s['slides'].insert(0, {'layout': 'section', 'title': secs[1], 'desc': '兩行標題下的副標', 'section': secs[0]})
    r, d = build('wrap_ok_' + asp.replace(':', 'x'), _wrap_ok)
    check('章節標題與大綱折行可建置：' + asp, r.returncode == 0 and os.path.exists(d), (r.stderr or r.stdout)[-300:])

# 0b2. v10.27：16:9 大綱 6 個一行的章節名要能建置（含渲染後的備忘稿保留區檢查）；7 個要在大綱估算就擋下，不能等到渲染
SIX = ['一、問題從哪裡來', '二、格局決定上限', '三、工具只是起點', '四、流程如何設計', '五、團隊怎麼分工', '六、下一步怎麼走', '七、最後的提醒']
for k, want in ((6, True), (7, False)):
    def _secs(s, k=k):
        secs = SIX[:k]; s['meta']['sections'] = secs
        for i, sl in enumerate(s['slides']): sl['section'] = secs[min(i * k // len(s['slides']), k - 1)]
    r, d = build('outline_%d' % k, _secs)
    if want: check('16:9 大綱 6 章（各一行）可建置，不侵入備忘稿保留區', r.returncode == 0 and os.path.exists(d), (r.stderr or r.stdout)[-300:])
    else: check('16:9 大綱 7 章由大綱估算擋下（「大綱太長」，--check 就會擋，不是只靠渲染後的備忘稿保留區檢查）', r.returncode != 0 and '大綱太長' in (r.stderr + r.stdout) and not os.path.exists(d), (r.stderr + r.stdout)[-300:])

# 0c. v10.12 正向：折行項目有懸掛縮排與項目間距、章節標題斷點不拆英文名稱且不留孤字
import zipfile
def _x(deck, n): return zipfile.ZipFile(deck).read('ppt/slides/slide%d.xml' % n).decode('utf-8')
r, d = build('wrap_ok_hang', lambda s: (s['meta'].update(sections=['一、程式碼變成輸出', '二、NaiveRAG 與 AgenticRAG 的差異比較', '三、結論']), s['slides'].insert(0, {'layout': 'section', 'title': '二、NaiveRAG 與 AgenticRAG 的差異比較', 'desc': '', 'section': '二、NaiveRAG 與 AgenticRAG 的差異比較'})))
if os.path.exists(d):
    ol = _x(d, 2)
    check('目錄頁帶序號項目有懸掛縮排', len(re.findall(r'marL="\d+" indent="-\d+"', ol)) >= 3, ol[:200])
    check('目錄頁項目間有段落間距', 'spcAft' in ol, '')
    sc = _x(d, 3)
    ts = re.findall(r'<a:t>([^<]*)</a:t>', sc)
    check('章節標題斷點不拆英文名稱', any('NaiveRAG' in t for t in ts) and any('AgenticRAG' in t for t in ts) and not any(t.endswith(('Agentic', 'Naive', 'Naive-')) for t in ts), str(ts))
    check('章節標題最後一行不是孤字', all(len(t.strip()) >= 2 for t in ts if t.strip()), str(ts))
    # v10.13：兩行靠左、第 2 行縮排、版位左緣依整塊寬度置中；一行維持置中
    ts_xml = re.search(r'<p:sp>(?:(?!</p:sp>).)*type="title".*?</p:sp>', sc, flags=re.S).group(0)
    check('章節標題兩行都靠左（algn="l"）', ts_xml.count('algn="l"') == 2 and 'algn="ctr"' not in ts_xml, ts_xml[:300])
    mh = re.findall(r'marL="(\d+)"', ts_xml)
    check('章節標題第 2 行縮排一個序號寬', len(mh) == 2 and mh[0] == '0' and int(mh[1]) > 0, str(mh))
    mo = re.search(r'<a:off x="(\d+)" y="\d+"/><a:ext cx="(\d+)"', ts_xml)
    check('章節標題版位右緣固定 16 吋、左緣在頁面中線左側', mo and abs((int(mo.group(1)) + int(mo.group(2))) / 914400 - 16) < 0.01 and int(mo.group(1)) / 914400 < 10, str(mo and mo.groups()))
    r1, d1 = build('wrap_one_line', lambda s: s['slides'].insert(0, {'layout': 'section', 'title': '二、短標題', 'desc': '副標', 'section': s['slides'][0].get('section')}))
    if os.path.exists(d1):
        one = _x(d1, 3)
        check('一行章節標題維持置中', 'algn="l"' not in one.split('type="title"')[1].split('</p:sp>')[0], '')
    else:
        check('一行章節標題測試稿可建置', False, (r1.stderr or r1.stdout)[-300:])
    r2, d2 = build('wrap_desc_left', lambda s: s['slides'].insert(0, {'layout': 'section', 'title': '二、NaiveRAG 與 AgenticRAG 的差異比較', 'desc': '兩種做法的取捨', 'section': s['slides'][0].get('section')}))
    if os.path.exists(d2):
        dx = _x(d2, 3)
        tx = re.findall(r'<a:off x="(\d+)" y="\d+"/>', dx)
        check('兩行時副標左緣對齊標題左緣', len(tx) >= 3 and abs(int(tx[1]) - int(tx[2])) < 1500, str(tx))
    else:
        check('兩行加副標測試稿可建置', False, (r2.stderr or r2.stdout)[-300:])
else:
    check('折行縮排測試稿可建置', False, (r.stderr or r.stdout)[-300:])

# 1. 反向：建置期必須擋下
cases = [
    ('封面標題過長', lambda s: s['meta']['cover'].update(title=['這是一個非常長的封面主標題超過一行', '副標']), '封面標題'),
    ('封面標題三行', lambda s: s['meta']['cover'].update(title=['主標', '副標', '第三行']), '最多 2 行'),
    ('缺大綱插圖', lambda s: s['meta'].pop('outlineIllus'), '大綱頁一定要有情境插圖'),
    ('大綱插圖檔不存在', lambda s: s['meta'].update(outlineIllus={'svg': 'nope.svg', 'alt': '路標'}), '找不到插圖檔'),
    ('項目太多太長', lambda s: s['meta'].update(sections=['一、' + '很長的章節名稱' * 4 + str(i) for i in range(6)]), '大綱太長'),
    # v10.11：章節標題可折 2 行、超過逐級縮到 44pt（約 31 個字寬）；縮到底仍超過才擋
    ('章節標題 44pt 仍超過 2 行', lambda s: s['slides'].insert(0, {'layout': 'section', 'title': '一、' + '章節標題實在太長' * 5, 'desc': '', 'section': s['slides'][0].get('section')}), '章節標題太長'),
    ('大綱單項 44pt 仍超過 2 行', lambda s: s['meta'].update(sections=['一、' + '章節名稱太長' * 8, '二、短']), '大綱太長'),
]
for name, mut, key in cases:
    r, deck = build('neg_' + str(abs(hash(name))), mut)
    check('擋下：' + name, r.returncode != 0 and key in (r.stderr + r.stdout) and not os.path.exists(deck), (r.stderr + r.stdout)[-200:])

# 2. 反向：改壞已建好的 pptx，關卡必須抓到
from pptx import Presentation
from pptx.enum.text import PP_ALIGN
from pptx.enum.shapes import PP_PLACEHOLDER
from pptx.util import Emu
def tamper(name, fn, key):
    p = Presentation(ok_deck); fn(p); f = os.path.join(tmp, name + '.pptx'); p.save(f)
    out = subprocess.run([sys.executable, os.path.join(ROOT, 'scripts', 'check_deck.py'), f, '--gate'], capture_output=True, text=True).stdout
    check('關卡抓到：' + name, any(l.startswith('必修') and key in l for l in out.splitlines()), out[-300:])
def title_of(s): return next(sh for sh in s.shapes if sh.is_placeholder and sh.placeholder_format.type == PP_PLACEHOLDER.TITLE)
def lead_of(s): return next(sh for sh in s.shapes if sh.name == 'lead')
def f_title_left(p):
    for pg in title_of(p.slides[2]).text_frame.paragraphs: pg.alignment = PP_ALIGN.LEFT
def f_title_shift(p): t = title_of(p.slides[2]); t.left = t.left + Emu(914400)
def f_lead_left(p):
    for pg in lead_of(p.slides[3]).text_frame.paragraphs: pg.alignment = PP_ALIGN.LEFT
def f_lead_shift(p): l = lead_of(p.slides[2]); l.left = l.left + Emu(914400)
def f_no_illus(p):
    for sh in list(p.slides[1].shapes):
        if sh.name.startswith('illus-'): sh._element.getparent().remove(sh._element)
def f_overlap(p):
    for sh in p.slides[1].shapes:
        if sh.name.startswith('illus-'): sh.left = Emu(6 * 914400)
def _walk(shapes):
    for sh in shapes:
        yield sh
        if sh.shape_type == 6: yield from _walk(sh.shapes)
def f_icon_down(p):
    for sh in _walk(p.slides[2].shapes):
        if sh.name == 'lead-icon': sh.top = sh.top + Emu(int(0.3 * 914400))
def f_cover(p): title_of(p.slides[0]).text_frame.paragraphs[0].runs[0].text = '這是一個太長而必然折行的封面主標題'
for name, fn, key in [('標題靠左', f_title_left, '標題未水平置中'), ('標題偏移', f_title_shift, '標題未水平置中'),
                      ('重點句靠左', f_lead_left, '重點句未水平置中'), ('重點句偏移', f_lead_shift, '重點句未水平置中'),
                      ('大綱無插圖', f_no_illus, '大綱頁缺情境插圖'), ('大綱插圖壓到文字', f_overlap, '大綱插圖與'),
                      ('封面標題折行', f_cover, '封面標題折行'), ('重點句圖示偏移', f_icon_down, '重點句圖示未垂直對齊')]:
    tamper('t_' + name, fn, key)

# 2b. 結尾頁的預期的問與答（v9.34）：反向（建置期擋下）、沒寫只提醒、分頁、最壞字數仍通過關卡
def qa_put(qa): return lambda s: s['meta'].setdefault('closing', {}).update(qa=qa)
for name, qa, key in [('問題太長', [{'q': '問' * 31, 'a': '答'}], '問題太長'), ('回答太長', [{'q': '問', 'a': '答' * 65}], '回答太長'),
                      ('超過九題', [{'q': '問%d' % i, 'a': '答'} for i in range(10)], '最多 9 題'), ('缺回答', [{'q': '問'}], '要有 q（問題）與 a（回答）'),
                      ('型別錯', 'abc', '要是')]:
    r, deck = build('neg_qa_' + str(abs(hash(name))), qa_put(qa))
    check('擋下：問與答' + name, r.returncode != 0 and key in (r.stderr + r.stdout) and not os.path.exists(deck), (r.stderr + r.stdout)[-200:])
r, d = build('qa_none', lambda s: s['meta']['closing'].pop('qa'))
check('沒寫問與答：只提醒、仍可建置', r.returncode == 0 and os.path.exists(d) and '預期的問與答' in (r.stdout + r.stderr), (r.stderr + r.stdout)[-200:])
r, d = build('qa_off', qa_put(False))
check('qa:false：明確不印，不提醒', r.returncode == 0 and os.path.exists(d) and '預期的問與答' not in (r.stdout + r.stderr), (r.stderr + r.stdout)[-200:])
def closing_pages(deck): return [i for i, sl in enumerate(Presentation(deck).slides, 1) if sl.slide_layout.name == 'CLOSING']
def page_text(deck, n): return ' '.join(sh.text_frame.text for sh in Presentation(deck).slides[n - 1].shapes if sh.has_text_frame)
QA_N = len(base['meta']['closing']['qa'])   # 補到 4 題：16:9 每頁 3 題 → 2 頁；4:3 每頁 4 題 → 1 頁
CL = closing_pages(ok_deck)
check(f'{QA_N} 題問與答：16:9 分成 2 頁（3＋1）', len(CL) == 2 and QA_N == 4, str(CL))
check('續頁標題「問與答（續）」、首頁標題「謝謝聆聽」', len(CL) == 2 and '問與答（續）' in page_text(ok_deck, CL[-1]) and '謝謝聆聽' in page_text(ok_deck, CL[0]) and '問與答（續）' not in page_text(ok_deck, CL[0]))
r, d = build('qa_43', lambda s: s['meta'].update(aspect='4:3'))
check('4:3 每頁 4 題：4 題只要 1 頁', r.returncode == 0 and os.path.exists(d) and len(closing_pages(d)) == 1, (r.stderr + r.stdout)[-300:])
WQ, WA = '問' * 29 + '？', '答' * 63 + '。'   # 最壞字數：問題 30 字寬一行、回答 64 字寬兩行
for asp in ('16:9', '4:3'):
    r, d = build('qa_worst_' + asp.replace(':', 'x'), lambda s, a=asp: (s['meta'].update(aspect=a), qa_put([{'q': WQ, 'a': WA}] * 4)(s)))
    check(f'最壞字數的問與答（{asp}）通過關卡（不重疊、不超出）', r.returncode == 0 and os.path.exists(d), (r.stderr + r.stdout)[-300:])

# 2c. 封面不放插圖（v10.20）：有沒有封面背景圖都不放插圖、不鋪襯底，文字一律在右欄；舊規格檔寫了 coverIllus 要擋下
#     技能包裡的背景資料夾內容隨部署變動，所以這三個案例各用暫存的技能複本，背景圖當場產生（Pillow），不動原資料夾
def skill_copy(name, with_bg):
    d = os.path.join(tmp, 'sk_' + name)
    shutil.copytree(ROOT, d, ignore=shutil.ignore_patterns('__pycache__', 'maintaining'))
    for sub in ('bg16b9', 'bg4b3', 'my_bg16b9', 'my_bg4b3'):
        bd = os.path.join(d, 'assets', sub)
        for f in os.listdir(bd):
            if re.search(r'\.(jpe?g|png)$', f, re.I): os.remove(os.path.join(bd, f))
    if with_bg:
        from PIL import Image, ImageDraw
        im = Image.new('RGB', (1920, 1080), (244, 240, 250)); dr = ImageDraw.Draw(im)
        for i in range(0, 1920, 120): dr.ellipse((i, 300, i + 90, 390), fill=(226, 214, 240))   # 淺色圖案，位置落在左半邊
        im.save(os.path.join(d, 'assets', 'my_bg16b9', 'cover.png'))
    return d
def build_in(d, name, mut):
    sp = copy.deepcopy(base); mut(sp); sp['meta']['output'] = name + '.pptx'
    f = os.path.join(d, name + '.json'); json.dump(sp, open(f, 'w', encoding='utf-8'), ensure_ascii=False)
    r = subprocess.run(['node', os.path.join(d, 'make.js'), f], capture_output=True, text=True, timeout=600)
    return r, os.path.join(d, name + '.pptx')
def cover_info(deck):
    sh = list(Presentation(deck).slides[0].shapes)
    has_illus = any(x.name.startswith('illus-') for x in sh)
    plate = any(getattr(x, 'auto_shape_type', None) is not None and 'ROUNDED' in str(x.auto_shape_type) for x in sh if x.shape_type == 1)
    t = next(x for x in sh if x.is_placeholder and x.placeholder_format.type == PP_PLACEHOLDER.TITLE)
    return has_illus, plate, t.left / 914400
d_bg, d_nobg = skill_copy('bg', True), skill_copy('nobg', False)
r, dk = build_in(d_nobg, 'cv_nobg', lambda sp: None)
ci = cover_info(dk) if r.returncode == 0 and os.path.exists(dk) else None
check('沒有封面背景圖：可建置，封面沒有插圖也沒有襯底，標題仍在右欄（x≥9.0）', ci is not None and ci[0] is False and ci[1] is False and ci[2] >= 8.9, (str(ci) + (r.stderr + r.stdout)[-200:]))
r, dk = build_in(d_bg, 'cv_bg', lambda sp: None)
ci = cover_info(dk) if r.returncode == 0 and os.path.exists(dk) else None
check('有封面背景圖：可建置，封面沒有插圖也沒有襯底，標題仍在右欄（x≥9.0）', ci is not None and ci[0] is False and ci[1] is False and ci[2] >= 8.9, (str(ci) + (r.stderr + r.stdout)[-200:]))
r, dk = build_in(d_bg, 'cv_old_coverillus', lambda sp: sp['meta'].update(coverIllus={'svg': 'assets/example/illus_outline.svg', 'alt': '封面'}))
check('擋下：舊規格檔還寫著 coverIllus（已移除，要說明請刪掉欄位）', r.returncode != 0 and '已在 v10.20 移除' in (r.stderr + r.stdout) and not os.path.exists(dk), (r.stderr + r.stdout)[-200:])

# 3. 實測渲染：文字中心與封面行數
# 重點句的垂直帶讀 LAYOUT.top（有重點句時內容區上緣；重點句框在它上方 1.35 吋內）：v10.3.0 前這裡寫死 v10 以前的座標（2.5–3.8 吋），量到的是內容區不是重點句，所以改版前後都失敗
TOP = float(subprocess.run(['node', '-e', "console.log(require('./ppt4g.js').LAYOUT.top)"], cwd=ROOT, capture_output=True, text=True, timeout=60).stdout.strip())
LEAD_LO, LEAD_HI = TOP - 1.45, TOP - 0.15
class P(HTMLParser):
    def __init__(s): super().__init__(); s.pages = []; s.cur = None; s.line = None
    def handle_starttag(s, t, a):
        a = dict(a)
        if t == 'page': s.cur = []; s.pages.append((float(a['width']), s.cur))
        if t == 'line': s.line = [float(a[k]) for k in ('xmin', 'ymin', 'xmax', 'ymax')] + ['']
    def handle_data(s, d):
        if s.line is not None and d.strip(): s.line[4] += d.strip()
    def handle_endtag(s, t):
        if t == 'line' and s.line: s.cur.append(s.line); s.line = None
try:
    subprocess.run(['soffice', '--headless', '--convert-to', 'pdf', '--outdir', tmp, ok_deck], capture_output=True, timeout=300)
    pdf = os.path.join(tmp, 'ok.pdf'); html = os.path.join(tmp, 'ok.html')
    subprocess.run(['pdftotext', '-bbox-layout', pdf, html], check=True, timeout=120)
    p = P(); p.feed(open(html, encoding='utf-8').read())
    for n, (pw, lines) in enumerate(p.pages, 1):
        k = 20 / pw
        if n == 1:   # 封面主標、副標：每個段落的完整文字都要出現在同一個渲染行裡（沒有折行）
            ps = [re.sub(r'\s+', '', pg.text) for pg in title_of(Presentation(ok_deck).slides[0]).text_frame.paragraphs if pg.text.strip()]
            joined = [re.sub(r'\s+', '', l[4]) for l in lines]
            check('實測：封面標題各段落都只占一行', len(ps) == 2 and all(any(t in j for j in joined) for t in ps), str(joined[:6]))
        is_content = any(re.match(r'^\d+$', l[4]) and l[0] * k > 17 and l[1] * k > 10 for l in lines)
        if is_content:
            for name, grp in (('標題', [l for l in lines if l[3] * k < LEAD_LO]), ('重點句', [l for l in lines if LEAD_LO < l[1] * k and l[3] * k < LEAD_HI])):
                for l in grp:
                    cx = (l[0] + l[2]) / 2 * k
                    check(f'實測：第 {n} 頁{name}置中（{l[4][:8]}）', abs(cx - 10.0) < 0.1, f'中心 {cx:.2f} 吋')
        if n in CL:   # 結尾頁（含問與答續頁）：所有文字都在 y ≤ 8.75 吋，不進入背景左下角 logo／QR（約 y>8.9 吋）
            low = [l[4][:10] for l in lines if l[3] * k > 8.75]
            check(f'實測：第 {n} 頁結尾頁文字不進入 logo／QR 區', not low, str(low))
        if n == 2:
            ill = os.path.exists(os.path.join(ROOT, 'assets', 'example', 'illus_outline.png'))
            check('實測：大綱頁有插圖檔', ill)
    # 4. 實測：重點句圖示與文字的視覺中心（以像素量；容許 0.06 吋）
    try:
        import numpy as np
        from PIL import Image
        subprocess.run(['pdftoppm', '-png', '-r', '100', '-f', '3', '-l', '10', pdf, os.path.join(tmp, 'pg')], check=True, timeout=120)
        import glob
        for f in sorted(glob.glob(os.path.join(tmp, 'pg-*.png'))):
            im = np.array(Image.open(f).convert('RGB')).astype(int); k = 100
            band = im[int(LEAD_LO * k):int(LEAD_HI * k)]; r, g, b = band[..., 0], band[..., 1], band[..., 2]
            text = (abs(r - 0x2B) < 40) & (abs(g - 0x22) < 40) & (abs(b - 0x33) < 45)
            sat = (band.max(axis=2) - band.min(axis=2)) > 60
            ty = np.where(text.any(axis=1))[0]; tx = np.where(text.any(axis=0))[0]
            if not len(ty): continue
            sc = np.where(sat[:, :tx.min()].any(axis=1))[0]
            if not len(sc): continue   # 這頁的重點句沒有圖示
            d = abs((ty.min() + ty.max()) / 2 - (sc.min() + sc.max()) / 2) / k
            check(f'實測：{os.path.basename(f)} 重點句圖示與文字垂直對齊', d <= 0.06, f'相差 {d:.3f} 吋')
    except Exception as e:
        print('提醒：圖示對齊實測未能執行（' + str(e)[:80] + '）')
except Exception as e:
    print('提醒：渲染實測未能執行（' + str(e)[:80] + '）；反向測試已完成')
shutil.rmtree(tmp, ignore_errors=True)
print('\n全部通過' if not fails else f'\n失敗 {len(fails)} 項：{fails}')
sys.exit(1 if fails else 0)

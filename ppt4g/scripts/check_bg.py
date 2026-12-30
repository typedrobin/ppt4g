#!/usr/bin/env python3
"""檢查使用者自己的背景圖（assets/my_bg16b9、my_bg4b3）有沒有擋到文字；同一組圖只需處理一次。只用 Pillow。
用法（在技能資料夾執行）：
  python3 scripts/check_bg.py [--preview=資料夾]     叫出技能時跑：沒有自訂圖、或都處理過就說「不用處理」；有遮擋就產生預覽圖，並印出要對使用者說的話
  python3 scripts/check_bg.py --apply=all            使用者選「套用建議」：把能移動的頁面改到建議位置；也可指定頁面 --apply=cover,section
  python3 scripts/check_bg.py --try=cover:dx=-8,dy=1 自己調整：從原本位置往左 8 吋、往下 1 吋，只產生預覽圖、不存；滿意後把 --try 換成 --apply
                                                     封面另有 w=8.25–10.25（文字寬）；大綱另有 w=6–8.8（項目文字寬）與 flip=1（插圖換到左邊）；兩種比例都有圖時加 --aspect=4:3 指定
  python3 scripts/check_bg.py --closing=noqa         結尾頁不印問與答（卡片會蓋住圖上的 QR 碼、標誌或文字時）；--closing=blank 完全不印字（圖上已經有感謝語時）
  python3 scripts/check_bg.py --keep                 使用者選「維持原樣」：記下還沒處理的圖，以後不再問；也可指定頁面 --keep=content（調整過的頁面會回到原位）
  python3 scripts/check_bg.py --pack=新安裝檔.zip    把技能資料夾（含背景圖與紀錄）打包成新安裝檔，並解開確認不會再問
  python3 scripts/check_bg.py --build --aspect=16:9  建置時由 ppt4g.js 呼叫：前面漏了檢查才提醒，不產生預覽圖、不寫紀錄
回傳值：0＝不用處理或已完成；4＝有新的遮擋，要請使用者決定；1＝失敗。
紀錄檔 bg_layout.json 和圖放在一起；資料夾不能寫入時，改存在工作目錄（bg_layout_16b9.json、bg_layout_4b3.json），讀取時以工作目錄的為準。
只比對圖片內容的指紋（SHA-256）：圖沒換就不再問，檢查標準改版也一樣。"""
import hashlib, json, os, re, shutil, subprocess, sys, tempfile, zipfile
try:
    from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont, ImageStat
except ImportError:
    print('無法檢查背景圖：缺少 Pillow。背景圖照用，請在縮圖總表確認字看得清楚。'); sys.exit(1)

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
ROLES = ['cover', 'outline', 'section', 'content', 'closing']   # 檔名與挑圖規則要和 ppt4g.js 的 scanBg 一致
NAMES = {'cover': '封面', 'outline': '大綱', 'section': '章節頁', 'content': '內容頁', 'closing': '結尾頁'}
FOLDERS = {'16:9': 'my_bg16b9', '4:3': 'my_bg4b3'}
EXTRA = {'16:9': 0.0, '4:3': 3.75}
RECORD = 'bg_layout.json'
MAX_FILES = 99
PX = 32            # 每吋取樣像素
CELL = 8           # 每格 0.25 吋
NOISE = 8.0        # 一格裡的明暗（或顏色）標準差超過這個值＝有圖案（0–255）
JUMP = 60          # 一格的顏色和這個位置的底色差這麼多＝有色塊（0–255；淺漸層不會超過）
BAD_SHARE = 0.05   # 有干擾的格子超過這個比例才提醒
NOTE = '備忘稿小字'
NOTE_H = 1.42      # 小字最多 5 行（300 字）實際會用到的高度，比文字框高一點
NOTE_GAP = (0.25, 0.1)   # 小字和頁尾的標誌、文字至少要留的距離（左右, 上下；吋）
EDGE = 12          # 找頁尾的標誌、文字時，相鄰像素的明暗差到這麼多才算交界（公司名稱常是很淡的灰色）
NOTE_RIGHT = 17.5  # 小字右緣最多到這裡，才不會碰到頁碼


def boxes(role, aspect, mv=None):
    """[名稱, x, y, w, h（吋）, 文字顏色種類, 最低對比]。位置取自 ppt4g.js；標題取文字實際會佔的高度，不是整個版位。mv＝調整後的位移。
    check_bg_overlap.py 會拿實際建出的簡報核對，改版面時這裡要一起改。"""
    mv = mv or {}; dx, dy = mv.get('dx', 0.0), mv.get('dy', 0.0)
    e = EXTRA[aspect]; d = e / 2; lead = 0.4 if e else 0.0
    big, small = 3.0, 4.5   # 大字 3:1、小字 4.5:1（WCAG）
    if role == 'cover':
        x, y, w = 9.0 + dx, d + dy, mv.get('w', 10.25)
        return [['標題', x, 2.35 + y, w, 2.2, 'title', big], ['作者', x, 5.38 + y, w, 0.88, 'core', big],
                ['日期', x + 0.02, 6.3 + y, min(8.39, w), 0.66, 'caption', big], ['說明小字', x + 0.02, 7.3 + y, w, 1.1, 'caption', small]]
    if role == 'outline':
        w = mv.get('w', 8.8); x = (7.87 if mv.get('flip') else 4.4) + dx; ix = (3.75 if mv.get('flip') else 13.68 - (8.8 - w)) + dx; y = 2.98 + d + dy
        return [['標題', x - 0.65, 1.35 + dy, 3.0, 1.25, 'title', big], ['項目文字', x, y, w, min(7.25, 9.6 + e - y), 'text', big],
                ['插圖', ix, 3.84 + d + dy, 3.64, 3.92, 'text', big]]
    if role == 'section':
        return [['標題', 4.0 + dx, 3.7 + d + dy, 12.0, 2.4, 'title', big], ['副標', 5.0 + dx, 6.0 + d + dy, 10.0, 1.64, 'text', big]]
    if role == 'content':
        top = 2.0 + lead   # 只有備忘稿小字能移動；往上移多少，內容區就矮多少
        return [['標題', 1.46, 0.4, 17.08, 1.0, 'title', big], ['重點句', 1.5, top, 17.0, 1.1, 'text', big],
                ['內容區', 1.51, 3.35 + lead, 17.24, 6.25 + e - lead + dy, 'text', big],
                [NOTE, 1.51 + dx, 9.8 + e + dy, mv.get('w', 15.6), 1.35, 'caption', small], ['頁碼', 17.9, 10.2 + e, 1.1, 0.7, 'caption', big]]
    # 結尾頁兩種版面都檢查：預設印問與答（卡片幾乎佔滿頁寬，不能移動；卡片有底色，只看標題），不印時文字在中間、可以移動
    return [['標題（有問與答）', 6.0, 0.6, 8.0, 1.0, 'text', big], ['副標（有問與答）', 6.0, 1.55, 8.0, 0.8, 'core', big],
            ['結尾文字（沒有問與答）', 7.0 + dx, 5.37 + d + dy, 8.0, 0.99, 'text', big], ['副標（沒有問與答）', 7.0 + dx, 6.5 + d + dy, 8.0, 0.8, 'core', big]]


WIDTHS = {'cover': (10.25, 9.25, 8.25), 'outline': (8.8, 7.8, 6.8), 'content': (15.6, 15.0, 14.5)}   # 文字寬度的選項，第一個是原本的寬度
NARROW = {'cover': 8.25, 'outline': 6.0, 'content': 14.5}   # 自己調整時最窄可以到多少


def movable(role, aspect):
    """調整範圍 (dx 最小, dx 最大, dy 最小, dy 最大)：文字整組移動；封面和大綱可以變窄，變窄多少，往右就能多移多少（見 WIDTHS）。離頁緣至少約 0.5 吋。內容頁只有備忘稿小字能移動，數值要和 ppt4g.js 的 readBgLayout 一致。"""
    e = EXTRA[aspect]; d = e / 2
    return {'cover': (-8.5, 0.25, -1.25 - d, 2.25 + d), 'outline': (-3.25, 2.0, -0.75, 0.5), 'section': (-3.5, 2.75, -3.0 - d, 2.5 + d), 'closing': (-6.5, 4.5, -4.75 - d, 3.25 + d), 'content': (0.0, NOTE_RIGHT - 1.51 - 15.6, -1.0, 0.0)}.get(role)


def lum(rgb):
    v = [c / 255 for c in rgb]; v = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in v]
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]


def ink_lum():
    """每種文字顏色在 8 種配色裡最淺（對比最差）的亮度：檢查時還不知道使用者會選哪一種。"""
    themes = json.load(open(os.path.join(ROOT, 'themes.json'), encoding='utf-8')).values()
    hx = lambda h: lum([int(h[i:i + 2], 16) for i in (0, 2, 4)])
    return {'title': max(hx(t['roles']['primary']['main']) for t in themes), 'text': max(hx(t['base']['text']) for t in themes),
            'core': max(hx(t['roles']['core']['main']) for t in themes), 'caption': max(hx(t['base']['caption']) for t in themes)}


def load(path):
    im = Image.open(path); im.load()
    if im.mode in ('RGBA', 'LA', 'PA') or 'transparency' in im.info:   # 透明處在投影片上是白底
        im = im.convert('RGBA'); bg = Image.new('RGBA', im.size, 'white'); bg.alpha_composite(im); im = bg
    return im.convert('RGB')


class Page:
    """縮小後的整頁背景圖；量過的格子記起來，試很多位置時不用重算（候選位置都差 0.25 吋的倍數，剛好是一格）。"""
    def __init__(self, path, aspect):   # 圖會被拉成整頁，照拉伸後的樣子量
        self.im = load(path).resize((20 * PX, round((11.25 + EXTRA[aspect]) * PX)), Image.BOX); self.seen = {}; self.path = path; self.aspect = aspect; self.foot = None

    def cell(self, x0, y0, x1, y1):
        """(格子, 平均色, 明暗變化, 亮度)"""
        k = (x0, y0, x1, y1)
        if k not in self.seen: st = ImageStat.Stat(self.im.crop(k)); self.seen[k] = (k, st.mean, max(st.stddev), lum(st.mean))
        return self.seen[k]

    def inside(self, x, y, w, h):
        """把文字框切成小格"""
        x0, y0, x1, y1 = (round(v * PX) for v in (x, y, x + w, y + h)); x1 = min(x1, self.im.width); y1 = min(y1, self.im.height)
        return [self.cell(cx, cy, min(cx + CELL, x1), min(cy + CELL, y1)) for cy in range(y0, y1 - CELL // 2, CELL) for cx in range(x0, x1 - CELL // 2, CELL)]


COVERED = '圖上的內容（有問與答）'


def covered(page):
    """問與答的卡片會蓋住圖上哪些細密的內容（QR 碼、標誌、文字）：直、橫、兩個斜向都有很多次明暗交替才算；單一邊緣、線條、斜紋、大色塊不算。
    用 0.5 吋和 1 吋兩種格子各量一次（每次移半格），小字和大 QR 碼才都抓得到。"""
    n = 24; H = 11.25 + EXTRA[page.aspect]; gray = load(page.path).convert('L'); out = []
    for k in (48, 24):   # 每吋像素；格子固定 24 像素
        im = gray.resize((20 * k, round(H * k)), Image.BOX); got = []
        for i in range(4 if EXTRA[page.aspect] else 3):   # 卡片位置同 ppt4g.js 的 QA_Y0、QA_PITCH、QA_ITEM_H
            y0 = round((2.55 + i * 2.05) * k)
            for y in range(y0, y0 + round(1.8 * k) - n + 1, n // 2):
                for x in range(round(1.51 * k), round(18.75 * k) - n + 1, n // 2):
                    c = im.crop((x, y, x + n, y + n)); lo, hi = c.getextrema()
                    if hi - lo < 40: continue
                    b = [v > (lo + hi) / 2 for v in c.tobytes()]
                    turns = lambda dx, dy: sum(b[j * n + m] != b[(j + dy) * n + m + dx] for j in range(n - dy) for m in range(max(0, -dx), n - max(0, dx)))
                    if min(turns(1, 0), turns(0, 1), turns(1, 1), turns(-1, 1)) >= 2 * n: got.append([v * PX / k for v in (x, y, x + n, y + n)])
        if len(got) >= 3: out += got
    return out


def footmarks(page):
    """內容頁下方獨立的標誌和文字的範圍。先找明暗交界，相鄰的連成一塊；碰到頁面邊緣或往上延伸的（色塊、裝飾圖案）和細線不算。"""
    if page.foot is None:
        k = 48; n = 4; top = 8.5 + EXTRA[page.aspect]; page.foot = []   # k＝每吋像素；n＝每格像素
        im = load(page.path).convert('L').resize((20 * k, round((11.25 + EXTRA[page.aspect]) * k)), Image.BOX).crop((0, round(top * k), 20 * k, round((11.25 + EXTRA[page.aspect]) * k)))
        edge = ImageChops.subtract(im.filter(ImageFilter.MaxFilter(3)), im.filter(ImageFilter.MinFilter(3))).point(lambda v: 255 if v >= EDGE else 0)
        W, H = im.width // n, im.height // n; todo = {(x, y) for y in range(H) for x in range(W) if edge.crop((x * n, y * n, x * n + n, y * n + n)).getbbox()}
        row = [sum((x, y) in todo for x in range(W)) for y in range(H)]; todo = {c for c in todo if row[c[1]] < W * 0.7}   # 橫貫整頁的色塊邊緣先拿掉，壓在邊緣上的標誌才不會和它連成一塊
        while todo:
            part = [todo.pop()]
            for x, y in part:
                near = [c for c in ((x + i, y + j) for i in (-1, 0, 1) for j in (-1, 0, 1)) if c in todo]; todo.difference_update(near); part += near
            x0, y0, x1, y1 = min(c[0] for c in part), min(c[1] for c in part), max(c[0] for c in part) + 1, max(c[1] for c in part) + 1
            if x0 == 0 or y0 == 0 or x1 == W or y1 == H: continue
            b = edge.crop((x0 * n, y0 * n, x1 * n, y1 * n)).getbbox(); b = [(x0 * n + b[0]) / k, top + (y0 * n + b[1]) / k, (x0 * n + b[2]) / k, top + (y0 * n + b[3]) / k]
            if b[2] - b[0] >= 0.12 and b[3] - b[1] >= 0.12: page.foot.append([v * PX for v in b])
    return page.foot


def crowded(page, x, y, w):
    """和備忘稿小字重疊或靠太近的標誌、文字"""
    gx, gy = NOTE_GAP; x0, y0, x1, y1 = ((v * PX) for v in (x - gx, y - gy, x + w + gx, y + NOTE_H + gy))
    return [b for b in footmarks(page) if b[0] < x1 and b[2] > x0 and b[1] < y1 and b[3] > y0]


def measure(page, role, aspect, inks, mv=None, pad=0, only=None):
    """每個位置的 [名稱, 干擾比例, 有干擾的格子]；pad＝四周多量幾吋；only＝只量這個位置"""
    out = []
    for name, x, y, w, h, ink, need in boxes(role, aspect, mv):
        if only and name != only: continue
        cells = page.inside(x - pad, y - pad, w + 2 * pad, h + 2 * pad); bad = []
        base = [sorted(c[1][i] for c in cells)[len(cells) * 9 // 10] for i in range(3)]   # 取偏淺的一側當底色：圖案佔一半以上時，空白處才不會反被當成圖案
        for box, mean, sd, lu in cells:
            if (lu + 0.05) / (inks[ink] + 0.05) < need or sd > NOISE or max(abs(mean[i] - base[i]) for i in range(3)) > JUMP: bad.append(box)
        near = crowded(page, x, y, w) if name == NOTE and not pad else []
        out.append([name, 1.0 if near else len(bad) / len(cells), bad + near])
    return out


def hits_of(res, role=None, moved=False):
    """有遮擋的位置；moved＝只看能移動的（結尾頁有問與答的標題不能移動，內容頁只有備忘稿小字能移動）。"""
    return [r for r in res if r[1] > BAD_SHARE and not (moved and ('有問與答' in r[0] and '沒有' not in r[0] or role == 'content' and r[0] != NOTE))]


def suggest(page, role, aspect, inks):
    """找離原位最近、沒有遮擋的位置，優先和圖案保持 0.25 吋以上；找不到回傳 None。先用粗略的雜亂程度排序，再逐一仔細量。"""
    lim = movable(role, aspect)
    if role == 'content': return suggest_note(page, aspect, inks)
    steps = lambda a, b, s: [round(a + i * s, 2) for i in range(int((b - a) / s + 1e-6) + 1)]
    W, H = page.im.width // CELL, page.im.height // CELL; dark = max(inks.values())
    acc = [[0] * (W + 1)]   # 累加表：任一矩形裡有幾格「有圖案或太深」
    for j in range(H):
        row = [0]
        for i in range(W): c = page.cell(i * CELL, j * CELL, (i + 1) * CELL, (j + 1) * CELL); row.append(row[-1] + (c[2] > NOISE or (c[3] + 0.05) / (dark + 0.05) < 3))
        acc.append([p + q for p, q in zip(acc[-1], row)])
    def rough(mv):
        n = 0
        for name, x, y, w, h, *_ in boxes(role, aspect, mv):
            if name.endswith('（有問與答）'): continue
            x0, y0, x1, y1 = (max(0, min(m, round(v * PX / CELL))) for v, m in ((x, W), (y, H), (x + w, W), (y + h, H))); n += acc[y1][x1] - acc[y0][x1] - acc[y1][x0] + acc[y0][x0]
        return n
    cand = []
    for flip, w in [(f, w) for f in ((False, True) if role == 'outline' else (False,)) for w in WIDTHS.get(role, (None,))]:
        cut = WIDTHS[role][0] - w if w else 0   # 變窄後右邊多出來的空間也能用
        for dx in steps(lim[0], lim[1] + cut, 0.25):
            for dy in steps(lim[2], lim[3], 0.25):
                mv = {'dx': dx, 'dy': dy, **({'w': w} if w else {}), **({'flip': flip} if role == 'outline' else {})}
                cand.append((rough(mv), abs(dx) + abs(dy) + (3 if flip else 0) + cut * 3, dx, dy, mv))
    cand.sort(key=lambda c: c[:4])
    near = None
    for _, _, _, _, mv in cand[:300]:
        if hits_of(measure(page, role, aspect, inks, mv), role, True): continue
        near = near or mv
        if not any(r[2] for r in measure(page, role, aspect, inks, mv, 0.25) if not r[0].endswith('（有問與答）')): return mv
    return near


def suggest_note(page, aspect, inks):
    """備忘稿小字：能左右移或變窄就不往上移（往上移會讓內容區變矮）；要往上時移得越少越好。"""
    up = [-i / 20 for i in range(21)]
    for dy in up:
        for w in WIDTHS['content']:
            for i in range(int((NOTE_RIGHT - 1.51 - w) * 20 + 1e-6) + 1):
                mv = {'dx': i / 20, 'dy': dy, 'w': w}
                if hits_of(measure(page, 'content', aspect, inks, mv, only=NOTE)): continue
                for more in (0, 0.05, 0.1):   # 已經要往上移了，就盡量保持小字和內容區左邊對齊
                    flat = {'dx': 0.0, 'dy': round(dy - more, 2), 'w': WIDTHS['content'][0]}
                    if dy and flat['dy'] >= up[-1] and not hits_of(measure(page, 'content', aspect, inks, flat, only=NOTE)): return flat
                return mv
    return None


def most(w, pt): return int(w * 0.97 * 72 / pt)   # 一行最多幾個中文字，和 ppt4g.js 同一算法


def say_move(role, mv):
    """用白話說明怎麼移"""
    t = [f"{'左' if mv['dx'] < 0 else '右'}移 {abs(mv['dx']):g} 吋"] if mv['dx'] else []
    if mv['dy']: t.append(f"{'上' if mv['dy'] < 0 else '下'}移 {abs(mv['dy']):g} 吋")
    if mv.get('flip'): t.append('插圖換到左邊')
    w, full = mv.get('w'), WIDTHS.get(role, (0,))[0]
    if role == 'content':
        if w and w < full: t.append('小字的範圍稍微變窄')
        if mv['dy']: t.append(f"內容區高度少 {-mv['dy']:g} 吋")
    elif w and w < full:
        t.append(f'文字範圍變窄，每項最多約 {2 * most(w, 44)} 個字（原本約 {2 * most(full, 44)} 個）' if role == 'outline' else
                 f'文字範圍變窄，主標最多約 {most(w, 60)} 個字（原本約 {most(full, 60)} 個）、副標約 {most(w, 48)} 個（原本約 {most(full, 48)} 個），作者和日期各約 {most(w, 48)} 個字')
    return '、'.join(t) or '位置不變'


def folder(aspect): return os.path.join(ROOT, 'assets', FOLDERS[aspect])


def pick(aspect):
    """{頁面: 檔名}；和 ppt4g.js 的 scanBg 同一套規則。"""
    d = folder(aspect)
    try: files = sorted(f for f in os.listdir(d) if not f.startswith('.') and re.search(r'\.(jpe?g|png)$', f, re.I) and os.path.isfile(os.path.join(d, f)))
    except OSError: files = []
    named = {}
    for f in files:
        r = f.rsplit('.', 1)[0].lower()
        if r in ROLES: named.setdefault(r, f)
    fallback = named.get('content') if named else (files[0] if files else None)
    return {r: named.get(r) or fallback for r in ROLES if named.get(r) or fallback}


def work_record(aspect): return os.path.join(os.getcwd(), f"bg_layout_{FOLDERS[aspect][5:]}.json")


def read_pages(path):
    """紀錄檔損壞、格式不對都當作沒檢查過。"""
    try:
        pages = json.load(open(path, encoding='utf-8'))['pages']
        return {r: p for r, p in pages.items() if r in ROLES and isinstance(p, dict) and isinstance(p.get('sha256'), str) and p.get('choice') in ('clear', 'keep', 'layout')}
    except (OSError, ValueError, KeyError, TypeError, AttributeError): return {}


def handled(aspect, role, sha):
    """這張圖在這種頁面的處理紀錄（指紋相符才算），沒有回傳 None；和 ppt4g.js 一樣先看工作目錄。"""
    return next((r for p in (work_record(aspect), os.path.join(folder(aspect), RECORD)) for r in [read_pages(p).get(role, {})] if r.get('sha256') == sha), None)


def write_record(aspect, new):
    """寫進圖片資料夾；不能寫就寫工作目錄。回傳寫到哪裡。"""
    if not new: return None
    for path in (os.path.join(folder(aspect), RECORD), work_record(aspect)):
        pages = {**read_pages(os.path.join(folder(aspect), RECORD)), **read_pages(work_record(aspect)), **new}
        tmp = path + '.tmp'
        try:
            with open(tmp, 'w', encoding='utf-8') as f: json.dump({'version': 1, 'aspect': aspect, 'pages': pages}, f, ensure_ascii=False, indent=1)
            os.replace(tmp, path)
            if path != work_record(aspect) and os.path.exists(work_record(aspect)): shutil.copyfile(path, work_record(aspect))   # 讀取時以工作目錄的為準，舊的也要更新
            return path
        except OSError:
            try: os.remove(tmp)
            except OSError: pass
    return None


def scan(aspects, only=None, advise=False):
    """回傳 (有沒有自訂圖, 沒遮擋的新圖, 有遮擋的頁, 讀不出來的檔案)。處理過的圖只比對指紋，不分析。
    only＝指定頁面（處理過的也重新量）；advise＝順便找建議位置。"""
    has = False; clear = {}; found = []; broken = []; inks = None; hidden = []
    for a in aspects:
        for role, f in pick(a).items():
            has = True; path = os.path.join(folder(a), f)
            if only and role not in only: continue
            try:
                with open(path, 'rb') as fh: sha = hashlib.sha256(fh.read()).hexdigest()
                if not only and handled(a, role, sha): continue
                inks = inks or ink_lum(); page = Page(path, a); res = measure(page, role, a, inks); hidden = covered(page) if role == 'closing' else []
                if hidden: res.append([COVERED, 1.0, hidden])
            except (OSError, ValueError, SyntaxError, Image.DecompressionBombError):
                if (a, f) not in broken: broken.append((a, f))
                continue
            hit = hits_of(res)
            if hit or only:
                it = {'aspect': a, 'role': role, 'file': f, 'sha256': sha, 'hits': hit, 'page': page, 'inks': inks, 'move': None, 'covered': bool(hidden)}
                if advise and hits_of(res, role, True): it['move'] = suggest(page, role, a, inks)
                found.append(it)
            else: clear.setdefault(a, {})[role] = {'file': f, 'sha256': sha, 'choice': 'clear'}
    return has, clear, found, broken


def font(size):
    paths = ['/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc', '/System/Library/Fonts/PingFang.ttc', 'C:/Windows/Fonts/msjh.ttc']
    try: paths.append(subprocess.run(['fc-match', '-f', '%{file}', ':lang=zh-tw'], capture_output=True, text=True, timeout=10).stdout.strip())
    except (OSError, subprocess.SubprocessError): pass
    for p in paths:
        try:
            if p: return ImageFont.truetype(p, size)
        except OSError: pass
    return None   # 沒有中文字型：只標編號，名稱看文字說明


SAMPLE = {   # 預覽圖上的示範文字：名稱 → [(文字, 字級)…]
    'cover': {'標題': [('這裡是簡報主標題', 72), ('這裡是副標題', 56)], '作者': [('作者姓名', 48)], '日期': [('2026 年 1 月', 48)], '說明小字': [('這裡是補充說明的小字', 26)]},
    'outline': {'標題': [('大綱', 72)], '項目文字': [('一、第一章的標題', 56), ('二、第二章的標題', 56), ('三、第三章的標題', 56)]},
    'section': {'標題': [('一、這裡是章節標題', 72)], '副標': [('這裡是章節副標', 48)]},
    'content': {'標題': [('這裡是內容頁的標題', 60)], '重點句': [('這裡是這一頁的重點句', 48)], '備忘稿小字': [('這裡是印在頁面下方的講者備忘稿小字。' * 3, 16)], '頁碼': [('5', 28)]},
    'closing': {'標題（有問與答）': [('謝謝聆聽', 60)], '副標（有問與答）': [('結尾副標', 40)], '結尾文字（沒有問與答）': [('謝謝聆聽', 60)], '副標（沒有問與答）': [('結尾副標', 40)]}}
LEFT = {'cover': 1, 'outline': 1}   # 文字靠左的頁面，其他置中


def render(item, mv, title, ok, qa=None):
    """一張頁面示意圖：背景圖＋示範文字；被擋到的位置加紅框。"""
    s = 48; role, a = item['role'], item['aspect']; im = item['page'].im.resize((20 * s, round((11.25 + EXTRA[a]) * s)), Image.BICUBIC).convert('RGBA')
    res = measure(item['page'], role, a, item['inks'], mv) + ([h for h in item['hits'] if h[0] == COVERED] if qa else []); hits = {h[0]: h[2] for h in hits_of(res)}; head = 56
    # 結尾頁兩種版面只畫一種：能移動的有遮擋、或正在看調整結果，就畫沒有問與答的
    if qa is None: qa = role == 'closing' and mv is None and not any('沒有' in n for n in hits)
    show = [b for b in boxes(role, a, mv) if role != 'closing' or (b[0].endswith('（有問與答）') == qa)]
    layer = Image.new('RGBA', im.size, (0, 0, 0, 0)); d = ImageDraw.Draw(layer)
    if qa:
        for i in range(4 if EXTRA[a] else 3): d.rectangle([1.51 * s, (2.55 + i * 2.05) * s, 18.75 * s, (4.35 + i * 2.05) * s], fill=(225, 225, 235, 150 if COVERED in hits else 255))   # 會蓋住內容時畫成半透明，看得到底下是什麼
        for c in hits.get(COVERED, []): d.rectangle([v * s / PX for v in c], fill=(214, 30, 30, 110))
    for name, x, y, w, h, *_ in show:
        if name in hits:
            for c in hits[name]: d.rectangle([v * s / PX for v in c], fill=(214, 30, 30, 70))
        if name in ('插圖', '內容區'): d.rectangle([x * s, y * s, (x + w) * s, (y + h) * s], fill=(255, 255, 255, 110), outline=(120, 120, 130, 255), width=2)
        rows = SAMPLE[role].get(name) or [(f'（{name}）', 32)]; fts = [(t, font(round(pt * s / 72)), pt) for t, pt in rows]
        if all(f for _, f, _ in fts):
            hh = [pt * 1.35 * s / 72 for _, _, pt in fts]; ty = y * s if name in ('項目文字', '備忘稿小字', '說明小字') else (y + h / 2) * s - sum(hh) / 2
            for (t, f, pt), dh in zip(fts, hh):
                tx = x * s if role in LEFT and name != '插圖' or name == '備忘稿小字' else (x + w / 2) * s - d.textlength(t, font=f) / 2
                d.text((tx, ty), t, font=f, fill=(35, 30, 50, 255)); ty += dh
        if name in hits or not fts[0][1]: d.rectangle([x * s, y * s, min((x + w) * s, im.width - 3), (y + h) * s], outline=(206, 16, 16, 255) if name in hits else (120, 120, 130, 255), width=5)
    im = Image.alpha_composite(im, layer).convert('RGB'); out = Image.new('RGB', (im.width, im.height + head), 'white'); out.paste(im, (0, head)); ft = font(30)
    if ft: ImageDraw.Draw(out).text((14, 6), title, font=ft, fill=(20, 110, 60) if ok else (190, 16, 16))
    return out


def preview(item, out, mv=None):
    """左（現在）右（建議或試著調整的位置）並排；沒有可移動的位置就只有一張。"""
    if item['covered']:   # 結尾頁：左＝印問與答，右＝不印
        left = hits_of(measure(item['page'], 'closing', item['aspect'], item['inks'], mv), 'closing', True)
        parts = [render(item, None, '印問與答：卡片會蓋住紅色的地方', False, True), render(item, mv, '不印問與答：仍有字會被擋到' if left else '不印問與答', not left, False)]
    else: parts = [render(item, None, '現在：紅框裡的字會被圖案擋到' if item['hits'] else '原本的位置', not item['hits'])]
    if mv and not item['covered']:
        left = hits_of(measure(item['page'], item['role'], item['aspect'], item['inks'], mv), item['role'], True)
        parts.append(render(item, mv, '調整後：仍有字會被擋到' if left else '調整後：移到沒有圖案的地方', not left))
    w = sum(p.width for p in parts) + 24 * (len(parts) - 1); sheet = Image.new('RGB', (w, parts[0].height), 'white'); x = 0
    for p in parts: sheet.paste(p, (x, 0)); x += p.width + 24
    sheet.save(out, quality=88)


def names(items):
    """頁面名稱，兩種比例都有時只列一次"""
    return '、'.join(NAMES[r] for r in ROLES if any(i['role'] == r for i in items))


def sentences(it):
    """給使用者看的問題和建議，一句一個。移動只說方向，不寫吋數（細節看預覽圖）；字數上限要留著，寫標題用得到。"""
    t = [h[0] for h in it['hits'] if h[0] not in (COVERED, NOTE)]; mv = it['move']; to = ''; tail = []
    if mv:
        way = [(abs(mv['dx']), '左' if mv['dx'] < 0 else '右'), (abs(mv['dy']), '上' if mv['dy'] < 0 else '下')]
        to = '往' + '、往'.join([w for d, w in way if d >= 0.5] or [w for d, w in way if d] or ['旁邊']) + '移'
        if mv.get('flip'): tail.append('插圖會換到左邊')
        w, full = mv.get('w'), WIDTHS.get(it['role'], (0,))[0]
        if w and w < full and it['role'] != 'content': tail.append(f'放字的範圍會變窄，每項最多約 {2 * most(w, 44)} 個字' if it['role'] == 'outline' else f'放字的範圍會變窄，主標最多約 {most(w, 60)} 個字、副標約 {most(w, 48)} 個、作者和日期各約 {most(w, 48)} 個')
    if it['role'] == 'content':
        note = any(h[0] == NOTE for h in it['hits'])
        if mv and mv['dy']: tail = ['上面放內容的地方會跟著矮一點，內容很滿的頁面可能要精簡']
        return (['、'.join(t) + '會壓到圖案'] if t else []) + (['頁面下方的備忘稿小字會和圖案或頁尾的標誌、文字擠在一起'] + ([f'建議把小字{to}'] if mv else []) + tail if note else [])
    if it['role'] != 'closing': return ['、'.join(t) + '會壓到圖案'] + ([f'建議把字{to}'] if mv else []) + tail
    plain = any('沒有' in n for n in t); fix = f'，建議{to}' if mv else ''
    if it['covered']: return ['問與答的卡片會蓋住圖上的內容（例如 QR 碼、標誌或文字，請看預覽圖），建議不放問與答'] + ([f'不放問與答時，結尾的字還是會壓到圖案{fix}'] if plain else [])
    return (['放問與答時，上方的標題會壓到圖案'] if any('沒有' not in n for n in t) else []) + ([f'不放問與答時，結尾的字會壓到圖案{fix}'] if plain else [])


SHAPES = {'16:9': '16:9 寬螢幕', '4:3': '4:3 傳統比例'}


def summary(found):
    """同一種頁面只列一行；兩種比例不一樣的地方才標明是哪一種"""
    many = len({i['aspect'] for i in found}) > 1; lines = []
    for r in ROLES:
        its = [i for i in found if i['role'] == r]; seen = {}
        if not its: continue
        for i in its:
            for t in sentences(i): seen.setdefault(t, []).append(i['aspect'])
        only = f"（只有 {SHAPES[its[0]['aspect']]}）" if many and len(its) == 1 else ''
        lines.append(f"- **{NAMES[r]}**{only}：" + ''.join(t + ('' if len(a) == len(its) else f'（只有 {SHAPES[a[0]]}）') + '。' for t, a in seen.items()))
    return lines


def out_dir(opts):
    d = opts.get('preview') or os.path.join(os.getcwd(), '背景圖檢查'); os.makedirs(d, exist_ok=True); return d


def shot(it, opts, mv):
    p = os.path.join(out_dir(opts), f"{FOLDERS[it['aspect']][5:]}_{it['role']}.jpg"); preview(it, p, mv); return p


MODES = {'noqa': '結尾頁不印問與答', 'blank': '結尾頁完全不印字（圖上已經有感謝語）'}


def closing_note():
    """使用者替目前的結尾圖選過不印問與答時，提醒 AI 規劃時照用。"""
    out = ''
    for a in FOLDERS:
        f = pick(a).get('closing')
        if not f: continue
        try: sha = hashlib.sha256(open(os.path.join(folder(a), f), 'rb').read()).hexdigest()
        except OSError: continue
        p = handled(a, 'closing', sha); m = p.get('closing') if p else None
        if m in MODES: out += f'（給 AI：{a} 的背景圖，使用者選過「{MODES[m]}」；規劃表的預設值寫「不印」，規格檔寫 meta.closing.qa: false，不必再問。）\n'
    return out


def cmd_check(opts):
    has, clear, found, broken = scan(list(FOLDERS), advise=True)
    if not has: print('沒有使用者自己的背景圖，不用處理。'); return 0
    for a, p in clear.items(): write_record(a, p)
    for a, f in broken: print(f'注意：{a} 的 {f} 讀不出來，沒有檢查；請換一個檔案。')
    if not found: print('背景圖不用處理：沒有新的遮擋。直接照平常的開場進行，不必向使用者提起。'); print(closing_note(), end=''); return 0
    files = [shot(it, opts, it['move']) for it in found]
    can = [it for it in found if hits_of(it['hits'], it['role'], True)]; good = [it for it in found if it['move'] or it['covered']]; fixed = [it for it in found if it not in can and not it['covered'] or it['role'] == 'content' and any(h[0] != NOTE for h in it['hits'])]; hide = [it for it in found if it['covered']]
    print('背景圖有新的遮擋。把預覽圖交給使用者，照下面這段話說，等他選好再往下做（他說「直接做」或沒有人能回覆時：不等、不記錄，交付時再說）：\n')
    print('---\n你換了新的背景圖，有幾頁的字或卡片會和圖案重疊。紅色標出來的就是重疊的地方，請看預覽圖。\n')
    print('\n'.join(summary(found)))
    print('\n**這是第一次使用這組圖才需要的步驟，做一次就好。** 以後只有換了新的圖才會再問。你選好後，我會告訴你有沒有存好；如果需要重新安裝才存得住，我會給你安裝檔。\n\n你想怎麼處理？')
    opt = []
    if good: opt.append(f"**套用建議**（最省事）：{names(good)}，調整後的樣子在預覽圖右邊" + ('。結尾頁會拿掉問與答，保留「謝謝聆聽」' if hide else ''))
    if hide: opt.append('**結尾頁什麼字都不放**，只留背景圖：圖上已經有「感謝聆聽」之類的字時選這個，才不會重複' + ('。可以和 1 一起選：其他頁照 1，結尾頁照 2' if any(i['role'] != 'closing' for i in good) else ''))
    if can: opt.append(f"**自己調整**：{names(can)}，用說的就好，例如「標題往左一點」，我調好先給你看")
    opt += ['**換圖**：給我新的圖，我會幫你換上', '**維持原樣**：不調整，字或卡片還是會和圖案重疊']
    print('\n'.join(f'{i}. {t}' for i, t in enumerate(opt, 1)))
    print('\n回數字就好' + ('，例如「1」或「1 和 2」' if hide and any(i['role'] != 'closing' for i in good) else '，例如「1」') + '；每一頁也可以選不同的做法。')
    if can and fixed: print(f"\n{names(fixed)}{'除了備忘稿小字以外' if any(i in can for i in fixed) else ''}的字不能移動，只能換圖或維持原樣。")
    none = [i for i in can if not i['move']]
    if none: print(f"\n{'、'.join(NAMES[i['role']] + ('（' + i['aspect'] + '）' if any(j['role'] == i['role'] and j['move'] for j in found) else '') for i in none if i is next(j for j in none if j['role'] == i['role']))}找不到完全沒有圖案的位置，所以沒有建議移到哪裡；可以自己調整、換圖或維持原樣。")
    print('---\n\n預覽圖（冒號後面是給 AI 看的，不要念給使用者）：')
    for it, f in zip(found, files): print(f"{f}：圖檔 {it['file']}" + (f"，建議的數值 {it['role']}:" + ','.join(f'{k}={float(v):g}' for k, v in it['move'].items()) if it['move'] else ''))
    return 4


def save(new):
    """new＝{比例: {頁面: 紀錄}}"""
    for a, p in new.items():
        path = write_record(a, p)
        if not path: print(f'失敗：{a} 的選擇存不下來（技能資料夾和工作目錄都不能寫入）。'); return 1
        print(f'已記錄 {a}：{path}（在雲端執行時不一定留得住，要再用 --pack 產生新安裝檔）')
        if path == work_record(a): print('（技能資料夾不能寫入，只存在工作目錄；要長期記住，請用 --pack 產生新安裝檔。）')
    return 0


def entry(it, choice, mv=None, mode=None):
    return {'file': it['file'], 'sha256': it['sha256'], 'choice': choice, **({'layout': mv} if mv else {}), **({'closing': mode} if mode else {}), 'blocked': [h[0] for h in it['hits']]}


def roles_of(text):
    """'all' 或空白＝None（還沒處理的全部）；否則是頁面清單，有不認得的就回傳 False"""
    if text in ('', 'all'): return None
    rs = text.split(','); return rs if all(r in ROLES for r in rs) else False


def aspects_of(opts): return [opts['aspect']] if 'aspect' in opts else list(FOLDERS)


def cmd_keep(opts):
    only = roles_of(opts['keep'])
    if only is False: print(f"失敗：頁面只能是 {'、'.join(ROLES)}。"); return 1
    _, clear, found, _ = scan(aspects_of(opts), only); new = clear
    for it in found: new.setdefault(it['aspect'], {})[it['role']] = entry(it, 'keep')
    if not new: print('沒有需要記錄的背景圖。'); return 0
    return save(new)


def cmd_apply(opts):
    """套用建議位置"""
    only = roles_of(opts['apply'])
    if only is False: print(f"失敗：頁面只能是 {'、'.join(ROLES)}。"); return 1
    _, clear, found, _ = scan(aspects_of(opts), only, advise=True); new = {}; done = []; rest = []
    for it in found:
        if it['move'] or it['covered']: new.setdefault(it['aspect'], {})[it['role']] = entry(it, 'layout' if it['move'] else 'keep', it['move'], 'noqa' if it['covered'] else None); done.append(it)
        elif it['hits']: rest.append(it)
    if not done: print('沒有可以套用的建議位置。請使用者選自己調整、換圖或維持原樣。'); return 1
    for a, p in clear.items(): new.setdefault(a, {}).update(p)
    if save(new): return 1
    for it in done: print(f"已套用 {it['aspect']} {NAMES[it['role']]}：{'，'.join((['不印問與答'] if it['covered'] else []) + ([say_move(it['role'], it['move'])] if it['move'] else []))}")
    if rest: print(f"還沒處理：{'、'.join(it['aspect'] + ' ' + NAMES[it['role']] for it in rest)}。請使用者選換圖或維持原樣；選維持原樣就執行 --keep。")
    return 0


def cmd_adjust(opts, store):
    """--try／--apply 帶數值：從原本位置移動，產生預覽圖；store＝同時存起來"""
    role, _, vals = opts['apply' if store else 'try'].partition(':'); has = [a for a in aspects_of(opts) if role in pick(a)]
    if role not in ROLES or not has: print('失敗：沒有這一頁的自訂背景圖。' if role in ROLES else f"失敗：頁面只能是 {'、'.join(ROLES)}。"); return 1
    if len(has) > 1: print('失敗：兩種比例都有圖，請加 --aspect=16:9 或 --aspect=4:3。'); return 1
    a = has[0]; lim = movable(role, a)
    try: v = {k: float(x) for k, x in (p.split('=', 1) for p in vals.split(',') if p)}
    except ValueError: v = {'?': 0}
    mv = {'dx': v.get('dx', 0.0), 'dy': v.get('dy', 0.0)}; xmax = lim[1]
    full = WIDTHS.get(role, (0,))[0]; names = {'dx', 'dy'} | ({'w'} if full else set()) | ({'flip'} if role == 'outline' else set())
    if full: mv['w'] = v.get('w', full); xmax += full - mv['w']
    if role == 'outline': mv['flip'] = bool(v.get('flip'))
    if set(v) - names or full and not NARROW[role] <= mv['w'] <= full or not lim[0] <= mv['dx'] <= xmax or not lim[2] <= mv['dy'] <= lim[3]:
        print(f'失敗：{NAMES[role]}可以用的數值是 dx {lim[0]:g} 到 {xmax:g}、dy {lim[2]:g} 到 {lim[3]:g}（吋，從原本位置算；負數＝往左、往上）' + (f'、w {NARROW[role]:g} 到 {full:g}' if full else '') + ('、flip 0 或 1' if role == 'outline' else '') + '。'); return 1
    _, _, found, _ = scan([a], [role])
    if not found: print('失敗：這張圖讀不出來。'); return 1
    it = found[0]; left = hits_of(measure(it['page'], role, a, it['inks'], mv), role, True)
    print(f"{NAMES[role]}：{say_move(role, mv)}。" + (f"仍會被擋到：{'、'.join(h[0] for h in left)}；請告訴使用者，由他決定要不要接受。" if left else '沒有遮擋。'))
    if not store or opts.get('preview'): print('預覽圖：' + shot(it, opts, mv))
    if not store: print('（還沒存。使用者滿意後，把 --try 換成 --apply 再執行一次。）'); return 0
    return save({a: {role: entry(it, 'layout', mv, 'noqa' if it['covered'] else None)}})


def cmd_closing(opts):
    """結尾頁不印問與答（noqa，字會被擋到就一起移開）或完全不印字（blank）"""
    mode = opts['closing']
    if mode not in MODES: print('失敗：--closing 只能是 noqa（不印問與答）或 blank（完全不印字）。'); return 1
    _, clear, found, _ = scan(aspects_of(opts), ['closing'], advise=mode == 'noqa')
    if not found: print('失敗：沒有結尾頁的自訂背景圖。'); return 1
    if save({it['aspect']: {'closing': entry(it, 'layout' if it['move'] else 'keep', it['move'], mode)} for it in found}): return 1
    print(f'{MODES[mode]}。規格檔寫 meta.closing.qa: false。')
    if any(it['hits'] and not it['move'] and hits_of(it['hits'], 'closing', True) for it in found) and mode == 'noqa': print('注意：結尾文字仍會被圖案擋到，而且找不到沒有圖案的位置；請告訴使用者。')
    return 0


def cmd_pack(out):
    out = os.path.abspath(out); files = []
    for d, ds, fs in os.walk(ROOT):
        ds[:] = sorted(x for x in ds if x != '__pycache__' and not x.startswith('.') and not (d == ROOT and x in ('maintaining', '背景圖檢查')))   # 預覽圖資料夾也不打包
        files += [os.path.join(d, f) for f in sorted(fs) if not f.startswith('.') and not f.endswith(('.pyc', '.zip', '.pptx', '.tmp'))]
    records = {os.path.join(folder(a), RECORD): {**read_pages(os.path.join(folder(a), RECORD)), **read_pages(work_record(a))} for a in FOLDERS}
    files = [f for f in files if f not in records]
    total = len(files) + sum(1 for p in records.values() if p)
    if total > MAX_FILES: print(f'失敗：安裝檔會有 {total} 個檔案，超過上限 {MAX_FILES}。'); return 1
    tmp = tempfile.mkdtemp(prefix='bgpack_')
    try:
        z = os.path.join(tmp, 'new.zip')
        with zipfile.ZipFile(z, 'w', zipfile.ZIP_DEFLATED) as zf:
            for f in files: zf.write(f, 'ppt4g/' + os.path.relpath(f, ROOT).replace(os.sep, '/'))
            for a in FOLDERS:
                p = records[os.path.join(folder(a), RECORD)]
                if p: zf.writestr(f'ppt4g/assets/{FOLDERS[a]}/{RECORD}', json.dumps({'version': 1, 'aspect': a, 'pages': p}, ensure_ascii=False, indent=1))
        with zipfile.ZipFile(z) as zf: zf.extractall(os.path.join(tmp, 'x'))
        cwd = os.path.join(tmp, 'cwd'); os.makedirs(cwd)   # 換到空的工作目錄，確認靠的是安裝檔裡的紀錄
        r = subprocess.run([sys.executable, os.path.join(tmp, 'x', 'ppt4g', 'scripts', 'check_bg.py')], cwd=cwd, capture_output=True, text=True, encoding='utf-8', env={**os.environ, 'PYTHONIOENCODING': 'utf-8'})
        if r.returncode: print('失敗：新安裝檔裡還有沒處理的背景圖，沒有產生檔案。先請使用者選好，再用 --apply 或 --keep 記錄。'); return 1
        shutil.copyfile(z, out)
    except OSError as e: print(f'失敗：無法打包（{e}）'); return 1
    finally: shutil.rmtree(tmp, ignore_errors=True)
    print(f'新安裝檔：{out}（{total} 個檔案，已確認重裝後不會再問）\n交給使用者時這樣說：請先把現在的 ppt4g 移除，再安裝這一份（不用解壓縮），以後就不會再問。這次的對話可以先繼續，不用等重裝；不重裝也能用，只是下次開新對話會再問一次。不知道怎麼移除或安裝，可以問我。'); return 0


def cmd_build(aspect):
    _, _, found, _ = scan([aspect])   # 讀不出來的檔案由 ppt4g.js 的 checkBg 提醒
    if found: print(f"背景圖可能擋到文字：{'；'.join(NAMES[i['role']] + '的' + '、'.join('問與答卡片會蓋住圖上的內容' if h[0] == COVERED else h[0] for h in i['hits']) for i in found)}。交付時要告訴使用者；執行 python3 scripts/check_bg.py 可看預覽圖並請他選擇處理方式。")
    return 0


def main():
    opts = dict((a.lstrip('-').split('=', 1) + [''])[:2] for a in sys.argv[1:])
    unknown = set(opts) - {'preview', 'keep', 'apply', 'try', 'closing', 'pack', 'build', 'aspect'}
    if 'try' in opts and not opts['try'] or unknown or ('pack' in opts and not opts['pack']) or opts.get('aspect', '16:9') not in FOLDERS: print(__doc__); return 1
    if 'build' in opts: return cmd_build(opts.get('aspect', '16:9'))
    if 'try' in opts: return cmd_adjust(opts, False)
    if 'apply' in opts: return cmd_adjust(opts, True) if ':' in opts['apply'] else cmd_apply(opts)
    if 'closing' in opts: return cmd_closing(opts)
    if 'keep' in opts: return cmd_keep(opts)
    if 'pack' in opts: return cmd_pack(opts['pack'])
    return cmd_check(opts)


if __name__ == '__main__': sys.exit(main())

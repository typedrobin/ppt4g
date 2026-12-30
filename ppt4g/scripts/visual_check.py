#!/usr/bin/env python3
"""visual_check.py deck.pptx —— 轉成 PDF／圖片後做「看得到的」檢查（補 check_deck 只看 XML 的不足）：
  1. 文字重疊：PDF 內相鄰文字的外框互相蓋住（折行蓋到下一個框、溢出）
  2. 內容侵入備忘稿區：大字（>25pt）落在 y>9.7 吋
  3. 字被方塊切掉（--gate 時是必修）：文字超出自己的方塊、被疊在上層的方塊蓋住、壓到洋蔥圖的圓框線
  4. 內容區留白：繪圖區（y 3.95–9.6）被墨跡覆蓋的格子比例過低，或有過大的空白帶
用法：python3 visual_check.py deck.pptx [--keep]   （需要 soffice、pdftotext、pdftoppm、PIL）
回傳碼：0 全部通過；有警告仍回 0（只印出），與 check_deck 一致。--gate 時：3 有必修；1 無法執行，或系統沒有中文字型、結果不可信。"""
import warnings; warnings.filterwarnings('ignore')
import sys, os, re, subprocess, tempfile, shutil, glob
from xml.etree import ElementTree as ET
from PIL import Image
from soffice_run import to_pdf, SofficeError

IN = 72.0
PW, PH = 20 * IN, 11.25 * IN   # PH 會依實際頁面高度更新（4:3 ＝ 20×15 吋）
EX = 0.0

def run(cmd):
    return subprocess.run(cmd, capture_output=True, text=True)

def _shapes(shapes, dx=0.0, dy=0.0, kx=1.0, ky=1.0):   # 攤平群組，座標換成頁面上的點（1/72 吋）；順序＝上下層順序
    for sh in shapes:
        if None in (sh.left, sh.top, sh.width, sh.height): continue
        x, y, w, h = dx + sh.left * kx, dy + sh.top * ky, sh.width * kx, sh.height * ky
        if sh.shape_type == 6:
            xf = sh._element.grpSpPr.find('{http://schemas.openxmlformats.org/drawingml/2006/main}xfrm')
            off, ext = (xf.chOff, xf.chExt) if xf is not None else (None, None)
            if off is None or ext is None or not ext.cx or not ext.cy: yield from _shapes(sh.shapes, dx, dy, kx, ky); continue
            gx, gy = w / ext.cx, h / ext.cy
            yield from _shapes(sh.shapes, x - off.x * gx, y - off.y * gy, gx, gy)
        else: yield sh, x / 12700, y / 12700, (x + w) / 12700, (y + h) / 12700

def _solid(sh):   # 不透明的實心填色才會蓋住字
    ns = '{http://schemas.openxmlformats.org/drawingml/2006/main}'
    sp = getattr(sh._element, 'spPr', None); f = sp.find(ns + 'solidFill') if sp is not None else None
    if f is None or not len(f) or sp.find(ns + 'ln') is None and sh.shape_type == 9: return False
    al = f[0].find(ns + 'alpha')
    return al is None or int(al.get('val', '100000')) >= 90000

def clipped(slide, words, tol=5.0):
    """找被方塊切掉的字。words：[(x0,y0,x1,y1,文字)]，單位為點。回傳 [(原因, 文字)]。
    上下只看字框中間六成（字型的上下留白不算字），超過 tol 點才算；文字框要幾乎整個在方塊裡，才當成「這個方塊的字」，所以刻意跨出方塊的標籤不會誤報。
    頁面底部的備忘稿小字（notes-line）不檢查；同一個詞也出現在橫幅時，靠位置與字高（16pt 的字框約 19 點，內文 24pt 以上至少 28 點）分辨是哪一邊的字。"""
    items = list(_shapes(slide.shapes)); sq = lambda t: re.sub(r'\s', '', t)
    texts = [(z, sq(sh.text_frame.text), b) for z, (sh, *b) in enumerate(items) if sh.has_text_frame and sh.text_frame.text.strip() and sh.name != 'notes-line']
    small = [(sq(sh.text_frame.text), b) for sh, *b in items if sh.name == 'notes-line' and sh.has_text_frame]
    boxy = lambda sh: (g := sh._element.find('.//{http://schemas.openxmlformats.org/drawingml/2006/main}prstGeom')) is not None and g.get('prst') in ('rect', 'roundRect', 'ellipse')   # 弧形、箭頭等外框比實際圖形大很多，不能拿外框比對
    fills = [(z, sh, b) for z, (sh, *b) in enumerate(items) if boxy(sh) and not (sh.has_text_frame and sh.text_frame.text.strip()) and _solid(sh)]
    out = []
    for x0, y0, x1, y1, w in words:
        if not sq(w) or y0 > PH or y1 - y0 <= 0: continue
        cx, cy, q = (x0 + x1) / 2, (y0 + y1) / 2, (y1 - y0) * 0.2
        r = (x0, y0 + q, x1, y1 - q)
        far = lambda b: max(b[0] - cx, 0, cx - b[2]) + max(b[1] - cy, 0, cy - b[3])
        if y1 - y0 < 24 and any(sq(w) in t and far(b) == 0 for t, b in small): continue
        own = [(far(b), -z, z, b) for z, t, b in texts if sq(w) in t]
        if not own or min(own)[0] > IN: continue
        _, _, z, tb = min(own)
        over = [b for zz, _, b in fills if zz > z and min(r[2], b[2]) - max(r[0], b[0]) > tol and min(r[3], b[3]) - max(r[1], b[1]) > tol]
        if over: out.append(('被上層的方塊蓋住', w)); continue
        home = [(zz, sh, b) for zz, sh, b in fills if zz < z and b[0] - 2 <= tb[0] and b[1] - 2 <= tb[1] and b[2] + 2 >= tb[2] and b[3] + 2 >= tb[3]]
        if home:
            b = max(home, key=lambda h: h[0])[2]
            if b[0] - r[0] > tol or r[2] - b[2] > tol or b[1] - r[1] > tol or r[3] - b[3] > tol: out.append(('超出方塊', w)); continue
        for _, sh, b in fills:   # 洋蔥圖的圓框線：字的四角一部分在圈內、一部分在圈外
            if sh.name != 'dg-ring': continue
            rx, ry, mx, my = (b[2] - b[0]) / 2, (b[3] - b[1]) / 2, (b[0] + b[2]) / 2, (b[1] + b[3]) / 2
            ins = [((x - mx) / rx) ** 2 + ((y - my) / ry) ** 2 < 1 for x in (r[0], r[2]) for y in (r[1], r[3])]
            if any(ins) and not all(ins): out.append(('壓到圓框線', w)); break
    return out

def no_cjk_font(prs):   # 議題 #15：簡報有中文、系統卻沒有任何含中文的字型時，畫面全是方框，折行與超框都量不準（實測：會漏掉一半以上的超框）
    if not any(re.search('[\u4e00-\u9fff]', t.text or '') for s in prs.slides for t in s._element.iter('{http://schemas.openxmlformats.org/drawingml/2006/main}t')): return False
    try: r = run(['fc-list', ':charset=7684', 'family'])   # 7684＝「的」
    except OSError: return False   # 沒有 fc-list 的系統查不到，不猜
    return r.returncode == 0 and not r.stdout.strip()

def main(deck, keep=False, gate=False):
    global PH, EX
    from pptx import Presentation
    prs = Presentation(deck); PH = prs.slide_height / 914400 * IN; EX = PH / IN - 11.25
    tmp = tempfile.mkdtemp(prefix='vcheck_')
    try:
        try: pdf = to_pdf(deck, tmp)
        except SofficeError as e: sys.exit(str(e))
        run(['pdftoppm', '-png', '-r', '30', pdf, tmp + '/pg'])
        run(['pdftotext', '-bbox', pdf, tmp + '/b.html'])
        txt = open(tmp + '/b.html', encoding='utf8').read()
        txt = re.sub(r'<!DOCTYPE[^>]*>', '', txt)
        txt = txt.replace('xmlns="http://www.w3.org/1999/xhtml"', '')
        root = ET.fromstring(txt)
        pages = root.findall('.//page')
        imgs = sorted(glob.glob(tmp + '/pg-*.png'))
        warns = []
        # PDF 沒有隱藏頁，頁數對不上時略過切字檢查，避免拿錯頁比對
        slides = list(prs.slides) if len(prs.slides) == len(pages) else None
        for i, pg in enumerate(pages, 1):
            sx = PW / float(pg.get('width')); sy = PH / float(pg.get('height'))
            words = []
            for w in pg.findall('word'):
                x0, y0, x1, y1 = [float(w.get(k)) for k in ('xMin', 'yMin', 'xMax', 'yMax')]
                words.append((x0 * sx, y0 * sy, x1 * sx, y1 * sy, w.text or ''))
            # 1 重疊（排除同一行相鄰：只看垂直方向有明顯交疊、水平也交疊的）
            bad = []
            for a in range(len(words)):
                A = words[a]
                for b in range(a + 1, len(words)):
                    B = words[b]
                    ox = min(A[2], B[2]) - max(A[0], B[0]); oy = min(A[3], B[3]) - max(A[1], B[1])
                    if ox <= 0 or oy <= 0: continue
                    small = min((A[2] - A[0]) * (A[3] - A[1]), (B[2] - B[0]) * (B[3] - B[1]))
                    if small > 0 and ox * oy / small > 0.35 and abs(A[1] - B[1]) > 3: bad.append((A[4], B[4]))
            if bad:
                warns.append(f'第{i}頁：{len(bad)} 處文字互相重疊（例：「{bad[0][0]}」與「{bad[0][1]}」），可能折行蓋到別的框')
            # 2 侵入備忘稿區 / 超出頁面；up＝小字為了避開頁尾的標誌往上移了多少
            up = max([0] + [9.8 + EX - sh.top / 914400 for sh in slides[i - 1].shapes if sh.name == 'notes-line' and sh.top]) if slides else 0
            up = up if up > 0.02 else 0
            intr = [w for w in words if (w[3] - w[1]) > 28 and w[3] > (9.7 + EX - up) * IN and i > 1 and not (w[4].isdigit() and w[0] > 18 * IN)]
            if intr: warns.append(f'第{i}頁：大字「{intr[0][4]}」落在備忘稿保留區（y>{9.7 - up:.4g} 吋，4:3 為 y>{13.45 - up:.4g} 吋）')
            if any(w[0] < -2 or w[2] > PW + 2 or w[3] > PH + 2 for w in words):
                warns.append(f'第{i}頁：文字超出頁面邊界')
            # 3 字被方塊切掉
            cut = clipped(slides[i - 1], words) if slides else []
            if cut: warns.append(f'第{i}頁：{len(cut)} 處文字被方塊切掉（例：「{cut[0][1]}」{cut[0][0]}）；請縮短文字、減少項目或調整位置')
            # 4 留白
            if i - 1 < len(imgs):
                im = Image.open(imgs[i - 1]).convert('L'); W, H = im.size
                px = lambda inch: int(inch / 20 * W)
                py = lambda inch: int(inch / (11.25 + EX) * H)
                x0, x1, y0, y1 = px(1.51), px(18.75), py(3.95), py(9.6 + EX - up)
                cols, rows = 12, 6
                filled = 0; rowfill = [0] * rows
                for r in range(rows):
                    for c in range(cols):
                        cx0 = x0 + (x1 - x0) * c // cols; cx1 = x0 + (x1 - x0) * (c + 1) // cols
                        cy0 = y0 + (y1 - y0) * r // rows; cy1 = y0 + (y1 - y0) * (r + 1) // rows
                        cell = im.crop((cx0, cy0, cx1, cy1))
                        dark = sum(1 for p in cell.getdata() if p < 235)
                        if dark / max(1, cell.size[0] * cell.size[1]) > 0.04: filled += 1; rowfill[r] += 1
                ratio = filled / (cols * rows)
                is_content = i > 2 and any(w[1] > 1.85 * IN and w[1] < 3.9 * IN for w in words)  # 有重點句（議題 #18：v10 起 16:9 的重點句上移到 2.0 吋，原本從 2.4 吋找，16:9 一直沒有檢查到）
                if is_content and ratio < 0.33:
                    warns.append(f'第{i}頁：繪圖區只有 {ratio*100:.0f}% 有內容（偏空，建議放大圖或加內容）')
                if is_content:
                    empty = [r for r in range(rows) if rowfill[r] == 0]
                    band = max((len(x) for x in ''.join('0' if n == 0 else '1' for n in rowfill).split('1')), default=0)   # 最長的連續空白列數；上下平均分散的留白不算
                    if (band >= 3 or EX and len(empty) >= 3) and ratio >= 0.33: warns.append(f'第{i}頁：繪圖區有連續空白帶（{len(empty)}/{rows} 列無內容）')
        print(f'視覺檢查：{len(pages)} 頁，警告 {len(warns)}')
        for w in warns: print('警告', w)
        if keep: print('暫存：', tmp)
        nofont = '系統沒有中文字型，畫面上的中文是方框，折行、超框與重疊都量不準；請安裝 Noto Sans CJK TC 後重跑' if no_cjk_font(prs) else ''
        if nofont: print('警告', nofont)
        if gate:   # 關卡：渲染後的文字重疊／被方塊切掉／侵入備忘稿區／超出頁面是必修
            blocked = [w for w in warns if re.search('文字互相重疊|文字被方塊切掉|備忘稿保留區|文字超出頁面邊界', w)]
            for w in blocked: print('必修', w)
            if blocked: print(f'關卡未通過：{len(blocked)} 項必修'); return 3
            if nofont: sys.exit(nofont)   # 抓得到的照擋；沒抓到不能算通過，交給 gate.py 印成「視覺檢查未執行」
        return 0
    finally:
        if not keep: shutil.rmtree(tmp, ignore_errors=True)

a = [x for x in sys.argv[1:] if not x.startswith('--')]
if not a: sys.exit('用法：python3 visual_check.py deck.pptx [--keep]')
sys.exit(main(a[0], '--keep' in sys.argv, '--gate' in sys.argv))

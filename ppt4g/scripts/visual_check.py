#!/usr/bin/env python3
"""visual_check.py deck.pptx —— 轉成 PDF／圖片後做「看得到的」檢查（補 check_deck 只看 XML 的不足）：
  1. 文字重疊：PDF 內相鄰文字的外框互相蓋住（折行蓋到下一個框、溢出）
  2. 內容侵入備忘稿區：大字（>25pt）落在 y>9.7 吋
  3. 內容區留白：繪圖區（y 3.95–9.6）被墨跡覆蓋的格子比例過低，或有過大的空白帶
用法：python3 visual_check.py deck.pptx [--keep]   （需要 soffice、pdftotext、pdftoppm、PIL）
回傳碼：0 全部通過；有警告仍回 0（只印出），與 check_deck 一致。"""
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

def main(deck, keep=False, gate=False):
    global PH, EX
    from pptx import Presentation
    PH = Presentation(deck).slide_height / 914400 * IN; EX = PH / IN - 11.25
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
            # 2 侵入備忘稿區 / 超出頁面
            intr = [w for w in words if (w[3] - w[1]) > 28 and w[3] > (9.7 + EX) * IN and i > 1 and not (w[4].isdigit() and w[0] > 18 * IN)]
            if intr: warns.append(f'第{i}頁：大字「{intr[0][4]}」落在備忘稿保留區（y>9.7 吋，4:3 為 y>13.45 吋）')
            if any(w[0] < -2 or w[2] > PW + 2 or w[3] > PH + 2 for w in words):
                warns.append(f'第{i}頁：文字超出頁面邊界')
            # 3 留白
            if i - 1 < len(imgs):
                im = Image.open(imgs[i - 1]).convert('L'); W, H = im.size
                px = lambda inch: int(inch / 20 * W)
                py = lambda inch: int(inch / (11.25 + EX) * H)
                x0, x1, y0, y1 = px(1.51), px(18.75), py(3.95), py(9.6 + EX)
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
                is_content = i > 2 and any(w[1] > 2.4 * IN and w[1] < 3.9 * IN for w in words)  # 有重點句
                if is_content and ratio < 0.33:
                    warns.append(f'第{i}頁：繪圖區只有 {ratio*100:.0f}% 有內容（偏空，建議放大圖或加內容）')
                if is_content:
                    empty = [r for r in range(rows) if rowfill[r] == 0]
                    if len(empty) >= 3 and ratio >= 0.33: warns.append(f'第{i}頁：繪圖區有連續空白帶（{len(empty)}/{rows} 列無內容）')
        print(f'視覺檢查：{len(pages)} 頁，警告 {len(warns)}')
        for w in warns: print('警告', w)
        if keep: print('暫存：', tmp)
        if gate:   # 關卡：渲染後的文字重疊／侵入備忘稿區／超出頁面是必修
            blocked = [w for w in warns if re.search('文字互相重疊|備忘稿保留區|文字超出頁面邊界', w)]
            for w in blocked: print('必修', w)
            if blocked: print(f'關卡未通過：{len(blocked)} 項必修'); return 3
        return 0
    finally:
        if not keep: shutil.rmtree(tmp, ignore_errors=True)

a = [x for x in sys.argv[1:] if not x.startswith('--')]
if not a: sys.exit('用法：python3 visual_check.py deck.pptx [--keep]')
sys.exit(main(a[0], '--keep' in sys.argv, '--gate' in sys.argv))

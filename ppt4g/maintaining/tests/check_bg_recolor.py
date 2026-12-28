#!/usr/bin/env python3
"""背景圖依主題轉色的測試。用法：python3 maintaining/tests/check_bg_recolor.py
在暫存資料夾複製整個技能、把背景資料夾換成人工合成的圖，建置後從 pptx 取出嵌入的背景圖量測，不動技能本身的檔案。
檢查：
  1. 有色彩的圖＋指定與偵測不同的主題：嵌入圖的平均色相落在目標主題色相 ±12° 內，平均亮度（OKLab L）與原圖差 < 0.02，資料夾裡的原圖位元組不變。
  2. 沒指定主題：嵌入圖就是原圖（位元組相同）。
  3. 指定的主題就是從圖偵測到的主題：不轉（位元組相同）。
  4. 指定石墨灰：嵌入圖平均彩度 < 0.01，亮度與原圖差 < 0.02。
  5. 幾乎沒有色彩的圖（灰階）＋指定主題：維持原圖（位元組相同）。"""
import glob, hashlib, io, json, math, os, shutil, subprocess, sys, tempfile, zipfile
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
fails = []
M1 = np.array([[0.4122214708, 0.5363325363, 0.0514459929], [0.2119034982, 0.6806995451, 0.1073969566], [0.0883024619, 0.2817188376, 0.6299787005]])
M2 = np.array([[0.2104542553, 0.7936177850, -0.0040720468], [1.9779984951, -2.4285922050, 0.4505937099], [0.0259040371, 0.7827717662, -0.8086757660]])


def check(ok, msg):
    print(('  ok   ' if ok else '  FAIL ') + msg)
    if not ok: fails.append(msg)


def lab_of(img):
    a = np.asarray(img.convert('RGB'), dtype=np.float64) / 255.0
    lin = np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
    return ((lin @ M1.T) ** (1 / 3)) @ M2.T


def stats(img):
    lab = lab_of(img); A, B = lab[..., 1], lab[..., 2]; c = np.hypot(A, B); m = c >= 0.025
    hue = math.degrees(math.atan2(B[m].sum(), A[m].sum())) % 360 if m.any() else None
    return {'L': float(lab[..., 0].mean()), 'C': float(c.mean()), 'hue': hue}


def hue_gap(a, b): return abs(((a - b + 540) % 360) - 180)


def make_color(path):
    h, w = 540, 960
    y, x = np.mgrid[0:h, 0:w]; t = (x / w * 0.6 + y / h * 0.4)[..., None]
    lo = np.array([255, 235, 250]); hi = np.array([205, 90, 175])   # 淺粉紫到洋紅，色相約 330°
    Image.fromarray((lo + (hi - lo) * t).astype(np.uint8), 'RGB').resize((1920, 1080)).save(path, quality=95)


def make_gray(path):
    h, w = 540, 960
    y, x = np.mgrid[0:h, 0:w]; v = (250 - 60 * (x / w))[..., None] * np.ones(3)
    Image.fromarray(v.astype(np.uint8), 'RGB').resize((1920, 1080)).save(path, quality=95)


def embedded_bgs(pptx):
    out = []
    with zipfile.ZipFile(pptx) as z:
        for n in z.namelist():
            if n.startswith('ppt/media/'):
                data = z.read(n)
                try: im = Image.open(io.BytesIO(data))
                except Exception: continue
                if im.size == (1920, 1080): out.append((data, im))
    return out


def sha(b): return hashlib.sha256(b).hexdigest()


tmp = tempfile.mkdtemp(prefix='bgrecolor_')
try:
    work = os.path.join(tmp, 'ppt4g'); shutil.copytree(ROOT, work, ignore=shutil.ignore_patterns('__pycache__', '*.zip'))
    bgdir = os.path.join(work, 'assets', 'my_bg16b9')   # 使用者的資料夾：優先於預設圖

    def setbg(kind):
        for f in glob.glob(os.path.join(bgdir, '*')):
            if os.path.basename(f) != 'README.txt': os.remove(f)
        p = os.path.join(bgdir, 'content.jpg'); (make_color if kind == 'color' else make_gray)(p)
        return p, open(p, 'rb').read()

    def build(theme):
        pp = os.path.join(tmp, f'out_{theme or "none"}_{len(os.listdir(tmp))}.pptx')
        cmd = ['node', os.path.join(work, 'make.js'), os.path.join(work, 'example_spec.json'), f'--out={pp}'] + ([f'--theme={theme}'] if theme else [])
        env = {k: v for k, v in os.environ.items() if not k.startswith('PPT4G_')}   # smoke.sh 會設 PPT4G_OUT 等，會改掉輸出位置
        r = subprocess.run(cmd, capture_output=True, text=True, cwd=work, env=env)
        if not os.path.exists(pp):
            print((r.stdout + r.stderr)[-800:]); check(False, f'建置失敗（theme={theme}）'); return None, r.stdout
        return pp, r.stdout

    themes = json.load(open(os.path.join(ROOT, 'themes.json'), encoding='utf-8')); themes = themes.get('themes', themes)
    hue_of = {k: v['hue'] for k, v in themes.items()}

    print('有色彩的背景圖')
    src_path, src_bytes = setbg('color'); src = stats(Image.open(src_path))
    nearest = min((k for k in hue_of if k != '石墨灰'), key=lambda k: hue_gap(hue_of[k], src['hue']))
    target = '湖水藍' if nearest != '湖水藍' else '森林綠'
    print(f'  （合成圖色相 {src["hue"]:.0f}°，最接近的主題 {nearest}；測試用目標主題 {target}）')

    pp, log = build(target)
    if pp:
        bgs = embedded_bgs(pp); check(bool(bgs), '1 嵌入了背景圖')
        for data, im in bgs[:1]:
            s = stats(im)
            check(s['hue'] is not None and hue_gap(s['hue'], hue_of[target]) <= 12, f'1 轉色後色相接近 {target}（{s["hue"]:.0f}° vs {hue_of[target]:.0f}°）')
            check(abs(s['L'] - src['L']) < 0.02, f'1 亮度不變（差 {abs(s["L"] - src["L"]):.4f}）')
        check('依主題轉色' in log, '1 建置訊息有說明轉色')
        check(open(src_path, 'rb').read() == src_bytes, '1 資料夾裡的原圖位元組不變')

    pp, _ = build(None)
    if pp: check(all(d == src_bytes for d, _ in embedded_bgs(pp)) and bool(embedded_bgs(pp)), '2 沒指定主題：嵌入圖就是原圖')

    pp, log = build(nearest)
    if pp: check(all(d == src_bytes for d, _ in embedded_bgs(pp)) and bool(embedded_bgs(pp)), f'3 指定的主題就是偵測到的（{nearest}）：不轉')

    pp, log = build('石墨灰')
    if pp:
        bgs = embedded_bgs(pp)
        if bgs:
            s = stats(bgs[0][1])
            check(s['C'] < 0.01, f'4 石墨灰：彩度接近 0（{s["C"]:.4f}）')
            check(abs(s['L'] - src['L']) < 0.02, f'4 石墨灰：亮度不變（差 {abs(s["L"] - src["L"]):.4f}）')
        else: check(False, '4 石墨灰：找不到嵌入的背景圖')

    print('幾乎沒有色彩的背景圖')
    gp, gbytes = setbg('gray')
    pp, log = build(target)
    if pp:
        bgs = embedded_bgs(pp)
        check(bool(bgs) and all(d == gbytes for d, _ in bgs), '5 灰階圖＋指定主題：維持原圖')
        check('幾乎沒有色彩' in log, '5 建置訊息有說明')
finally:
    shutil.rmtree(tmp, ignore_errors=True)

print('通過' if not fails else f'未通過 {len(fails)} 項')
sys.exit(1 if fails else 0)

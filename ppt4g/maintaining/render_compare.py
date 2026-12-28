#!/usr/bin/env python3
"""改動前後的渲染比對：確認「沒有外觀變化」時用，不必逐頁看圖，只印摘要。

用法：
  python3 maintaining/render_compare.py build <資料夾> [範例名稱…]   建置範例並渲染成 40dpi 圖片（預設 example、example_flow、example_hierarchy、example_compare）
  python3 maintaining/render_compare.py diff <前資料夾> <後資料夾> [--thr=0.2]   比對內嵌圖片雜湊與逐頁像素差異

diff 的判定：任一頁的差異像素超過門檻（預設 0.2%）、頁數不同、尺寸不同、少了檔案，回傳 1；內嵌圖片雜湊不同只當資訊印出
（像素相同但雜湊不同，多半是重新編碼）。需要 node、soffice、pdftoppm、Pillow。
"""
import glob, hashlib, os, shutil, subprocess, sys, zipfile
from PIL import Image, ImageChops

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'scripts'))
from soffice_run import to_pdf, SofficeError
DEFAULT = ['example', 'example_flow', 'example_hierarchy', 'example_compare']


def build(out, names):
    for tool in ('node', 'soffice', 'pdftoppm'):
        if not shutil.which(tool):
            print(f'FAIL 找不到 {tool}'); return 1
    os.makedirs(out, exist_ok=True)
    env = dict(os.environ, PPT4G_OUT=out, PPT4G_ALLOW_VIOLATIONS='1')   # 範例是型錄，關卡降級為警告
    for n in names:
        r = subprocess.run(['node', n + '.js'], cwd=ROOT, env=env, capture_output=True, text=True)
        if r.returncode:
            print('FAIL 建置失敗', n); print(r.stderr[-300:]); return 1
        try: to_pdf(os.path.join(out, n + '.pptx'), out)
        except SofficeError as e:
            print('FAIL', n, e); return 1
        subprocess.run(['pdftoppm', '-r', '40', '-png', os.path.join(out, n + '.pdf'), os.path.join(out, n)], capture_output=True)
    print(f'已建置並渲染 {len(names)} 份：{out}（{len(glob.glob(os.path.join(out, "*.png")))} 頁）')
    return 0


def media(p):
    z = zipfile.ZipFile(p)
    return sorted(hashlib.md5(z.read(i)).hexdigest() for i in z.namelist() if i.startswith('ppt/media/'))


def pct(a, b):
    """兩張圖差異像素（灰階差 > 8）佔全圖的百分比；尺寸不同算 100"""
    A, B = Image.open(a).convert('RGB'), Image.open(b).convert('RGB')
    if A.size != B.size:
        return 100.0
    d = ImageChops.difference(A, B).convert('L').point(lambda v: 255 if v > 8 else 0)
    return d.histogram()[255] * 100.0 / (A.width * A.height)


def diff(a, b, thr):
    bad, pages, worst = [], 0, 0.0
    na = {os.path.basename(f) for f in glob.glob(os.path.join(a, '*.png'))}
    nb = {os.path.basename(f) for f in glob.glob(os.path.join(b, '*.png'))}
    for f in sorted(na - nb): bad.append(f'後面少了 {f}')
    for f in sorted(nb - na): bad.append(f'前面少了 {f}')
    for f in sorted(na & nb):
        pages += 1
        p = pct(os.path.join(a, f), os.path.join(b, f)); worst = max(worst, p)
        if p > thr: bad.append(f'{f} 差異 {p:.2f}%')
    info = []
    for pa in sorted(glob.glob(os.path.join(a, '*.pptx'))):
        pb = os.path.join(b, os.path.basename(pa))
        if not os.path.exists(pb): bad.append(f'後面少了 {os.path.basename(pa)}'); continue
        same = media(pa) == media(pb)
        info.append(f'{os.path.basename(pa)} 內嵌圖片雜湊{"相同" if same else "不同"}（{len(media(pa))}／{len(media(pb))} 個）')
    print(f'比對 {pages} 頁；差異超過 {thr}% 的有 {sum(1 for x in bad if "差異" in x)} 頁；最大差異 {worst:.3f}%')
    for x in info: print('  ' + x)
    for x in bad[:12]: print('  ✗ ' + x)
    if len(bad) > 12: print(f'  …另有 {len(bad) - 12} 項')
    print('結果：' + ('有外觀變化' if bad else '外觀相同'))
    return 1 if bad else 0


if __name__ == '__main__':
    a = sys.argv[1:]
    if len(a) >= 2 and a[0] == 'build':
        sys.exit(build(a[1], a[2:] or DEFAULT))
    if len(a) >= 3 and a[0] == 'diff':
        thr = next((float(x.split('=')[1]) for x in a if x.startswith('--thr=')), 0.2)
        sys.exit(diff(a[1], a[2], thr))
    print(__doc__); sys.exit(2)

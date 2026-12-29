#!/usr/bin/env python3
"""配色主題總覽圖：每種主題各一頁封面＋一頁內容（圖表＋數字卡），拼成一張總覽圖。規劃階段請使用者選配色主題時給他看。
用法：python3 scripts/theme_preview.py [--white] [--aspect=16:9|4:3] [--out=路徑.jpg]（約 1 分鐘；需要 node、soffice、pdftoppm）
兩種用法（背景資料夾的內容每次部署都不同，所以不能把有背景的預覽固定附在技能包裡）：
  · 現場版（預設）：依「目前」背景資料夾渲染（使用者的圖優先，沒有就用預設圖）；有背景圖就是「該圖轉成各主題色」的樣子，資料夾空的＝白底。預設輸出 ./theme_preview_live.jpg（工作目錄），不動技能包裡的檔案。
  · --white（維護用）：一律白底，不管背景資料夾有什麼；預設輸出 assets/theme_preview.jpg，也就是隨技能包附上、背景資料夾空的時候給使用者看的那張。新增主題或改了色票才需要重做。"""
import glob, json, os, shutil, subprocess, sys, tempfile
from PIL import Image, ImageDraw, ImageFont
from soffice_run import to_pdf, SofficeError
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
args = dict(a.lstrip('-').split('=', 1) for a in sys.argv[1:] if a.startswith('--') and '=' in a)
WHITE = '--white' in sys.argv
aspect = args.get('aspect', '16:9')
out = args.get('out', os.path.join(ROOT, 'assets', 'theme_preview.jpg') if WHITE else os.path.join(os.getcwd(), 'theme_preview_live.jpg'))
themes = list(json.load(open(os.path.join(ROOT, 'themes.json'), encoding='utf-8')))   # 新增配色時自動跟著多一格
CONTENT_PAGE = 5   # example_spec.json：封面1、大綱2、卡片3、流程4、圖表＋數字卡5
tmp = tempfile.mkdtemp(prefix='themeprev_')
try:
    MAKE_ROOT = ROOT
    if WHITE:   # 白底：複製整個技能到暫存資料夾、清空背景資料夾，再用那份建置（不動原本的背景資料夾）
        MAKE_ROOT = os.path.join(tmp, 'skill')
        shutil.copytree(ROOT, MAKE_ROOT, ignore=shutil.ignore_patterns('__pycache__', '*.zip', '*.pptx'))
        for d in ('bg16b9', 'bg4b3', 'my_bg16b9', 'my_bg4b3'):
            for f in glob.glob(os.path.join(MAKE_ROOT, 'assets', d, '*')):
                if os.path.basename(f) != 'README.txt': os.remove(f)
    shutil.copy(os.path.join(ROOT, 'example_spec.json'), tmp)
    shutil.copytree(os.path.join(ROOT, 'assets', 'example'), os.path.join(tmp, 'assets', 'example'))
    shots = []
    for t in themes:
        pp = os.path.join(tmp, f'{t}.pptx')
        r = subprocess.run(['node', os.path.join(MAKE_ROOT, 'make.js'), os.path.join(tmp, 'example_spec.json'), f'--theme={t}', f'--aspect={aspect}', f'--out={pp}'], capture_output=True, text=True, env=dict({k: v for k, v in os.environ.items() if k != 'PPT4G_OUT'}, PPT4G_ALLOW_VIOLATIONS='1'))   # PPT4G_OUT 會蓋過 --out，簡報會存到別處
        if not os.path.exists(pp): sys.exit(f'建置 {t} 失敗：\n' + (r.stdout + r.stderr)[-600:])
        try: to_pdf(pp, tmp, timeout=240)
        except SofficeError as e: sys.exit(f'轉 {t} 失敗：{e}')
        for pg in (1, CONTENT_PAGE):
            subprocess.run(['pdftoppm', '-png', '-r', '36', '-f', str(pg), '-l', str(pg), os.path.join(tmp, f'{t}.pdf'), os.path.join(tmp, f'{t}-{pg}')], check=True)
        g = lambda pg: Image.open(glob.glob(os.path.join(tmp, f'{t}-{pg}-*.png'))[0]).convert('RGB')
        shots.append((t, g(1), g(CONTENT_PAGE)))
    w, h = shots[0][1].size; pad, lab = 14, 34
    try: font = ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc', 22)
    except Exception: font = ImageFont.load_default()
    cols = 2; rows = -(-len(shots) // cols); cw = w * 2 + pad; ch = h + lab
    sheet = Image.new('RGB', (cols * cw + (cols + 1) * pad * 2, rows * ch + (rows + 1) * pad), 'white'); d = ImageDraw.Draw(sheet)
    for i, (t, a, b) in enumerate(shots):
        x = pad * 2 + (i % cols) * (cw + pad * 2); y = pad + (i // cols) * (ch + pad)
        d.text((x, y + 2), f'{i + 1}. {t}', fill=(40, 40, 50), font=font)
        for k, im in enumerate((a, b)):
            sheet.paste(im, (x + k * (w + pad), y + lab)); d.rectangle([x + k * (w + pad) - 1, y + lab - 1, x + k * (w + pad) + w, y + lab + h], outline=(205, 205, 212))
    sheet.save(out, quality=84, optimize=True); print(out, sheet.size, f'{os.path.getsize(out) // 1024} KB')
finally:
    shutil.rmtree(tmp, ignore_errors=True)

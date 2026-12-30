#!/usr/bin/env python3
"""檢查使用者自己的背景圖（assets/my_bg16b9、my_bg4b3）有沒有擋到文字；同一組圖只需處理一次。只用 Pillow。
用法（在技能資料夾執行）：
  python3 scripts/check_bg.py [--preview=資料夾]     叫出技能時跑：沒有自訂圖、或都處理過就說「不用處理」；有遮擋就產生預覽圖，並印出要對使用者說的話
  python3 scripts/check_bg.py --keep                 使用者選「維持原樣」：記下目前這組圖，以後不再問
  python3 scripts/check_bg.py --pack=新安裝檔.zip    把技能資料夾（含背景圖與紀錄）打包成新安裝檔，並解開確認不會再問
  python3 scripts/check_bg.py --build --aspect=16:9  建置時由 ppt4g.js 呼叫：前面漏了檢查才提醒，不產生預覽圖、不寫紀錄
回傳值：0＝不用處理或已完成；4＝有新的遮擋，要請使用者決定；1＝失敗。
紀錄檔 bg_layout.json 和圖放在一起；資料夾不能寫入時，改存在工作目錄（bg_layout_16b9.json、bg_layout_4b3.json），讀取時以工作目錄的為準。
只比對圖片內容的指紋（SHA-256）：圖沒換就不再問，檢查標準改版也一樣。"""
import hashlib, json, os, re, shutil, subprocess, sys, tempfile, zipfile
try:
    from PIL import Image, ImageDraw, ImageFont, ImageStat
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


def boxes(role, aspect):
    """[名稱, x, y, w, h（吋）, 文字顏色種類, 最低對比]。位置取自 ppt4g.js；標題取文字實際會佔的高度，不是整個版位。
    check_bg_overlap.py 會拿實際建出的簡報核對，改版面時這裡要一起改。"""
    e = EXTRA[aspect]; d = e / 2; lead = 0.4 if e else 0.0
    big, small = 3.0, 4.5   # 大字 3:1、小字 4.5:1（WCAG）
    if role == 'cover':
        return [['標題', 9.0, 2.35 + d, 10.25, 2.2, 'title', big], ['作者', 9.0, 5.38 + d, 10.25, 0.88, 'core', big],
                ['日期', 9.02, 6.3 + d, 8.39, 0.66, 'caption', big], ['說明小字', 9.02, 7.3 + d, 10.25, 1.1, 'caption', small]]
    if role == 'outline':
        return [['標題', 3.75, 1.35, 3.0, 1.25, 'title', big], ['項目文字', 4.4, 2.98 + d, 8.8, min(7.25, 6.62 + e - d), 'text', big],
                ['插圖', 13.68, 3.84 + d, 3.64, 3.92, 'text', big]]
    if role == 'section':
        return [['標題', 4.0, 3.7 + d, 12.0, 2.4, 'title', big], ['副標', 5.0, 6.0 + d, 10.0, 1.64, 'text', big]]
    if role == 'content':
        top = 2.0 + lead
        return [['標題', 1.46, 0.4, 17.08, 1.0, 'title', big], ['重點句', 1.5, top, 17.0, 1.1, 'text', big],
                ['內容區', 1.51, 3.35 + lead, 17.24, 6.25 + e - lead, 'text', big],
                ['備忘稿小字', 1.51, 9.8 + e, 15.6, 1.35, 'caption', small], ['頁碼', 17.9, 10.2 + e, 1.1, 0.7, 'caption', big]]
    # 結尾頁兩種版面都檢查：預設印問與答（卡片有底色，只看標題），不印時文字在中間
    return [['標題（有問與答）', 6.0, 0.6, 8.0, 1.0, 'text', big], ['副標（有問與答）', 6.0, 1.55, 8.0, 0.8, 'core', big],
            ['結尾文字（沒有問與答）', 7.0, 5.37 + d, 8.0, 0.99, 'text', big], ['副標（沒有問與答）', 7.0, 6.5 + d, 8.0, 0.8, 'core', big]]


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


def measure(path, role, aspect, inks):
    """回傳 (每個位置的 [名稱, 干擾比例, 有干擾的格子], 縮小後的圖)。"""
    im = load(path).resize((20 * PX, round((11.25 + EXTRA[aspect]) * PX)), Image.BOX)   # 圖會被拉成整頁，照拉伸後的樣子量
    out = []
    for name, x, y, w, h, ink, need in boxes(role, aspect):
        x0, y0, x1, y1 = (round(v * PX) for v in (x, y, x + w, y + h)); x1 = min(x1, im.width); y1 = min(y1, im.height)
        bad = []; cells = []
        for cy in range(y0, y1 - CELL // 2, CELL):
            for cx in range(x0, x1 - CELL // 2, CELL):
                box = (cx, cy, min(cx + CELL, x1), min(cy + CELL, y1)); st = ImageStat.Stat(im.crop(box)); cells.append((box, st.mean, max(st.stddev)))
        base = [sorted(c[1][i] for c in cells)[len(cells) * 9 // 10] for i in range(3)]   # 取偏淺的一側當底色：圖案佔一半以上時，空白處才不會反被當成圖案
        for box, mean, sd in cells:
            if (lum(mean) + 0.05) / (inks[ink] + 0.05) < need or sd > NOISE or max(abs(mean[i] - base[i]) for i in range(3)) > JUMP: bad.append(box)
        out.append([name, len(bad) / len(cells), bad])
    return out, im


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
        return {r: p for r, p in pages.items() if r in ROLES and isinstance(p, dict) and isinstance(p.get('sha256'), str) and p.get('choice') in ('clear', 'keep')}
    except (OSError, ValueError, KeyError, TypeError, AttributeError): return {}


def handled(aspect, role, sha):
    return any(read_pages(p).get(role, {}).get('sha256') == sha for p in (work_record(aspect), os.path.join(folder(aspect), RECORD)))


def write_record(aspect, new):
    """寫進圖片資料夾；不能寫就寫工作目錄。回傳寫到哪裡。"""
    if not new: return None
    for path in (os.path.join(folder(aspect), RECORD), work_record(aspect)):
        pages = {**read_pages(os.path.join(folder(aspect), RECORD)), **read_pages(work_record(aspect)), **new}
        tmp = path + '.tmp'
        try:
            with open(tmp, 'w', encoding='utf-8') as f: json.dump({'version': 1, 'aspect': aspect, 'pages': pages}, f, ensure_ascii=False, indent=1)
            os.replace(tmp, path); return path
        except OSError:
            try: os.remove(tmp)
            except OSError: pass
    return None


def scan(aspects):
    """回傳 (有沒有自訂圖, 沒遮擋的新圖, 有遮擋的頁, 讀不出來的檔案)。處理過的圖只比對指紋，不分析。"""
    has = False; clear = {}; found = []; broken = []; inks = None
    for a in aspects:
        for role, f in pick(a).items():
            has = True; path = os.path.join(folder(a), f)
            try:
                with open(path, 'rb') as fh: sha = hashlib.sha256(fh.read()).hexdigest()
                if handled(a, role, sha): continue
                inks = inks or ink_lum(); res, im = measure(path, role, a, inks)
            except (OSError, ValueError, SyntaxError, Image.DecompressionBombError):
                if (a, f) not in broken: broken.append((a, f))
                continue
            hit = [r for r in res if r[1] > BAD_SHARE]
            if hit: found.append({'aspect': a, 'role': role, 'file': f, 'sha256': sha, 'hits': hit, 'im': im})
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


def preview(item, out):
    """整頁背景圖＋每個文字位置的框：紅框＝被擋到（紅點是有圖案或顏色太深的地方），灰框＝沒問題。"""
    k = 2; im = item['im'].resize((item['im'].width * k, item['im'].height * k), Image.BICUBIC).convert('RGBA')
    layer = Image.new('RGBA', im.size, (0, 0, 0, 0)); d = ImageDraw.Draw(layer); hits = {h[0]: h[2] for h in item['hits']}; ft = font(26)
    for cells in hits.values():
        for c in cells: d.rectangle([v * k for v in c], fill=(214, 30, 30, 90))
    for i, (name, x, y, w, h, *_rest) in enumerate(boxes(item['role'], item['aspect']), 1):
        bad = name in hits; col = (200, 16, 16, 255) if bad else (120, 120, 130, 255); s = PX * k
        d.rectangle([x * s, y * s, min((x + w) * s, im.width - 2), (y + h) * s], outline=col, width=5 if bad else 2)
        label = f'{i} {name}' if ft else str(i)
        tw = d.textlength(label, font=ft) if ft else 12
        d.rectangle([x * s, y * s, x * s + tw + 14, y * s + (36 if ft else 16)], fill=col); d.text((x * s + 7, y * s + 1), label, fill='white', font=ft)
    Image.alpha_composite(im, layer).convert('RGB').save(out, quality=88)


def where(found, many):
    L = []
    for it in found:
        L.append(f"- {it['aspect'] + ' ' if many else ''}{NAMES[it['role']]}（{it['file']}）：{'、'.join(h[0] for h in it['hits'])}")
    return '\n'.join(L)


def cmd_check(opts):
    has, clear, found, broken = scan(list(FOLDERS))
    if not has: print('沒有使用者自己的背景圖，不用處理。'); return 0
    for a, p in clear.items(): write_record(a, p)
    for a, f in broken: print(f'注意：{a} 的 {f} 讀不出來，沒有檢查；請換一個檔案。')
    if not found: print('背景圖不用處理：沒有新的遮擋。直接照平常的開場進行，不必向使用者提起。'); return 0
    out = opts.get('preview') or os.path.join(os.getcwd(), '背景圖檢查'); os.makedirs(out, exist_ok=True); files = []
    for it in found:
        p = os.path.join(out, f"{FOLDERS[it['aspect']][5:]}_{it['role']}.jpg"); preview(it, p); files.append(p)
    print('背景圖有新的遮擋。把預覽圖交給使用者，照下面這段話說，等他選好再往下做（他說「直接做」或沒有人能回覆時：不等、不記錄，交付時再說）：\n')
    print('---\n我發現你換了新的背景圖，有些圖案會擋到文字。位置標在預覽圖上，紅框就是被擋到的地方：\n')
    print(where(found, len({i['aspect'] for i in found}) > 1))
    print('\n**這組圖只需要確認一次。** 選好並存好以後，只有換了新的圖才會再問。如果要重新安裝一次才存得住，我會把新的安裝檔給你。\n\n你想怎麼處理？\n1. 換圖：給我新的圖，我會幫你換上\n2. 維持原樣：照現在的樣子使用\n---\n')
    print('預覽圖：\n' + '\n'.join(files))
    return 4


def cmd_keep():
    _, clear, found, _ = scan(list(FOLDERS)); new = clear
    for it in found: new.setdefault(it['aspect'], {})[it['role']] = {'file': it['file'], 'sha256': it['sha256'], 'choice': 'keep', 'blocked': [h[0] for h in it['hits']]}
    if not new: print('沒有需要記錄的背景圖。'); return 0
    for a, p in new.items():
        path = write_record(a, p)
        if not path: print(f'失敗：{a} 的選擇存不下來（技能資料夾和工作目錄都不能寫入）。'); return 1
        print(f'已記錄 {a}：{path}（在雲端執行時不一定留得住，要再用 --pack 產生新安裝檔）')
        if path == work_record(a): print('（技能資料夾不能寫入，只存在工作目錄；要長期記住，請用 --pack 產生新安裝檔。）')
    return 0


def cmd_pack(out):
    out = os.path.abspath(out); files = []
    for d, ds, fs in os.walk(ROOT):
        ds[:] = sorted(x for x in ds if x != '__pycache__' and not x.startswith('.') and not (d == ROOT and x == 'maintaining'))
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
        if r.returncode: print('失敗：新安裝檔裡還有沒處理的背景圖，沒有產生檔案。先請使用者選好，再用 --keep 記錄。'); return 1
        shutil.copyfile(z, out)
    except OSError as e: print(f'失敗：無法打包（{e}）'); return 1
    finally: shutil.rmtree(tmp, ignore_errors=True)
    print(f'新安裝檔：{out}（{total} 個檔案，已確認重裝後不會再問）'); return 0


def cmd_build(aspect):
    _, _, found, _ = scan([aspect])   # 讀不出來的檔案由 ppt4g.js 的 checkBg 提醒
    if found: print(f"背景圖可能擋到文字：{'；'.join(NAMES[i['role']] + '的' + '、'.join(h[0] for h in i['hits']) for i in found)}。交付時要告訴使用者；執行 python3 scripts/check_bg.py 可看預覽圖並請他選擇處理方式。")
    return 0


def main():
    opts = dict((a.lstrip('-').split('=', 1) + [''])[:2] for a in sys.argv[1:])
    unknown = set(opts) - {'preview', 'keep', 'pack', 'build', 'aspect'}
    if unknown or ('pack' in opts and not opts['pack']) or opts.get('aspect', '16:9') not in FOLDERS: print(__doc__); return 1
    if 'build' in opts: return cmd_build(opts.get('aspect', '16:9'))
    if 'keep' in opts: return cmd_keep()
    if 'pack' in opts: return cmd_pack(opts['pack'])
    return cmd_check(opts)


if __name__ == '__main__': sys.exit(main())

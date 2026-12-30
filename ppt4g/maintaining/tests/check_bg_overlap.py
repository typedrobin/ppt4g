#!/usr/bin/env python3
"""背景圖遮擋檢查（scripts/check_bg.py，議題 #58）的測試。用法：python3 maintaining/tests/check_bg_overlap.py（約 1 分鐘；需要 node、python-pptx）
全程在技能的暫存複本上做，不動技能本身。檢查：抓得到遮擋、不亂提醒、只問一次、資料夾不能寫入、打包重裝、特殊情況、文字位置和實際簡報一致、
沒有遮擋或選了維持原樣時簡報不變、速度，最後故意弄壞程式，確認上面的檢查真的會失敗。"""
import hashlib, importlib.util, json, os, shutil, subprocess, sys, tempfile, time, zipfile
from PIL import Image, ImageDraw
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__)); SRC = os.path.dirname(os.path.dirname(HERE))
TMP = tempfile.mkdtemp(prefix='bgoverlap_'); SK = os.path.join(TMP, 'skill'); CWD = os.path.join(TMP, 'work'); os.makedirs(CWD)
shutil.copytree(SRC, SK, ignore=shutil.ignore_patterns('__pycache__', '*.pptx', '*.zip'))
D16, D43 = (os.path.join(SK, 'assets', d) for d in ('my_bg16b9', 'my_bg4b3'))
fails = []; ONCE = '這組圖只需要確認一次'


def check(ok, msg):
    print(('  ok   ' if ok else '  FAIL ') + msg)
    if not ok: fails.append(msg)


def module(path=None):
    spec = importlib.util.spec_from_file_location('cb', path or os.path.join(SK, 'scripts', 'check_bg.py')); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m


C = module(); INK = C.ink_lum()


def run(*a, skill=SK, cwd=CWD):
    r = subprocess.run([sys.executable, os.path.join(skill, 'scripts', 'check_bg.py'), *a], cwd=cwd, capture_output=True, text=True); return r.returncode, r.stdout + r.stderr


def reset():
    for d in (D16, D43, CWD):
        for f in os.listdir(d):
            p = os.path.join(d, f)
            if f != 'README.txt': shutil.rmtree(p) if os.path.isdir(p) else os.remove(p)


def base(aspect='16:9', color=(250, 246, 252)): return Image.new('RGB', (1920, 1080 if aspect == '16:9' else 1440), color)


def draw(shape, x, y, w, h, aspect='16:9', color=(70, 60, 120)):
    """座標用吋；96 像素＝1 吋"""
    im = base(aspect); d = ImageDraw.Draw(im); b = [v * 96 for v in (x, y, x + w, y + h)]
    if shape == 'block': d.rectangle(b, fill=color)
    elif shape == 'logo':
        for i in range(12): d.ellipse([b[0] + i * w * 8, b[1] + (i % 3) * h * 32, b[0] + i * w * 8 + 60, b[1] + (i % 3) * h * 32 + 60], outline=color, width=8)
    elif shape == 'lines':   # 3 像素粗、間隔 24 像素的斜線
        for k in range(int(b[0] - h * 96), int(b[2]), 24): d.line([k, b[1], k + h * 96, b[3]], fill=color, width=3)
        m = base(aspect); m.paste(im.crop([int(v) for v in b]), (int(b[0]), int(b[1]))); im = m
    return im


def hits(im, role, aspect='16:9'):
    p = os.path.join(TMP, 'probe.png'); im.save(p); return [n for n, share, _ in C.measure(p, role, aspect, INK)[0] if share > C.BAD_SHARE]


def detection():
    """抓得到（12 張）；回傳沒抓對的清單。"""
    cases = [('cover', '16:9', ('block', 9, 2.4, 6, 2), '標題'), ('cover', '16:9', ('logo', 10, 5.2, 8, 2), '作者'), ('cover', '16:9', ('lines', 9, 7, 9, 1.6), '說明小字'), ('cover', '4:3', ('block', 12, 4, 6, 3), '標題'),
             ('outline', '16:9', ('lines', 4, 3, 8, 6), '項目文字'), ('outline', '16:9', ('block', 14, 4, 3, 3), '插圖'), ('section', '16:9', ('logo', 4.5, 3.6, 10, 2.5), '標題'), ('section', '4:3', ('block', 6, 7.8, 8, 2), '副標'),
             ('content', '16:9', ('lines', 1, 0.2, 18, 1.4), '標題'), ('content', '16:9', ('block', 12, 5, 6, 4), '內容區'), ('content', '4:3', ('block', 1, 13, 10, 2), '備忘稿小字'), ('closing', '16:9', ('logo', 7, 5, 8, 2), '結尾文字（沒有問與答）')]
    return [f'{r} {a} {s[0]}：{got}' for r, a, s, want in cases for got in [hits(draw(*s, aspect=a), r, a)] if want not in got]


def false_alarms():
    """不亂提醒（12 張）；圖案都放在文字以外的地方。"""
    grad = Image.linear_gradient('L').resize((1920, 1080)); soft = Image.merge('RGB', [grad.point(lambda v: 250 - v * 20 // 255)] * 3)   # 250 漸變到 230；小字 4.5:1 的界線約在 224
    blank = {'白底': base(color=(255, 255, 255)), '淺色底': base(), '淺漸層': soft}
    cases = [(f'{n} {r}', im, r) for n, im in blank.items() for r in ('cover', 'content', 'closing')]
    cases += [('封面圖案在左半邊', draw('logo', 0.5, 1, 7, 8), 'cover'), ('章節圖案在下方', draw('block', 0, 9, 20, 2), 'section'), ('大綱圖案在左下角', draw('block', 0, 8, 3.5, 3), 'outline')]
    return [f'{n}：{got}' for n, im, r in cases for got in [hits(im, r)] if got]


def ask_once():
    """只問一次；回傳問題清單。"""
    bad = []; reset(); draw('block', 9, 2.4, 6, 2).save(os.path.join(D16, 'cover.png')); base().save(os.path.join(D16, 'content.png')); draw('block', 12, 4, 6, 3, '4:3').save(os.path.join(D43, 'cover.png'))
    rc, out = run()
    if rc != 4 or '16:9 封面' not in out or '4:3 封面' not in out: bad.append('兩種比例沒有一次問完')
    if ONCE not in out or out.find(ONCE) > out.find('1. 換圖'): bad.append('選項前沒有說明只要確認一次')
    if '背景圖檢查' not in ''.join(os.listdir(CWD)) or len(os.listdir(os.path.join(CWD, '背景圖檢查'))) != 2: bad.append('預覽圖數量不對')
    if run()[0] != 4: bad.append('還沒選就不問了')   # 只看過提醒、沒選，不算處理過
    if run('--keep')[0] != 0 or run()[0] != 0: bad.append('選了維持原樣仍再問')
    p = os.path.join(SK, 'scripts', 'check_bg.py'); s = open(p, encoding='utf-8').read(); open(p, 'w', encoding='utf-8').write(s.replace('BAD_SHARE = 0.05', 'BAD_SHARE = 0.0'))
    if run()[0] != 0: bad.append('檢查標準改版後又問了一次')
    open(p, 'w', encoding='utf-8').write(s)
    draw('logo', 5, 3.6, 10, 2.5).save(os.path.join(D16, 'section.png')); rc, out = run()
    if rc != 4 or '章節頁' not in out or '封面' in out: bad.append('換一張圖時沒有只問那一張')
    return bad


def geometry():
    """check_bg.py 的文字位置要和 ppt4g.js 實際建出來的一致。"""
    from pptx import Presentation
    js = """const V=require(process.argv[2]+'/ppt4g.js');(async()=>{for(const a of ['16:9','4:3']){V.create({title:'t',aspect:a,theme:'海軍藍'});
V.cover({title:['主標','副標'],author:'作者甲',date:'日期乙',sub:['小字丙']});V.outline(['項目一'],{illus:{file:process.argv[2]+'/assets/example/'+process.argv[4],alt:'大綱圖'}});V.section('章節','章節副標');
V.page('內容標題','重點句',{notes:'這是測試頁。'.repeat(40)});V.closing({sub:'結尾副標'});V.closing({sub:'問答副標',qa:[{q:'問',a:'答'}]});await V.save(process.argv[3]+(a==='4:3'?'43':'16')+'.pptx');}})().catch(e=>{console.error(e);process.exit(1)});"""
    jf = os.path.join(TMP, 'g.js'); open(jf, 'w', encoding='utf-8').write(js); png = os.path.join(SK, 'assets', 'example', 'probe.png'); Image.new('RGB', (364, 392), 'white').save(png)
    r = subprocess.run(['node', jf, SK, os.path.join(TMP, 'g'), 'probe.png'], capture_output=True, text=True, env={**os.environ, 'PPT4G_ALLOW_VIOLATIONS': '1'})
    if r.returncode: return ['建置失敗：' + r.stderr[-300:]]
    bad = []
    for a, k in (('16:9', '16'), ('4:3', '43')):
        S = list(Presentation(os.path.join(TMP, f'g{k}.pptx')).slides)
        def shp(i, text=None, name=None):
            for s in S[i].shapes:
                if (text and s.has_text_frame and s.text_frame.text.startswith(text)) or (name and s.name.startswith(name)): return [v / 914400 for v in (s.left, s.top, s.width, s.height)]
        pic = next(([v / 914400 for v in (s.left, s.top, s.width, s.height)] for s in S[1].shapes if s.shape_type == 13), None)
        want = {('cover', '作者'): shp(0, '作者甲'), ('cover', '日期'): shp(0, '日期乙'), ('cover', '說明小字'): shp(0, '小字丙'), ('outline', '項目文字'): shp(1, '項目一'), ('outline', '插圖'): pic, ('section', '副標'): shp(2, '章節副標'),
                ('content', '備忘稿小字'): shp(3, name='notes-line'), ('closing', '結尾文字（沒有問與答）'): shp(4, '謝謝聆聽'), ('closing', '副標（沒有問與答）'): shp(4, '結尾副標'), ('closing', '標題（有問與答）'): shp(5, '謝謝聆聽'), ('closing', '副標（有問與答）'): shp(5, '問答副標')}
        inside = {('cover', '標題'): shp(0, '主標'), ('outline', '標題'): shp(1, '大綱'), ('section', '標題'): shp(2, '章節'), ('content', '標題'): shp(3, '內容標題')}
        for role in C.ROLES:
            for name, x, y, w, h, *_ in C.boxes(role, a):
                key = (role, name); act = want.get(key) or inside.get(key)
                if key in want and (not act or max(abs(p - q) for p, q in zip(act, (x, y, w, h))) > 0.06): bad.append(f'{a} {role} {name}：{(x, y, w, h)}，實際 {act}')
                if key in inside and (not act or x < act[0] - .06 or y < act[1] - .06 or x + w > act[0] + act[2] + .06 or y + h > act[1] + act[3] + .06 or abs(y + h / 2 - act[1] - act[3] / 2) > .1): bad.append(f'{a} {role} {name} 不在標題版位正中：{(x, y, w, h)}，實際 {act}')
        lead = shp(3, '重點句'); box = {b[0]: b for b in C.boxes('content', a)}['重點句']
        if not lead or abs(lead[1] - box[2]) > .06 or abs(lead[3] - box[4]) > .06: bad.append(f'{a} 重點句：{box}，實際 {lead}')
    return bad


def slides_of(name, js_root):
    """建一份簡報，回傳 (輸出訊息, 去掉時間戳後的各頁內容指紋)"""
    out = os.path.join(TMP, name + '.pptx'); js = "const V=require(process.argv[2]+'/ppt4g.js');(async()=>{V.create({title:'t'});V.cover({title:['主標','副標'],author:'甲',date:'乙'});V.section('章節','副標');V.closing({sub:'丙'});await V.save(process.argv[3]);})().catch(e=>{console.error(e);process.exit(1)});"
    jf = os.path.join(TMP, 's.js'); open(jf, 'w', encoding='utf-8').write(js)
    r = subprocess.run(['node', jf, js_root, out], capture_output=True, text=True, cwd=CWD, env={**os.environ, 'PPT4G_ALLOW_VIOLATIONS': '1'})
    if r.returncode: return r.stdout + r.stderr, None
    with zipfile.ZipFile(out) as z: return r.stdout + r.stderr, {n: hashlib.sha256(z.read(n)).hexdigest() for n in z.namelist() if n.startswith(('ppt/slides/', 'ppt/slideLayouts/', 'ppt/media/'))}


try:
    print('抓得到、不亂提醒'); b = detection(); check(not b, f'12 張有遮擋的圖都抓到，位置正確 {b or ""}'); b = false_alarms(); check(not b, f'12 張沒有遮擋的圖都不提醒 {b or ""}')
    b = [f'{d}/{r}：{h}' for d, a in (('bg16b9', '16:9'), ('bg4b3', '4:3')) for r in C.ROLES for h in [[n for n, s, _ in C.measure(os.path.join(SK, 'assets', d, r + '.jpg'), r, a, INK)[0] if s > C.BAD_SHARE]] if h]
    check(not b, f'內附的 10 張圖都不提醒 {b or ""}')
    themes = json.load(open(os.path.join(SK, 'themes.json'), encoding='utf-8')); b = []
    for n, t in themes.items():   # 底色對這個配色的小字只有 2.9:1，一定要提醒
        want = 2.9 * (C.lum([int(t['base']['caption'][i:i + 2], 16) for i in (0, 2, 4)]) + .05) - .05; g = min(range(256), key=lambda v: abs(C.lum([v] * 3) - want))
        if '日期' not in hits(base(color=(g, g, g)), 'cover'): b.append(n)
    check(not b, f'8 種配色的文字在太深的底色上都會提醒 {b or ""}')

    check('備忘稿小字' in hits(base(color=(215, 215, 215)), 'content') and '標題' not in hits(base(color=(215, 215, 215)), 'content'), '底色略深（215）：小字不夠清楚會提醒，大標題不會')

    im = base(); ImageDraw.Draw(im).rectangle([864, 0, 1500, 1080], fill=(70, 60, 120)); p = os.path.join(TMP, 'half.png'); im.save(p); cells = next(r[2] for r in C.measure(p, 'cover', '16:9', INK)[0] if r[0] == '作者')
    check(cells and max(c[0] for c in cells) <= 1500 / 3, '圖案佔一半以上時，只標圖案，不標旁邊的空白')

    print('只問一次'); b = ask_once(); check(not b, f'一次問完、有說明、選了就不再問、改版不再問、換圖只問那一張 {b or ""}')
    reset(); base().save(os.path.join(D16, 'content.png')); rc, out = run(); check(rc == 0 and '不用處理' in out and os.path.exists(os.path.join(D16, 'bg_layout.json')), '沒有遮擋：安靜通過並記住')
    reset(); check(run()[0] == 0 and '沒有使用者自己的背景圖' in run()[1], '沒有自訂圖：直接跳過')

    print('存不進技能資料夾、打包重裝'); reset(); draw('block', 9, 2.4, 6, 2).save(os.path.join(D16, 'cover.png'))
    os.makedirs(os.path.join(D16, 'bg_layout.json.tmp', 'x'))   # 讓寫入失敗（測試常以 root 執行，改權限擋不住）
    rc, out = run('--keep'); check(rc == 0 and os.path.exists(os.path.join(CWD, 'bg_layout_16b9.json')) and '--pack' in out and run()[0] == 0, '不能寫入：改存工作目錄並提示打包，這次不再問')
    shutil.rmtree(os.path.join(D16, 'bg_layout.json.tmp')); z = os.path.join(TMP, 'new.zip'); rc, out = run('--pack=' + z); inst = os.path.join(TMP, 'inst')
    if rc == 0: zipfile.ZipFile(z).extractall(inst)
    fresh = os.path.join(TMP, 'fresh'); os.makedirs(fresh); check(rc == 0 and run(skill=os.path.join(inst, 'ppt4g'), cwd=fresh)[0] == 0, '新安裝檔裝好後，在新的工作目錄不再問 ' + ('' if rc == 0 else out))
    if rc == 0: n = len([x for x in zipfile.ZipFile(z).namelist() if not x.endswith('/')]); check(n <= 99 and not any('maintaining' in x for x in zipfile.ZipFile(z).namelist()), f'新安裝檔 {n} 個檔案，沒有超過上限')
    reset(); draw('block', 9, 2.4, 6, 2).save(os.path.join(D16, 'cover.png')); z2 = os.path.join(TMP, 'no.zip'); check(run('--pack=' + z2)[0] == 1 and not os.path.exists(z2), '還沒選就打包：擋下，不產生檔案')

    print('特殊情況'); run('--keep'); open(os.path.join(D16, 'bg_layout.json'), 'w').write('{壞掉'); check(run()[0] == 4, '紀錄檔損壞：當作沒檢查過，不當掉')
    open(os.path.join(D16, 'bg_layout.json'), 'w').write('{"pages":{"cover":[1]}}'); check(run()[0] == 4, '紀錄檔格式不對：當作沒檢查過')
    reset(); open(os.path.join(D16, 'cover.jpg'), 'w').write('不是圖'); rc, out = run(); check(rc == 0 and '讀不出來' in out and not os.path.exists(os.path.join(D16, 'bg_layout.json')), '圖片壞掉：說明，不當掉，也不記成處理過')
    reset(); draw('block', 9, 2.4, 6, 2).save(os.path.join(D16, 'company.png')); rc, out = run(); check(rc == 4 and '封面' in out and '內容頁' in out, '一張圖給所有頁面共用：每種頁面分開檢查')
    reset(); Image.new('RGBA', (1920, 1080), (0, 0, 0, 0)).save(os.path.join(D16, 'content.png')); check(run()[0] == 0, '透明圖當作白底')

    print('文字位置與實際簡報一致'); reset(); b = geometry(); check(not b, f'兩種比例的位置都相符 {b or ""}')

    print('建置時的提醒與簡報內容'); old = os.path.join(TMP, 'old'); reset(); draw('block', 9, 2.4, 6, 2).save(os.path.join(D16, 'cover.png')); base().save(os.path.join(D16, 'content.png'))
    shutil.copytree(SK, old); p = os.path.join(old, 'ppt4g.js'); s = open(p, encoding='utf-8').read(); check('  checkBgOverlap(bg, aspect);\n' in s, '建置時有呼叫檢查'); open(p, 'w', encoding='utf-8').write(s.replace('  checkBgOverlap(bg, aspect);\n', ''))
    _, ref = slides_of('ref', old); out, now = slides_of('new', SK); check(ref and now == ref and '可能擋到文字' in out, '漏了檢查：建置時提醒、不擋，簡報內容不變')
    check(not os.path.exists(os.path.join(D16, 'bg_layout.json')), '建置時不替使用者記錄選擇')
    run('--keep'); out, now = slides_of('new', SK); check(ref and now == ref and '可能擋到文字' not in out, '選了維持原樣：不再提醒，簡報內容不變')
    reset(); out, now = slides_of('new', SK); check(now and '擋到文字' not in out, '沒有自訂圖：沒有任何提醒')

    print('速度'); reset()
    for d, a in ((D16, '16:9'), (D43, '4:3')):
        for r in C.ROLES: base(a).save(os.path.join(d, r + '.jpg'))
    t = time.time(); run(); t1 = time.time() - t; t = time.time(); run(); t2 = time.time() - t; print(f'       10 張圖：首次 {t1:.2f} 秒，再次 {t2:.2f} 秒（目標 3 與 0.5 秒）')
    check(t1 < 9 and t2 < 1.5, '10 張圖的時間在目標的 3 倍內（完整測試同時跑很多程式，留餘裕）')

    print('故意弄壞，檢查必須失敗'); p = os.path.join(SK, 'scripts', 'check_bg.py'); good = open(p, encoding='utf-8').read()
    for name, a, b, fn in (('指紋比對', "get('sha256') == sha", "get('sha256') != sha", ask_once), ('圖案門檻', 'BAD_SHARE = 0.05', 'BAD_SHARE = 0.99', detection), ('文字位置', "['作者', 9.0,", "['作者', 7.0,", geometry)):
        open(p, 'w', encoding='utf-8').write(good.replace(a, b)); C = module(); check(a in good and bool(fn()), f'弄壞{name}：抓得到'); open(p, 'w', encoding='utf-8').write(good); C = module()
finally: shutil.rmtree(TMP, ignore_errors=True)
print('全部通過' if not fails else f'{len(fails)} 項未通過'); sys.exit(1 if fails else 0)

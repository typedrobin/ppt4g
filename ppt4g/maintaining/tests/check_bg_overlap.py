#!/usr/bin/env python3
"""背景圖遮擋檢查（scripts/check_bg.py，議題 #58）的測試。用法：python3 maintaining/tests/check_bg_overlap.py（分五段同時跑，約 1 分鐘；需要 node、python-pptx）
全程在技能的暫存複本上做，不動技能本身。檢查：抓得到遮擋、不亂提醒、只問一次、資料夾不能寫入、打包重裝、特殊情況、文字位置和實際簡報一致、
沒有遮擋或選了維持原樣時簡報不變、建議位置與自己調整、速度，最後故意弄壞程式，確認上面的檢查真的會失敗。"""
import hashlib, importlib.util, json, os, shutil, subprocess, sys, tempfile, time, zipfile
from PIL import Image, ImageDraw
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__)); SRC = os.path.dirname(os.path.dirname(HERE))
TMP = tempfile.mkdtemp(prefix='bgoverlap_'); SK = os.path.join(TMP, 'skill'); CWD = os.path.join(TMP, 'work'); os.makedirs(CWD)
shutil.copytree(SRC, SK, ignore=shutil.ignore_patterns('__pycache__', '*.pptx', '*.zip'))
D16, D43 = (os.path.join(SK, 'assets', d) for d in ('my_bg16b9', 'my_bg4b3'))
fails = []; ONCE = '這是第一次使用這組圖才需要的步驟，做一次就好'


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
    p = os.path.join(TMP, 'probe.png'); im.save(p); return [n for n, share, _ in C.measure(C.Page(p, aspect), role, aspect, INK) if share > C.BAD_SHARE]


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
    if rc != 4 or '16b9_cover.jpg' not in out or '4b3_cover.jpg' not in out: bad.append('兩種比例沒有一次問完')
    if out.count('- **封面**') != 1: bad.append('同一種頁面沒有合併成一行')
    if ONCE not in out or out.find(ONCE) > out.find('\n1. '): bad.append('選項前沒有說明只要確認一次')
    if '背景圖檢查' not in ''.join(os.listdir(CWD)) or len(os.listdir(os.path.join(CWD, '背景圖檢查'))) != 2: bad.append('預覽圖數量不對')
    if run()[0] != 4: bad.append('還沒選就不問了')   # 只看過提醒、沒選，不算處理過
    if run('--keep')[0] != 0 or run()[0] != 0: bad.append('選了維持原樣仍再問')
    p = os.path.join(SK, 'scripts', 'check_bg.py'); s = open(p, encoding='utf-8').read(); open(p, 'w', encoding='utf-8').write(s.replace('BAD_SHARE = 0.05', 'BAD_SHARE = 0.0'))
    if run()[0] != 0: bad.append('檢查標準改版後又問了一次')
    open(p, 'w', encoding='utf-8').write(s)
    draw('logo', 5, 3.6, 10, 2.5).save(os.path.join(D16, 'section.png')); rc, out = run()
    if rc != 4 or '章節頁' not in out or '封面' in out: bad.append('換一張圖時沒有只問那一張')
    return bad


def geometry(moves=None):
    """check_bg.py 的文字位置要和 ppt4g.js 實際建出來的一致。moves＝{(比例, 頁面): 調整後的位移}"""
    moves = moves or {}
    from pptx import Presentation
    js = """const V=require(process.argv[2]+'/ppt4g.js');(async()=>{for(const a of ['16:9','4:3']){V.create({title:'t',aspect:a,theme:'海軍藍'});
V.cover({title:['主標','副標'],author:'作者甲',date:'日期乙',sub:['小字丙']});V.outline(['項目一'],{illus:{file:process.argv[2]+'/assets/example/'+process.argv[4],alt:'大綱圖'}});V.section('章節','章節副標');
V.page('內容標題','重點句',{notes:'這是測試頁。'.repeat(40)});V.closing({sub:'結尾副標'});V.closing({sub:'問答副標',qa:[{q:'問',a:'答'}]});V.section('一、這是一個比較長會折成兩行的章節標題','兩行副標');await V.save(process.argv[3]+(a==='4:3'?'43':'16')+'.pptx');}})().catch(e=>{console.error(e);process.exit(1)});"""
    jf = os.path.join(TMP, 'g.js'); open(jf, 'w', encoding='utf-8').write(js); png = os.path.join(SK, 'assets', 'example', 'probe.png'); Image.new('RGB', (364, 392), 'white').save(png)
    r = subprocess.run(['node', jf, SK, os.path.join(TMP, 'g'), 'probe.png'], capture_output=True, text=True, cwd=CWD, env={**os.environ, 'PPT4G_ALLOW_VIOLATIONS': '1'})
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
            for name, x, y, w, h, *_ in C.boxes(role, a, moves.get((a, role))):
                key = (role, name); act = want.get(key) or inside.get(key)
                if key in want and (not act or max(abs(p - q) for p, q in zip(act, (x, y, w, h))) > 0.06): bad.append(f'{a} {role} {name}：{(x, y, w, h)}，實際 {act}')
                if key in inside and (not act or x < act[0] - .06 or y < act[1] - .06 or x + w > act[0] + act[2] + .06 or y + h > act[1] + act[3] + .06 or abs(y + h / 2 - act[1] - act[3] / 2) > .1): bad.append(f'{a} {role} {name} 不在標題版位正中：{(x, y, w, h)}，實際 {act}')
        t2, d2 = shp(6, '一、'), shp(6, '兩行副標'); cx = 10 + moves.get((a, 'section'), {}).get('dx', 0); dy = moves.get((a, 'section'), {}).get('dy', 0)   # 折成兩行：標題左緣＝副標左緣，整塊仍以版位中心置中
        if abs(t2[0] - d2[0]) > .06 or abs(t2[0] + t2[2] - cx - 6) > .06 or not cx - 6 < t2[0] < cx or abs(t2[1] - (shp(2, '章節')[1])) > .01 or abs(t2[1] + t2[3] / 2 - 4.9 - C.EXTRA[a] / 2 - dy) > .1: bad.append(f'{a} 兩行章節標題：{t2}，副標 {d2}')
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


BLOCKED = {'cover': (10, 0, 10, 15), 'outline': (0, 0, 5, 15), 'section': (0, 0, 20, 6), 'closing': (0, 5, 20, 4)}   # 每種頁面一塊擋到文字、但別處放得下的圖案（結尾頁的圖案在中間）


def put_blocked():
    reset()
    for d, a in ((D16, '16:9'), (D43, '4:3')):
        for role, b in BLOCKED.items(): draw('block', *b, aspect=a).save(os.path.join(d, role + '.png'))


def record(d=D16): return json.load(open(os.path.join(d, 'bg_layout.json'), encoding='utf-8'))['pages']


def layouts():
    """套用建議：兩種比例四種頁面都有建議、存得住、不出界、沒有遮擋、互不重疊，而且簡報真的照著放。"""
    bad = []; put_blocked(); rc, out = run()
    if rc != 4 or '**套用建議**' not in out: return ['沒有提供建議：' + out[-300:]]
    rc, out = run('--apply=all')
    if rc: return ['套用失敗：' + out[-300:]]
    if run()[0] != 0: bad.append('套用後仍再問')
    moves = {}
    for d, a in ((D16, '16:9'), (D43, '4:3')):
        rec = record(d); H = 11.25 + C.EXTRA[a]
        for role in BLOCKED:
            if rec.get(role, {}).get('choice') != 'layout': bad.append(f'{a} {role} 沒有存下位置'); continue
            mv = moves[a, role] = rec[role]['layout']; bx = [b for b in C.boxes(role, a, mv) if not b[0].endswith('（有問與答）')]
            if any(b[1] < .45 or b[2] < .45 or b[1] + b[3] > 19.55 or b[2] + b[4] > H - .45 for b in bx): bad.append(f'{a} {role} 出界：{bx}')
            if any(p[1] < q[1] + q[3] - .01 and q[1] < p[1] + p[3] - .01 and p[2] < q[2] + q[4] - .15 and q[2] < p[2] + p[4] - .15 for i, p in enumerate(bx) for q in bx[i + 1:]): bad.append(f'{a} {role} 互相重疊：{bx}')
            if C.hits_of(C.measure(C.Page(os.path.join(d, role + '.png'), a), role, a, INK, mv), role, True): bad.append(f'{a} {role} 建議位置仍有遮擋')
            if role != 'section' and any(r[2] for r in C.measure(C.Page(os.path.join(d, role + '.png'), a), role, a, INK, mv, .25) if not r[0].endswith('（有問與答）')): bad.append(f'{a} {role} 建議位置緊貼圖案')
    return bad + geometry(moves)


def stale():
    """圖換了、數值不合理、選了維持原樣：位置都要回到原位。"""
    bad = []; put_blocked(); run('--apply=all'); f = os.path.join(D16, 'bg_layout.json'); good = open(f, encoding='utf-8').read(); g43 = open(os.path.join(D43, 'bg_layout.json'), encoding='utf-8').read()
    for n, fn in (('指紋不符', lambda p: p.update(sha256='0' * 64)), ('數值不合理', lambda p: p['layout'].update(dx=99)), ('缺數值', lambda p: p['layout'].pop('dx')), ('維持原樣', lambda p: p.update(choice='keep'))):
        for d, src in ((D16, good), (D43, g43)):
            j = json.loads(src); [fn(p) for p in j['pages'].values() if p['choice'] == 'layout']; json.dump(j, open(os.path.join(d, 'bg_layout.json'), 'w', encoding='utf-8'))
        b = geometry()
        if b: bad.append(f'{n}仍套用舊位置：{b[0]}')
    return bad


def closing_cards():
    """結尾頁的問與答卡片蓋住圖上的 QR 碼或文字：提醒、可選不印問與答或完全不印字、記得住、建置照做。"""
    from pptx import Presentation
    import random
    bad = []; rnd = random.Random(1)
    def qr(x, y, aspect='16:9', m=9, n=21):   # m＝每個方塊幾像素；6–18 約是 1.3–3.9 吋見方
        im = base(aspect); d = ImageDraw.Draw(im)
        for i in range(n):
            for j in range(n):
                if rnd.random() < .5: d.rectangle([x * 96 + i * m, y * 96 + j * m, x * 96 + i * m + m - 1, y * 96 + j * m + m - 1], fill=(20, 20, 20))
        return im
    def cov(im, a='16:9'):
        p = os.path.join(TMP, 'cov.png'); im.save(p); return bool(C.covered(C.Page(p, a)))
    miss = [(a, m, y) for a, ys in (('16:9', (3, 5, 7)), ('4:3', (5, 9))) for m in (6, 9, 12, 18) for y in ys if not cov(qr(3, y, a, m), a)]
    if miss: bad.append(f'QR 碼被蓋住沒抓到：{miss}')
    for n, im in (('QR 碼在卡片外', qr(.5, 9)), ('大色塊', draw('block', 10, 3, 10, 5)), ('斜線', draw('lines', 16, 3, 1, 5))):
        if cov(im): bad.append(n + '也提醒')
    for d, a in (('bg16b9', '16:9'), ('bg4b3', '4:3')):
        for r in C.ROLES:
            if C.covered(C.Page(os.path.join(SK, 'assets', d, r + '.jpg'), a)): bad.append(f'內附 {d}/{r} 也提醒')
    js = "const V=require(process.argv[2]+'/ppt4g.js');(async()=>{V.create({title:'t'});V.closing({sub:'結尾副標'});V.closing({sub:'問答副標',qa:[{q:'問',a:'答'}]});V.closing({qa:[{q:'問二',a:'答二'}],cont:true});await V.save(process.argv[3]);})().catch(e=>{console.error(e);process.exit(1)});"
    jf = os.path.join(TMP, 'c.js'); open(jf, 'w', encoding='utf-8').write(js); pf = os.path.join(TMP, 'c.pptx')
    def built():
        r = subprocess.run(['node', jf, SK, pf], capture_output=True, text=True, cwd=CWD, env={**os.environ, 'PPT4G_ALLOW_VIOLATIONS': '1'}); return r.stdout + r.stderr, [' '.join(s.text_frame.text for s in p.shapes if s.has_text_frame) for p in Presentation(pf).slides]
    reset(); base().save(os.path.join(D16, 'content.png')); qr(3, 5).save(os.path.join(D16, 'closing.png')); rc, out = run()
    if rc != 4 or '卡片會蓋住' not in out or '建議不放問與答' not in out or '結尾頁什麼字都不放' not in out: bad.append('提醒內容不對：' + out[:300])
    if '卡片會蓋住' not in built()[0]: bad.append('建置時沒有補提醒')
    if run('--apply=all')[0] or record()['closing'].get('closing') != 'noqa': bad.append('套用建議沒有記下不印問與答')
    rc, out = run()
    if rc or '不印問與答' not in out: bad.append('之後開場沒有把選擇告訴 AI')
    out, t = built()
    if len(t) != 2 or '謝謝聆聽' not in t[0] or '謝謝聆聽' not in t[1] or '問與答' in t[1] or '答' in t[1].replace('問答副標', '') or '選過「不印問與答」' not in out: bad.append(f'不印問與答：{t}')
    if run('--closing=blank')[0] or built()[1][0].strip(): bad.append('完全不印字仍印了字')
    out, t = built()
    if len(t) != 2 or t[1].strip() or '選過「結尾頁什麼字都不放」' not in out: bad.append(f'選了什麼字都不放，規格檔寫了問與答仍印出來：{t}')
    p = os.path.join(TMP, 'sp.pptx'); r = subprocess.run(['node', 'make.js', 'example_spec.json', '--out=' + p], capture_output=True, text=True, cwd=SK, env={**os.environ, 'PPT4G_ALLOW_VIOLATIONS': '0'})   # 範例規格檔寫了問與答
    if r.returncode or [s for s in list(Presentation(p).slides)[-1].shapes if s.has_text_frame and s.text_frame.text.strip()]: bad.append('用規格檔建置時沒有照選擇不印：' + (r.stdout + r.stderr)[-300:])
    if run('--closing=xx')[0] != 1: bad.append('不認得的選項沒有擋下')
    qr(3, 5).save(os.path.join(D16, 'closing.png'))
    if '謝謝聆聽' not in built()[1][0]: bad.append('換了圖仍套用舊選擇')
    if run('--closing=noqa')[0] or run('--keep=closing')[0] or 'closing' in record()['closing'] or len(built()[1]) != 3 or '問與答（續）' not in built()[1][2]: bad.append('改回維持原樣後應該印問與答')
    return bad


def wording():
    """給使用者看的說明（#62）：同一種頁面一行、只有一種比例才有的要標明、沒有吋數、選項可以一起選、字數上限保留。"""
    bad = []; reset()
    for d in (D16, D43): base('16:9' if d == D16 else '4:3').save(os.path.join(d, 'content.png'))
    draw('block', 10, 0, 10, 15).save(os.path.join(D16, 'cover.png')); draw('block', 13, 0, 7, 15, '4:3').save(os.path.join(D43, 'cover.png')); draw('block', 0, 0, 20, 6).save(os.path.join(D16, 'section.png'))
    im = base(); d = ImageDraw.Draw(im); [d.rectangle([288 + i * 9, 480 + j * 9, 296 + i * 9, 488 + j * 9], fill=(20, 20, 20)) for i in range(21) for j in range(21) if (i * 7 + j * 13 + i * j) % 5 < 2]; im.save(os.path.join(D16, 'closing.png'))
    rc, out = run(); say = out.split('---')[1] if out.count('---') >= 2 else ''; rows = [x for x in say.splitlines() if x.startswith('- **')]
    if rc != 4 or [x.split('**')[1] for x in rows] != ['封面', '章節頁', '結尾頁']: return [f'頁面沒有各列一行：{rows}']
    if '吋' in say or '有問與答）' in say or '.png' in say: bad.append('還有吋數、程式用語或檔名')
    if '（只有 16:9' not in rows[1] or '最多約' not in rows[0] or '（只有 16:9' not in rows[0].split('建議')[1]: bad.append(f'比例的差別或字數上限沒寫清楚：{rows}')
    if ONCE not in say or say.find(ONCE) > say.find('\n1. ') or '可以和 1 一起選' not in say: bad.append('沒有先說只做一次，或沒說可以一起選')
    if 'cover:dx=' not in out.split('---')[2]: bad.append('沒有把建議的數值留給 AI')
    return bad


def by_hand():
    """自己調整：先看、不存，滿意才存；不合理的數值擋下。"""
    bad = []; reset(); draw('block', 10, 0, 10, 15).save(os.path.join(D16, 'cover.png')); base().save(os.path.join(D16, 'content.png'))
    rc, out = run('--try=cover:dx=-8,w=8.5')
    if rc or '沒有遮擋' not in out or '還沒存' not in out or os.path.exists(os.path.join(D16, 'bg_layout.json')) or run()[0] != 4: bad.append('試看時就存了，或結果不對：' + out)
    rc, out = run('--try=cover:dx=-4')
    if rc or '仍會被擋到' not in out: bad.append('仍有遮擋沒有說明')
    for a in ('--try=cover:dx=-20', '--try=cover:w=5', '--try=content:dx=1', '--try=cover:dx=abc', '--try=cover:flip=1', '--try=cover:dx=nan', '--try=', '--apply=xx'):
        if run(a)[0] != 1: bad.append(a + ' 沒有擋下')
    shutil.rmtree(os.path.join(CWD, '背景圖檢查'), ignore_errors=True)
    if run('--apply=cover:dx=-4')[0] or os.path.exists(os.path.join(CWD, '背景圖檢查')) or run()[0] or record()['cover']['layout']['dx'] != -4: bad.append('使用者接受仍有遮擋的位置，應該照存、不再問')
    if run('--keep=cover')[0] or record()['cover']['choice'] != 'keep': bad.append('指定頁面改回維持原樣失敗')
    return bad


def lengths():
    """封面變窄到 8.25 吋、大綱變窄到 6.8 吋：剛好放得下的不報，多一個字就擋下；沒調整過的不受影響。"""
    bad = []; reset(); draw('block', 10, 0, 10, 15).save(os.path.join(D16, 'cover.png')); base().save(os.path.join(D16, 'content.png')); run('--apply=cover:dx=-8,w=8.25')
    w = 8.25; js = "const V=require(process.argv[2]+'/ppt4g.js');const L=JSON.parse(process.argv[4]);(async()=>{V.create({title:'t'});V.cover({title:['主'.repeat(L[0]),'副'.repeat(L[1])],author:'甲'.repeat(L[2]),date:'乙'.repeat(L[3]),sub:['丙'.repeat(L[4])]});await V.save(process.argv[3]);})().catch(e=>{console.error(e);process.exit(1)});"
    jf = os.path.join(TMP, 'l.js'); open(jf, 'w', encoding='utf-8').write(js); top = [C.most(w, 60), C.most(w, 48), C.most(w, 48), C.most(w, 48), 2 * C.most(w, 26)]; words = ['主標', '副標', '作者', '日期', '說明小字']
    def said(L):
        r = subprocess.run(['node', jf, SK, os.path.join(TMP, 'l.pptx'), json.dumps(L)], capture_output=True, text=True, cwd=CWD, env={**os.environ, 'PPT4G_ALLOW_VIOLATIONS': '1'}); o = r.stdout + r.stderr; return [x for x in words if f'封面{x}' in o]
    if said([2, 2, 2, 2, 2]) or said(top): bad.append(f'放得下卻報錯：{said(top)}')
    if said([n + 1 for n in top]) != words: bad.append(f'過長沒有全部擋下：{said([n + 1 for n in top])}')
    run('--keep=cover')
    if [x for x in said([9, 12, 13, 13, 40]) if x in words[2:]]: bad.append('沒調整過的封面多了新的限制')
    return bad


def footer(aspect, *marks):
    """頁尾有圖案的內容頁；marks：('字'|'標誌', x, y（從頁底往上算）, 大小, 顏色)，或 ('色塊'|'線', …)"""
    im = base(aspect, (255, 255, 255)); d = ImageDraw.Draw(im); H = 11.25 + C.EXTRA[aspect]
    for kind, x, up, size, color in marks:
        X, Y, Z = x * 96, (H - up) * 96, size * 96
        if kind == '字': d.text((X, Y), '範例資訊股份有限公司', font=C.font(round(Z)), fill=color)
        elif kind == '標誌': [d.rectangle([X + i * Z * .8, Y, X + i * Z * .8 + Z * .6, Y + Z], outline=color, width=max(4, round(Z * .16))) for i in range(3)]
        elif kind == '色塊': d.rectangle([X, Y, X + 1920, Y + Z], fill=color)
        elif kind == '線': d.line([X, Y, X + 1700, Y], fill=color, width=round(Z))
    return im


GRAY, BLUE = (210, 212, 215), (20, 60, 150)


def notes_line():
    """頁尾的標誌、公司名稱和備忘稿小字（#64）：抓得到、不誤報、和其他頁面一起套用、小字挪開、內容區跟著變矮、簡報照著放。"""
    from pptx import Presentation
    bad = []; moves = {}
    for a, d in (('16:9', D16), ('4:3', D43)):
        both = footer(a, ('標誌', .6, .55, .32, BLUE), ('字', 8.8, .55, .25, GRAY)); low = 11.25 + C.EXTRA[a] - .55
        for n, im in (('淡灰色公司名稱', footer(a, ('字', 8.8, .55, .25, GRAY))), ('左下角標誌', footer(a, ('標誌', .6, .55, .32, BLUE))), ('粗大的標誌壓在色塊邊緣', footer(a, ('色塊', 0, .9, .9, (238, 243, 247)), ('標誌', .6, 1.1, .8, BLUE))), ('兩個都有', both)):
            if '備忘稿小字' not in hits(im, 'content', a): bad.append(f'{a} {n}沒抓到')
        for n, im in (('色塊', footer(a, ('色塊', 0, .9, .9, (238, 243, 247)))), ('線條', footer(a, ('線', 1, .06, .03, BLUE))), ('右下角外的標誌', footer(a, ('標誌', 18.2, .4, .3, BLUE))), ('頁首的標誌', footer(a, ('標誌', .4, 10.9 + C.EXTRA[a], .32, BLUE)))):
            if '備忘稿小字' in hits(im, 'content', a): bad.append(f'{a} {n}也提醒')
        side = os.path.join(TMP, 'side.png'); footer(a, ('標誌', .6, .55, .32, BLUE)).save(side); mv = C.suggest_note(C.Page(side, a), a, INK)
        if not mv or mv['dy'] or mv['dx'] <= 0: bad.append(f'{a} 標誌在左邊時應該只往右移：{mv}')
        reset(); both.save(os.path.join(d, 'content.png')); draw('block', 9, 2.4, 6, 2, a).save(os.path.join(d, 'cover.png')); rc, out = run()
        if rc != 4 or '套用建議**（最省事）：封面、內容頁' not in out or '往上移' not in out: bad.append(f'{a} 沒有和封面一起提醒：{out[:400]}')
        if run('--apply=all')[0] or run()[0]: bad.append(f'{a} 套用後仍再問')
        mv = record(d)['content'].get('layout') or {'dy': 0}
        if mv['dy'] >= 0 or 9.8 + C.EXTRA[a] + mv['dy'] + C.NOTE_H > low + .02: bad.append(f'{a} 小字沒有避開頁尾：{mv}')
        moves[a, 'content'] = mv
    # 兩種比例都套用後，實際簡報的小字位置要相符；內容區底線跟著上移；不印小字就不用讓位
    reset()
    for a, d in (('16:9', D16), ('4:3', D43)): footer(a, ('標誌', .6, .55, .32, BLUE), ('字', 8.8, .55, .25, GRAY)).save(os.path.join(d, 'content.png'))
    run('--apply=all'); bad += geometry(moves)
    js = "const V=require(process.argv[1]+'/ppt4g.js');const o=[];for(const a of ['16:9','4:3'])for(const n of [true,false]){V.create({title:'t',aspect:a,notesOnSlide:n});o.push(V.LAYOUT.bottom)}console.log('@'+JSON.stringify(o))"
    def bottoms(): r = subprocess.run(['node', '-e', js, SK], capture_output=True, text=True, cwd=CWD); return json.loads(r.stdout.split('@')[1])
    b = bottoms(); want = [9.6 + moves['16:9', 'content']['dy'], 9.6, 13.35 + moves['4:3', 'content']['dy'], 13.35]
    if max(abs(p - q) for p, q in zip(b, want)) > .001: bad.append(f'內容區底線 {b}，應為 {want}')
    run('--keep=content')
    if bottoms() != [9.6, 9.6, 13.35, 13.35] or geometry(): bad.append('維持原樣後沒有回到原位')
    return bad


def notes_deck():
    """往上移到最多（1 吋）時，範例規格檔仍能通過所有關卡；內容超過新底線時 check_deck 會警告。"""
    from pptx import Presentation
    bad = []; reset(); base().save(os.path.join(D16, 'content.png'))
    if run('--apply=content:dy=-1')[0]: return ['存不了最大的位移']
    p = os.path.join(TMP, 'spec.pptx'); r = subprocess.run(['node', 'make.js', 'example_spec.json', '--out=' + p], capture_output=True, text=True, cwd=SK, env={**os.environ, 'PPT4G_ALLOW_VIOLATIONS': '0'})
    if r.returncode or not os.path.exists(p): return ['範例規格檔沒有通過：' + (r.stdout + r.stderr)[-600:]]
    pr = Presentation(p); s = next(s for s in pr.slides if any(h.name == 'notes-line' for h in s.shapes)); s.shapes.add_shape(1, 2 * 914400, 8 * 914400, 914400, 914400); pr.save(p)
    ck = subprocess.run([sys.executable, os.path.join(SK, 'scripts', 'check_deck.py'), p], capture_output=True, text=True)
    if '超出內容區底部 8.60 吋' not in ck.stdout + ck.stderr: bad.append('內容超過新底線沒有警告')
    return bad


def bad_args():
    """make.js 看不懂的參數要停下，不可默默忽略。"""
    bad = []
    for a in (['example_spec.json', os.path.join(TMP, 'x.pptx')], ['example_spec.json', '--ouput=x.pptx'], ['example_spec.json', '--out']):
        before = set(os.listdir(SK)); r = subprocess.run(['node', 'make.js', *a], capture_output=True, text=True, cwd=SK)
        if r.returncode != 2 or '沒有建置' not in r.stderr or set(os.listdir(SK)) != before: bad.append(f'{a[1:]} 沒有停下')
    return bad


def reload():
    global C
    C = module()


def part1():
    print('抓得到、不亂提醒'); b = detection(); check(not b, f'12 張有遮擋的圖都抓到，位置正確 {b or ""}'); b = false_alarms(); check(not b, f'12 張沒有遮擋的圖都不提醒 {b or ""}')
    b = [f'{d}/{r}：{h}' for d, a in (('bg16b9', '16:9'), ('bg4b3', '4:3')) for r in C.ROLES for h in [[n for n, s, _ in C.measure(C.Page(os.path.join(SK, 'assets', d, r + '.jpg'), a), r, a, INK) if s > C.BAD_SHARE]] if h]
    check(not b, f'內附的 10 張圖都不提醒 {b or ""}')
    themes = json.load(open(os.path.join(SK, 'themes.json'), encoding='utf-8')); b = []
    for n, t in themes.items():   # 底色對這個配色的小字只有 2.9:1，一定要提醒
        want = 2.9 * (C.lum([int(t['base']['caption'][i:i + 2], 16) for i in (0, 2, 4)]) + .05) - .05; g = min(range(256), key=lambda v: abs(C.lum([v] * 3) - want))
        if '日期' not in hits(base(color=(g, g, g)), 'cover'): b.append(n)
    check(not b, f'8 種配色的文字在太深的底色上都會提醒 {b or ""}')

    check('備忘稿小字' in hits(base(color=(215, 215, 215)), 'content') and '標題' not in hits(base(color=(215, 215, 215)), 'content'), '底色略深（215）：小字不夠清楚會提醒，大標題不會')

    im = base(); ImageDraw.Draw(im).rectangle([864, 0, 1500, 1080], fill=(70, 60, 120)); p = os.path.join(TMP, 'half.png'); im.save(p); cells = next(r[2] for r in C.measure(C.Page(p, '16:9'), 'cover', '16:9', INK) if r[0] == '作者')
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
    for name, a, b, fn in (('指紋比對', "get('sha256') == sha", "get('sha256') != sha", ask_once), ('圖案門檻', 'BAD_SHARE = 0.05', 'BAD_SHARE = 0.99', detection), ('文字位置', "['作者', x,", "['作者', x - 2,", geometry)):
        open(p, 'w', encoding='utf-8').write(good.replace(a, b)); reload(); check(a in good and bool(fn()), f'弄壞{name}：抓得到'); open(p, 'w', encoding='utf-8').write(good); reload()


def part2():
    print('套用建議與自己調整'); b = layouts(); check(not b, f'建議位置：兩種比例、四種頁面都存得住、沒有遮擋、不出界、不重疊，簡報照著放 {b or ""}')
    z3 = os.path.join(TMP, 'mv.zip'); i3 = os.path.join(TMP, 'i3'); os.makedirs(os.path.join(SK, '背景圖檢查'), exist_ok=True); base().save(os.path.join(SK, '背景圖檢查', 'x.jpg')); rc, out = run('--pack=' + z3); rc == 0 and zipfile.ZipFile(z3).extractall(i3); f3 = os.path.join(TMP, 'f3'); os.makedirs(f3)
    check(rc == 0 and run(skill=os.path.join(i3, 'ppt4g'), cwd=f3)[0] == 0 and json.load(open(os.path.join(i3, 'ppt4g', 'assets', 'my_bg16b9', 'bg_layout.json'), encoding='utf-8'))['pages']['cover']['choice'] == 'layout', '調整過的位置會跟著新安裝檔走 ' + ('' if rc == 0 else out))
    check(rc == 0 and not any('背景圖檢查' in n for n in zipfile.ZipFile(z3).namelist()), '預覽圖不會混進安裝檔'); shutil.rmtree(os.path.join(SK, '背景圖檢查'))
    b = wording(); check(not b, f'說明好懂：同一種頁面一行、差別標明、沒有吋數 {b or ""}')
    b = closing_cards(); check(not b, f'結尾頁卡片蓋住圖上的內容：會提醒、不誤報、選擇記得住、建置照做 {b or ""}')
    b = stale(); check(not b, f'換了圖、數值不合理、選維持原樣：都回到原位 {b or ""}'); b = by_hand(); check(not b, f'自己調整：先看再存，不合理的數值擋下 {b or ""}'); b = lengths(); check(not b, f'封面變窄後：放得下的不報，過長的擋下 {b or ""}')
    put_blocked(); t = time.time(); run(); t0 = time.time() - t; print(f'       8 張都有遮擋並找建議：{t0:.2f} 秒'); check(t0 < 30, '找建議位置的時間合理')


def part3():
    print('故意弄壞位置套用，檢查必須失敗')
    p = os.path.join(SK, 'ppt4g.js'); good = open(p, encoding='utf-8').read()
    for name, a, b, fn in (('位置套用', '  BG_MOVE = readBgLayout(bg, aspect);\n', '', layouts), ('建置時的指紋比對', 'r && r.sha256 === sha', 'r', stale), ('完全不印字', "if (BG_CLOSING === 'blank') return s;", '', closing_cards), ('照選擇不印問與答', '    qa = undefined;\n', '', closing_cards)):
        open(p, 'w', encoding='utf-8').write(good.replace(a, b)); reset(); check(a in good and bool(fn()), f'弄壞{name}：抓得到'); open(p, 'w', encoding='utf-8').write(good)


def part4():
    print('備忘稿小字避開頁尾的標誌與文字'); b = notes_line(); check(not b, f'抓得到、不誤報、一起套用、小字挪開、內容區跟著變矮 {b or ""}')


def part5():
    b = notes_deck(); check(not b, f'上移 1 吋仍能建置，超過新底線會警告 {b or ""}')
    b = bad_args(); check(not b, f'make.js 看不懂的參數會停下 {b or ""}')
    print('故意弄壞小字的位置，檢查必須失敗')
    for f, a, c in (('ppt4g.js', "  LAYOUT.bottom += moveOf('content').dy;", ''), ('scripts/check_bg.py', 'near = crowded(page, x, y, w) if', 'near = [] if')):
        p = os.path.join(SK, f); good = open(p, encoding='utf-8').read(); open(p, 'w', encoding='utf-8').write(good.replace(a, c)); reload(); check(a in good and bool(notes_line()), f'弄壞 {f}：抓得到'); open(p, 'w', encoding='utf-8').write(good); reload()


PARTS = {'1': part1, '2': part2, '3': part3, '4': part4, '5': part5}
part = sys.argv[1] if len(sys.argv) > 1 else ''
try:
    if part: PARTS[part]()
    else:   # 每段各有自己的暫存複本，同時跑不會互相影響
        ps = [subprocess.Popen([sys.executable, os.path.abspath(__file__), k], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True) for k in PARTS]
        for k, q in zip(PARTS, ps):
            print(q.communicate()[0], end='')
            if q.returncode: fails.append(f'第 {k} 段')
finally: shutil.rmtree(TMP, ignore_errors=True)
if part: sys.exit(1 if fails else 0)
print('全部通過' if not fails else '未通過：' + '、'.join(fails)); sys.exit(1 if fails else 0)

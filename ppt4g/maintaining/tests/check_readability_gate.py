#!/usr/bin/env python3
"""審稿驗收（視覺檢查＋脫稿可讀）與審稿用複本的測試。用法：python3 maintaining/tests/check_readability_gate.py deck.pptx
deck.pptx 要是一份用 make.js 建好的簡報（有備忘稿小字 notes-line）；測試只在暫存資料夾裡改複本，不動傳入的檔案。
檢查：
  1. 在備忘稿欄與頁面小字植入唯一標記 → 原檔渲染出的 PDF 讀得到（對照組），審稿用複本的 pptx 與 PDF 都讀不到。
  2. prepare 的紀錄涵蓋每一頁（含封面等非內容頁）、不含驗證碼；圖片底下有驗證碼條帶；input.md 不含標記；待審包（--pack）自成一包且不含紀錄與備忘稿。
  3. 沒通過時必須擋下：沒紀錄、沒填完、主代理自審（kind 不合法）、驗證碼不符、有「不能」、判「部分」或有看不懂的詞沒填 fix、視覺必修沒填 fix、審稿後改過畫面（含非內容頁）、
     紀錄舊格式、原始檔遺失或被改、非內容頁沒審：verify 與 deliver.py 都要失敗，且不產生交付檔。
  4. 紀錄完整：verify 與 deliver.py 通過；交付檔屬性是「已驗收」（建置檔是「未驗收」）且 schema 驗證通過；預覽有狀態標籤與審稿者類型。
  5. prepare --pages 只重置指定頁（內容頁或非內容頁），換新驗證碼，舊驗證碼不能再用；重測後可重新通過。
  6. 畫面與備忘稿有 30 字以上相同的片段：prepare 要中止（含邊界 30／29 字）。
  3d. 整份層級審稿（v9.33）：沒做、串讀不懂、串讀部分或指出跳躍或預期的問與答無答案而沒 fix、核心訊息沒對照、紀錄被手改、原始檔被改、標題審稿後被改，verify 都要擋下；import --deck 擋驗證碼不符、題數不符、主代理自審。
  7. 沒有豁免參數（deliver.py --waive 被拒且不產生檔案）；手動偽造紀錄（沒有驗證碼與原始檔）會被 verify 擋下。
  8. 原文比對審稿（v10.25）：有 meta.source 才產生；驗證碼、主代理自審、格式不合被拒；有問題沒處理擋下；紀錄被手改、原文被改擋下；deliver --spec 列出規劃差異與原文比對摘要，內容頁數對不上不交付。"""
import argparse, copy, hashlib, json, os, re, shutil, subprocess, sys, tempfile, zipfile
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE)); SC = os.path.join(ROOT, 'scripts')
sys.path.insert(0, SC)
import review_copy
import readability_review as rr
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.util import Pt
from pptx.enum.shapes import PP_PLACEHOLDER

MARK = '備忘稿標記QX7731'
KEY = '測試核心訊息：整份簡報只為驗證審稿流程'; QS = ['這份簡報要我做什麼決定？', '成本有多高？']   # 整份層級審稿用；KEY 不可出現在給審稿者的資料裡
SPEC = os.path.join(ROOT, 'example_spec.json')   # v10.1.0：測試簡報由它建出，prepare --spec 從這裡讀每頁的過場（bridge）
LAST_DECK = []   # 最近一次 prepare 新產生的整份層級驗證碼（沒有新產生＝空）
NL = 'notes-line'   # ppt4g.js 寫入的物件名稱；刻意不引用 review_copy.NOTES_LINE，免得被測程式的常數壞了，測試跟著找不到
fails = []


def check(ok, msg):
    print(('  ok   ' if ok else '  FAIL ') + msg)
    if not ok: fails.append(msg)


def run(script, *args):
    return subprocess.run([sys.executable, os.path.join(SC, script), *args], capture_output=True, text=True)


def prep(deck, review, pages=None, reviewers=2, pack=False, questions=None, key=None, spec=SPEC):
    """程式內呼叫 prepare（透過 codes_out 掛鉤取得驗證碼；命令列沒有這個管道，驗證碼只能從圖片上看）。回傳 (結束碼, {頁碼: 驗證碼})。"""
    codes = {}
    ns = argparse.Namespace(deck=deck, out=review, audience=None, pages=pages, reviewers=reviewers, dpi=60, pack=pack, questions='|'.join(questions) if questions else None, key=key, spec=spec, bridges=None)
    LAST_DECK.clear()
    try: rr.prepare(ns, codes_out=codes, deck_code_out=LAST_DECK); rc = 0
    except SystemExit as e: rc = e.code or 0
    return rc, codes


def reviewer_file(res, codes, rid, path, mut=None, fence=False):
    """依紀錄替審稿者 rid 還沒有結果的每一頁產生一份「審稿者回傳的 JSON」（正確驗證碼）。"""
    items = []
    for k, e in sorted(res['pages'].items(), key=lambda kv: int(kv[0])):
        if (e['reviews'].get(rid) or {}).get('kind'): continue
        it = {'page': int(k), 'code': codes[int(k)], 'issues': []}
        if e['kind'] == 'content': it.update(conclusion='測試結論', understood='能懂', unclear_terms=[], missing='')
        items.append(it)
    if mut: mut(items)
    txt = json.dumps(items, ensure_ascii=False)
    open(path, 'w', encoding='utf-8').write('審稿結果如下：\n```json\n' + txt + '\n```\n' if fence else txt)
    return path


def pdf_text(pptx, outdir):
    subprocess.run(['soffice', f'-env:UserInstallation=file://{outdir}/lo', '--headless', '--convert-to', 'pdf', '--outdir', outdir, pptx],
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=300)
    pdf = os.path.join(outdir, os.path.splitext(os.path.basename(pptx))[0] + '.pdf')
    if not os.path.exists(pdf): sys.exit('轉 PDF 失敗（LibreOffice）')
    return re.sub(r'\s', '', subprocess.run(['pdftotext', '-layout', pdf, '-'], capture_output=True, text=True).stdout)


def all_text(path):
    prs = Presentation(path); out = []
    for sl in prs.slides:
        for sh in review_copy.walk(sl.shapes):
            if getattr(sh, 'has_text_frame', False): out.append(sh.text_frame.text)
        out.append(review_copy._notes_text(sl))
    return re.sub(r'\s', '', '\n'.join(out))


def main():
    src = os.path.abspath(sys.argv[1]); tmp = tempfile.mkdtemp(prefix='rdgate_')
    try:
        deck = os.path.join(tmp, 'deck.pptx'); review = os.path.join(tmp, 'deck_review'); deliver = os.path.join(tmp, 'deliver')
        # 植入標記：第一個有備忘稿小字的內容頁，備忘稿欄與小字各加一次
        prs = Presentation(src); planted = None
        for i, sl in enumerate(prs.slides, 1):
            lines = [sh for sh in review_copy.walk(sl.shapes) if sh.name == NL]
            if lines and review_copy._notes_text(sl).strip():
                sl.notes_slide.notes_text_frame.text = review_copy._notes_text(sl) + MARK
                lines[0].text_frame.paragraphs[-1].runs[-1].text += MARK; planted = i; break
        if planted is None: sys.exit('測試用簡報沒有備忘稿小字（notes-line）；請用預設 notesOnSlide 建置')
        prs.save(deck)
        print('1. 備忘稿不得出現在審稿用複本')
        check(MARK in all_text(deck), '對照組：原檔 pptx 讀得到標記')
        check(MARK in pdf_text(deck, os.path.join(tmp, 'o')), '對照組：原檔渲染成 PDF 後讀得到標記')
        cp = os.path.join(tmp, 'copy.pptx'); removed, cleared = review_copy.make_review_copy(deck, cp)
        check(removed > 0 and cleared > 0, f'複本移除小字 {removed} 處、清空備忘稿 {cleared} 頁')
        check(MARK not in all_text(cp), '複本 pptx 讀不到標記（含備忘稿欄）')
        check(MARK not in pdf_text(cp, os.path.join(tmp, 'c')), '複本渲染成 PDF 後讀不到標記')
        check(MARK in all_text(deck), '交付檔沒被改動（標記仍在）')
        print('2. prepare')
        res_path = os.path.join(review, 'readability_result.json')
        def load(): return json.load(open(res_path, encoding='utf-8'))
        def save(res): json.dump(res, open(res_path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        def vrf(d=None): return run('readability_review.py', 'verify', d or deck, f'--out={review}')
        def imp(rid, kind, f): return run('readability_review.py', 'import', deck, f'--out={review}', f'--reviewer={rid}', f'--kind={kind}', f'--file={f}')
        check(vrf().returncode == 3, '沒做 prepare 就 verify：失敗（結束碼 3）')
        rc, codes = prep(deck, review, pack=True, questions=QS, key=KEY)
        check(rc == 0 and len(codes) >= 3, 'prepare 成功（程式內呼叫，取得每頁驗證碼）')
        rdir = os.path.join(review, 'readability')
        inp = open(os.path.join(rdir, 'input.md'), encoding='utf-8').read()
        check(MARK not in inp and re.sub(r'\s', '', inp) != '', '審稿者的 input.md 不含標記')
        check(all(c not in inp for c in codes.values()), 'input.md 的文字裡沒有驗證碼（驗證碼只在圖片上）')
        check(all(os.path.exists(os.path.join(rdir, f)) for f in ('prompt_A.md', 'prompt_B.md')), '兩位審稿者各有指令檔')
        pa = open(os.path.join(rdir, 'prompt_A.md'), encoding='utf-8').read()
        check('視覺檢查' in pa and 'issues' in pa and '只查視覺' in pa and 'VERIFY CODE' in pa and '"code"' in pa, '審稿指令要求視覺檢查、驗證碼，並含非內容頁的只查視覺說明')
        check('# 只查視覺' in inp and os.path.exists(os.path.join(rdir, 'p01.jpg')), 'input.md 列出非內容頁（只查視覺）且圖片保留')
        from PIL import Image
        im = Image.open(os.path.join(rdir, 'p01.jpg')).convert('RGB'); w_, h_ = im.size; px = im.getpixel((w_ - 6, h_ - 4))
        check(h_ / w_ > 0.58 and px[0] > 235 and px[1] > 225 and 150 < px[2] < 215, f'圖片底下有淺黃色驗證碼條帶（尺寸 {w_}×{h_}，條帶色 {px}）')
        dl = [os.path.join(rdir, f) for f in ('deck_input.md', 'deck_prompt_A.md', 'deck_prompt_B.md')]
        dtxt = ''.join(open(f, encoding='utf-8').read() for f in dl if os.path.exists(f))
        check(all(os.path.exists(f) for f in dl) and MARK not in dtxt and KEY not in dtxt, '整份層級：deck_input.md 與兩位審稿者的 deck_prompt 都有，且不含備忘稿標記、不含規劃的核心訊息（不誘導審稿者）')
        check(all(q in dtxt for q in QS) and '第 3 頁：' in dtxt and 'VERIFY CODE' in dtxt and 'story_ok' in dtxt, '整份層級資料含各頁標題、預期的問與答與驗證碼；指令要求串讀、核心訊息與逐題作答')
        import json as _j; _bs = [x['bridge'] for x in _j.load(open(SPEC, encoding='utf-8'))['slides'] if x.get('bridge')]
        check('四、各頁留下的問題' in dtxt and all(b in dtxt for b in _bs) and '"bridges"' in dtxt and '前三件做完才看' in dtxt,
              f'整份層級資料含 {len(_bs)} 句過場，指令要求逐句判斷下一頁有沒有接住，且先串讀標題再看過場（v10.1.0）')
        cov = rr.collect(Presentation(deck), all_pages=True)[1]['text']; dp0 = open(dl[1], encoding='utf-8').read()
        check('## 封面' in dtxt and all(x in dtxt.split('## 一、')[0] for x in cov) and '不要對封面提意見' in dp0, '#35：整份層級資料附上封面文字，指令說明只供參考')
        res = load(); nslides = len(Presentation(deck).slides)
        check(len(LAST_DECK) == 1 and isinstance(res.get('deck'), dict) and res['deck']['key'] == KEY and res['deck']['questions'] == QS and LAST_DECK[0] not in open(res_path, encoding='utf-8').read(), '紀錄有整份層級欄位（核心訊息、預期的問與答），且不含驗證碼本身')
        kinds = {k: e['kind'] for k, e in res['pages'].items()}
        pages = sorted((k for k, v in kinds.items() if v == 'content'), key=int); vp = next((k for k, v in sorted(kinds.items(), key=lambda kv: int(kv[0])) if v == 'visual'), None)
        check(res.get('version') == rr.RECORD_VERSION == 4 and len(res['pages']) == nslides and vp is not None, f'紀錄是第 {rr.RECORD_VERSION} 版格式，涵蓋全部 {nslides} 頁（內容頁 {len(pages)}、非內容頁 {nslides - len(pages)}）')
        p0, p1 = pages[0], pages[1]
        check(all(c not in open(res_path, encoding='utf-8').read() for c in codes.values()), '紀錄檔裡沒有驗證碼本身（只有雜湊）')
        pk = os.path.join(review, 'review_packet.zip'); names = set(zipfile.ZipFile(pk).namelist()) if os.path.exists(pk) else set()
        check({'input.md', 'README.md', 'prompt_A.md', 'prompt_B.md', 'p01.jpg', 'deck_input.md', 'deck_prompt_A.md'} <= names and not any('result' in n or 'raw' in n for n in names), '待審包有 input.md／README／指令／圖片，且不含驗收紀錄')
        ptxt = ''.join(zipfile.ZipFile(pk).read(n).decode('utf-8') for n in names if n.endswith('.md')) if names else ''
        check(ptxt and MARK not in ptxt and 'rdgate_' not in ptxt, '待審包內的文字不含備忘稿標記與本機路徑（圖片以相對路徑引用）')
        print('3. 沒通過時必須擋下')
        check(vrf().returncode == 3, '紀錄全空：verify 失敗')
        r = run('deliver.py', deck, f'--review={review}', f'--out={deliver}')
        check(r.returncode == 3 and not os.path.exists(deliver), '紀錄全空：deliver 失敗且沒有產生交付資料夾')
        fA = reviewer_file(res, codes, 'A', os.path.join(tmp, 'A.json'))
        r = imp('A', '主代理', fA)
        check(r.returncode == 2 and '主代理' in r.stderr and not any((e['reviews']['A'] or {}).get('kind') for e in load()['pages'].values()), '主代理自審（--kind=主代理）：import 拒絕，紀錄沒被動')
        fbad = reviewer_file(res, codes, 'A', os.path.join(tmp, 'Abad.json'), mut=lambda it: it[0].__setitem__('code', 'AAAAA'))
        r = imp('A', '子代理', fbad); first = str(json.load(open(fbad, encoding='utf-8'))[0]['page'])
        check(r.returncode == 3 and '驗證碼不符' in r.stderr and not load()['pages'][first]['reviews']['A'].get('kind') and sum(1 for e in load()['pages'].values() if e['reviews']['A'].get('kind')) == nslides - 1,
              f'驗證碼不符：第 {first} 頁被拒、其餘頁照常匯入')
        r = vrf(); check(r.returncode == 3 and '還沒有結果' in r.stdout, '還有頁沒審：verify 失敗並指出缺哪幾頁')
        res = load(); fA = reviewer_file(res, codes, 'A', os.path.join(tmp, 'A2.json'))
        check(imp('A', '子代理', fA).returncode == 0, '補匯入缺的那一頁：成功')
        res = load(); fB = reviewer_file(res, codes, 'B', os.path.join(tmp, 'B.json'), fence=True)
        r = imp('B', '人工', fB); check(r.returncode == 0 and os.path.exists(os.path.join(review, 'readability_raw', 'B_1.json')), '審稿者 B（人工；JSON 外面包了說明與程式碼框）：匯入成功並留下原始檔')
        res = load()
        for e in res['pages'].values():
            if e['kind'] == 'content': e['planned'] = '測試規劃結論'; e['verdict'] = '一致'; e['fix'] = ''
        save(res)
        r = vrf(); check(r.returncode == 3 and '整份層級審稿者' in r.stdout and '還沒有結果' in r.stdout, '逐頁都完整、但整份層級審稿沒做：verify 失敗（v9.33 必修）')
        def deck_file(path, mut=None, fence=False, code=None):
            it = {'code': code or LAST_DECK[0], 'storyline': '測試論證：先講問題再講方案', 'story_ok': '能懂', 'jumps': [], 'key_message': '測試讀出的核心訊息',
                  'questions': [{'answered': '有', 'where': '3', 'note': '測試'} for _ in load()['deck']['questions']],
                  'bridges': [{'answered': '有', 'note': '測試'} for _ in load()['deck'].get('bridges', [])]}
            if mut: mut(it)
            txt = json.dumps(it, ensure_ascii=False); open(path, 'w', encoding='utf-8').write('審稿結果：\n```json\n' + txt + '\n```\n' if fence else txt); return path
        def dimp(rid, kind, f, *extra): return run('readability_review.py', 'import', deck, f'--out={review}', '--deck', f'--reviewer={rid}', f'--kind={kind}', f'--file={f}', *extra)
        r = dimp('A', '子代理', deck_file(os.path.join(tmp, 'dA_bad.json'), code='AAAAA'))
        check(r.returncode == 3 and '驗證碼不符' in r.stderr and not load()['deck']['reviews']['A'], '整份層級：驗證碼不符，import 拒絕、紀錄沒被動')
        r = dimp('A', '子代理', deck_file(os.path.join(tmp, 'dA_n.json'), mut=lambda it: it.__setitem__('questions', it['questions'][:1])))
        check(r.returncode == 3 and '同題數' in r.stderr and not load()['deck']['reviews']['A'], '整份層級：問與答題數對不上，import 拒絕')
        r = dimp('A', '子代理', deck_file(os.path.join(tmp, 'dA_b.json'), mut=lambda it: it.__setitem__('bridges', it['bridges'][:1])))
        check(r.returncode == 3 and 'bridges 要與過場同筆數' in r.stderr and not load()['deck']['reviews']['A'], '整份層級：過場筆數對不上，import 拒絕（v10.1.0）')
        r = dimp('A', '主代理', deck_file(os.path.join(tmp, 'dA_m.json')))
        check(r.returncode == 2 and '主代理' in r.stderr and not load()['deck']['reviews']['A'], '整份層級：主代理自審（--kind=主代理）被拒')
        r = dimp('A', '子代理', deck_file(os.path.join(tmp, 'dA.json'))); check(r.returncode == 0 and os.path.exists(os.path.join(review, 'readability_raw', 'deckA_1.json')), '整份層級：審稿者 A（子代理）匯入成功並留下原始檔')
        r = vrf(); check(r.returncode == 3 and '整份層級審稿者 B' in r.stdout, '整份層級只有 A 審完：verify 失敗並指出 B 還沒有')
        r = dimp('B', '人工', deck_file(os.path.join(tmp, 'dB.json'), fence=True), '--verdict=一致'); check(r.returncode == 0 and load()['deck']['verdict'] == '一致', '整份層級：審稿者 B（人工；外面包了說明與程式碼框）匯入成功，並填對照 verdict')
        res = load(); save(res); base = copy.deepcopy(res)
        check(vrf().returncode == 0, '匯入完整、規劃與對照都填好：verify 通過（基準紀錄，含整份層級）')

        # v9.29：verify 會拿審稿原始檔重算紀錄欄位（understood、issues…），所以「模擬審稿者交了某種結果」要原始檔與紀錄一起改（sync）；
        # 只改紀錄不動原始檔，是下面 3b 要擋下的繞過方式。每個情境前後都把原始檔還原成基準
        rawdir = os.path.join(review, 'readability_raw'); snap = {f: open(os.path.join(rawdir, f), 'rb').read() for f in os.listdir(rawdir)}
        def restore_raw():
            for f, b in snap.items(): open(os.path.join(rawdir, f), 'wb').write(b)
        def scn(mut):
            restore_raw(); res = copy.deepcopy(base); mut(res); save(res); r = vrf(); restore_raw(); return r
        def rv(res, page, who='A'): return res['pages'][page]['reviews'][who]
        def write_raw(res, who, raw_name, items):
            nb = json.dumps(items, ensure_ascii=False).encode('utf-8'); open(os.path.join(rawdir, raw_name), 'wb').write(nb)
            for e in res['pages'].values():   # 同一位審稿者的多頁共用一個原始檔，指紋要一起更新
                x = e['reviews'].get(who)
                if x and x.get('raw') == raw_name: x['raw_sha'] = hashlib.sha1(nb).hexdigest()
        def sync(res, page, who, **fields):
            raw_name = rv(res, page, who)['raw']; items = rr._parse_items(open(os.path.join(rawdir, raw_name), encoding='utf-8').read())
            for it in items:
                if str(it.get('page')) == str(page): it.update(fields)
            write_raw(res, who, raw_name, items); rv(res, page, who).update(fields)
        check(scn(lambda r_: sync(r_, p0, 'B', understood='不懂')).returncode == 3, '有審稿者回「不懂」：verify 失敗')
        check(scn(lambda r_: sync(r_, p1, 'A', unclear_terms=['某縮寫'])).returncode == 3, '有看不懂的詞但沒填 fix：verify 失敗')
        def partial(r_): sync(r_, p0, 'A', understood='部分懂')
        r = scn(partial); check(r.returncode == 3 and '部分' in r.stdout, '有審稿者判「部分懂」但沒填 fix：verify 失敗')
        def partial_fix(r_): partial(r_); r_['pages'][p0]['fix'] = '測試：已補強畫面文字'
        r = scn(partial_fix); check(r.returncode == 3 and '還沒重審過' in r.stdout, '#14：第 1 輪判「部分懂」只填 fix：verify 失敗，要先補強並重審')
        def two_half(r_):
            for p_ in (p0, p1): sync(r_, p_, 'A', understood='部分懂'); r_['pages'][p_].update(fix=f'測試：第 {p_} 頁已補強畫面文字', round=2)
        r = scn(two_half); hl = [l for l in r.stdout.splitlines() if '仍是「部分懂」' in l]
        check(r.returncode == 3 and len(hl) == 1 and f'第 {p0}、{p1} 頁' in hl[0] and '集中成一次問使用者' in hl[0], '#14：第 2 輪仍「部分懂」、沒有使用者決定：verify 失敗，多頁合併成一則')
        def half_ok(r_, ps=(p0, p1)): two_half(r_); [r_['pages'][p_].__setitem__('user_ok', '使用者看過後同意這頁先保留') for p_ in ps]
        r = scn(lambda r_: half_ok(r_, (p0,))); check(r.returncode == 3 and f'第 {p1} 頁重審後仍' in r.stdout, '#14：只有一頁記了使用者同意，另一頁仍擋')
        check(scn(half_ok).returncode == 0, '#14：使用者同意保留每一頁：verify 通過')
        def no_ok(r_): half_ok(r_); sync(r_, p0, 'A', understood='不懂')
        check(scn(no_ok).returncode == 3, '#14：「不懂」不能靠使用者同意放行')
        must = [{'type': '元件重疊', 'severity': '必修', 'desc': '測試：兩張卡片重疊'}]
        r = scn(lambda r_: sync(r_, p0, 'A', issues=must)); check(r.returncode == 3 and '視覺必修' in r.stdout, '有視覺必修問題但沒填 fix：verify 失敗')
        def must_fix(r_): sync(r_, p0, 'A', issues=must); r_['pages'][p0]['fix'] = '測試：已調整卡片間距避免兩張重疊'
        check(scn(must_fix).returncode == 0, '視覺必修問題填了 fix：verify 通過')
        r = scn(lambda r_: sync(r_, vp, 'A', issues=must)); check(r.returncode == 3 and '視覺必修' in r.stdout and f'第 {vp} 頁' in r.stdout, f'非內容頁（第 {vp} 頁）有視覺必修問題但沒填 fix：verify 失敗')
        def vis_fix(r_): sync(r_, vp, 'A', issues=must); r_['pages'][vp]['fix'] = '測試：已調整封面'
        check(scn(vis_fix).returncode == 0, '非內容頁的必修問題填了 fix：verify 通過')
        # v10.36：查證後保留（kept）只抵視覺必修；看不懂、部分懂、看不懂的詞、不懂照舊要 fix 或重審
        KEEP = '審稿者說兩張卡片重疊；看渲染圖第 3 頁並比對座標，兩張相距 0.44 吋，沒有重疊'
        def keep_must(r_, k=KEEP): sync(r_, p0, 'A', issues=must); r_['pages'][p0]['kept'] = k
        check(scn(keep_must).returncode == 0, 'kept：視覺必修有查證證據、沒有 fix：verify 通過')
        r = scn(lambda r_: keep_must(r_, '審稿者看錯了')); check(r.returncode == 3 and '保留證據' in r.stdout, 'kept：證據太短：verify 失敗')
        r = scn(lambda r_: (partial(r_), r_['pages'][p0].__setitem__('kept', KEEP))); check(r.returncode == 3 and '部分' in r.stdout, 'kept：不能抵「部分懂」')
        r = scn(lambda r_: (sync(r_, p0, 'A', unclear_terms=['某縮寫']), r_['pages'][p0].__setitem__('kept', KEEP))); check(r.returncode == 3 and '看不懂的詞' in r.stdout, 'kept：不能抵看不懂的詞')
        check(scn(lambda r_: (sync(r_, p0, 'A', understood='不懂'), r_['pages'][p0].__setitem__('kept', KEEP))).returncode == 3, 'kept：不能抵「不懂」')
        r = scn(lambda r_: (keep_must(r_), sync(r_, p1, 'A', issues=must), r_['pages'][p1].__setitem__('kept', KEEP))); check(r.returncode == 3 and '完全相同' in r.stdout, 'kept：兩頁共用同一句證據：verify 失敗')
        # v10.2.0（C2）：fix 的品質——多頁共用同一句、太短、有看不懂的詞卻沒點名，都不能過關（原本多頁填同一句通用說明就能過）
        same = '測試：補強畫面文字並說明原因'
        def two_fix(r_, f0, f1): sync(r_, p0, 'A', understood='部分懂'); sync(r_, p1, 'A', understood='部分懂'); r_['pages'][p0]['fix'] = f0; r_['pages'][p1]['fix'] = f1; [r_['pages'][p_].__setitem__('user_ok', '使用者看過後同意這頁先保留') for p_ in (p0, p1)]
        r = scn(lambda r_: two_fix(r_, same, same)); check(r.returncode == 3 and '完全相同' in r.stdout, 'C2：兩頁的 fix 完全相同：verify 失敗')
        r = scn(lambda r_: two_fix(r_, same, same.replace('說明', ' 說 明 '))); check(r.returncode == 3 and '完全相同' in r.stdout, 'C2：兩頁的 fix 只差空白也算相同：verify 失敗')
        check(scn(lambda r_: two_fix(r_, same, same + '（第二頁）')).returncode == 0, 'C2：兩頁 fix 不同且夠長：verify 通過')
        r = scn(lambda r_: two_fix(r_, '已補強畫面', same)); check(r.returncode == 3 and '少於 10 個字' in r.stdout, 'C2：fix 少於 10 個字：verify 失敗')
        def add_term(r_, t='某縮寫'): r_['deck_terms'] = list(r_.get('deck_terms') or []) + [t]   # v10.14（B）：紀錄裡的 deckTerms 清單要含被標的詞，這些情境才是在測 fix 品質
        def term_fix(r_, f): sync(r_, p1, 'A', unclear_terms=['某縮寫']); add_term(r_); r_['pages'][p1]['fix'] = f
        r = scn(lambda r_: term_fix(r_, '測試：已補強畫面文字說明')); check(r.returncode == 3 and '沒有提到' in r.stdout and '某縮寫' in r.stdout, 'C2：有看不懂的詞、fix 沒點名：verify 失敗')
        check(scn(lambda r_: term_fix(r_, '測試：已在畫面原位補上某縮寫的白話註解')).returncode == 0, 'C2：有看不懂的詞、fix 點名該詞：verify 通過')
        check(scn(lambda r_: sync(r_, p0, 'A', issues=[{'type': '留白失衡', 'severity': '建議', 'desc': '測試'}])).returncode == 0, '只有視覺「建議」項：verify 通過')
        # v10.14（B）、v10.15：審稿者標過看不懂、且出現在 2 個以上內容頁畫面的詞，必須在規格檔 meta.deckTerms 清單裡（清單才有就地註解、術語預算、命名一致檢查）；只出現一頁或沒出現的詞不擋（由 C2 的 fix 點名處理）
        _nmz = lambda t: re.sub(r'\s+', '', t).casefold()
        _scr = [_nmz(''.join(c['text'])) for c in rr.collect(Presentation(deck), all_pages=True).values() if c['kind'] == 'content']
        MT, ST = '專家', '滿意度'   # 範例簡報：MT 出現在多個內容頁、ST 只出現在一頁
        check(sum(1 for x in _scr if MT in x) >= 2 and sum(1 for x in _scr if ST in x) == 1 and not any('某縮寫' in x for x in _scr), 'B 前提：測試簡報裡「專家」跨頁、「滿意度」只在一頁、「某縮寫」沒出現')
        def flag(r_, t): sync(r_, p1, 'A', unclear_terms=[t]); r_['pages'][p1]['fix'] = f'測試：已在畫面原位補上{t}的白話註解'
        r = scn(lambda r_: flag(r_, MT)); check(r.returncode == 3 and 'meta.deckTerms' in r.stdout and MT in r.stdout, 'B：跨頁出現的看不懂的詞不在 deckTerms 清單：verify 失敗')
        check(scn(lambda r_: (flag(r_, MT), add_term(r_, MT))).returncode == 0, 'B：跨頁的詞在 deckTerms 清單：verify 通過')
        check(scn(lambda r_: (flag(r_, MT), add_term(r_, MT + '（舊稱）'))).returncode == 0, 'B：清單鍵包含被標的詞：verify 通過')
        check(scn(lambda r_: flag(r_, ST)).returncode == 0, 'B（v10.15）：只出現在一頁的詞不在清單：不擋（fix 有點名）')
        check(scn(lambda r_: flag(r_, '某縮寫')).returncode == 0, 'B（v10.15）：畫面上找不到的詞不在清單：不擋')
        r = scn(lambda r_: (sync(r_, p1, 'A', unclear_terms=[ST]), r_['pages'][p1].update(fix='測試：已補強畫面文字說明'))); check(r.returncode == 3 and '沒有提到' in r.stdout, 'B（v10.15）：單頁的詞雖不進清單，fix 沒點名仍被 C2 擋下')
        def term_hist(r_): r_['flagged_terms'] = [MT]   # 重測後這頁沒再被標，但第一輪標過；歷史要留著
        r = scn(term_hist); check(r.returncode == 3 and MT in r.stdout, 'B：第一輪標過、重測後清空的跨頁詞仍要在清單裡：verify 失敗')
        check(scn(lambda r_: (term_hist(r_), add_term(r_, MT))).returncode == 0, 'B：第一輪標過的跨頁詞已加進清單：verify 通過')
        check(scn(lambda r_: r_.update(flagged_terms=[ST])).returncode == 0, 'B（v10.15）：第一輪標過的單頁詞不在清單：不擋')
        check(scn(lambda r_: (flag(r_, MT), r_.update(deck_terms=None))).returncode == 0, 'B：沒給 --spec（build.js 路線，紀錄沒有清單）：不做這項檢查')
        print('3b. 紀錄被手改、原始檔沒動：verify 要與原始檔交叉比對發現（v9.29）')
        # 繞過方式：審稿者實際交的是 raw_fields（原始檔與紀錄一致），再把紀錄手改回 rec_fields。舊版 verify 只看紀錄本身，這些都會通過
        for fld, pg_, who, rawf, recf in [
            ('understood', p0, 'A', {'understood': '不懂'}, {'understood': '能懂'}),
            ('issues', p0, 'A', {'issues': must}, {'issues': []}),
            ('unclear_terms', p1, 'A', {'unclear_terms': ['某縮寫']}, {'unclear_terms': []}),
            ('conclusion', p0, 'B', {'conclusion': '審稿者原本的結論'}, {'conclusion': '測試結論'}),
            ('missing', p0, 'A', {'missing': '缺了數字單位'}, {'missing': ''}),
            ('issues', vp, 'A', {'issues': must}, {'issues': []})]:
            def forged(r_, pg_=pg_, who=who, rawf=rawf, recf=recf): sync(r_, pg_, who, **rawf); rv(r_, pg_, who).update(recf)
            r = scn(forged)
            check(r.returncode == 3 and '與審稿原始檔不一致' in r.stdout and fld in r.stdout and f'第 {pg_} 頁' in r.stdout, f'第 {pg_} 頁審稿者 {who} 的 {fld} 被手改（原始檔沒動）：verify 失敗並指出欄位')
        def no_item(r_):   # 原始檔與指紋一起被改，但那頁的結果被拿掉
            raw_name = rv(r_, p0, 'A')['raw']; items = rr._parse_items(open(os.path.join(rawdir, raw_name), encoding='utf-8').read())
            write_raw(r_, 'A', raw_name, [i for i in items if str(i.get('page')) != str(p0)])
        r = scn(no_item); check(r.returncode == 3 and '與審稿原始檔不一致' in r.stdout and '找不到這頁' in r.stdout, '原始檔裡沒有這頁的結果（紀錄還在）：verify 失敗')
        r = scn(lambda r_: rv(r_, p0, 'A').update(kind='人工')); check(r.returncode == 0, '審稿者類型不在原始檔裡，不比對：改 kind 不會被誤判成不一致（已知限制）')
        check(scn(lambda r_: r_['pages'][p0].update(verdict='不一致')).returncode == 3, 'verdict 是不一致：verify 失敗')
        r = scn(lambda r_: rv(r_, p0).update(kind='主代理')); check(r.returncode == 3 and '主代理' in r.stdout and '類型' in r.stdout, '紀錄裡審稿者類型被改成「主代理」：verify 失敗')
        r = scn(lambda r_: rv(r_, p0).pop('kind')); check(r.returncode == 3, '審稿者沒有類型（kind）：verify 失敗')
        r = scn(lambda r_: rv(r_, p1).update(code='AAAAA')); check(r.returncode == 3 and '驗證碼不符' in r.stdout, '紀錄裡的驗證碼被改掉：verify 失敗')
        r = scn(lambda r_: rv(r_, vp, 'B').update(code='')); check(r.returncode == 3 and '驗證碼不符' in r.stdout, '非內容頁的驗證碼空白：verify 失敗')
        r = scn(lambda r_: rv(r_, vp, 'B').clear() or rv(r_, vp, 'B').update(issues=[])); check(r.returncode == 3 and '只查視覺' in r.stdout, f'非內容頁（第 {vp} 頁）的審稿結果被清掉：verify 失敗，不能只審內容頁')
        r = scn(lambda r_: r_['pages'].pop(vp)); check(r.returncode == 3 and f'第 {vp} 頁沒有驗收紀錄' in r.stdout, '紀錄少了非內容頁：verify 失敗')
        r = scn(lambda r_: r_.update(version=1)); check(r.returncode == 3 and '舊版格式' in r.stdout, '舊版（第 1 版）紀錄：verify 拒絕')
        save(base)
        rawf = os.path.join(review, 'readability_raw', 'B_1.json'); rawb = open(rawf, 'rb').read()
        open(rawf, 'wb').write(rawb + b' '); r = vrf(); check(r.returncode == 3 and '原始檔' in r.stdout, '審稿原始檔被改過：verify 失敗')
        os.remove(rawf); r = vrf(); check(r.returncode == 3 and '原始檔' in r.stdout, '審稿原始檔不見：verify 失敗')
        open(rawf, 'wb').write(rawb); check(vrf().returncode == 0, '原始檔復原後：verify 通過')
        vdeck = os.path.join(tmp, 'deck_vis.pptx'); prs = Presentation(deck); done = False
        for sh in review_copy.walk(prs.slides[int(vp) - 1].shapes):
            if getattr(sh, 'has_text_frame', False) and sh.text_frame.paragraphs and sh.text_frame.paragraphs[0].runs and sh.text_frame.text.strip():
                sh.text_frame.paragraphs[0].runs[0].text += '改'; done = True; break
        prs.save(vdeck); r = vrf(vdeck)
        check(done and r.returncode == 3 and '過期' in r.stdout and f'第 {vp} 頁' in r.stdout, f'審稿後改了非內容頁（第 {vp} 頁）的畫面：verify 失敗並說明紀錄已過期')
        print('3c. 只改樣式（顏色、字級、粗體、字型、填色）：紀錄要過期（v9.29 指紋）')
        def style_edit(name):
            prs = Presentation(deck)
            for i, sl in enumerate(prs.slides, 1):
                for sh in review_copy.walk(sl.shapes):
                    if sh.name == NL: continue
                    if name == 'fill':
                        try:
                            if sh.fill.type == 1: sh.fill.solid(); sh.fill.fore_color.rgb = RGBColor(0xFF, 0x00, 0xFF); return prs, i
                        except Exception: pass
                    elif getattr(sh, 'has_text_frame', False) and sh.text_frame.text.strip():
                        for pgh in sh.text_frame.paragraphs:
                            for run in pgh.runs:
                                f = run.font
                                if name == 'color': f.color.rgb = RGBColor(0xFF, 0x00, 0xFF)
                                elif name == 'size': f.size = Pt(7)
                                elif name == 'bold': f.bold = not f.bold
                                elif name == 'font': f.name = 'Courier New'
                                return prs, i
            return prs, None
        for name, label in [('color', '文字顏色'), ('size', '字級'), ('bold', '粗體'), ('font', '字型'), ('fill', '方塊填色')]:
            prs, pg_ = style_edit(name); sd = os.path.join(tmp, f'deck_style_{name}.pptx'); prs.save(sd); r = vrf(sd)
            check(pg_ is not None and r.returncode == 3 and '過期' in r.stdout and f'第 {pg_} 頁' in r.stdout, f'審稿後只改{label}（第 {pg_} 頁）：verify 失敗並說明紀錄已過期')
        prs = Presentation(deck); sd = os.path.join(tmp, 'deck_resave.pptx'); prs.save(sd)
        check(vrf(sd).returncode == 0, '什麼都沒改、只是重新存檔：紀錄不過期（指紋不因存檔而變）')
        print('3d. 整份層級審稿的把關（v9.33）')
        def dsync(res, who, **fields):   # 模擬審稿者交了某種整份層級結果：原始檔與紀錄一起改
            rec = res['deck']['reviews'][who]; rp = os.path.join(rawdir, rec['raw']); obj = rr._parse_obj(open(rp, encoding='utf-8').read())
            obj.update(fields); nb = json.dumps(obj, ensure_ascii=False).encode('utf-8'); open(rp, 'wb').write(nb); rec['raw_sha'] = hashlib.sha1(nb).hexdigest()
            for k, v in fields.items():
                if k != 'questions': rec[k] = v
            return obj
        def dq(res, who, idx, ans):
            obj = dsync(res, who); obj['questions'][idx]['answered'] = ans
            rec = res['deck']['reviews'][who]; rp = os.path.join(rawdir, rec['raw']); nb = json.dumps(obj, ensure_ascii=False).encode('utf-8'); open(rp, 'wb').write(nb); rec['raw_sha'] = hashlib.sha1(nb).hexdigest(); rec['questions'][idx]['answered'] = ans
        dfix = lambda r_: r_['deck'].__setitem__('fix', '測試：已調整標題並補強畫面證據')
        r = scn(lambda r_: dsync(r_, 'B', story_ok='不懂')); check(r.returncode == 3 and '讀不出論證' in r.stdout, '整份層級：審稿者回「串讀不懂」：verify 失敗')
        r = scn(lambda r_: (dsync(r_, 'B', story_ok='不懂'), dfix(r_))); check(r.returncode == 3, '整份層級：「串讀不懂」即使填了 fix 也不能過（要重審）')
        r = scn(lambda r_: dsync(r_, 'A', story_ok='部分懂')); check(r.returncode == 3 and '「部分懂」' in r.stdout, '整份層級：串讀「部分懂」沒填 fix：verify 失敗')
        r = scn(lambda r_: (dsync(r_, 'A', story_ok='部分懂'), dfix(r_))); check(r.returncode == 3 and '「部分懂」' in r.stdout and 'user-ok' in r.stdout, '整份層級：串讀「部分懂」只填 fix：verify 仍失敗（v10.1.0 起不能只靠 fix 放行）')
        uok = lambda r_: r_['deck'].__setitem__('user_ok', '使用者看過後同意保留這個轉折')
        check(scn(lambda r_: (dsync(r_, 'A', story_ok='部分懂'), uok(r_))).returncode == 0, '整份層級：串讀「部分懂」＋使用者同意保留（user_ok）：verify 通過')
        jp = [{'page': int(p1), 'desc': '測試：這頁與前一頁重複'}]
        r = scn(lambda r_: dsync(r_, 'A', jumps=jp)); check(r.returncode == 3 and '跳躍' in r.stdout, '整份層級：指出跳躍但沒填 fix：verify 失敗')
        r = scn(lambda r_: (dsync(r_, 'A', jumps=jp), dfix(r_))); check(r.returncode == 3 and '跳躍' in r.stdout, '整份層級：指出跳躍只填 fix：verify 仍失敗（v10.1.0）')
        check(scn(lambda r_: (dsync(r_, 'A', jumps=jp), uok(r_))).returncode == 0, '整份層級：指出跳躍＋使用者同意保留：verify 通過')
        def db(res, who, idx, ans):   # 模擬審稿者判第 idx 句過場的接住程度：原始檔與紀錄一起改
            obj = dsync(res, who); obj['bridges'][idx]['answered'] = ans
            rec = res['deck']['reviews'][who]; rp = os.path.join(rawdir, rec['raw']); nb = json.dumps(obj, ensure_ascii=False).encode('utf-8'); open(rp, 'wb').write(nb); rec['raw_sha'] = hashlib.sha1(nb).hexdigest(); rec['bridges'][idx]['answered'] = ans
        r = scn(lambda r_: db(r_, 'A', 1, '沒有')); check(r.returncode == 3 and '過場沒有被下一頁接住' in r.stdout, '整份層級：過場沒被下一頁接住：verify 失敗（v10.1.0）')
        r = scn(lambda r_: (db(r_, 'A', 1, '沒有'), dfix(r_))); check(r.returncode == 3 and '過場沒有被下一頁接住' in r.stdout, '整份層級：過場沒接住只填 fix：verify 仍失敗')
        check(scn(lambda r_: (db(r_, 'A', 1, '沒有'), uok(r_))).returncode == 0, '整份層級：過場沒接住＋使用者同意保留：verify 通過')
        r = scn(lambda r_: db(r_, 'B', 0, '部分')); check(r.returncode == 3 and '接住一部分' in r.stdout, '整份層級：過場只接住一部分、沒填 fix：verify 失敗')
        check(scn(lambda r_: (db(r_, 'B', 0, '部分'), dfix(r_))).returncode == 0, '整份層級：過場只接住一部分但填了 fix：verify 通過')
        r = dimp('A', '子代理', deck_file(os.path.join(tmp, 'dA_u.json')), '--user-ok=好'); check(r.returncode == 2 and '--user-ok' in r.stderr, '整份層級：--user-ok 少於 6 字（代填「好」）被拒')
        r = scn(lambda r_: r_['deck'].update(bridges=[])); check(r.returncode == 3 and '沒有帶過場' in r.stdout, '整份層級：審稿資料沒帶過場（沒用 --spec）：verify 失敗（v10.1.0）')
        r = scn(lambda r_: dq(r_, 'B', 1, '沒有')); check(r.returncode == 3 and '沒有（完整）答案' in r.stdout and QS[1][:6] in r.stdout, '整份層級：預期的問與答在畫面上找不到答案、沒填 fix：verify 失敗並列出那一題')
        check(scn(lambda r_: (dq(r_, 'B', 1, '部分'), dfix(r_))).returncode == 0, '整份層級：問與答只有部分答案但填了 fix：verify 通過')
        r = scn(lambda r_: r_['deck'].update(verdict='')); check(r.returncode == 3 and '核心訊息尚未對照' in r.stdout, '整份層級：核心訊息沒有對照（verdict 空白）：verify 失敗')
        r = scn(lambda r_: r_['deck'].update(verdict='不一致')); check(r.returncode == 3 and '核心訊息尚未對照' in r.stdout, '整份層級：核心訊息對照結果是「不一致」：verify 失敗')
        def forged_story(r_): rec = r_['deck']['reviews']['A']; rp = os.path.join(rawdir, rec['raw']); obj = rr._parse_obj(open(rp, encoding='utf-8').read()); obj['story_ok'] = '不懂'; nb = json.dumps(obj, ensure_ascii=False).encode('utf-8'); open(rp, 'wb').write(nb); rec['raw_sha'] = hashlib.sha1(nb).hexdigest()
        r = scn(forged_story); check(r.returncode == 3 and '整份層級的驗收紀錄與審稿原始檔不一致' in r.stdout and 'story_ok' in r.stdout, '整份層級：紀錄被手改成「能」、原始檔其實是「不能」：verify 失敗並指出欄位')
        r = scn(lambda r_: r_['deck']['reviews']['A'].update(kind='主代理')); check(r.returncode == 3 and '整份層級審稿者 A 的類型' in r.stdout, '整份層級：審稿者類型被改成「主代理」：verify 失敗')
        r = scn(lambda r_: r_['deck']['reviews']['B'].update(code='AAAAA')); check(r.returncode == 3 and '整份層級的驗證碼不符' in r.stdout, '整份層級：驗證碼被改掉：verify 失敗')
        r = scn(lambda r_: r_.pop('deck')); check(r.returncode == 3 and '沒有整份層級審稿' in r.stdout, '整份層級：紀錄裡沒有 deck 欄：verify 失敗')
        r = scn(lambda r_: r_['deck'].update(key='被改過的核心訊息')); check(r.returncode == 3 and '過期' in r.stdout, '整份層級：核心訊息在審稿後被改（指紋不符）：verify 失敗')
        save(base)
        dr = os.path.join(rawdir, 'deckA_1.json'); db = open(dr, 'rb').read(); open(dr, 'wb').write(db + b' ')
        r = vrf(); check(r.returncode == 3 and '整份層級的審稿原始檔' in r.stdout, '整份層級：審稿原始檔被改過：verify 失敗'); open(dr, 'wb').write(db)
        prs = Presentation(deck); done = False
        for sh in review_copy.walk(prs.slides[int(p0) - 1].shapes):
            if sh.is_placeholder and sh.placeholder_format.type == PP_PLACEHOLDER.TITLE and sh.text_frame.paragraphs[0].runs: sh.text_frame.paragraphs[0].runs[0].text += '改'; done = True; break
        td = os.path.join(tmp, 'deck_title.pptx'); prs.save(td); r = vrf(td)
        check(done and r.returncode == 3 and '整份層級審稿已過期' in r.stdout, f'審稿後改了第 {p0} 頁標題：verify 失敗並說明整份層級審稿已過期')
        check(vrf().returncode == 0, '3d 結束：基準紀錄仍通過')
        print('3f. 整份層級有未決問題：沒有使用者決定不能重審（v10.2.0，A4）')
        import io, contextlib
        gdir = os.path.join(tmp, 'gate_a4')
        def gate_setup(mut):   # 在紀錄的複本資料夾裡改紀錄，不動正在測的審稿資料夾
            shutil.rmtree(gdir, ignore_errors=True); shutil.copytree(review, gdir)
            r_ = copy.deepcopy(base); mut(r_); json.dump(r_, open(os.path.join(gdir, 'readability_result.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
        def gate_load(): return json.load(open(os.path.join(gdir, 'readability_result.json'), encoding='utf-8'))
        def prep_err():
            buf = io.StringIO()
            with contextlib.redirect_stderr(buf): rc_, _ = prep(deck, gdir)
            return rc_, buf.getvalue()
        part = lambda r_: r_['deck']['reviews']['A'].__setitem__('story_ok', '部分懂')
        gate_setup(part); rc, err = prep_err()
        check(rc == 3 and '沒有使用者的決定' in err and '串讀判「部分懂」' in err and gate_load()['deck']['reviews']['A']['story_ok'] == '部分懂' and gate_load()['deck']['round'] == base['deck']['round'], 'A4：串讀「部分懂」且沒有使用者決定：prepare 重審被擋、說明原因、紀錄沒被動')
        gate_setup(lambda r_: r_['deck']['reviews']['A'].__setitem__('jumps', [{'page': int(p1), 'desc': '命名：測試兩種叫法'}])); rc, err = prep_err()
        check(rc == 3 and '跳躍或命名' in err, 'A4：審稿者指出跳躍或命名不一致、沒有使用者決定：prepare 重審被擋')
        gate_setup(lambda r_: r_['deck']['reviews']['A']['bridges'][1].__setitem__('answered', '沒有')); rc, err = prep_err()
        check(rc == 3 and '過場' in err, 'A4：過場沒被接住、沒有使用者決定：prepare 重審被擋')
        gate_setup(lambda r_: (part(r_), r_['deck'].__setitem__('decision', '使用者說先修標題再重審'))); rc, _ = prep_err()
        check(rc == 0, 'A4：有未決問題但已記下使用者決定修（decision）：可以重審')
        gate_setup(lambda r_: (part(r_), r_['deck'].__setitem__('user_ok', '使用者看過後同意保留這個轉折'))); rc, _ = prep_err()
        check(rc == 0, 'A4：有未決問題但使用者同意保留（user_ok）：可以重審')
        gate_setup(lambda r_: None); rc, _ = prep_err()
        check(rc == 0, 'A4：整份層級沒有未決問題：不需要使用者決定，可以重審')
        gate_setup(part); dtxt = '使用者說先修標題再重審'
        r = run('readability_review.py', 'import', deck, f'--out={gdir}', '--deck', f'--decision={dtxt}')
        check(r.returncode == 0 and gate_load()['deck'].get('decision') == dtxt and '仍有' in r.stdout, 'A4：import --deck --decision（不帶 --file）只記下使用者原話')
        rc, _ = prep_err(); nd = gate_load()['deck']
        check(rc == 0 and nd.get('decision') == '' and nd.get('decision_history') == [dtxt] and nd['round'] == base['deck']['round'] + 1, 'A4：記下決定後重審成功；新一輪決定清空、舊決定進歷史、輪數加一')
        gate_setup(part)
        r = run('readability_review.py', 'import', deck, f'--out={gdir}', '--deck', '--decision=好')
        check(r.returncode != 0 and not gate_load()['deck'].get('decision'), 'A4：--decision 少於 6 字（代填的「好」）：被拒、紀錄沒被動')
        r = run('readability_review.py', 'import', deck, f'--out={gdir}', '--deck', '--user-ok=使用者看過後同意保留這個轉折')
        check(r.returncode == 0 and gate_load()['deck'].get('user_ok') == '使用者看過後同意保留這個轉折', 'A4：import --deck --user-ok（不帶 --file）也只記下原話')
        r = run('readability_review.py', 'import', deck, f'--out={gdir}', '--reviewer=A', '--kind=子代理')
        check(r.returncode != 0 and '找不到審稿結果檔' in r.stderr, 'A4：一般匯入沒給 --file：說明要給 --file，不當成只記決定')
        print('3f-2. 一次授權：之後各輪照建議修，不必逐輪問（議題 #35）')
        atxt = '使用者說之後同類的問題都照建議修'; gimp2 = lambda *x: run('readability_review.py', 'import', deck, f'--out={gdir}', '--deck', *x)
        gate_setup(part); r = gimp2('--auto-fix=好'); check(r.returncode != 0 and not gate_load()['deck'].get('auto_fix'), '授權：少於 6 字（代填的「好」）被拒')
        gate_setup(lambda r_: None); r = gimp2(f'--auto-fix={atxt}'); check(r.returncode != 0 and '沒有未決問題' in r.stderr, '授權：沒有未決問題（還沒問過使用者）時不能先記')
        r = run('readability_review.py', 'import', deck, f'--out={gdir}', f'--page={p1}', f'--auto-fix={atxt}'); check(r.returncode != 0 and '只用在整份層級' in r.stderr, '授權：用在逐頁被拒')
        gate_setup(part); r = gimp2(f'--auto-fix={atxt}'); rc, err = prep_err()
        check(r.returncode == 0 and rc == 3 and '沒有使用者的決定' in err, '授權當輪：只有授權、沒有這一輪的決定，仍不能重審')
        def auto_round2(mut=lambda d_: None, off=False):   # 第 1 輪問過並取得授權 → 重審 → 第 2 輪審稿結果由 mut 決定
            gate_setup(part); gimp2(f'--decision={dtxt}', f'--auto-fix={atxt}'); rc_, _ = prep_err(); r_ = gate_load(); d_ = r_['deck']
            assert rc_ == 0 and d_['round'] == base['deck']['round'] + 1, '第 2 輪沒有準備好'
            for k in d_['reviews']: d_['reviews'][k] = copy.deepcopy(base['deck']['reviews'][k]); d_['reviews'][k]['prev'] = [{'id': 'P1', 'status': '已解決'}]
            d_['changed'] = [int(p1)]; mut(d_); json.dump(r_, open(os.path.join(gdir, 'readability_result.json'), 'w', encoding='utf-8'), ensure_ascii=False)
            if off: gimp2('--auto-fix=off')
            return prep_err()
        newjump = lambda d_: d_['reviews']['A'].__setitem__('jumps', [{'page': int(p1), 'desc': '測試：第二輪新提的跳躍'}])
        rc, err = auto_round2(newjump); nd = gate_load()['deck']; ah = nd.get('auto_history') or []
        check(rc == 0 and nd['round'] == base['deck']['round'] + 2 and len(ah) == 1 and '新提的跳躍' in ''.join(ah[0]['items']) and nd['auto_fix']['text'] == atxt and nd['decision_history'] == [dtxt], '授權後：第 2 輪新的未決問題可直接重審，問題記進 auto_history，授權沿用，不冒充使用者的決定')
        def chg(d_): newjump(d_); d_['heads'][str(p1)] = ['改之前的標題']
        rc, _ = auto_round2(chg); ah = gate_load()['deck'].get('auto_history') or []
        check(rc == 0 and [e['page'] for e in ah[0]['edits']] == [int(p1)] and ah[0]['edits'][0]['before'] == ['改之前的標題'] and ah[0]['edits'][0]['after'], '授權後：改過的標題與重點句，前後都記下')
        rc, err = auto_round2(newjump, off=True); check(rc == 3 and '沒有使用者的決定' in err, '使用者收回授權後：第 2 輪的未決問題又要逐題問')
        rc, err = auto_round2(lambda d_: d_['reviews']['A'].__setitem__('prev', [{'id': 'P1', 'status': '未解決'}])); check(rc == 3 and '修過一次仍沒解決' in err, '授權後：上一輪的問題標「未解決」，仍要停下來問')
        def sameb(d_): b = d_['reviews']['A']['bridges'][1]; b['answered'] = '沒有'; d_['prev_bridges'] = [int(b['page'])]
        rc, err = auto_round2(sameb); check(rc == 3 and '過場仍沒有' in err, '授權後：同一個過場第二次沒接住，仍要停下來問')
        def sameq(d_): q = d_['reviews']['A']['questions'][0]; q['answered'] = '沒有'; d_['prev_qno'] = [q['q']]
        rc, err = auto_round2(sameq); check(rc == 3 and '仍找不到答案' in err, '授權後：同一題問與答第二次找不到答案，仍要停下來問')
        auto_round2(newjump); gd = gate_load(); gd['deck']['reviews'] = {k: dict(copy.deepcopy(v), jumps=[{'page': int(p1), 'desc': '測試：想保留的跳躍'}]) for k, v in base['deck']['reviews'].items()}; gd['deck']['changed'] = [int(p1)]
        P_ = rr._verify_deck(gd['deck'], list(gd['deck']['reviews']), gdir); check(any('頁序跳躍' in x for x in P_), '授權後：想保留不修，verify 仍要使用者同意（user_ok）')
        print('3g. 第 2 輪起的整份層級審稿：上一輪問題逐項標記，沒改過的頁上的新意見只算建議（v10.27，B-3）')
        jp1 = [{'page': int(p1), 'desc': '測試：第一輪指出的跳躍'}]
        gate_setup(lambda r_: (part(r_), r_['deck']['reviews']['A'].__setitem__('jumps', jp1), r_['deck'].__setitem__('decision', '使用者說先修標題再重審')))
        rc, _ = prep_err(); d2 = gate_load()['deck']; din = open(os.path.join(gdir, 'readability', 'deck_input.md'), encoding='utf-8').read()
        dpr = open(os.path.join(gdir, 'readability', 'deck_prompt_A.md'), encoding='utf-8').read()
        check(rc == 0 and d2['round'] == base['deck']['round'] + 1 and [x['type'] for x in d2['prev_items']] == ['串讀', '跳躍'] and d2['changed'] == [] and '附、上一輪' in din and 'P2｜跳躍' in din and '"prev"' in dpr,
              f'第 2 輪：上一輪的串讀與跳躍帶進資料（prev_items {[x["id"] + x["type"] for x in d2.get("prev_items", [])]}）、指令要求逐項標記、沒改過的頁 changed＝{d2.get("changed")}')
        bp = d2['bridges'][1][0]
        def d2file(name, prev, jumps=None, story='能懂', bridge1='有'):
            it = {'code': LAST_DECK[0], 'storyline': '測試論證', 'story_ok': story, 'jumps': jumps or [], 'key_message': '測試', 'questions': [{'answered': '有', 'where': '3', 'note': '測試'} for _ in d2['questions']],
                  'bridges': [{'answered': (bridge1 if i == 1 else '有'), 'note': '測試'} for i in range(len(d2['bridges']))], 'prev': prev}
            f_ = os.path.join(tmp, name); open(f_, 'w', encoding='utf-8').write(json.dumps(it, ensure_ascii=False)); return f_
        gimp = lambda rid, f_: run('readability_review.py', 'import', deck, f'--out={gdir}', '--deck', f'--reviewer={rid}', '--kind=子代理', f'--file={f_}')
        r = gimp('A', d2file('g2bad.json', [{'id': 'P1', 'status': '已解決'}])); check(r.returncode == 3 and 'prev 要與上一輪的問題同筆數' in r.stderr, '第 2 輪：prev 筆數不對被拒')
        r = gimp('A', d2file('g2bad2.json', [{'id': 'P1', 'status': '大概解決'}, {'id': 'P2', 'status': '已解決'}])); check(r.returncode == 3 and 'prev' in r.stderr, '第 2 輪：prev 的 status 不是 已解決／未解決 被拒')
        newj = [{'page': int(p0), 'desc': '測試：第二輪才提的跳躍'}]
        r1 = gimp('A', d2file('g2A.json', [{'id': 'P1', 'status': '已解決'}, {'id': 'P2', 'status': '未解決'}], jumps=newj, bridge1='沒有'))
        r2 = gimp('B', d2file('g2B.json', [{'id': 'P1', 'status': '已解決'}, {'id': 'P2', 'status': '已解決'}], story='部分懂'))
        T = rr.deck_triage(gate_load()['deck']); left = rr.deck_unresolved(gate_load()['deck'])
        check(r1.returncode == 0 and r2.returncode == 0 and len(T['prevopen']) == 1 and 'P2' in T['prevopen'][0] and not T['jumps'] and not T['bno'] and not T['storypart'] and len(T['notes']) == 3,
              f'第 2 輪：上一輪 P2 標「未解決」是必修；沒改過的頁上新提的跳躍、過場沒接住、串讀「部分懂」（串讀已標解決）都只算建議（notes {len(T["notes"])} 項）')
        check(len(left) == 1 and 'P2' in left[0], f'第 2 輪：要問使用者的未決問題只剩上一輪未解決的那一項（{len(left)} 項）')
        r = run('readability_review.py', 'verify', deck, f'--out={gdir}')
        check(r.returncode == 3 and '上一輪指出的問題' in r.stdout and '頁序跳躍' not in r.stdout and '過場沒有被下一頁接住' not in r.stdout, '第 2 輪 verify：擋「上一輪的問題仍未解決」，不擋新意見')
        g = gate_load()['deck']
        def tri(**upd): x = copy.deepcopy(g); x.update(upd); return rr.deck_triage(x)
        T = tri(changed=[int(p0)]); check(len(T['jumps']) == 1 and not T['bno'], f'第 2 輪：新跳躍落在上一輪之後改過的第 {p0} 頁：改判必修')
        T = tri(changed=[bp]); check(len(T['bno']) == 1, f'第 2 輪：過場所在的第 {bp} 頁改過：過場沒接住改判必修')
        T = tri(prev_bridges=[bp]); check(len(T['bno']) == 1, '第 2 輪：上一輪就沒接住的過場這一輪仍沒接住：必修')
        x = copy.deepcopy(g); x['reviews']['B']['prev'][0]['status'] = '未解決'; T = rr.deck_triage(x)
        check(T['storypart'] == ['B'] and any('P1' in s_ for s_ in T['prevopen']), '第 2 輪：上一輪的串讀問題被標「未解決」時，串讀「部分懂」仍是必修')
        T = tri(changed=None); check(len(T['jumps']) == 1 and len(T['bno']) == 1 and T['storypart'] == ['B'], '舊紀錄或第 1 輪（changed＝None）：全部照 v10.26 當必修')
        gate_setup(lambda r_: (part(r_), r_['deck'].__setitem__('decision', '使用者說先修標題再重審'))); prep_err(); gd = gate_load(); gd['deck']['decision'] = '使用者說還要再改一次'
        json.dump(gd, open(os.path.join(gdir, 'readability_result.json'), 'w', encoding='utf-8'), ensure_ascii=False); prep_err(); d3 = gate_load()['deck']
        check(d3['round'] == base['deck']['round'] + 2 and d3['changed'] == [] and [x['type'] for x in d3['prev_items']] == ['串讀'], '第 2 輪還沒審就再 prepare：沿用最後一次審過那輪的比較基準與上一輪問題（不重設成全部必修）')
        # v10.10.0：補填指令（整份層級與逐頁的 verdict／fix／planned）
        cp = next(k for k, e in base['pages'].items() if e['kind'] == 'content'); fx = '測試補填：這處的處理說明足夠長'
        imp_ = lambda *x: run('readability_review.py', 'import', deck, f'--out={gdir}', *x)
        gate_setup(lambda r_: r_['deck'].update(verdict='', fix=''))
        r = imp_('--deck', '--verdict=一致', f'--fix={fx}'); dk = gate_load()['deck']
        check(r.returncode == 0 and dk['verdict'] == '一致' and dk['fix'] == fx, '補填：import --deck --verdict --fix（不帶 --file）寫入欄位')
        gate_setup(lambda r_: r_['deck'].update(verdict='', fix=''))
        r = imp_('--deck', '--verdict=大概一致'); check(r.returncode != 0 and not gate_load()['deck']['verdict'], '補填：整份層級 --verdict 不在允許值內：被拒、紀錄沒被動')
        r = imp_('--deck', '--fix=太短'); check(r.returncode != 0 and not gate_load()['deck']['fix'], '補填：整份層級 --fix 少於 10 字：被拒、紀錄沒被動')
        r = imp_('--deck', '--planned=不該出現在整份層級'); check(r.returncode != 0 and '逐頁' in r.stderr, '補填：整份層級帶 --planned：被拒並說明只用在逐頁')
        gate_setup(lambda r_: r_['deck'].update(reviews={k: {} for k in r_['deck']['reviews']}))
        r = imp_('--deck', '--verdict=一致', f'--fix={fx}'); check(r.returncode != 0 and '還沒有任何審稿結果' in r.stderr, '補填：整份層級還沒有審稿結果就補填：被拒')
        gate_setup(part); dtxt2 = '使用者說這個轉折先保留'
        r = imp_('--deck', f'--decision={dtxt2}', '--verdict=一致', f'--fix={fx}'); dk = gate_load()['deck']
        check(r.returncode == 0 and dk.get('decision') == dtxt2 and dk['verdict'] == '一致' and dk['fix'] == fx, '補填：--decision 與 --verdict --fix 同一次給：兩邊都寫入')
        gate_setup(lambda r_: r_['pages'][cp].update(planned='', verdict='', fix=''))
        r = imp_(f'--page={cp}', '--planned=測試規劃結論補填', '--verdict=已修正後一致', f'--fix={fx}'); pe = gate_load()['pages'][cp]
        check(r.returncode == 0 and pe['planned'] == '測試規劃結論補填' and pe['verdict'] == '已修正後一致' and pe['fix'] == fx, '補填：import --page=N 逐頁寫入 planned／verdict／fix')
        UO = '使用者看過後同意這頁先保留'
        gate_setup(lambda r_: rv(r_, cp, 'A').update(understood='部分懂')); r = imp_(f'--page={cp}', '--user-ok=同意'); check(r.returncode != 0 and 'user_ok' not in gate_load()['pages'][cp], '#14：--page --user-ok 少於 6 字被拒')
        r = imp_(f'--page={cp}', f'--user-ok={UO}'); check(r.returncode == 0 and gate_load()['pages'][cp].get('user_ok') == UO, '#14：--page --user-ok 記下使用者原話')
        gate_setup(lambda r_: None); r = imp_(f'--page={cp}', f'--user-ok={UO}'); check(r.returncode != 0 and '部分懂' in r.stderr, '#14：沒有「部分懂」的頁不能記 --user-ok')
        gate_setup(lambda r_: r_['pages'][cp].update(verdict='', fix=''))
        r = imp_(f'--page={cp}', '--verdict=一致'); pe = gate_load()['pages'][cp]
        check(r.returncode == 0 and pe['verdict'] == '一致' and pe['planned'] == base['pages'][cp]['planned'], '補填：只給 --verdict 時只改這個欄位，其他欄位不動')
        r = imp_(f'--page={cp}'); check(r.returncode != 0, '補填：逐頁什麼欄位都沒給：被拒')
        r = imp_(f'--page={cp}', '--fix=短'); check(r.returncode != 0 and gate_load()['pages'][cp]['fix'] == base['pages'][cp]['fix'], '補填：逐頁 --fix 少於 10 字：被拒、紀錄沒被動')
        r = imp_('--page=999', '--verdict=一致'); check(r.returncode != 0 and '沒有第 999 頁' in r.stderr, '補填：不在紀錄裡的頁碼：被拒')
        gate_setup(lambda r_: r_['pages'][cp].update(hash='0' * 16))
        r = imp_(f'--page={cp}', '--verdict=一致'); check(r.returncode != 0 and '被改過' in r.stderr, '補填：簡報在 prepare 之後被改過：被拒並要求重跑 prepare')
        gate_setup(lambda r_: r_['pages'][cp].update(reviews={k: {} for k in r_['pages'][cp]['reviews']}))
        r = imp_(f'--page={cp}', '--verdict=一致'); check(r.returncode != 0 and '還沒有審稿結果' in r.stderr, '補填：該頁還沒有審稿結果就補填：被拒')
        # v10.36：--keep 指令
        gate_setup(lambda r_: rv(r_, cp).update(issues=must)); r = imp_(f'--page={cp}', f'--keep={KEEP}'); check(r.returncode == 0 and gate_load()['pages'][cp]['kept'] == KEEP, 'kept：有視覺問題的頁可用 --keep 記下證據')
        r = imp_(f'--page={cp}', '--keep=審稿者看錯了'); check(r.returncode != 0 and gate_load()['pages'][cp]['kept'] == KEEP, 'kept：--keep 少於 20 字被拒、紀錄沒被動')
        gate_setup(lambda r_: [rv(r_, cp, w).update(issues=[], missing='無', understood='部分懂') for w in r_['pages'][cp]['reviews']]); r = imp_(f'--page={cp}', f'--keep={KEEP}'); check(r.returncode != 0 and '觀眾感受' in r.stderr and 'kept' not in gate_load()['pages'][cp], 'kept：只有「部分懂」、沒有視覺問題或缺漏：被拒')
        r = imp_('--deck', f'--keep={KEEP}'); check(r.returncode != 0 and '由使用者決定' in r.stderr, 'kept：整份層級不能用 --keep')
        # v10.36：觀眾設定沿用
        def aud(pages=None, audience=None):
            ns = argparse.Namespace(deck=deck, out=gdir, audience=audience, pages=pages, reviewers=2, dpi=40, pack=False, questions=None, key=None, spec=None, bridges=None)
            buf = io.StringIO()
            with contextlib.redirect_stdout(buf): rr.prepare(ns)
            return gate_load()['audience'], open(os.path.join(gdir, 'readability', 'prompt_A.md'), encoding='utf-8').read(), open(os.path.join(gdir, 'readability', 'prompt_B.md'), encoding='utf-8').read(), buf.getvalue()
        gate_setup(lambda r_: r_.update(audience='懂資料庫的測試工程師'))
        a_, pa, pb, o_ = aud(pages=str(p0)); check(a_ == '懂資料庫的測試工程師' and a_ in pa and a_ not in pb and '沿用上一次' in o_, '觀眾設定：--pages 重測沒帶 --audience 就沿用上一次（審稿者 B 仍是同行）')
        a_, pa, _, o_ = aud(pages=str(p0), audience='新的測試觀眾'); check(a_ == '新的測試觀眾' and a_ in pa and '不同' in o_, '觀眾設定：重測時改設定會照新的，並提醒其他頁仍是舊設定')
        a_, pa, _, _ = aud(); check(a_ == '新的測試觀眾' and a_ in pa, '觀眾設定：整份重跑也沿用')
        shutil.rmtree(gdir); os.makedirs(gdir); a_, pa, _, _ = aud(); check(a_ == rr.DEFAULT_AUDIENCE, '觀眾設定：沒有舊紀錄時用預設觀眾')
        print('4. 紀錄完整才放行')
        r = run('deliver.py', deck, f'--review={review}', f'--out={deliver}')
        dp = os.path.join(deliver, 'deck.pptx')
        check(r.returncode == 0 and os.path.exists(dp) and os.path.exists(os.path.join(deliver, 'deliver_report.json')), '紀錄完整：deliver 通過並產生檔案')
        status = lambda f: (re.search(r'<cp:contentStatus>(.*?)</cp:contentStatus>', zipfile.ZipFile(f).read('docProps/core.xml').decode('utf-8')) or [None, ''])[1]
        check(status(src) == '未驗收' and status(deck) != '已驗收' and status(dp) == '已驗收', f'建置檔屬性是「未驗收」，交付檔是「已驗收」（建置檔：{status(src)!r}、交付檔：{status(dp)!r}）')
        sc = run('schema_check.py', dp); check(sc.returncode in (0, 4), '交付檔 schema 驗證沒有問題（4＝環境缺 lxml，略過）')
        rep_all = json.load(open(os.path.join(deliver, 'deliver_report.json'), encoding='utf-8')); rep = rep_all['readability']
        check(rep_all.get('file_status') == '已驗收' and rep.get('reviewer_kinds') == {'A': ['子代理'], 'B': ['人工']}, 'deliver_report.json 記錄「已驗收」與每位審稿者的類型')
        check('整份層級審稿' in r.stdout and '串讀 能' in r.stdout and '規劃的核心訊息' in r.stdout and '審稿紀錄摘要' in r.stdout and '審稿者類型' in r.stdout and all(f'第 {p} 頁' in r.stdout for p in pages) and f'第 {vp} 頁（非內容頁' in r.stdout, '通過時印出審稿者類型、每個內容頁與非內容頁的審稿紀錄摘要')
        check('請抽看：第一個內容頁與各章第一頁' in r.stdout and '不代表人看得懂' in r.stdout, 'v10.4.0：交付摘要固定印出請使用者抽看的一行')
        g = subprocess.run([sys.executable, os.path.join(SC, 'gate.py'), dp], capture_output=True, text=True, env={**os.environ, 'PATH': tempfile.mkdtemp()})
        check(g.returncode == 0 and '關卡通過（視覺檢查未執行，文字重疊未驗證）' in g.stdout and '提醒：視覺檢查未能執行' in g.stderr, f'v10.4.0：沒有 soffice 時 gate.py 結論行加註「視覺檢查未執行」、結束碼仍為 0（rc={g.returncode}）')
        g = subprocess.run([sys.executable, os.path.join(SC, 'gate.py'), dp], capture_output=True, text=True)
        check(g.returncode == 0 and g.stdout.strip() == '關卡通過', 'v10.4.0：視覺檢查有跑時結論行維持「關卡通過」')
        i1, i0 = r.stdout.find(f'第 {p1} 頁【需抽查】'), r.stdout.find(f'第 {p0} 頁')
        res = copy.deepcopy(base); res['pages'][p1]['fix'] = '測試：已補強畫面文字'; res['pages'][p1]['verdict'] = '已修正後一致'; save(res)
        r = run('deliver.py', deck, f'--review={review}', f'--out={deliver}')
        i1, i0 = r.stdout.find(f'第 {p1} 頁【需抽查】'), r.stdout.find(f'第 {p0} 頁')
        check(r.returncode == 0 and i1 >= 0 and '測試：已補強畫面文字' in r.stdout and i1 < i0, '有 fix 的頁標「需抽查」、顯示 fix，並排在前面')
        rep = json.load(open(os.path.join(deliver, 'deliver_report.json'), encoding='utf-8'))['readability']
        check(len(rep.get('pages', [])) == nslides and any(x['check'] and x['fix'] for x in rep['pages']), 'deliver_report.json 也有逐頁摘要（含非內容頁）')
        html = [f for f in os.listdir(deliver) if f.endswith('.html')]
        check(bool(html) and '審稿驗收：通過' in open(os.path.join(deliver, html[0]), encoding='utf-8').read(), 'HTML 預覽有「審稿驗收：通過」狀態標籤')
        # v10.36：保留原內容的頁要在交付摘要單獨列出（審稿者意見＋完整證據）
        rk = copy.deepcopy(base); sync(rk, p1, 'A', issues=must); rk['pages'][p1]['kept'] = KEEP; save(rk)
        r = run('deliver.py', deck, f'--review={review}', f'--out={deliver}')
        check(r.returncode == 0 and '查證後保留原內容' in r.stdout and KEEP in r.stdout and '兩張卡片重疊' in r.stdout and f'第 {p1} 頁【需抽查】' in r.stdout, 'kept：交付摘要單獨列出審稿者意見與證據，並標「需抽查」')
        check(any(x.get('kept') == KEEP for x in json.load(open(os.path.join(deliver, 'deliver_report.json'), encoding='utf-8'))['readability']['pages']), 'kept：deliver_report.json 也有記錄')
        restore_raw(); save(res); run('deliver.py', deck, f'--review={review}', f'--out={deliver}')
        # 審稿後改畫面 → 過期；deliver 要失敗並清掉舊檔
        prs = Presentation(deck); done = False
        for sh in review_copy.walk(prs.slides[int(p0) - 1].shapes):
            if sh.name != NL and getattr(sh, 'has_text_frame', False) and sh.text_frame.paragraphs and sh.text_frame.paragraphs[0].runs and sh.text_frame.text.strip():
                sh.text_frame.paragraphs[0].runs[0].text += '改'; done = True; break
        prs.save(deck)
        check(done, f'已改動第 {p0} 頁的畫面文字')
        r = vrf()
        check(r.returncode == 3 and '過期' in r.stdout, '審稿後改過畫面：verify 失敗並說明紀錄已過期')
        r = run('deliver.py', deck, f'--review={review}', f'--out={deliver}')
        check(r.returncode == 3 and not os.path.exists(dp), '紀錄過期：deliver 失敗並移除舊的交付檔')
        print('5. prepare --pages 只重置指定頁、換新驗證碼')
        old_sha = load()['pages'][p0]['code_sha']
        rc, codes2 = prep(deck, review, pages=p0)
        res2 = load()
        check(rc == 0 and list(codes2) == [int(p0)] and res2['pages'][p0]['verdict'] == '' and res2['pages'][p0]['planned'] == '測試規劃結論' and res2['pages'][p0]['code_sha'] != old_sha, f'第 {p0} 頁 reviews 與 verdict 清空、planned 保留、換了新驗證碼')
        check(all(res2['pages'][p]['verdict'] in ('一致', '已修正後一致') for p in pages if p != p0) and len(res2['pages']) == nslides, '其他頁紀錄保留（含非內容頁）')
        old_codes = dict(codes); old_codes[int(p0)] = codes[int(p0)]
        fo = reviewer_file(res2, old_codes, 'A', os.path.join(tmp, 'Aold.json')); r = imp('A', '子代理', fo)
        check(r.returncode == 3 and '驗證碼不符' in r.stderr, '重測後舊的驗證碼不能再用')
        fa = reviewer_file(res2, codes2, 'A', os.path.join(tmp, 'A3.json')); fb = reviewer_file(res2, codes2, 'B', os.path.join(tmp, 'B3.json'))
        check(imp('A', '子代理', fa).returncode == 0 and imp('B', '人工', fb).returncode == 0, f'重測第 {p0} 頁：用新驗證碼匯入兩位審稿者的結果')
        if LAST_DECK:   # 第 p0 頁改的是標題或重點句：整份層級審稿跟著過期，要重審（核心訊息與預期的問與答沿用，不必再傳）
            check(load()['deck']['key'] == KEY and load()['deck']['questions'] == QS and not load()['deck']['reviews']['A'], '整份層級：標題改了、重測後審稿清空；核心訊息與預期的問與答沿用上次')
            check(dimp('A', '子代理', deck_file(os.path.join(tmp, 'dA2.json'))).returncode == 0 and dimp('B', '人工', deck_file(os.path.join(tmp, 'dB2.json')), '--verdict=已修正後一致', '--fix=測試：標題改後重審').returncode == 0, '整份層級：用新驗證碼重審兩位審稿者')
        res2 = load(); res2['pages'][p0]['verdict'] = '已修正後一致'; res2['pages'][p0]['fix'] = '測試：重測後補強畫面'; save(res2)
        r = vrf(); check(r.returncode == 0, '重測後補完對照：verify 通過（改畫面 → 重測 → 通過的完整流程）')
        rc, codes3 = prep(deck, review, pages=vp); res3 = load()
        check(rc == 0 and list(codes3) == [int(vp)] and not res3['pages'][vp]['reviews']['A'].get('kind') and res3['pages'][p0]['verdict'] == '已修正後一致', f'--pages 指定非內容頁（第 {vp} 頁）：只重置那一頁')
        check(not LAST_DECK and load()['deck']['reviews']['A'].get('kind') and load()['deck']['reviews']['B'].get('kind'), '只重測非內容頁、標題與重點句沒變：整份層級審稿保留，不重審')
        print('6. 畫面與備忘稿有 30 字以上相同片段時，prepare 要中止')
        S30 = '零一二三四五六七八九十甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申'   # 剛好 30 字，從備忘稿第 7 個字開始（不是 10 的倍數）

        def leak_deck(common, tag):
            prs = Presentation(src); done = False
            for sl in prs.slides:
                if not [sh for sh in review_copy.walk(sl.shapes) if sh.name == NL] or not review_copy._notes_text(sl).strip(): continue
                for sh in review_copy.walk(sl.shapes):
                    if sh.name != NL and getattr(sh, 'has_text_frame', False) and sh.text_frame.paragraphs and sh.text_frame.paragraphs[0].runs and sh.text_frame.text.strip():
                        runs = sh.text_frame.paragraphs[0].runs; runs[0].text = common
                        for r_ in runs[1:]: r_.text = ''
                        sl.notes_slide.notes_text_frame.text = '備忘稿前綴文字' + S30 + '，後面還有一些說明文字。'; done = True; break
                if done: break
            f = os.path.join(tmp, f'leak_{tag}.pptx'); prs.save(f); return f
        r = run('readability_review.py', 'prepare', leak_deck(S30, '30'), f'--out={tmp}/lk30')
        check(r.returncode == 3 and '完全相同' in r.stderr and S30 in r.stderr, '相同片段剛好 30 字（備忘稿中第 7 字開始）：prepare 中止並指出片段')
        check(not os.path.exists(f'{tmp}/lk30/readability'), '中止時沒有產生審稿資料')
        r = run('readability_review.py', 'prepare', leak_deck(S30[:29], '29'), f'--out={tmp}/lk29')
        check(r.returncode == 0, '相同片段只有 29 字：不誤報，prepare 成功')
        print('7. 沒有豁免；偽造紀錄過不了')
        shutil.rmtree(deliver, ignore_errors=True)
        r = run('deliver.py', deck, '--waive=沒有子代理可用', f'--out={deliver}')
        check(r.returncode == 2 and not os.path.exists(os.path.join(deliver, 'deck.pptx')), '沒有豁免參數：deliver --waive 被參數解析拒絕（結束碼 2）且不產生檔案')
        fdir = os.path.join(tmp, 'forge'); rc, fcodes = prep(deck, fdir, reviewers=1); fp = os.path.join(fdir, 'readability_result.json')
        fres = json.load(open(fp, encoding='utf-8'))
        for e in fres['pages'].values():   # 模擬主代理繞過 import，直接把紀錄填滿並自稱「子代理」
            e['reviews']['A'].update(kind='子代理', code='ZZZZZ', issues=[])
            if e['kind'] == 'content': e['reviews']['A'].update(conclusion='偽造結論', understood='能懂', unclear_terms=[], missing=''); e.update(planned='x', verdict='一致')
        json.dump(fres, open(fp, 'w', encoding='utf-8'), ensure_ascii=False)
        r = run('readability_review.py', 'verify', deck, f'--out={fdir}')
        check(r.returncode == 3 and '驗證碼不符' in r.stdout and '原始檔' in r.stdout, '手動偽造紀錄（沒有驗證碼、沒有原始檔）：verify 失敗')
        r = run('deliver.py', deck, f'--review={fdir}', f'--out={deliver}')
        check(r.returncode == 3 and not os.path.exists(os.path.join(deliver, 'deck.pptx')), '偽造紀錄：deliver 失敗且沒有交付檔')
        print('8. 原文比對審稿（v10.25，D）與交付時的規劃差異表（v10.25，B）')
        d8 = os.path.join(tmp, 's8'); os.makedirs(d8); deck8 = os.path.join(d8, 'deck.pptx'); shutil.copy2(src, deck8); rev8 = os.path.join(d8, 'deck_review'); del8 = os.path.join(d8, 'deliver')
        srcf = os.path.join(d8, 'source.md'); open(srcf, 'w', encoding='utf-8').write('原文測試段落：主持人說規格檔讓品質一致。受訪者說他大概記得是九個人。')
        sp8 = json.load(open(SPEC, encoding='utf-8')); sp8['meta']['source'] = 'source.md'; spec8 = os.path.join(d8, 'spec.json'); json.dump(sp8, open(spec8, 'w', encoding='utf-8'), ensure_ascii=False)
        SRC8 = []
        def prep8(pages=None, source_only=False, pack=False):
            ns = argparse.Namespace(deck=deck8, out=rev8, audience=None, pages=pages, reviewers=1, dpi=60, pack=pack, questions=None, key=None, spec=spec8, bridges=None, source=None, source_only=source_only)
            c = {}; LAST_DECK.clear(); SRC8.clear()
            try: rr.prepare(ns, codes_out=c, deck_code_out=LAST_DECK, source_code_out=SRC8); return 0, c
            except SystemExit as e: return e.code or 0, c
        rc8, c8 = prep8(); rd8 = os.path.join(rev8, 'readability'); rp8 = os.path.join(rev8, 'readability_result.json')
        si = open(os.path.join(rd8, 'source_input.md'), encoding='utf-8').read() if os.path.exists(os.path.join(rd8, 'source_input.md')) else ''
        r8 = json.load(open(rp8, encoding='utf-8'))
        check(rc8 == 0 and len(SRC8) == 1 and '原文測試段落' in si and '三、各頁講者備忘稿' in si and SRC8[0] in si and SRC8[0] not in open(rp8, encoding='utf-8').read() and os.path.exists(os.path.join(rd8, 'source_prompt.md')) and isinstance(r8.get('source'), dict),
              '規格檔有 meta.source：prepare 產生原文比對資料（含原文、備忘稿、驗證碼）與指令，紀錄只存驗證碼雜湊')
        fA8 = reviewer_file(r8, c8, 'A', os.path.join(d8, 'A.json')); run('readability_review.py', 'import', deck8, f'--out={rev8}', '--reviewer=A', '--kind=子代理', f'--file={fA8}')
        dj = {'code': LAST_DECK[0], 'storyline': '測試論證', 'story_ok': '能懂', 'jumps': [], 'key_message': '測試', 'questions': [], 'bridges': [{'answered': '有', 'note': '測試'} for _ in r8['deck'].get('bridges', [])]}
        open(os.path.join(d8, 'd.json'), 'w', encoding='utf-8').write(json.dumps(dj, ensure_ascii=False))
        run('readability_review.py', 'import', deck8, f'--out={rev8}', '--deck', '--reviewer=A', '--kind=子代理', f'--file={os.path.join(d8, "d.json")}')
        r8 = json.load(open(rp8, encoding='utf-8'))
        for e in r8['pages'].values():
            if e['kind'] == 'content': e['planned'] = '測試規劃結論'; e['verdict'] = '一致'
        json.dump(r8, open(rp8, 'w', encoding='utf-8'), ensure_ascii=False)
        v8 = lambda: run('readability_review.py', 'verify', deck8, f'--out={rev8}')
        r = v8(); check(r.returncode == 3 and '原文比對還沒有結果' in r.stdout, '逐頁與整份層級都完整、原文比對沒做：verify 失敗')
        def sfile(name, code=None, issues=None, core=None):
            it = {'code': code or SRC8[0], 'core': core if core is not None else [{'claim': '規格檔讓品質一致', 'where': '3'}, {'claim': '團隊約九人', 'where': ''}, {'claim': '關卡擋下問題', 'where': '7'}],
                  'issues': issues if issues is not None else [{'page': 3, 'where': '畫面', 'type': '歸屬', 'text': '測試句', 'source': '主持人說', 'note': '測試'}]}
            p_ = os.path.join(d8, name); open(p_, 'w', encoding='utf-8').write(json.dumps(it, ensure_ascii=False)); return p_
        simp = lambda *x: run('readability_review.py', 'import', deck8, f'--out={rev8}', '--source', *x)
        r = simp('--reviewer=A', '--kind=子代理', f'--file={sfile("sb.json", code="AAAAA")}'); check(r.returncode == 3 and '驗證碼不符' in r.stderr, '原文比對：驗證碼不符被拒')
        r = simp('--reviewer=A', '--kind=主代理', f'--file={sfile("sm.json")}'); check(r.returncode == 2 and '主代理' in r.stderr, '原文比對：主代理自審被拒')
        r = simp('--reviewer=A', '--kind=子代理', f'--file={sfile("st.json", issues=[{"page": 3, "type": "語氣", "text": "x"}])}'); check(r.returncode == 3 and 'type' in r.stderr, '原文比對：type 不在 歸屬／確定度／不符 被拒')
        r = simp('--reviewer=A', '--kind=子代理', f'--file={sfile("sc.json", core=[{"claim": "只有一項", "where": ""}])}'); check(r.returncode == 3 and 'core' in r.stderr, '原文比對：core 少於 3 項被拒')
        r = simp('--reviewer=A', '--kind=子代理', f'--file={sfile("sw.json", core=[{"claim": "甲", "where": "3、7"}, {"claim": "乙", "where": "4, 5"}, {"claim": "丙", "where": ""}])}')
        cw = [c['where'] for c in json.load(open(rp8, encoding='utf-8'))['source']['reviews']['A'].get('core', [])]
        check(r.returncode == 0 and cw == ['3,7', '4,5', ''], f'原文比對（v10.27）：core 的 where 可寫多個頁碼（頓號、逗號），紀錄統一成「3,7」（{cw}）')
        r = simp('--reviewer=A', '--kind=子代理', f'--file={sfile("sx.json", core=[{"claim": "甲", "where": "第3頁"}, {"claim": "乙", "where": ""}, {"claim": "丙", "where": ""}])}')
        check(r.returncode == 3 and 'where' in r.stderr, '原文比對：where 寫成頁碼以外的文字（「第3頁」）仍被拒')
        r = simp('--reviewer=A', '--kind=子代理', f'--file={sfile("s.json")}'); check(r.returncode == 0 and '問題 1 項' in r.stdout and '畫面上沒有 1 項' in r.stdout, '原文比對：合格結果匯入成功並摘要問題數與畫面上沒有的核心主張')
        r = v8(); check(r.returncode == 3 and '原文比對有 2 項問題沒有處理' in r.stdout, '原文比對有問題（1 項歸屬＋1 項核心主張不在畫面）而沒處理：verify 失敗')
        r = simp('--fix=短'); check(r.returncode == 2 and '--fix' in r.stderr, '原文比對：--fix 少於 10 字被拒')
        r = simp('--user-ok=好'); check(r.returncode == 2 and '--user-ok' in r.stderr, '原文比對：--user-ok 不是原話（少於 6 字）被拒')
        r = simp('--fix=測試：第三頁歸屬已確認是主持人說的並改寫'); check(r.returncode == 0, '原文比對：補記處理說明成功')
        r = v8(); check(r.returncode == 0, '原文比對有處理說明：verify 通過')
        r8 = json.load(open(rp8, encoding='utf-8')); keep = copy.deepcopy(r8)
        r8['source']['reviews']['A']['issues'] = []; json.dump(r8, open(rp8, 'w', encoding='utf-8'), ensure_ascii=False)
        r = v8(); check(r.returncode == 3 and '原文比對的驗收紀錄與審稿原始檔不一致' in r.stdout, '原文比對紀錄被手改（拿掉問題）：verify 失敗')
        json.dump(keep, open(rp8, 'w', encoding='utf-8'), ensure_ascii=False)
        r = run('deliver.py', deck8, f'--spec={spec8}', f'--review={rev8}', f'--out={del8}')
        rep8 = json.load(open(os.path.join(del8, 'deliver_report.json'), encoding='utf-8')) if os.path.exists(os.path.join(del8, 'deliver_report.json')) else {}
        check(r.returncode == 0 and '與已確認規劃的差異' in r.stdout and '原文比對（原文：source.md' in r.stdout and '歸屬 1' in r.stdout and '核心主張沒出現在畫面上' in r.stdout
              and rep8.get('plan_diff', {}).get('status') == 'compared' and rep8.get('source_check', {}).get('status') == 'done', 'deliver --spec：列出規劃差異與原文比對摘要，並寫進 deliver_report.json')
        sp8b = copy.deepcopy(sp8); cs = [i for i, x in enumerate(sp8b['slides']) if x.get('layout') != 'section']; sp8b['slides'][cs[2]]['illus'] = {'svg': 'x.svg', 'alt': 'x'}; del sp8b['slides'][cs[-1]]
        spec8b = os.path.join(d8, 'spec_b.json'); json.dump(sp8b, open(spec8b, 'w', encoding='utf-8'), ensure_ascii=False)
        pdj = json.loads(subprocess.run(['node', os.path.join(ROOT, 'make.js'), spec8b, '--plan-diff'], capture_output=True, text=True).stdout.strip().splitlines()[-1])
        check(any('內容頁數：規劃 8 頁 → 現在 7 頁' in x for x in pdj['lines']) and any('插圖 新加的' in x for x in pdj['lines']) and any('不見了' in x for x in pdj['lines']), f'--plan-diff 列出頁數、刪頁與插圖的差異（{len(pdj["lines"])} 項）')
        r = run('deliver.py', deck8, f'--spec={spec8b}', f'--review={rev8}', f'--out={del8}')
        check(r.returncode == 3 and '對不上' in r.stdout and not os.path.exists(os.path.join(del8, 'deck.pptx')), 'deliver --spec 的規格檔內容頁數與簡報不同：不交付並移除舊檔')
        r = run('deliver.py', deck8, f'--review={rev8}', f'--out={del8}')
        check(r.returncode == 0 and '沒有給 --spec' in r.stdout, 'deliver 沒給 --spec：照常交付，摘要註明沒比對規劃差異')
        open(srcf, 'a', encoding='utf-8').write('補一句。')
        r = v8(); check(r.returncode == 3 and '原文比對已過期' in r.stdout, '原文檔在審稿後被改：verify 失敗（過期）')
        # v10.27：prepare --source-only 只重產原文比對，逐頁與整份層級的紀錄、驗證碼不動
        from pptx import Presentation as _P
        pr = _P(deck8); ci = [i for i, sl in enumerate(pr.slides) if sl.slide_layout.name == 'CONTENT'][0]
        tf = pr.slides[ci].notes_slide.notes_text_frame; tf.text = tf.text + '補一句只在備忘稿的話。'; pr.save(deck8)
        before = json.load(open(rp8, encoding='utf-8'))
        r = v8(); check(r.returncode == 3 and '原文比對已過期' in r.stdout and '--source-only' in r.stdout and '紀錄已過期' not in r.stdout, '只改備忘稿：verify 只擋原文比對過期（頁面紀錄沒過期），並提示 --source-only')
        rc, _ = prep8(pages='3', source_only=True); check(rc == 2, '--source-only 與 --pages 併用被拒')
        rc, _ = prep8(source_only=True, pack=True); after = json.load(open(rp8, encoding='utf-8'))
        check(rc == 0 and len(SRC8) == 1 and after['pages'] == before['pages'] and after['deck'] == before['deck'] and after['source']['round'] == before['source']['round'] + 1
              and SRC8[0] in open(os.path.join(rd8, 'source_input.md'), encoding='utf-8').read() and '補一句只在備忘稿的話' in open(os.path.join(rd8, 'source_input.md'), encoding='utf-8').read(),
              'prepare --source-only：原文比對換新驗證碼、含新備忘稿，逐頁與整份層級紀錄完全不變')
        zp = os.path.join(rev8, 'review_packet_source.zip'); zn = zipfile.ZipFile(zp) if os.path.exists(zp) else None
        zt = {n: zn.read(n).decode('utf-8') for n in zn.namelist()} if zn else {}
        check(set(zt) == {'README.md', 'source_input.md', 'source_prompt.md'} and SRC8[0] in zt['source_input.md'] and rev8 not in zt['source_prompt.md'] and '另一位審稿者' in zt['README.md'], '#3：原文比對有自己的待審包，路徑是相對的，並說明要交給另一位審稿者')
        r = simp('--reviewer=A', '--kind=子代理', f'--file={sfile("s2.json", issues=[])}'); r2 = v8()
        check(r.returncode == 0 and r2.returncode == 3 and '原文比對有 1 項問題沒有處理' in r2.stdout, '--source-only 後重審原文比對：匯入成功，verify 只剩這一輪的原文比對問題')
        r = simp('--fix=測試：團隊人數只在備忘稿說明，已確認可接受'); r2 = v8(); check(r2.returncode == 0, f'--source-only 重審並補記處理說明後 verify 通過（{r2.stdout.strip()[-120:]}）')
        rc, _ = prep8(source_only=True); check(rc in (0, None) and len(SRC8) == 0 and json.load(open(rp8, encoding='utf-8'))['source']['round'] == after['source']['round'], '--source-only 在原文比對沒過期時不重產、紀錄不變')
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    if fails:
        print(f'\n{len(fails)} 項未通過'); sys.exit(1)
    print('\n審稿驗收測試全部通過')


if __name__ == '__main__':
    if len(sys.argv) < 2: sys.exit(__doc__)
    main()

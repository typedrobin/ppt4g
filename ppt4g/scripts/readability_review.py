#!/usr/bin/env python3
"""審稿驗收工具（視覺檢查＋脫稿可讀，合併成一位審稿者一次看完）：只讓審稿者看到觀眾看得到的東西（畫面圖片＋畫面文字），看不到講者備忘稿。
用法：
  python3 scripts/readability_review.py prepare deck.pptx [--out=DIR] [--audience=觀眾設定] [--reviewers=1|2] [--pages=3,5] [--dpi=80] [--pack] [--questions=檔案或「題1|題2」] [--key=核心訊息] [--spec=規格檔｜--bridges=檔案] [--source=原文檔（.md／.txt，逗號分隔；或用規格檔的 meta.source）] [--source-only]
  python3 scripts/readability_review.py import  deck.pptx --reviewer=A --kind=子代理|人工 --file=審稿者回傳的JSON [--out=DIR]
  python3 scripts/readability_review.py import  deck.pptx --deck --reviewer=A --kind=子代理|人工 [--user-ok=使用者同意保留的原話] --file=整份層級的JSON物件 [--verdict=一致|已修正後一致] [--fix=說明]
  python3 scripts/readability_review.py import  deck.pptx --deck --decision=使用者決定修的原話   （或 --user-ok=使用者決定保留的原話；不帶 --file，只記下決定；整份層級有未決問題時，沒記這個就不能重審）
  python3 scripts/readability_review.py import  deck.pptx --deck --decision=… --auto-fix=使用者授權的原話   （使用者同意「之後同類的問題照建議修，交付時一次告訴他」；從下一輪起不必逐輪記 --decision。使用者收回時 --auto-fix=off）
  python3 scripts/readability_review.py import  deck.pptx --deck --verdict=一致|已修正後一致 --fix=說明   （不帶 --file，只補填整份層級的對照結果與修正說明；該層級要已有審稿結果）
  python3 scripts/readability_review.py import  deck.pptx --page=N [--planned=規劃結論] [--verdict=一致|已修正後一致] [--fix=說明]   （逐頁補填；該頁要已有審稿結果、簡報沒被改過）
  python3 scripts/readability_review.py import  deck.pptx --page=N --user-ok=使用者同意保留的原話   （審了兩輪仍「部分懂」的頁：集中問使用者一次，同意保留才能記；沒記就不能交付）
  python3 scripts/readability_review.py import  deck.pptx --source --reviewer=A --kind=子代理|人工 --file=原文比對的JSON物件 [--fix=說明] [--user-ok=使用者原話]   （v10.25：原文比對；不帶 --file 時只補記 --fix／--user-ok）
  python3 scripts/readability_review.py verify  deck.pptx [--out=DIR]
DIR 預設是 <簡報名>_review。審稿與驗收一律不能跳過：沒有獨立審稿者（子代理或人工）就沒有交付檔，主代理自己審不算。
prepare：由審稿用複本（review_copy.py）逐頁抽出畫面文字、渲染頁面圖，每頁圖片底下加一條「驗證碼」條帶（審稿者要把碼抄進結果，證明真的看過圖），
         產生審稿指令與驗收紀錄 readability_result.json。內容頁（版面 CONTENT）做視覺檢查＋脫稿可讀；封面、章節、結尾等非內容頁只做視覺檢查，也都要有紀錄。
         審稿者看的資料都放在 DIR/readability/（input.md、pNN.jpg、prompt*.md）；紀錄放在上一層，審稿者不必也不該去讀。
         抽完會檢查畫面文字裡有沒有 30 字以上與備忘稿完全相同的片段，有就中止（代表備忘稿可能外洩，或畫面照念備忘稿）。
         --pages 只重測指定頁（內容頁或非內容頁皆可；那幾頁的 reviews 與 verdict 會清空、換新驗證碼，planned 保留）。
         --source-only（v10.27）只重產原文比對資料，逐頁與整份層級的審稿、驗證碼都不動；用在只改了備忘稿、原文比對過期時（不能與 --pages 併用）。--reviewers=2 加第二位審稿者（同行視角）。
         --dpi 預設 80（16:9 頁面約 1600×900 px；細小的文字溢出與元件邊界在 60 dpi 容易看不清，再高則多數看圖模型會自動縮小，沒有幫助）。
         --pack 另外產生 DIR/review_packet.zip（自成一包：input.md、圖片、指令、說明；不含驗收紀錄與備忘稿），沒有子代理可用時交給使用者轉給別的審稿者。有原文比對時另外產生 DIR/review_packet_source.zip（含原文與備忘稿，要交給另一位審稿者）。
import：把審稿者回傳的 JSON 匯入驗收紀錄（逐頁核對驗證碼、頁面沒被改過），並把原始檔存進 DIR/readability_raw/。--kind 只收「子代理」或「人工」。
verify：檢查紀錄是否完整：每一頁（含非內容頁）都有紀錄、每位審稿者都有結果、類型（kind）是子代理或人工、驗證碼正確、原始檔在且沒被改；
        內容頁另需 planned 與 verdict（一致）、沒有「不懂」、判「部分懂」或有看不懂的詞的頁都有修正說明（fix）；視覺必修問題都有 fix；
        紀錄沒有過期（審稿後畫面文字、圖形位置、顏色、字型、字級、粗細、填色等被改過的頁要重測）；紀錄各欄位與審稿原始檔逐頁一致（不能只改紀錄、不動原始檔）。
整份層級第 2 輪起（v10.27）：上一輪的必修問題附在 deck_input.md 最後由審稿者逐項標記（prev）；沒改過的頁上新提出的意見只算建議，不擋（見 deck_triage）。
結束碼：verify 未通過 3、prepare 發現備忘稿外洩 3、import 有頁被拒 3；其他錯誤 2；通過 0。內容頁＝版面名稱為 CONTENT 的頁。
限制：腳本無法確認審稿者真的獨立（kind 是自己填的），驗證碼只證明「有人看過這份渲染圖」；用意是讓跳過審稿變成一個要刻意偽造、留得下痕跡的動作。"""
import argparse, hashlib, hmac, json, os, re, secrets, shutil, sys, tempfile, zipfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import review_copy
from review_copy import walk
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE, PP_PLACEHOLDER

DEFAULT_AUDIENCE = '沒有這個領域背景的一般同事'
PEER_AUDIENCE = '熟悉這個領域、但沒有參與製作這份簡報的同行（特別留意論點跳躍、因果說不通、數字或結論下得太滿）'
UNDERSTOOD = ('能懂', '部分懂', '不懂')
VERDICTS = ('一致', '已修正後一致')
KEEP_MIN = 20   # v10.36：查證後保留（kept）的證據至少 20 個字（不含空白）
FIX_MIN = 10   # v10.2.0（C2）：每頁修正說明（fix）至少 10 個字（不含空白）
TERM_PAGES = 2   # v10.15：審稿者標過的詞出現在這麼多個內容頁以上，才要求進 meta.deckTerms 清單
KINDS = ('子代理', '人工')   # 審稿者類型；主代理自己審不在其中
RECORD_VERSION = 4   # v9.29：頁面指紋加入樣式（顏色、字型等）、verify 與原始檔交叉比對；v9.33：加整份層級審稿（deck 欄）；舊紀錄沒有這些保證，要重新 prepare
ANSWERED = ('有', '部分', '沒有')
PREV_STATUS = ('已解決', '未解決')   # v10.27（B-3）：第 2 輪起，審稿者對上一輪問題的逐項標記   # 整份層級審稿：預期的問與答在畫面上找不找得到答案
HEAD_Y = 3.9   # 吋；y 在這以上的文字＝標題與重點句（內容區從 3.95 開始）
# 頁面指紋裡的「樣式特徵」：顏色（含透明度）、字型、字級、粗斜底線、填色種類與漸層停駐點、線條粗細與虛線、陰影／光暈、旋轉翻轉、形狀種類；不含名稱、編號、語言標記。
# 實測（v9.29）：7 個範例檔共 120 頁各建兩次，指紋完全相同，所以重建不會誤判過期；只改文字色、字級、粗體、字型或方塊填色時，樣式特徵都會變
STYLE_RE = re.compile(r'(?:srgbClr|schemeClr|prstClr|sysClr) val="[^"]+"|alpha val="\d+"|typeface="[^"]*"|\bsz="\d+"|\b[biu]="[^"]+"|<a:ln w="\d+"|prstDash val="\w+"|<a:(?:solidFill|gradFill|noFill|pattFill)\b|<a:gs pos="\d+"|<a:lin ang="\d+"|<a:(?:outerShdw|glow|softEdge)\b|\brot="-?\d+"|\bflip[HV]="1"|prst="\w+"')
LEAK_WINDOW = 30   # 畫面文字與備忘稿有連續幾個字完全相同就視為外洩
CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'   # 去掉容易看錯的 I、O、0、1
CODE_LEN = 5
KDF_ROUNDS = 50000   # 紀錄裡只存驗證碼的雜湊；加慢一點，讓人無法從紀錄反推


def die(msg, code=2):
    print(msg, file=sys.stderr); sys.exit(code)


def empty_review(kind='content'):
    if kind == 'visual': return {'issues': []}
    return {'conclusion': '', 'understood': '', 'unclear_terms': [], 'missing': '', 'issues': []}


def _in(v):
    return round((v or 0) / 914400, 2)


def _fmt(v):
    return '' if v is None else (f'{v:g}' if isinstance(v, (int, float)) else str(v))


def _chart_text(ch):
    parts = []
    try:
        if ch.has_title and ch.chart_title.has_text_frame: parts.append(ch.chart_title.text_frame.text.strip())
    except Exception: pass
    try:
        for pl in ch.plots:
            parts.append('類別：' + '、'.join(str(c) for c in pl.categories))
            try: shown = bool(pl.has_data_labels and pl.data_labels.show_value)   # 沒有數據標籤、或標籤不顯示數值時，數值不會畫在圖上，觀眾看不到
            except Exception: shown = True   # 讀不出來就不亂標
            for s in pl.series: parts.append(f'{s.name}：' + '、'.join(_fmt(v) for v in s.values) + ('' if shown else '（圖上沒有標示這些數值，觀眾看不到）'))
    except Exception: pass
    return '\n'.join(x for x in parts if x)


def collect(prs, all_pages=False):
    """頁碼 → {'text': [畫面文字…（由上到下、由左到右）], 'hash': 該頁畫面文字與圖形位置的雜湊, 'kind': 'content'（版面 CONTENT）或 'visual'（封面、章節、結尾等）}。
    all_pages=False 只收內容頁；True 連非內容頁一起收。
    一律略過備忘稿小字與頁碼；雜湊含每個圖形的位置與大小、文字、表格、圖表資料、圖片內容，以及樣式（顏色、字型、字級、粗細、填色、線條、陰影等，見 STYLE_RE；圖表含圖表檔裡的顏色），所以版面或樣式被改過也會讓紀錄過期。"""
    out = {}
    for i, sl in enumerate(prs.slides, 1):
        is_content = sl.slide_layout.name == 'CONTENT'
        if not is_content and not all_pages: continue
        items, sig = [], []
        for sh in walk(sl.shapes):
            if sh.name == review_copy.NOTES_LINE: continue
            try: stype = sh.shape_type
            except NotImplementedError: stype = None
            if stype == MSO_SHAPE_TYPE.GROUP: continue
            try: is_num = sh.is_placeholder and sh.placeholder_format.type == PP_PLACEHOLDER.SLIDE_NUMBER
            except Exception: is_num = False
            if is_num: continue
            l, t, w, h = (_in(getattr(sh, a, 0)) for a in ('left', 'top', 'width', 'height'))
            kind, txt = 'shape', ''
            if getattr(sh, 'has_table', False) and sh.has_table:
                kind = 'table'; txt = '\n'.join(' | '.join(c.text.strip() for c in r.cells) for r in sh.table.rows)
            elif getattr(sh, 'has_chart', False) and sh.has_chart:
                kind = 'chart'; txt = _chart_text(sh.chart)
            elif stype == MSO_SHAPE_TYPE.PICTURE:
                kind = 'pic'
                try: txt = sh.image.sha1
                except Exception: txt = ''
            elif getattr(sh, 'has_text_frame', False):
                txt = sh.text_frame.text.strip()
            style = STYLE_RE.findall(sh._element.xml)
            if kind == 'chart':
                try: style += STYLE_RE.findall(sh.chart.part.blob.decode('utf-8', 'ignore'))
                except Exception: pass
            sig.append([kind, l, t, w, h, txt, style])
            if kind != 'pic' and txt: items.append((t, l, txt))
        sig.sort(key=lambda x: (x[2], x[1], x[0], x[5]))
        digest = hashlib.sha1(json.dumps(sig, ensure_ascii=False).encode('utf-8')).hexdigest()[:16]
        items.sort(key=lambda x: (int(x[0] / 0.6), x[1], x[2]))   # 同一橫帶（0.6 吋）內由左到右
        out[i] = {'text': [x[2] for x in items], 'head': [x[2] for x in items if x[0] < HEAD_Y], 'hash': digest, 'kind': 'content' if is_content else 'visual'}
    return out


def _norm(s):
    return re.sub(r'\s', '', s or '')


def find_leaks(deck_prs, info):
    """畫面文字裡有 LEAK_WINDOW 字以上與備忘稿完全相同的片段 → [(頁碼, 片段)]。"""
    leaks = []
    for i, sl in enumerate(deck_prs.slides, 1):
        if i not in info: continue
        notes = _norm(review_copy._notes_text(sl)); screen = _norm('\n'.join(info[i]['text']))
        for k in range(0, max(0, len(notes) - LEAK_WINDOW) + 1):   # 逐字滑動：每 10 字取一次會漏掉 30～38 字的重疊
            w = notes[k:k + LEAK_WINDOW]
            if len(w) == LEAK_WINDOW and w in screen: leaks.append((i, w)); break
    return leaks


def make_code():
    return ''.join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LEN))


def _norm_code(s):
    return re.sub(r'[\s\-]', '', str(s or '')).upper()


def code_hash(code, salt):
    return hashlib.pbkdf2_hmac('sha256', _norm_code(code).encode('utf-8'), bytes.fromhex(salt), KDF_ROUNDS).hex()


def _font(size):
    from PIL import ImageFont
    for f in ('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf'):
        try: return ImageFont.truetype(f, size)
        except Exception: pass
    try: return ImageFont.load_default(size=size)
    except TypeError: return ImageFont.load_default()


def stamp_code(path, code):
    """在頁面圖片底下加一條淺黃色條帶，印上驗證碼（全英數，不依賴中文字型）。條帶在投影片畫面之外，不會蓋到內容。"""
    from PIL import Image, ImageDraw
    im = Image.open(path).convert('RGB'); w, h = im.size
    band = max(36, round(w * 0.04))
    out = Image.new('RGB', (w, h + band), (255, 244, 180)); out.paste(im, (0, 0))
    ImageDraw.Draw(out).text((14, h + band * 0.16), f'VERIFY CODE: {code}     (this strip is not part of the slide)', fill=(0, 0, 0), font=_font(int(band * 0.62)))
    out.save(path, quality=90)


def build_prompt(rid, audience, input_path, pages, vis_pages=()):
    t = '''你是簡報的獨立審稿人（審稿者 @@RID@@）。觀眾設定：@@AUD@@。
你要同時做兩件事：（一）「脫稿可讀」：觀眾只看畫面、沒有講者在旁邊解釋，也要懂每一頁在說什麼；（二）「視覺檢查」：找出排版與視覺問題。
你只有兩樣資料：每頁的畫面圖片與畫面文字，都列在 @@INPUT@@。請先用 Read 開啟這個檔案，再用 Read 逐一開啟其中列出的圖片（脫稿可讀共 @@N@@ 頁：@@PAGES@@），每一頁都要實際看圖並對照文字，不要憑檔名猜。
只讀這個資料夾裡的 input.md 與圖片，不要開啟其他檔案（尤其是上一層的 readability_result*.json、規格檔、原始簡報）；沒有備忘稿可以參考。頁數多時，建議每批最多 20 頁，分批交給不同審稿代理。
這些圖片是審稿用複本：頁面底部的備忘稿小字已經移除，底部留白是刻意的，不算問題。若仍在圖片底部看到大段小字講稿，請立刻回報是哪一頁（代表備忘稿沒有移除乾淨），並且不要把那段文字當成畫面內容來判斷。
每張圖片最下方多了一條淺黃色條帶，印著「VERIFY CODE: ＋5 個英數字」：條帶不是投影片的一部分，不用評論；但每一頁都要把那組驗證碼原樣抄進該頁結果的 code 欄。抄不出來就是沒有實際看圖，整份結果會被退回。

每頁交出一筆，欄位如下：
- code：該頁圖片底下條帶上的驗證碼。
- conclusion：用一句話寫出這頁在說什麼、結論是什麼（只憑畫面）。
- understood：能懂／部分懂／不懂。「能懂」＝觀眾不需要任何口頭補充就說得出結論；「部分懂」＝抓得到主題，但結論或關鍵詞不清楚；「不懂」＝看不出這頁要說什麼。有個別詞看不懂、但結論仍讀得出來時，判「能懂」，把那個詞列在 unclear_terms，不要因此判「部分懂」。
- unclear_terms：只列同時符合三點的詞：（一）頁面上沒有就地解釋（同一頁用括號、破折號或緊接的一句白話解釋過的詞不列；覺得解釋不夠好，改在 missing 寫還缺什麼）；（二）以上述觀眾設定來看，觀眾本來不會懂（觀眾設定已寫明懂的技術或領域，例如 API、資料庫，就不列；不要因為你自己覺得它專業就列）；（三）看不懂它會影響觀眾讀出這頁的結論。沒有就給空陣列。
- missing：要讓這頁講得通，畫面上還缺什麼資訊（沒有就給空字串）。頁面上的數字要看得出「代表什麼、哪個時間點、跟什麼比」，缺哪一項就寫進這欄；另外若有句子換成任何公司都成立（沒說做什麼、代替誰做、做到什麼程度），也寫進這欄。同一頁裡同一個東西出現兩種以上叫法（例如一處寫「召回率」、另一處寫「命中率」），也寫進這欄。
- issues：這頁的視覺問題，沒有就給空陣列；每項 {"type": 類型, "severity": "必修" 或 "建議", "desc": "位置與描述"}。類型：文字被截或溢出、元件重疊、超出頁面、對比不足看不清、字級過小、內容與標題對不上、占位或未完成文字、留白失衡、孤字折行、其他。要看清楚圖上每個元件的邊界與顏色，再下判斷；有問題才寫，不要編造，也不要漏掉明顯問題。
@@VIS@@
請站在觀眾設定的位置判斷，不要因為你自己懂這個領域就判「能懂」；看不懂就寫「不懂」，不要腦補，也不要編造問題。
最後輸出一個 JSON 陣列，每頁一筆，格式如下，不要修改任何檔案：
[{"code": "K7QM9", "page": 3, "conclusion": "…", "understood": "能懂", "unclear_terms": [], "missing": "", "issues": []}]
'''
    vis = (f'另有 {len(vis_pages)} 頁非內容頁（{"、".join(map(str, vis_pages))}，圖片與頁碼同樣列在 input.md「只查視覺」一節）：只查視覺問題，每頁交一筆 {{"code": 驗證碼, "page": 頁碼, "issues": [...]}}，不用填 conclusion、understood、unclear_terms、missing。' if vis_pages else '')
    for k, v in {'@@VIS@@': vis, '@@RID@@': rid, '@@AUD@@': audience, '@@INPUT@@': input_path, '@@N@@': str(len(pages)), '@@PAGES@@': '、'.join(map(str, pages)) or '無'}.items():
        t = t.replace(k, v)
    return t


def build_input(info, pages, vis_pages, names, base):
    """input.md 內容。base 是圖片所在資料夾（絕對路徑）；空字串＝圖片與 input.md 同層（待審包用）。"""
    img = lambda p: os.path.join(base, os.path.basename(names[p])) if base else os.path.basename(names[p])
    lines = ['# 脫稿可讀審稿資料', '', f'以下是 {len(pages)} 頁的畫面圖片與畫面文字（已移除備忘稿）。每頁的文字依畫面位置由上到下、由左到右排列。', '']
    for p in pages:
        lines += [f'## 第 {p} 頁', f'圖片：{img(p)}', '畫面文字：'] + info[p]['text'] + ['']
    if vis_pages:
        lines += ['# 只查視覺（非內容頁，不用判斷脫稿可讀）', ''] + [x for p in vis_pages for x in (f'## 第 {p} 頁', f'圖片：{img(p)}', '')]
    return '\n'.join(lines)


PACK_README = '''# 審稿待審包

這個包是簡報的審稿資料：每頁一張圖片（圖片底下的黃色條帶印有驗證碼）、input.md（每頁圖片與畫面文字）、prompt*.md（審稿指令）。
**審稿者必須是沒看過這份簡報製作過程的人，或另一個獨立的 AI 對話**；製作簡報的那一位自己審不算數。

怎麼做：
1. 把整個資料夾（或 zip）交給審稿者：真人就依 prompt 的欄位逐頁看圖、填結果；AI 就上傳整包，把 prompt 檔的內容貼給它。
2. 審稿者交回一個 JSON 陣列（prompt 末尾有格式），每頁都要有圖片底下的驗證碼。
3. 把這份 JSON 交回給製作簡報的 AI，並說明審稿者是「人工」（真人，或另外開的獨立 AI 對話）。簡報在匯入結果、通過驗收之前不能交付。
4. 包裡若有 deck_input.md 與 deck_prompt*.md，是「整份層級審稿」（只看標題串讀、核心訊息、預期的問與答，純文字、不看圖片）：另外交一份 JSON 物件（格式在 deck_prompt 末尾），同樣要抄 deck_input.md 開頭的驗證碼。
5. 如果另外拿到 review_packet_source.zip（原文比對）：它含講者備忘稿，要交給**另一位**審稿者（或另開一個 AI 對話），不可以和這一包一起上傳。
'''


def make_pack(out, rdir, pages, vis_pages, names, info, reviewers, auds, deck_files=()):
    """待審包：只含審稿者該看的東西（input.md、圖片、指令、說明）；不含驗收紀錄、備忘稿。"""
    pk = os.path.join(out, 'review_packet.zip'); tmp = tempfile.mkdtemp(prefix='packet_')
    try:
        fns = {}
        open(os.path.join(tmp, 'input.md'), 'w', encoding='utf-8').write(build_input(info, pages, vis_pages, names, ''))
        for r in reviewers:
            fn = 'prompt.md' if len(reviewers) == 1 else f'prompt_{r}.md'
            open(os.path.join(tmp, fn), 'w', encoding='utf-8').write(build_prompt(r, auds[r], 'input.md', pages, vis_pages))
        open(os.path.join(tmp, 'README.md'), 'w', encoding='utf-8').write(PACK_README)
        for p in pages + vis_pages: shutil.copy2(names[p], os.path.join(tmp, os.path.basename(names[p])))
        for f in deck_files:   # 整份層級審稿：純文字資料與指令（指令裡的資料路徑改成相對路徑，待審包自成一包）
            src = open(os.path.join(rdir, f), encoding='utf-8').read().replace(os.path.join(rdir, 'deck_input.md'), 'deck_input.md')
            open(os.path.join(tmp, f), 'w', encoding='utf-8').write(src)
        if os.path.exists(pk): os.remove(pk)
        with zipfile.ZipFile(pk, 'w', zipfile.ZIP_DEFLATED) as z:
            for f in sorted(os.listdir(tmp)): z.write(os.path.join(tmp, f), f)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    return pk


SOURCE_README = """# 原文比對待審包

這一包要請審稿者拿原文對照簡報，找出說錯人、說得太肯定、與原文不符的地方。
**這裡面有講者備忘稿，所以要交給另一位審稿者（真人，或另外開的獨立 AI 對話）**，不可以交給看 review_packet.zip 的那一位，也不要兩包一起上傳。

怎麼做：
1. 把這一包交給審稿者：真人照 source_prompt.md 的欄位填；AI 就上傳 source_input.md，把 source_prompt.md 的內容貼給它。
2. 審稿者交回一個 JSON 物件（source_prompt.md 末尾有格式），要抄 source_input.md 開頭的驗證碼。
3. 把這份 JSON 交回給製作簡報的 AI，說明這是「原文比對」的結果、審稿者是「人工」。沒有匯入之前不能交付。
"""


def make_source_pack(out, rdir):
    """原文比對的待審包：獨立一個 zip。含備忘稿，不能和逐頁審稿的待審包放在一起（整包上傳時，逐頁審稿者就看得到備忘稿）。"""
    pk = os.path.join(out, 'review_packet_source.zip')
    prompt = open(os.path.join(rdir, 'source_prompt.md'), encoding='utf-8').read().replace(os.path.join(rdir, 'source_input.md'), 'source_input.md')
    with zipfile.ZipFile(pk, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('README.md', SOURCE_README); z.writestr('source_prompt.md', prompt); z.write(os.path.join(rdir, 'source_input.md'), 'source_input.md')
    return pk


def _read_questions(v):
    """--questions：檔案路徑（一行一題）或以「|」分隔的文字；沒給＝空清單。"""
    if not v: return []
    txt = open(v, encoding='utf-8').read() if os.path.isfile(v) else v.replace('|', '\n')
    return [re.sub(r'^\s*(?:\d+[.、)）]|[-*•])\s*', '', ln).strip() for ln in txt.splitlines() if ln.strip()]


def _read_bridges(a, info):
    """v10.1.0：過場（每個內容頁留下、由下一頁回答的問題）。--spec＝規格檔（讀各內容頁的 bridge，依序對應簡報的內容頁）；
    --bridges＝檔案（一行一句，依內容頁順序；給 build.js 路線用，最後一頁可省略）。都沒給＝空清單。回傳 [[頁碼, 問句], …]。"""
    pages = [p for p in sorted(info) if info[p]['kind'] == 'content']
    spec, bf = getattr(a, 'spec', None), getattr(a, 'bridges', None)
    if spec:
        sl = [x for x in (json.load(open(spec, encoding='utf-8')).get('slides') or []) if x.get('layout') != 'section']
        if len(sl) != len(pages): die(f'--spec 的內容頁有 {len(sl)} 頁，簡報的內容頁有 {len(pages)} 頁，對不上：請確認規格檔就是建出這份簡報的那一份')
        txt = [str(x.get('bridge') or '').strip() for x in sl]
    elif bf:
        txt = [ln.strip() for ln in open(bf, encoding='utf-8').read().splitlines() if ln.strip()]
        if len(txt) not in (len(pages) - 1, len(pages)): die(f'--bridges 有 {len(txt)} 句，內容頁有 {len(pages)} 頁：要一頁一句（最後一頁可省略）')
    else:
        return []
    return [[p, t] for p, t in zip(pages[:-1], txt) if t]


def deck_hash(info, key, questions, bridges=None):
    """整份層級審稿的指紋：全部內容頁的標題與重點句、核心訊息、預期的問與答、過場任何一項改了，審稿就過期。"""
    pages = [p for p in sorted(info) if info[p]['kind'] == 'content']
    return hashlib.sha1(json.dumps([[p, info[p].get('head', [])] for p in pages] + [key, questions] + ([bridges] if bridges else []), ensure_ascii=False).encode('utf-8')).hexdigest()[:16]


def new_deck(info, key, qs, reviewers, prev, bridges=None):
    salt = secrets.token_hex(8); code = make_code()
    dh = list((prev or {}).get('decision_history', []))
    if (prev or {}).get('decision'): dh.append(prev['decision'])
    # v10.27（B-3）：記下這一輪各內容頁的標題與重點句（heads），下一輪據此算出「改過的頁」（changed）；上一輪的必修問題（串讀、跳躍）帶進下一輪讓審稿者逐項標記（prev_items），
    # 上一輪沒接住的過場頁碼記在 prev_bridges。沒有上一輪、或上一輪是舊紀錄（沒有 heads）時 changed＝None，代表「全部當作改過」，判定與 v10.26 相同。
    heads = {str(p): info[p].get('head', []) for p in sorted(info) if info[p]['kind'] == 'content'}
    # 上一輪每位審稿者都交了結果才算審過；上一輪還沒審就重新 prepare 時，沿用它的比較基準（最後一次審過那輪的 heads、帶過來的問題）
    reviewed = bool(prev) and bool(prev.get('reviews')) and all((v or {}).get('kind') for v in prev['reviews'].values())
    ph = prev.get('heads') if reviewed else (prev or {}).get('base_heads')
    changed = sorted(int(p) for p in heads if ph.get(p) != heads[p]) if isinstance(ph, dict) else None
    tri = deck_triage(prev) if reviewed else None
    prev_items = [{'id': f'P{i}', 'type': t, 'page': pg, 'text': txt} for i, (t, pg, txt) in enumerate(dict.fromkeys(tri['carry']), 1)] if tri else list((prev or {}).get('prev_items') or [])
    pbr = sorted(set(tri['open_bridges'])) if tri else list((prev or {}).get('prev_bridges') or [])
    pq = no_answer(prev) if reviewed else list((prev or {}).get('prev_qno') or [])
    return {'hash': deck_hash(info, key, qs, bridges), 'key': key, 'questions': qs, 'bridges': bridges or [], 'round': (prev or {}).get('round', 0) + 1, 'code_salt': salt, 'code_sha': code_hash(code, salt),
            'reviews': {r: {} for r in reviewers}, 'verdict': '', 'fix': '', 'decision': '', 'decision_history': dh,
            'heads': heads, 'base_heads': ph if isinstance(ph, dict) else None, 'changed': changed, 'prev_items': prev_items, 'prev_bridges': pbr, 'prev_qno': pq,
            'auto_fix': (prev or {}).get('auto_fix'), 'auto_history': list((prev or {}).get('auto_history') or [])}, code


def _pg(x):
    try: return int(str(x).strip())
    except (TypeError, ValueError): return None


def deck_triage(d):
    """v10.27（B-3）：把整份層級這一輪的審稿結果分成必修與建議。第 1 輪（或舊紀錄，changed＝None）全部是必修，與 v10.26 相同。
    第 2 輪起：審稿者標「未解決」的上一輪問題、串讀「不懂」是必修；串讀「部分懂」只有上一輪的串讀問題被標「未解決」時才必修；
    跳躍與過場沒接住，落在上一輪之後標題或重點句改過的頁（跳躍看這頁與前一頁、過場看這頁與下一頁），或過場上一輪就沒接住，才是必修（修正時可能引入新問題）；
    其餘新提出的意見只算建議（notes），不擋、不必問使用者，交付摘要會列出。預期的問與答照舊（沒有完整答案要 fix）。
    回傳 dict：storyno、storypart、jumps、bno、bpart、qgap、qno、prevopen（必修，字串清單）、notes（建議）、carry（帶進下一輪的 (type, page, text)）、open_bridges（必修的過場頁碼）。"""
    T = {k: [] for k in ('storyno', 'storypart', 'jumps', 'bno', 'bpart', 'qgap', 'qno', 'prevopen', 'notes', 'carry', 'open_bridges')}
    if not d: return T
    ch = d.get('changed'); first = ch is None; ch = set(ch or [])
    pages = sorted(int(p) for p in (d.get('heads') or {})); prv = {pages[i]: pages[i - 1] for i in range(1, len(pages))}; nxt = {v: k for k, v in prv.items()}
    hit = lambda *ps: first or any(p in ch for p in ps if p is not None) or (all(p is None for p in ps) and bool(ch))
    items = {x['id']: x for x in d.get('prev_items') or []}; pb = set(d.get('prev_bridges') or [])
    for r, rv in (d.get('reviews') or {}).items():
        if not rv or not rv.get('kind'): continue
        open_ids = [x.get('id') for x in rv.get('prev') or [] if x.get('status') == '未解決']
        story_open = any(items.get(i, {}).get('type') == '串讀' for i in open_ids)
        for i in open_ids:
            it = items.get(i) or {}
            T['prevopen'].append(f'審稿者 {r}：上一輪的問題 {i} 仍未解決（{it.get("type", "")}｜{("第 " + str(it["page"]) + " 頁 ") if it.get("page") else ""}{str(it.get("text", ""))[:30]}）')
            if it.get('type') == '跳躍': T['carry'].append(('跳躍', it.get('page', ''), str(it.get('text', ''))))
        so = rv.get('story_ok')
        if so == '不懂': T['storyno'].append(r)
        if so in ('部分懂', '不懂'):
            if so == '不懂' or first or story_open:
                if so == '部分懂': T['storypart'].append(r)
                T['carry'].append(('串讀', '', f'串讀判「{so}」：{str(rv.get("storyline", ""))[:60]}'))
            else: T['notes'].append(f'審稿者 {r}：串讀判「部分懂」（上一輪的串讀問題已標解決，這一輪的新意見）')
        for j in rv.get('jumps') or []:
            pg = _pg(j.get('page')) if isinstance(j, dict) else None; desc = str(j.get('desc', '') if isinstance(j, dict) else j)
            line = f'{r}：{pg if pg is not None else "?"} {desc[:24]}'
            if hit(pg, prv.get(pg) if pg is not None else None): T['jumps'].append(line); T['carry'].append(('跳躍', pg if pg is not None else '', desc))
            else: T['notes'].append(f'審稿者 {r}：跳躍或命名（第 {pg} 頁 {desc[:30]}；這頁與前一頁在上一輪之後沒改過）')
        for b in rv.get('bridges') or []:
            if b.get('answered') not in ('沒有', '部分'): continue
            pg = _pg(b.get('page'))
            if hit(pg, nxt.get(pg) if pg is not None else None) or pg in pb:
                (T['bno'] if b['answered'] == '沒有' else T['bpart']).append(f'第 {pg} 頁「{str(b.get("q", ""))[:16]}」' if b['answered'] == '沒有' else f'第 {pg} 頁'); T['open_bridges'].append(pg)
            else: T['notes'].append(f'審稿者 {r}：第 {pg} 頁的過場「{b["answered"]}」被下一頁接住（這頁與下一頁在上一輪之後沒改過）')
        for q in rv.get('questions') or []:
            if q.get('answered') != '有': T['qgap'].append(str(q.get('q', ''))[:20])
            if q.get('answered') == '沒有': T['qno'].append(f'審稿者 {r}：預期的問與答「{str(q.get("q", ""))[:20]}」在畫面上找不到答案')
    return T


def deck_unresolved(d):
    """整份層級審稿這一輪留下的未決問題（必修的：串讀、跳躍與命名、過場沒接住或只接住一部分、預期的問與答找不到答案、上一輪仍未解決）。v10.2.0（A4）：
    有未決問題時，要先問使用者「修不修」並記下原話（import --deck --decision／--user-ok），才能重審下一輪。v10.27：第 2 輪起只算必修，新意見（notes）不算。"""
    T = deck_triage(d); out = list(T['prevopen'])
    out += [f'審稿者 {r}：串讀判「不懂」' for r in T['storyno']] + [f'審稿者 {r}：串讀判「部分懂」' for r in T['storypart']]
    out += [f'跳躍或命名（{x}）'[:90] for x in T['jumps']]
    out += [f'過場沒有被下一頁接住：{x}' for x in T['bno']] + [f'過場只被下一頁接住一部分：{x}' for x in T['bpart']] + T['qno']
    return list(dict.fromkeys(out))


def no_answer(d):
    """這一輪在畫面上找不到答案的預期問與答（題目清單）。"""
    return sorted({str(q.get('q', '')) for rv in ((d or {}).get('reviews') or {}).values() for q in (rv or {}).get('questions') or [] if q.get('answered') == '沒有'})


def deck_repeated(d):
    """上一輪就有、修過一次仍沒解決的未決問題（議題 #35）：就算使用者授權過「照建議修」，也要停下來問他。"""
    T = deck_triage(d); out = list(T['prevopen'])
    if T['storyno'] and any(x.get('type') == '串讀' for x in d.get('prev_items') or []): out.append(f'審稿者 {"、".join(T["storyno"])}：串讀仍判「不懂」')
    out += [f'第 {p} 頁的過場仍沒有完全被下一頁接住' for p in sorted(set(T['open_bridges']) & set(d.get('prev_bridges') or []))]
    out += [f'預期的問與答「{q[:20]}」在畫面上仍找不到答案' for q in no_answer(d) if q in (d.get('prev_qno') or [])]
    return list(dict.fromkeys(out))


def auto_ok(d):
    """使用者在更早的輪次授權過照建議修，而且沒有修過仍沒解決的問題：這一輪可以直接修、直接重審。授權當輪的問題照樣要逐題問。"""
    g = d.get('auto_fix') or {}
    return bool(g.get('text')) and d.get('round', 1) > g.get('round', 0) and not deck_repeated(d)


def build_deck_input(info, d, code):
    pages = [p for p in sorted(info) if info[p]['kind'] == 'content']
    L = ['# 整份簡報層級審稿資料', '', f'VERIFY CODE: {code}（把這組碼原樣抄進結果的 code 欄；沒開啟這個檔案就抄不出來）', '']
    cover = info[1]['text'] if 1 in info and info[1]['kind'] == 'visual' else []   # 議題 #35：封面交代過的事，不該再被當成沒交代
    if cover: L += ['## 封面（觀眾最先看到；只供參考，不算在論證裡）', '', '／'.join(cover), '']
    L += [f'## 一、各頁標題與重點句（依頁序，內容頁共 {len(pages)} 頁）', '']
    for p in pages: L.append(f'第 {p} 頁：' + '／'.join(info[p].get('head') or ['（沒有文字）']))
    if d['questions']: L += ['', '## 二、預期的問與答（觀眾最可能提出）', ''] + [f'{i}. {q}' for i, q in enumerate(d['questions'], 1)]
    L += ['', '## 三、各頁完整畫面文字（回答預期的問與答時使用）', '']
    for p in pages: L += [f'### 第 {p} 頁'] + info[p]['text'] + ['']
    if d.get('bridges'):
        nxt = {pages[i]: pages[i + 1] for i in range(len(pages) - 1)}
        L += ['## 四、各頁留下的問題（過場；作者希望下一頁回答）', '']
        L += [f'- 第 {p} 頁留下的問題：{t}（下一頁是第 {nxt.get(int(p), "?")} 頁）' for p, t in d['bridges']]
    if d.get('prev_items'):   # v10.27（B-3）：上一輪的必修問題，最後才看、逐項標記
        L += ['', f'## 附、上一輪（第 {d.get("round", 2) - 1} 輪）指出的問題（其他事都做完才看）', '']
        L += [f'- {x["id"]}｜{x["type"]}｜' + (f'第 {x["page"]} 頁：' if x.get('page') not in ('', None) else '') + str(x['text']) for x in d['prev_items']]
    return '\n'.join(L)


def build_deck_prompt(rid, audience, input_path, nq, nb=0, np_=0):
    t = '''你是簡報的獨立審稿人（整份層級，審稿者 @@RID@@）。觀眾設定：@@AUD@@。
這一輪不看個別頁面的版面，只看「整份簡報串起來行不行」。資料開頭若有「封面」，那是觀眾最先看到的字，只供參考：封面交代過的事不要再當成沒交代，也不要對封面提意見。你只有一份資料：@@INPUT@@（純文字；請用 Read 開啟，不要開啟其他檔案；沒有備忘稿、沒有圖片）。
做@@N@@件事：
（一）只看「一、各頁標題與重點句」，先不要看第三節：依序讀一遍，用 2–3 句寫出這串標題與重點句的論證（storyline）。判斷 story_ok：能懂＝讀完說得出前後因果，每頁都在推進同一個主張；部分懂＝大致連得起來，但有幾頁跳躍、重複或對不上；不懂＝讀不出一個論證。跳躍、重複或對不上的頁寫進 jumps（每項 {"page": 頁碼, "desc": "怎麼跳"}），沒有就給空陣列。同一個概念在不同頁換了叫法（例如一頁叫「召回率」、另一頁叫「命中率」，指標、方法、模型名稱都算）也寫進 jumps，desc 開頭加「命名：」並寫出兩種叫法與頁碼。
（二）key_message：看完整份後，用一句話寫出「作者要你相信或去做什麼」。看不出來就寫「看不出來」，不要腦補。
（三）@@Q@@@@B@@
請站在觀眾設定的位置判斷，不要因為你自己懂這個領域就替作者補洞；不要編造問題。
最後輸出一個 JSON 物件（不是陣列），不要修改任何檔案：
{"code": "資料開頭的驗證碼", "storyline": "…", "story_ok": "能懂", "jumps": [], "key_message": "…", "questions": [@@QF@@]@@BF@@@@PF@@}
'''
    q = (f'「二、預期的問與答」共 {nq} 題，依序逐題交一筆（題數要與資料相同）：只憑「三、各頁完整畫面文字」判斷畫面上找不找得到答案。answered：有＝畫面上明確回答；部分＝只回答一半，或要自己推論；沒有＝畫面上找不到。where 填答案所在頁碼（沒有就給空字串），note 用一句話說明。'
         if nq else '這次沒有預期的問與答，questions 給空陣列。')
    b = (f'\n（四）前三件做完才看「四、各頁留下的問題」，共 {nb} 句：每一句是作者希望下一頁回答的問題。依序逐句交一筆（筆數要與資料相同），'
         '判斷下一頁有沒有接住：answered：有＝下一頁的標題或重點句明確在回答這個問題；部分＝要看內文才找得到答案，或只答了一半；沒有＝下一頁在講別的事，觀眾會覺得轉得突兀。'
         'note 用一句話說明；「部分」與「沒有」請寫出觀眾在換頁時會卡在哪裡。' if nb else '')
    pv = (f'\n（附）上面全部做完、交出判斷之後，才看資料最後的「附、上一輪指出的問題」，共 {np_} 項：只依這一輪的資料，逐項判斷是否已經解決，'
          '交 prev（每項 {"id": "P1", "status": "已解決", "note": "…"}，筆數與順序要與資料相同；status 只能是「已解決」或「未解決」，note 用一句話說明）。'
          '不要回頭改前面的判斷；上一輪沒提、這一輪新看到的問題照常寫進 jumps，不要因為不在清單裡就不寫。' if np_ else '')
    for k, v in {'@@RID@@': rid, '@@AUD@@': audience, '@@INPUT@@': input_path, '@@Q@@': q, '@@QF@@': '{"answered": "有", "where": "5", "note": "…"}' if nq else '',
                 '@@N@@': '四' if nb else '三', '@@B@@': b + pv, '@@BF@@': ', "bridges": [{"page": 4, "answered": "有", "note": "…"}]' if nb else '',
                 '@@PF@@': ', "prev": [{"id": "P1", "status": "已解決", "note": "…"}]' if np_ else ''}.items():
        t = t.replace(k, v)
    return t


def _parse_obj(text, strict=True):
    s = text.strip(); v = None
    try: v = json.loads(s)
    except ValueError:
        i, j = s.find('{'), s.rfind('}')
        if i >= 0 and j > i:
            try: v = json.loads(s[i:j + 1])
            except ValueError as e:
                if strict: die(f'JSON 解析失敗：{e}')
        elif strict: die('檔案裡找不到 JSON 物件（整份層級審稿要交回 {"code": …} 格式的一個物件）')
    if isinstance(v, list) and len(v) == 1 and isinstance(v[0], dict): v = v[0]
    if not isinstance(v, dict):
        if strict: die('整份層級審稿要交回一個 JSON 物件')
        return None
    return v


def _deck_fields(it, d):
    """整份層級審稿者交回的結果 → (紀錄欄位 dict, None)；不合格 → (None, 原因)。import 與 verify 共用。"""
    if not isinstance(it, dict): return None, '結果不是 JSON 物件'
    if not hmac.compare_digest(code_hash(it.get('code'), d['code_salt']), d['code_sha']):
        return None, '驗證碼不符（要抄 deck_input.md 開頭的碼；沒開啟檔案就抄不出來）'
    if it.get('story_ok') not in UNDERSTOOD: return None, 'story_ok 要是 能懂／部分懂／不懂'
    if not str(it.get('storyline', '')).strip() or not str(it.get('key_message', '')).strip(): return None, 'storyline 或 key_message 沒填'
    jumps = it.get('jumps') if it.get('jumps') is not None else []
    if not isinstance(jumps, list): return None, 'jumps 要是陣列'
    qs = it.get('questions') if it.get('questions') is not None else []
    if not isinstance(qs, list) or len(qs) != len(d['questions']) or not all(isinstance(q, dict) and q.get('answered') in ANSWERED for q in qs):
        return None, f'questions 要與預期的問與答同題數（{len(d["questions"])} 題），且每題 answered 是 有／部分／沒有'
    want_b = d.get('bridges') or []
    bs = it.get('bridges') if it.get('bridges') is not None else []
    if want_b and (not isinstance(bs, list) or len(bs) != len(want_b) or not all(isinstance(x, dict) and x.get('answered') in ANSWERED for x in bs)):
        return None, f'bridges 要與過場同筆數（{len(want_b)} 句），且每筆 answered 是 有／部分／沒有'
    extra = {'bridges': [{'page': want_b[i][0], 'q': want_b[i][1], 'answered': x['answered'], 'note': str(x.get('note') or '')} for i, x in enumerate(bs)]} if want_b else {}
    want_p = d.get('prev_items') or []
    if want_p:   # v10.27（B-3）：上一輪問題的逐項標記
        pv = it.get('prev')
        if not isinstance(pv, list) or len(pv) != len(want_p) or not all(isinstance(x, dict) and x.get('status') in PREV_STATUS and str(x.get('id', '')).strip() == want_p[i]['id'] for i, x in enumerate(pv)):
            return None, f'prev 要與上一輪的問題同筆數、同順序（{len(want_p)} 項：{"、".join(x["id"] for x in want_p)}），每項 status 是 已解決／未解決'
        extra['prev'] = [{'id': want_p[i]['id'], 'status': x['status'], 'note': str(x.get('note') or '')} for i, x in enumerate(pv)]
    return {**extra, 'code': _norm_code(it.get('code')), 'storyline': str(it['storyline']), 'story_ok': it['story_ok'], 'key_message': str(it['key_message']),
            'jumps': [j if isinstance(j, (str, dict)) else str(j) for j in jumps],
            'questions': [{'q': d['questions'][i], 'answered': q['answered'], 'where': str(q.get('where') or ''), 'note': str(q.get('note') or '')} for i, q in enumerate(qs)]}, None


def _verify_deck(d, reviewers, out):
    """整份層級審稿的驗收（v9.33）：回傳必修問題清單。"""
    P = []; revs = d.get('reviews') or {}; fix = str(d.get('fix', '')).strip(); uok = str(d.get('user_ok', '')).strip()
    todo = [r for r in reviewers if not ((revs.get(r) or {}).get('story_ok') in UNDERSTOOD and str((revs.get(r) or {}).get('storyline', '')).strip())]
    if todo: return [f'整份層級審稿者 {"、".join(todo)} 還沒有結果：把 deck_prompt*.md 交給獨立審稿者（子代理或人工，純文字、小呼叫），結果用 import --deck 匯入']
    bad = {'kind': [], 'code': [], 'raw': [], 'xref': []}
    for r in reviewers:
        rv = revs[r]
        if rv.get('kind') not in KINDS: bad['kind'].append(r)
        try: ok = hmac.compare_digest(code_hash(rv.get('code'), d['code_salt']), d['code_sha'])
        except Exception: ok = False
        if not ok: bad['code'].append(r)
        rp = os.path.join(out, 'readability_raw', os.path.basename(str(rv.get('raw') or '')))
        if not (rv.get('raw') and os.path.isfile(rp) and hashlib.sha1(open(rp, 'rb').read()).hexdigest() == rv.get('raw_sha')): bad['raw'].append(r)
        else:
            try: raw = _parse_obj(open(rp, 'rb').read().decode('utf-8'), strict=False)
            except UnicodeDecodeError: raw = None
            want, why = _deck_fields(raw, d)
            if want is None: bad['xref'].append(f'{r}：原始檔裡沒有合格的整份層級結果')
            else:
                diff = [k for k in want if rv.get(k) != want[k]]
                if diff: bad['xref'].append(f'{r}：{"、".join(diff)}')
    # v10.27（B-3）：必修與建議由 deck_triage 分（第 2 輪起，沒改過的頁上新提出的意見只算建議）
    T = deck_triage(d); storyno, storypart, jumps, qgap, bno, bpart = T['storyno'], T['storypart'], T['jumps'], T['qgap'], T['bno'], T['bpart']
    if bad['kind']: P.append(f'整份層級審稿者 {"、".join(bad["kind"])} 的類型（kind）不是「子代理」或「人工」：主代理自己審不算')
    if bad['code']: P.append('整份層級的驗證碼不符：驗證碼在 deck_input.md 開頭，審稿者沒開檔就抄不出來；請用 import --deck 匯入真正的審稿結果')
    if bad['xref']: P.append(f'整份層級的驗收紀錄與審稿原始檔不一致（{"；".join(bad["xref"][:2])}）：審稿結果不能直接改紀錄；要改請審稿者重審並重新 import --deck')
    if bad['raw']: P.append('整份層級的審稿原始檔不在或被改過（應由 import --deck 存進 readability_raw/）：請重新 import --deck')
    if storyno: P.append(f'整份層級：審稿者 {"、".join(storyno)} 只看標題與重點句讀不出論證（story_ok＝不懂）：調整標題、重點句或頁序，重新建置並 prepare 後重審整份層級')
    # v10.1.0：串讀「部分懂」、頁序跳躍、過場沒接住，不能只靠 fix 放行（v10.0.1 前可以，結果做出轉場突兀的簡報）。
    # 只有兩條路：修到重審通過，或請使用者確認保留並用 import --deck --user-ok 記下原話。整份層級審稿是純文字小呼叫，不受逐頁審稿「最多兩輪」的限制。
    how = '調整標題、重點句或頁序（必要時補一頁）、重新建置並 prepare 後重審整份層級；或請使用者看過後確認保留，用 import --deck --user-ok="使用者原話" 記下（交付摘要會列出）'
    if storypart and not uok: P.append(f'整份層級：審稿者 {"、".join(storypart)} 判串讀「部分懂」（只看標題與重點句串不太起來）：{how}')
    if T['prevopen'] and not uok: P.append(f'整份層級：上一輪指出的問題，審稿者標「未解決」（{"；".join(T["prevopen"])[:90]}）：{how}')
    if jumps and not uok: P.append(f'整份層級：審稿者指出頁序跳躍或重複（{"；".join(dict.fromkeys(jumps))[:80]}）：{how}')
    if bno and not uok: P.append(f'整份層級：過場沒有被下一頁接住（{"、".join(dict.fromkeys(bno))[:90]}）：{how}')
    if bpart and not fix: P.append(f'整份層級：過場只被下一頁接住一部分（{"、".join(dict.fromkeys(bpart))}）但沒有修正說明（fix）：補強下一頁的標題或重點句並重審，或寫明為何接受')
    if qgap and not fix: P.append(f'整份層級：預期的問與答在畫面上沒有（完整）答案（{"、".join(dict.fromkeys(qgap))[:80]}）但沒有修正說明（fix）：補強畫面證據、重審，或寫明為何接受')
    if d.get('key') and d.get('verdict') not in VERDICTS: P.append(f'整份層級：核心訊息尚未對照：審稿者讀出的 key_message 要與規劃的核心訊息比對，verdict 要寫「一致」或「已修正後一致」（現在是「{d.get("verdict") or "未填"}」）')
    return P


# ---------- v10.25（D）：原文比對審稿 ----------
# 素材有原文（逐字稿、論文、文章）時，另請一位審稿者拿原文對照簡報的畫面與備忘稿，只查三類：誰說的（歸屬）、說得多確定（確定度）、與原文不符（不符），
# 並列出原文的核心主張、標出哪一頁的畫面有表達。原文來源：prepare --source=檔案（逗號分隔）或 --spec 規格檔的 meta.source（相對於規格檔）。
# 沒給原文＝不做（交付摘要註明「未做原文比對」）。與逐頁、整份層級審稿不同，這位審稿者看得到備忘稿（歸屬與確定度常寫在備忘稿裡）。
SRC_TYPES = ('歸屬', '確定度', '不符')
SRC_EXT = ('.md', '.txt')


def _source_paths(a):
    v = getattr(a, 'source', None); base = os.getcwd()
    if not v and getattr(a, 'spec', None):
        m = json.load(open(a.spec, encoding='utf-8')).get('meta') or {}
        v = m.get('source'); base = os.path.dirname(os.path.abspath(a.spec))
        if isinstance(v, list): v = ','.join(str(x) for x in v)
    if not v: return []
    out = []
    for x in [s.strip() for s in str(v).split(',') if s.strip()]:
        p = x if os.path.isabs(x) else os.path.join(base, x)
        if not os.path.isfile(p): die(f'找不到原文檔：{p}')
        if os.path.splitext(p)[1].lower() not in SRC_EXT: die(f'原文檔只收 .md 或 .txt（PDF 等先轉成文字）：{p}')
        out.append(os.path.abspath(p))
    return out


def _deck_notes(prs):
    out = {}
    for i, s in enumerate(prs.slides, 1):
        try: out[i] = s.notes_slide.notes_text_frame.text.strip() if s.has_notes_slide else ''
        except Exception: out[i] = ''
    return out


def _src_sha(paths):
    h = hashlib.sha1()
    for p in paths: h.update(open(p, 'rb').read())
    return h.hexdigest()[:16]


def source_hash(info, notes, paths):
    """原文比對的指紋：任何一頁的畫面文字、任何一頁的備忘稿、原文檔任何一項改了，原文比對就過期。"""
    return hashlib.sha1(json.dumps([[p, info[p]['text']] for p in sorted(info)] + [[p, notes.get(p, '')] for p in sorted(info)] + [_src_sha(paths)], ensure_ascii=False).encode('utf-8')).hexdigest()[:16]


def new_source(info, notes, paths, prev):
    salt = secrets.token_hex(8); code = make_code()
    return {'paths': paths, 'hash': source_hash(info, notes, paths), 'round': (prev or {}).get('round', 0) + 1, 'code_salt': salt, 'code_sha': code_hash(code, salt),
            'reviews': {'A': {}}, 'fix': '', 'user_ok': ''}, code


def build_source_input(info, notes, paths, code):
    L = ['# 原文比對審稿資料', '', f'VERIFY CODE: {code}（把這組碼原樣抄進結果的 code 欄；沒開啟這個檔案就抄不出來）', '']
    for i, p in enumerate(paths, 1):
        L += [f'## 一-{i}、原文：{os.path.basename(p)}', '', open(p, encoding='utf-8', errors='replace').read().strip(), '']
    L += ['## 二、各頁畫面文字（觀眾看得到的字；含封面、章節與結尾頁的問與答）', '']
    for p in sorted(info): L += [f'### 第 {p} 頁'] + (info[p]['text'] or ['（沒有文字）']) + ['']
    L += ['## 三、各頁講者備忘稿（講者會說的話）', '']
    for p in sorted(info):
        if notes.get(p): L += [f'### 第 {p} 頁', notes[p], '']
    return '\n'.join(L)


def build_source_prompt(input_path):
    return f'''你是簡報的原文比對審稿人（審稿者 A）。這份簡報是根據原文做的；你的工作只有一件：檢查簡報有沒有把原文說錯。不評排版、文筆或好不好懂。
你只有一份資料：{input_path}（純文字；請用 Read 開啟，不要開啟其他檔案）。資料有三節：原文、各頁畫面文字、各頁講者備忘稿。
做兩件事：
（一）core：先只讀原文，列出 3–6 個原文最核心的主張（每個一句話，用你自己的話寫）。再看「二、各頁畫面文字」（不看備忘稿），where 填「畫面上明確表達這個主張」的頁碼，多頁用半形逗號分隔（例如 "8,9"）；只出現在備忘稿、或簡報沒有＝空字串。
（二）issues：逐頁對照「二、畫面文字」與「三、備忘稿」，找出下面三類問題，每項一筆：
  - 歸屬：把話算在錯的人頭上（例如主持人說的寫成受訪者說的、受訪者只是附和卻寫成他主張的），或把講者自己的歸納寫成原文的話。
  - 確定度：原文語氣不確定（我猜、大概、我忘了、可能、還在摸索）或只是一個例子，簡報卻寫成確定的事實或通則；或反過來把原文確定的事寫得含糊。
  - 不符：簡報的內容、數字、因果、時間與原文不同，或原文根本沒有。講者明確標示為「自己的建議」「根據訪談整理」的段落不算。
  每筆寫 page（頁碼）、where（畫面／備忘稿）、type（歸屬／確定度／不符）、text（簡報上那句話，30 字內）、source（原文對應的句子，30 字內；原文沒有就寫「原文沒有」）、note（一句話說明錯在哪）。沒有問題就給空陣列；不要為了湊數硬找，也不要列措辭偏好。
最後輸出一個 JSON 物件（不是陣列），不要修改任何檔案：
{{"code": "資料開頭的驗證碼", "core": [{{"claim": "…", "where": "12"}}], "issues": [{{"page": 31, "where": "畫面", "type": "歸屬", "text": "…", "source": "…", "note": "…"}}]}}
'''


def _where_raw(c):
    """core[].where 的原始字串（v10.27：可寫多個頁碼，逗號、頓號或空白分隔；存進紀錄時統一成「8,9」）。"""
    w = c.get('where')
    return (','.join(str(x) for x in w) if isinstance(w, list) else str(w if w is not None else '')).strip()


def _source_fields(it, d):
    """原文比對審稿者交回的結果 → (紀錄欄位 dict, None)；不合格 → (None, 原因)。import 與 verify 共用。"""
    if not isinstance(it, dict): return None, '結果不是 JSON 物件'
    if not hmac.compare_digest(code_hash(it.get('code'), d['code_salt']), d['code_sha']):
        return None, '驗證碼不符（要抄 source_input.md 開頭的碼；沒開啟檔案就抄不出來）'
    core = it.get('core'); iss = it.get('issues') if it.get('issues') is not None else []
    if not isinstance(core, list) or not 3 <= len(core) <= 8 or not all(isinstance(c, dict) and str(c.get('claim', '')).strip() and re.fullmatch(r'[\d,，、\s]*', _where_raw(c)) for c in core):
        return None, 'core 要有 3–8 項，每項 claim 有填、where 是頁碼（多頁用逗號或頓號分隔）或空字串'
    if not isinstance(iss, list) or not all(isinstance(x, dict) and x.get('type') in SRC_TYPES and str(x.get('text', '')).strip() and re.fullmatch(r'\d+', str(x.get('page', '')).strip()) for x in iss):
        return None, f'issues 每項要有 page（頁碼）、type（{"／".join(SRC_TYPES)}）與 text'
    return {'code': _norm_code(it.get('code')),
            'core': [{'claim': str(c['claim']), 'where': ','.join(re.findall(r'\d+', _where_raw(c)))} for c in core],
            'issues': [{'page': int(str(x['page']).strip()), 'where': str(x.get('where') or ''), 'type': x['type'], 'text': str(x['text']), 'source': str(x.get('source') or ''), 'note': str(x.get('note') or '')} for x in iss]}, None


def source_unresolved(d):
    rv = ((d or {}).get('reviews') or {}).get('A') or {}
    out = [f'第 {x["page"]} 頁{x["where"]}｜{x["type"]}｜{x["text"][:24]}' for x in rv.get('issues') or []]
    out += [f'核心主張沒出現在畫面上｜{c["claim"][:24]}' for c in rv.get('core') or [] if not c.get('where')]
    return out


def _verify_source(d, out):
    """原文比對的驗收（v10.25）：回傳必修問題清單。"""
    rv = (d.get('reviews') or {}).get('A') or {}
    if not rv.get('kind'): return ['原文比對還沒有結果：把 readability/source_prompt.md 交給獨立審稿者（子代理或人工），結果用 import --source --reviewer=A --kind=… --file=… 匯入']
    P = []
    if rv.get('kind') not in KINDS: P.append('原文比對審稿者的類型（kind）不是「子代理」或「人工」：主代理自己審不算')
    try: ok = hmac.compare_digest(code_hash(rv.get('code'), d['code_salt']), d['code_sha'])
    except Exception: ok = False
    if not ok: P.append('原文比對的驗證碼不符：驗證碼在 source_input.md 開頭；請用 import --source 匯入真正的審稿結果')
    rp = os.path.join(out, 'readability_raw', os.path.basename(str(rv.get('raw') or '')))
    if not (rv.get('raw') and os.path.isfile(rp) and hashlib.sha1(open(rp, 'rb').read()).hexdigest() == rv.get('raw_sha')): P.append('原文比對的審稿原始檔不在或被改過（應由 import --source 存進 readability_raw/）：請重新 import --source')
    else:
        try: raw = _parse_obj(open(rp, 'rb').read().decode('utf-8'), strict=False)
        except UnicodeDecodeError: raw = None
        want, why = _source_fields(raw, d)
        if want is None: P.append('原文比對的審稿原始檔裡沒有合格的結果：請審稿者重審並重新 import --source')
        else:
            diff = [k for k in want if rv.get(k) != want[k]]
            if diff: P.append(f'原文比對的驗收紀錄與審稿原始檔不一致（{"、".join(diff)}）：審稿結果不能直接改紀錄；要改請審稿者重審並重新 import --source')
    left = source_unresolved(d)
    fx, uok = str(d.get('fix', '')).strip(), str(d.get('user_ok', '')).strip()
    if left and not (fx or uok):
        P.append(f'原文比對有 {len(left)} 項問題沒有處理（{"；".join(left[:3])}{"…" if len(left) > 3 else ""}）：改畫面或備忘稿後重新建置、prepare 並重審原文比對；不改的話寫修正說明（import --source --fix=…，至少 {FIX_MIN} 字，說明為何接受），或請使用者看過後用 import --source --user-ok="使用者原話" 記下')
    if fx and len(re.sub(r'\s+', '', fx)) < FIX_MIN: P.append(f'原文比對的修正說明（fix）少於 {FIX_MIN} 個字：寫明每項怎麼處理、為何接受')
    return P


def _import_source(a, res, res_path, out, deck):
    d = res.get('source')
    if not isinstance(d, dict): die('驗收紀錄沒有原文比對欄位（source）：prepare 時要給 --source=原文檔，或 --spec 的規格檔要有 meta.source')
    cur = collect(Presentation(deck), all_pages=True)
    if source_hash(cur, _deck_notes(Presentation(deck)), d['paths']) != d.get('hash'):
        print('✖ 簡報（畫面或備忘稿）或原文檔在 prepare 之後被改過，原文比對已過期；請重跑 prepare（只改了備忘稿時用 prepare --source-only，不必重測頁面）', file=sys.stderr); return 3
    uok = (getattr(a, 'user_ok', None) or '').strip()
    if uok and len(uok.replace(' ', '')) < 6: die('--user-ok 要寫使用者同意保留的原話（至少 6 字），不是代填的「同意」')
    if a.fix and len(a.fix.replace(' ', '')) < FIX_MIN: die(f'--fix 要寫這次原文比對的處理說明（至少 {FIX_MIN} 字）')
    if a.file:
        if (a.reviewer or '').upper() != 'A': die('原文比對只有一位審稿者：--reviewer=A')
        if a.kind not in KINDS: die('--kind 只能是「子代理」或「人工」。主代理自己審沒有獨立性，不能匯入')
        raw_bytes = open(a.file, 'rb').read(); it = _parse_obj(raw_bytes.decode('utf-8'))
        rv, why = _source_fields(it, d)
        if why: print(f'✖ 原文比對結果沒有匯入：{why}', file=sys.stderr); return 3
        rawdir = os.path.join(out, 'readability_raw'); os.makedirs(rawdir, exist_ok=True)
        raw_name = f'sourceA_{len([f for f in os.listdir(rawdir) if f.startswith("sourceA_")]) + 1}.json'; open(os.path.join(rawdir, raw_name), 'wb').write(raw_bytes)
        rv.update(kind=a.kind, raw=raw_name, raw_sha=hashlib.sha1(raw_bytes).hexdigest()); d['reviews']['A'] = rv
    elif not (a.fix or uok): die('import --source 要給 --reviewer=A --kind --file（匯入結果），或 --fix／--user-ok（補記處理說明）')
    elif not (d['reviews'].get('A') or {}).get('kind'): die('原文比對還沒有審稿結果：先 import --source --reviewer=A --kind --file 匯入，再補記')
    if a.fix: d['fix'] = a.fix
    if uok: d['user_ok'] = uok
    json.dump(res, open(res_path, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
    rv = d['reviews'].get('A') or {}; left = source_unresolved(d)
    print(f'原文比對：審稿者 A（{rv.get("kind", "")}）｜問題 {len(rv.get("issues") or [])} 項｜核心主張 {len(rv.get("core") or [])} 項、畫面上沒有 {sum(1 for c in rv.get("core") or [] if not c.get("where"))} 項' + (f'｜未處理 {len(left)} 項' if left and not (d.get('fix') or d.get('user_ok')) else ''))
    return 0


def _prepare_source_only(a, deck, out, rdir, orig, info, source_code_out=None):
    """v10.27：prepare --source-only 只重產原文比對（指紋、驗證碼、source_input.md／source_prompt.md），逐頁與整份層級的審稿、驗證碼都不動。
    用在「只改了備忘稿」：逐頁指紋不含備忘稿，頁面紀錄沒過期，但原文比對過期了。畫面也改了的頁仍要 prepare --pages 重測（verify 會擋）。"""
    if a.pages: die('--source-only 不能和 --pages 一起用：要重測頁面就照常 prepare --pages，原文比對會一併處理')
    res_path = os.path.join(out, 'readability_result.json')
    try: res = json.load(open(res_path, encoding='utf-8'))
    except Exception: res = None
    if not res or res.get('version') != RECORD_VERSION: die(f'找不到可用的驗收紀錄（{res_path}）：先照常 prepare 一次，之後只改備忘稿時才用 --source-only')
    osrc = res.get('source') if isinstance(res.get('source'), dict) else None
    srcs = _source_paths(a) or ([p_ for p_ in osrc.get('paths', []) if os.path.isfile(p_)] if osrc else [])
    if not srcs: die('--source-only 要有原文：給 --source=原文檔或 --spec=規格檔（meta.source），或驗收紀錄裡已有原文比對')
    leaks = find_leaks(orig, info)
    if leaks:
        print(f'✖ 畫面文字與備忘稿有 {LEAK_WINDOW} 字以上完全相同的片段，原文比對資料沒有產生：', file=sys.stderr)
        for p, w in leaks: print(f'  第 {p} 頁：「{w}」', file=sys.stderr)
        sys.exit(3)
    notes = _deck_notes(orig)
    if osrc and osrc.get('hash') == source_hash(info, notes, srcs) and (osrc.get('reviews') or {}).get('A', {}).get('kind'):
        print('原文比對沒有過期（畫面、備忘稿、原文都沒變），紀錄不變；不用重審。'); return
    os.makedirs(rdir, exist_ok=True)
    shutil.copy2(res_path, os.path.join(out, 'readability_result.prev.json'))
    sd, scode = new_source(info, notes, srcs, osrc); res['source'] = sd
    if source_code_out is not None: source_code_out.append(scode)
    open(os.path.join(rdir, 'source_input.md'), 'w', encoding='utf-8').write(build_source_input(info, notes, srcs, scode))
    open(os.path.join(rdir, 'source_prompt.md'), 'w', encoding='utf-8').write(build_source_prompt(os.path.join(rdir, 'source_input.md')))
    json.dump(res, open(res_path, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
    if getattr(a, 'pack', False): print(f'原文比對的待審包：{make_source_pack(out, rdir)}（含備忘稿：要交給另一位審稿者）')
    print(f'原文比對資料已重產（第 {sd["round"]} 輪；逐頁與整份層級的審稿、驗證碼都沒動）：{os.path.join(rdir, "source_prompt.md")}'
          '\n  交給獨立審稿者（子代理或人工），結果用 import --source --reviewer=A --kind=… --file=… 匯入；畫面也改過的頁仍要 prepare --pages=頁碼 重測。')


def prepare(a, codes_out=None, deck_code_out=None, source_code_out=None):
    """codes_out：測試用的程式內掛鉤（傳入 dict 會被填成 {頁碼: 驗證碼}）；命令列沒有任何方式取得驗證碼，只能從圖片上看。"""
    deck = os.path.abspath(a.deck)
    if not os.path.exists(deck): die(f'找不到簡報：{deck}')
    out = os.path.abspath(a.out or os.path.splitext(deck)[0] + '_review'); rdir = os.path.join(out, 'readability')
    orig = Presentation(deck)
    tmp = tempfile.mkdtemp(prefix='readability_')
    try:
        copy_path = os.path.join(tmp, os.path.basename(deck)); review_copy.make_review_copy(deck, copy_path)
        info = collect(Presentation(copy_path), all_pages=True)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    if not info: die('簡報沒有任何頁面')
    if getattr(a, 'source_only', False): return _prepare_source_only(a, deck, out, rdir, orig, info, source_code_out)
    allp = sorted(info); scope = allp
    if a.pages:
        try: want = sorted({int(x) for x in a.pages.split(',') if x.strip()})
        except ValueError: die(f'--pages 要寫成逗號分隔的頁碼，例如 3,5：{a.pages}')
        bad = [p for p in want if p not in info]
        if bad: die(f'沒有第 {"、".join(map(str, bad))} 頁（共 {len(allp)} 頁）')
        scope = want
    pages = [p for p in scope if info[p]['kind'] == 'content']; vis_pages = [p for p in scope if info[p]['kind'] != 'content']
    leaks = find_leaks(orig, info)
    if leaks:
        print(f'✖ 畫面文字與備忘稿有 {LEAK_WINDOW} 字以上完全相同的片段，審稿資料沒有產生（可能是備忘稿外洩到畫面，或畫面照念備忘稿）：', file=sys.stderr)
        for p, w in leaks: print(f'  第 {p} 頁：「{w}」', file=sys.stderr)
        print('請確認後改寫畫面文字或備忘稿其中一邊，再重跑。', file=sys.stderr); sys.exit(3)
    os.makedirs(rdir, exist_ok=True)
    imgs, _ = review_copy.render_images(deck, rdir, dpi=a.dpi, prefix='p')
    names = {int(os.path.basename(f)[1:-4]): f for f in imgs}
    for n, f in names.items():
        if n not in scope: os.remove(f)
    miss = [p for p in scope if p not in names]
    if miss: die(f'第 {"、".join(map(str, miss))} 頁的圖片渲染失敗，沒有圖就無法審稿與蓋驗證碼；請先排除轉檔問題')
    try:
        import PIL  # noqa: F401
    except Exception: die('需要 Pillow 才能在圖片上蓋驗證碼（pip install Pillow）；沒有它就無法產生審稿資料')
    codes = {}
    for p in scope:
        codes[p] = make_code(); stamp_code(names[p], codes[p])
    if codes_out is not None: codes_out.update(codes)
    open(os.path.join(rdir, 'input.md'), 'w', encoding='utf-8').write(build_input(info, pages, vis_pages, names, rdir))
    reviewers = ['A'] + (['B'] if a.reviewers == 2 else [])
    # v10.36：沒帶 --audience 時沿用上一次紀錄的觀眾設定（原本 --pages 重測會悄悄變回預設觀眾，多判出「部分懂」）
    try: _oa = str(json.load(open(os.path.join(out, 'readability_result.json'), encoding='utf-8')).get('audience') or '')
    except Exception: _oa = ''
    auds = {'A': a.audience or _oa or DEFAULT_AUDIENCE, 'B': PEER_AUDIENCE}
    if _oa and not a.audience and _oa != DEFAULT_AUDIENCE: print(f'觀眾設定沿用上一次：{_oa}（要改就加 --audience=…）')
    if a.pages and a.audience and _oa and a.audience != _oa: print(f'⚠ 這次的觀眾設定和上一次不同（上一次：{_oa}）：沒重測的頁仍是用舊設定審的；要全份一致就不要加 --pages，整份重審')
    for f in os.listdir(rdir):
        if f.startswith('prompt') and f.endswith('.md'): os.remove(os.path.join(rdir, f))
    pfiles = []
    for r in reviewers:
        fn = 'prompt.md' if len(reviewers) == 1 else f'prompt_{r}.md'
        open(os.path.join(rdir, fn), 'w', encoding='utf-8').write(build_prompt(r, auds[r], os.path.join(rdir, 'input.md'), pages, vis_pages)); pfiles.append(os.path.join(rdir, fn))
    # 驗收紀錄
    res_path = os.path.join(out, 'readability_result.json'); old = None
    if os.path.exists(res_path):
        try: old = json.load(open(res_path, encoding='utf-8'))
        except Exception: old = None
        shutil.copy2(res_path, os.path.join(out, 'readability_result.prev.json'))
    prev = (old or {}).get('pages', {})
    keep_others = bool(a.pages) and bool(old) and old.get('version') == RECORD_VERSION and old.get('reviewers') == reviewers
    res = {'version': RECORD_VERSION, 'deck': os.path.basename(deck), 'audience': auds['A'], 'reviewers': reviewers,
           'reviewer_audiences': {r: auds[r] for r in reviewers}, 'pages': {}}
    for p in allp:
        k = str(p); pv = prev.get(k, {})
        if p in scope:
            salt = secrets.token_hex(8)
            res['pages'][k] = {'kind': info[p]['kind'], 'hash': info[p]['hash'], 'round': pv.get('round', 0) + 1, 'code_salt': salt, 'code_sha': code_hash(codes[p], salt),
                               'reviews': {r: empty_review(info[p]['kind']) for r in reviewers},
                               'planned': pv.get('planned', ''), 'verdict': '', 'fix': ''}
        elif keep_others and k in prev:
            res['pages'][k] = pv
    # v10.14（B）：把規格檔的 meta.deckTerms 清單鍵與「審稿者標過看不懂的詞」記進驗收紀錄。--pages 重測會清空該頁的審稿，被標過的詞先存進 flagged_terms，
    # 才不會因為重測時畫面改了、這次沒再被標而消失；verify 要求這些詞都在清單裡（清單才有就地註解、術語預算、命名一致檢查）。沒給 --spec（build.js 路線）＝不檢查。
    _dt = None
    if getattr(a, 'spec', None):
        _m = json.load(open(a.spec, encoding='utf-8')).get('meta') or {}
        _dt = sorted(_m['deckTerms']) if isinstance(_m.get('deckTerms'), dict) else []
    elif keep_others and old: _dt = old.get('deck_terms')
    _fl = list(old.get('flagged_terms') or []) if old and old.get('version') == RECORD_VERSION else []
    for _p in scope:
        for _rv in ((prev.get(str(_p), {}).get('reviews')) or {}).values():
            _fl += [str(t) for t in (_rv.get('unclear_terms') or []) if str(t).strip()]
    res['deck_terms'] = _dt; res['flagged_terms'] = list(dict.fromkeys(_fl))
    # v9.33：整份層級審稿（標題串讀、核心訊息、預期的問與答）；--pages 重測時，標題與重點句沒變就保留上次的審稿
    qs = _read_questions(getattr(a, 'questions', None)); key = (getattr(a, 'key', None) or '').strip(); od = (old or {}).get('deck')
    if keep_others and od: key = key or od.get('key', ''); qs = qs or od.get('questions', [])
    brs = _read_bridges(a, info)
    if keep_others and od and not (getattr(a, 'spec', None) or getattr(a, 'bridges', None)): brs = od.get('bridges', [])   # --pages 重測沒再給 --spec 時沿用上次的過場
    deck_files = []
    if keep_others and od and od.get('hash') == deck_hash(info, key, qs, brs) and set((od.get('reviews') or {})) == set(reviewers): res['deck'] = od
    else:
        stuck = deck_unresolved(od) if od else []
        asked = bool((od or {}).get('decision') or (od or {}).get('user_ok')); auto = bool(stuck) and not asked and auto_ok(od)   # 議題 #35：一次授權
        if stuck and not asked and not auto:   # v10.2.0（A4）：未決問題要先問使用者，不能自己修了就重審
            print(f'✖ 整份層級審稿第 {od.get("round", 1)} 輪還有未決問題，沒有使用者的決定就不能重審：', file=sys.stderr)
            for x in stuck[:8]: print('    - ' + x, file=sys.stderr)
            if (od.get('auto_fix') or {}).get('text') and deck_repeated(od): print('  使用者授權過照建議修，但下面的問題修過一次仍沒解決，要停下來問他：' + '；'.join(deck_repeated(od)[:4]), file=sys.stderr)
            print('  先把「修不修」的決策題問使用者（每題寫出建議怎麼修、不修的後果），拿到回覆後把使用者的原話記下：'
                  '\n    readability_review.py import 簡報.pptx --deck --decision="使用者原話"（決定修；至少 6 字）'
                  '\n    readability_review.py import 簡報.pptx --deck --user-ok="使用者原話"（決定保留；至少 6 字）'
                  '\n    使用者另外同意「之後同類的問題照建議修、交付時一次告訴他」時，再加 --auto-fix="使用者原話"（從下一輪起生效）'
                  '\n  記下之後再 prepare 重審；不可代替使用者填寫。紀錄沒有被動。', file=sys.stderr); sys.exit(3)
        d, dcode = new_deck(info, key, qs, reviewers, od, brs); res['deck'] = d
        if auto:   # 記下這一輪依授權修了什麼，交付時一次列給使用者
            was = od.get('heads') or {}
            edits = [{'page': int(p), 'before': was.get(p) or [], 'after': d['heads'].get(p) or []} for p in sorted(set(was) | set(d['heads']), key=int) if was.get(p) != d['heads'].get(p)]
            d['auto_history'].append({'round': od.get('round', 1), 'items': stuck, 'edits': edits})
            print(f'第 {od.get("round", 1)} 輪的 {len(stuck)} 項未決問題依使用者的授權直接修正並重審；交付時會列出。要保留不修、增減頁數、刪內容、改核心訊息或缺資料時，仍要先問使用者')
        if deck_code_out is not None: deck_code_out.append(dcode)
        open(os.path.join(rdir, 'deck_input.md'), 'w', encoding='utf-8').write(build_deck_input(info, d, dcode)); deck_files = ['deck_input.md']
        for f in os.listdir(rdir):
            if f.startswith('deck_prompt') and f.endswith('.md'): os.remove(os.path.join(rdir, f))
        for r in reviewers:
            fn = 'deck_prompt.md' if len(reviewers) == 1 else f'deck_prompt_{r}.md'
            open(os.path.join(rdir, fn), 'w', encoding='utf-8').write(build_deck_prompt(r, auds[r], os.path.join(rdir, 'deck_input.md'), len(qs), len(brs), len(d.get('prev_items') or []))); deck_files.append(fn)
    # v10.25（D）：原文比對（有原文才做）；--pages 重測時，畫面、備忘稿、原文都沒變就保留上次的比對
    srcs = _source_paths(a); osrc = (old or {}).get('source') if old and old.get('version') == RECORD_VERSION else None
    if not srcs and keep_others and osrc: srcs = [p_ for p_ in osrc.get('paths', []) if os.path.isfile(p_)]
    src_files = []
    if srcs:
        notes = _deck_notes(orig)
        if keep_others and osrc and osrc.get('hash') == source_hash(info, notes, srcs): res['source'] = osrc
        else:
            sd, scode = new_source(info, notes, srcs, osrc); res['source'] = sd
            if source_code_out is not None: source_code_out.append(scode)
            open(os.path.join(rdir, 'source_input.md'), 'w', encoding='utf-8').write(build_source_input(info, notes, srcs, scode))
            open(os.path.join(rdir, 'source_prompt.md'), 'w', encoding='utf-8').write(build_source_prompt(os.path.join(rdir, 'source_input.md')))
            src_files = ['source_prompt.md']
    else:
        for f in ('source_input.md', 'source_prompt.md'):
            if os.path.exists(os.path.join(rdir, f)): os.remove(os.path.join(rdir, f))
    json.dump(res, open(res_path, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
    pack = make_pack(out, rdir, pages, vis_pages, names, info, reviewers, auds, deck_files) if a.pack else None
    spack = make_source_pack(out, rdir) if a.pack and src_files else None
    if a.pack and not src_files and os.path.exists(os.path.join(out, 'review_packet_source.zip')): os.remove(os.path.join(out, 'review_packet_source.zip'))   # 舊的驗證碼已失效
    print(f'審稿資料已準備：{rdir}（內容頁 {len(pages)} 頁＋只查視覺 {len(vis_pages)} 頁；審稿者 {"、".join(reviewers)}；已移除備忘稿小字與備忘稿欄；交付檔不變）')
    for f in pfiles: print(f'  審稿者指令：{f}')
    print(f'  驗收紀錄：{res_path}')
    if pack: print(f'  待審包：{pack}（自成一包，不含紀錄與備忘稿）')
    if spack: print(f'  原文比對的待審包：{spack}（含原文與備忘稿：要交給另一位審稿者，不可和上面那包一起上傳）')
    if src_files: print(f'  原文比對指令：{os.path.join(rdir, "source_prompt.md")}（含原文與備忘稿，不放進逐頁的待審包；交給另一位獨立審稿者，結果用 import --source --reviewer=A --kind=… --file=… 匯入）')
    elif not res.get('source'): print('  原文比對：沒做（沒給 --source，規格檔也沒有 meta.source）；素材是逐字稿、論文、文章等有原文的簡報要做')
    print('下一步（審稿者必須獨立於你：子代理或人工；你自己審不算，也沒有任何豁免，沒通過驗收就沒有交付檔）：'
          '\n  A. 有子代理工具：每位審稿者各開一個子代理，把指令檔交給它；把它回傳的 JSON 存成檔案，執行'
          '\n       readability_review.py import 簡報.pptx --reviewer=A --kind=子代理 --file=檔案'
          '\n  B. 沒有子代理工具：不要自己審。加 --pack 重跑 prepare 產生待審包，用 SendUserFile 把 zip 交給使用者，告訴使用者「簡報還沒驗收、不能交付」，'
          '\n     請他交給別的審稿者（真人或另外開的獨立 AI 對話）；結果 JSON 回來後執行 import --kind=人工。這時就停在這裡，不要用任何方式交付簡報。'
          '\n  C. 整份層級審稿（必做，純文字，不看圖）：20 頁內、只有一位審稿者時，把 readability/deck_prompt.md 和 A 的指令交給同一個子代理（先做這份、再看圖做逐頁，兩份 JSON 分開交），不要另開一個；結果用 import --deck --reviewer=… --kind=… --file=… 匯入（可加 --verdict=一致 --fix=…）；預期的問與答、核心訊息與過場用 prepare --questions=檔案或「題1|題2」 --key=核心訊息 --spec=規格檔 帶入（--pages 重測時沿用）；跳躍、串讀「部分懂」、過場沒接住不能只靠 fix 放行，要重審通過或用 --user-ok 記下使用者同意'
          '\n  然後：每個內容頁另填 planned（規劃表「不看備忘稿，觀眾看到什麼、得到什麼結論」那一欄）、verdict（一致／不一致）、fix（怎麼修的）；'
          '\n  有問題就補強畫面文字（不是改備忘稿），重新建置後執行 prepare --pages=頁碼 只重測被改的頁（會換新驗證碼）；全部補完執行 verify，最後用 scripts/deliver.py 簡報.pptx --spec=規格檔 交付（列出與規劃快照的差異）。')


def _parse_items(text):
    s = text.strip()
    try: v = json.loads(s)
    except ValueError:
        i, j = s.find('['), s.rfind(']')
        if i < 0 or j <= i: die('檔案裡找不到 JSON 陣列（審稿者要交回 [{"page": …}, …] 格式）')
        try: v = json.loads(s[i:j + 1])
        except ValueError as e: die(f'JSON 解析失敗：{e}')
    if isinstance(v, dict): v = v.get('pages') if isinstance(v.get('pages'), list) else [v]
    if not isinstance(v, list) or not all(isinstance(x, dict) for x in v): die('JSON 要是「每頁一個物件」的陣列')
    return v


def _fields_from_item(it, e):
    """審稿者交回的一筆結果 → (紀錄欄位 dict, None)；不合格 → (None, 原因)。import 與 verify 共用同一份邏輯，兩邊才不會各算各的（v9.29）。
    只看這一筆自己的內容（驗證碼、issues、內容頁的結論），不比對頁面指紋——那是 import 另做的事。"""
    if not hmac.compare_digest(code_hash(it.get('code'), e['code_salt']), e['code_sha']):
        return None, '驗證碼不符（要抄圖片底下條帶上的碼；沒看圖就抄不出來）'
    issues = it.get('issues') if it.get('issues') is not None else []
    if not isinstance(issues, list) or not all(isinstance(i, dict) for i in issues): return None, 'issues 要是物件陣列（每項 type／severity／desc）'
    rv = {'issues': issues}
    if e['kind'] == 'content':
        if not str(it.get('conclusion', '')).strip() or it.get('understood') not in UNDERSTOOD:
            return None, 'conclusion 沒填或 understood 不是 能懂／部分懂／不懂'
        rv.update(conclusion=str(it['conclusion']), understood=it['understood'], unclear_terms=[str(x) for x in (it.get('unclear_terms') or [])], missing=str(it.get('missing') or ''))
    rv['code'] = _norm_code(it.get('code'))
    return rv, None


def _import_deck(a, res, res_path, out, deck, r):
    d = res.get('deck')
    if not isinstance(d, dict): die('驗收紀錄沒有整份層級欄位（deck）：請重新執行 prepare')
    raw_bytes = open(a.file, 'rb').read(); it = _parse_obj(raw_bytes.decode('utf-8'))
    cur = collect(Presentation(deck), all_pages=True)
    if deck_hash(cur, d.get('key', ''), d.get('questions', []), d.get('bridges')) != d.get('hash'):
        print('✖ 簡報的標題或重點句在 prepare 之後被改過，整份層級審稿已過期；請重跑 prepare', file=sys.stderr); return 3
    rv, why = _deck_fields(it, d)
    if why: print(f'✖ 整份層級結果沒有匯入：{why}', file=sys.stderr); return 3
    if a.verdict and a.verdict not in VERDICTS: die(f'--verdict 只能是 {"、".join(VERDICTS)}')
    uok = (getattr(a, 'user_ok', None) or '').strip()
    if uok and len(uok.replace(' ', '')) < 6: die('--user-ok 要寫使用者同意保留的原話（至少 6 字），不是代填的「同意」')
    if (getattr(a, 'decision', None) or '').strip() and len(a.decision.replace(' ', '')) < 6: die('--decision 要寫使用者決定的原話（至少 6 字），不是代填的「好」')
    rawdir = os.path.join(out, 'readability_raw'); os.makedirs(rawdir, exist_ok=True)
    raw_name = f'deck{r}_{len([f for f in os.listdir(rawdir) if f.startswith("deck" + r + "_")]) + 1}.json'; open(os.path.join(rawdir, raw_name), 'wb').write(raw_bytes)
    rv.update(kind=a.kind, raw=raw_name, raw_sha=hashlib.sha1(raw_bytes).hexdigest()); d['reviews'][r] = rv
    if a.verdict: d['verdict'] = a.verdict
    if a.fix: d['fix'] = a.fix
    if uok: d['user_ok'] = uok
    dec = (getattr(a, 'decision', None) or '').strip()
    if dec: d['decision'] = dec
    json.dump(res, open(res_path, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
    todo = [x for x in res['reviewers'] if not (d['reviews'].get(x) or {}).get('kind')]
    print(f'已匯入整份層級審稿：審稿者 {r}（{a.kind}）；串讀＝{rv["story_ok"]}；原始檔存為 {os.path.join(rawdir, raw_name)}')
    if todo: print(f'  整份層級還沒有結果的審稿者：{"、".join(todo)}')
    return 0


def _record_decision(a, res, res_path):
    """import --deck --decision／--user-ok（不帶 --file）：只記下使用者對整份層級未決問題的原話（v10.2.0，A4）。"""
    d = res.get('deck')
    if not isinstance(d, dict): die('驗收紀錄沒有整份層級欄位（deck）：請重新執行 prepare')
    auto = (getattr(a, 'auto_fix', None) or '').strip()
    if auto and auto != 'off':
        if len(auto.replace(' ', '')) < 6: die('--auto-fix 要寫使用者授權的原話（至少 6 字），不是代填的「同意」或「好」')
        if not deck_unresolved(d): die('--auto-fix 只在審稿有未決問題、問過使用者之後才能記：現在沒有未決問題，不需要授權')
    for name, val in (('decision', getattr(a, 'decision', None)), ('user_ok', getattr(a, 'user_ok', None))):
        val = (val or '').strip()
        if not val: continue
        if len(val.replace(' ', '')) < 6: die(f'--{name.replace("_", "-")} 要寫使用者的原話（至少 6 字），不是代填的「同意」或「好」')
        d[name] = val
    if auto: d['auto_fix'] = None if auto == 'off' else {'text': auto, 'round': d.get('round', 1)}
    json.dump(res, open(res_path, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
    left = deck_unresolved(d)
    print('已記下使用者對整份層級的決定' + (f'（目前仍有 {len(left)} 項未決問題，修改後重審；保留的話交付摘要會列出使用者原話）' if left else '') + f'：{(d.get("decision") or "")[:40]} {(d.get("user_ok") or "")[:40]}'.rstrip())
    if auto: print('已收回授權：之後每一輪的未決問題都要問使用者' if auto == 'off' else f'已記下使用者的授權（從下一輪起生效）：{auto[:60]}' + ('' if d.get('decision') or d.get('user_ok') else '；這一輪的問題仍要另外記 --decision 或 --user-ok'))
    return 0


def _fill_fields(a, target, what):
    """補填 planned／verdict／fix：只改使用者在命令列給的欄位。"""
    given = {k: (getattr(a, k, None) or '').strip() for k in ('planned', 'verdict', 'fix')}
    given['kept'] = (getattr(a, 'keep', None) or '').strip()
    given['user_ok'] = (getattr(a, 'user_ok', None) or '').strip() if what != '整份層級' else ''   # 整份層級的 user_ok 由 _record_decision 處理
    given = {k: v for k, v in given.items() if v}
    if not given: die(f'{what}：要給 --verdict、--fix（逐頁另可給 --planned、--user-ok）至少一個')
    if 'user_ok' in given:   # 議題 #14
        if len(given['user_ok'].replace(' ', '')) < 6: die('--user-ok 要寫使用者同意保留的原話（至少 6 字），不是代填的「同意」')
        if not any((v or {}).get('understood') == '部分懂' for v in (target.get('reviews') or {}).values()): die('--user-ok 用在逐頁時，只能用在審稿者判「部分懂」的頁；這一頁沒有。「不懂」一定要補強畫面後重審')
    if 'kept' in given:
        if what == '整份層級': die('--keep 只用在逐頁（--page=N）：整份層級的未決問題由使用者決定（--decision 或 --user-ok）')
        if not any((v or {}).get('issues') or str((v or {}).get('missing') or '').strip(' 。.') not in ('', '無', '沒有', 'none', 'None') for v in (target.get('reviews') or {}).values()): die('--keep 只用在審稿者提出的視覺問題（issues）或缺漏（missing）；這一頁兩者都沒有。看不懂、部分懂、看不懂的詞是觀眾感受，要補強畫面並寫 --fix')
        if len(re.sub(r'\s+', '', given['kept'])) < KEEP_MIN: die(f'--keep 要寫證據（至少 {KEEP_MIN} 字）：審稿者說了什麼、拿什麼查證（素材原文、實際數字、渲染圖）、查到什麼')
    if 'verdict' in given and given['verdict'] not in VERDICTS: die(f'--verdict 只能是 {"、".join(VERDICTS)}')
    if 'fix' in given and len(given['fix'].replace(' ', '')) < 10: die('--fix 要寫這一處自己的處理說明（至少 10 字）')
    if 'planned' in given and len(given['planned'].replace(' ', '')) < 4: die('--planned 要寫規劃表裡「觀眾看到什麼、得到什麼結論」（至少 4 字）')
    target.update(given)
    return given


def _fill_deck(a, res, res_path):
    """import --deck --verdict／--fix（不帶 --file）：補填整份層級的對照結果與修正說明（v10.10.0）。"""
    d = res.get('deck')
    if not isinstance(d, dict): die('驗收紀錄沒有整份層級欄位（deck）：請重新執行 prepare')
    if not any((v or {}).get('kind') for v in d.get('reviews', {}).values()): die('整份層級還沒有任何審稿結果：先 import --deck --reviewer --kind --file 匯入，再補填')
    if getattr(a, 'planned', None): die('--planned 只用在逐頁（--page=N）')
    given = _fill_fields(a, d, '整份層級')
    json.dump(res, open(res_path, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
    print('已補填整份層級：' + '、'.join(given))
    return 0


def _fill_page(a, res, res_path, deck):
    """import --page=N --planned／--verdict／--fix：逐頁補填（v10.10.0）。該頁要已有審稿結果，簡報在 prepare 之後沒被改過。"""
    p = str(a.page); e = res['pages'].get(p)
    if not e: die(f'紀錄裡沒有第 {p} 頁（不在這次 prepare 的範圍）')
    cur = collect(Presentation(deck), all_pages=True)
    if a.page not in cur or cur[a.page]['hash'] != e['hash']: die(f'第 {p} 頁在 prepare 之後被改過，補填會對不上；請重跑 prepare')
    if not any((v or {}).get('kind') for v in e.get('reviews', {}).values()): die(f'第 {p} 頁還沒有審稿結果：先匯入審稿，再補填')
    given = _fill_fields(a, e, f'第 {p} 頁')
    json.dump(res, open(res_path, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
    print(f'已補填第 {p} 頁：' + '、'.join(given))
    return 0


def import_(a):
    deck = os.path.abspath(a.deck)
    if not os.path.exists(deck): die(f'找不到簡報：{deck}')
    out = os.path.abspath(a.out or os.path.splitext(deck)[0] + '_review'); res_path = os.path.join(out, 'readability_result.json')
    if not os.path.exists(res_path): die(f'沒有驗收紀錄（{res_path}）：請先執行 prepare')
    res = json.load(open(res_path, encoding='utf-8'))
    if res.get('version') != RECORD_VERSION: die('驗收紀錄是舊版格式，請重新執行 prepare')
    if getattr(a, 'auto_fix', None) and (not getattr(a, 'deck_level', False) or a.file or a.reviewer): die('--auto-fix 只用在整份層級、單獨記下使用者的授權：import --deck --auto-fix="使用者原話"（不帶 --reviewer、--file）')
    if getattr(a, 'deck_level', False) and not a.file and not a.reviewer and (getattr(a, 'decision', None) or getattr(a, 'user_ok', None) or getattr(a, 'auto_fix', None)):
        rc = _record_decision(a, res, res_path)
        return _fill_deck(a, res, res_path) if rc == 0 and (a.verdict or a.fix) else rc
    if getattr(a, 'keep', None) and getattr(a, 'page', None) is None: die('--keep 只用在逐頁（--page=N）：整份層級的未決問題由使用者決定（--decision 或 --user-ok），原文比對用 --source --fix 或 --user-ok')
    if getattr(a, 'source_level', False): return _import_source(a, res, res_path, out, deck)
    if getattr(a, 'page', None) is not None: return _fill_page(a, res, res_path, deck)
    if getattr(a, 'deck_level', False) and not a.file and not a.reviewer and (a.verdict or a.fix or a.planned): return _fill_deck(a, res, res_path)
    r = (a.reviewer or '').upper()
    if r not in res['reviewers']: die(f'--reviewer 要是 {"、".join(res["reviewers"])} 其中之一')
    if a.kind not in KINDS: die('--kind 只能是「子代理」或「人工」。主代理自己審沒有獨立性，不能匯入；沒有獨立審稿者就用 prepare --pack 交給使用者')
    if not a.file or not os.path.exists(a.file): die(f'找不到審稿結果檔：{a.file}（匯入審稿結果要給 --reviewer、--kind、--file；只記使用者決定時用 --deck 加 --decision 或 --user-ok，不帶 --file）')
    if getattr(a, 'deck_level', False): return _import_deck(a, res, res_path, out, deck, r)
    raw_bytes = open(a.file, 'rb').read(); items = _parse_items(raw_bytes.decode('utf-8'))
    cur = collect(Presentation(deck), all_pages=True)
    rawdir = os.path.join(out, 'readability_raw'); os.makedirs(rawdir, exist_ok=True)
    n = len([f for f in os.listdir(rawdir) if f.startswith(r + '_')]) + 1
    raw_name = f'{r}_{n}.json'; open(os.path.join(rawdir, raw_name), 'wb').write(raw_bytes)
    raw_sha = hashlib.sha1(raw_bytes).hexdigest()
    done, skipped = [], []
    for it in items:
        try: p = int(it.get('page'))
        except (TypeError, ValueError): skipped.append(('?', f'沒有有效的 page：{str(it)[:40]}')); continue
        e = res['pages'].get(str(p))
        if not e: skipped.append((p, '紀錄裡沒有這一頁（不在這次 prepare 的範圍）')); continue
        if p not in cur or cur[p]['hash'] != e['hash']: skipped.append((p, '簡報在 prepare 之後被改過，這頁的審稿已過期；請重跑 prepare')); continue
        rv, why = _fields_from_item(it, e)
        if why: skipped.append((p, why)); continue
        rv.update(kind=a.kind, raw=raw_name, raw_sha=raw_sha)
        e['reviews'][r] = rv; done.append(p)
    json.dump(res, open(res_path, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
    todo = [int(p) for p, e in res['pages'].items() if not (e['reviews'].get(r) or {}).get('kind')]
    print(f'已匯入審稿者 {r}（{a.kind}）的結果：{len(done)} 頁；原始檔存為 {os.path.join(rawdir, raw_name)}')
    for p, why in skipped: print(f'  ✖ 第 {p} 頁沒有匯入：{why}', file=sys.stderr)
    if todo: print(f'  審稿者 {r} 還沒有結果的頁：{"、".join(map(str, sorted(todo)))}')
    return 3 if skipped else 0


def verify(a):
    deck = os.path.abspath(a.deck)
    if not os.path.exists(deck): die(f'找不到簡報：{deck}')
    out = os.path.abspath(a.out or os.path.splitext(deck)[0] + '_review'); res_path = os.path.join(out, 'readability_result.json')
    cur = collect(Presentation(deck), all_pages=True)
    if not cur: print('簡報沒有任何頁面，審稿驗收不適用'); return 0
    problems, res = [], None
    if not os.path.exists(res_path):
        problems.append(f'沒有審稿驗收紀錄（{res_path}）：請先執行 readability_review.py prepare，完成審稿並匯入結果')
    else:
        try: res = json.load(open(res_path, encoding='utf-8'))
        except Exception as e: problems.append(f'驗收紀錄不是有效的 JSON：{res_path}（{e}）')
    if res is not None and res.get('version') != RECORD_VERSION:
        problems.append('驗收紀錄是舊版格式（沒有審稿者類型與驗證碼），不能用來驗收：請重新執行 prepare，並用 import 匯入審稿結果'); res = None
    half, half2 = [], []   # 議題 #14：仍「部分懂」、沒有使用者同意保留的頁（第 1 輪、第 2 輪起）
    agg = {'kind': [], 'code': [], 'raw': [], 'xref': []}   # 類型、驗證碼、原始檔、與原始檔不一致的問題常常整份一起出現，合併成一行
    raw_cache = {}   # 原始檔路徑 → 解析後的結果陣列（None＝讀不出來）
    fixbook, fix_short, fix_noterm = {}, [], []   # v10.2.0（C2）：各頁修正說明（正規化後 → 頁碼）、太短的頁、有看不懂的詞卻沒點名的頁
    if res is not None:
        reviewers = res.get('reviewers') or []; pages = res.get('pages') or {}
        if not reviewers: problems.append('驗收紀錄沒有審稿者清單（reviewers），請重新執行 prepare')
        for p, c in sorted(cur.items()):
            e = pages.get(str(p))
            if not e: problems.append(f'第 {p} 頁沒有驗收紀錄：請執行 prepare --pages={p}（或不帶 --pages 全部重測）'); continue
            if e.get('hash') != c['hash'] or e.get('kind') != c['kind']: problems.append(f'第 {p} 頁在審稿後被改過（紀錄已過期）：請重測 prepare --pages={p}'); continue
            content = c['kind'] == 'content'
            revs = e.get('reviews') or {}; terms = []; cannot = False; partial = False; incomplete = []
            for r in reviewers:
                rv = revs.get(r) or {}
                done = (str(rv.get('conclusion', '')).strip() and rv.get('understood') in UNDERSTOOD) if content else bool(rv.get('kind'))
                if not done: incomplete.append(r); continue
                if rv.get('kind') not in KINDS: agg['kind'].append((p, r, rv.get('kind')))
                try: ok = hmac.compare_digest(code_hash(rv.get('code'), e['code_salt']), e['code_sha'])
                except Exception: ok = False
                if not ok: agg['code'].append((p, r))
                rp = os.path.join(out, 'readability_raw', os.path.basename(str(rv.get('raw') or '')))
                raw_ok = bool(rv.get('raw')) and os.path.isfile(rp) and hashlib.sha1(open(rp, 'rb').read()).hexdigest() == rv.get('raw_sha')
                if not raw_ok: agg['raw'].append((p, r))
                else:   # v9.29：原始檔沒被動過，再拿原始檔重算這頁的紀錄欄位，核對紀錄有沒有被手改（只改紀錄、不動原始檔，上面的指紋檢查發現不了）
                    if rp not in raw_cache:
                        try: raw_cache[rp] = _parse_items(open(rp, 'rb').read().decode('utf-8'))
                        except (SystemExit, UnicodeDecodeError): raw_cache[rp] = None
                    want = None
                    for it in (raw_cache[rp] or []):   # 與 import 相同：同一頁有多筆時，最後一筆合格的算數
                        try: same = int(it.get('page')) == p
                        except (TypeError, ValueError): same = False
                        if not same: continue
                        f, why = _fields_from_item(it, e)
                        if f is not None: want = f
                    if want is None: agg['xref'].append((p, r, '原始檔裡找不到這頁合格的結果'))
                    else:
                        diff = [k for k in want if rv.get(k) != want[k]]
                        if diff: agg['xref'].append((p, r, '、'.join(diff)))
                if rv.get('understood') == '不懂': cannot = True
                if rv.get('understood') == '部分懂': partial = True
                terms += [str(t) for t in (rv.get('unclear_terms') or []) if str(t).strip()]
            if incomplete:
                problems.append(f'第 {p} 頁審稿者 {"、".join(incomplete)} 還沒有結果：交給獨立審稿者（子代理或人工）後用 import 匯入' + ('' if content else '（非內容頁，只查視覺）')); continue
            must = [str(i.get('desc', ''))[:30] for r in reviewers for i in ((revs.get(r) or {}).get('issues') or []) if isinstance(i, dict) and i.get('severity') == '必修']
            kp = str(e.get('kept', '')).strip()   # v10.36：查證後保留，只能抵視覺必修；看不懂、部分懂、看不懂的詞照舊要 fix
            if kp:
                fixbook.setdefault(re.sub(r'\s+', '', kp).casefold(), []).append((p, kp))
                if len(re.sub(r'\s+', '', kp)) < KEEP_MIN: problems.append(f'第 {p} 頁的保留證據（kept）少於 {KEEP_MIN} 個字：寫明審稿者說了什麼、拿什麼查證、查到什麼')
            if must and not kp and not str(e.get('fix', '')).strip(): problems.append(f'第 {p} 頁有視覺必修問題（{"；".join(dict.fromkeys(must))}）但沒有修正說明（fix）：修正後用 prepare --pages={p} 重看，並寫明怎麼修的；查證後確定是審稿者看錯，用 import --page={p} --keep=證據')
            if not content: continue
            if not str(e.get('planned', '')).strip(): problems.append(f'第 {p} 頁沒有填規劃結論（planned），無法對照')
            if e.get('verdict') not in VERDICTS: problems.append(f'第 {p} 頁尚未解決：對照結果（verdict）是「{e.get("verdict") or "未填"}」，要寫「一致」或「已修正後一致」')
            if cannot: problems.append(f'第 {p} 頁仍有審稿者看不懂（understood＝不懂）：補強畫面文字後，重測 prepare --pages={p}')
            if partial and not cannot and not str(e.get('user_ok', '')).strip(): (half2 if e.get('round', 1) >= 2 else half).append(p)
            if partial and not str(e.get('fix', '')).strip(): problems.append(f'第 {p} 頁有審稿者只看懂一部分（understood＝部分懂）但沒有修正說明（fix）：補強畫面文字並說明怎麼修，或寫明為何接受')
            if terms and not str(e.get('fix', '')).strip(): problems.append(f'第 {p} 頁有看不懂的詞（{"、".join(dict.fromkeys(terms))}）但沒有修正說明（fix）：補上原位註解並說明，或寫明為何不需要')
            fx = str(e.get('fix', '')).strip()
            if fx:   # v10.2.0（C2）：fix 不能多頁共用、不能太短、有看不懂的詞時要點名（多頁填同一句通用說明就能過關，驗收紀錄等於沒有）
                fixbook.setdefault(re.sub(r'\s+', '', fx).casefold(), []).append((p, fx))
                if len(re.sub(r'\s+', '', fx)) < FIX_MIN: fix_short.append(p)
                tl = list(dict.fromkeys(terms))
                if tl and not any(re.sub(r'\s+', '', t).casefold() in re.sub(r'\s+', '', fx).casefold() for t in tl): fix_noterm.append((p, tl))
    if half: problems.append(f'第 {"、".join(map(str, half))} 頁審稿者只看懂一部分（部分懂），還沒重審過：先補強畫面文字，重新建置後 prepare --pages={",".join(map(str, half))} 重審；只寫 fix 不能放行')
    if half2: problems.append(f'第 {"、".join(map(str, half2))} 頁重審後仍是「部分懂」：不能由你自己放行。把這幾頁集中成一次問使用者（每頁寫審稿者卡在哪裡、改過什麼、再改會怎麼改）；同意保留就逐頁用 import --page=頁碼 --user-ok="使用者原話" 記下，要改就改完重審')
    for k, ps in fixbook.items():
        if len(ps) > 1: problems.append(f'第 {"、".join(str(x[0]) for x in ps)} 頁的修正說明（fix）完全相同（「{ps[0][1][:24]}」）：每頁的 fix 要寫這一頁自己的情況，不能多頁共用同一句')
    if fix_short: problems.append(f'第 {"、".join(str(x) for x in fix_short)} 頁的修正說明（fix）少於 {FIX_MIN} 個字：寫明這頁怎麼修的，或為何接受')
    for p, tl in fix_noterm: problems.append(f'第 {p} 頁有看不懂的詞（{"、".join(tl)}），但 fix 沒有提到其中任何一個：fix 要點名這些詞，說明補了什麼原位註解或為何不需要')
    if res is not None and res.get('deck_terms') is not None:   # v10.14（B）、v10.15：審稿者標過看不懂、且出現在 2 個以上內容頁畫面的詞，要在 meta.deckTerms 清單裡；只出現一頁的詞由 C2（fix 點名）處理
        _nm = lambda t: re.sub(r'\s+', '', str(t)).casefold()
        _all = list(dict.fromkeys(list(res.get('flagged_terms') or []) + [str(t) for pg in (res.get('pages') or {}).values() for rv in (pg.get('reviews') or {}).values() for t in (rv.get('unclear_terms') or []) if str(t).strip()]))
        _scr = [_nm(''.join(c['text'])) for c in cur.values() if c['kind'] == 'content']   # 現場算：這個詞出現在幾個內容頁的畫面（不含備忘稿）；不存進紀錄，舊紀錄也適用
        _cnt = lambda t: sum(1 for x in _scr if _nm(t) in x)
        _miss = [t for t in _all if _cnt(t) >= TERM_PAGES and not any(_nm(k) in _nm(t) or _nm(t) in _nm(k) for k in res['deck_terms'])]
        if _miss: problems.append(f'審稿者標過看不懂、出現在 {TERM_PAGES} 個以上內容頁、但不在規格檔 meta.deckTerms 清單裡的詞（{"、".join(_miss[:8])}{"…" if len(_miss) > 8 else ""}）：把它們加進清單（每個詞一句白話解釋，第一次出現的那頁畫面要有原位註解；清單才擋得下沒註解、命名不一），重建後用 prepare --spec=規格檔 --pages=頁碼 重測，讓紀錄換成新的清單；清單只管詞，不判斷註解寫得好不好，仍靠審稿；只出現在一頁的詞不用進清單，但該頁的 fix 要點名（見上一條）')
    if res is not None:   # v9.33：整份層級審稿
        d = res.get('deck')
        if not isinstance(d, dict): problems.append('驗收紀錄沒有整份層級審稿（deck 欄）：請重新執行 prepare，並用 import --deck 匯入整份層級審稿結果')
        elif not d.get('bridges') and sum(1 for c in cur.values() if c['kind'] == 'content') >= 2:
            problems.append('整份層級審稿沒有帶過場（v10.1.0 必修）：用 prepare --spec=規格檔（build.js 路線用 --bridges=檔案）重新準備，讓審稿者檢查每一頁留下的問題有沒有被下一頁接住')
        elif deck_hash(cur, d.get('key', ''), d.get('questions', []), d.get('bridges')) != d.get('hash'): problems.append('整份層級審稿已過期（審稿後標題或重點句被改過）：請重新執行 prepare 並重審整份層級')
        else: problems += _verify_deck(d, res.get('reviewers') or [], out)
    if res is not None and isinstance(res.get('source'), dict):   # v10.25（D）：原文比對（prepare 時有原文才有這欄）
        sd = res['source']; miss = [p_ for p_ in sd.get('paths', []) if not os.path.isfile(p_)]
        if miss: problems.append(f'原文比對的原文檔不見了（{"、".join(miss)}）：放回原處，或重新 prepare')
        elif source_hash(cur, _deck_notes(Presentation(deck)), sd['paths']) != sd.get('hash'): problems.append('原文比對已過期（審稿後畫面、備忘稿或原文被改過）：請重新執行 prepare 並重審原文比對（只改了備忘稿時用 prepare --source-only，不動逐頁審稿）')
        else: problems += _verify_source(sd, out)
    pg = lambda xs: '、'.join(str(x) for x in dict.fromkeys(p for p, *_ in xs))
    if agg['kind']: problems.append(f'第 {pg(agg["kind"])} 頁的審稿者類型（kind）不是「子代理」或「人工」（例：{agg["kind"][0][2]!r}）：主代理自己審不算，要交給獨立審稿者後用 import 匯入')
    if agg['code']: problems.append(f'第 {pg(agg["code"])} 頁的驗證碼不符：驗證碼印在審稿圖片底下，審稿者沒看圖就抄不出來；請用 import 匯入真正的審稿結果')
    if agg['xref']: problems.append(f'第 {pg(agg["xref"])} 頁的驗收紀錄與審稿原始檔不一致（例：第 {agg["xref"][0][0]} 頁審稿者 {agg["xref"][0][1]} 的 {agg["xref"][0][2]}）：審稿結果不能直接改紀錄；要改請審稿者重審，並用 import 重新匯入')
    if agg['raw']: problems.append(f'第 {pg(agg["raw"])} 頁的審稿原始檔不在或被改過（應由 import 存進 readability_raw/）：請重新 import')
    for m in dict.fromkeys(problems): print('必修', m)
    if problems:
        print(f'審稿驗收未通過：{len(set(problems))} 項必修'); return 3
    nc = sum(1 for c in cur.values() if c['kind'] == 'content')
    who = '、'.join(f'{r}（{"／".join(dict.fromkeys(e["reviews"][r]["kind"] for e in res["pages"].values() if r in e["reviews"]))}）' for r in res['reviewers'])
    print(f'審稿驗收通過（內容頁 {nc} 頁＋只查視覺 {len(cur) - nc} 頁；審稿者 {who}；觀眾：{res.get("audience", "")}）')
    return 0


def main():
    ap = argparse.ArgumentParser(description='審稿驗收工具（prepare：準備審稿資料；import：匯入審稿結果；verify：檢查驗收紀錄）')
    sp = ap.add_subparsers(dest='cmd', required=True)
    p1 = sp.add_parser('prepare'); p1.add_argument('deck'); p1.add_argument('--out'); p1.add_argument('--audience')
    p1.add_argument('--pages'); p1.add_argument('--reviewers', type=int, choices=(1, 2), default=1); p1.add_argument('--dpi', type=int, default=80); p1.add_argument('--pack', action='store_true'); p1.add_argument('--questions'); p1.add_argument('--key'); p1.add_argument('--spec'); p1.add_argument('--bridges'); p1.add_argument('--source'); p1.add_argument('--source-only', dest='source_only', action='store_true')
    p3 = sp.add_parser('import'); p3.add_argument('deck'); p3.add_argument('--out'); p3.add_argument('--reviewer'); p3.add_argument('--kind'); p3.add_argument('--file')
    p3.add_argument('--deck', dest='deck_level', action='store_true'); p3.add_argument('--verdict'); p3.add_argument('--fix'); p3.add_argument('--keep'); p3.add_argument('--user-ok', dest='user_ok'); p3.add_argument('--decision'); p3.add_argument('--auto-fix', dest='auto_fix'); p3.add_argument('--page', type=int); p3.add_argument('--planned'); p3.add_argument('--source', dest='source_level', action='store_true')
    p2 = sp.add_parser('verify'); p2.add_argument('deck'); p2.add_argument('--out')
    a = ap.parse_args()
    if a.cmd == 'prepare': prepare(a); return 0
    if a.cmd == 'import': return import_(a)
    return verify(a)


if __name__ == '__main__':
    sys.exit(main())

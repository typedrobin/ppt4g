#!/usr/bin/env python3
"""存檔後清理與結構檢查，避免 PowerPoint 開啟時出現「需要修復」。
用法：python3 fix_pptx.py deck.pptx          # 修正並覆寫
      python3 fix_pptx.py deck.pptx --check  # 只檢查，有問題時結束碼 1
修正項目：
 1. 同一張投影片內重複的圖形 id
 2. 超出範圍的陰影參數（blurRad／dist／dir／alpha）
 3. 圖表 XML 元素順序（ser 內 dPt 位置、catAx 內 tickLblSkip 位置、barChart 多餘的第 3 個 axId），以及雷達／折線圖 ser 內多餘的 invertIfNegative；複合圖表（長條＋折線）的 lineChart 缺少的 grouping（補 standard）
 4. [Content_Types].xml 中指向不存在檔案的 Override
另外：文字的語言標記（pptxgenjs 固定寫 lang="en-US"）改成 zh-TW（altLang 保留 en-US），中文才不會被當成英文做拼字檢查與朗讀；這項不算錯誤，--check 不列。
另外：母片與預設文字樣式的 hangingPunct 由 1 改 0，行尾的「，」「。」才不會凸出卡片外、碰到箭頭（v10.33）；--check 也不列。
另外：每次存檔都把檔案屬性（docProps/core.xml）的 cp:contentStatus 寫成「未驗收」；只有 deliver.py 在審稿驗收通過後，才會把交付資料夾裡的那一份改成「已驗收」。
所以拿到狀態是「未驗收」的檔案，就代表它沒經過交付關卡（--check 只檢查，不改狀態）。
"""
import sys, re, zipfile, shutil

try:
    from lxml import etree
except Exception:
    etree = None

C = 'http://schemas.openxmlformats.org/drawingml/2006/chart'
A = 'http://schemas.openxmlformats.org/drawingml/2006/main'
SER = ['idx','order','tx','spPr','invertIfNegative','pictureOptions','marker','dPt','dLbls','trendline','errBars','cat','val','shape','smooth','extLst']
CATAX = ['axId','scaling','delete','axPos','majorGridlines','minorGridlines','title','numFmt','majorTickMark','minorTickMark','tickLblPos','spPr','txPr','crossAx','crosses','crossesAt','auto','lblAlgn','lblOffset','tickLblSkip','tickMarkSkip','noMultiLvlLbl','extLst']


def lname(e):
    return etree.QName(e).localname


def reorder(parent, order):
    kids = list(parent)
    key = lambda e: order.index(lname(e)) if lname(e) in order else len(order)
    new = sorted(kids, key=key)
    if [id(k) for k in kids] == [id(k) for k in new]:
        return False
    for k in kids: parent.remove(k)
    for k in new: parent.append(k)
    return True


def fix_chart(data, stats):
    if etree is None:
        return data
    root = etree.fromstring(data)
    changed = False
    for ser in root.iter('{%s}ser' % C):
        changed |= reorder(ser, SER)
    for ser in root.iter('{%s}ser' % C):   # invertIfNegative 只有長條圖的 ser 允許；雷達圖／折線圖帶著它不符規範
        par = ser.getparent()
        if par is not None and lname(par) not in ('barChart', 'bar3DChart'):
            for bad in ser.findall('{%s}invertIfNegative' % C):
                ser.remove(bad); changed = True
    for ax in root.iter('{%s}catAx' % C):
        changed |= reorder(ax, CATAX)
    for bc in root.iter():
        if not isinstance(bc.tag, str) or not lname(bc).endswith('Chart') or lname(bc).endswith('3DChart') or lname(bc) in ('pieChart', 'doughnutChart'): continue
        axs = bc.findall('{%s}axId' % C)    # 2D 圖表只允許 2 個 axId（pptxgenjs 會多寫第 3 個）
        for extra in axs[2:]:
            bc.remove(extra); changed = True
    for lc in root.iter('{%s}lineChart' % C):   # 複合圖表（長條＋折線）裡的 lineChart，pptxgenjs 漏寫必要的 grouping；單獨的折線圖本來就有，不會被動到
        if lc.find('{%s}grouping' % C) is None:
            g = etree.Element('{%s}grouping' % C); g.set('val', 'standard'); lc.insert(0, g); changed = True
    for ac in root.iter('{%s}areaChart' % C):   # 不堆疊的面積圖（填色半透明）：補同色細外框線（2pt；使用者比較過，再粗在 PowerPoint 會像盒子），重疊時才分得出每一組。不可改成疊一組折線：Google 簡報會讓圖例重複；pptxgenjs 的面積圖不能設外框線
        for ser in ac.findall('{%s}ser' % C):
            sp = ser.find('{%s}spPr' % C); fill = sp.find('{%s}solidFill' % A) if sp is not None else None
            if fill is None or not len(fill) or fill[0].find('{%s}alpha' % A) is None: continue
            olds = sp.findall('{%s}ln' % A)
            if len(olds) == 1 and fill.getnext() is olds[0] and olds[0].get('w') == '25400':   # 已補好就不動，否則 --check 永遠回報有問題、關卡會誤擋（議題 #20）
                c0 = olds[0].find('{%s}solidFill/*' % A)
                if c0 is not None and c0.tag == fill[0].tag and c0.get('val') == fill[0].get('val') and not len(c0): continue
            for old in olds: sp.remove(old)
            ln = etree.Element('{%s}ln' % A); ln.set('w', '25400'); col = etree.SubElement(etree.SubElement(ln, '{%s}solidFill' % A), fill[0].tag); col.set('val', fill[0].get('val'))
            fill.addnext(ln); changed = True
    ch, pa = root.find('{%s}chart' % C), root.find('{%s}chart/{%s}plotArea' % (C, C))
    if pa is not None and ch.find('{%s}legend' % C) is None:   # 沒有圖例的圖表：補一個內容清空的圖例（PowerPoint、LibreOffice 看不到；Google 簡報不理會刪除項目的設定，會顯示資料名稱，拿掉的話中文會變方框）。Google 簡報要有圖例才會載入中文字型，否則類別名稱變成方框
        lg = etree.fromstring('<c:legend xmlns:c="%s" xmlns:a="%s"><c:legendPos val="b"/>%s<c:overlay val="0"/><c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="3000"><a:latin typeface="+mn-lt"/><a:cs typeface="+mn-lt"/></a:defRPr></a:pPr><a:endParaRPr lang="zh-TW"/></a:p></c:txPr></c:legend>' % (
            C, A, ''.join('<c:legendEntry><c:idx val="%d"/><c:delete val="1"/></c:legendEntry>' % i for i in range(len(list(pa.iter('{%s}ser' % C)))))))
        pa.addnext(lg); changed = True
    for ml in list(root.iter('{%s}multiLvlStrRef' % C)):   # 單層類別標籤：pptxgenjs 寫成多層（multiLvlStrRef），Google 簡報讀不到、只顯示 1 2 3；改成標準 strRef／strCache
        cache = ml.find('{%s}multiLvlStrCache' % C); lvls = cache.findall('{%s}lvl' % C) if cache is not None else []
        if len(lvls) != 1: continue
        ref = etree.Element('{%s}strRef' % C)
        fe = ml.find('{%s}f' % C)
        if fe is not None: ref.append(fe)
        sc = etree.SubElement(ref, '{%s}strCache' % C)
        for ch in cache.findall('{%s}ptCount' % C): sc.append(ch)
        for pt in lvls[0].findall('{%s}pt' % C): sc.append(pt)
        ml.getparent().replace(ml, ref); changed = True
    if changed:
        stats['chart'] += 1
        return etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)
    return data


def bad_shadow(s):
    def num(a):
        m = re.search(a + r'="([^"]*)"', s)
        try: return float(m.group(1)) if m else None
        except ValueError: return float('inf')
    b, d, r, al = num('blurRad'), num('dist'), num('dir'), None
    m = re.search(r'<a:alpha val="([^"]*)"', s)
    try: al = float(m.group(1)) if m else None
    except ValueError: al = float('inf')
    return ((b is not None and not (0 <= b <= 1e8)) or (d is not None and not (0 <= d <= 1e8))
            or (r is not None and not (0 <= r < 21600000)) or (al is not None and not (0 <= al <= 100000)))


def fix_slide(t, stats):
    ids = [int(x) for x in re.findall(r'<p:cNvPr id="(\d+)"', t)]
    nxt, seen = (max(ids) + 1 if ids else 1), set()
    def rep(m):
        nonlocal nxt
        i = int(m.group(1))
        if i in seen:
            stats['id'] += 1; i = nxt; nxt += 1
        seen.add(i)
        return '<p:cNvPr id="%d"' % i
    t = re.sub(r'<p:cNvPr id="(\d+)"', rep, t)
    def shd(m):
        s = m.group(0)
        if bad_shadow(s):
            stats['shadow'] += 1
            s = re.sub(r'blurRad="[^"]*"', 'blurRad="228600"', s)
            s = re.sub(r'dist="[^"]*"', 'dist="76200"', s)
            s = re.sub(r'dir="[^"]*"', 'dir="5400000"', s)
            s = re.sub(r'<a:alpha val="[^"]*"/>', '<a:alpha val="16000"/>', s)
        return s
    t = re.sub(r'<a:outerShdw[^>]*>.*?</a:outerShdw>', shd, t, flags=re.S)
    return hang_section(hang_outline(t, stats), stats)


# v10.12：大綱頁的項目（文字框名稱 outline-items）帶序號（「一、」「2.」）時，折行的第 2 行懸掛縮排到文字對齊。
# pptxgenjs 只有項目符號才會寫縮排，所以在這裡補：縮排寬度＝序號字數（各算 1 個全形字寬）×字級。
OUTLINE_PREF = re.compile(r'^[一二三四五六七八九十0-9]+[、.．]')
def hang_outline(t, stats):
    def sp(m):
        blk = m.group(0)
        if 'name="outline-items"' not in blk: return blk
        def para(pm):
            p = pm.group(0)
            txt = ''.join(re.findall(r'<a:t>([^<]*)</a:t>', p)).replace('&amp;', '&')
            mm = OUTLINE_PREF.match(txt); sz = re.search(r' sz="(\d+)"', p)
            if not mm or not sz or ' marL="0"' not in p: return p
            hang = int(len(mm.group(0)) * int(sz.group(1)) / 100 * 12700)
            stats['hang'] = stats.get('hang', 0) + 1
            return p.replace(' indent="0" marL="0"', ' marL="%d" indent="-%d"' % (hang, hang), 1)
        return re.sub(r'<a:p>.*?</a:p>', para, blk, flags=re.S)
    return re.sub(r'<p:sp>.*?</p:sp>', sp, t, flags=re.S)


# v10.13：章節頁標題折成兩行時，整塊在頁面正中央、行內靠左（algn="l"），第 2 段縮排一個序號寬（「二、」＝2 個全形字寬）。
# pptxgenjs 對版位文字忽略 x／w、也只有項目符號才寫縮排，所以在這裡補：①版位左緣＝版位中心 − 整塊寬／2、右緣不動（預設中心 10 吋、右緣 16 吋；使用者調整過背景圖版面時跟著移動）；②第 2 段 marL。
# 字寬估算與 ppt4g.js 的 em() 同一套（全形 1.0、大寫 0.72、其他半形 0.6、空白 0.25），副標的左緣也用同一個數字。
# 辨識：標題版位、恰好 2 段、兩段都靠左、第 1 段以序號開頭（內容頁標題一律置中，不會誤中）。
def _em(txt):
    return sum(0.25 if c == ' ' else (1.0 if ord(c) > 0x7f else (0.72 if c.isupper() else 0.6)) for c in txt)
def hang_section(t, stats):
    def sp(m):
        blk = m.group(0)
        if 'type="title"' not in blk: return blk
        paras = re.findall(r'<a:p>.*?</a:p>', blk, flags=re.S)
        if len(paras) != 2 or not all('algn="l"' in p for p in paras): return blk
        txts = [''.join(re.findall(r'<a:t>([^<]*)</a:t>', p)).replace('&amp;', '&') for p in paras]
        mm = OUTLINE_PREF.match(txts[0]); sz = re.search(r' sz="(\d+)"', paras[0])
        if not mm or not sz or ' marL="0"' not in paras[1]: return blk
        pt = int(sz.group(1)) / 100; hang_em = _em(mm.group(0))
        block_in = max(_em(txts[0]), hang_em + _em(txts[1])) * pt / 72
        box = re.search(r'<a:off x="(\d+)" y="\d+"/><a:ext cx="(\d+)"', blk)
        if not box: return blk
        x, cx = int(box.group(1)), int(box.group(2)); right = x + cx
        left = int(((x + cx / 2) / 914400 - block_in / 2) * 914400); hang = int(hang_em * pt * 12700)
        stats['hang'] = stats.get('hang', 0) + 1
        out = re.sub(r'<a:off x="\d+" y="(\d+)"/><a:ext cx="\d+" cy="(\d+)"/>', lambda g: '<a:off x="%d" y="%s"/><a:ext cx="%d" cy="%s"/>' % (left, g.group(1), right - left, g.group(2)), blk, count=1)
        return out.replace(paras[1], paras[1].replace(' indent="0" marL="0"', ' marL="%d" indent="0"' % hang, 1), 1)
    return re.sub(r'<p:sp>.*?</p:sp>', sp, t, flags=re.S)


STATUS_RE = re.compile(r'<cp:contentStatus>.*?</cp:contentStatus>|<cp:contentStatus\s*/>', re.S)


def with_status(xml, status):
    """把 core.xml 文字裡的 cp:contentStatus 設成 status；沒有就補在根元素結尾前。回傳新文字（根元素不認得時原樣回傳）。"""
    tag = f'<cp:contentStatus>{status}</cp:contentStatus>'
    if STATUS_RE.search(xml): return STATUS_RE.sub(lambda m: tag, xml, 1)
    if '</cp:coreProperties>' in xml: return xml.replace('</cp:coreProperties>', tag + '</cp:coreProperties>', 1)
    return xml


def get_status(path):
    """讀檔案屬性的 contentStatus；沒有就回傳空字串。"""
    with zipfile.ZipFile(path) as z:
        if 'docProps/core.xml' not in z.namelist(): return ''
        m = re.search(r'<cp:contentStatus>(.*?)</cp:contentStatus>', z.read('docProps/core.xml').decode('utf-8'), re.S)
    return m.group(1) if m else ''


def set_status(path, status):
    """只改 docProps/core.xml 的 contentStatus，其餘部件原樣寫回（畫面與備忘稿的雜湊不受影響）。回傳是否有改動。"""
    zin = zipfile.ZipFile(path); items = []; changed = False
    for it in zin.infolist():
        data = zin.read(it.filename)
        if it.filename == 'docProps/core.xml':
            new = with_status(data.decode('utf-8'), status).encode('utf-8')
            changed = changed or new != data; data = new
        items.append((it, data))
    zin.close()
    if not changed: return False
    tmp = path + '.tmp'
    with zipfile.ZipFile(tmp, 'w', zipfile.ZIP_DEFLATED) as zo:
        for it, data in items: zo.writestr(it, data)
    shutil.move(tmp, path)
    return True


LANG_RE = re.compile(r'(<a:(?:rPr|endParaRPr|defRPr)\b[^>]*?) lang="en-US"(?: altLang="[^"]*")?')


def fix_lang(xml):
    return LANG_RE.sub(r'\1 lang="zh-TW" altLang="en-US"', xml)


def process(src, check):
    stats = dict(id=0, shadow=0, chart=0, ct=0); status_changed = False; lang_changed = False
    zin = zipfile.ZipFile(src); names = set(zin.namelist())
    items = []
    for it in zin.infolist():
        data = zin.read(it.filename)
        if re.fullmatch(r'ppt/(slides|slideLayouts|slideMasters)/[^/]+\.xml', it.filename):
            data = fix_slide(data.decode('utf-8'), stats).encode('utf-8')
        elif re.fullmatch(r'ppt/charts/chart\d+\.xml', it.filename):
            data = fix_chart(data, stats)
        elif it.filename == 'docProps/core.xml' and not check:
            new = with_status(data.decode('utf-8'), '未驗收').encode('utf-8')
            status_changed = new != data; data = new
        elif it.filename == '[Content_Types].xml':
            def ov(m):
                if m.group(1).lstrip('/') not in names:
                    stats['ct'] += 1; return ''
                return m.group(0)
            data = re.sub(r'<Override PartName="([^"]+)"[^>]*/>', ov, data.decode('utf-8')).encode('utf-8')
        if not check and re.fullmatch(r'ppt/(?:(?:slides|slideLayouts|slideMasters|notesSlides|charts)/[^/]+|presentation)\.xml', it.filename):
            new = fix_lang(data.decode('utf-8')).replace(' hangingPunct="1"', ' hangingPunct="0"').encode('utf-8'); lang_changed |= new != data; data = new
        items.append((it, data))
    zin.close()
    total = sum(stats.values())
    if check:
        print('結構檢查：重複 id %(id)d、異常陰影 %(shadow)d、圖表順序 %(chart)d、失效登記 %(ct)d' % stats)
        if etree is None: print('（未安裝 lxml，已略過圖表順序檢查）')
        return 1 if total else 0
    if total or status_changed or lang_changed:
        tmp = src + '.tmp'
        with zipfile.ZipFile(tmp, 'w', zipfile.ZIP_DEFLATED) as zo:
            for it, data in items: zo.writestr(it, data)
        shutil.move(tmp, src)
        if total: print('fix_pptx：重複 id %(id)d、異常陰影 %(shadow)d、圖表順序 %(chart)d、失效登記 %(ct)d（已修正）' % stats)
    return 0


if __name__ == '__main__':
    if len(sys.argv) < 2:
        sys.exit('用法：fix_pptx.py deck.pptx [--check]')
    sys.exit(process(sys.argv[1], '--check' in sys.argv))

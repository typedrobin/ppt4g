#!/usr/bin/env python3
"""用 OOXML 官方 schema（assets/schemas）驗證投影片、備忘稿與圖表 XML，並檢查套件完整性（關係指向的部件存在、部件都登記了 content type、zip 無重名項目）。
用法：python3 schema_check.py deck.pptx
輸出：每個不合規的部件或套件問題印一行「必修 …」；全部合規時印「schema 驗證通過」。
結束碼：0 通過、3 有不合規部件、4 無法執行（缺 lxml 或 schema）。
為什麼需要：PowerPoint 比 LibreOffice 嚴格，結構不合規時 PowerPoint 會要求修復，而渲染預覽與一般驗證都看不出來。"""
import glob, os, posixpath, re, sys, zipfile
from collections import Counter
from urllib.parse import unquote

try:
    from lxml import etree
except Exception:
    print('提醒：未安裝 lxml，略過 schema 驗證（pip install lxml）', file=sys.stderr); sys.exit(4)

SCHEMAS = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'schemas')
if len(sys.argv) < 2: sys.exit('用法：schema_check.py deck.pptx')

def load(name):
    p = os.path.join(SCHEMAS, name)
    if not os.path.exists(p):
        print('提醒：找不到 schema ' + name, file=sys.stderr); sys.exit(4)
    return etree.XMLSchema(etree.parse(p))

# 已知誤報：pptxgenjs／PowerPoint 本身都寫 <a:buSzPct val="100000"/>（ECMA 寫法），而 ISO 2016 schema 只接受百分比字串；PowerPoint 開啟沒有問題
FALSE_POSITIVE = re.compile(r"buSzPct.*facet 'pattern'|buSzPct.*not a valid value", re.S)
pml, chart = load('pml.xsd'), load('dml-chart.xsd')
def integrity(z):
    """套件完整性（XSD 驗證看不到、PowerPoint 卻會要求修復）：關係指向的部件要存在、每個部件都要登記 content type、zip 裡不可有重名項目。
    刻意不檢查「母片共用同一份主題」：pptxgenjs 預設就讓投影片母片與備忘稿母片共用 theme1.xml，PowerPoint 開得起來，檢查了會每份簡報都誤報。"""
    out, names = [], z.namelist()
    nameset = set(names)
    def cap(items, fmt):   # 同一類問題最多列 5 筆，其餘合併成「…共 N 處」
        for it in items[:5]: out.append(fmt(it))
        if len(items) > 5: out.append(f'（上一類問題共 {len(items)} 處，只列前 5 處）')
    dup = sorted(n for n, c in Counter(names).items() if c > 1)
    cap(dup, lambda n: f'zip 內有重名項目 {n}（PowerPoint 會要求修復）')
    dangling = []
    for n in sorted(nameset):
        if not n.endswith('.rels'): continue
        base = '' if n == '_rels/.rels' else posixpath.dirname(posixpath.dirname(n))
        try: rels = etree.fromstring(z.read(n))
        except etree.XMLSyntaxError: out.append(f'{n} 不是合法的 XML'); continue
        for r in rels:
            if not isinstance(r.tag, str) or r.get('TargetMode') == 'External': continue
            t = unquote((r.get('Target') or '').split('#')[0])
            path = t[1:] if t.startswith('/') else posixpath.normpath(posixpath.join(base, t))
            if t and path not in nameset: dangling.append((n, r.get('Id'), path))
    cap(dangling, lambda d: f'{d[0]} 的關係 {d[1]} 指向不存在的部件 {d[2]}（PowerPoint 會要求修復）')
    if '[Content_Types].xml' not in nameset:
        return out + ['缺 [Content_Types].xml']
    ct = etree.fromstring(z.read('[Content_Types].xml'))
    defaults = {(e.get('Extension') or '').lower() for e in ct if isinstance(e.tag, str) and etree.QName(e).localname == 'Default'}
    overrides = {e.get('PartName') for e in ct if isinstance(e.tag, str) and etree.QName(e).localname == 'Override'}
    def ext(n):   # 不用 os.path.splitext：它把 _rels/.rels 的檔名 .rels 當成「沒有副檔名」
        b = posixpath.basename(n)
        return b.rsplit('.', 1)[1].lower() if '.' in b else ''
    untyped = [n for n in sorted(nameset) if not n.endswith('/') and n != '[Content_Types].xml'
               and '/' + n not in overrides and ext(n) not in defaults]
    cap(untyped, lambda n: f'部件 {n} 沒有登記 content type（[Content_Types].xml 的 Default 與 Override 都找不到）')
    return out

z = zipfile.ZipFile(sys.argv[1])
bad = integrity(z)
for name in sorted(z.namelist()):
    if re.fullmatch(r'ppt/(slides/slide|notesSlides/notesSlide)\d+\.xml', name): sch = pml
    elif re.fullmatch(r'ppt/charts/chart\d+\.xml', name): sch = chart
    else: continue
    doc = etree.fromstring(z.read(name))
    if not sch.validate(doc):
        errs = [e for e in sch.error_log if not FALSE_POSITIVE.search(e.message)]
        if not errs: continue
        first = re.sub(r'\{[^}]*\}', '', errs[0].message)[:150]
        bad.append(f'{name} 不符 OOXML 規範（{len(errs)} 處；例：{first}）')
for b in bad: print('必修', b)
if bad:
    print(f'schema 驗證未通過：{len(bad)} 項問題'); sys.exit(3)
print('schema 驗證通過')

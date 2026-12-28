#!/usr/bin/env python3
"""build_animation.py deck.pptx —— 為內容頁加「逐項淡入」動畫（點一下出現下一組）。
分組規則：卡片／步驟／節點／數字卡／橫幅／插圖／圖表各為一組；落在組內的圖示、文字等跟著同組出現（與前一個同時）；
          標題、重點句、備忘稿小字、頁碼、背景不動畫。出現順序＝由上到下、由左到右。
由 ppt4g.js 的 V.create({ animate: 'build' }) 在存檔後呼叫。"""
import sys, re, zipfile, shutil, os
from lxml import etree

NS = {'p': 'http://schemas.openxmlformats.org/presentationml/2006/main', 'a': 'http://schemas.openxmlformats.org/drawingml/2006/main'}
P = '{%s}' % NS['p']
EMU = 914400.0
CONTAINER = re.compile(r'^(card|step|stat|strip|dg-node|dg-part|dg-pyr|dg-chip|dg-core|illus-|timeline-)')

def geom(el):
    off = el.find('.//a:off', NS); ext = el.find('.//a:ext', NS)
    if off is None or ext is None:
        off = el.find('.//p:xfrm/a:off', NS); ext = el.find('.//p:xfrm/a:ext', NS)
    if off is None or ext is None: return None
    return (int(off.get('x')) / EMU, int(off.get('y')) / EMU, int(ext.get('cx')) / EMU, int(ext.get('cy')) / EMU)

def timing_xml(groups):
    n = [2]
    def nid():
        n[0] += 1; return n[0]
    clicks = ''
    for g in groups:
        outer, inner = nid(), nid(); effs = ''
        for k, spid in enumerate(g):
            e, s1, s2 = nid(), nid(), nid()
            kind = 'clickEffect' if k == 0 else 'withEffect'
            effs += (f'<p:par><p:cTn id="{e}" presetID="10" presetClass="entr" presetSubtype="0" fill="hold" nodeType="{kind}"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>'
                     f'<p:set><p:cBhvr><p:cTn id="{s1}" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn><p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl><p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="visible"/></p:to></p:set>'
                     f'<p:animEffect transition="in" filter="fade"><p:cBhvr><p:cTn id="{s2}" dur="500"/><p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl></p:cBhvr></p:animEffect>'
                     f'</p:childTnLst></p:cTn></p:par>')
        clicks += (f'<p:par><p:cTn id="{outer}" fill="hold"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst><p:childTnLst>'
                   f'<p:par><p:cTn id="{inner}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>{effs}</p:childTnLst></p:cTn></p:par>'
                   f'</p:childTnLst></p:cTn></p:par>')
    return ('<p:timing xmlns:p="%s"><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst>'
            '<p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>%s</p:childTnLst></p:cTn>'
            '<p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst>'
            '<p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq>'
            '</p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>') % (NS['p'], clicks)

LS = EXH = 0.0   # 4:3 時重點句／內容區起點與備忘稿區下移（由 main 依頁面高度設定）

def process(xml):
    root = etree.fromstring(xml)
    tree = root.find('.//p:cSld/p:spTree', NS)
    if tree is None or root.find('.//p:timing', NS) is not None: return None
    items = []   # (id, name, geom, isContainer)
    for el in tree:
        tag = etree.QName(el).localname
        if tag not in ('sp', 'pic', 'graphicFrame', 'cxnSp', 'grpSp'): continue
        c = el.find('.//p:cNvPr', NS)
        if c is None: continue
        name = c.get('name', ''); g = geom(el)
        if g is None or el.find('.//p:ph', NS) is not None: continue
        if name == 'notes-line' or g[1] < 3.8 + LS or g[1] > 9.7 + EXH: continue          # 標題、重點句、備忘稿小字
        isc = bool(CONTAINER.match(name)) or tag == 'graphicFrame'
        items.append({'id': c.get('id'), 'name': name, 'g': g, 'c': isc})
    conts = [i for i in items if i['c']]
    if not conts: return None
    groups = {i['id']: [i['id']] for i in conts}
    loose = []
    for it in items:
        if it['c']: continue
        cx, cy = it['g'][0] + it['g'][2] / 2, it['g'][1] + it['g'][3] / 2
        owner = None
        for c in sorted(conts, key=lambda c: c['g'][2] * c['g'][3]):   # 取最小的包含者
            x, y, w, h = c['g']
            if x - 0.05 <= cx <= x + w + 0.05 and y - 0.05 <= cy <= y + h + 0.05: owner = c; break
        if owner: groups[owner['id']].append(it['id'])
        else: loose.append(it)
    # 連線／箭頭等沒有容器的：附在「最近、在它之前出現」的容器上（讀序）
    order = sorted(conts, key=lambda c: (round(c['g'][1] / 0.6), c['g'][0]))
    for it in loose:
        prev = [c for c in order if (round(c['g'][1] / 0.6), c['g'][0]) <= (round(it['g'][1] / 0.6), it['g'][0] + 0.01)]
        (groups[(prev[-1] if prev else order[0])['id']]).append(it['id'])
    seq = [groups[c['id']] for c in order]
    if len(seq) < 2: return None
    # 同一頁不超過 10 次點擊：太多就把相鄰的合併
    while len(seq) > 10:
        seq = [seq[i] + (seq[i + 1] if i + 1 < len(seq) else []) for i in range(0, len(seq), 2)]
    t = etree.fromstring(timing_xml(seq))
    # 順序：…clrMapOvr, transition, timing, extLst
    ext = root.find('p:extLst', NS)
    if ext is not None: ext.addprevious(t)
    else: root.append(t)
    return etree.tostring(root, xml_declaration=True, encoding='UTF-8', standalone=True)

def main(path):
    global LS, EXH
    tmp = path + '.anim'; n = 0
    with zipfile.ZipFile(path) as zp:
        m = re.search(r'<p:sldSz[^>]*cy="(\d+)"', zp.read('ppt/presentation.xml').decode('utf8'))
    EXH = (int(m.group(1)) / 914400 - 11.25) if m else 0.0; LS = EXH * (0.4 / 3.75)
    with zipfile.ZipFile(path) as zi, zipfile.ZipFile(tmp, 'w', zipfile.ZIP_DEFLATED) as zo:
        for it in zi.infolist():
            data = zi.read(it.filename)
            if re.match(r'ppt/slides/slide\d+\.xml$', it.filename):
                new = process(data)
                if new: data = new; n += 1
            zo.writestr(it, data)
    os.replace(tmp, path)
    print(f'逐項動畫：{n} 頁')
main(sys.argv[1])

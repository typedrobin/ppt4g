#!/usr/bin/env python3
"""存檔後增強可編輯性（由 ppt4g.js 的 save() 在 pptxgenjs 寫出檔案後第一步呼叫）。
用法：python3 enhance_pptx.py deck.pptx [--svgmap map.json] [--no-group] [--no-connectors]
做四件事（都不改變畫面上的位置與外觀）：
 1. 群組：把名稱帶 @g<編號>| 前綴的圖形（建置時由 V.G 標記）依編號包成 <p:grpSp>，並移除前綴。
    卡片、數字卡、橫幅、流程步驟、每個圖解各是一組：點一下選整組，搬移／縮放／複製一次完成。
 2. 連接線：直線（prst=line）與 conn 的兩點曲線（custGeom）改成 <p:cxnSp>（曲線用 curvedConnector3）；端點落在矩形／圓角矩形四邊中點時，補上 stCxn／endCxn，
    之後移動方塊，PowerPoint 會讓線跟著走。環形色塊、桑基色帶、資料曲線不是連線，不動。
 3. SVG 備援：名稱帶 @svg<編號>| 的圖片（圖示）加上 svgBlip 擴充：新版 PowerPoint 顯示向量，舊軟體仍用原 PNG。
 4. 清除所有標記前綴。
"""
import sys, re, json, zipfile, os, shutil, tempfile
from lxml import etree

NS = {'p': 'http://schemas.openxmlformats.org/presentationml/2006/main',
      'a': 'http://schemas.openxmlformats.org/drawingml/2006/main',
      'r': 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'}
P = '{%s}' % NS['p']; A = '{%s}' % NS['a']; R = '{%s}' % NS['r']
REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships'
IMG_TYPE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image'
SVG_EXT_URI = '{96DAC541-7B7A-43D3-8B79-37D633B846F1}'
SVG_NS = 'http://schemas.microsoft.com/office/drawing/2016/SVG/main'
MARK = re.compile(r'^(?:@g(\d+)\|)?(?:@svg([\w-]+)\|)?(.*)$', re.S)
SVG_JSON = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'icons_svg.json')   # 圖示向量版合併成單一檔（技能包檔案數有上限）
ICONS = json.load(open(SVG_JSON, encoding='utf-8')) if os.path.exists(SVG_JSON) else {}
def parse(name):
    m = MARK.match(name or ''); return (m.group(1), m.group(2), m.group(3)) if m else (None, None, name)
TOL = 914400 * 0.12   # 端點離四邊中點 0.12 吋內才算接上（1 吋＝914,400 EMU；v7.9 誤寫成 91440，實際只有 0.012 吋）

def xf(el):
    x = el.find('./p:spPr/a:xfrm', NS)
    if x is None: x = el.find('./p:xfrm', NS)
    if x is None: return None
    off, ext = x.find('a:off', NS), x.find('a:ext', NS)
    if off is None or ext is None: return None
    return int(off.get('x')), int(off.get('y')), int(ext.get('cx')), int(ext.get('cy')), x

def cnv(el):
    for path in ('./p:nvSpPr/p:cNvPr', './p:nvPicPr/p:cNvPr', './p:nvCxnSpPr/p:cNvPr', './p:nvGraphicFramePr/p:cNvPr', './p:nvGrpSpPr/p:cNvPr'):
        c = el.find(path, NS)
        if c is not None: return c
    return None

def group_slide(tree, stats):
    sp_tree = tree.find('.//p:cSld/p:spTree', NS)
    ids = [int(c.get('id')) for c in tree.iter(P + 'cNvPr') if c.get('id', '').isdigit()]
    nid = max(ids + [1]) + 1
    members = {}
    for ch in list(sp_tree):
        c = cnv(ch)
        if c is None: continue
        gid, _, _ = parse(c.get('name', ''))
        if gid: members.setdefault(gid, []).append(ch)
    for gid, els in members.items():
        if len(els) < 2: continue
        boxes = [xf(e)[:4] for e in els if xf(e)]
        if not boxes: continue
        x0 = min(b[0] for b in boxes); y0 = min(b[1] for b in boxes)
        x1 = max(b[0] + b[2] for b in boxes); y1 = max(b[1] + b[3] for b in boxes)
        first = els[0]; base = parse(cnv(first).get('name'))[2] or 'group'
        g = etree.Element(P + 'grpSp')
        nv = etree.SubElement(g, P + 'nvGrpSpPr')
        etree.SubElement(nv, P + 'cNvPr', id=str(nid), name='group-' + base); nid += 1
        etree.SubElement(nv, P + 'cNvGrpSpPr'); etree.SubElement(nv, P + 'nvPr')
        gp = etree.SubElement(g, P + 'grpSpPr'); x = etree.SubElement(gp, A + 'xfrm')
        etree.SubElement(x, A + 'off', x=str(x0), y=str(y0)); etree.SubElement(x, A + 'ext', cx=str(x1 - x0), cy=str(y1 - y0))
        etree.SubElement(x, A + 'chOff', x=str(x0), y=str(y0)); etree.SubElement(x, A + 'chExt', cx=str(x1 - x0), cy=str(y1 - y0))
        sp_tree.insert(sp_tree.index(first), g)
        for e in els: g.append(e)
        stats['groups'] += 1
    for c in tree.iter(P + 'cNvPr'):   # 清群組前綴（含單一成員的組）；svg 前綴留給後面的圖片步驟
        gid, key, base = parse(c.get('name', ''))
        if gid: c.set('name', ('@svg%s|' % key if key else '') + base)

def connectors(tree, stats):
    shapes = []
    for sp in tree.iter(P + 'sp'):
        g = sp.find('./p:spPr/a:prstGeom', NS)
        f = xf(sp)
        if g is None or f is None: continue
        if g.get('prst') in ('rect', 'roundRect') and f[2] > 914400 * 0.2 and f[3] > 914400 * 0.2:
            shapes.append((int(cnv(sp).get('id')), f[:4]))
    def attach(px, py, ox, oy):
        """找離 (px,py) 最近的方塊邊緣中點（0.12 吋內）；另一端 (ox,oy) 落在該方塊內部就跳過（線在面板內，不是接到面板）"""
        best = None
        for sid, (x, y, w, h) in shapes:
            if x < ox < x + w and y < oy < y + h: continue
            for idx, (cx, cy) in enumerate(((x + w / 2, y), (x, y + h / 2), (x + w / 2, y + h), (x + w, y + h / 2))):
                d = ((cx - px) ** 2 + (cy - py) ** 2) ** 0.5
                if d <= TOL and (best is None or d < best[0]): best = (d, sid, idx)
        return best
    def build(sp, sx, sy, ex, ey):
        c = cnv(sp)
        cx = etree.Element(P + 'cxnSp')
        nv = etree.SubElement(cx, P + 'nvCxnSpPr')
        etree.SubElement(nv, P + 'cNvPr', id=c.get('id'), name=c.get('name', 'connector'))
        cc = etree.SubElement(nv, P + 'cNvCxnSpPr')
        a1, a2 = attach(sx, sy, ex, ey), attach(ex, ey, sx, sy)
        if a1 and a1[1] != (a2 or (0, -1))[1]: etree.SubElement(cc, A + 'stCxn', id=str(a1[1]), idx=str(a1[2])); stats['attached'] += 1
        if a2 and a2[1] != (a1 or (0, -1))[1]: etree.SubElement(cc, A + 'endCxn', id=str(a2[1]), idx=str(a2[2])); stats['attached'] += 1
        etree.SubElement(nv, P + 'nvPr')
        return cx
    for sp in list(tree.iter(P + 'sp')):
        tb = sp.find('./p:txBody', NS)
        if tb is not None and ''.join(tb.itertext()).strip(): continue
        g = sp.find('./p:spPr/a:prstGeom', NS)
        cg = sp.find('./p:spPr/a:custGeom', NS)
        f = xf(sp)
        if f is None: continue
        x, y, w, h, xe = f
        spPr = sp.find('./p:spPr', NS)
        if g is not None and g.get('prst') == 'line':
            fh, fv = xe.get('flipH') in ('1', 'true'), xe.get('flipV') in ('1', 'true')
            sx, ex = (x + w, x) if fh else (x, x + w); sy, ey = (y + h, y) if fv else (y, y + h)
            cx = build(sp, sx, sy, ex, ey)
            g.set('prst', 'straightConnector1')
        elif cg is not None and cnv(sp).get('name') == 'dg-conn':
            # 圖解的平滑曲線連線（兩點三次貝茲曲線）→ 彎曲連接線 curvedConnector3；其他自訂圖形（色帶、資料曲線）不動
            path = cg.find('.//a:path', NS); pts = path.findall('.//a:pt', NS) if path is not None else []
            if len(pts) != 4 or len(path) != 2: continue
            pw, ph = int(path.get('w')), int(path.get('h'))
            if pw <= 0 or ph <= 0: continue
            sx, sy = x + int(pts[0].get('x')) * w / pw, y + int(pts[0].get('y')) * h / ph
            ex, ey = x + int(pts[3].get('x')) * w / pw, y + int(pts[3].get('y')) * h / ph
            cx = build(sp, sx, sy, ex, ey)
            old = spPr; spPr = etree.Element(P + 'spPr'); xf2 = etree.SubElement(spPr, A + 'xfrm')
            if sx > ex: xf2.set('flipH', '1')
            if sy > ey: xf2.set('flipV', '1')
            etree.SubElement(xf2, A + 'off', x=str(int(min(sx, ex))), y=str(int(min(sy, ey))))
            etree.SubElement(xf2, A + 'ext', cx=str(int(abs(ex - sx))), cy=str(int(abs(ey - sy))))
            pg = etree.SubElement(spPr, A + 'prstGeom', prst='curvedConnector3')
            etree.SubElement(etree.SubElement(pg, A + 'avLst'), A + 'gd', name='adj1', fmla='val 50000')
            etree.SubElement(spPr, A + 'noFill')
            ln = old.find('./a:ln', NS)
            if ln is not None: spPr.append(ln)
            stats['curved'] = stats.get('curved', 0) + 1
        else: continue
        cx.append(spPr)
        st = sp.find('./p:style', NS)
        if st is not None: cx.append(st)
        sp.getparent().replace(sp, cx)
        stats['connectors'] += 1

    # 兩點三次貝茲曲線（conn 的 curve:true）→ 彎曲連接線 curvedConnector3；弧形色塊、桑基色帶、資料曲線不是連線，不動
    import copy
    for sp in list(tree.iter(P + 'sp')):
        c = cnv(sp)
        if c is None or c.get('name') != 'dg-conn': continue
        cg = sp.find('./p:spPr/a:custGeom', NS)
        if cg is None: continue
        path = cg.find('.//a:path', NS); pts = path.findall('.//a:pt', NS)
        f = xf(sp)
        if len(pts) != 4 or f is None: continue
        pw, ph = int(path.get('w')), int(path.get('h')); x, y, w, h = f[:4]
        sx, sy = x + int(pts[0].get('x')) * w / pw, y + int(pts[0].get('y')) * h / ph
        ex, ey = x + int(pts[3].get('x')) * w / pw, y + int(pts[3].get('y')) * h / ph
        cx = etree.Element(P + 'cxnSp'); nv = etree.SubElement(cx, P + 'nvCxnSpPr')
        etree.SubElement(nv, P + 'cNvPr', id=c.get('id'), name='dg-conn')
        cc = etree.SubElement(nv, P + 'cNvCxnSpPr')
        a1, a2 = attach(sx, sy), attach(ex, ey)
        if a1 and a1[1] != (a2 or (0, -1))[1]: etree.SubElement(cc, A + 'stCxn', id=str(a1[1]), idx=str(a1[2])); stats['attached'] += 1
        if a2 and a2[1] != (a1 or (0, -1))[1]: etree.SubElement(cc, A + 'endCxn', id=str(a2[1]), idx=str(a2[2])); stats['attached'] += 1
        etree.SubElement(nv, P + 'nvPr')
        spPr = etree.SubElement(cx, P + 'spPr'); xf2 = etree.SubElement(spPr, A + 'xfrm')
        if sx > ex: xf2.set('flipH', '1')
        if sy > ey: xf2.set('flipV', '1')
        etree.SubElement(xf2, A + 'off', x=str(int(min(sx, ex))), y=str(int(min(sy, ey))))
        etree.SubElement(xf2, A + 'ext', cx=str(int(abs(ex - sx))), cy=str(int(abs(ey - sy))))
        pg = etree.SubElement(spPr, A + 'prstGeom', prst='curvedConnector3'); av = etree.SubElement(pg, A + 'avLst')
        etree.SubElement(av, A + 'gd', name='adj1', fmla='val 50000')
        etree.SubElement(spPr, A + 'noFill')
        ln = sp.find('./p:spPr/a:ln', NS)
        if ln is not None: spPr.append(copy.deepcopy(ln))
        sp.getparent().replace(sp, cx)
        stats['connectors'] += 1; stats['curved'] = stats.get('curved', 0) + 1

def main():
    a = sys.argv[1:]
    if not a: sys.exit(__doc__)
    f = a[0]; svgmap = {}
    if '--svgmap' in a:
        mp = a[a.index('--svgmap') + 1]
        if os.path.exists(mp): svgmap = json.load(open(mp, encoding='utf-8'))
    zin = zipfile.ZipFile(f); files = {n: zin.read(n) for n in zin.namelist()}; order = zin.namelist(); zin.close()
    stats = dict(groups=0, connectors=0, curved=0, attached=0, svg=0)
    media = {}   # svg 來源路徑 → ppt/media 內檔名
    for n in [n for n in order if re.match(r'ppt/slides/slide\d+\.xml$', n)]:
        tree = etree.fromstring(files[n])
        if '--no-group' not in a: group_slide(tree, stats)
        else:
            for c in tree.iter(P + 'cNvPr'):
                gid, key, base = parse(c.get('name', ''))
                if gid: c.set('name', ('@svg%s|' % key if key else '') + base)
        if '--no-connectors' not in a: connectors(tree, stats)
        # SVG 備援
        rels_name = n.replace('slides/', 'slides/_rels/') + '.rels'
        rels = etree.fromstring(files[rels_name]) if rels_name in files else None
        for pic in tree.iter(P + 'pic'):
            c = cnv(pic); _, key, base = parse(c.get('name', ''))
            if not key: continue
            c.set('name', base)
            blip = pic.find('.//a:blip', NS)
            sp_ = svgmap.get(key)
            data = open(sp_, 'rb').read() if sp_ and os.path.exists(sp_) else (ICONS[key].encode('utf-8') if key in ICONS else None)
            if data is None or blip is None or rels is None: continue
            src = key
            if src not in media:
                media[src] = 'svg%d.svg' % (len(media) + 1); files['ppt/media/' + media[src]] = data; order.append('ppt/media/' + media[src])
            rid = 'rIdSvg%d' % (len(rels) + 1)
            etree.SubElement(rels, '{%s}Relationship' % REL_NS, Id=rid, Type=IMG_TYPE, Target='../media/' + media[src])
            ext_lst = blip.find('a:extLst', NS)
            if ext_lst is None: ext_lst = etree.SubElement(blip, A + 'extLst')
            ext = etree.SubElement(ext_lst, A + 'ext', uri=SVG_EXT_URI)
            sb = etree.SubElement(ext, '{%s}svgBlip' % SVG_NS, nsmap={'asvg': SVG_NS}); sb.set(R + 'embed', rid)
            stats['svg'] += 1
        for c in tree.iter(P + 'cNvPr'):
            gid, key, base = parse(c.get('name', ''))
            if gid or key: c.set('name', base)
        files[n] = etree.tostring(tree, xml_declaration=True, encoding='UTF-8', standalone=True)
        if rels is not None: files[rels_name] = etree.tostring(rels, xml_declaration=True, encoding='UTF-8', standalone=True)
    if media:
        ct = files['[Content_Types].xml'].decode('utf8')
        if 'Extension="svg"' not in ct:
            ct = ct.replace('<Default ', '<Default Extension="svg" ContentType="image/svg+xml"/><Default ', 1)
            files['[Content_Types].xml'] = ct.encode('utf8')
    tmp = f + '.tmp'
    with zipfile.ZipFile(tmp, 'w', zipfile.ZIP_DEFLATED) as z:
        for n in order:
            if n in files: z.writestr(n, files[n])
    shutil.move(tmp, f)
    stats.setdefault('curved', 0)
    print('增強可編輯性：群組 %(groups)d、連接線 %(connectors)d（其中彎曲 %(curved)d；接上方塊 %(attached)d 端）、SVG 圖示 %(svg)d' % stats)

if __name__ == '__main__':
    main()

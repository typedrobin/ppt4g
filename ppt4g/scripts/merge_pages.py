#!/usr/bin/env python3
"""merge_pages.py temp.pptx output.pptx 7,8 —— 把 temp 內依序的投影片替換進 output 的指定頁（沿用原頁版面與備忘稿欄位，圖片加前綴避免衝突）。由 ppt4g.js 的 --only 模式呼叫。"""
import sys, shutil, zipfile, os, re

temp   = sys.argv[1]
output = sys.argv[2]
target_pages = [int(x) for x in sys.argv[3].split(',')]

def read_entry(z, name):
    return z.read(name) if name in z.namelist() else None

# 暫存 pptx 裡的頁面是從 slide1 開始依序排（第幾個目標頁就是 slide幾）
with zipfile.ZipFile(temp, 'r') as tz:
    patch_notes_xml = {}
    patch_xmls  = {}
    patch_rels  = {}
    patch_media = {}
    for j, pg in enumerate(target_pages, 1):
        xml  = read_entry(tz, f'ppt/slides/slide{j}.xml')
        rels = read_entry(tz, f'ppt/slides/_rels/slide{j}.xml.rels')
        if xml:  patch_xmls[pg]  = xml
        if rels: patch_rels[pg]  = rels
    for j, pg in enumerate(target_pages, 1):
        nx = read_entry(tz, f'ppt/notesSlides/notesSlide{j}.xml')
        if nx: patch_notes_xml[pg] = nx
    # 把暫存 pptx 裡的媒體（圖片）全部搬過來（可能有新插圖）
    for name in tz.namelist():
        if name.startswith('ppt/media/') and not name.endswith('/'):
            patch_media[os.path.basename(name)] = (name, tz.read(name))

patch_notes = {}
# 1) 版面（slideLayout）沿用原頁；2) 暫存媒體加前綴避免與原檔同名衝突
with zipfile.ZipFile(output, 'r') as oz0:
    for pg in list(patch_rels):
        orig = oz0.read(f'ppt/slides/_rels/slide{pg}.xml.rels').decode('utf8')
        lay = re.search(r'Target="(\.\./slideLayouts/[^"]+)"', orig)
        r = patch_rels[pg].decode('utf8')
        if lay:
            r = re.sub(r'(slideLayout"[^>]*Target=")[^"]+"', lambda m: m.group(1) + lay.group(1) + '"', r)
        nt = re.search(r'Target="\.\./notesSlides/([^"]+)"', orig)
        if nt:
            r = re.sub(r'(notesSlide"[^>]*Target=")[^"]+"', lambda m: m.group(1) + '../notesSlides/' + nt.group(1) + '"', r)
            patch_notes[pg] = nt.group(1)
        if 'notesSlide' not in r:
            nm = re.search(r'<Relationship [^>]*notesSlide[^>]*/>', orig)
            if nm:
                ids = [int(x) for x in re.findall(r'Id="rId(\d+)"', r)]
                rel = re.sub(r'Id="[^"]+"', f'Id="rId{max(ids + [0]) + 1}"', nm.group(0))
                r = r.replace('</Relationships>', rel + '</Relationships>')
        r = re.sub(r'Target="\.\./media/([^"]+)"', lambda m: f'Target="../media/pp{pg}_' + m.group(1) + '"', r)
        patch_rels[pg] = r.encode('utf8')
    _pm = {}
    for pg in patch_rels:
        for f in re.findall(r'\.\./media/pp%d_([^"]+)"' % pg, patch_rels[pg].decode('utf8')):
            if f in patch_media: _pm[f'pp{pg}_' + f] = patch_media[f]
    patch_media = _pm

bak  = output + '.bak'
shutil.copy2(output, bak)

tmpf = output + '.patching'
with zipfile.ZipFile(output, 'r') as oz, zipfile.ZipFile(tmpf, 'w', zipfile.ZIP_DEFLATED) as nz:
    existing_media = {os.path.basename(n) for n in oz.namelist() if n.startswith('ppt/media/')}
    added_media = set()
    for item in oz.infolist():
        data = oz.read(item.filename)
        m = re.match(r'ppt/slides/slide(\d+)\.xml$', item.filename)
        if m:
            pg = int(m.group(1))
            if pg in patch_xmls:
                data = patch_xmls[pg]
                print(f'  replaced slide {pg}')
        m3 = re.match(r'ppt/notesSlides/(notesSlide\d+\.xml)$', item.filename)
        if m3:
            for pg, nm in patch_notes.items():
                if nm == m3.group(1) and pg in patch_notes_xml: data = patch_notes_xml[pg]
        m2 = re.match(r'ppt/slides/_rels/slide(\d+)\.xml\.rels$', item.filename)
        if m2:
            pg = int(m2.group(1))
            if pg in patch_rels:
                data = patch_rels[pg]
        nz.writestr(item, data)
    # 補充新媒體
    for fname, (src_name, blob) in patch_media.items():
        if fname not in existing_media and fname not in added_media:
            nz.writestr('ppt/media/' + fname, blob)
            added_media.add(fname)
            print(f'  added media {fname}')

os.replace(tmpf, output)
try: os.remove(temp)
except: pass
print(f'✓ patch 完成（原始備份 {os.path.basename(bak)}）')

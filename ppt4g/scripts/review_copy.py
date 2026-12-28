#!/usr/bin/env python3
"""審稿用複本：複製 pptx，移除頁面底部的備忘稿小字（物件名稱 notes-line）並清空講者備忘稿欄。
審稿（readability_review.py）只看這份複本，審稿者就看不到備忘稿；交付檔不動。
用法：python3 scripts/review_copy.py deck.pptx [--out=複本.pptx]
程式引用：make_review_copy(src, dst) → (移除的小字數, 清空的備忘稿頁數)；
          render_images(src, out_dir, dpi, prefix) → (圖片路徑清單, 同上)，圖片由複本渲染，檔名 <prefix>01.jpg…（頁序）。"""
import glob, os, shutil, subprocess, sys, tempfile
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE
from soffice_run import to_pdf, SofficeError

NOTES_LINE = 'notes-line'   # ppt4g.js 的 V.page 印在頁面底部的備忘稿小字，物件名稱固定


def walk(shapes):
    """遞迴走過所有圖形（含群組內的）。"""
    for sh in list(shapes):
        yield sh
        try: is_group = sh.shape_type == MSO_SHAPE_TYPE.GROUP
        except NotImplementedError: is_group = False
        if is_group: yield from walk(sh.shapes)


def _notes_text(sl):
    if not sl.has_notes_slide: return ''
    tf = sl.notes_slide.notes_text_frame
    return (tf.text or '') if tf is not None else ''


def leftovers(path):
    """複本裡殘留的備忘稿：[(頁碼, 說明)]；空清單代表乾淨。"""
    bad = []
    for i, sl in enumerate(Presentation(path).slides, 1):
        n = sum(1 for sh in walk(sl.shapes) if sh.name == NOTES_LINE)
        if n: bad.append((i, f'仍有 {n} 個備忘稿小字方塊'))
        if _notes_text(sl).strip(): bad.append((i, '備忘稿欄仍有文字'))
    return bad


def make_review_copy(src, dst):
    prs = Presentation(src)
    removed = cleared = 0
    for sl in prs.slides:
        for sh in list(walk(sl.shapes)):
            if sh.name == NOTES_LINE:
                sh._element.getparent().remove(sh._element); removed += 1
        if _notes_text(sl).strip():
            sl.notes_slide.notes_text_frame.text = ''; cleared += 1
    os.makedirs(os.path.dirname(os.path.abspath(dst)), exist_ok=True)
    prs.save(dst)
    bad = leftovers(dst)   # 自我檢查：重新開啟複本確認真的乾淨，否則中止（寧可不審稿，也不要讓審稿者看到備忘稿）
    if bad: raise SystemExit('審稿用複本沒有移除乾淨：' + '；'.join(f'第 {i} 頁{m}' for i, m in bad[:5]))
    return removed, cleared


def render_images(src, out_dir, dpi=60, prefix='s'):
    """由審稿用複本渲染每頁圖片（LibreOffice → PDF → pdftoppm），回傳 (圖片路徑清單, (移除數, 清空數))。"""
    os.makedirs(out_dir, exist_ok=True)
    for f in glob.glob(os.path.join(out_dir, prefix + '[0-9]*.jpg')) + glob.glob(os.path.join(out_dir, prefix + '-*.jpg')): os.remove(f)
    tmp = tempfile.mkdtemp(prefix='reviewcopy_')
    try:
        base = os.path.basename(src)
        copy = os.path.join(tmp, base)
        stats = make_review_copy(src, copy)
        try: pdf = to_pdf(copy, tmp)   # 獨立的 LibreOffice 設定資料夾＋失敗重試＋清楚的錯誤訊息，都在 soffice_run.py
        except SofficeError as e: raise SystemExit(str(e))
        subprocess.run(['pdftoppm', '-r', str(dpi), '-jpeg', pdf, os.path.join(out_dir, prefix)], check=True)
        imgs = []
        for f in sorted(glob.glob(os.path.join(out_dir, prefix + '-*.jpg'))):   # s-1.jpg／s-01.jpg → s01.jpg（頁序即簡報頁碼）
            n = int(f.rsplit('-', 1)[1].split('.')[0]); dst = os.path.join(out_dir, f'{prefix}{n:02d}.jpg')
            os.replace(f, dst); imgs.append(dst)
        return sorted(imgs), stats
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    opt = dict(a[2:].split('=', 1) for a in sys.argv[1:] if a.startswith('--') and '=' in a)
    if not args: sys.exit(__doc__)
    dst = opt.get('out') or os.path.splitext(args[0])[0] + '_review_copy.pptx'
    r, c = make_review_copy(args[0], dst)
    print(f'{dst}：移除備忘稿小字 {r} 處、清空備忘稿 {c} 頁')

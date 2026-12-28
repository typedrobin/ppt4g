#!/usr/bin/env python3
"""把 pptx 做成單一 HTML 預覽檔（零依賴、離線可開）：逐頁翻看、縮圖列、講者備忘稿。
用法：python3 scripts/preview_html.py deck.pptx [--out=deck-preview.html] [--width=1280] [--status=狀態文字] [--status-kind=ok|warn]
--status 會在預覽上方顯示一個狀態標籤（deliver.py 用它標示驗收通過）；--status-kind=warn 用警示色。
做法：LibreOffice 轉 PDF → pdftoppm 轉圖 → 圖片內嵌成 base64 JPEG。這是「看」用的，不是 PowerPoint 的完全複製
（字型與少數效果與 PowerPoint 會有細微差異；只能看、不能編輯）。需要 soffice、pdftoppm、PIL、python-pptx。"""
import base64, glob, html, io, os, shutil, subprocess, sys, tempfile
from PIL import Image
from pptx import Presentation
from soffice_run import to_pdf, SofficeError
args = [a for a in sys.argv[1:] if not a.startswith('--')]; opt = dict(a.lstrip('-').split('=', 1) for a in sys.argv[1:] if a.startswith('--') and '=' in a)
if not args: sys.exit(__doc__)
src = os.path.abspath(args[0]); width = int(opt.get('width', 1280)); out = opt.get('out') or os.path.splitext(src)[0] + '-preview.html'
status = opt.get('status', ''); skind = 'warn' if opt.get('status-kind') == 'warn' else 'ok'
pill = f'<span class="st st-{skind}">{html.escape(status)}</span>' if status else ''
tmp = tempfile.mkdtemp(prefix='prevhtml_')
try:
    try: pdf = to_pdf(src, tmp)   # 獨立的 LibreOffice 設定資料夾＋失敗重試＋清楚的錯誤訊息，都在 soffice_run.py
    except SofficeError as e: sys.exit(str(e))
    prs = Presentation(src); pw_in = prs.slide_width / 914400
    subprocess.run(['pdftoppm', '-png', '-r', str(max(30, round(width / pw_in))), pdf, os.path.join(tmp, 'p')], check=True)
    files = sorted(glob.glob(os.path.join(tmp, 'p-*.png')))
    slides = []
    for i, f in enumerate(files):
        im = Image.open(f).convert('RGB'); b = io.BytesIO(); im.save(b, 'JPEG', quality=80, optimize=True)
        t = ''
        if i < len(prs.slides) and prs.slides[i].has_notes_slide: t = (prs.slides[i].notes_slide.notes_text_frame.text or '').strip()
        slides.append((base64.b64encode(b.getvalue()).decode(), t, im.size))
    title = html.escape(os.path.splitext(os.path.basename(src))[0]); w, h = slides[0][2]
    imgs = ''.join(f'<img class="s" id="s{i}" alt="第 {i + 1} 頁" data-n="{html.escape(t, quote=True)}" src="data:image/jpeg;base64,{d}">' for i, (d, t, _) in enumerate(slides))
    page = f'''<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{title} 預覽</title>
<style>
:root{{--bg:#f4f4f6;--fg:#23232b;--mut:#6b6b78;--card:#fff;--line:#d9d9e0;--acc:#3b4cca}}
@media (prefers-color-scheme:dark){{:root:not([data-theme="light"]){{--bg:#16161b;--fg:#ececf1;--mut:#9a9aa8;--card:#1f1f26;--line:#34343e;--acc:#8c98ff}}}}
*{{box-sizing:border-box}}body{{margin:0;background:var(--bg);color:var(--fg);font:16px/1.6 system-ui,"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif}}
header{{display:flex;gap:12px;align-items:center;justify-content:space-between;padding:10px 16px;border-bottom:1px solid var(--line);background:var(--card)}}
header h1{{font-size:16px;margin:0;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}}
.bar{{display:flex;gap:8px;align-items:center;color:var(--mut);font-size:14px;white-space:nowrap}}
.st{{border:1px solid var(--line);border-radius:999px;padding:2px 10px;font-size:12px;white-space:normal}}.st-ok{{color:var(--acc);border-color:var(--acc)}}.st-warn{{color:#d9480f;border-color:#d9480f}}
button{{font:inherit;color:var(--fg);background:var(--card);border:1px solid var(--line);border-radius:8px;padding:6px 14px;cursor:pointer}}button:hover{{border-color:var(--acc)}}
main{{max-width:1280px;margin:0 auto;padding:16px}}
#stage{{background:var(--card);border:1px solid var(--line);border-radius:10px;overflow:hidden;line-height:0}}#stage img{{width:100%;height:auto;display:block}}
#notes{{margin-top:12px;padding:12px 16px;background:var(--card);border:1px solid var(--line);border-radius:10px;color:var(--fg);font-size:15px;white-space:pre-wrap}}#notes:empty::before{{content:"（這一頁沒有講者備忘稿）";color:var(--mut)}}
#thumbs{{display:flex;gap:8px;overflow-x:auto;padding:12px 2px 4px}}#thumbs button{{flex:0 0 auto;padding:0;border-radius:6px;overflow:hidden;line-height:0;position:relative;width:132px}}
#thumbs img{{width:100%;height:auto;display:block}}#thumbs button[aria-current=true]{{outline:3px solid var(--acc);outline-offset:1px}}#thumbs span{{position:absolute;right:4px;bottom:2px;font-size:11px;line-height:1.2;background:rgba(0,0,0,.6);color:#fff;border-radius:4px;padding:1px 5px}}
@media (max-width:600px){{main{{padding:8px}}header{{padding:8px 10px}}}}
</style></head><body>
<header><h1>{title}</h1><div class="bar">{pill}<button id="prev" aria-label="上一頁">←</button><span id="pos"></span><button id="next" aria-label="下一頁">→</button><button id="nt" aria-pressed="true">備忘稿</button></div></header>
<main><div id="stage"></div><div id="notes"></div><div id="thumbs" role="list"></div></main>
<div hidden id="src">{imgs}</div>
<script>
const S=[...document.querySelectorAll('#src .s')];let i=0,show=true;const $=id=>document.getElementById(id);
S.forEach((im,k)=>{{const b=document.createElement('button');b.setAttribute('aria-label','第 '+(k+1)+' 頁');b.innerHTML='<img alt="" src="'+im.src+'"><span>'+(k+1)+'</span>';b.onclick=()=>go(k);$('thumbs').appendChild(b)}});
function go(k){{i=Math.max(0,Math.min(S.length-1,k));$('stage').innerHTML='';const c=S[i].cloneNode();c.removeAttribute('id');$('stage').appendChild(c);$('notes').textContent=show?S[i].dataset.n:'';$('notes').style.display=show?'':'none';$('pos').textContent=(i+1)+' / '+S.length;
[...$('thumbs').children].forEach((b,k)=>b.setAttribute('aria-current',k===i));$('thumbs').children[i].scrollIntoView({{inline:'center',block:'nearest'}});$('prev').disabled=i===0;$('next').disabled=i===S.length-1}}
$('prev').onclick=()=>go(i-1);$('next').onclick=()=>go(i+1);$('nt').onclick=()=>{{show=!show;$('nt').setAttribute('aria-pressed',show);go(i)}};
addEventListener('keydown',e=>{{if(e.key==='ArrowRight'||e.key==='PageDown'||e.key===' ')go(i+1);else if(e.key==='ArrowLeft'||e.key==='PageUp')go(i-1);else if(e.key==='Home')go(0);else if(e.key==='End')go(S.length-1)}});
go(0);
</script></body></html>'''
    open(out, 'w', encoding='utf-8').write(page); print(out, f'{len(slides)} 頁', f'{os.path.getsize(out) // 1024} KB')
finally:
    shutil.rmtree(tmp, ignore_errors=True)

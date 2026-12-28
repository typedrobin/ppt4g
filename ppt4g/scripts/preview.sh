#!/bin/sh
# 用法：sh preview.sh deck.pptx  → 轉低解析縮圖，6 頁一張總表，印出路徑
HERE=$(cd "$(dirname "$0")" && pwd); D=$(dirname "$1"); B=$(basename "$1" .pptx)
command -v pdftoppm >/dev/null 2>&1 || { echo "找不到 pdftoppm（Poppler）：請安裝，並確認它在 PATH 裡" >&2; exit 1; }
python3 "$HERE/soffice_run.py" "$1" "$D" >/dev/null || exit 1   # 轉 PDF 的各種失敗（缺 soffice、逾時、轉檔失敗）都由 soffice_run.py 印一行原因
rm -f "$D"/$B-pg-*.jpg "$D"/$B-sheet*.jpg
pdftoppm -jpeg -r 40 "$D/$B.pdf" "$D/$B-pg"
python3 -I - "$D" "$B" <<'PY'
import sys,glob
from PIL import Image
d,b=sys.argv[1:3]; fs=sorted(glob.glob(f'{d}/{b}-pg-*.jpg')); w,h=Image.open(fs[0]).size
for k in range(0,len(fs),6):
    sh=Image.new('RGB',(w*2+10,h*3+20),'white')
    for j,f in enumerate(fs[k:k+6]): sh.paste(Image.open(f),((j%2)*(w+10),(j//2)*(h+10)))
    p=f'{d}/{b}-sheet{k//6+1}.jpg'; sh.save(p,quality=82); print(p)
PY

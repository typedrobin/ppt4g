#!/bin/sh
# 迴歸測試：建出全部範例（含所有圖解類型）→ check_deck → visual_check，與 maintaining/tests/baseline.txt 比對。
# 用法：sh maintaining/tests/smoke.sh          比對（有變差就回傳 1）
#       sh maintaining/tests/smoke.sh --update 以目前結果更新基準
#       sh maintaining/tests/smoke.sh --norm-test 只測比對前的數字統一規則（幾秒）
# 改 ppt4g.js／diagrams.js 前後各跑一次。
cd "$(dirname "$0")/../.." || exit 2
# 比對前先把「會隨頁數變動的數字」統一，避免新增範例頁後平均字數變了就被誤判成新警告：
# 只統一全份標題／重點句的平均字數（平均只有 X em）；頁面層級警告（含頁號）、錯誤、必修一律照原文比對，不放寬
NORM='s/（[^）]*）//g; s/「[^」]*」//g; s/(平均只有) [0-9.]+ em/\1 N em/'
if [ "$1" = "--norm-test" ]; then   # 只測上面這條統一規則：該統一的要相同、不該統一的要不同
  n() { printf '%s\n' "$1" | sed -E "$NORM"; }; bad=0
  [ "$(n '[x] 警告 全份標題平均只有 9.4 em；建議')" = "$(n '[x] 警告 全份標題平均只有 8.6 em；建議')" ] || { echo "FAIL 標題平均字數應被統一"; bad=1; }
  [ "$(n '[x] 警告 全份重點句平均只有 10.4 em（56pt 一行約 21 em）；建議')" = "$(n '[x] 警告 全份重點句平均只有 8.6 em（56pt 一行約 21 em）；建議')" ] || { echo "FAIL 重點句平均字數應被統一"; bad=1; }
  [ "$(n '[x] 警告 第5頁：標題只有立場詞')" != "$(n '[x] 警告 第6頁：標題只有立場詞')" ] || { echo "FAIL 頁號不可被統一"; bad=1; }
  [ "$(n '[x] 警告 全份標題平均只有 9.4 em；建議')" != "$(n '[x] 警告 全份重點句平均只有 9.4 em；建議')" ] || { echo "FAIL 不同種類的警告不可被統一成同一行"; bad=1; }
  [ "$(n '[x] 必修 第3頁 文字超出')" != "$(n '[x] 必修 第3頁 文字重疊')" ] || { echo "FAIL 必修訊息不可被統一"; bad=1; }
  [ $bad -eq 0 ] && echo "norm-test 通過" ; exit $bad
fi
OUT=$(mktemp -d); export PPT4G_OUT="$OUT"
export PPT4G_ALLOW_VIOLATIONS=1   # 範例檔是型錄、不是完整簡報（沒有結論頁），關卡降級為警告；真正的簡報不可設定這個變數
RES="$OUT/result.txt"; : > "$RES"
# v10.26 提速（檢查項目不變）：
#  ① 插圖 SVG→PNG 快取：同一份 SVG＋主題的 PNG 位元組相同，第一次照轉，之後由 make.js 直接複製（只在這裡設，一般建置不快取）
#  ② 三支最慢、彼此獨立的測試（背景圖轉色、封面大綱、脫稿可讀關卡）在技能的「獨立複本」上背景執行，與下面的前景測試同時跑；
#     用複本是因為前景會在技能根目錄寫暫存規格檔、搬動 assets/bg16b9，背景若讀同一份會互相干擾。背景任何一項失敗，結尾 wait 後照樣 FAIL
export PPT4G_SVG_CACHE="$OUT/svgcache"
PAR="$OUT/par"; PO="$OUT/par_out"; mkdir -p "$PO"
cp -R . "$PAR" || { echo "FAIL 無法建立平行測試用的技能複本"; exit 2; }
par_tests() {
  cd "$PAR" || exit 2
  export PPT4G_OUT="$PO"
  bgrun() { "$@" & echo $! >"$OUT/par.cur"; wait $!; }   # 記下目前子程序，前景失敗時一起收掉
  bgrun env PPT4G_ALLOW_VIOLATIONS=0 node make.js example_spec.json >"$PO/spec.log" 2>&1 || { echo "FAIL 平行段落：範例規格檔建置失敗"; tail -8 "$PO/spec.log"; exit 1; }
  bgrun python3 maintaining/tests/check_bg_recolor.py >"$OUT/bgrecolor.log" 2>&1 || { echo "FAIL 背景圖依主題轉色測試未通過"; tail -8 "$OUT/bgrecolor.log"; exit 1; }
  # 議題 #58：自訂背景圖有沒有擋到文字、同一組圖只問一次（測試自己再複製一份技能）
  bgrun env -u PPT4G_OUT PPT4G_ALLOW_VIOLATIONS=0 python3 maintaining/tests/check_bg_overlap.py >"$OUT/bgoverlap.log" 2>&1 || { echo "FAIL 背景圖遮擋檢查測試未通過"; grep -E "FAIL|Error" "$OUT/bgoverlap.log" | head -8; tail -3 "$OUT/bgoverlap.log"; exit 1; }
  # v10.17：封面、大綱、置中、結尾頁問與答的反向測試與渲染量測（約 2 分鐘）納入全測；這個測試自己指定輸出資料夾，所以呼叫時要清掉 PPT4G_OUT（否則檔案寫到別處而判成找不到），並把 PPT4G_ALLOW_VIOLATIONS 設回 0（否則反向測試的壞規格會被放行）
  bgrun env -u PPT4G_OUT PPT4G_ALLOW_VIOLATIONS=0 python3 maintaining/tests/check_cover_outline.py >"$OUT/coveroutline.log" 2>&1 || { echo "FAIL 封面、大綱、置中、結尾頁測試未通過"; grep -E "^FAIL" "$OUT/coveroutline.log" | head -5; tail -3 "$OUT/coveroutline.log"; exit 1; }
  # v8.1：審稿用複本看不到備忘稿（植入標記，含原檔對照組）；脫稿可讀驗收與交付關卡沒做完就放不出去
  bgrun python3 maintaining/tests/check_readability_gate.py "$PO/example_spec.pptx" >"$OUT/rd.log" 2>&1 || { echo "FAIL 審稿用複本／脫稿可讀驗收／交付關卡測試未通過"; grep -E "FAIL|未通過" "$OUT/rd.log" | head -8; tail -3 "$OUT/rd.log"; exit 1; }
  # 議題 #15：主題預覽真的跑一次（4:3＋目前的背景圖），每種配色都要有一格、彼此不同
  bgrun env PPT4G_OUT="$OUT" PPT4G_ALLOW_VIOLATIONS=0 python3 scripts/theme_preview.py --aspect=4:3 --out="$OUT/theme.jpg" >"$OUT/theme.log" 2>&1 || { echo "FAIL 主題預覽產生失敗"; tail -5 "$OUT/theme.log"; exit 1; }
  bgrun python3 -c "
import json, sys
from PIL import Image
n = len(json.load(open('themes.json', encoding='utf8'))); im = Image.open('$OUT/theme.jpg').convert('RGB'); rows = -(-n // 2); W, H = im.size
cells = {im.crop((W * (i % 2) // 2, H * (i // 2) // rows, W * (i % 2 + 1) // 2, H * (i // 2 + 1) // rows)).resize((60, 30)).tobytes() for i in range(n)}
sys.exit(0 if len(cells) == n and W > 1000 and H > 1000 else f'主題預覽只有 {len(cells)} 種不同畫面，應有 {n} 種；尺寸 {im.size}')" >"$OUT/theme2.log" 2>&1 || { echo "FAIL 主題預覽內容不對"; cat "$OUT/theme2.log"; exit 1; }
  echo "OK 平行段落（背景圖轉色、背景圖遮擋、封面大綱、脫稿可讀關卡、主題預覽）"
}
( par_tests ) >"$OUT/par.log" 2>&1 &
PARPID=$!
# 收整棵程序樹（連 gate.py、soffice 等孫程序）：從 /proc/*/stat 第 4 欄找子程序；沒有 /proc 的系統只收得到這一層
kids() { for f in /proc/[0-9]*/stat; do read -r p c st pp r <"$f" 2>/dev/null && [ "$pp" = "$1" ] && echo "$p"; done; }
kill_tree() { for c in $(kids "$1"); do kill_tree "$c"; done; kill "$1" 2>/dev/null; }
stop_par() { [ -n "$PARPID" ] && { kill_tree "$PARPID"; for p in $(cat "$OUT/par.cur" 2>/dev/null); do kill_tree "$p"; done; }; PARPID=; }
trap stop_par EXIT
for ex in example example_flow example_timeline example_hierarchy example_network example_compare example_data; do
  node "$ex.js" >"$OUT/$ex.log" 2>&1 || { echo "FAIL 建置失敗：$ex.js"; tail -5 "$OUT/$ex.log"; exit 1; }
  # v9.19：範例是型錄，建置時不可有「圖解文字可能溢出」或「找不到圖示」警告（baseline 只記 check_deck／視覺／schema 的輸出，這兩種要另外擋）
  if grep -E "圖解文字可能溢出|找不到圖示" "$OUT/$ex.log" >"$OUT/$ex.warn"; then echo "FAIL 範例建置出現溢出或缺圖示警告：$ex.js"; head -5 "$OUT/$ex.warn"; exit 1; fi
  # 把頁面層級的警告壓成「頁號＋類型」，避免因文字細節差異而誤報
  python3 scripts/check_deck.py "$OUT/$ex.pptx" | sed "s/^/[$ex] /" | sed -E "$NORM" >>"$RES"
  python3 scripts/visual_check.py "$OUT/$ex.pptx" | sed "s/^/[$ex] /" >>"$RES"
  python3 scripts/schema_check.py "$OUT/$ex.pptx" | sed "s/^/[$ex] /" >>"$RES"      # 官方 schema 驗證
  # 議題 #20：存檔時已修正過結構，再檢查一次必須沒有問題（修正程式每次都說「有修正」的話，正式簡報會被關卡誤擋、刪檔）
  python3 scripts/fix_pptx.py "$OUT/$ex.pptx" --check >"$OUT/$ex.fix" 2>&1 || { echo "FAIL 存檔後再檢查仍有結構問題：$ex.js"; cat "$OUT/$ex.fix"; exit 1; }
  # 範例的關卡降級為警告，被放行的必修項目逐項與基準比對，多出新的就失敗；印出的項數要和總數一致，避免明細漏印
  N=$(sed -nE 's/.*PPT4G_ALLOW_VIOLATIONS=1：以下 ([0-9]+) 項.*/\1/p' "$OUT/$ex.log"); [ "${N:-0}" -eq "$(grep -c '^放行 ' "$OUT/$ex.log")" ] || { echo "FAIL 被放行的必修項目沒有逐項印出：$ex.js"; exit 1; }
  grep '^放行 ' "$OUT/$ex.log" | sed "s/^/[$ex] /" >>"$RES"
done
# 議題 #20：不堆疊的面積圖用不放寬的關卡實際建置，檔案必須留得下來
cat >"$OUT/area.js" <<'JS'
const V = require(process.argv[2] + '/ppt4g.js');
(async () => {
  V.create({ title: '面積圖關卡測試' });
  const s = V.page('測試頁', '兩組資料的走勢', { notes: '這是測試頁。'.repeat(40) }), labels = ['一月', '二月', '三月'];
  V.chart(s, 'area', [{ name: '甲', labels, values: [3, 5, 4] }, { name: '乙', labels, values: [2, 3, 6] }], {});
  await V.save(process.argv[3]);
})().catch((e) => { console.error(e.message); process.exit(1); });
JS
PPT4G_ALLOW_VIOLATIONS=0 node "$OUT/area.js" "$PWD" "$OUT/area.pptx" >"$OUT/area.log" 2>&1 && [ -s "$OUT/area.pptx" ] || { echo "FAIL 不堆疊的面積圖被關卡誤擋"; tail -5 "$OUT/area.log"; exit 1; }
# 議題 #12：字被方塊切掉必須擋下（樹狀圖、心智圖字太長；洋蔥圖壓線；字被上層方塊蓋住），正常頁不可誤擋
# 議題 #33：備忘稿小字和橫幅有同一個詞時不可誤擋（第 7 頁）；橫幅真的太長、掉進備忘稿區時仍要擋下（第 8 頁）
cat >"$OUT/clip.js" <<'JS'
const root = process.argv[2], V = require(root + '/ppt4g.js'), D = require(root + '/diagrams.js');
(async () => {
  V.create({ title: '切字測試' });
  const pg = (t) => V.page(t, '測試字有沒有被切掉', { icon: 'FaRoute', notes: '這是測試頁。'.repeat(40) }); let s;
  D.tree(pg('樹狀圖'), { root: { label: '總公司', children: [{ label: '這是一個非常非常長的部門名稱放不下', children: [{ label: '甲' }, { label: '乙' }] }, { label: '丙', children: [{ label: '丁' }, { label: '戊' }] }] } });
  D.mindmap(pg('心智圖'), { center: '中心主題', branches: [{ label: '這個分支的名稱寫得太長了', kids: ['一', '二'] }, { label: '乙', kids: ['三', '四'] }] });
  D.onion(pg('洋蔥圖'), { rings: ['集團總部與海外分公司', '公司層級的管理單位', '最內層的執行單位'], notes: ['外', '中', '內'] });
  s = pg('蓋住'); V.T(s, '這行字會被方塊蓋住一半', { x: 3, y: 5, w: 8, h: 1, fontSize: 36 }); V.box(s, 6, 4.8, 5, 1.5, V.ACC.core.tint, 'cover');
  s = pg('正常'); V.box(s, 2.5, 4.8, 9, 1.5, V.ACC.core.tint, 'card'); V.T(s, '這行字沒有問題', { x: 3, y: 5, w: 8, h: 1, fontSize: 36 });
  D.flywheel(pg('飛輪'), { center: '成長飛輪', steps: [{ label: '更多使用者' }, { label: '更多內容' }, { label: '更好體驗' }, { label: '口碑擴散' }] });
  const ai = (t) => V.page(t, '備忘稿和橫幅有同一個詞', { icon: 'FaRoute', notes: '這段話提到 AI 工具。'.repeat(20) });
  V.footStrip(ai('同詞'), '審稿者（沒參與製作的 AI）把關');
  V.footStrip(ai('橫幅太長'), '這句橫幅寫得實在太長了'.repeat(12) + ' AI 把關');
  await V.save(process.argv[3]);
})().catch((e) => { console.error(e); process.exit(1); });
JS
node "$OUT/clip.js" "$PWD" "$OUT/clip.pptx" >"$OUT/clip.log" 2>&1 || { echo "FAIL 切字測試簡報建置失敗"; tail -5 "$OUT/clip.log"; exit 1; }
python3 scripts/visual_check.py "$OUT/clip.pptx" --gate >"$OUT/clip.txt" 2>&1; [ $? -eq 3 ] || { echo "FAIL 字被方塊切掉沒有擋下"; cat "$OUT/clip.txt"; exit 1; }
for p in 1 2 3 4 8; do grep -q "^必修 第${p}頁：.*被方塊切掉" "$OUT/clip.txt" || { echo "FAIL 第 $p 頁字被切掉卻沒抓到"; cat "$OUT/clip.txt"; exit 1; }; done
grep -qE "第[567]頁：.*被方塊切掉" "$OUT/clip.txt" && { echo "FAIL 正常頁被誤判成字被切掉"; cat "$OUT/clip.txt"; exit 1; }
# 議題 #6：卡片、對照、流程的內文超出方塊要擋、剛好放得下的不可誤擋；章節副標英文名稱整個換行、折成 3 行要擋
# 議題 #18：空白偵測的校準頁——故意留白的兩頁要提醒，內容充足的一頁不可提醒
cat >"$OUT/calib.js" <<'JS'
const V = require(process.argv[2] + '/ppt4g.js');
(async () => {
  V.create({ title: '校準測試', theme: '海軍藍' });
  const t = '客服人員先看問題的難度再決定交給誰處理，簡單的用標準答案回覆，困難的轉給專家，每週整理一次常見問題。'.repeat(4);
  const pg = (n) => V.page(n, '測試內文有沒有超框', { notes: '這是測試頁。'.repeat(40) }), it = (n, k) => Array.from({ length: n }, (_, i) => ({ head: '標題' + (i + 1), body: t.slice(0, k), icon: 'FaUsers' }));
  V.cards(pg('三張放得下'), it(3, 40), {}); V.cards(pg('四張放得下'), it(4, 20), {});
  V.compare(pg('對照放得下'), V.LAYOUT.top, 4.2, { head: '以前', body: t.slice(0, 60) }, { head: '現在', body: t.slice(0, 60) }, {});
  V.flow(pg('流程放得下'), V.LAYOUT.top, it(3, 45).map(({ icon, ...x }) => x), { h: 4.2 });
  V.cards(pg('三張超框'), it(3, 60), {}); V.cards(pg('四張超框'), it(4, 40), {});
  V.compare(pg('對照超框'), V.LAYOUT.top, 4.2, { head: '以前', body: t.slice(0, 100) }, { head: '現在', body: t.slice(0, 100) }, {});
  V.flow(pg('流程超框'), V.LAYOUT.top, it(3, 60).map(({ icon, ...x }) => x), { h: 4.2 });
  V.T(pg('幾乎空白'), '只有一行字', { x: 3, y: 5, w: 8, h: 1, fontSize: 32 });
  V.box(pg('下半空白'), 1.51, 3.95, 17.24, 2.6, V.ACC.core.main, 'card');
  V.box(pg('內容充足'), 1.51, 3.95, 17.24, 5.4, V.ACC.core.main, 'card');
  V.section('一、測', '從 CustomerServicePortal 到 AgenticRAGPlatform');          // 實際 2 行
  V.section('一、測', '先接 CustomerServicePortalAPI 與 ChatGPT 平台');            // 總字寬放得進 2 行，但英文名稱不拆，實際要 3 行
  await V.save(process.argv[3]);
})().catch((e) => { console.error(e); process.exit(1); });
JS
node "$OUT/calib.js" "$PWD" "$OUT/calib.pptx" >"$OUT/calib.log" 2>&1 || { echo "FAIL 校準簡報建置失敗"; tail -5 "$OUT/calib.log"; exit 1; }
python3 scripts/visual_check.py "$OUT/calib.pptx" --gate >"$OUT/calib.txt" 2>&1
for p in 5 6 7 8; do grep -q "^必修 第${p}頁：.*被方塊切掉" "$OUT/calib.txt" || { echo "FAIL 第 $p 頁內文超出方塊卻沒抓到"; cat "$OUT/calib.txt"; exit 1; }; done
grep -qE "^必修 第([1-4]|9|10|11)頁" "$OUT/calib.txt" && { echo "FAIL 放得下的頁被誤擋"; cat "$OUT/calib.txt"; exit 1; }
grep -q "^警告 第9頁：繪圖區只有" "$OUT/calib.txt" && grep -q "^警告 第10頁：繪圖區有連續空白帶" "$OUT/calib.txt" || { echo "FAIL 故意留白的頁沒有提醒"; cat "$OUT/calib.txt"; exit 1; }
grep -q "^警告 第11頁：繪圖區" "$OUT/calib.txt" && { echo "FAIL 內容充足的頁被說成留白"; exit 1; }
grep -q "^放行 第 13 頁章節副標太長" "$OUT/calib.log" || { echo "FAIL 折成 3 行的章節副標沒有擋下"; exit 1; }
grep -q "^放行 第 12 頁章節副標太長" "$OUT/calib.log" && { echo "FAIL 折成 2 行的章節副標被誤擋"; exit 1; }
echo "OK 卡片超框、留白校準、章節副標"
# 議題 #15：系統沒有中文字型時，不可以說視覺檢查通過；LibreOffice 連線受限時要說明原因
cat >"$OUT/nofont.conf" <<'XML'
<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig><include>/etc/fonts/fonts.conf</include><selectfont><rejectfont><glob>*CJK*</glob><glob>*unifont*</glob>
<pattern><patelt name="lang"><string>zh-tw</string></patelt></pattern><pattern><patelt name="lang"><string>zh-cn</string></patelt></pattern><pattern><patelt name="lang"><string>ja</string></patelt></pattern></rejectfont></selectfont></fontconfig>
XML
if [ -z "$(FONTCONFIG_FILE="$OUT/nofont.conf" fc-list ':charset=7684' family)" ]; then
  FONTCONFIG_FILE="$OUT/nofont.conf" PPT4G_ALLOW_VIOLATIONS=0 node "$OUT/area.js" "$PWD" "$OUT/nofont.pptx" >"$OUT/nofont.log" 2>&1; grep -q "提醒：視覺檢查未能執行（系統沒有中文字型" "$OUT/nofont.log" || { echo "FAIL 沒有中文字型時沒有說明視覺檢查不可信"; cat "$OUT/nofont.log"; exit 1; }
else echo "FAIL 測試環境的中文字型沒有全部遮住，請補進 nofont.conf"; exit 1; fi
grep -q "提醒：" "$OUT/area.log" && { echo "FAIL 有中文字型時不該出現視覺檢查提醒"; exit 1; }
python3 - "$OUT" <<'PY' || exit 1
import os, stat, sys
sys.path.insert(0, 'scripts'); import soffice_run as S
d = os.path.join(sys.argv[1], 'nosock'); os.makedirs(d); src = os.path.join(d, 'a.pptx'); open(src, 'w').close()
def exe(name, body): p = os.path.join(d, name); open(p, 'w').write(body); os.chmod(p, 0o755); return p
bad = exe('soffice', '#!/bin/sh\necho "Warning: failed to launch javaldx" >&2\nexit 1\n')
S.find_soffice = lambda: bad; S._unix_socket_ok = lambda: False; S.BUILTIN = '/不存在'
try: S.to_pdf(src, d); print('FAIL 連線受限時應該失敗'); sys.exit(1)
except S.SofficeError as e:
    if '本機連線' not in str(e): print('FAIL 連線受限時沒有說明原因：', e); sys.exit(1)
S.BUILTIN = exe('builtin.py', 'import sys, os\no = sys.argv[sys.argv.index("--outdir") + 1]\nopen(os.path.join(o, "a.pdf"), "w").close()\n')
if not os.path.exists(S.to_pdf(src, d)): print('FAIL 連線受限時沒有改用備援'); sys.exit(1)
print('OK 沒有中文字型、LibreOffice 連線受限')
PY
# 全部圖解範例必須通過 diagram_schema 驗證，並能實際呼叫對應的圖解函式
node maintaining/tests/check_diagram_examples.js >"$OUT/examples.log" 2>&1 || { echo "FAIL 圖解範例驗證未通過"; tail -8 "$OUT/examples.log"; exit 1; }
node maintaining/tests/check_illus_rules.js >"$OUT/illus.log" 2>&1 || { echo "FAIL 插圖規則測試未通過"; tail -8 "$OUT/illus.log"; exit 1; }
node maintaining/tests/check_deck_terms.js >"$OUT/terms.log" 2>&1 || { echo "FAIL 本簡報術語（deckTerms）檢查測試未通過"; tail -8 "$OUT/terms.log"; exit 1; }
# v10.25：規劃快照（B）、備忘稿過場結尾（C）、--plan 結構列印（E）、--default-theme
python3 - >"$OUT/v1025.log" 2>&1 <<'PY' || { echo "FAIL v10.25 規格檢查（規劃快照、過場結尾、--plan）測試未通過"; tail -8 "$OUT/v1025.log"; exit 1; }
import json, copy, subprocess, sys, os
base = json.load(open('example_spec.json', encoding='utf8')); bad = []
def chk(sp, name, args=('--check',)):
    json.dump(sp, open(name, 'w', encoding='utf8'), ensure_ascii=False)
    r = subprocess.run(['node', 'make.js', name, *args], capture_output=True, text=True); os.remove(name); return r.returncode, r.stdout + r.stderr
def expect(ok, msg):
    print(('ok   ' if ok else 'FAIL ') + msg)
    if not ok: bad.append(msg)
s = copy.deepcopy(base); del s['meta']['planSnapshot']; rc, out = chk(s, 'smoke_v_a.json')
expect(rc == 1 and 'meta.planSnapshot' in out and '--freeze-plan' in out, '缺規劃快照：--check 擋下並指示 --freeze-plan')
rc, out = chk(copy.deepcopy(base), 'smoke_v_b.json'); expect(rc == 0 and '與規劃快照沒有差異' in out, '快照與規格一致：--check 通過並說明沒有差異')
s = copy.deepcopy(base); s['meta']['theme'] = '森林綠'; cs = [x for x in s['slides'] if x.get('layout') != 'section']; cs[0]['blocks'].append({'type': 'stat', 'num': '42', 'label': '測試數字'})
rc, out = chk(s, 'smoke_v_c.json'); expect(rc == 0 and '配色：規劃' in out and '數字卡 新加的' in out, '改配色、加數字卡：只列出差異、不擋建置')
s = copy.deepcopy(base); del s['meta']['planSnapshot']; json.dump(s, open('smoke_v_f.json', 'w', encoding='utf8'), ensure_ascii=False)
r1 = subprocess.run(['node', 'make.js', 'smoke_v_f.json', '--freeze-plan'], capture_output=True, text=True); r2 = subprocess.run(['node', 'make.js', 'smoke_v_f.json', '--freeze-plan'], capture_output=True, text=True)
fz = json.load(open('smoke_v_f.json', encoding='utf8'))['meta'].get('planSnapshot'); os.remove('smoke_v_f.json')
expect(r1.returncode == 0 and r2.returncode == 1 and fz and fz['contentPages'] == len([x for x in base['slides'] if x.get('layout') != 'section']), '--freeze-plan 寫入快照；已有快照時拒絕覆寫')
s = copy.deepcopy(base); n = s['slides'][1]['notes']; k = n.rstrip().rfind('。'); s['slides'][1]['notes'] = n[:k + 1] + '這就是規格檔最重要的價值所在。'
rc, out = chk(s, 'smoke_v_d.json'); expect(rc == 1 and '備忘稿最後一句必須是過場' in out, '備忘稿用總結句收尾（沒有過場詞）：擋下')
s = copy.deepcopy(base)
for x in s['slides'][:-1]:
    n = x['notes']; k = n.rstrip().rfind('。'); x['notes'] = n[:k + 1] + '那接下來的這一頁，到底要回答的是什麼樣的問題呢？'
rc, out = chk(s, 'smoke_v_e.json'); expect(rc == 0 and '過場句型單調' in out, '問句收尾超過 60%：只提醒句型單調、不擋')
rc, out = chk(copy.deepcopy(base), 'smoke_v_g.json'); expect('過場句型單調' not in out, '範例規格的過場句型有變化：不提醒')
s = copy.deepcopy(base); s['slides'][2]['blocks'] = [{'type': 'diagram', 'kind': 'dataflow', 'nodes': [{'id': 'u', 'label': '使用者', 'kind': 'ext'}, {'id': 'p', 'label': '處理', 'kind': 'proc'}], 'edges': [{'from': 'u', 'to': 'p', 'label': '請求'}], 'layout': [['u'], ['p']]}]
rc, out = chk(s, 'smoke_v_h.json', ('--plan',)); expect(rc == 0 and '連線：使用者 →（請求） 處理' in out and 'u、p' not in out and '標題：' in out, '--plan 印出結構、節點代號換成標籤')
r = subprocess.run(['node', 'make.js', '--default-theme'], capture_output=True, text=True); expect(r.returncode == 0 and r.stdout.strip() in json.load(open('themes.json', encoding='utf8')), f'--default-theme 印出主題（{r.stdout.strip()}）')
s = copy.deepcopy(base); s['meta']['source'] = 'no_such_source.md'; rc, out = chk(s, 'smoke_v_i.json'); expect(rc == 1 and '找不到原文檔' in out, 'meta.source 檔案不存在：擋下')
sys.exit(1 if bad else 0)
PY
node maintaining/tests/check_hub_layout.js >"$OUT/hub.log" 2>&1 || { echo "FAIL 樞紐圖排版測試未通過"; tail -8 "$OUT/hub.log"; exit 1; }
# 5–6 張卡加橫幅（16:9）：圖示在標題上方時內文會跑出卡片，要自動改放標題左邊；放得下的排法、自己指定 iconTop 的不可被改
node - >"$OUT/cards.log" 2>&1 <<'JS' || { echo "FAIL 卡片圖示自動移到標題左邊"; tail -8 "$OUT/cards.log"; exit 1; }
const V = require('./ppt4g.js'); V.create({ title: 't' });
const run = (n, h, extra = {}, head = '沒人認領', body = '等有空的人才會打開看') => {
  const heads = [], warns = [], w = console.warn; console.warn = (m) => warns.push(String(m));
  const s = V.page('標題', '重點句', { notes: '測'.repeat(220) }), P = Object.getPrototypeOf(s), add = P.addText; P.addText = function (t, o) { if (t === head) heads.push(o); return add.call(this, t, o); };
  try { V.cards(s, Array.from({ length: n }, () => Object.assign({ head, body, icon: 'FaEnvelope', accent: 'core' }, extra)), { y: V.LAYOUT.top, h }); } finally { console.warn = w; P.addText = add; }
  return { left: heads.length === n && heads.every((o) => o.valign === 'middle'), over: warns.some((m) => /卡片內容估計/.test(m)) };
};
const strip = V.zone(true).h, full = V.zone(false).h, bad = [], ok = (name, v) => { if (!v) bad.push(name); };
for (const n of [5, 6]) { const r = run(n, strip); ok(`${n} 張加橫幅 10 字：圖示在左、放得下`, r.left && !r.over); }
{ const r = run(6, strip, {}, '沒人認領', '等有空的人才會打開看呢'); ok('11 字：圖示在左，仍要提醒', r.left && r.over); }
{ const r = run(6, strip, { iconTop: true }); ok('自己指定 iconTop 不改', !r.left && r.over); }
{ const r = run(6, strip, {}, '這個標題長到放不下一行'); ok('標題放不下一行時不改', !r.left && r.over); }
ok('3 張加橫幅維持圖示在上', !run(3, strip).left); ok('3 張無橫幅維持圖示在上', !run(3, full).left);
if (bad.length) { console.log(bad.join('\n')); process.exit(1); }
JS
echo "OK 卡片圖示自動移到標題左邊"
node maintaining/tests/check_overflow.js >"$OUT/overflow.log" 2>&1 || { echo "FAIL 圖解文字溢出估算測試未通過"; tail -8 "$OUT/overflow.log"; exit 1; }
# 議題 #45：數字卡標籤只差一點放不進一行時縮到 32pt 以上排成一行；真的要兩行的、短的都不變
node - >"$OUT/i45.log" 2>&1 <<'JS' || { echo "FAIL 數字卡標籤行數測試未通過"; tail -5 "$OUT/i45.log"; exit 1; }
const V = require('./ppt4g.js'); V.create({ title: '測試' }); let bad = 0;
const at = (label, o) => { const g = []; V.stat({ addShape() {}, addText(t, p) { g.push(p); }, addImage() {} }, 1, 1, 5.35, 2.25, '3 個', label, o); const f = (k) => g.find((p) => String(p.objectName).endsWith(k)); return { num: f('stat-num').fontSize, fs: f('stat-label').fontSize, rows: Math.round((f('stat-label').h - 0.05) * 72 / 1.3 / f('stat-label').fontSize) }; };
const ok = (m, r, c) => { console.log((c ? 'ok ' : 'FAIL ') + m, JSON.stringify(r)); if (!c) bad++; };
const short = at('修改完成並合併'), edge = at('以前漏抓的錯，已修好'), two = at('補測試抓到的漏洞，已修好'), own = at('以前漏抓的錯，已修好', { ls: 34 });
ok('短標籤：34pt 一行', short, short.fs === 34 && short.rows === 1);
ok('剛好一行：縮字排成一行，數字和短標籤差不多大', edge, edge.rows === 1 && edge.fs >= 32 && edge.num >= short.num);
ok('放不下一行：維持 34pt 兩行', two, two.fs === 34 && two.rows === 2);
ok('自己指定字級時不改', own, own.fs === 34);
process.exit(bad ? 1 : 0);
JS
# 議題 #43：分支圖三個以上分支時，標籤不可相疊、連線不可穿過標籤；四個分支要放得下說明加橫幅。分工圖六步四個字不拆字，放不下要提醒
node - >"$OUT/i43.log" 2>&1 <<'JS' || { echo "FAIL 分支圖標籤或分工圖拆字測試未通過"; tail -8 "$OUT/i43.log"; exit 1; }
const V = require('./ppt4g.js'), D = require('./diagrams.js'); let bad = 0; V.create({ title: '測試' });
const ok = (m, c) => { console.log((c ? 'ok ' : 'FAIL ') + m); if (!c) bad++; };
const rec = () => { const got = []; return { got, addText(t, o) { got.push(Object.assign({ t }, o)); }, addShape(k, o) { got.push(o); }, addImage() {} }; };
const run = (fn) => { const w = console.warn, e = console.error, msgs = []; console.warn = console.error = (m) => msgs.push(String(m)); const n = V.violations().length; try { fn(); } finally { console.warn = w; console.error = e; } return { msgs, viol: V.violations().length - n }; };
for (const n of [3, 4]) {
  const s = rec(), r = run(() => D.decision(s, { h: 4.74, question: '這是哪一種修改？', branches: ['小修', '畫面', '規則', '發布'].slice(0, n).map((tag) => ({ tag, label: '先看對照圖', sub: '同意後才合併' })) }));
  const P = s.got.filter((o) => o.objectName === 'dg-pill'), C = s.got.filter((o) => o.objectName === 'dg-conn');
  ok(`${n} 個分支：說明文字放得下`, r.viol === 0);
  ok(`${n} 個分支：標籤不相疊`, P.length === n && P.every((p, i) => !i || p.y - (P[i - 1].y + P[i - 1].h) > 0.1));
  ok(`${n} 個分支：連線停在標籤左邊`, C.length === n && C.every((c) => P.every((p) => c.x + c.w <= p.x + 0.01)));
}
const lanes = [{ label: '人' }, { label: 'AI' }, { label: '測試' }], sw = (labels) => { const s = rec(); return Object.assign(run(() => D.swimlane(s, { lanes, steps: labels.map((label, i) => ({ lane: i % 3, label })) })), { fs: s.got.filter((o) => labels.includes(o.t)).map((o) => o.fontSize) }); };
const a = sw(['寫下議題', '列出清單', '同意清單', '動手修改', '全部檢查', '合併']), b = sw(['提出申請', '主管簽核', '系統入帳', '通知']), c = sw(['寫下新議題', '列出清單', '同意清單', '動手修改', '全部檢查', '合併']);
ok('六步四個字：不提醒，字級一致用 28pt', a.msgs.length === 0 && a.fs.length === 6 && a.fs.every((x) => x === 28));
ok('四步：維持 32pt', b.msgs.length === 0 && b.fs.every((x) => x === 32));
ok('六步五個字：提醒並點名', c.msgs.some((m) => /只剩一個字/.test(m) && /寫下新議題/.test(m)));
process.exit(bad ? 1 : 0);
JS
node maintaining/tests/check_trap_cases.js >"$OUT/trap.log" 2>&1 || { echo "FAIL 已知陷阱斷言未通過（五個為什麼、氣泡相疊、圖示庫）"; grep -E "^FAIL" "$OUT/trap.log" | head -5; tail -3 "$OUT/trap.log"; exit 1; }
node maintaining/tests/check_net_options.js >"$OUT/netopt.log" 2>&1 || { echo "FAIL net 新選項（centerH、edgeL、edgeR）測試未通過"; tail -8 "$OUT/netopt.log"; exit 1; }
node maintaining/tests/check_tile_layout.js >"$OUT/tile.log" 2>&1 || { echo "FAIL 大數字卡、數字卡小字、比較表左欄的版面測試未通過（議題 #49）"; tail -8 "$OUT/tile.log"; exit 1; }
# 背景圖依主題轉色（check_bg_recolor.py）、封面大綱（check_cover_outline.py）：v10.26 起移到上方的平行段落
# 規格檔路線（make.js）必須在「不降級」的情況下通過全部關卡
# v10.10.0：建範例規格檔不可改到 assets/example 的插圖（SVG 轉出的 PNG 放暫存資料夾）
PNG_BEFORE=$(cat assets/example/*.png | md5sum)
PPT4G_ALLOW_VIOLATIONS=0 node make.js example_spec.json >"$OUT/spec.log" 2>&1 || { echo "FAIL 規格檔建置未通過關卡：example_spec.json"; tail -8 "$OUT/spec.log"; exit 1; }
# v10.21：規格檔範例也不可有「圖解文字可能溢出」或「找不到圖示」警告（v10.19 起只動規格檔範例時改跑 --check，這裡的全測補上原本只檢查 .js 範例的缺口）
if grep -E "圖解文字可能溢出|找不到圖示" "$OUT/spec.log" >"$OUT/spec.warn"; then echo "FAIL 規格檔範例建置出現溢出或缺圖示警告：example_spec.json"; head -5 "$OUT/spec.warn"; exit 1; fi
[ "$PNG_BEFORE" = "$(cat assets/example/*.png | md5sum)" ] || { echo "FAIL 建置範例規格檔改動了 assets/example 的 PNG（插圖應轉到暫存資料夾）"; exit 1; }
# v9.31.2：圖表要相容 Google 簡報：不可有 multiLvlStrRef（類別標籤只顯示 1 2 3）、不可靠 maxMin 軸反向排序；橫條圖第一項要在資料的最後（由下往上畫＝第一項在最上）
python3 - "$OUT/example_spec.pptx" <<'PY' || { echo "FAIL 圖表 Google 簡報相容測試未通過（multiLvlStrRef／maxMin／順序）"; exit 1; }
import sys,zipfile,re
z=zipfile.ZipFile(sys.argv[1]); n=0
for f in z.namelist():
    if re.fullmatch(r'ppt/charts/chart\d+\.xml',f):
        x=z.read(f).decode('utf8'); n+=1
        assert 'multiLvlStrRef' not in x, f+' 還有 multiLvlStrRef'
        assert 'val="maxMin"' not in x, f+' 還有 maxMin 軸反向'
        assert re.search(r'<c:cat>\s*<c:strRef>',x), f+' 類別標籤不是 strRef：'+re.search(r'<c:cat>.{0,120}',x,re.S).group(0)
assert n, '範例沒有圖表可測'
PY
# 4:3（20×15 吋）也必須在不降級的情況下通過全部關卡，且頁面高度確實是 15 吋
python3 -c "
import json;s=json.load(open('example_spec.json',encoding='utf8'));s['meta']['aspect']='4:3';s['meta']['output']='smoke43.pptx'
json.dump(s,open('smoke43_spec.json','w',encoding='utf8'),ensure_ascii=False)" || exit 1
PPT4G_ALLOW_VIOLATIONS=0 node make.js smoke43_spec.json >"$OUT/spec43.log" 2>&1 || { echo "FAIL 4:3 規格檔建置未通過關卡"; tail -8 "$OUT/spec43.log"; exit 1; }
python3 -c "
from pptx import Presentation;p=Presentation('$OUT/smoke43.pptx')
assert abs(p.slide_height/914400-15)<0.01 and abs(p.slide_width/914400-20)<0.01, '4:3 頁面尺寸不是 20x15'" || { echo "FAIL 4:3 頁面尺寸"; exit 1; }
rm -f smoke43_spec.json
# 議題 #7：4:3 的卡片、對照、流程要比 16:9 高（16:9 維持原高度），前後差距圖要填到內容區下半；都不可壓到橫幅或超框
cat >"$OUT/tall.js" <<'JS'
const root = process.argv[2], V = require(root + '/ppt4g.js'), D = require(root + '/diagrams.js');
(async () => {
  V.create({ title: '高度測試', aspect: process.argv[4], theme: '湖水藍' });
  const t = '客服人員先看問題的難度，再決定交給誰處理，簡單的用標準答案', pg = (n) => V.page(n, '這是重點句', { notes: '這是測試頁。'.repeat(40) });
  const it = (n, k) => Array.from({ length: n }, (_, i) => ({ head: '標題' + (i + 1), body: t.slice(0, k), icon: 'FaUsers' })), z = () => ({ y: V.LAYOUT.top, h: V.zone(true).h }); let s;
  s = pg('三張卡片'); V.cards(s, it(3, 18), z()); V.footStrip(s, '結論寫在這裡');
  s = pg('對照'); V.compare(s, V.LAYOUT.top, V.zone(true).h, it(2, 18)[0], it(2, 25)[1]); V.footStrip(s, '結論寫在這裡');
  s = pg('流程'); V.flow(s, V.LAYOUT.top, it(3, 15), { h: V.zone(true).h }); V.footStrip(s, '結論寫在這裡');
  s = pg('四張卡片'); V.cards(s, it(4, 18)); V.footStrip(s, '結論寫在這裡');
  D.dumbbell(pg('前後差距'), { fromLabel: '以前', toLabel: '現在', items: ['甲', '乙', '丙', '丁'].map((l, i) => ({ label: l, from: 20 + i, to: 50 + i })) });
  await V.save(process.argv[3]);
})().catch((e) => { console.error(e); process.exit(1); });
JS
for a in 16:9 4:3; do
  node "$OUT/tall.js" "$PWD" "$OUT/tall_${a%%:*}.pptx" "$a" >"$OUT/tall.log" 2>&1 || { echo "FAIL $a 高度測試建置失敗"; tail -5 "$OUT/tall.log"; exit 1; }
  python3 scripts/visual_check.py "$OUT/tall_${a%%:*}.pptx" --gate >"$OUT/tall.txt" 2>&1 || { echo "FAIL $a 高度測試有必修"; cat "$OUT/tall.txt"; exit 1; }
done
grep "繪圖區" "$OUT/tall.txt" && { echo "FAIL 4:3 仍有留白提醒"; exit 1; }
python3 - "$OUT" <<'PY' || exit 1
import sys
from pptx import Presentation
def flat(shs):
    for s in shs:
        if s.shape_type == 6: yield from flat(s.shapes)
        else: yield s
def boxes(a, i, names): return [(s.top / 914400, s.height / 914400) for s in flat(Presentation(f'{sys.argv[1]}/tall_{a}.pptx').slides[i].shapes) if s.name.split('@')[0].rstrip('0123456789 -') in names or s.name in names]
bad = []
for i, (n, names, base) in enumerate([('卡片', ('card',), 3.4), ('對照', ('card',), 2.6), ('流程', ('step',), 3.2)]):
    w, t = boxes(16, i, names), boxes(4, i, names)
    if not w or not t: bad.append(f'{n}：找不到方塊'); continue
    if max(h for _, h in w) > 4.21: bad.append(f'{n}：16:9 被拉高了 {w}')
    if not 1.2 <= t[0][1] / w[0][1] <= 1.7: bad.append(f'{n}：4:3 高度 {t[0][1]:.2f}，16:9 是 {w[0][1]:.2f}')
    if max(y + h for y, h in t) > 11.95: bad.append(f'{n}：4:3 壓到橫幅')
if max(y + h for y, h in boxes(4, 3, ('card',))) > 11.95: bad.append('四張卡片：4:3 壓到橫幅')
if max(y + h for y, h in boxes(4, 4, ('dg-lane',))) < 9: bad.append('前後差距：4:3 下半仍是空的')
if bad: print('FAIL 4:3 區塊高度：' + '；'.join(bad)); sys.exit(1)
print('OK 4:3 區塊高度')
PY
# 每個圖解類型都要有外形分類（diagram_shapes.json），且 4:3 建置不報錯
python3 -c "
import json
b=json.load(open('references/diagram_blocks.json',encoding='utf-8')); s=json.load(open('diagram_shapes.json',encoding='utf-8'))['shape']
miss=[k for k in b if k not in s]; extra=[k for k in s if k not in b]
assert not miss and not extra, f'外形分類不一致：缺 {miss}，多 {extra}'" || { echo "FAIL diagram_shapes.json 與 diagram_blocks.json 不一致"; exit 1; }
# v10.7.0 強制選型：①程式裡的圖解類型與「選型群組」一致；②反向測試：缺 pick、群組不對、變體重複、種類不足都必須被擋下並有說明；理由沒比較、位置偏誤只提醒（v10.34）
node -e "
const D=require('./diagrams.js'),S=require('./diagram_shapes.json'),G=S['選型群組'];
const skip=new Set(['node','conn','iso','core','lab','split','gateway','fan','funnel']);
const api=Object.keys(D).filter(k=>typeof D[k]==='function'&&!skip.has(k));
const seen={};let bad=[];Object.entries(G).forEach(([g,v])=>{if(!v['候選'].length)bad.push('空群組 '+g);v['候選'].forEach(c=>{if(seen[c.kind])bad.push(c.kind+' 同時在「'+seen[c.kind]+'」與「'+g+'」');seen[c.kind]=g;if(!c['適合']||c['適合'].length<4)bad.push(c.kind+' 缺適合條件');});});
const miss=api.filter(k=>!seen[k]),extra=Object.keys(seen).filter(k=>!api.includes(k));
if(miss.length)bad.push('程式裡有、選型群組沒有：'+miss.join('、'));if(extra.length)bad.push('選型群組有、程式裡沒有：'+extra.join('、'));
if(bad.length){console.error(bad.join('\n'));process.exit(1);}" || { echo "FAIL 選型群組與程式裡的圖解類型不一致（新增圖解類型要補進 diagram_shapes.json 的選型群組）"; exit 1; }
python3 - <<'PY' || exit 1
import json,copy,subprocess,sys
S=json.load(open('diagram_shapes.json',encoding='utf8'));G=S['選型群組'];names=list(G)
BL=json.load(open('references/diagram_blocks.json',encoding='utf8'))
base=json.load(open('example_spec.json',encoding='utf8'))
tpl=[x for x in base['slides'] if x.get('blocks') and x['blocks'][0].get('type')=='diagram'][0]
def seed(t):
    h=7
    for ch in t: h=(h*31+ord(ch))%9973
    return h
def first(g): c=[x['kind'] for x in G[g]['候選']]; r=(seed(base['meta']['title'])+names.index(g))%len(c); return c[r:]+c[:r]
def page(g,kind,why=None,i=0,**kw):
    p=copy.deepcopy(tpl); p['title']=f'選型測試頁 {i} {kind}'; p['ask']=f'這是第 {i} 個選型測試要回答的問題嗎？'
    p['pick']={'group':g,'why':why or f'選 {kind} 的理由很清楚；不選 '+next((x['kind'] for x in G[g]['候選'] if x['kind']!=kind),'其他')+'，因為不適合。'}
    b=dict(BL[kind]); b['type']='diagram'; b['kind']=kind; p['blocks']=[b]; p.update(kw)
    for k in ('strip',): p.pop(k,None)
    if 'strip' not in b: p['strip']='選型測試頁用的橫幅，內容沒有實際意義'   # v10.14：圖解頁必須有橫幅（C），選型測試要測的是別的關卡
    return p
def run(slides,name,expect,absent=False,soft=False):   # soft（v10.34）：只提醒，那一行要以 ⚠ 開頭；否則要列在必修清單（「 - 」開頭），兩者不可混淆
    s=copy.deepcopy(base); s['slides']=slides; s['meta']['output']='smoke_pick.pptx'
    json.dump(s,open(name,'w',encoding='utf8'),ensure_ascii=False)
    r=subprocess.run(['node','make.js',name,'--check'],capture_output=True,text=True); out=r.stdout+r.stderr
    import os; os.remove(name)
    hit=any(expect in l and l.startswith('⚠' if soft else ' - ') for l in out.splitlines()); wrong=any(expect in l and l.startswith(' - ' if soft else '⚠') for l in out.splitlines())
    if absent: hit=expect in out
    elif wrong: print('FAIL 「%s」%s'%(expect,'應該只提醒，卻被擋下' if soft else '應該擋下，卻只提醒')); sys.exit(1)
    if absent and hit: print('FAIL 不該出現「%s」'%expect); print(out[-1500:]); sys.exit(1)
    if not absent and not hit: print('FAIL 沒有擋下／沒有說明：%s'%expect); print(out[-1500:]); sys.exit(1)
pre=[x for x in base['slides'] if not (x.get('blocks') and x['blocks'][0].get('type')=='diagram')]
# 缺 pick
p=page('中心與周邊','hub'); del p['pick']; run(pre[:-1]+[p]+pre[-1:],'smoke_pick_a.json','缺 pick')
# group 不含這頁的類型
run(pre[:-1]+[page('週期與循環','hub')]+pre[-1:],'smoke_pick_b.json','裡沒有這頁用的圖解類型')
# why 沒提同組其他候選
run(pre[:-1]+[page('中心與周邊','hub',why='這個類型最適合這一頁的內容所以選它')]+pre[-1:],'smoke_pick_c.json','要提到同組另一個候選',soft=True)
# why 太短
run(pre[:-1]+[page('中心與周邊','hub',why='很適合')]+pre[-1:],'smoke_pick_d.json','pick.why 至少 10 字',soft=True)
# 位置偏誤：4 頁都選「本份建議順序第一個」
gs=[g for g in names if len(G[g]['候選'])>=2][:4]
pg=[page(g,first(g)[0],i=i) for i,g in enumerate(gs)]
run(pre[:-1]+pg+pre[-1:],'smoke_pick_e.json','位置偏誤：',soft=True)
# 位置偏誤：超過的頁寫了 firstOk 就不再提醒
pg2=[page(g,first(g)[0],i=i,firstOk='這一頁的內容只有它適合，已逐一比較') for i,g in enumerate(gs)]
run(pre[:-1]+pg2+pre[-1:],'smoke_pick_f.json','位置偏誤：',absent=True)
# 位置偏誤：一半以內不擋（4 頁選 2 個第一個）
pg3=[page(g,first(g)[0] if i<2 else first(g)[1],i=i) for i,g in enumerate(gs)]
run(pre[:-1]+pg3+pre[-1:],'smoke_pick_g.json','位置偏誤：',absent=True)
# 變體重複：兩頁 pyramid 都用 funnel
v1=page('逐級與流量','pyramid',i=1); v2=page('逐級與流量','pyramid',i=2); v1['blocks'][0]['variant']='funnel'; v2['blocks'][0]['variant']='funnel'
run(pre[:-1]+[v1,v2]+pre[-1:],'smoke_pick_h.json','同一個變體')
v2['blocks'][0].pop('variant'); run(pre[:-1]+[v1,v2]+pre[-1:],'smoke_pick_i.json','同一個變體',absent=True)
# 圖解類型種類不足：6 頁圖解只用 3 種（每種 2 頁）
six=[page('中心與周邊','hub',i=1),page('週期與循環','cycle',i=2),page('中心與周邊','hub',i=3),page('週期與循環','cycle',i=4),page('層級與組成','stack',i=5),page('層級與組成','stack',i=6)]
run(pre[:-1]+six+pre[-1:],'smoke_pick_j.json','至少要 4 種')

# 完整建置路徑（ppt4g.js 的種類門檻）：6 頁圖解只用 3 種，必須被擋下
v=[page('中心與周邊','hub',i=1),page('週期與循環','cycle',i=2),page('層級與組成','stack',i=3),page('中心與周邊','hub',i=4),page('週期與循環','cycle',i=5),page('層級與組成','stack',i=6)]
# v10.33：先讓臨時規格通過 make.js 的術語註解（跟著範例的 deckTerms 變），才測得到 ppt4g.js 的種類門檻
TERM,GLOSS=list(base['meta']['deckTerms'].items())[0]; v[0]['title']=f'{TERM}（{GLOSS}）測試'
s=copy.deepcopy(base); s['slides']=pre[:-1]+v+pre[-1:]; s['meta']['output']='smoke_pick_full.pptx'
json.dump(s,open('smoke_pick_full.json','w',encoding='utf8'),ensure_ascii=False)
import os
env=dict(os.environ,PPT4G_ALLOW_VIOLATIONS='0'); r=subprocess.run(['node','make.js','smoke_pick_full.json'],capture_output=True,text=True,env=env)
for f in ('smoke_pick_full.json','smoke_pick_full.pptx'):
    if os.path.exists(f): os.remove(f)
if r.returncode==0 or '至少要 4 種' not in r.stdout+r.stderr: print('FAIL 完整建置沒有擋下「圖解頁 6 頁只用 3 種」'); print((r.stdout+r.stderr)[-800:]); sys.exit(1)
# 文件清單與程式一致：每個圖解類型都要出現在速選表（SKILL.md）與問題對照表（references/diagrams.md）
sk=open('SKILL.md',encoding='utf8').read(); dm=open('references/diagrams.md',encoding='utf8').read()
q=sk[sk.index('### 圖解速選'):sk.index('**外形**（偏橫')]; t=dm[dm.index('### 問題對照表'):dm.index('### 圖解文字安全字數')]
miss=[k for g in G.values() for c in g['候選'] for k in [c['kind']] if ('`'+k+'`') not in q or ('D.'+k) not in t]
if miss: print('FAIL 速選表或問題對照表缺少圖解類型：'+'、'.join(miss)); sys.exit(1)
print('OK 選型關卡')
PY
# v10.8.0 直接呼叫 D.* 的路線（V.page 的 pick／firstOk／variantOk）也要走同一套選型關卡：缺 pick、群組不對、變體重複都必須被擋下，理由沒比較、位置偏誤只提醒；寫對或寫放行理由就不擋
node - >"$OUT/pick_direct.log" 2>&1 <<'JS' || { echo "FAIL 直接呼叫 D.* 路線的選型關卡測試未通過"; grep -A4 '^FAIL' "$OUT/pick_direct.log" | head -12; tail -3 "$OUT/pick_direct.log"; exit 1; }
const V = require('./ppt4g.js'), D = require('./diagrams.js'), BL = require('./references/diagram_blocks.json');
const NOTE = '這是測試頁，不會被交付，所以備忘稿只是用來湊足字數，避免建置時一直出現備忘稿太短的必修警告。'.repeat(5);
const G = V.PICK_GROUPS, TITLE = '直接路線選型測試';
const other = (g, kind) => G[g]['候選'].map((c) => c.kind).find((k) => k !== kind);
const mkPick = (g, kind) => ({ group: g, why: `選 ${kind}：這頁的內容最貼近它；不選 ${other(g, kind)}，因為不符合這頁要回答的問題。` });
// pages＝[{ kind, group?, pick?（不給＝依 group 自動寫對）, extra: V.page 其他選項, mut: 改區塊的函式 }]；回傳全部必修訊息
let SOFT = '';   // v10.34：只提醒的訊息（console.warn），和必修分開收
function run(pages) {
  SOFT = ''; const w0 = console.warn; console.warn = (...a) => { SOFT += a.join(' ') + '\n'; }; try { return run0(pages); } finally { console.warn = w0; }
}
function run0(pages) {
  V.create({ title: TITLE });
  pages.forEach((p, i) => {
    const g = p.group || V.KIND_GROUP[p.kind], o = Object.assign({ icon: 'FaLayerGroup', accent: 'core', notes: NOTE }, p.noPick ? {} : { pick: p.pick || mkPick(g, p.kind) }, p.extra || {});
    const s = V.page('測試頁 ' + (i + 1), '測試重點句', o);
    const { type, kind, ...rest } = JSON.parse(JSON.stringify(BL[p.kind])); if (p.mut) p.mut(rest);
    if (!p.noDiagram) D[p.kind](s, rest);
  });
  V.checkDiagramVariety();
  return V.violations().join('\n');
}
const fail = (m, out) => { console.log('FAIL ' + m + '\n' + out); process.exit(1); };   // 用 console.log 印 FAIL（必修訊息走 stderr，整份輸出都進 $OUT/pick_direct.log）
const has = (out, s, m) => { if (!out.includes(s)) fail('沒有擋下／沒有說明：' + m + '（找「' + s + '」）', out); };
const no = (out, s, m) => { if (out.includes(s)) fail('不該出現：' + m + '（「' + s + '」）', out); };
const three = [{ kind: 'hub' }, { kind: 'cycle' }, { kind: 'stack' }];
let out = run(three); ['缺 pick', 'pick.why', '位置偏誤', '同一個變體', '只用在圖解頁'].forEach((s) => no(out + SOFT, s, '三頁都寫對 pick 時不該有選型訊息'));
out = run(three.map((p) => Object.assign({ noPick: true }, p))); has(out, '缺 pick：第 1、2、3 頁', '沒寫 pick 要合併成一條並列出頁碼');
out = run([{ kind: 'hub', pick: { group: '中心與周邊', why: '很適合' } }, three[1], three[2]]); has(SOFT, 'pick.why 至少 10 字', 'why 太短要提醒'); no(out, 'pick.why', 'why 太短不可擋下');
out = run([{ kind: 'hub', pick: { group: '中心與周邊', why: '這個類型最適合這一頁的內容所以選它' } }, three[1], three[2]]); has(SOFT, '要提到同組另一個候選', 'why 沒提同組其他候選要提醒'); no(out, '要提到同組另一個候選', 'why 沒提同組其他候選不可擋下');
out = run([{ kind: 'hub', group: '週期與循環' }, three[1], three[2]]); has(out, '裡沒有這頁用的圖解類型', 'group 與實際圖解不符');
out = run([three[0], three[1], { kind: 'stack', noDiagram: true }]); has(out, '只用在圖解頁', '沒有圖解的頁帶了 pick');
// 位置偏誤：4 個圖解頁都選「本份建議順序第一個」
const gs = V.PICK_NAMES.filter((g) => G[g]['候選'].length >= 2 && ['hub', 'cycle', 'stack', 'process', 'quadrant', 'swot', 'tree', 'pyramid'].includes(G[g]['候選'][0].kind) || false).slice(0, 4);
const firstOf = (g) => V.pickOrder(g, TITLE)[0];
const okKinds = (g) => G[g]['候選'].map((c) => c.kind).filter((k) => BL[k]);
const bias = gs.map((g) => ({ kind: firstOf(g), group: g })).filter((p) => BL[p.kind]);
if (bias.length < 4) fail('測試資料不足：找不到 4 個有「本份建議順序第一個」的群組', JSON.stringify(gs));
out = run(bias); has(SOFT, '位置偏誤：', '4 頁都選第一個要提醒'); no(out, '位置偏誤：', '4 頁都選第一個不可擋下');
out = run(bias.map((p) => Object.assign({ extra: { firstOk: '這一頁的內容只有它適合，已逐一比較' } }, p))); no(out + SOFT, '位置偏誤：', 'firstOk 不再提醒');
out = run(bias.map((p, i) => (i < 2 ? p : { kind: okKinds(p.group).find((k) => k !== firstOf(p.group)), group: p.group }))); no(out + SOFT, '位置偏誤：', '4 頁選 2 個第一個（一半以內）不提醒');
// 變體重複：兩頁 pyramid 都用 funnel
const pv = (extra) => Object.assign({ kind: 'pyramid', group: '逐級與流量', mut: (r) => { r.variant = 'funnel'; } }, extra || {});
out = run([pv(), pv(), three[0], three[1]]); has(out, '同一個變體', '兩頁 pyramid 用同一個變體');
out = run([pv(), pv({ mut: () => {} }), three[0], three[1]]); no(out, '同一個變體', '第二次換變體不擋');
out = run([pv(), pv({ extra: { variantOk: '這兩頁的資料筆數不同，但漏斗形最好讀' } }), three[0], three[1]]); no(out, '同一個變體', 'variantOk 放行');
console.log('OK 直接路線選型關卡');
JS
echo 'OK 直接路線選型關卡'
# 圖解頁並排插圖：清單內的類型放行、清單外的類型擋下
python3 -c "
import json
s=json.load(open('example_spec.json',encoding='utf-8'))
sl=s['slides'][4]; sl['illus']={'file':'assets/example/illus_example.png','alt':'示範插圖'}; sl.pop('strip',None)   # v10.16：圖解頁放插圖不能加橫幅，改成重點句（lead）必填；這一頁有 lead，要放行
json.dump(s,open('smoke_side_ok.json','w',encoding='utf-8'),ensure_ascii=False)
lead0=sl.pop('lead'); json.dump(s,open('smoke_side_nolead.json','w',encoding='utf-8'),ensure_ascii=False)
sl['lead']=sl['title']; json.dump(s,open('smoke_side_samelead.json','w',encoding='utf-8'),ensure_ascii=False); sl['lead']=lead0
sl['blocks'][0]['kind']='net'; json.dump(s,open('smoke_side_bad.json','w',encoding='utf-8'),ensure_ascii=False)"
node make.js smoke_side_ok.json --check >"$OUT/side_ok.log" 2>&1 || { echo "FAIL 圖解（pyramid）加插圖應該放行"; tail -6 "$OUT/side_ok.log"; rm -f smoke_side_*.json; exit 1; }
node make.js smoke_side_bad.json --check >"$OUT/side_bad.log" 2>&1 && { echo "FAIL 圖解（net）加插圖應該被擋下"; rm -f smoke_side_*.json; exit 1; }
# v10.16：圖解頁帶插圖時，重點句（lead）必填、至少 8 字、不可與標題相同
node make.js smoke_side_nolead.json --check >"$OUT/side_nolead.log" 2>&1 && { echo "FAIL 帶插圖的圖解頁沒有重點句卻沒被擋下（v10.16）"; rm -f smoke_side_*.json; exit 1; }
grep -q "圖解頁有插圖時要有重點句" "$OUT/side_nolead.log" || { echo "FAIL 帶插圖圖解頁缺重點句的關卡沒有輸出說明"; rm -f smoke_side_*.json; exit 1; }
node make.js smoke_side_samelead.json --check >"$OUT/side_samelead.log" 2>&1 && { echo "FAIL 帶插圖的圖解頁重點句與標題相同卻沒被擋下（v10.16）"; rm -f smoke_side_*.json; exit 1; }
grep -q "重點句（lead）不可以和標題相同" "$OUT/side_samelead.log" || { echo "FAIL 重點句與標題相同的關卡沒有輸出說明"; rm -f smoke_side_*.json; exit 1; }
rm -f smoke_side_*.json
# v7.1：命令列旗標與全形標點自動轉換、備忘稿字數表
python3 -c "
import json;s=json.load(open('example_spec.json',encoding='utf8'));s['slides'][0]['lead']='AI 只寫內容, 排版交給程式';s['meta']['output']='smoke_cli.pptx'
json.dump(s,open('smoke_cli_spec.json','w',encoding='utf8'),ensure_ascii=False)"
PPT4G_ALLOW_VIOLATIONS=0 node make.js smoke_cli_spec.json --aspect=4:3 --theme=橄欖金 --out="$OUT/smoke_cli_out.pptx" >"$OUT/cli.log" 2>&1 || { echo "FAIL --aspect/--theme/--out 建置未通過"; tail -8 "$OUT/cli.log"; rm -f smoke_cli_spec.json; exit 1; }
rm -f smoke_cli_spec.json
grep -q "備忘稿字數" "$OUT/cli.log" && grep -q "標點：已把" "$OUT/cli.log" || { echo "FAIL 沒有輸出備忘稿字數表或全形標點訊息"; exit 1; }
python3 -c "
from pptx import Presentation;p=Presentation('$OUT/smoke_cli_out.pptx')
assert abs(p.slide_height/914400-15)<0.01, '--aspect=4:3 沒生效'" || { echo "FAIL --aspect"; exit 1; }
# 配色主題總覽圖要存在；HTML 預覽可產生
[ -s assets/theme_preview.jpg ] || { echo "FAIL 缺 assets/theme_preview.jpg（python3 scripts/theme_preview.py 重做）"; exit 1; }
python3 scripts/preview_html.py "$OUT/smoke_cli_out.pptx" --out="$OUT/smoke_preview.html" >"$OUT/prev.log" 2>&1 || { echo "FAIL HTML 預覽產生失敗"; tail -5 "$OUT/prev.log"; exit 1; }
# 審稿用複本／脫稿可讀驗收／交付關卡（check_readability_gate.py）：v10.26 起移到上方的平行段落
# v9.28：圖表數值軸範圍的反向測試（check_deck.py 的 chart_axis_warns）：只固定一邊、範圍沒涵蓋資料都必須警告，且只是警告、不能被當成必修擋關卡
# 正向測試不另寫：範例檔的圖表軸都正確，check_deck 一旦誤報就會成為「新的警告」，由下方基準比對擋下
node - "$OUT/axis_bad.pptx" <<'JS' >"$OUT/axis_bad.log" 2>&1 || { echo "FAIL 軸範圍反向測試：建置失敗"; tail -5 "$OUT/axis_bad.log"; exit 1; }
const V = require('./ppt4g.js'), D = require('./diagrams.js');
(async () => {
  V.create({ title: '軸範圍反向測試' });
  const NOTE = '這是測試頁，不會被交付，所以備忘稿只是用來湊足字數，避免建置時一直出現備忘稿太短的必修警告。'.repeat(5);
  const pg = () => V.page('測試', '測試', { icon: 'FaLayerGroup', accent: 'core', notes: NOTE });
  const L = ['甲', '乙', '丙', '丁'];
  V.chart(pg(), 'bar', [{ name: 'A', labels: L, values: [120, 180, 240, 330] }], { w: 17.24, valAxisMinVal: 100, valAxisHidden: false });
  V.chart(pg(), 'line', [{ name: 'A', labels: L, values: [3, 5, 4, 8] }], { w: 17.24, valAxisMaxVal: 20, valAxisHidden: false, dataLabelPosition: 'r' });
  D.radar(pg(), { axes: ['a', 'b', 'c', 'd', 'e'], series: [{ name: 'A', values: [3, 8, 2, 5, 4] }], max: 5 });
  await V.save(process.argv[2]);
})().catch((e) => { console.error(e.message); process.exit(1); });
JS
python3 scripts/check_deck.py "$OUT/axis_bad.pptx" >"$OUT/axis_bad.txt" 2>&1
for k in '只固定了最小值 100' '只固定了最大值 20' '沒有涵蓋資料'; do
  grep -q "$k" "$OUT/axis_bad.txt" || { echo "FAIL 軸範圍檢查沒有警告：$k"; cat "$OUT/axis_bad.txt"; exit 1; }
done
python3 scripts/check_deck.py "$OUT/axis_bad.pptx" --gate 2>&1 | grep '^必修' | grep -q '數值軸' && { echo "FAIL 軸範圍警告不應是必修（只警告）"; exit 1; }

# v10.8.0：文字溢出文字框的估算改成逐字量測寬度＋貪婪折行，溢出多出至少 1 整行（且估 2 行以上）是必修；單行字比框高、放得下的都不能是必修
python3 - "$OUT/example_flow.pptx" "$OUT/overflow_bad.pptx" <<'PY' || exit 1
import subprocess, sys, warnings
from pptx import Presentation
from pptx.util import Inches, Pt
warnings.simplefilter('ignore')
src, dst = sys.argv[1:3]; p = Presentation(src); s = p.slides[3]
def box(x, y, w, h, text, pt):
    tb = s.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h)); tf = tb.text_frame; tf.word_wrap = True
    for a in ('margin_left', 'margin_right', 'margin_top', 'margin_bottom'): setattr(tf, a, 0)
    r = tf.paragraphs[0].add_run(); r.text = text; r.font.size = Pt(pt)
box(1, 5.0, 3.0, 0.4, '這是一段很長的中文文字用來測試多行溢出的情況會不會被擋下來才對', 28)   # 估 5 行、框只放得下 1 行：必修
box(1, 6.5, 6.0, 0.5, 'Claude 版對單次', 36)                                                    # 單行、框比行高小：不擋
box(1, 7.5, 6.0, 0.9, '放得下的一行文字', 28)                                                    # 放得下：不報
p.save(dst)
gate = subprocess.run([sys.executable, 'scripts/check_deck.py', dst, '--gate'], capture_output=True, text=True).stdout
blk = [l for l in gate.splitlines() if l.startswith('必修') and '文字溢出文字框' in l]
if len(blk) != 1 or '這是一段很長的中' not in blk[0]: print('FAIL 多行溢出必須剛好有 1 條必修（估算器）：'); print(gate[-1200:]); sys.exit(1)
if any(('Claude 版對單' in l or '放得下的一' in l) and l.startswith('必修') for l in gate.splitlines()): print('FAIL 單行字或放得下的文字不可被擋成必修'); print(gate[-1200:]); sys.exit(1)
print('OK 文字溢出必修')
PY

# v10.22：標題、重點句、封面標題改用逐字量測折行（wrap_lines gap＝中英交界間距 0.24 em、破折號 1 em）；中英混排的標題舊算法會少估成一行
python3 - "$OUT/example_flow.pptx" "$OUT/title_wrap_bad.pptx" <<'PY' || exit 1
import subprocess, sys, warnings
from pptx import Presentation
from pptx.util import Pt
from pptx.enum.shapes import PP_PLACEHOLDER
warnings.simplefilter('ignore')
src, dst = sys.argv[1:3]; p = Presentation(src)
def title_of(s):
    for sh in s.shapes:
        if sh.is_placeholder and sh.placeholder_format.type == PP_PLACEHOLDER.TITLE: return sh
s = next(s for s in list(p.slides)[3:] if title_of(s) is not None)
tf = title_of(s).text_frame; r = tf.paragraphs[0].runs[0]; r.font.size = Pt(72)
for extra in tf.paragraphs[0].runs[1:]: extra.text = ''
r.text = '3.2%AI營收2025模型—3.2%資料40%'   # 約 17.0 em：舊估算（連續填滿）判一行，實際渲染折成 2 行；v10.22 逐字量測加中英間距判 2 行
p.save(dst)
gate = subprocess.run([sys.executable, 'scripts/check_deck.py', dst, '--gate'], capture_output=True, text=True).stdout
if not any(l.startswith('必修') and '標題超過一行' in l for l in gate.splitlines()): print('FAIL 中英混排的標題實際會折行，必須擋成必修（v10.22）'); print(gate[-800:]); sys.exit(1)
r.text = '營收成長三成來自平台與資料'
p.save(dst)
gate = subprocess.run([sys.executable, 'scripts/check_deck.py', dst, '--gate'], capture_output=True, text=True).stdout
if any(l.startswith('必修') and '標題超過一行' in l for l in gate.splitlines()): print('FAIL 放得下的標題不可被擋'); print(gate[-800:]); sys.exit(1)
print('OK 標題逐字量測折行')
PY


# v10.8.0：垂直流程 6 列（有重點句）序號圓不得超出內容區底部（原本圓直徑固定 1.0 吋，6 列時列高只有約 0.79 吋，下緣到 9.70 吋）
node - "$OUT/vflow6.pptx" <<'JS' >"$OUT/vflow6.log" 2>&1 || { echo "FAIL 垂直流程 6 列測試：建置失敗"; tail -5 "$OUT/vflow6.log"; exit 1; }
const V = require('./ppt4g.js'), D = require('./diagrams.js');
(async () => {
  V.create({ title: '垂直流程測試' });
  const NOTE = '這是測試頁，不會被交付，所以備忘稿只是用來湊足字數，避免建置時一直出現備忘稿太短的必修警告。'.repeat(5);
  const s = V.page('測試', '測試', { icon: 'FaLayerGroup', accent: 'core', notes: NOTE });
  D.process(s, { variant: 'vertical', steps: ['一', '二', '三', '四', '五', '六'].map((l) => ({ label: '步驟' + l })) });
  await V.save(process.argv[2]);
})().catch((e) => { console.error(e.message); process.exit(1); });
JS
python3 scripts/check_deck.py "$OUT/vflow6.pptx" 2>&1 | grep -q 'dg-step' && { echo "FAIL 垂直流程 6 列：序號圓超出內容區底部"; python3 scripts/check_deck.py "$OUT/vflow6.pptx" 2>&1 | grep 'dg-step'; exit 1; }

# v9.13：套件完整性檢查（schema_check.py）的反向測試：刪掉被引用的圖片、拿掉 content type、zip 重名項目，都必須被擋下（結束碼 3 並說明原因）；正常簡報不可誤報
python3 - "$OUT/example.pptx" "$OUT" <<'PY' || { echo "FAIL 套件完整性（schema_check）反向測試未通過"; exit 1; }
import re, subprocess, sys, warnings, zipfile
src, out = sys.argv[1:3]; warnings.simplefilter('ignore')
zi = zipfile.ZipFile(src); items = [(i.filename, zi.read(i.filename)) for i in zi.infolist() if not i.filename.endswith('/')]
def write(p, its):
    with zipfile.ZipFile(p, 'w', zipfile.ZIP_DEFLATED) as zo:
        for n, d in its: zo.writestr(n, d)
def check(p, want):
    r = subprocess.run([sys.executable, 'scripts/schema_check.py', p], capture_output=True, text=True)
    ok = (r.returncode == 0) if want is None else (r.returncode == 3 and want in r.stdout)
    if not ok: sys.exit(f'{p}：預期「{want}」，實際結束碼 {r.returncode}，輸出 {r.stdout[-200:]}')
media = next(n for n, _ in items if n.startswith('ppt/media/'))
ct = dict(items)['[Content_Types].xml'].decode()
write(out + '/bad_rel.pptx', [x for x in items if x[0] != media]); check(out + '/bad_rel.pptx', '指向不存在的部件')
write(out + '/bad_ct.pptx', [(n, re.sub(r'<Default Extension="png"[^>]*/>', '', ct).encode() if n == '[Content_Types].xml' else d) for n, d in items]); check(out + '/bad_ct.pptx', '沒有登記 content type')
write(out + '/bad_dup.pptx', items + [next(x for x in items if x[0] == 'ppt/slides/slide1.xml')]); check(out + '/bad_dup.pptx', '重名項目')
check(src, None)
PY
# v9.13：soffice_run.py：缺 soffice 要是一行清楚訊息（不是堆疊）、逾時要有說明、正常轉檔要產出 PDF
python3 - "$OUT/example.pptx" "$OUT" <<'PY' || { echo "FAIL soffice_run 錯誤訊息測試未通過"; exit 1; }
import os, subprocess, sys
src, out = sys.argv[1:3]
os.makedirs(out + '/emptybin', exist_ok=True)   # PATH 只有一個空資料夾 → 找不到 soffice
r = subprocess.run([sys.executable, 'scripts/soffice_run.py', src, out + '/x'], capture_output=True, text=True, env=dict(os.environ, PATH=out + '/emptybin'))
if not (r.returncode == 1 and '找不到 soffice' in r.stderr and 'Traceback' not in r.stderr): sys.exit('缺 soffice 時應結束碼 1、印一行說明、沒有堆疊：' + r.stderr[-200:])
sys.path.insert(0, 'scripts'); import soffice_run
try: soffice_run.to_pdf(src, out + '/y', timeout=0.01, tries=1)
except soffice_run.SofficeError as e:
    if not ('轉 PDF 失敗' in str(e) and '沒有結束' in str(e)): sys.exit('逾時訊息不對：' + str(e))
else: sys.exit('逾時應丟 SofficeError')
if not os.path.exists(soffice_run.to_pdf(src, out + '/z')): sys.exit('正常轉檔沒有產出 PDF')
PY
# maintaining.md：「目前版本」要等於版本紀錄第一條，且版本紀錄只留最近 1 條（v10.37 起；完整歷史在儲存庫根目錄的 CHANGELOG.md）
CUR=$(grep -m1 '^目前版本：' maintaining/maintaining.md | sed 's/^目前版本：//'); TOP=$(grep -m1 '^- v' maintaining/maintaining.md | sed -E 's/^- (v[0-9.]+).*/\1/')
[ -n "$CUR" ] && [ "$CUR" = "$TOP" ] || { echo "FAIL maintaining.md 的「目前版本」（$CUR）與版本紀錄第一條（$TOP）不一致"; exit 1; }
[ "$(grep -c '^- v' maintaining/maintaining.md)" -le 1 ] || { echo "FAIL maintaining.md 的版本紀錄超過 1 條；確認舊條目已在 CHANGELOG.md 後刪掉"; exit 1; }
# SKILL.md 標題下方的「版本」要等於目前版本，使用者打開 SKILL.md 才看得出是哪一版
SKV=$(grep -m1 '^\*\*版本：v' SKILL.md | sed -E 's/^\*\*版本：(v[0-9.]+)\*\*.*/\1/')
[ "$CUR" = "$SKV" ] || { echo "FAIL SKILL.md 標題下方的版本（$SKV）與 maintaining.md 的「目前版本」（$CUR）不一致"; exit 1; }
echo "OK SKILL.md 版本一致（$CUR）"
# v10.37：儲存庫的 CHANGELOG.md 第一個「## v」標題要等於目前版本；安裝在 claude.ai 時沒有這個檔，略過、不算失敗
if [ -f ../CHANGELOG.md ]; then
  LOGV=$(grep -m1 '^## v' ../CHANGELOG.md | sed -E 's/^## (v[0-9.]+).*/\1/')
  [ "$CUR" = "$LOGV" ] || { echo "FAIL CHANGELOG.md 最上面的版本（$LOGV）與 maintaining.md 的「目前版本」（$CUR）不一致"; exit 1; }
  echo "OK CHANGELOG.md 版本一致（$CUR）"
else echo "略過 CHANGELOG.md 版本檢查（找不到 ../CHANGELOG.md）"; fi
# 議題 #36：安裝檔不放只有維護才用到的檔案；解開到別處要能單獨建出簡報、通過關卡，說明文件不可指向沒放進去的檔案
if [ -f ../release/exclude.txt ]; then
  PK="$OUT/pkg"; rm -rf "$PK"; mkdir -p "$PK"
  PACKAGE_DIR="$PK" sh maintaining/package.sh test >"$OUT/pkg.log" 2>&1 || { echo "FAIL 打包失敗"; tail -5 "$OUT/pkg.log"; exit 1; }
  unzip -q "$PK/ppt4g_vtest.zip" -d "$PK" || { echo "FAIL 安裝檔解不開"; exit 1; }
  python3 - "$PK/ppt4g" ../release/exclude.txt <<'PY' || exit 1
import glob, os, subprocess, sys
pkg, skip = sys.argv[1:3]; pats = [l.strip() for l in open(skip, encoding='utf-8') if l.strip()]
root = os.path.dirname(pkg); left = [p for p in pats if glob.glob(os.path.join(root, p))]
if left: print('FAIL 安裝檔裡還有不該放的檔案：', left); sys.exit(1)
import fnmatch
want = {f for f in subprocess.run(['git', '-c', 'core.quotepath=off', 'ls-files', '--full-name', '.'], capture_output=True, text=True, check=True).stdout.splitlines() if not any(fnmatch.fnmatch(f, p) for p in pats)}
have = {os.path.relpath(os.path.join(d, f), root) for d, _, fs in os.walk(pkg) for f in fs}
if want - have: print('FAIL 安裝檔少了檔案：', sorted(want - have)[:8]); sys.exit(1)
names = [os.path.basename(p) for p in pats if not p.endswith('*')]
for md in [os.path.join(pkg, 'SKILL.md'), *glob.glob(os.path.join(pkg, 'references', '*.md'))]:
    for i, l in enumerate(open(md, encoding='utf-8'), 1):
        bad = [n for n in names if n in l] + (['maintaining/'] if 'maintaining/' in l and '儲存庫' not in l else [])
        if bad: print(f'FAIL {os.path.basename(md)} 第 {i} 行指向安裝檔裡沒有的 {bad}'); sys.exit(1)
PY
  (cd "$PK/ppt4g" && PPT4G_OUT="$PK" PPT4G_ALLOW_VIOLATIONS=0 node make.js example_spec.json --out="$PK/spec.pptx") >"$OUT/pkg.log" 2>&1 && [ -s "$PK/spec.pptx" ] || { echo "FAIL 安裝檔單獨建置範例規格檔失敗"; tail -8 "$OUT/pkg.log"; exit 1; }
  (cd "$PK/ppt4g" && PPT4G_OUT="$PK" PPT4G_ALLOW_VIOLATIONS=1 node example.js && node make.js --block=graph,hub) >"$OUT/pkg.log" 2>&1 || { echo "FAIL 安裝檔單獨執行 example.js 或 --block 失敗"; tail -8 "$OUT/pkg.log"; exit 1; }
  PACKAGE_DIR="$PK" PACKAGE_LIMIT=1 sh maintaining/package.sh over >/dev/null 2>&1 && { echo "FAIL 檔案數超過上限卻照樣打包"; exit 1; }
  [ -e "$PK/ppt4g_vover.zip" ] && { echo "FAIL 超過上限時留下了 zip"; exit 1; }
  echo "OK 安裝檔可單獨建置（$(find "$PK/ppt4g" -type f | grep -vc __pycache__) 個檔案）"
else echo "略過安裝檔測試（不在儲存庫裡）"; fi
# 技能包檔案數上限 99（目標 100 個以下；帳號技能目錄的硬上限是 200）
N=$(find . -type f ! -name '.DS_Store' ! -path '*/__pycache__/*' | wc -l)   # 只數技能資料夾本身（原本數 ../..，技能放在其他位置時會數到上層的其他技能而誤報）
[ "$N" -le 99 ] || { echo "FAIL 技能包有 $N 個檔，超過 99（目標 100 個以下）；把成批的小檔合併成單一檔"; exit 1; }
# 可編輯性增強：群組、連接線、SVG 備援、預設轉場都要出現，且 python-pptx 能開
python3 -c "
import zipfile,re
z=zipfile.ZipFile('$OUT/smoke_cli_out.pptx');x=''.join(z.read(n).decode('utf8','ignore') for n in z.namelist() if re.match(r'ppt/slides/slide\\d+\\.xml',n))
assert '<p:grpSp>' in x, '沒有群組'
assert 'svgBlip' in x and any(n.endswith('.svg') for n in z.namelist()), '沒有 SVG 備援'
assert '<p:transition' in x, '沒有預設轉場'
assert '@g' not in x and '@svg' not in x, '名稱標記殘留'" || { echo "FAIL 可編輯性增強（群組／SVG／轉場）"; exit 1; }
# 曲線連線要變成彎曲連接線並接上方塊（心智圖、對應圖）
node make.js maintaining/tests/curve_spec.json --out="$OUT/curve_test.pptx" >"$OUT/curve.log" 2>&1 || { echo "FAIL 曲線測試簡報建置失敗"; tail -5 "$OUT/curve.log"; exit 1; }
python3 -c "
import zipfile,re
z=zipfile.ZipFile('$OUT/curve_test.pptx');x=''.join(z.read(n).decode('utf8','ignore') for n in z.namelist() if re.match(r'ppt/slides/slide\\d+\\.xml',n))
assert 'curvedConnector3' in x, '曲線沒轉成彎曲連接線'
assert '<a:stCxn' in x and '<a:endCxn' in x, '連接線沒接上方塊'" || { echo "FAIL 曲線轉彎曲連接線"; exit 1; }
grep -q 'data:image/jpeg;base64' "$OUT/smoke_preview.html" && grep -q 'data-n=' "$OUT/smoke_preview.html" || { echo "FAIL HTML 預覽沒有圖片或備忘稿"; exit 1; }
# 版面多樣性關卡必須擋下「整份都是卡片」；meta.notesOnSlide:false 不印小字；缺背景圖時改用石墨灰＋純白底
python3 -c "
import json,copy;s=json.load(open('example_spec.json',encoding='utf8'))
cp=[x for x in s['slides'] if x.get('blocks') and x['blocks'][0]['type']=='cards'][0]
s['slides']=[copy.deepcopy(cp) for _ in range(8)];s['meta']['output']='smoke_var.pptx'
json.dump(s,open('smoke_var_spec.json','w',encoding='utf8'),ensure_ascii=False)"
node make.js smoke_var_spec.json >"$OUT/var.log" 2>&1 && { echo "FAIL 版面多樣性關卡沒有擋下全卡片簡報"; rm -f smoke_var_spec.json smoke_var.pptx; exit 1; }
grep -q "版面多樣性" "$OUT/var.log" || { echo "FAIL 版面多樣性關卡沒有輸出說明"; rm -f smoke_var_spec.json; exit 1; }
rm -f smoke_var_spec.json
python3 -c "
import json;s=json.load(open('example_spec.json',encoding='utf8'));s['meta']['notesOnSlide']=False;s['meta']['output']='smoke_nn.pptx'
json.dump(s,open('smoke_nn_spec.json','w',encoding='utf8'),ensure_ascii=False)"
PPT4G_ALLOW_VIOLATIONS=0 node make.js smoke_nn_spec.json >"$OUT/nn.log" 2>&1 || { echo "FAIL notesOnSlide:false 建置未通過"; tail -5 "$OUT/nn.log"; exit 1; }
python3 -c "
from pptx import Presentation;p=Presentation('$OUT/smoke_nn.pptx')
assert not any(sh.name=='notes-line' for s in p.slides for sh in s.shapes), '仍有 notes-line'
" || { echo "FAIL notesOnSlide:false"; exit 1; }
rm -f smoke_nn_spec.json
# 背景圖資料夾即時判斷（16:9 與 4:3 各自判斷）：
#   不存在／空的＝純白底＋石墨灰；有圖＝用圖、依色相挑主題；指定主題時圖不轉色；
#   v10 起封面文字一律在右欄（左緣固定 9.0 吋；v10.20 起封面不放插圖，左欄留給背景圖或留白），不再隨有沒有背景圖改位置；
#   檔名對應頁面（缺的沿用 content、都不是這些名字＝取第一張共用、大小寫不拘）；壞圖、webp、比例不符要有提醒。
restore_bg() { for d in bg16b9 bg4b3 my_bg16b9 my_bg4b3; do if [ -d assets/$d.off ]; then rm -rf assets/$d; mv assets/$d.off assets/$d; fi; done; rm -f smoke_nb_spec.json; }
trap 'restore_bg; stop_par' EXIT
python3 -c "
import json;s=json.load(open('example_spec.json',encoding='utf8'));s['meta']['output']='smoke_nb.pptx'
json.dump(s,open('smoke_nb_spec.json','w',encoding='utf8'),ensure_ascii=False)"
# 輸出 pptx 裡「用圖當背景」的母片數（共 4 個：封面、大綱、章節、內容；結尾另計不在內）與封面標題版位左緣（吋）
bgcount() { python3 -c "
import zipfile,re
from pptx import Presentation
z=zipfile.ZipFile('$OUT/smoke_nb.pptx')
lay=[z.read(n).decode() for n in sorted(z.namelist()) if re.match(r'ppt/slideLayouts/slideLayout[2-5]\.xml\$',n)]
print(sum('blipFill' in re.search(r'<p:bg>(.*?)</p:bg>',x,re.S).group(1) for x in lay), round(Presentation('$OUT/smoke_nb.pptx').slides[0].slide_layout.placeholders[0].left/914400,2))"; }
fail_bg() { echo "FAIL $1"; tail -6 "$OUT/nb.log"; exit 1; }
build_bg() { PPT4G_ALLOW_VIOLATIONS=0 node make.js smoke_nb_spec.json "$@" >"$OUT/nb.log" 2>&1; }
mkimg() { python3 -c "
import sys;from PIL import Image
Image.new('RGB',(int(sys.argv[2]),int(sys.argv[3])),(200,215,245)).save(sys.argv[1])" "$@"; }
for d in bg16b9 bg4b3 my_bg16b9 my_bg4b3; do mv assets/$d assets/$d.off; done
build_bg || fail_bg "背景資料夾不存在時建置失敗"
grep -q "石墨灰" "$OUT/nb.log" && [ "$(bgcount)" = "0 9.0" ] || fail_bg "資料夾不存在時應純白底＋石墨灰（得到 $(bgcount)）"
mkdir assets/bg16b9 assets/bg4b3; echo "x" > assets/bg16b9/README.txt
build_bg || fail_bg "空資料夾建置失敗"
grep -q "沒有圖檔 → 純白底" "$OUT/nb.log" && grep -q "石墨灰" "$OUT/nb.log" && [ "$(bgcount)" = "0 9.0" ] || fail_bg "空資料夾（只有 README）應純白底＋石墨灰"
mkimg assets/bg16b9/Content.PNG 1920 1080
build_bg || fail_bg "放一張圖建置失敗"
grep -q "有 1 張圖檔" "$OUT/nb.log" && grep -q "海軍藍" "$OUT/nb.log" && [ "$(bgcount)" = "4 9.0" ] || fail_bg "有圖時應使用該圖、依色相選主題（得到 $(bgcount)）"
grep -q "提醒" "$OUT/nb.log" && fail_bg "比例正確的圖不應有提醒"
build_bg --aspect=4:3 || fail_bg "4:3 建置失敗"
grep -q "assets/bg4b3 沒有圖檔" "$OUT/nb.log" && [ "$(bgcount)" = "0 9.0" ] || fail_bg "4:3 資料夾是空的時，不可借用 16:9 資料夾的圖"
build_bg --theme=森林綠 || fail_bg "指定主題建置失敗"
grep -q "森林綠" "$OUT/nb.log" && [ "$(bgcount)" = "4 9.0" ] || fail_bg "指定主題時背景圖應照用"
rm assets/bg16b9/Content.PNG; mkimg assets/bg16b9/zz_mine.png 1920 1080; mkimg assets/bg16b9/aa_first.JPG 1920 1080
build_bg || fail_bg "非指定檔名建置失敗"
[ "$(bgcount)" = "4 9.0" ] || fail_bg "圖檔都不叫 cover／content… 時應取第一張給所有頁面共用（得到 $(bgcount)）"
rm assets/bg16b9/*.png assets/bg16b9/*.JPG; mkimg assets/bg16b9/COVER.png 1920 1080
build_bg || fail_bg "只有 cover 建置失敗"
[ "$(bgcount)" = "1 9.0" ] || fail_bg "只有 cover 時，其餘頁面應純白底、封面用圖（得到 $(bgcount)）"
rm assets/bg16b9/COVER.png; mkimg assets/bg16b9/content.png 800 800; mkimg assets/bg16b9/extra.webp 1920 1080; echo "not an image" > assets/bg16b9/cover.jpg
build_bg || fail_bg "壞圖／不支援格式／比例不符時仍應能建置"
grep -q "extra.webp" "$OUT/nb.log" && grep -q "cover.jpg 讀不出來" "$OUT/nb.log" && grep -q "content.png 是 800×800" "$OUT/nb.log" || fail_bg "缺少 webp、壞圖或比例不符的提醒"
# 使用者的資料夾 my_bg*：有圖就只用使用者的（不混用預設圖），沒有就用預設圖；放了圖卻沒用到要提醒
rm assets/bg16b9/*; for r in cover outline section content closing; do mkimg assets/bg16b9/$r.png 1920 1080; mkimg assets/bg4b3/$r.png 1920 1440; done
mkdir assets/my_bg16b9 assets/my_bg4b3; echo "x" > assets/my_bg16b9/README.txt
build_bg || fail_bg "使用者資料夾是空的時建置失敗"
grep -q "assets/bg16b9 有 5 張圖檔" "$OUT/nb.log" && [ "$(bgcount)" = "4 9.0" ] || fail_bg "使用者資料夾沒有圖時應用預設圖（得到 $(bgcount)）"
grep -q "提醒" "$OUT/nb.log" && fail_bg "使用者沒放圖時不應有提醒"
mkimg assets/my_bg16b9/cover.png 1920 1080
build_bg || fail_bg "使用者放了圖時建置失敗"
grep -q "assets/my_bg16b9 有 1 張圖檔 → 使用使用者自己的背景圖" "$OUT/nb.log" && [ "$(bgcount)" = "1 9.0" ] || fail_bg "使用者只放封面時，其餘頁面應白底、不混用預設圖（得到 $(bgcount)）"
build_bg --aspect=4:3 || fail_bg "使用者只放 16:9 時 4:3 建置失敗"
grep -q "assets/bg4b3 有 5 張圖檔" "$OUT/nb.log" && grep -q "只準備了 16:9 的背景圖" "$OUT/nb.log" || fail_bg "使用者只放 16:9 時，4:3 應用預設圖並提醒"
rm assets/my_bg16b9/cover.png; mkimg assets/my_bg16b9/cover.webp 1920 1080
build_bg || fail_bg "使用者放了不支援的格式時建置失敗"
grep -q "assets/bg16b9 有 5 張圖檔" "$OUT/nb.log" && grep -q "cover.webp 格式不支援" "$OUT/nb.log" || fail_bg "使用者的圖格式不支援時，應用預設圖並提醒"
echo "OK 使用者背景圖優先，沒有就用預設圖"
restore_bg; trap stop_par EXIT
# 數字千分位與「生成前檢視確認」關卡
python3 -c "
import json;s=json.load(open('example_spec.json',encoding='utf8'))
a=json.loads(json.dumps(s));a['slides'][0]['lead']='營收 1234.5 萬元';a['meta']['output']='smoke_th.pptx'
json.dump(a,open('smoke_th_spec.json','w',encoding='utf8'),ensure_ascii=False)
b=json.loads(json.dumps(s));del b['meta']['planConfirmed'];b['meta']['output']='smoke_pc.pptx'
json.dump(b,open('smoke_pc_spec.json','w',encoding='utf8'),ensure_ascii=False)
# v10.2.0（B1）：規格檔用 \uXXXX 跳脫要被擋；反斜線加 u 的普通文字（\\u1234）不可誤報
e=json.loads(json.dumps(s));e['meta']['output']='smoke_uc.pptx'
json.dump(e,open('smoke_uc_spec.json','w',encoding='utf8'),ensure_ascii=True)
e=json.loads(json.dumps(s));e['meta']['output']='smoke_ub.pptx';e['slides'][0]['notes']=' 路徑 C:\\\\u1234 範例'+(e['slides'][0].get('notes') or '')
json.dump(e,open('smoke_ub_spec.json','w',encoding='utf8'),ensure_ascii=False)
# v10.2.0（A3）：相鄰內容頁同一個數字要擋（rp0）；寫了 repeatOk 放行（rp1）；年份、英文代號、個位數不算（rp2）
ix=[i for i,x in enumerate(s['slides']) if x.get('layout')!='section']
for n,a,b,ok in (('rp0','成本降低 87%','效率提升 87 %',None),('rp1','成本降低 87%','效率提升 87%','結論要回扣關鍵數字'),('rp2','2024 年的資料 GPT-4096 測 5 次','2024 年的結果 GPT-4096 重測 5 次',None)):
    c=json.loads(json.dumps(s));c['meta']['output']='smoke_'+n+'.pptx'
    c['slides'][ix[1]]['strip']=a;c['slides'][ix[2]]['strip']=b
    if ok:c['slides'][ix[2]]['repeatOk']=ok
    json.dump(c,open('smoke_'+n+'_spec.json','w',encoding='utf8'),ensure_ascii=False)
for n,v in (('km0',None),('km1','太短'),('km2',s['meta']['title'])):
    c=json.loads(json.dumps(s));c['meta']['output']='smoke_'+n+'.pptx'
    if v is None: del c['meta']['keyMessage']
    else: c['meta']['keyMessage']=v
    json.dump(c,open('smoke_'+n+'_spec.json','w',encoding='utf8'),ensure_ascii=False)
# v9.30：meta.problem 與 meta.deckTerms 必填、術語預算
for n,fn in (('pb0',lambda m,sl:m.pop('problem')),('pb1',lambda m,sl:m.update(problem='短')),('pb2',lambda m,sl:m.update(problem='AI 自己排版，第 8 頁的好壞都不一樣')),('pb3',lambda m,sl:m.update(problem=list(m['deckTerms'])[0]+'沒做好，每次結果好壞都不一樣')),('dt0',lambda m,sl:m.pop('deckTerms')),('tb1',lambda m,sl:m['deckTerms'].update({sl[0]['title'][:4]:'第一個內容頁就出現的詞'}))):
    c=json.loads(json.dumps(s));c['meta']['output']='smoke_'+n+'.pptx'
    fn(c['meta'],c['slides'])
    json.dump(c,open('smoke_'+n+'_spec.json','w',encoding='utf8'),ensure_ascii=False)"
# 議題 #9：全簡報統一用語（meta.naming）必填；不要用的說法出現在畫面上就擋，統一用的詞裡面含有它不算
python3 - <<'PY' || exit 1
import json, subprocess, sys, os
base = json.load(open('example_spec.json', encoding='utf8')); G = '標準答案'
def go(fn):
    c = json.loads(json.dumps(base)); fn(c['meta'], c['slides']); p = 'smoke_nm_spec.json'
    json.dump(c, open(p, 'w', encoding='utf8'), ensure_ascii=False)
    r = subprocess.run(['node', 'make.js', p, '--check'], capture_output=True, text=True); os.remove(p); return r.returncode, r.stdout + r.stderr
cases = [
 ('沒有寫', lambda m, s: m.pop('naming'), '以前做的簡報沒有這一欄'),
 ('空的', lambda m, s: m.update(naming={}), 'meta.naming'),
 ('留空字串', lambda m, s: m.update(naming=''), 'meta.naming'),
 ('沒列不要用的說法', lambda m, s: m.update(naming={G: []}), '至少一個不要用的說法'),
 ('同一個詞兩邊都列', lambda m, s: m.update(naming={G: ['制式回覆'], '制式回覆': ['罐頭回覆']}), '同一個詞只能是其中一種'),
 ('標題用了', lambda m, s: s[2].update(title='近七成有制式回覆'), '第 5 頁用了「制式回覆」'),
 ('夾空白也算', lambda m, s: s[2].update(title='近七成有制式 回覆'), '第 5 頁用了「制式回覆」'),
 ('封面用了', lambda m, s: m['cover'].update(sub=['每封都有罐頭回覆']), '封面用了「罐頭回覆」'),
 ('結尾問答用了', lambda m, s: m['closing']['qa'][1].update(q='罐頭回覆會不會敷衍？'), '結尾頁用了「罐頭回覆」'),
]
for name, fn, want in cases:
    rc, out = go(fn)
    if rc == 0 or want not in out: print(f'FAIL 統一用語「{name}」沒有擋下或沒說明：\n' + out[-900:]); sys.exit(1)
for name, fn in [('寫「無」', lambda m, s: m.update(naming='無')), ('統一用的詞含有不要用的說法', lambda m, s: m.update(naming={G: ['標準答']})), ('備忘稿不檢查', lambda m, s: m.update(naming={G: ['這串字只在備忘稿']}) or s[0].update(notes='這串字只在備忘稿。' + s[0]['notes']))]:
    rc, out = go(fn)
    if '統一用語' in out or 'meta.naming' in out: print(f'FAIL 統一用語「{name}」被誤擋：\n' + out[-900:]); sys.exit(1)
subprocess.run(['node', 'make.js', 'example_spec.json', '--plan-doc=' + os.environ['PPT4G_OUT'] + '/plan_nm.md'], capture_output=True)
if '全簡報統一用語：標準答案（不用：制式回覆、罐頭回覆）' not in open(os.environ['PPT4G_OUT'] + '/plan_nm.md', encoding='utf8').read(): print('FAIL 規劃表沒有列出統一用語'); sys.exit(1)
print('OK 全簡報統一用語')
PY
# v9.31：deckTerms 的詞第一次出現沒有就地註解是必修；卡片內文超過排法容量要提醒（--check 就會印）
python3 -c "
import json,re
s=json.load(open('example_spec.json',encoding='utf8'));TERM=list(s['meta']['deckTerms'])[0]
def rep(x):
    if isinstance(x,str): return re.sub(re.escape(TERM)+r'（[^）]*）',TERM,x)   # v10.33：拿掉括號註解，詞從規格檔的 deckTerms 讀，不寫死範例用詞
    if isinstance(x,list): return [rep(v) for v in x]
    if isinstance(x,dict): return {k:(v if k=='notes' else rep(v)) for k,v in x.items()}
    return x
c=rep(json.loads(json.dumps(s)));c['meta']['output']='smoke_an0.pptx'
json.dump(c,open('smoke_an0_spec.json','w',encoding='utf8'),ensure_ascii=False)
c=json.loads(json.dumps(s));c['meta']['output']='smoke_an1.pptx'
c['meta']['deckTerms']['橫幅專用詞']='只在橫幅出現的詞';c['slides'][2]['strip']='橫幅專用詞＝只在橫幅出現的詞'
json.dump(c,open('smoke_an1_spec.json','w',encoding='utf8'),ensure_ascii=False)
c=json.loads(json.dumps(s));c['meta']['output']='smoke_ln1.pptx'
for sl in c['slides']:
    for b in sl.get('blocks',[]):
        if b.get('type')=='cards' and len(b['items'])==3: b['items'][0]['body']=('這是一段刻意寫得很長很長的卡片內文超過三張並排一張卡放得下的字數'*2)
json.dump(c,open('smoke_ln1_spec.json','w',encoding='utf8'),ensure_ascii=False)
c=json.loads(json.dumps(c));c['meta']['aspect']='4:3';c['meta']['output']='smoke_ln2.pptx'
for sl in c['slides']:
    for b in sl.get('blocks',[]):
        if b.get('type')=='cards' and len(b['items'])==3: b['items'][0]['body']=('這是一段刻意寫得很長的卡片內文'*4)[:55]
json.dump(c,open('smoke_ln2_spec.json','w',encoding='utf8'),ensure_ascii=False)
# v10.14：C（圖解頁必須有橫幅）、D（備忘稿最後一句必須是過場問句）
c=json.loads(json.dumps(s));c['meta']['output']='smoke_st0.pptx'
di=[i for i,sl in enumerate(c['slides']) if any(b.get('type')=='diagram' for b in sl.get('blocks',[])) and 'illus' not in sl and 'strip' in sl][0]
c['slides'][di].pop('strip')
json.dump(c,open('smoke_st0_spec.json','w',encoding='utf8'),ensure_ascii=False)
c=json.loads(json.dumps(s));c['meta']['output']='smoke_st1.pptx'
c['slides'][di]['strip']=c['slides'][di]['title']
json.dump(c,open('smoke_st1_spec.json','w',encoding='utf8'),ensure_ascii=False)
c=json.loads(json.dumps(s));c['meta']['output']='smoke_br0.pptx'
c['slides'][0]['notes']=c['slides'][0]['notes']+'簡單說，這一頁到此為止。'
json.dump(c,open('smoke_br0_spec.json','w',encoding='utf8'),ensure_ascii=False)"
node make.js smoke_an0_spec.json >"$OUT/an0.log" 2>&1 && { echo "FAIL 沒有就地註解的 deckTerms 詞沒有被擋下"; rm -f smoke_*_spec.json; exit 1; }
grep -q "就地註解（必修）" "$OUT/an0.log" || { echo "FAIL 就地註解關卡沒有輸出說明"; rm -f smoke_*_spec.json; exit 1; }
node make.js smoke_an1_spec.json >"$OUT/an1.log" 2>&1 && { echo "FAIL 詞只出現在橫幅沒有被擋下"; rm -f smoke_*_spec.json; exit 1; }
grep -q "只出現在橫幅註解" "$OUT/an1.log" || { echo "FAIL 橫幅專用詞關卡沒有輸出說明"; rm -f smoke_*_spec.json; exit 1; }
node make.js smoke_ln1_spec.json --check >"$OUT/ln1.log" 2>&1
grep -q "內文過長" "$OUT/ln1.log" || { echo "FAIL 卡片內文過長沒有提醒"; rm -f smoke_*_spec.json; exit 1; }
node make.js smoke_ln2_spec.json --check >"$OUT/ln2.log" 2>&1
grep -q "內文過長" "$OUT/ln2.log" && { echo "FAIL 4:3 三張並排 55 字不該提醒（上限 60；16:9 才是 50）"; rm -f smoke_*_spec.json; exit 1; }
node make.js smoke_st0_spec.json --check >"$OUT/st0.log" 2>&1 && { echo "FAIL 圖解頁沒有橫幅卻沒被擋下（v10.14 C）"; rm -f smoke_*_spec.json; exit 1; }
grep -q "圖解頁缺橫幅" "$OUT/st0.log" || { echo "FAIL 圖解頁橫幅關卡沒有輸出說明"; rm -f smoke_*_spec.json; exit 1; }
node make.js smoke_st1_spec.json --check >"$OUT/st1.log" 2>&1 && { echo "FAIL 圖解頁橫幅和標題相同卻沒被擋下（v10.14 C）"; rm -f smoke_*_spec.json; exit 1; }
grep -q "不可以和標題或重點句相同" "$OUT/st1.log" || { echo "FAIL 橫幅與標題相同的關卡沒有輸出說明"; rm -f smoke_*_spec.json; exit 1; }
node make.js smoke_br0_spec.json --check >"$OUT/br0.log" 2>&1 && { echo "FAIL 備忘稿最後一句不是過場問句卻沒被擋下（v10.14 D）"; rm -f smoke_*_spec.json; exit 1; }
grep -q "備忘稿最後一句必須是過場" "$OUT/br0.log" || { echo "FAIL 備忘稿結尾關卡沒有輸出說明"; rm -f smoke_*_spec.json; exit 1; }
node make.js smoke_th_spec.json >"$OUT/th.log" 2>&1 && { echo "FAIL 千分位關卡沒有擋下 1234.5"; rm -f smoke_th_spec.json smoke_pc_spec.json; exit 1; }
grep -q "數字千分位" "$OUT/th.log" || { echo "FAIL 千分位關卡沒有輸出說明"; exit 1; }
# v10.27：網址路徑裡的長數字不擋（ur0）；網址後面緊接的中文數字、不是網址的「/56789」仍要擋（ur1）
python3 -c "
import json;s=json.load(open('example_spec.json',encoding='utf8'))
for n,v in (('ur0','出處 x.com/addyosmani/status/2128026328871952420 與 https://example.com/p?id=98765'),('ur1','見 x.com/a/b，共12345人；路徑/56789')):
    c=json.loads(json.dumps(s));c['meta']['output']='smoke_'+n+'.pptx';c['slides'][0]['lead']=v
    json.dump(c,open('smoke_'+n+'_spec.json','w',encoding='utf8'),ensure_ascii=False)"
node make.js smoke_ur0_spec.json --check >"$OUT/ur0.log" 2>&1
grep -q "數字千分位" "$OUT/ur0.log" && { echo "FAIL 網址路徑裡的長數字被千分位關卡擋下（v10.27）"; rm -f smoke_*_spec.json; exit 1; }
node make.js smoke_ur1_spec.json --check >"$OUT/ur1.log" 2>&1
grep -q "「12345」" "$OUT/ur1.log" && grep -q "「56789」" "$OUT/ur1.log" || { echo "FAIL 網址以外的長數字沒被千分位關卡擋下（v10.27）"; rm -f smoke_*_spec.json; exit 1; }
rm -f smoke_ur0_spec.json smoke_ur1_spec.json
# v10.31：編號與年份不可被要求加逗號、數量仍要擋；meta.numOk 要有理由；兩份規則（make.js、check_deck.py）一致；頁數訊息；語言標記
python3 - "$OUT/example_spec.pptx" "$OUT/spec.log" <<'PY' || { echo "FAIL v10.31 編號例外、頁數或語言標記測試未通過"; rm -f smoke_nk.json; exit 1; }
import json,copy,subprocess,sys,zipfile,re,os
sys.path.insert(0,'scripts'); sys.argv, av = ['x'], sys.argv
src=open('scripts/check_deck.py',encoding='utf8').read(); ns={'re':re}
exec(src[src.index('THOUS_RE ='):src.index('def is_illus')],ns); hits=ns['thousands_hits']
base=json.load(open('example_spec.json',encoding='utf8')); bad=[]
def run(t,ok=None):
    s=copy.deepcopy(base); s['slides'][0]['lead']=t
    if ok is not None: s['meta']['numOk']=ok
    json.dump(s,open('smoke_nk.json','w',encoding='utf8'),ensure_ascii=False)
    r=subprocess.run(['node','make.js','smoke_nk.json','--check'],capture_output=True,text=True); os.remove('smoke_nk.json'); return r.stdout+r.stderr
for t in ('通過 ISO 27001 才能上線','依 ISO/IEC 27001 辦理','1850 年以來一路上升','電話 0800123456 有人接'):
    if '數字千分位' in run(t) or hits(t): bad.append('誤擋：'+t)
for t in ('營收 27001 萬元','這是 1200 年前的事','1850 人參加','共 VISION 5566 件'):
    if '數字千分位' not in run(t) or not hits(t): bad.append('漏擋：'+t)
if '數字千分位' in run('請撥分機 5566 找人',{'5566':'客服分機號碼'}): bad.append('numOk 有理由仍被擋')
if 'meta.numOk' not in run('請撥分機 5566 找人',{'5566':'x'}): bad.append('numOk 沒理由卻放行')
if 'meta.numOk' not in run('一般重點句內容',['5566']): bad.append('numOk 不是物件卻放行')
# 議題 #5：--spec 帶了規格檔，放行且有理由的編號（文字框與表格）不再警告；沒登記的、理由太短的、沒帶 --spec 的照樣警告；讀不到規格檔要報錯
from pptx import Presentation; from pptx.util import Inches
p=Presentation(av[1]); sl=p.slides[2]; tmp=os.path.dirname(av[1]); deck,sp=tmp+'/numok.pptx',tmp+'/numok.json'
sl.shapes.add_textbox(Inches(1),Inches(1),Inches(5),Inches(1)).text_frame.text='分機 5566，案號 7788，共 8899 件'
sl.shapes.add_table(1,1,Inches(1),Inches(2),Inches(5),Inches(1)).table.cell(0,0).text='分機 5566，共 8899 件'
p.save(deck); json.dump({'meta':{'numOk':{'5566':'客服分機號碼','7788':'案號'}}},open(sp,'w',encoding='utf8'),ensure_ascii=False)
def chk(*a): r=subprocess.run(['python3','scripts/check_deck.py',deck,*a],capture_output=True,text=True); return r.returncode,r.stdout+r.stderr,[len(re.findall('數字 '+n+' 沒有千分位',r.stdout)) for n in ('5566','7788','8899')]
if chk()[2]!=[2,1,2]: bad.append(f'沒帶 --spec 應照樣警告：{chk()[2]}')
if chk('--spec='+sp)[2]!=[0,1,2]: bad.append(f'--spec 只該放行有理由的編號：{chk("--spec="+sp)[2]}')
rc,o,_=chk('--spec='+tmp+'/nosuch.json')
if rc!=1 or '讀不到規格檔' not in o or 'Traceback' in o: bad.append('讀不到規格檔應報錯：'+o[-200:])
z=zipfile.ZipFile(av[1]); n=sum(bool(re.fullmatch(r'ppt/slides/slide\d+\.xml',f)) for f in z.namelist())
if f'（共 {n} 頁）' not in open(av[2],encoding='utf8').read(): bad.append(f'頁數訊息與實際 {n} 頁不同')
for f in z.namelist():
    if re.match(r'ppt/(slideMasters|slideLayouts|presentation)',f) and f.endswith('.xml') and 'hangingPunct="1"' in z.read(f).decode('utf8'): bad.append('標點仍會懸掛到框外：'+f)   # v10.33
    if re.match(r'ppt/(slides|notesSlides|charts)/[^/]+\.xml',f) and ' lang="en-US"' in z.read(f).decode('utf8'): bad.append('仍標成英文：'+f)
print('\n'.join(bad)); sys.exit(bool(bad))
PY
# v10.35：--block 每個類型都查得到範例與欄位說明；--draft 只略過三類、其餘照擋、不能建置；--plan-doc 內容完整且列出沒填的；plan 不上畫面；--example 精簡
python3 - <<'PY' || { echo "FAIL v10.35 查詢、草稿或規劃表測試未通過"; rm -f smoke_dr*.json smoke_dr.md; exit 1; }
import json,copy,subprocess,sys,os
bad=[]
def run(*a): r=subprocess.run(['node','make.js',*a],capture_output=True,text=True); return r.returncode,r.stdout+r.stderr
kinds=list(json.load(open('references/diagram_blocks.json',encoding='utf8')))
rc,o=run('--block='+','.join(kinds)); secs=o.split('\n■ ')[1:]
if rc or len(secs)!=len(kinds): bad.append(f'--block 只印出 {len(secs)}/{len(kinds)} 個類型')
for k,s in zip(kinds,secs):
    ex=[l for l in s.splitlines() if '範例：' in l]
    if '欄位：D.'+k+'(' not in s: bad.append(k+' 沒有欄位說明')
    if not ex or json.loads(ex[0].split('範例：',1)[1]).get('kind')!=k: bad.append(k+' 範例不對')
if 'label ≤ 7 字' not in run('--block=stack')[1]: bad.append('stack 沒印出安全字數')
if run('--block=hub,nosuch')[0]!=2: bad.append('不認得的類型沒有報錯')
base=json.load(open('example_spec.json',encoding='utf8')); d=copy.deepcopy(base)
del d['meta']['planSnapshot'],d['meta']['planConfirmed']; d['slides'][6]['illus']={'svg':'smoke_none.svg','alt':'還沒畫的圖'}; del d['slides'][1]['plan']
d['slides'][0]['plan']['evidence']='只給規劃表的字串 98765'
json.dump(d,open('smoke_dr.json','w',encoding='utf8'),ensure_ascii=False)
rc,o=run('smoke_dr.json','--check','--draft')
if rc or '先略過 3 項' not in o: bad.append('草稿檢查應通過並列出略過 3 項：'+o[-300:])
rc,o=run('smoke_dr.json','--check')
if rc==0 or 'planConfirmed' not in o or '找不到插圖檔' not in o: bad.append('正式檢查應擋下未確認與缺插圖')
if run('smoke_dr.json','--draft')[0]!=2: bad.append('--draft 不可拿來建置')
rc,o=run('smoke_dr.json','--plan-doc=smoke_dr.md'); md=open('smoke_dr.md',encoding='utf8').read()
if rc or '第 4 頁：敘事角色、證據／出處、不看備忘稿的結論' not in o: bad.append('--plan-doc 沒列出沒填的欄位')
for s in d['slides']:
    for t in (s['title'],s['notes'],s.get('bridge',''),s.get('lead','')):
        if t not in md: bad.append('規劃表漏了：'+t[:20])
for t in ('分流（依難易分給對的人）','查詢訂單進度 34','只給規劃表的字串 98765','自動標籤分錯了怎麼辦'):
    if t not in md: bad.append('規劃表漏了：'+t)
d['slides'][0]['title']='這個標題刻意寫得非常長一定會超過二十四個字的上限所以要被擋下來'; json.dump(d,open('smoke_dr.json','w',encoding='utf8'),ensure_ascii=False)
if run('smoke_dr.json','--check','--draft')[0]==0: bad.append('草稿檢查放過了太長的標題')
d=copy.deepcopy(base); d['slides'][0]['plan']={'role':1}; json.dump(d,open('smoke_dr.json','w',encoding='utf8'),ensure_ascii=False)
if 'plan 要寫成' not in run('smoke_dr.json','--check')[1]: bad.append('plan 型別錯沒擋')
# 議題 #8：來源標示。沒寫＝只在講稿；寫了就要在畫面上；含糊的來源只提醒、不擋
if md.count('來源標示：只在講稿')!=len(d['slides']): bad.append('沒寫 plan.source 時，規劃表應每頁都寫「只在講稿」')
def src(source,strip=None):
    d=copy.deepcopy(base); s=d['slides'][0]; s['plan']['source']=source
    if strip: s['strip']=strip
    json.dump(d,open('smoke_dr.json','w',encoding='utf8'),ensure_ascii=False); return run('smoke_dr.json','--check')
rc,o=src('2025 年某份不存在的報告')
if rc==0 or '畫面上找不到這段字' not in o: bad.append('plan.source 不在畫面上應擋下')
rc,o=src(base['slides'][0]['title'])
if rc or '找不到這段字' in o or '不知道是哪一份資料' in o: bad.append('plan.source 在畫面上卻被擋或誤提醒：'+o[-300:])
run('smoke_dr.json','--plan-doc=smoke_dr.md')
if '來源標示：畫面上寫「'+base['slides'][0]['title']+'」' not in open('smoke_dr.md',encoding='utf8').read(): bad.append('規劃表沒列出畫面上的來源')
rc,o=src('摘要所述','摘要所述，七成信件都在問同一件事')
if rc or '不知道是哪一份資料' not in o: bad.append('含糊的來源應只提醒、不擋：'+o[-300:])
rc,o=run('--example')
if rc or len(o)>0.75*len(json.dumps(base,ensure_ascii=False)) or base['slides'][0]['notes'] not in o or base['slides'][3]['notes'] in o: bad.append('--example 精簡輸出不對')
os.remove('smoke_dr.json'); os.remove('smoke_dr.md'); print('\n'.join(bad)); sys.exit(bool(bad))
PY
python3 - "$OUT/example_spec.pptx" <<'PY' || { echo "FAIL 規劃表用的 plan 欄位出現在簡報裡"; exit 1; }
import json,sys,zipfile
z=zipfile.ZipFile(sys.argv[1]); x=''.join(z.read(f).decode('utf8') for f in z.namelist() if f.startswith('ppt/slides/slide') or f.startswith('ppt/notesSlides/notes'))
sys.exit(any(s['plan']['evidence'] in x or s['plan']['takeaway'] in x for s in json.load(open('example_spec.json',encoding='utf8'))['slides']))
PY
# v10.27：堆疊圖層高不足（16:9 有橫幅 3 層）要在 --check 擋下；2 層與 4:3 的 4 層放得下、不可誤擋
python3 -c "
import json;s=json.load(open('example_spec.json',encoding='utf8'))
L=[{'label':n,'items':it} for n,it in (('應用層',['客服','行銷','銷售']),('模型層',['語言模型','檢索']),('資料層',['文件庫','知識圖譜']),('基礎層',['雲端','地端']))]
for n,k,asp in (('sk0',3,'16:9'),('sk1',2,'16:9'),('sk2',4,'4:3')):
    c=json.loads(json.dumps(s));c['meta']['output']='smoke_'+n+'.pptx';c['meta']['aspect']=asp;sl=c['slides'][3]
    sl['blocks']=[{'type':'diagram','kind':'stack','layers':L[:k]}];sl['pick']={'group':'層級與組成','why':'要看上下層的依賴關係；不選 onion，因為各層不是包覆關係。'}
    json.dump(c,open('smoke_'+n+'_spec.json','w',encoding='utf8'),ensure_ascii=False)"
node make.js smoke_sk0_spec.json --check >"$OUT/sk0.log" 2>&1 && { echo "FAIL 堆疊圖層高不足沒有在 --check 擋下（v10.27）"; rm -f smoke_*_spec.json; exit 1; }
grep -q "堆疊圖（stack）層高不足" "$OUT/sk0.log" || { echo "FAIL 堆疊圖層高關卡沒有輸出說明（v10.27）"; rm -f smoke_*_spec.json; exit 1; }
for n in sk1 sk2; do node make.js smoke_${n}_spec.json --check >"$OUT/$n.log" 2>&1 || { echo "FAIL 放得下的堆疊圖被誤擋（$n，v10.27）"; tail -3 "$OUT/$n.log"; rm -f smoke_*_spec.json; exit 1; }; done
rm -f smoke_sk0_spec.json smoke_sk1_spec.json smoke_sk2_spec.json
node make.js smoke_pc_spec.json >"$OUT/pc.log" 2>&1 && { echo "FAIL 沒有 planConfirmed 卻能建置"; rm -f smoke_th_spec.json smoke_pc_spec.json; exit 1; }
grep -q "planConfirmed" "$OUT/pc.log" || { echo "FAIL planConfirmed 關卡沒有輸出說明"; exit 1; }
node make.js smoke_uc_spec.json --check >"$OUT/uc.log" 2>&1 && { echo "FAIL 規格檔用 \\uXXXX 跳脫卻沒有被擋下"; rm -f smoke_*_spec.json; exit 1; }
grep -q "uXXXX" "$OUT/uc.log" || { echo "FAIL \\uXXXX 關卡沒有輸出說明"; rm -f smoke_*_spec.json; exit 1; }
node make.js smoke_rp0_spec.json --check >"$OUT/rp0.log" 2>&1 && { echo "FAIL 相鄰內容頁出現同一個數字沒有被擋下"; rm -f smoke_*_spec.json; exit 1; }
grep -q "同一個數字" "$OUT/rp0.log" || { echo "FAIL 相鄰頁同一數字關卡沒有輸出說明"; rm -f smoke_*_spec.json; exit 1; }
for n in rp1 rp2; do
  node make.js smoke_${n}_spec.json --check >"$OUT/$n.log" 2>&1 || { echo "FAIL 相鄰頁數字檢查誤報（$n：已寫 repeatOk，或只是年份、英文代號、個位數）"; tail -3 "$OUT/$n.log"; rm -f smoke_*_spec.json; exit 1; }
done
node make.js smoke_ub_spec.json --check >"$OUT/ub.log" 2>&1 || { echo "FAIL 反斜線加 u 的普通文字被誤報成跳脫"; tail -3 "$OUT/ub.log"; rm -f smoke_*_spec.json; exit 1; }
for n in km0 km1 km2; do
  node make.js smoke_${n}_spec.json >"$OUT/$n.log" 2>&1 && { echo "FAIL keyMessage 關卡沒有擋下（$n）"; rm -f smoke_*_spec.json; exit 1; }
  grep -q "keyMessage" "$OUT/$n.log" || { echo "FAIL keyMessage 關卡沒有輸出說明（$n）"; rm -f smoke_*_spec.json; exit 1; }
done
for n in pb0:meta.problem pb1:meta.problem pb2:meta.problem pb3:meta.problem dt0:meta.deckTerms tb1:術語預算; do
  k=${n%%:*}; w=${n#*:}
  node make.js smoke_${k}_spec.json >"$OUT/$k.log" 2>&1 && { echo "FAIL $w 關卡沒有擋下（$k）"; rm -f smoke_*_spec.json; exit 1; }
  grep -q "$w" "$OUT/$k.log" || { echo "FAIL $w 關卡沒有輸出說明（$k）"; rm -f smoke_*_spec.json; exit 1; }
done
rm -f smoke_th_spec.json smoke_pc_spec.json smoke_km*_spec.json smoke_pb*_spec.json smoke_dt*_spec.json smoke_tb*_spec.json smoke_an*_spec.json smoke_ln*_spec.json smoke_uc_spec.json smoke_ub_spec.json smoke_rp*_spec.json smoke_st*_spec.json smoke_br*_spec.json
# 議題 #19：配色清單只有 themes.json 一份。欄位要齊、primary 不可重複（驗收靠它反查主題），說明文件不可漏列；下面的建置測試也從這裡讀
python3 - <<'PY' || { echo "FAIL 配色清單不一致（步驟見儲存庫的 docs/新增配色.md）"; exit 1; }
import json, re, os, glob, sys
T = json.load(open('themes.json', encoding='utf8')); names = list(T); bad = []
def keys(o, p=''): return {q for k, v in o.items() for q in ([p + k] if not isinstance(v, dict) else keys(v, p + k + '.'))}
need = {k for k in keys(T['葡萄紫']) if not re.search(r'\.(ink|num|circle)$', k)}   # ink、num、circle 是選填
prim = {}
for n, t in T.items():
    lack = sorted(need - keys(t))
    if lack: bad.append(f'themes.json「{n}」缺 {"、".join(lack)}'); continue
    p = t['roles']['primary']['main'].upper()
    if p in prim: bad.append(f'「{n}」與「{prim[p]}」的 primary 相同（{p}），驗收分不出是哪個主題')
    prim[p] = n
docs = ['SKILL.md', *sorted(glob.glob('references/*.md'))] + (['../README.md'] if os.path.exists('../README.md') and os.path.exists('../CHANGELOG.md') else [])
for f in docs:
    for i, l in enumerate(open(f, encoding='utf8'), 1):
        miss = [n for n in names if n not in l]
        if miss and len(names) - len(miss) >= 5: bad.append(f'{f}:{i} 的配色清單漏了 {"、".join(miss)}')
        for m in re.finditer(r'(\d+) 種(?:配色|主題)', l):
            if int(m[1]) != len(names): bad.append(f'{f}:{i} 寫「{m[0]}」，themes.json 有 {len(names)} 種')
col = open('references/colors.md', encoding='utf8').read()
bad += [f'references/colors.md 的配色主題表沒有「{n}」' for n in names if f'\n| {n} |' not in col]
# 議題 #27：表格的色相與色碼要與 themes.json 相同（依表頭名稱對欄位）
rows = [[c.strip() for c in l.strip('|').split('|')] for l in col.splitlines() if l.startswith('| ')]
head = next((r for r in rows if r[:2] == ['配色主題', '色相']), None)
ROLES = ['primary', 'core', 'contrast', 'method', 'neutral', 'result', 'risk', 'cost']
if not head or head[2:] != ROLES + ['標題／內文']: bad.append(f'references/colors.md 的配色主題表表頭不符：{head}')
else:
    for r in rows:
        if r[0] not in T or need - keys(T[r[0]]): continue
        t = T[r[0]]; want = [r[0], f"{t['hue']:.0f}°", *('#' + t['roles'][k]['main'] for k in ROLES), f"#{t['base']['title']}／#{t['base']['text']}"]
        if len(r) != len(want): bad.append(f'references/colors.md「{r[0]}」有 {len(r)} 欄，應為 {len(want)} 欄')
        bad += [f'references/colors.md「{r[0]}」的 {h} 寫 {a}，themes.json 是 {b}' for h, a, b in zip(head, r, want) if a.upper() != b.upper()]
print('\n'.join(bad)); sys.exit(bool(bad))
PY
THS=$(python3 -c "import json;print(' '.join(json.load(open('themes.json',encoding='utf8'))))") && [ -n "$THS" ] || { echo "FAIL 讀不到 themes.json 的配色清單"; exit 1; }
# 每個配色主題 × 兩種比例都必須在不降級的情況下通過全部關卡（含「非色盤顏色」檢查）
for TH in $THS; do
  for AS in 16:9 4:3; do
    python3 -c "
import json;s=json.load(open('example_spec.json',encoding='utf8'));s['meta']['aspect']='$AS';s['meta']['theme']='$TH';s['meta']['output']='smoke_theme.pptx'
json.dump(s,open('smoke_theme_spec.json','w',encoding='utf8'),ensure_ascii=False)" || exit 1
    PPT4G_ALLOW_VIOLATIONS=0 node make.js smoke_theme_spec.json >"$OUT/theme.log" 2>&1 || { echo "FAIL 主題建置未通過關卡：$TH $AS"; tail -8 "$OUT/theme.log"; rm -f smoke_theme_spec.json; exit 1; }
    cp smoke_theme.pptx "$OUT/theme_${TH}_$(echo $AS | tr : x).pptx" 2>/dev/null
  done
done
rm -f smoke_theme_spec.json smoke_theme.pptx
# v10.26：等平行段落結束；它的任何失敗都照樣讓全測失敗
wait $PARPID; PRC=$?; PARPID=; trap - EXIT
[ $PRC -eq 0 ] || { echo "FAIL 平行段落未通過（結束碼 $PRC；完整輸出在 $OUT/par.log）"; cat "$OUT/par.log"; exit 1; }
cat "$OUT/par.log"
sort "$RES" -o "$RES"
if [ "$1" = "--update" ]; then cp "$RES" maintaining/tests/baseline.txt; echo "已更新基準（$(grep -c . maintaining/tests/baseline.txt) 行）"; exit 0; fi
if [ ! -f maintaining/tests/baseline.txt ]; then echo "沒有基準；請先 sh maintaining/tests/smoke.sh --update"; exit 2; fi
NEW=$(comm -13 maintaining/tests/baseline.txt "$RES" | grep -v -E "\] (共 [0-9]+ 頁；錯誤|視覺檢查：|schema 驗證通過)")
if [ -n "$NEW" ]; then echo "FAIL 出現新的警告／錯誤："; echo "$NEW"; exit 1; fi
echo "OK 與基準相同或更好（$(grep -c . "$RES") 行）"

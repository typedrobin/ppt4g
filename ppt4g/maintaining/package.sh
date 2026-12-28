#!/bin/sh
# 打包安裝檔：清快取 → 跳過 release/exclude.txt 列的檔案（只有維護時才用到）→ 打 zip → 數檔案數（超過上限就刪掉 zip）→ 列出與同步目錄原檔不同的檔案
# 用法：sh maintaining/package.sh <版本號，如 11> [原版資料夾]
#       原版資料夾省略時，自動找 /root/.claude/skills/synced/*/ppt4g（找不到就略過差異清單）
# 輸出：<技能資料夾的上一層>/<資料夾名>_v<版本號>.zip；環境變數 PACKAGE_DIR 可改輸出資料夾、PACKAGE_LIMIT 可改檔案數上限（預設 99），兩者供測試用
# 發布時由 .github/workflows/release.yml 呼叫，內容只在這裡決定
cd "$(dirname "$0")/.." || exit 2
VER="$1"; [ -n "$VER" ] || { echo "用法：sh maintaining/package.sh <版本號>"; exit 2; }
LIMIT="${PACKAGE_LIMIT:-99}"
SKILL=$(basename "$PWD"); PARENT=$(dirname "$PWD"); SKIP="$PARENT/release/exclude.txt"
[ -s "$SKIP" ] || { echo "FAIL 找不到跳過清單 $SKIP：要在儲存庫裡打包"; exit 1; }
# 清單裡每一行都要對得到檔案，免得改名後悄悄把維護用的檔案包進去
while read -r P; do
  [ -z "$P" ] || [ -e "$PARENT/${P%/\*}" ] || { echo "FAIL release/exclude.txt 的 $P 找不到對應的檔案"; exit 1; }
done <"$SKIP"
find . -name __pycache__ -type d -prune -exec rm -rf {} + 2>/dev/null
ZIP="${PACKAGE_DIR:-$PARENT}/${SKILL}_v${VER}.zip"; rm -f "$ZIP"
(cd "$PARENT" && zip -qr "$ZIP" "$SKILL" -x '*.DS_Store' -x@"$SKIP") || { echo "FAIL zip 失敗"; exit 1; }
N=$(unzip -Z1 "$ZIP" | grep -vc '/$')
echo "安裝檔檔案數：$N（上限 $LIMIT）"
[ "$N" -le "$LIMIT" ] || { rm -f "$ZIP"; echo "FAIL 檔案數超過上限，不打包；把成批的小檔合併成單一檔"; exit 1; }
echo "已打包：$ZIP（$(wc -c <"$ZIP") bytes）"
ORIG="$2"; [ -n "$ORIG" ] || ORIG=$(ls -d /root/.claude/skills/synced/*/ppt4g 2>/dev/null | head -1)
if [ -d "$ORIG" ]; then
  NEW=$(mktemp -d); unzip -q "$ZIP" -d "$NEW"; cd "$NEW/$SKILL" || exit 1
  echo "與 $ORIG 不同的檔案："
  diff -rq "$ORIG" . 2>/dev/null | grep -v __pycache__ | sed -E \
    -e "s#^Files $ORIG/(.*) and \./.* differ\$#  改   \1#" \
    -e "s#^Only in \.: (.*)\$#  新增 \1#" -e "s#^Only in \./(.*): (.*)\$#  新增 \1/\2#" \
    -e "s#^Only in $ORIG: (.*)\$#  刪除 \1#" -e "s#^Only in $ORIG/(.*): (.*)\$#  刪除 \1/\2#"
  rm -rf "$NEW"
else
  echo "（找不到原版資料夾，略過差異清單）"
fi

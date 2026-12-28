#!/bin/sh
# 打包技能資料夾：清快取 → 數檔案數（超過上限就不打包）→ 打 zip → 列出與同步目錄原檔不同的檔案
# 用法：sh maintaining/package.sh <版本號，如 11> [原版資料夾]
#       原版資料夾省略時，自動找 /root/.claude/skills/synced/*/ppt4g（找不到就略過差異清單）
# 輸出：<技能資料夾的上一層>/<資料夾名>_v<版本號>.zip；檔案數上限預設 99，可用環境變數 PACKAGE_LIMIT 覆寫（測試用）
cd "$(dirname "$0")/.." || exit 2
VER="$1"; [ -n "$VER" ] || { echo "用法：sh maintaining/package.sh <版本號>"; exit 2; }
LIMIT="${PACKAGE_LIMIT:-99}"
SKILL=$(basename "$PWD"); PARENT=$(dirname "$PWD")
find . -name __pycache__ -type d -prune -exec rm -rf {} + 2>/dev/null
N=$(find . -type f ! -name '.DS_Store' | wc -l)
echo "技能包檔案數：$N（上限 $LIMIT）"
[ "$N" -le "$LIMIT" ] || { echo "FAIL 檔案數超過上限，不打包；把成批的小檔合併成單一檔"; exit 1; }
ORIG="$2"; [ -n "$ORIG" ] || ORIG=$(ls -d /root/.claude/skills/synced/*/ppt4g 2>/dev/null | head -1)
ZIP="$PARENT/${SKILL}_v${VER}.zip"; rm -f "$ZIP"
(cd "$PARENT" && zip -qr "$ZIP" "$SKILL") || { echo "FAIL zip 失敗"; exit 1; }
echo "已打包：$ZIP（$(unzip -Z1 "$ZIP" | grep -vc '/$') 個檔，$(wc -c <"$ZIP") bytes）"
if [ -d "$ORIG" ]; then
  echo "與 $ORIG 不同的檔案："
  diff -rq "$ORIG" . 2>/dev/null | grep -v __pycache__ | sed -E \
    -e "s#^Files $ORIG/(.*) and \./.* differ\$#  改   \1#" \
    -e "s#^Only in \.: (.*)\$#  新增 \1#" -e "s#^Only in \./(.*): (.*)\$#  新增 \1/\2#" \
    -e "s#^Only in $ORIG: (.*)\$#  刪除 \1#" -e "s#^Only in $ORIG/(.*): (.*)\$#  刪除 \1/\2#"
else
  echo "（找不到原版資料夾，略過差異清單）"
fi

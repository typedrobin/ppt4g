#!/usr/bin/env node
/**
 * find_icon.js — 從 icons.txt 模糊搜尋圖示
 *
 * 用法：
 *   node find_icon.js 搜尋詞        # 中英文皆可，不分大小寫
 *   node find_icon.js 搜尋詞 --all  # 列出所有符合的（預設最多 10 個）
 *
 * 範例：
 *   node find_icon.js 火箭
 *   node find_icon.js search
 *   node find_icon.js 圖表 --all
 */

const path = require('path');
const fs = require('fs');

// ── 中文關鍵字 → 對應英文片段清單 ─────────────────────────────────────────
const ZH_MAP = {
  '火箭': ['rocket'],
  '搜尋': ['search'],
  '搜索': ['search'],
  '資料庫': ['database'],
  '資料': ['data', 'database', 'file'],
  '圖表': ['chart', 'bar', 'line', 'pie'],
  '折線': ['line'],
  '長條': ['bar', 'chart'],
  '圓餅': ['pie'],
  '流程': ['route', 'sitemap', 'project'],
  '機器人': ['robot'],
  'AI': ['robot', 'brain', 'microchip'],
  '大腦': ['brain'],
  '心': ['heart'],
  '鎖': ['lock', 'key'],
  '安全': ['shield', 'lock', 'key'],
  '防護': ['shield'],
  '使用者': ['user'],
  '用戶': ['user'],
  '人': ['user'],
  '群體': ['users'],
  '設定': ['cog', 'cogs', 'sliders'],
  '工具': ['tools', 'wrench', 'cog'],
  '扳手': ['wrench'],
  '鑰匙': ['key'],
  '時鐘': ['clock'],
  '時間': ['clock', 'hourglass', 'calendar'],
  '行事曆': ['calendar'],
  '日曆': ['calendar'],
  '沙漏': ['hourglass'],
  '旗': ['flag'],
  '旗幟': ['flag'],
  '雲': ['cloud'],
  '伺服器': ['server'],
  '電腦': ['desktop', 'laptop'],
  '手機': ['mobile'],
  '裝置': ['desktop', 'mobile', 'laptop'],
  '標籤': ['tag', 'tags', 'bookmark'],
  '書籤': ['bookmark'],
  '書': ['book'],
  '閱讀': ['book', 'eye'],
  '眼睛': ['eye'],
  '眼': ['eye'],
  '連結': ['link'],
  '鏈結': ['link'],
  '信封': ['envelope'],
  '信件': ['envelope'],
  '留言': ['comment', 'comments'],
  '對話': ['comment', 'comments'],
  '問題': ['question', 'exclamation'],
  '警告': ['exclamation', 'times'],
  '錯誤': ['times', 'exclamation'],
  '勾選': ['check'],
  '完成': ['check', 'clipboard'],
  '清單': ['list', 'clipboard'],
  '剪貼板': ['clipboard'],
  '星': ['star'],
  '獎杯': ['trophy'],
  '讚': ['thumbs'],
  '分析': ['chart', 'search', 'sliders'],
  '比例': ['balance'],
  '天秤': ['balance'],
  '地圖': ['map', 'compass', 'location'],
  '定位': ['location', 'map'],
  '指南針': ['compass'],
  '燈泡': ['lightbulb'],
  '靈感': ['lightbulb', 'brain'],
  '代碼': ['code', 'terminal'],
  '程式': ['code', 'terminal', 'laptop'],
  '終端機': ['terminal'],
  '網路': ['network', 'globe', 'wifi'],
  '地球': ['globe'],
  '購物': ['shopping', 'dollar', 'coins', 'store'],
  '金錢': ['dollar', 'coins', 'money'],
  '硬幣': ['coins'],
  '葉子': ['leaf'],
  '環境': ['leaf'],
  '擴充': ['expand'],
  '縮小': ['compress'],
  '播放': ['play'],
  '複製': ['copy'],
  '版本': ['code', 'branch'],
  '建築': ['building'],
  '階層': ['sitemap', 'project', 'network'],
  '握手': ['handshake'],
  '合作': ['handshake', 'users'],
  '教育': ['graduation', 'book'],
  '畢業': ['graduation'],
  '燒瓶': ['flask'],
  '實驗': ['flask'],
  '晶片': ['microchip'],
  '芯片': ['microchip'],
  '羽毛': ['feather'],
  '優先': ['bullseye', 'flag'],
  '目標': ['bullseye', 'flag'],
  '箭頭': ['arrow'],
  '公事包': ['briefcase'], '商務': ['briefcase', 'handshake'],
  '鈔票': ['moneybill'], '信用卡': ['creditcard'], '付款': ['creditcard', 'moneybill'], '存錢': ['piggybank'], '儲蓄': ['piggybank'],
  '商店': ['store'], '門市': ['store'], '禮物': ['gift'], '百分比': ['percent'], '折扣': ['percent', 'tag'],
  '工廠': ['industry'], '製造': ['industry', 'cogs'], '貨車': ['truck'], '運輸': ['truck', 'plane'], '物流': ['truck', 'boxopen', 'warehouse'],
  '箱': ['boxopen'], '倉庫': ['warehouse'], '庫存': ['warehouse', 'boxopen'], '飛機': ['plane'], '旅行': ['plane'], '汽車': ['facar'],
  '回收': ['recycle'], '永續': ['recycle', 'leaf'],
  '醫院': ['hospital'], '醫療': ['hospital', 'heartbeat', 'pills'], '心跳': ['heartbeat'], '健康': ['heartbeat'], '藥': ['pills'],
  '住家': ['home'], '房子': ['home'], '首頁': ['home'], '餐': ['utensils'], '水': ['tint'], '太陽': ['sun'],
  '電話': ['phone'], '宣傳': ['bullhorn'], '行銷': ['bullhorn'], '教學': ['chalkboard'], '老師': ['chalkboard'], '筆': ['fapen'],
  '相機': ['camera'], '照片': ['camera'], '影片': ['video'], '新聞': ['newspaper'],
  '方格': ['thlarge'], '壓縮': ['compress'], '方塊': ['cube'], '法律': ['gavel'], '法規': ['gavel'], '火災': ['fire'], '火焰': ['fire'],
  '上升': ['arrowup'], '下降': ['arrowdown'],
};

function score(iconName, query) {
  const lower = iconName.toLowerCase();
  const q = query.toLowerCase();
  if (lower === `fa${q}`) return 100;
  if (lower.includes(q)) return 80 - lower.indexOf(q);
  return 0;
}

function search(query, showAll) {
  const iconsFile = path.join(__dirname, '..', 'icons.txt');
  if (!fs.existsSync(iconsFile)) {
    console.error(`找不到 icons.txt：${iconsFile}`);
    process.exit(1);
  }
  const icons = fs.readFileSync(iconsFile, 'utf8').split(/\s+/).filter(Boolean);

  // 中文 → 英文關鍵字擴展
  const terms = [query];
  for (const [zh, en] of Object.entries(ZH_MAP)) {
    if (query.includes(zh)) terms.push(...en);
  }

  // 計分
  const scored = icons.map(icon => {
    const s = terms.reduce((best, t) => Math.max(best, score(icon, t)), 0);
    return { icon, score: s };
  }).filter(x => x.score > 0).sort((a, b) => b.score - a.score);

  if (scored.length === 0) {
    console.log(`找不到「${query}」相關的圖示。`);
    console.log(`全部 ${icons.length} 個圖示：`);
    console.log(icons.join('  '));
    return;
  }

  const limit = showAll ? scored.length : Math.min(10, scored.length);
  console.log(`「${query}」相關圖示（共 ${scored.length} 個，顯示前 ${limit} 個）：\n`);
  scored.slice(0, limit).forEach(({ icon }, i) => {
    console.log(`  ${String(i + 1).padStart(2)}. ${icon}`);
  });
  if (!showAll && scored.length > limit) {
    console.log(`\n  …還有 ${scored.length - limit} 個，加 --all 查看全部`);
  }
}

const args = process.argv.slice(2);
const showAll = args.includes('--all');
const query = args.filter(a => !a.startsWith('--')).join(' ').trim();
if (!query) {
  console.error('用法：node find_icon.js 搜尋詞 [--all]');
  process.exit(1);
}
search(query, showAll);

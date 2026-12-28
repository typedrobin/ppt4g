// 手繪 SVG → 透明調色盤 PNG（平塗色塊，比全彩 PNG 小約 70%）。
// node svg2png.js in.svg out.png [寬度px，預設 800]
// 選用：--theme=配色主題名稱（例如 --theme=海軍藍）：把 SVG 內的 ppt4g 色碼換成該配色主題的對應色（沒指定＝葡萄紫，色碼原樣）。
// 需要 sharp（NODE_PATH 指向全域 node_modules；沒有就 npm i sharp）。
//
// 簡寫：SVG 只寫圖形，手繪風格由本程式自動加上（SVG 已含 <filter 則原樣轉檔，不處理）：
//   <svg viewBox="0 0 500 560">
//     <g class="fill"> 色塊（淡底色；整層往右下偏移並抖動） </g>
//     <g class="line"> 線稿（預設 fill=none、stroke=#452772、圓頭圓角；各元素自帶 stroke-width 4–9） </g>
//   </svg>
// 線稿層內需要填色的元素（如星星）直接寫 fill="#FFC857"；要換線色寫 stroke="#9C3D99"，元素上的屬性優先。
const sharp = require('sharp'), fs = require('fs');
const _args = process.argv.slice(2), _th = (_args.find((a) => a.startsWith('--theme=')) || '').slice(8);
const [src, out, wArg] = _args.filter((a) => !a.startsWith('--'));
if (!src || !out) { console.error('用法：node svg2png.js in.svg out.png [寬度px]'); process.exit(1); }

const FILTER = '<defs><filter id="wobble" x="-5%" y="-5%" width="110%" height="110%">' +
  '<feTurbulence type="fractalNoise" baseFrequency="0.022" numOctaves="2" seed="7" result="n"/>' +
  '<feDisplacementMap in="SourceGraphic" in2="n" scale="8" xChannelSelector="R" yChannelSelector="G"/></filter></defs>';
const V = _th ? require('../ppt4g.js') : null;
if (V) V.applyPalette(_th);
function stylize(svg) {
  if (V) svg = svg.replace(/#([0-9a-fA-F]{6})\b/g, (m, h) => '#' + V.R(h));
  if (/<filter\b/.test(svg)) return svg;   // 完整寫法：不處理
  svg = svg.replace(/<svg\b([^>]*)>/, (m, a) => '<svg' + (/xmlns=/.test(a) ? '' : ' xmlns="http://www.w3.org/2000/svg"') + a + '>' + FILTER);
  svg = svg.replace(/<g class="fill"/g, '<g filter="url(#wobble)" transform="translate(9 7)"');
  svg = svg.replace(/<g class="line"/g, '<g filter="url(#wobble)" fill="none" stroke="#' + (V ? V.R('452772') : '452772') + '" stroke-linecap="round" stroke-linejoin="round"');
  return svg;
}

const buf = Buffer.from(stylize(fs.readFileSync(src, 'utf8')));
// 寬度 800px ≈ 5.35 吋插圖 150 dpi，投影足夠；顏色 48 色、不抖色，檔案最小。
sharp(buf, { density: 192 }).resize({ width: Number(wArg) || 800 })
  .png({ palette: true, quality: 90, colors: 48, dither: 0, compressionLevel: 9, effort: 10 }).toFile(out)
  .then((i) => console.log('完成', out, i.width + '×' + i.height, Math.round(i.size / 1024) + ' KB'))
  .catch((e) => { console.error(e.message); process.exit(1); });

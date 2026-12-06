#!/usr/bin/env node
// 由 app.js 的風格樣板與內建範例，產生給老師下載的 skill/SKILL.md
// 用法：node scripts/build-skill.js      （改了 app.js 的風格或範例後重跑一次再 commit）
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

// 從 app.js 取出 `const NAME = [ ... ];` 陣列字面值（純資料，不執行網站程式）
function grab(name) {
  const start = app.indexOf(`const ${name} = [`);
  if (start < 0) throw new Error(`app.js 找不到 ${name}`);
  const open = app.indexOf('[', start);
  let depth = 0;
  for (let i = open; i < app.length; i++) {
    if (app[i] === '[') depth++;
    else if (app[i] === ']' && --depth === 0) {
      return Function(`"use strict"; return (${app.slice(open, i + 1)});`)();
    }
  }
  throw new Error(`${name} 陣列沒有結尾`);
}

const STYLES = grab('STYLE_PRESETS');
const CATEGORIES = grab('CATEGORIES');
const EXAMPLES = grab('EXAMPLES');
const THEME_PACKS = grab('THEME_PACKS');

const cell = (s) => (s ? String(s).replace(/\|/g, '／') : '（空）');

const styles = STYLES.map((p, i) => [
  `### ${i + 1}. ${p.em} ${p.label}${i === 0 ? '（預設）' : ''}`,
  `適合：${p.desc}`,
  '',
  `- 開頭句：\`${p.lead}\``,
  `- 風格句：\`${p.style}\``,
].join('\n')).join('\n\n');

const table = (rows) => [
  '| 主題 | 標題 | 角色 | 對話 | 背景 |',
  '|---|---|---|---|---|',
  ...rows.map((r) => `| ${r.emoji} ${cell(r.label)} | ${cell(r.title)} | ${cell(r.character)} | ${cell(r.dialogue)} | ${cell(r.background)} |`),
].join('\n');

const byCategory = CATEGORIES.map((c) => {
  const rows = EXAMPLES.filter((e) => e.cat === c.id);
  return rows.length ? `### ${c.em} ${c.label}\n\n${table(rows)}` : '';
}).filter(Boolean);

const byMonth = THEME_PACKS.map((t) => {
  const rows = t.examples.map(([emoji, label, title, dialogue, character, background]) =>
    ({ emoji, label, title, dialogue, character, background }));
  return `### ${t.icon} ${t.name}（${t.months.join('、')} 月）\n\n${table(rows)}`;
});

const out = fs.readFileSync(path.join(root, 'skill', '_template.md'), 'utf8')
  .replace(/\{\{SITE_URL\}\}/g, 'https://cagoooo.github.io/picture-master/')
  .replace(/\{\{SKILL_PAGE_URL\}\}/g, 'https://cagoooo.github.io/picture-master/skill/')
  .replace('{{STYLES}}', styles)
  .replace('{{EXAMPLES}}', ['## 依類別', ...byCategory, '## 依月份節慶', ...byMonth].join('\n\n').replace(/^### /gm, '#### ').replace(/^## /gm, '### '));

fs.writeFileSync(path.join(root, 'skill', 'SKILL.md'), out, 'utf8');
console.log(`✅ skill/SKILL.md 已產生：${STYLES.length} 種風格、${EXAMPLES.length} 個類別範例、${THEME_PACKS.length} 組節慶主題`);

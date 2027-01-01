import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, '..');
const html = fs.readFileSync(path.join(root, 'www/index.html'), 'utf8');
const appJs = fs.readFileSync(path.join(root, 'www/app.js'), 'utf8');
const twCss = fs.readFileSync(path.join(root, 'www/tailwind.css'), 'utf8');
const { ICONS } = require(path.join(root, 'www/icons.js'));

// 1. No runtime CDN scripts or stylesheets
assert.ok(!html.includes('cdn.tailwindcss.com'), 'index.html must not reference cdn.tailwindcss.com');
assert.ok(!html.includes('unpkg.com/lucide'), 'index.html must not reference unpkg.com/lucide');
assert.ok(!/<link[^>]+fonts\.googleapis\.com/i.test(html), 'index.html must not block on Google Fonts CDN');

// 2. Every data-lucide icon name exists in local icons.js
const usedIcons = new Set();
for (const src of [html, appJs]) {
  for (const m of src.matchAll(/data-lucide=["']([a-z0-9-]+)["']/g)) {
    usedIcons.add(m[1]);
  }
}
assert.ok(usedIcons.size > 0, 'Expected data-lucide icons to be referenced');
for (const icon of usedIcons) {
  assert.ok(Object.hasOwn(ICONS, icon), `Missing local icon definition for data-lucide="${icon}"`);
}

// 3. Key compiled Tailwind utilities exist
for (const token of ['.bg-darkBg', '.bg-brand-600', '.grid-cols-5', '.sm\\:grid-cols-8', '.md\\:grid-cols-10', '.lg\\:grid-cols-12']) {
  assert.ok(twCss.includes(token), `tailwind.css missing compiled utility: ${token}`);
}

console.log(`verify_assets PASS (${usedIcons.size} local icons verified)`);

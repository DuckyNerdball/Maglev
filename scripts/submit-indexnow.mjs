#!/usr/bin/env node
// Submits all Maglev site and docs sitemap URLs to IndexNow (Bing, Yandex, Seznam, Naver, etc.).
// Usage:
//   node scripts/submit-indexnow.mjs            # sends POST to https://api.indexnow.org/indexnow
//   node scripts/submit-indexnow.mjs --dry-run  # prints payload without sending
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOST = 'harshdayal.dev';
const KEY = (process.env.INDEXNOW_KEY || '2f63849683e7fe747951a17e8e06b628').trim();
const KEY_LOCATION = `https://${HOST}/maglev/${KEY}.txt`;
const DRY_RUN = process.argv.includes('--dry-run');

const sitemaps = [
  path.join(ROOT, 'site', 'sitemap.xml'),
  path.join(ROOT, 'docs-site', 'dist', 'sitemap-0.xml'),
];

function extractLocs(xml) {
  const out = [];
  for (const m of xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)) {
    const url = m[1].trim();
    if (url.startsWith(`https://${HOST}/maglev`)) out.push(url);
  }
  return out;
}

const urlSet = new Set();
for (const file of sitemaps) {
  if (!fs.existsSync(file)) continue;
  for (const url of extractLocs(fs.readFileSync(file, 'utf8'))) {
    urlSet.add(url);
  }
}

const urlList = [...urlSet].sort();
if (urlList.length === 0) {
  console.log('indexnow: no URLs found in sitemaps, skipping');
  process.exit(0);
}

const payload = {
  host: HOST,
  key: KEY,
  keyLocation: KEY_LOCATION,
  urlList,
};

if (DRY_RUN) {
  console.log(`indexnow (dry-run): ${urlList.length} URLs, keyLocation=${KEY_LOCATION}`);
  console.log(JSON.stringify(payload, null, 2));
  process.exit(0);
}

const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify(payload),
});

console.log(`indexnow: submitted ${urlList.length} URLs -> HTTP ${res.status} ${res.statusText}`);
if (!res.ok) {
  const body = await res.text().catch(() => '');
  console.error(`indexnow: response body: ${body.slice(0, 500)}`);
  process.exit(1);
}

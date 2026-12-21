import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { DOCS_SITE_ROOT, REPO_ROOT } from './lib.mjs';

const helpLinksFile = path.join(REPO_ROOT, 'utils/helpLinks.ts');
if (!fs.existsSync(helpLinksFile)) {
  console.log('check-app-links: utils/helpLinks.ts not present yet (skipping)');
  process.exit(0);
}

const distDir = path.join(DOCS_SITE_ROOT, 'dist');
if (!fs.existsSync(distDir)) {
  console.error('check-app-links: dist/ not found: run npm run build first');
  process.exit(1);
}

const mod = await import(pathToFileURL(helpLinksFile).href);
const urls = [];
for (const value of Object.values(mod)) {
  if (typeof value === 'string' && value.startsWith('https://harshdayal.dev/maglev/docs')) {
    urls.push(value);
  } else if (value && typeof value === 'object') {
    for (const v of Object.values(value)) {
      if (typeof v === 'string' && v.startsWith('https://harshdayal.dev/maglev/docs')) {
        urls.push(v);
      }
    }
  }
}

let failed = false;
const prefix = 'https://harshdayal.dev/maglev/docs';
for (const u of urls) {
  const [urlPath, hash] = u.slice(prefix.length).split('#');
  const clean = (urlPath || '').replace(/^\/|\/$/g, '');
  const dirHtml = clean ? path.join(distDir, clean, 'index.html') : path.join(distDir, 'index.html');
  const fileHtml = clean ? path.join(distDir, `${clean}.html`) : path.join(distDir, 'index.html');
  const htmlPath = fs.existsSync(dirHtml) ? dirHtml : fileHtml;
  if (!fs.existsSync(htmlPath)) {
    console.error(`check-app-links: missing page for ${u} (${htmlPath})`);
    failed = true;
    continue;
  }
  if (hash) {
    const html = fs.readFileSync(htmlPath, 'utf8');
    if (!html.includes(`id="${hash}"`)) {
      console.error(`check-app-links: missing anchor #${hash} in ${htmlPath} (${u})`);
      failed = true;
    }
  }
}

console.log(`check-app-links: checked ${urls.length} links`);
if (failed) process.exit(1);

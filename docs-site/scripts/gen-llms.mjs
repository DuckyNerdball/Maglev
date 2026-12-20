import fs from 'node:fs';
import path from 'node:path';
import { DOCS_OUT, DOCS_SITE_ROOT, writeOrCheck } from './lib.mjs';

const CHECK = process.argv.includes('--check');
const BASE_URL = 'https://harshdayal.dev/maglev/docs';
const installFacts = JSON.parse(fs.readFileSync(path.join(DOCS_SITE_ROOT, 'src', 'data', 'install-facts.json'), 'utf8'));
const apkLines = installFacts.apkFiles
  .map((a) => `- \`Maglev-v${installFacts.version}-${a.kind}.apk\`: ${a.label}`)
  .join('\n');

function walk(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(p));
    else if (/\.(md|mdx)$/.test(entry.name)) out.push(p);
  }
  return out.sort();
}

function parseDoc(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  let title = '';
  let description = '';
  let body = raw;

  if (raw.startsWith('---\n')) {
    const end = raw.indexOf('\n---\n', 4);
    if (end !== -1) {
      const fm = raw.slice(4, end);
      body = raw.slice(end + 5);
      const t = fm.match(/^title:\s*(.+)$/m);
      const d = fm.match(/^description:\s*(.+)$/m);
      if (t) title = t[1].trim().replace(/^["']|["']$/g, '');
      if (d) description = d[1].trim().replace(/^["']|["']$/g, '');
    }
  }

  // Strip generated comments, ESM imports, JSX wrappers, and simple HTML noise for clean LLM ingestion.
  body = body
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/^import\s.+?;?\s*$/gm, '')
    .replace(/\{install\.apkFiles\.map\([\s\S]*?\)\)\}/g, apkLines)
    .replace(/\{install\.version\}/g, installFacts.version)
    .replace(/<\/?(?:strong|b)(?:\s[^>]*)?>/g, '**')
    .replace(/<\/?(?:em|i)(?:\s[^>]*)?>/g, '_')
    .replace(/<\/?(?:Steps|CardGrid|details|summary|div|nav|span|p|pre|code|table|thead|tbody|tr|th|td|a)(?:\s[^>]*)?>/g, (tag) => {
      if (/^<summary>/.test(tag)) return '### ';
      if (/^<\/summary>/.test(tag)) return '\n';
      if (/^<p>|^<\/p>|^<br\s*\/?>/.test(tag)) return '\n';
      if (/^<pre>|^<\/pre>/.test(tag)) return '\n```\n';
      return '';
    })
    .replace(/<h([1-6])[^>]*>(.*?)<\/h\1>/g, (_, lvl, text) => `${'#'.repeat(Number(lvl))} ${text}`)
    .replace(/<LinkCard\s+title="([^"]+)"\s+description="([^"]+)"\s+href="([^"]+)"\s*\/>/g, '- [$1]($3): $2')
    .replace(/\{install\.fingerprint\}/g, installFacts.fingerprint)
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const rel = path.relative(DOCS_OUT, filePath).replace(/\\/g, '/');
  const slug = rel
    .replace(/\.(md|mdx)$/, '')
    .replace(/(^|\/)index$/, '');
  const url = slug ? `${BASE_URL}/${slug}` : BASE_URL;

  return { rel, slug, url, title, description, body };
}

const docs = walk(DOCS_OUT).map(parseDoc);

// Build ordered groups for llms.txt
const groups = [
  { label: 'Start here', match: (d) => d.slug.startsWith('start/') },
  { label: 'Guides', match: (d) => d.slug.startsWith('guides/') },
  { label: 'Troubleshooting', match: (d) => d.slug === 'troubleshooting' || d.slug.startsWith('troubleshooting/') },
  { label: 'Error messages', match: (d) => d.slug.startsWith('errors/') },
  { label: 'FAQ', match: (d) => d.slug.startsWith('faq/') },
  { label: 'Reference', match: (d) => d.slug.startsWith('reference/') || d.slug === 'settings' || d.slug === 'changelog' },
];

const indexLines = [
  '# Maglev Docs',
  '',
  '> Documentation for Maglev, a free open-source Android app (Android 7.0+) for downloading videos, audio, photos, direct files, magnet links, and torrents. No ads, no tracking, no account required.',
  '',
  '- Website: https://harshdayal.dev/maglev',
  '- Full docs (single file): https://harshdayal.dev/maglev/docs/llms-full.txt',
  '- Source code: https://github.com/Kaos599/Maglev',
  '- Privacy policy: https://harshdayal.dev/maglev/privacy',
  '- Comparison: https://harshdayal.dev/maglev/compare',
  '',
];

for (const g of groups) {
  const items = docs.filter(g.match);
  if (items.length === 0) continue;
  indexLines.push(`## ${g.label}`, '');
  for (const d of items) {
    indexLines.push(`- [${d.title}](${d.url})${d.description ? `: ${d.description}` : ''}`);
  }
  indexLines.push('');
}

// Anything outside the groups (a root page such as contribute) still gets indexed.
const grouped = new Set(groups.flatMap((g) => docs.filter(g.match)));
const rest = docs.filter((d) => d.slug !== '' && !grouped.has(d));
if (rest.length > 0) {
  indexLines.push('## More', '');
  for (const d of rest) indexLines.push(`- [${d.title}](${d.url})${d.description ? `: ${d.description}` : ''}`);
  indexLines.push('');
}

const fullLines = [
  '# Maglev Docs (Full Text)',
  '',
  '> Complete plain-Markdown documentation for Maglev on Android.',
  `> Index: ${BASE_URL}/llms.txt`,
  '',
];

for (const d of [...docs].sort((a, b) => (a.slug === 'changelog') - (b.slug === 'changelog'))) {
  // The changelog is the longest page, so it goes last in the single-file text.
  if (d.slug === '') continue;
  fullLines.push('---', '', `# ${d.title}`, '', `URL: ${d.url}`, '');
  if (d.description) fullLines.push(d.description, '');
  if (d.body) fullLines.push(d.body, '');
}

let ok = true;
ok = writeOrCheck(path.join(DOCS_SITE_ROOT, 'public', 'llms.txt'), indexLines.join('\n'), CHECK) && ok;
ok = writeOrCheck(path.join(DOCS_SITE_ROOT, 'public', 'llms-full.txt'), fullLines.join('\n'), CHECK) && ok;

console.log(`gen-llms: ${docs.length} pages indexed (llms.txt + llms-full.txt)`);
if (!ok) process.exit(1);

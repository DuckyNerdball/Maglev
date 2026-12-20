import path from 'node:path';
import { DOCS_OUT, DOCS_SITE_ROOT, writeOrCheck } from './lib.mjs';
import { BASE_URL, parseDoc, walk } from './markdown.mjs';

const CHECK = process.argv.includes('--check');

// Screenshots are for people: an image line (a <figure> on the page) tells a model nothing, and its path is relative.
const withoutShots = (body) => body.replace(/^[ \t]*!\[[^\]]*\]\([^)]*\)[ \t]*(?:\n|$)/gm, '').replace(/\n{3,}/g, '\n\n').trim();

// The 404 page is not documentation, so it stays out of both files.
const docs = walk(DOCS_OUT)
  .map(parseDoc)
  .filter((d) => d.slug !== '404')
  .map((d) => ({ ...d, body: withoutShots(d.body) }));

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
  'How to read this site:',
  '- Every page is also plain Markdown: add .md to the page URL, for example https://harshdayal.dev/maglev/docs/guides/torrents.md. The home page is https://harshdayal.dev/maglev/docs/index.md.',
  '- llms-full.txt is every page in one file, with the changelog last.',
  '- Pages are grouped below; the URL in each list item is the canonical one.',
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

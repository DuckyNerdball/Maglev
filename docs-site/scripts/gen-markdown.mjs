import fs from 'node:fs';
import path from 'node:path';
import { DOCS_OUT, DOCS_SITE_ROOT, writeOrCheck } from './lib.mjs';
import { parseDoc, walk } from './markdown.mjs';

const CHECK = process.argv.includes('--check');
const PUBLIC_DIR = path.join(DOCS_SITE_ROOT, 'public');

// 404 has no stable address, so it gets no Markdown copy.
const docs = walk(DOCS_OUT)
  .map(parseDoc)
  .filter((doc) => doc.slug !== '404');

function outputPath(slug) {
  return path.join(PUBLIC_DIR, slug ? `${slug}.md` : 'index.md');
}

/** The Markdown copy of a page: title, italic description, then the body. */
function pageMarkdown(doc) {
  const lines = [`# ${doc.title || 'Maglev Docs'}`, ''];
  if (doc.description) lines.push(`_${doc.description}_`, '');
  if (doc.body) lines.push(doc.body, '');
  return `${lines.join('\n').trimEnd()}\n`;
}

/**
 * A page copy starts with its title and the italic description. Anything else
 * at an output path belongs to someone else and is never overwritten.
 */
function looksGenerated(content) {
  return /^# [^\n]*\n\n_/.test(content);
}

let ok = true;
for (const doc of docs) {
  const file = outputPath(doc.slug);
  const content = pageMarkdown(doc);

  if (fs.existsSync(file)) {
    const existing = fs.readFileSync(file, 'utf8');
    if (existing !== content && !looksGenerated(existing)) {
      console.error(`Refusing to overwrite ${path.relative(process.cwd(), file)}: it is not a generated page copy.`);
      ok = false;
      continue;
    }
  }

  ok = writeOrCheck(file, content, CHECK) && ok;
}

console.log(`gen-markdown: ${docs.length} pages ${CHECK ? 'checked' : 'written'} to public/`);
if (!ok) process.exit(1);

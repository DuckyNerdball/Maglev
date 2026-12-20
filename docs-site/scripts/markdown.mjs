import fs from 'node:fs';
import path from 'node:path';
import { DOCS_OUT, DOCS_SITE_ROOT } from './lib.mjs';

/** Canonical docs URL. The plain-Markdown copies live under `${BASE_URL}/md/`. */
export const BASE_URL = 'https://harshdayal.dev/maglev/docs';

export const installFacts = JSON.parse(
  fs.readFileSync(path.join(DOCS_SITE_ROOT, 'src', 'data', 'install-facts.json'), 'utf8'),
);

const apkLines = installFacts.apkFiles
  .map((a) => `- \`Maglev-v${installFacts.version}-${a.kind}.apk\`: ${a.label}`)
  .join('\n');

/** Every .md/.mdx file under dir, sorted so the output is deterministic. */
export function walk(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(p));
    else if (/\.(md|mdx)$/.test(entry.name)) out.push(p);
  }
  return out.sort();
}

/**
 * '' for the home page, 'guides/torrents' for guides/torrents.md and
 * 'troubleshooting' for troubleshooting/index.mdx.
 */
export function slugFor(filePath) {
  const rel = path.relative(DOCS_OUT, filePath).replace(/\\/g, '/');
  return rel.replace(/\.(md|mdx)$/, '').replace(/(^|\/)index$/, '');
}

/** The canonical page URL, without a trailing slash. */
export function pageUrl(slug) {
  return slug ? `${BASE_URL}/${slug}` : BASE_URL;
}

/** The URL of the generated Markdown copy of a page: the page URL plus .md. */
export function markdownUrl(slug) {
  return `${BASE_URL}/${slug ? `${slug}.md` : 'index.md'}`;
}

/** Read one page: frontmatter values plus the cleaned Markdown body. */
export function parseDoc(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8').replace(/\r\n/g, '\n');
  const { title, description, body } = splitFrontmatter(raw);
  const rel = path.relative(DOCS_OUT, filePath).replace(/\\/g, '/');
  const slug = slugFor(filePath);
  return {
    rel,
    slug,
    url: pageUrl(slug),
    markdownUrl: markdownUrl(slug),
    title,
    description,
    body: cleanMarkdown(body),
  };
}

/** Split YAML frontmatter from the body. Only title and description are needed. */
export function splitFrontmatter(raw) {
  let title = '';
  let description = '';
  let body = raw;
  const match = raw.match(/^---\n([\s\S]*?)\n---\n?/);
  if (match) {
    body = raw.slice(match[0].length);
    const t = match[1].match(/^title:\s*(.+)$/m);
    const d = match[1].match(/^description:\s*(.+)$/m);
    if (t) title = unquote(t[1].trim());
    if (d) description = unquote(d[1].trim());
  }
  return { title, description, body };
}

function unquote(value) {
  return value.replace(/^["']|["']$/g, '');
}

/**
 * Turn one MDX/Markdown page body into clean Markdown.
 *
 * Frontmatter is already gone. Comments, ESM imports and JSX/HTML wrappers are
 * removed, install placeholders are filled from src/data/install-facts.json,
 * and inline HTML becomes Markdown. Fenced and inline code are never touched.
 */
export function cleanMarkdown(input) {
  const fences = [];
  const codes = [];
  const fence = (code) => `\u0000FENCE${fences.push(code) - 1}\u0000`;
  const inline = (code) => `\u0000CODE${codes.push(code) - 1}\u0000`;

  let text = String(input).replace(/\r\n/g, '\n');

  // Fenced code is literal: hide it before any rewrite.
  text = protectFences(text, fence);

  // Install facts, before inline-code protection, because the map contains backticks.
  text = text
    .replace(/\{install\.apkFiles\.map\([\s\S]*?\)\)\}/g, apkLines)
    .replace(/\{install\.version\}/g, installFacts.version)
    .replace(/\{install\.fingerprint\}/g, installFacts.fingerprint);

  // HTML <pre> blocks become fenced code as well.
  text = text
    .replace(
      /<pre\b[^>]*>\s*<code\b[^>]*>([\s\S]*?)<\/code>\s*<\/pre>/g,
      (_, code) => fence(`\`\`\`\n${decodeEntities(code).trim()}\n\`\`\``),
    )
    .replace(
      /<pre\b[^>]*>([\s\S]*?)<\/pre>/g,
      (_, code) => fence(`\`\`\`\n${decodeEntities(code).trim()}\n\`\`\``),
    );

  // Inline code is literal too. Work line by line so a stray backtick cannot swallow a paragraph.
  text = text
    .split('\n')
    .map((line) => line.replace(/(`+)([^`]+?)\1(?!`)/g, (code) => inline(code)))
    .join('\n');

  text = text
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/^import\s+[\s\S]*?from\s+['"][^'"]+['"];?[ \t]*$/gm, '')
    .replace(/^import\s+['"][^'"]+['"];?[ \t]*$/gm, '')
    .replace(/^export\s+(?:const|let|var|default)\s+.*$/gm, '');

  // Components that carry meaning become Markdown first.
  text = text
    .replace(/<LinkCard\b([\s\S]*?)\/>/g, (_, attrs) => {
      const title = attrValue(attrs, 'title');
      const href = attrValue(attrs, 'href');
      if (!title || !href) return '';
      const description = attrValue(attrs, 'description');
      return `- [${title}](${href})${description ? `: ${description}` : ''}`;
    })
    .replace(/<img\b([^>]*)>/g, (_, attrs) => {
      const src = attrValue(attrs, 'src');
      const alt = attrValue(attrs, 'alt');
      return src ? `![${alt}](${src})` : '';
    })
    .replace(
      /<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/g,
      (_, level, content) => `${'#'.repeat(Number(level))} ${content.trim()}`,
    );

  // Inline HTML that has a Markdown equivalent.
  text = text
    .replace(/<summary\b[^>]*>/g, '### ')
    .replace(/<\/summary>/g, '\n')
    .replace(/<br\s*\/?>/g, '\n')
    .replace(/<\/?p\b[^>]*>/g, '\n')
    .replace(/<\/?(?:strong|b)\b[^>]*>/g, '**')
    .replace(/<\/?(?:em|i)\b[^>]*>/g, '_');

  // Any remaining HTML/JSX tag is a wrapper: drop it, keep its text.
  text = text.replace(/<\/?([A-Za-z][A-Za-z0-9-]*)(?:\s+(?:[^<>"']|"[^"]*"|'[^']*')*)?\/?>/g, '');

  text = stripJsxExpressions(text);

  // Restore literal code, inline first so fenced content is not scanned again.
  text = text.replace(/\u0000CODE(\d+)\u0000/g, (_, i) => codes[Number(i)]);
  text = text.replace(/\u0000FENCE(\d+)\u0000/g, (_, i) => fences[Number(i)]);

  return text
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Replace fenced code blocks with placeholders, one per block. */
function protectFences(text, fence) {
  const lines = text.split('\n');
  const out = [];
  let block = null;
  let marker = null;

  for (const line of lines) {
    const match = line.match(/^\s*(`{3,}|~{3,})/);
    if (block === null) {
      if (match) {
        block = [line];
        marker = match[1][0];
      } else {
        out.push(line);
      }
    } else {
      block.push(line);
      if (match && match[1][0] === marker) {
        out.push(fence(block.join('\n')));
        block = null;
        marker = null;
      }
    }
  }
  if (block !== null) out.push(fence(block.join('\n')));
  return out.join('\n');
}

function attrValue(attrs, name) {
  const match = attrs.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`));
  return match ? (match[1] ?? match[2]) : '';
}

function decodeEntities(text) {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

/**
 * Drop only brace groups that are clearly JSX expressions (`{install.version}`,
 * `{/* note *\/}`, `{a.label}`). Prose braces such as `{see below}` stay.
 */
function stripJsxExpressions(text) {
  let out = '';
  let i = 0;
  while (i < text.length) {
    if (text[i] !== '{' || text[i - 1] === '\\') {
      out += text[i];
      i += 1;
      continue;
    }
    const end = findClosingBrace(text, i);
    if (end === -1) {
      out += text[i];
      i += 1;
      continue;
    }
    const inner = text.slice(i + 1, end);
    if (looksLikeJsx(inner)) {
      i = end + 1;
    } else {
      out += text.slice(i, end + 1);
      i = end + 1;
    }
  }
  return out;
}

function findClosingBrace(text, start) {
  let depth = 0;
  let quote = null;
  for (let i = start; i < text.length; i += 1) {
    const char = text[i];
    if (quote) {
      if (char === '\\') i += 1;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'" || char === '`') quote = char;
    else if (char === '{') depth += 1;
    else if (char === '}' && (depth -= 1) === 0) return i;
  }
  return -1;
}

function looksLikeJsx(inner) {
  const s = inner.trim();
  if (!s) return false;
  if (/^\/\*[\s\S]*\*\/$/.test(s)) return true; // {/* comment */}
  if (/^\/\/[^\n]*$/.test(s)) return true;
  if (/^[`'"].*[`'"]$/s.test(s)) return true; // string or template literal
  // Identifier, member, index or call chain: install.version, a.kind, frontmatter.title.
  if (/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*|\[[^\]]*\]|\((?:[^()]|\([^()]*\))*\))*$/.test(s)) return true;
  return false;
}

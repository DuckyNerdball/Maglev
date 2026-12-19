/**
 * Bookmarks as a file: reads the Netscape bookmark HTML that Chrome, Firefox, Edge, Brave, Vivaldi, Opera, DuckDuckGo
 * and Safari export, and writes the same format back. Pure functions, no DOM: the file is scanned once, so work stays
 * linear in its size however broken it is. Folders are flattened (their names are ignored) and links keep file order.
 */
import { normalizeUrl, type Bookmark } from './bookmarks.ts';

/** One link read from a file. `addedAt` is milliseconds, or null when the file had no usable date. */
export interface FileLink {
  url: string;
  title: string;
  addedAt: number | null;
}

export type ParsedBookmarkFile =
  | { kind: 'links'; links: FileLink[]; skipped: number; truncated: boolean }
  | { kind: 'notBookmarks' };

/** Most links read from one file. Anything after it is ignored. */
export const FILE_LINK_LIMIT = 50000;
/** An <a> tag longer than this is skipped: Chrome and Firefox can embed a favicon as a data address, up to tens of KB. */
const TAG_MAX = 262144;
/** Real bookmarks fit well inside this; a longer address is junk, and every saved byte is rewritten on each bookmark change. */
const URL_MAX = 2048;
const TITLE_MAX = 400;

/** Control, bidi override and isolate characters: a title or address with these can mislead or break a row. */
const HIDDEN_CHARS = /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
/** An address with any whitespace, control or bidi character isn't a plain link. */
const BAD_URL_CHARS = /[\s\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/;

/** No prototype, so a name like `constructor` or `toString` is unknown like any other and never reaches Object.prototype. */
const BASIC: Record<string, string> = Object.assign(Object.create(null), { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" });

/** Latin-1 entities in code point order from 0xA0 (symbols), then from 0xC0 (letters). Bookmark tools write these. */
const LATIN1_SYMBOLS =
  'nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest'.split(' ');
const LATIN1_LETTERS =
  'Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml'.split(' ');

const chr = (cp: number) => String.fromCharCode(cp);
/** Names are case-sensitive here: Eacute and eacute are different letters. */
const NAMED: Record<string, string> = Object.assign(Object.create(null), BASIC, {
  mdash: chr(0x2014),
  ndash: chr(0x2013),
  hellip: chr(0x2026),
  lsquo: chr(0x2018),
  rsquo: chr(0x2019),
  ldquo: chr(0x201c),
  rdquo: chr(0x201d),
  bull: chr(0x2022),
  trade: chr(0x2122),
  euro: chr(0x20ac),
});
LATIN1_SYMBOLS.forEach((n, i) => (NAMED[n] = chr(0xa0 + i)));
LATIN1_LETTERS.forEach((n, i) => (NAMED[n] = chr(0xc0 + i)));
NAMED.nbsp = ' ';
NAMED.shy = '';

/**
 * Decodes the entities a bookmark file uses, in one pass so `&amp;lt;` stays `&lt;`. A name nobody knows (`&foo;`) becomes a
 * space when `unknown` is 'space' (titles), so no raw markup shows in a row; 'keep' leaves it as written (addresses).
 */
export function decodeEntities(s: string, unknown: 'space' | 'keep' = 'space'): string {
  if (s.indexOf('&') < 0) return s;
  return s.replace(/&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|[a-z][a-z0-9]{1,31});/gi, (m, body: string) => {
    if (body[0] === '#') {
      const cp = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (!Number.isFinite(cp) || cp <= 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) return '';
      return String.fromCodePoint(cp);
    }
    const v = NAMED[body] ?? BASIC[body.toLowerCase()];
    return v === undefined ? (unknown === 'space' ? ' ' : m) : v;
  });
}

const MIN_DATE_MS = Date.UTC(1990, 0, 1);

/**
 * ADD_DATE is seconds in Chrome, Firefox and Safari exports, but some tools write milliseconds or microseconds.
 * The size of the number tells which. A missing, zero or implausible date gives null.
 */
export function parseAddDate(raw: string | undefined, now: number): number | null {
  if (!raw || !/^\d{1,17}$/.test(raw)) return null;
  const n = Number(raw);
  if (!(n > 0)) return null;
  let ms: number;
  if (n >= 1e15) ms = n / 1000;
  else if (n >= 1e11) ms = n;
  else ms = n * 1000;
  return ms >= MIN_DATE_MS && ms <= now + 86400000 ? Math.floor(ms) : null;
}

/**
 * Reads one tag's attributes from `s` starting just after "<a". Returns the index after ">", -1 when the tag has no end
 * inside the limit, or `~i` (a value below -1) when an unclosed quote ended at index i, where scanning should resume.
 */
function readTag(s: string, from: number, attrs: Record<string, string>): number {
  const end = Math.min(s.length, from + TAG_MAX);
  let i = from;
  while (i < end) {
    const c = s.charCodeAt(i);
    if (c === 62) return i + 1; // >
    if (c <= 32 || c === 47) {
      i++;
      continue;
    }
    const nameStart = i;
    while (i < end) {
      const d = s.charCodeAt(i);
      if (d <= 32 || d === 61 || d === 62 || d === 47) break;
      i++;
    }
    const name = s.slice(nameStart, i).toLowerCase();
    while (i < end && s.charCodeAt(i) <= 32) i++;
    if (s.charCodeAt(i) !== 61) {
      if (i === nameStart) i++;
      continue;
    }
    i++;
    while (i < end && s.charCodeAt(i) <= 32) i++;
    const q = s[i];
    let value: string;
    if (q === '"' || q === "'") {
      // A quote that never closes must not swallow the next link: the value stops at a line break or "<", and the
      // caller resumes scanning there.
      let close = i + 1;
      while (close < end) {
        const d = s.charCodeAt(close);
        if (d === 34 || d === 39 ? s[close] === q : d === 10 || d === 13 || d === 60) break;
        close++;
      }
      if (close >= end) return -1;
      if (s[close] !== q) return ~close;
      value = s.slice(i + 1, close);
      i = close + 1;
    } else {
      const vs = i;
      while (i < end && s.charCodeAt(i) > 32 && s.charCodeAt(i) !== 62) i++;
      value = s.slice(vs, i);
    }
    if (name === 'href' || name === 'add_date') attrs[name] = value;
  }
  return -1;
}

/** Only these reach the list. javascript:, place:, file:, chrome:, data: and the like are skipped. */
const isWebUrl = (u: string) => /^https?:\/\//i.test(u);

/**
 * Reads links from bookmark HTML. A file that isn't one (no Netscape header and no <dt> with a link, such as JSON or
 * a web page) gives `notBookmarks`; a real one with nothing usable gives an empty list.
 */
export function parseBookmarkFile(html: string, now: number = Date.now()): ParsedBookmarkFile {
  const text = html.charCodeAt(0) === 0xfeff ? html.slice(1) : html;
  const head = text.slice(0, 4096).toLowerCase();
  const marked = head.includes('netscape-bookmark-file');
  const links: FileLink[] = [];
  let skipped = 0;
  let sawLink = false;
  let truncated = false;
  // Links, and the folder markers needed to skip Safari's Reading List (a pile of saved pages, not bookmarks).
  const re = /<(a\s|h3[\s>]|dl[\s>]|\/dl[\s>])/gi;
  let m: RegExpExecArray | null;
  let depth = 0;
  let skipDepth = -1;
  let readingListNext = false;
  while ((m = re.exec(text))) {
    const kind = m[1][0].toLowerCase();
    if (kind === 'h') {
      // The ">" is looked for inside a 512-character window only, so junk with no ">" can't make the scan quadratic.
      const win = text.slice(m.index, m.index + 512);
      const gt = win.indexOf('>');
      readingListNext = /\sid\s*=\s*["']?com\.apple\.readinglist/i.test(gt < 0 ? win : win.slice(0, gt));
      if (gt >= 0) re.lastIndex = m.index + gt + 1;
      continue;
    }
    if (kind === 'd') {
      depth++;
      if (readingListNext) skipDepth = depth;
      readingListNext = false;
      continue;
    }
    if (kind === '/') {
      if (depth === skipDepth) skipDepth = -1;
      if (depth > 0) depth--;
      continue;
    }
    const attrs: Record<string, string> = {};
    const tagEnd = readTag(text, m.index + 2, attrs);
    if (tagEnd < -1) {
      re.lastIndex = ~tagEnd;
      skipped++;
      continue;
    }
    if (tagEnd < 0) {
      // No end inside the limit: skip the whole stretch so repeated junk can't make the scan quadratic.
      re.lastIndex = Math.min(text.length, m.index + 2 + TAG_MAX);
      skipped++;
      continue;
    }
    re.lastIndex = tagEnd;
    sawLink = true;
    if (skipDepth >= 0) continue;
    const href = decodeEntities((attrs.href ?? '').trim(), 'keep');
    if (!href || href.length > URL_MAX || !isWebUrl(href) || BAD_URL_CHARS.test(href) || !normalizeUrl(href)) {
      skipped++;
      continue;
    }
    if (links.length >= FILE_LINK_LIMIT) {
      truncated = true;
      break;
    }
    const close = text.indexOf('<', tagEnd);
    const rawTitle = text.slice(tagEnd, close < 0 ? Math.min(text.length, tagEnd + TITLE_MAX * 4) : Math.min(close, tagEnd + TITLE_MAX * 4));
    const title = decodeEntities(rawTitle).replace(/\s+/g, ' ').replace(HIDDEN_CHARS, '').trim().slice(0, TITLE_MAX);
    links.push({ url: href, title, addedAt: parseAddDate(attrs.add_date, now) });
  }
  if (!marked && !(sawLink && /<dt[\s>]/i.test(text))) return { kind: 'notBookmarks' };
  return { kind: 'links', links, skipped, truncated };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/**
 * The whole list as Netscape bookmark HTML, in list order, flat, with ADD_DATE in seconds. Addresses are written exactly
 * as saved, like Chrome's export: the file is meant to be imported elsewhere, where a link stripped of its login or
 * query parameters would no longer open the page. (Backups scrub secrets because they are restored here, not read elsewhere.)
 */
export function bookmarksToHtml(list: readonly Bookmark[]): string {
  const rows = list.map((b) => {
    const secs = Math.floor(b.addedAt / 1000);
    const date = secs > 0 ? ` ADD_DATE="${secs}"` : '';
    return `    <DT><A HREF="${esc(b.url)}"${date}>${esc(b.title)}</A>`;
  });
  return [
    '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
    '<!-- This is an automatically generated file. It will be read and overwritten. DO NOT EDIT! -->',
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
    '<TITLE>Bookmarks</TITLE>',
    '<H1>Bookmarks</H1>',
    '<DL><p>',
    ...rows,
    '</DL><p>',
    '',
  ].join('\n');
}

const pad = (n: number) => String(n).padStart(2, '0');

/** maglev-bookmarks-YYYY-MM-DD.html, in the phone's local date. */
export function bookmarksFileName(now: number): string {
  const d = new Date(now);
  return `maglev-bookmarks-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.html`;
}

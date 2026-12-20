// Default filename helpers for browser downloads and streams. Pure TypeScript so plain Node tests can import it.

const URL_SCHEME = /^(?:https?|about|blob|data|file):/i;
const BARE_URL_WITH_PATH = /^[a-z0-9-]+(?:\.[a-z0-9-]+)+\/\S*$/i;

// Names a server or page uses when it has no real name. Anything else is the file's own name and is kept.
const PLACEHOLDER_STEMS = new Set(['download', 'file', 'untitled', 'index']);

// Titles that describe the page's state or are too generic to name a file. A bot-check page or a tab that has not
// finished loading reports these instead of its real title.
const JUNK_TITLE_START = /^(?:just a moment|attention required|checking your browser|one moment|please wait)/i;
const JUNK_TITLE_WORDS = new Set(['home', 'download', 'downloads', 'untitled', 'loading', 'redirecting']);

// Extensions that name the server script that made the page, not the file's type.
const SCRIPT_EXTS = new Set(['php', 'aspx', 'asp', 'jsp', 'cgi']);

const MIME_EXTS: Record<string, string> = {
  'application/pdf': '.pdf', 'application/zip': '.zip', 'application/x-7z-compressed': '.7z',
  'application/vnd.android.package-archive': '.apk', 'application/x-iso9660-image': '.iso',
  'video/mp4': '.mp4', 'video/webm': '.webm', 'video/x-matroska': '.mkv', 'audio/mpeg': '.mp3',
  'audio/mp4': '.m4a', 'audio/ogg': '.ogg', 'image/jpeg': '.jpg', 'image/png': '.png',
  'image/webp': '.webp', 'image/gif': '.gif', 'text/plain': '.txt', 'text/csv': '.csv',
  'video/mp2t': '.ts', 'video/quicktime': '.mov', 'video/x-flv': '.flv', 'video/3gpp': '.3gp',
  'audio/x-m4a': '.m4a', 'audio/aac': '.aac', 'audio/wav': '.wav', 'audio/x-wav': '.wav', 'audio/wave': '.wav',
  'audio/flac': '.flac', 'audio/x-flac': '.flac', 'audio/opus': '.opus', 'image/avif': '.avif',
};

/** The extension (with its dot) for a `Content-Type`, or '' when it is unknown or generic. */
function mimeExt(mime?: string | null): string {
  return MIME_EXTS[(mime ?? '').split(';')[0].trim().toLowerCase()] ?? '';
}

/**
 * Whether a download is a video playlist rather than a file: by the type the server sent, or by `.m3u8` / `.mpd` at the
 * end of the link's path. A playlist is saved through the stream sheet, since saved as a file it is only text.
 */
export function playlistKind(mime?: string | null, url?: string | null): 'hls' | 'dash' | null {
  const m = (mime ?? '').split(';')[0].trim().toLowerCase();
  if (m === 'application/dash+xml') return 'dash';
  if (m === 'application/vnd.apple.mpegurl' || m === 'application/x-mpegurl' || m === 'audio/mpegurl' || m === 'audio/x-mpegurl') return 'hls';
  const path = (url ?? '').split(/[?#]/)[0].toLowerCase();
  if (path.endsWith('.m3u8')) return 'hls';
  if (path.endsWith('.mpd')) return 'dash';
  return null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function stripUrlForCompare(url: string): string {
  return url
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .split(/[?#]/)[0]
    .replace(/\/+$/, '')
    .toLowerCase();
}

function hostOf(url?: string | null): string {
  const m = /^https?:\/\/([^/?#:]+)/i.exec((url ?? '').trim());
  return m ? m[1].toLowerCase().replace(/^www\./, '') : '';
}

/** True when both addresses name the same page, ignoring scheme, `www.`, query, fragment and a trailing slash. */
export function isSameUrl(a?: string | null, b?: string | null): boolean {
  const x = stripUrlForCompare(a ?? '');
  return x !== '' && x === stripUrlForCompare(b ?? '');
}

function splitExtension(name: string): { stem: string; ext: string } {
  const i = name.lastIndexOf('.');
  if (i <= 0 || name.length - i > 9 || /\s/.test(name.slice(i))) return { stem: name, ext: '' };
  return { stem: name.slice(0, i), ext: name.slice(i) };
}

/**
 * "Me at the zoo - YouTube" is "Me at the zoo": a tail after a dash or bar that is only the page's own site name is
 * cut, once. Any other tail ("Title - Season 2") stays, and so does a title that is nothing but the tail.
 */
export function stripSiteSuffix(title: string, pageUrl?: string | null): string {
  const m = /^(.+?)\s+[-–—|·]\s+([^-–—|·]+)$/.exec(title.trim());
  if (!m) return title;
  const labels = hostOf(pageUrl).split('.').slice(0, -1);
  const tail = m[2].trim().toLowerCase().replace(/\s+/g, '');
  return tail && labels.includes(tail) ? m[1].trim() : title;
}

function cleanFileSegment(raw: string): string {
  return raw
    // A site tail such as "Title | Site" reads as "Title - Site", not "Title _ Site".
    .replace(/\s+\|\s+/g, ' - ')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f\\/:*?"<>|]/g, '_')
    .replace(/[​-‏‪-‮⁠-⁤⁦-⁩﻿]/g, '')
    .replace(/ {2,}/g, ' ')
    .replace(/^[ .]+|[ .]+$/g, '');
}

/**
 * Returns a clean, filename-safe page title, or `''` if missing or just the raw URL that Android WebView emits
 * before a page finishes setting `<title>`.
 */
export function usablePageTitle(raw?: string | null, pageUrl?: string | null): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';
  if (URL_SCHEME.test(trimmed)) return '';
  if (pageUrl) {
    const cleanRaw = stripUrlForCompare(trimmed);
    const cleanUrl = stripUrlForCompare(pageUrl);
    if (cleanRaw && cleanUrl && cleanRaw === cleanUrl) return '';
  }
  if (!/\s/.test(trimmed) && BARE_URL_WITH_PATH.test(trimmed)) return '';
  if (!/[\p{L}\p{N}]/u.test(trimmed)) return '';
  if (JUNK_TITLE_START.test(trimmed)) return '';
  if (JUNK_TITLE_WORDS.has(trimmed.replace(/[\s.\u2026!]+$/, '').toLowerCase())) return '';
  const host = hostOf(pageUrl);
  if (host && [host, host.split('.').slice(0, -1).join('.')].includes(trimmed.toLowerCase().replace(/^www\./, ''))) return '';
  return cleanFileSegment(trimmed);
}

/**
 * True only when a filename is empty or clearly a placeholder: `download`, `file`, `untitled`, `index`, a UUID, a
 * long hash (20+ hex characters) or a tracking-pixel style `1x1` name. Dates, numbers and short codes are real names.
 */
export function isPlaceholderFileName(name?: string | null): boolean {
  const stem = splitExtension((name ?? '').trim()).stem.trim().toLowerCase();
  if (!stem) return true;
  return PLACEHOLDER_STEMS.has(stem) || UUID_RE.test(stem) || /^[0-9a-f]{20,}$/.test(stem) || /^\d+x\d+$/.test(stem);
}

/**
 * True when a filename's stem is one long number, such as a site's own id (`6647508`). Short numbers (`01`, `1080`) and
 * dates (`20240501`) say something about the file, so they don't count.
 */
function isNumericId(name: string): boolean {
  const stem = splitExtension(name.trim()).stem;
  return /^\d{5,}$/.test(stem) && !/^(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])$/.test(stem);
}

/**
 * Default display name for an HLS/DASH stream: the page title captured with the stream, then the current tab's
 * title only while that tab still shows the stream's page, then the stream's own title, then the manifest name.
 */
export function preferredStreamName(args: {
  pageTitle?: string | null;
  pageUrl?: string | null;
  itemPageTitle?: string | null;
  itemPageUrl?: string | null;
  probeTitle?: string | null;
  itemName?: string | null;
}): string {
  const fromItemPage = usablePageTitle(args.itemPageTitle, args.itemPageUrl);
  if (fromItemPage) return fromItemPage;
  if (isSameUrl(args.pageUrl, args.itemPageUrl)) {
    const fromPage = usablePageTitle(args.pageTitle, args.pageUrl);
    if (fromPage) return fromPage;
  }
  const fromProbe = usablePageTitle(args.probeTitle, args.itemPageUrl);
  if (fromProbe) return fromProbe;
  const rawItem = (args.itemName ?? '').trim().replace(/\.(?:m3u8|mpd)$/i, '');
  return cleanFileSegment(rawItem);
}

/**
 * The tray name for a found stream. A playlist's own name (`master.m3u8`) is kept. One found by its type has an
 * address that names nothing (`deeznuts.txt`, `v1.<token>`), so it is named after the page it plays on, or the
 * page's site when the title is unusable.
 */
export function foundStreamItemName(item: { stream?: string | null; name: string; pageTitle?: string | null; pageUrl?: string | null }): string {
  if (!item.stream || /\.(?:m3u8|mpd)$/i.test(item.name)) return item.name;
  return usablePageTitle(item.pageTitle, item.pageUrl) || hostOf(item.pageUrl) || item.name;
}

// A page title can be a whole sentence. File systems limit a name to 255 bytes, and a title in another script takes up
// to four bytes a character, so the stem is cut by bytes, leaving room for the extension and the " (n)" the engine adds.
const TITLE_STEM_MAX_BYTES = 200;

// Endings that are really two extensions. Splitting at the last dot would call `foo.tar.gz` a file named `foo.tar`, and
// swapping the stem would lose the volume number of `movie.part2.rar`.
const COMPOUND_EXT = /^(.+?)(\.tar\.(?:gz|bz2|xz|zst|lz|lz4)|\.part\d+\.rar|\.user\.js)$/i;

// Names that a server or player uses for whatever it serves, so they say nothing about the file.
const GENERIC_STEMS = new Set([
  'videoplayback', 'video', 'file', 'download', 'index', 'master', 'playlist', 'manifest', 'media', 'stream', 'chunk',
  'get', 'view', 'watch', 'untitled',
]);

function splitCompound(name: string): { stem: string; ext: string } {
  const m = COMPOUND_EXT.exec(name);
  return m ? { stem: m[1], ext: m[2] } : splitExtension(name);
}

/**
 * True when a server's file name says nothing about the file: empty, only digits, no letters at all, a generic word
 * such as `videoplayback` or `master`, or a long random token. Only these give way to the page's title. A name with
 * words in it, a version, a volume number or a release name is real and is kept.
 */
export function isMeaninglessFileName(name?: string | null): boolean {
  const stem = splitCompound((name ?? '').trim()).stem.trim();
  if (!stem) return true;
  if (isPlaceholderFileName(name)) return true;
  const lower = stem.toLowerCase();
  if (/^\d+$/.test(stem) || !/\p{L}/u.test(stem)) return true;
  if (GENERIC_STEMS.has(lower.replace(/[\s_-]*\(?\d*\)?$/, ''))) return true;
  if (/^[0-9a-f]{12,}$/.test(lower)) return true;
  // base64-like: one long run of letters and digits, mixed, with no word breaks
  return /^[A-Za-z0-9_-]{20,}$/.test(stem) && /\d/.test(stem) && /[A-Za-z]/.test(stem) && !/[_-]\w*[_-]/.test(stem);
}

/** The text cut to at most `max` UTF-8 bytes, never in the middle of a character. */
function cutToBytes(text: string, max: number): string {
  let bytes = 0;
  let out = '';
  for (const ch of text) {
    const n = ch.codePointAt(0)! < 0x80 ? 1 : ch.codePointAt(0)! < 0x800 ? 2 : ch.codePointAt(0)! < 0x10000 ? 3 : 4;
    if (bytes + n > max) break;
    bytes += n;
    out += ch;
  }
  return out;
}

/**
 * "Name found files after the page", for a file whose own name is meaningless: the page's title, cleaned of its site tail and cut to a safe length, with the
 * file's own extension (or the one its type gives). Empty when there is no usable title or no extension to give it, so
 * the caller keeps the server's name rather than save a file with no type.
 */
function titledFileName(args: { pageTitle?: string | null; pageUrl?: string | null; mime?: string | null }, rawName: string): string {
  const title = stripSiteSuffix(usablePageTitle(args.pageTitle, args.pageUrl), args.pageUrl);
  if (!title) return '';
  let ext = splitCompound(rawName).ext;
  if (/^\.\d+$/.test(ext) || SCRIPT_EXTS.has(ext.slice(1).toLowerCase())) ext = '';
  if (!ext) ext = mimeExt(args.mime);
  if (!ext) return '';
  let stem = title.toLowerCase().endsWith(ext.toLowerCase()) ? title.slice(0, -ext.length).trim() : title;
  stem = cutToBytes(stem, TITLE_STEM_MAX_BYTES).trim();
  return stem ? `${stem}${ext}` : '';
}

/**
 * Default filename for a direct browser file download. The file's own name is kept unless it is empty or a
 * placeholder and `pageTitle` (passed only when the file is the page's own resource) is usable. The title takes the
 * file's extension, or one from `mime` when the name has none. Script extensions (`.php`) and numeric ones (`.5`)
 * are not carried over.
 */
export function preferredFoundFileName(args: {
  pageTitle?: string | null;
  probeName?: string | null;
  itemName?: string | null;
  pageUrl?: string | null;
  mime?: string | null;
  /** The file is a video found playing on the page (its type may be missing or generic). */
  video?: boolean;
  /** "Name found files after the page" is on: a usable title names the file when its own name is meaningless. */
  titleFirst?: boolean;
}): string {
  const rawName = (args.probeName || args.itemName || '').trim();
  if (args.titleFirst && isMeaninglessFileName(rawName)) {
    const titled = titledFileName(args, rawName);
    if (titled) return titled;
  }
  // A video's address often ends in an id (`6647508.mp4`) that says nothing to the person; the page's title does.
  // Only this narrow case gives way: a number on any other file is still its real name.
  const isVideo = args.video === true || /^\s*video\//i.test(args.mime ?? '');
  const numericVideoName = isVideo && isNumericId(rawName) && usablePageTitle(args.pageTitle, args.pageUrl) !== '';
  if (rawName && !isPlaceholderFileName(rawName) && !numericVideoName) {
    if (splitExtension(rawName).ext) return rawName;
    // A bare name (a signed link has none of its own): the page's own name for it, else the type's extension.
    const item = (args.itemName ?? '').trim();
    if (item && item !== rawName && splitExtension(item).ext && !isPlaceholderFileName(item)) return item;
    // Servers send text/plain for files they don't know; a bare name keeps no extension then, so the engine reads the
    // finished file's first bytes for the real type instead.
    if (/^\s*text\//i.test(args.mime ?? '')) return rawName;
    return `${rawName}${mimeExt(args.mime)}`;
  }
  let title = usablePageTitle(args.pageTitle, args.pageUrl);
  if (!title) return rawName;
  let ext = splitExtension(rawName).ext;
  if (/^\.\d+$/.test(ext)) ext = '';
  if (SCRIPT_EXTS.has(ext.slice(1).toLowerCase())) ext = '';
  if (!ext) ext = mimeExt(args.mime);
  if (ext && title.toLowerCase().endsWith(ext.toLowerCase())) title = title.slice(0, -ext.length).trim();
  return title ? `${title}${ext}` : rawName;
}

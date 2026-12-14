/**
 * The year card: when it is offered, what it shows, and the choices the person made. Pure apart from the kv read and write,
 * so the lines can be tested without a screen. Nothing here ever holds a file name, title, page address or search word: a
 * figure is an amount, a site name the person chose to show, or a plain word. A figure with no data is left off the card,
 * never shown as zero or guessed.
 */
import { kvGet, kvSet } from '../prefs/kv.ts';
import { statsCopy as C } from '../../constants/copy.ts';
import { dayKey, dayNumber, dayOfDate, partsOf } from './time.ts';
import { longestStreakIn, rangeOf } from './insights.ts';
import { heatOf, topSites, type Slice } from './slice.ts';
import { fmtCount, fmtHour, sizeParts, speedParts, type Parts } from './format.ts';

export interface TicketOptions {
  /** Hours of video and music (videos and songs together). */
  media: boolean;
  /** Bytes uploaded back to torrents. */
  shared: boolean;
  /** Longest run of days with a finished download. */
  run: boolean;
  /** Fastest single download. */
  speed: boolean;
  /** Biggest single download. */
  biggest: boolean;
  /** The site with the most downloads. */
  site: boolean;
  /** Ads blocked by the browser. */
  ads: boolean;
}
export const TICKET_OPTION_KEYS = ['media', 'shared', 'run', 'speed', 'biggest', 'site', 'ads'] as const;
export const DEFAULT_TICKET_OPTIONS: TicketOptions = { media: true, shared: true, run: true, speed: true, biggest: false, site: false, ads: false };
/** v2: the card shows amounts (v1 held the ticket's count lines, which no longer exist). */
const KEY = 'maglev.stats.ticket.v2';

export function normalizeTicketOptions(raw: unknown): TicketOptions {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out = { ...DEFAULT_TICKET_OPTIONS };
  for (const k of TICKET_OPTION_KEYS) if (typeof o[k] === 'boolean') out[k] = o[k] as boolean;
  return out;
}
export function getTicketOptions(): TicketOptions {
  try {
    const raw = kvGet(KEY);
    return normalizeTicketOptions(raw ? JSON.parse(raw) : null);
  } catch {
    return { ...DEFAULT_TICKET_OPTIONS };
  }
}
export function setTicketOptions(o: TicketOptions): void {
  try {
    kvSet(KEY, JSON.stringify(normalizeTicketOptions(o)));
  } catch {
    // Kept for this session only.
  }
}

export interface TicketWindow {
  /** 1 December to 31 January, by the local date. */
  offered: boolean;
  /** The year the card is for. In February to November, the year whose card arrives next 1 December. */
  year: number;
}
/** December gives this year's card, January last year's; any other month is the teaser. */
export function ticketWindow(nowMs: number, tz?: number): TicketWindow {
  const p = partsOf(dayNumber(dayKey(nowMs, tz)));
  if (p.m === 11) return { offered: true, year: p.y };
  if (p.m === 0) return { offered: true, year: p.y - 1 };
  return { offered: false, year: p.y };
}

export const yearRange = (year: number) => rangeOf('year', dayOfDate(year, 5, 1));

/** A public IP address is stored but never printed on the card. */
export const isAddress = (host: string): boolean => /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':');

export interface CardFigure {
  key: keyof TicketOptions;
  /** The number, or a site name. */
  n: string;
  /** The unit after it, or '' (a count or a site name has none). */
  unit: string;
  label: string;
}

export interface TicketLines {
  year: string;
  kicker: string;
  /** Everything downloaded in the year, split for the big number and its smaller unit. */
  big: Parts;
  /** "1,284 downloads, mostly after dark." The night words only when the usual hour is a night hour. */
  story: string;
  /** The usual hour, formatted, or null with fewer than five finishes to go on. */
  hour: string | null;
  figures: CardFigure[];
}

/** Night train: the usual hour is from 21:00 to 04:59. */
export const isNightHour = (h: number): boolean => h >= 21 || h <= 4;

/** Video and music time: "312 h" from an hour up, "45 min" below it, null under a minute. */
function mediaParts(secs: number): Parts | null {
  if (!(secs >= 60)) return null;
  if (secs >= 3600) return { n: fmtCount(Math.floor(secs / 3600)), unit: 'h' };
  return { n: String(Math.floor(secs / 60)), unit: 'min' };
}

/** What the card shows for one year slice. The options decide which figures appear; one with no data hides itself. */
export function ticketLines(s: Slice, win: TicketWindow, opts: TicketOptions, nowMs: number, tz?: number): TicketLines {
  const sum = (k: 'downloaded' | 'uploaded' | 'finished' | 'blocked') => s.daily.reduce((a, d) => a + Number(d[k] ?? 0), 0);
  const finished = sum('finished');
  const heat = heatOf(s);
  const hourKnown = heat.ready && heat.peakHour != null;
  const night = hourKnown && isNightHour(heat.peakHour as number);
  const L = C.year.labels;
  const figures: CardFigure[] = [];
  const add = (key: keyof TicketOptions, p: Parts | null) => {
    if (opts[key] && p) figures.push({ key, n: p.n, unit: p.unit, label: L[key] });
  };
  const media = s.parts.media ?? {};
  add('media', mediaParts((media.video?.secs ?? 0) + (media.audio?.secs ?? 0)));
  const up = sum('uploaded');
  add('shared', up > 0 ? sizeParts(up) : null);
  const run = longestStreakIn(s.dailyAll, yearRange(win.year), dayNumber(dayKey(nowMs, tz)));
  add('run', run.days >= 2 ? { n: fmtCount(run.days), unit: 'days' } : null);
  add('speed', s.best.fastest ? speedParts(s.best.fastest.value) : null);
  add('biggest', s.best.biggest ? sizeParts(s.best.biggest.value) : null);
  const site = topSites(s, 'count', 50).find((x) => !isAddress(x.host));
  add('site', site ? { n: site.host, unit: '' } : null);
  const blocked = sum('blocked');
  add('ads', blocked > 0 ? { n: fmtCount(blocked), unit: '' } : null);
  return {
    year: String(win.year),
    kicker: C.year.kicker(String(win.year)),
    big: sizeParts(sum('downloaded')),
    story: C.year.story(fmtCount(finished), finished, night),
    hour: hourKnown ? fmtHour(heat.peakHour as number) : null,
    figures,
  };
}

/**
 * How the figures sit in rows: up to three in one row, four as two by two, five as three and two, six as two rows of three,
 * seven as three, two and two.
 */
export function figureRows<T>(figs: readonly T[]): T[][] {
  const n = figs.length;
  const sizes = n <= 3 ? [n] : n === 4 ? [2, 2] : n === 5 ? [3, 2] : n === 6 ? [3, 3] : [3, 2, 2];
  const out: T[][] = [];
  let i = 0;
  for (const k of sizes) {
    if (k > 0) out.push(figs.slice(i, i + k));
    i += k;
  }
  return out;
}

/** The file name the native side accepts. */
export const ticketFileName = (year: number): string => `maglev-${year}-ticket.png`;

/**
 * Reads a result name for the subtitle ask a torrent or link gets. Pure: no React, no IO.
 */
import { formatBytes } from '../constants/format.ts';
import { parseName, parseRelease, stripName } from './subtitles/parseName.ts';
import type { SubtitleAsk } from './subtitles/requests.ts';

// ---------------------------------------------------------------- names

const SEASON_TAIL = /[\s._-]+(?:s(\d{1,2})|season[\s._-]*(\d{1,2}))(?:[\s._-]+(?:complete|pack|full))?$/i;
const pad2 = (n: number) => String(n).padStart(2, '0');

/** What the user sees for a result name. `short` is the title alone. */
export function readName(name: string): { display: string; short: string } {
  const p = parseName(name);
  let title = p.title;
  let season = p.season;
  const tail = SEASON_TAIL.exec(title);
  if (tail && p.episode === undefined) {
    season = Number(tail[1] ?? tail[2]);
    title = title.slice(0, tail.index).trim();
  }
  if (!title) {
    const raw = stripName(name).replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim();
    return { display: raw || name, short: raw || name };
  }
  const parts = [title];
  if (p.year !== undefined) parts.push(`(${p.year})`);
  if (season !== undefined) parts.push(`S${pad2(season)}${p.episode !== undefined ? `E${pad2(p.episode)}` : ''}`);
  else if (p.absoluteEpisode !== undefined) parts.push(`- ${p.absoluteEpisode}`);
  return { display: parts.join(' '), short: title };
}

/** True when the name is a season with no episode (a pack). */
export function isSeasonPack(name: string): boolean {
  const p = parseName(name);
  if (p.episode !== undefined || p.season !== undefined) return false;
  return SEASON_TAIL.test(p.title);
}

/**
 * The ask handed to `askSubtitles`. `title` is the parsed name; a season pack adds its video count
 * when known ("Severance S01 · 10 episodes"). `detail` is "1080p · 2.1 GB" with unknown parts left out.
 */
export function buildAsk(i: { infoHash: string; name: string; sizeBytes?: number; videoCount?: number; key?: string }): SubtitleAsk {
  const { display } = readName(i.name);
  const pack = isSeasonPack(i.name);
  const title = pack && i.videoCount && i.videoCount > 1 ? `${display} · ${i.videoCount} episodes` : display;
  const resolution = parseRelease(i.name).resolution;
  const detail = [resolution, i.sizeBytes && i.sizeBytes > 0 ? formatBytes(i.sizeBytes) : null].filter(Boolean).join(' · ');
  return { key: i.key ?? `t:${i.infoHash.toLowerCase()}`, title, detail };
}

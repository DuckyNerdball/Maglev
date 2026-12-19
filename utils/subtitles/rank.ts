/**
 * Grouping and order of subtitle results. Pure.
 */
import { languageRank } from './languages.ts';
import { parseRelease, type ReleaseInfo } from './parseName.ts';
import type { SubtitleCandidate, SubtitleQuery } from './types.ts';

export type SubtitleGroup = 'fits' | 'probably' | 'maybe';

const GROUP_RANK: Record<SubtitleGroup, number> = {
  fits: 0,
  probably: 1,
  maybe: 2,
};
export interface RankedSubtitle {
  candidate: SubtitleCandidate;
  group: SubtitleGroup;
}

export interface RankOptions {
  /** The video's file name. */
  fileName: string;
  episodeConfidence: SubtitleQuery['episodeConfidence'];
  /** Language order: the user's pick, else the phone's language then English. */
  languages: readonly string[];
  hearingImpaired: 'both' | 'prefer' | 'avoid';
}

/** A release name with case and punctuation gone, so copies of one release compare equal. */
export const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');

function releaseMatchesParsed(video: ReleaseInfo, releaseName: string): boolean {
  if (!video.group || !video.source) return false;
  const r = parseRelease(releaseName);
  if (!r.group || !r.source) return false;
  if (video.group !== r.group || video.source !== r.source) return false;
  if (video.resolution && r.resolution && video.resolution !== r.resolution) return false;
  return true;
}

/**
 * True when the subtitle's release name is the same release as the video: same group and source, and the same
 * resolution when both say one. A release name that gives no group or no source can't be told apart, so it isn't.
 */
export function releasesMatch(fileName: string, releaseName: string): boolean {
  const v = parseRelease(fileName);
  if (!v.group || !v.source) return false;
  return releaseMatchesParsed(v, releaseName);
}

/** The group of one candidate. */
function groupOf(c: SubtitleCandidate, matchableVideo: ReleaseInfo | null): SubtitleGroup {
  if (c.matchedBy === 'hash') return 'fits';
  // Without a sure episode a matching release name proves nothing about which episode the subtitle is for.
  if (!matchableVideo) return 'maybe';
  return releaseMatchesParsed(matchableVideo, c.releaseName) ? 'probably' : 'maybe';
}

function hiRank(c: SubtitleCandidate, hearingImpaired: RankOptions['hearingImpaired']): number {
  if (hearingImpaired === 'both') return 0;
  if (hearingImpaired === 'prefer') return c.hearingImpaired ? 0 : 1;
  return c.hearingImpaired ? 1 : 0;
}

function dedupeKey(c: SubtitleCandidate): string {
  return [c.providerId, squash(c.releaseName), c.language, c.hearingImpaired ? 'hi' : ''].join('|');
}

/** Of two copies of the same release: a hash match wins, then more downloads, then the one seen first. */
function better(a: SubtitleCandidate, b: SubtitleCandidate): boolean {
  const ha = a.matchedBy === 'hash' ? 1 : 0;
  const hb = b.matchedBy === 'hash' ? 1 : 0;
  if (ha !== hb) return hb > ha;
  return (b.downloads ?? -1) > (a.downloads ?? -1);
}

interface ScoredRow {
  candidate: SubtitleCandidate;
  group: SubtitleGroup;
  groupRank: number;
  lang: number;
  hi: number;
  downloads: number;
  providerIndex: number;
  localIndex: number;
}

function compareScoredRows(a: ScoredRow, b: ScoredRow): number {
  return (
    a.groupRank - b.groupRank ||
    (a.lang === b.lang ? 0 : a.lang < b.lang ? -1 : 1) ||
    a.hi - b.hi ||
    b.downloads - a.downloads ||
    a.providerIndex - b.providerIndex ||
    a.localIndex - b.localIndex
  );
}

export interface CandidateRanker {
  add(providerIndex: number, candidates: readonly SubtitleCandidate[]): void;
  ranked(): RankedSubtitle[];
}

/**
 * Stateful ranker that hoists video release parsing, deduplicates and scores each kept candidate once, and caches
 * the sorted output until a subsequent `add` inserts or replaces a row.
 */
export function createCandidateRanker(o: RankOptions): CandidateRanker {
  const videoRelease = o.episodeConfidence === 'sure' ? parseRelease(o.fileName) : null;
  const matchableVideo = videoRelease && videoRelease.group && videoRelease.source ? videoRelease : null;
  const kept = new Map<string, ScoredRow>();
  let cached: RankedSubtitle[] = [];
  let dirty = false;

  const score = (c: SubtitleCandidate, providerIndex: number, localIndex: number): ScoredRow => {
    const group = groupOf(c, matchableVideo);
    return {
      candidate: c,
      group,
      groupRank: GROUP_RANK[group],
      lang: languageRank(c.language, o.languages),
      hi: hiRank(c, o.hearingImpaired),
      downloads: c.downloads ?? -1,
      providerIndex,
      localIndex,
    };
  };

  const replaceCandidate = (row: ScoredRow, c: SubtitleCandidate, providerIndex: number, localIndex: number) => {
    const group = groupOf(c, matchableVideo);
    row.candidate = c;
    row.group = group;
    row.groupRank = GROUP_RANK[group];
    row.downloads = c.downloads ?? -1;
    row.providerIndex = providerIndex;
    row.localIndex = localIndex;
  };

  return {
    add(providerIndex, candidates) {
      for (let localIndex = 0; localIndex < candidates.length; localIndex++) {
        const c = candidates[localIndex];
        const k = dedupeKey(c);
        const prev = kept.get(k);
        if (!prev) {
          kept.set(k, score(c, providerIndex, localIndex));
          dirty = true;
        } else {
          const posDiff = providerIndex - prev.providerIndex || localIndex - prev.localIndex;
          if (posDiff < 0) {
            // Incoming row appeared earlier in flat provider order than the previously seen row.
            if (better(c, prev.candidate)) {
              prev.providerIndex = providerIndex;
              prev.localIndex = localIndex;
            } else {
              replaceCandidate(prev, c, providerIndex, localIndex);
            }
            dirty = true;
          } else if (better(prev.candidate, c)) {
            replaceCandidate(prev, c, prev.providerIndex, prev.localIndex);
            dirty = true;
          }
        }
      }
    },
    ranked() {
      if (dirty) {
        const rows = Array.from(kept.values());
        rows.sort(compareScoredRows);
        cached = rows.map((r) => ({ candidate: r.candidate, group: r.group }));
        dirty = false;
      }
      return cached.slice();
    },
  };
}

/**
 * Drops duplicates (same provider and release name, once per language; a hearing-impaired copy is its own entry
 * so the user's preference can still choose), groups, and sorts: group, language order, hearing-impaired
 * preference, downloads (most first). Equal rows keep the order the sources gave them.
 */
export function rankCandidates(cands: readonly SubtitleCandidate[], o: RankOptions): RankedSubtitle[] {
  const ranker = createCandidateRanker(o);
  ranker.add(0, cands);
  return ranker.ranked();
}

/**
 * The row pre-selected in the sheet: the first one, only when it is in "Fits this file". Otherwise null, and
 * Download stays disabled until the user picks.
 */
export function defaultSelection(ranked: readonly RankedSubtitle[]): number | null {
  return ranked.length > 0 && ranked[0].group === 'fits' ? 0 : null;
}

/** Rows for one language tab (the candidate's language is exactly this one). */
export function forLanguage(ranked: readonly RankedSubtitle[], language: string): RankedSubtitle[] {
  return ranked.filter((r) => r.candidate.language === language);
}

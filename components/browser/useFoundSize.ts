import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import type { DownloadOptions, FoundItem, StreamProbe } from 'maglev-engine';
import { isVideoSiteUrl } from '../../utils/videoSites';
import { createSizeProber, fetchFileInfo, isProbeable, streamEstimate } from '../../utils/foundSize';
import { downloadHeaders } from './FoundDownload';
import { listedFound } from './foundFilter';

export interface FoundSize {
  /** Bytes, or null while unknown. */
  size: number | null;
  /** True when `size` comes from a stream manifest (bandwidth x duration). */
  estimate: boolean;
  /** The height of the quality the estimate is for. */
  height: number | null;
  /** The link answered with a web page: it only looks like a file by its address. */
  page?: boolean;
}

type ProbeStream = (url: string, options?: Pick<DownloadOptions, 'headers'>) => Promise<{ ok: boolean } & Partial<StreamProbe>>;

// One prober for the whole app: sizes are cached per address, three requests at a time.
const prober = createSizeProber();

const UNKNOWN: FoundSize = { size: null, estimate: false, height: null };

function sizeKey(item: Pick<FoundItem, 'stream' | 'url' | 'referer' | 'noReferer'>): string {
  return `${item.stream ? 's' : 'f'}:${item.url}\0${item.referer ?? ''}\0${item.noReferer ? 'n' : ''}`;
}

/**
 * The size of a found file. Rows ask only when they are on screen. The engine's own size wins; then a HEAD
 * (or ranged GET) for a direct file, or the stream probe for HLS and DASH. Unknown stays unknown.
 */
export function useFoundSize(item: FoundItem, userAgent: string, probeStream: ProbeStream): FoundSize {
  const own = item.size != null && item.size > 0 ? item.size : null;
  const key = sizeKey(item);
  const [found, setFound] = useState<FoundSize>(() => prober.peek<FoundSize>(key) ?? UNKNOWN);

  useEffect(() => {
    // A video site's page (the tray's own "this page's video" entry) is HTML, never the file: its size would be wrong.
    if (own != null || !isProbeable(item.url) || isVideoSiteUrl(item.url)) return;
    let live = true;
    void prober
      .run<FoundSize>(key, async () => {
        const headers = await downloadHeaders({ url: item.url, pageUrl: item.pageUrl, referer: item.referer, noReferer: item.noReferer, userAgent: item.userAgent || userAgent });
        if (item.stream) {
          const res = await probeStream(item.url, { headers });
          const est = res.ok ? streamEstimate(res.variants ?? []) : null;
          return est ? { size: est.bytes, estimate: true, height: est.height } : UNKNOWN;
        }
        // A plain fetch takes string headers only: the per-host cookie list is for the engine's stream requests.
        const { Cookies: _perHost, ...plain } = headers;
        const info = await fetchFileInfo(item.url, plain as Record<string, string>);
        return { size: info.size, estimate: false, height: null, page: info.page };
      })
      .then((v) => live && setFound(v ?? UNKNOWN));
    return () => {
      live = false;
    };
  }, [key, own, item.url, item.pageUrl, item.referer, item.noReferer, item.userAgent, item.stream, userAgent, probeStream]);

  return own != null ? { size: own, estimate: false, height: null } : found;
}

/**
 * Renders again when rows have looked up new sizes, so what is counted with knownSizeOf (Hide small files, the Files
 * count) follows the sizes the rows show. Returns a number that changes with each batch of answers.
 */
export function useKnownSizes(): number {
  return useSyncExternalStore(prober.subscribe, prober.version, prober.version);
}

/**
 * The Files count (what the list shows by default). Reads the answers through the store itself, so the screen draws
 * again only when the number changes, not each time a batch of sizes lands.
 */
export function useListedCount(items: readonly FoundItem[], hideSmall: boolean): number {
  const snap = useCallback(() => listedFound(items, hideSmall, knownSizeOf, knownPageOf).shown.length, [items, hideSmall]);
  return useSyncExternalStore(prober.subscribe, snap, snap);
}

/** What the rows have learned about the files so far: their sizes, and which links turned out to be web pages. */
export interface KnownFiles {
  sizeOf: (item: FoundItem) => number | null;
  pageOf: (item: FoundItem) => boolean;
}

let knownNow: { version: number; files: KnownFiles } = { version: -1, files: { sizeOf: (i) => knownSizeOf(i), pageOf: (i) => knownPageOf(i) } };

/** knownSizeOf and knownPageOf as functions that are new after each batch of answers, for useMemo lists that count by them. */
export function useKnownFiles(): KnownFiles {
  const version = useKnownSizes();
  if (knownNow.version !== version) knownNow = { version, files: { sizeOf: (i) => knownSizeOf(i), pageOf: (i) => knownPageOf(i) } };
  return knownNow.files;
}

/** True once a row's lookup found that the link answers with a web page, not a file. */
export function knownPageOf(item: FoundItem): boolean {
  if (item.stream) return false;
  return prober.peek<FoundSize>(sizeKey(item))?.page === true;
}

/** The size to count for a row right now: the engine's own, else an answer a row already probed. Null when unknown. */
export function knownSizeOf(item: FoundItem): number | null {
  if (item.size != null && item.size > 0) return item.size;
  const cached = prober.peek<FoundSize>(sizeKey(item));
  return cached?.size != null && cached.size > 0 ? cached.size : null;
}

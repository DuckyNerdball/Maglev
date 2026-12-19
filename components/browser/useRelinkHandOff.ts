import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import type { DownloadSnapshot } from 'maglev-engine';
import { useEngineTelemetry } from '../../context/EngineContext';
import { waitsForLink } from '../transfers/relink';
import type { RelinkTarget } from './FoundDownload';

interface HandOff {
  id: string;
  /** The open that started it. A second one for the same download is a new hand-off. */
  open: string;
  /** Change link paused this download: run it again when the hand-off ends without a new link. */
  resume: boolean;
  /** The tabs open when it started; the first new one is the tab the page opened in. */
  before: string[];
  tab: string | null;
}

/**
 * Headless telemetry subscriber mounted only while a relink hand-off is active, so BrowserScreen
 * does not subscribe to 1 Hz download ticks while browsing normally.
 */
export function RelinkDownloadsWatcher({
  id,
  downloadRef,
  onDownload,
}: {
  id: string;
  downloadRef: MutableRefObject<DownloadSnapshot | null>;
  onDownload: (download: DownloadSnapshot | null) => void;
}): null {
  const { downloads } = useEngineTelemetry();
  const download = downloads.find((d) => d.id === id) ?? null;
  downloadRef.current = download;
  useEffect(() => {
    onDownload(download);
  }, [id, download, onDownload]);
  return null;
}

/**
 * The browser's side of "Get a new link from the page" (`specs/link-downloads`). Each open of the browser says
 * whether it is a hand-off (`relink` is the download's id). It lives in this screen's memory only, so Android closing
 * Maglev ends it and the download stays as the engine has it.
 *
 * It ends when the link is used (`end(true)`), and without a link (`end(false)`) when the offer is cancelled, the
 * browser loses focus, the page's tab closes, or another open replaces it. Ending without a link puts back what
 * Change link paused: the download runs again, unless something else paused or moved it meanwhile. It also ends,
 * silently, as soon as the download no longer waits for a link (resumed, removed, finished).
 */
export function useRelinkHandOff(args: {
  open: string | undefined;
  relinkId: string | undefined;
  relinkResume: string | undefined;
  tabIds: string[];
  focused: boolean;
  resumeDownload: (id: string) => unknown;
}): {
  handOff: HandOff | null;
  target: RelinkTarget | null;
  end: (used: boolean) => void;
  downloadRef: MutableRefObject<DownloadSnapshot | null>;
  onDownload: (download: DownloadSnapshot | null) => void;
} {
  const { open, relinkId, relinkResume, tabIds, focused, resumeDownload } = args;
  const [handOff, setHandOff] = useState<HandOff | null>(null);
  const [download, setDownload] = useState<DownloadSnapshot | null>(null);
  const downloadRef = useRef<DownloadSnapshot | null>(null);
  const tabIdsRef = useRef(tabIds);
  tabIdsRef.current = tabIds;
  const handOffRef = useRef(handOff);
  handOffRef.current = handOff;

  const end = useCallback(
    (used: boolean) => {
      const h = handOffRef.current;
      if (!h) return;
      const d = downloadRef.current;
      handOffRef.current = null;
      downloadRef.current = null;
      setHandOff(null);
      setDownload(null);
      if (used || !h.resume) return;
      if (d && d.id === h.id && d.state === 'paused' && d.pausedBy === 'user') void resumeDownload(d.id);
    },
    [resumeDownload],
  );

  const onDownload = useCallback((d: DownloadSnapshot | null) => {
    downloadRef.current = d;
    const h = handOffRef.current;
    if (!h) return;
    if (!d || d.id !== h.id || !waitsForLink(d)) {
      handOffRef.current = null;
      downloadRef.current = null;
      setHandOff(null);
      setDownload(null);
      return;
    }
    setDownload((prev) =>
      prev &&
      prev.id === d.id &&
      prev.state === d.state &&
      prev.pausedBy === d.pausedBy &&
      prev.name === d.name &&
      prev.size === d.size &&
      prev.stream === d.stream
        ? prev
        : d,
    );
  }, []);

  useEffect(() => {
    if (typeof open !== 'string') return;
    // A new open ends the hand-off before it, without a link.
    end(false);
    if (typeof relinkId === 'string' && relinkId) {
      const next = { id: relinkId, open, resume: relinkResume === '1', before: tabIdsRef.current, tab: null };
      handOffRef.current = next;
      downloadRef.current = null;
      setHandOff(next);
      setDownload(null);
    }
    // Only a new open changes the hand-off; its params arrive with it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Learn the page's tab (the page opens in a new one), then end when that tab closes.
  const tabKey = tabIds.join(' ');
  useEffect(() => {
    const h = handOffRef.current;
    if (!h) return;
    if (h.tab == null) {
      const tab = tabIds.find((t) => !h.before.includes(t)) ?? null;
      if (tab) setHandOff({ ...h, tab });
      return;
    }
    if (!tabIds.includes(h.tab)) end(false);
    // tabKey stands for tabIds.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabKey, handOff?.tab, end]);

  // Leaving the browser for another screen ends it.
  const wasFocused = useRef(focused);
  useEffect(() => {
    if (wasFocused.current && !focused) end(false);
    wasFocused.current = focused;
  }, [focused, end]);

  // So does the screen going away.
  useEffect(() => () => end(false), [end]);

  const waiting = download != null && handOff != null && download.id === handOff.id && waitsForLink(download);
  const target = useMemo(() => (handOff && download && waiting ? { download, resume: handOff.resume } : null), [handOff, download, waiting]);
  return { handOff, target, end, downloadRef, onDownload };
}

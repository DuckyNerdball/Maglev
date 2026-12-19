import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, BackHandler, Linking, StyleSheet, Text, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { useFocusEffect, useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HeaderBar } from '../../components/HeaderBar';
import { FilterPills } from '../../components/FilterPills';
import { CARD_GAP, TransferCard } from '../../components/TransferCard';
import { DownloadCard } from '../../components/transfers/DownloadCard';
import { DebridCard } from '../../components/transfers/DebridCard';
import { useDebridActions } from '../../components/debrid/useDebridActions';
import { debridRemoveNote, type DebridRowActionKind } from '../../utils/debridCopy';
import { closeOpenSwipe } from '../../components/transfers/SwipeRow';
import { useDownloadActions } from '../../components/transfers/useDownloadActions';
import { FloatingActionButton } from '../../components/FloatingActionButton';
import { SpeedTelemetryHeader } from '../../components/SpeedTelemetryHeader';
import { BulkBar } from '../../components/transfers/BulkBar';
import { afterSheetCloses } from '../../components/browser/FloatingSheet';
import { SubtitleSheet } from '../../components/subtitles/SubtitleSheet';
import { useSubtitleAvailability } from '../../components/subtitles/useSubtitleEntry';
import { useSubtitleStateVersion } from '../../components/subtitles/useSubtitleStates';
import { cardIconModel, type SubtitleTarget } from '../../components/subtitles/flow';
import { recallTarget, stateFor } from '../../components/subtitles/stateStore';
import { RefreshTrain, renderRefreshScroll } from '../../components/transfers/RefreshTrain';
import { AddMenuSheet } from '../../components/add/AddMenuSheet';
import { ClearFinishedSheet } from '../../components/transfers/ClearFinishedSheet';
import { DeleteSheet } from '../../components/transfers/DeleteSheet';
import { playTorrentById } from '../../components/detail/playActions';
import { StopMaglevDialog } from '../../components/settings/StopMaglev';
import { TransfersMenuSheet } from '../../components/transfers/TransfersMenuSheet';
import { SortSheet } from '../../components/transfers/SortSheet';
import { TeachingEmptyState } from '../../components/transfers/TeachingEmptyState';
import { NotStartedHeader } from '../../components/transfers/NotStartedHeader';
import { groupNotStarted, isNotStarted, type NotStartedHeader as NotStartedItem } from '../../components/transfers/resumeRules';
import { FILTERS, TransferFilter, countByFilter, debridMatchesFilter, downloadMatchesFilter, finishedTransfers, isHeldByFiles, magnetHash, matchesFilter, mergeTransfers, sortTorrents, splitDebridChildren, type DebridRow, type TransferItem } from '../../components/transfers/model';
import { Button, EmptyBlock, IconButton, TextField } from '../../components/ui/index';
import { ProgressMotionContext, type ProgressMotion } from '../../components/ui/ProgressBar';
import { sameFields, steadyResolvingSecs } from '../../components/transfers/snapshots';
import { lowSpaceWarning, usableFreeOf, type LowSpaceWarning } from '../../components/transfers/lowSpace';
import { clockNow } from '../../components/transfers/messageBarModel';
import { guardReserveOf } from '../../components/transfers/freeSpace';
import { SPACE_RECHECK_MS } from '../../utils/useDownloadAdmission';
import { useForegroundPoll } from '../../utils/useForegroundPoll';
import { MessageBar, type Arrival } from '../../components/transfers/MessageBar';
import { useMessageBar } from '../../components/transfers/useMessageBar';
import { batchCanUndo, useVideoWork } from '../../components/transfers/useVideoWork';
import { WorkRows, filterRows, rowShown, useWorkRows } from '../../components/transfers/WorkRows';
import { TRAIN_MS } from '../../components/brand/BarTrain';
import { batchUndoWindowMs } from '../../utils/undoWindow';
import { BlockContextProvider, queueLimitOf, useActiveBlocks } from '../../utils/blocks/useActiveBlocks';
import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import { maglevEngine, openQuickShare, type DownloadSnapshot, type VideoQueue } from 'maglev-engine';
import { haptic } from '../../constants/haptics';
import { useEngineActions, useEngineState, useEngineTelemetry, type TransferTelemetry } from '../../context/EngineContext';
import { useSettings } from '../../context/SettingsContext';
import { useTheme } from '../../context/ThemeContext';
import { ThemeColors, spacing, type } from '../../constants/theme';
import { pickMainFile } from '../../utils/mainFile';
import { openWithHelp } from '../../utils/openFile';
import { takeNextShared } from '../../utils/shareQueue';
import type { DownloadAction } from '../../utils/downloadCopy';
import { BulkVerb, bulkSummary, selectionKey, splitSelection } from '../../utils/bulkSummary';
import { useSearchPrefs } from '../../utils/prefs/search';
import { TransferSort, loadTransferSort, saveTransferSort, useTransferNameLines } from '../../utils/prefs/transfers';
import { empty, messageBarCopy, notices, playCopy, transfersMenuCopy } from '../../constants/copy';
import { clipboardRoute, clipboardUsesCard } from '../../constants/clipboardCopy';
import { dismissClip, isDismissedClip } from '../../utils/prefs/clipboard';
import { isAddableLink } from '../../utils/addableLink';
import { openBrowser } from '../../utils/browser/openBrowser';

const Separator = () => <View style={{ height: CARD_GAP }} />;
type ListItem = TransferItem<TransferTelemetry> | NotStartedItem;
const keyOfItem = (item: ListItem) => item.key;
const typeOfItem = (item: ListItem) => item.kind;
/**
 * Off: the list is re-sorted by live values (speed, progress), and FlashList's default anchoring
 * would scroll to follow whichever card was on top. FlatList never did that; neither does this.
 */
const NO_ANCHOR = { disabled: true } as const;

/** Space under the last card. It clears the floating add button. */
const LIST_END = 96;

/** How often free space is read while Transfers is on screen. */
const FREE_SPACE_EVERY_MS = 30_000;
/** A free-space reading is dropped after this many failed reads in a row, or once it is this old with no good read. */
const FREE_SPACE_MAX_FAILS = 3;
const FREE_SPACE_STALE_MS = 60_000;
// While the low-space banner shows, read as often as the add screens do so it clears soon after room comes back.
const FREE_SPACE_BANNER_EVERY_MS = SPACE_RECHECK_MS;

/** The arrival's line, rail and train last as long as the train's run (one glide, then standing at the dock), then the bar folds. */
const ARRIVAL_HOLD_MS = TRAIN_MS;

/** How long a "went in" toast without Undo stays; one with Undo stays for exactly what is left of the batch's window. */
const ADDED_TOAST_MS = 4000;
/** Less than this left of the batch's Undo window and the toast offers no Undo. */
const UNDO_TOAST_MIN_MS = 1000;

/** How far down the list may be scrolled and still count as at its top: the rows for links being added sit there. */
const AT_TOP_DP = 48;

/**
 * Tells Kotlin whether Transfers is what the person sees, so the adding progress, "Added …" and "N saved" notices
 * never repeat what the screen already shows (handbook/designs/message-bar.md). [shows] is false under another
 * filter, a name filter or a list scrolled down, since the rows and toasts may then be out of sight. Kotlin also
 * checks its process is in front, so a missed "false" never hides one, and it never skips a Needs you notice.
 */
function useTransfersOnScreen(shows: boolean) {
  useEffect(() => {
    const say = (state: string | null | undefined) => void maglevEngine.setTransfersOnScreen(shows && state === 'active').catch(() => {});
    say(AppState.currentState);
    const sub = AppState.addEventListener('change', say);
    return () => {
      sub.remove();
      void maglevEngine.setTransfersOnScreen(false).catch(() => {});
    };
  }, [shows]);
}

/**
 * Whether the move from the old Problems channel was told, for this app run: the native side gives the note once per
 * install, and this keeps a remount from asking again.
 */
let needsYouNoteAsked = false;

/**
 * The value as it was when the screen lost focus. Tabs stay mounted, so without this every
 * telemetry tick re-ran the list's filtering and sorting behind other tabs.
 */
function useHeldWhileBlurred<T>(value: T, focused: boolean): T {
  const held = useRef(value);
  if (focused) held.current = value;
  return held.current;
}

/** The row as the card shows it: the looking-for-peers time moves in steps, not every second. */
function steadyRow<T extends { resolvingSecs?: number | null }>(t: T): T {
  if (t.resolvingSecs == null) return t;
  const secs = steadyResolvingSecs(t.resolvingSecs);
  return secs === t.resolvingSecs ? t : { ...t, resolvingSecs: secs };
}

async function openStorageSettings() {
  try {
    await Linking.sendIntent('android.settings.INTERNAL_STORAGE_SETTINGS');
  } catch {
    await Linking.openSettings();
  }
}

export default function TransfersScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  // With a large font, or a smaller one on a narrow phone, "Clear finished" no longer fits beside the count: the count
  // goes above and the button takes the whole width. Android stores 1.3 as 1.2999999, so the test leaves room below it.
  const { fontScale, width: windowW } = useWindowDimensions();
  const stackClearRow = fontScale >= 1.29 || (windowW < 360 && fontScale >= 1.15);
  const router = useRouter();
  const { settings } = useSettings();
  const [searchPrefs] = useSearchPrefs();
  const { telemetry: liveTelemetry, downloads: liveDownloads, debridJobs: liveJobs } = useEngineTelemetry();
  const { clipboardMagnet } = useEngineState();
  const {
    pauseTorrent,
    resumeTorrent,
    pauseAll,
    resumeAll,
    startQueued,
    resumeHeldNotice,
    deleteTorrent,
    removeTransfers,
    // The notice banner is drawn by the global toast host in the root layout; here we only raise notices.
    showNotice,
    clearClipboardMagnet,
    pauseDownload,
    resumeDownload,
    removeDownload,
    getFreeSpace,
    refreshTransfers,
  } = useEngineActions();
  // Starts the re-read at once; the train ends with it and never holds the list.
  const pullRefresh = useCallback(() => refreshTransfers(), [refreshTransfers]);
  const focused = useIsFocused();
  const downloadActions = useDownloadActions();
  const subtitleAvail = useSubtitleAvailability();
  const subtitleVersion = useSubtitleStateVersion();
  const [subtitleTarget, setSubtitleTarget] = useState<SubtitleTarget | null>(null);
  const onCardSubtitles = useCallback((ownerKey: string) => {
    const t = recallTarget(ownerKey);
    if (t) setSubtitleTarget(t);
  }, []);
  const onTorrentSubtitles = useCallback((id: string) => onCardSubtitles(`t:${id}`), [onCardSubtitles]);
  const onDownloadSubtitles = useCallback((id: string) => onCardSubtitles(`d:${id}`), [onCardSubtitles]);
  // The card icon needs the switch on and a source on, like every other entry point; the stored state does the rest.
  const subtitleIcon = useCallback(
    (ownerKey: string) => (subtitleAvail.master && subtitleAvail.sourcesOn > 0 ? cardIconModel(stateFor(ownerKey), Date.now()) : null),
    // The version changes when any subtitle state is written.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [subtitleAvail, subtitleVersion],
  );
  const telemetry = useHeldWhileBlurred(liveTelemetry, focused);
  const downloads = useHeldWhileBlurred(liveDownloads, focused);
  const jobs = useHeldWhileBlurred(liveJobs, focused);
  const debrid = useDebridActions();
  // A debrid job is one row: the link downloads it started are folded into it, and only the rest stay rows of their own.
  const { rows: debridRows, plain: plainDownloads } = useMemo(() => splitDebridChildren(jobs, downloads), [jobs, downloads]);
  // The debrid row whose Remove sheet is open (from a swipe or its Remove button).
  const [removeJobId, setRemoveJobId] = useState<string | null>(null);
  const removeRow = useMemo(() => debridRows.find((r) => r.job.id === removeJobId) ?? null, [debridRows, removeJobId]);

  const [sort, setSort] = useState<TransferSort>(loadTransferSort);
  const [filter, setFilter] = useState<TransferFilter>('all');
  // An optional `filter` route param (from assistant links) is applied once, then cleared.
  const { filter: filterParam } = useLocalSearchParams<{ filter?: string }>();
  useEffect(() => {
    if (typeof filterParam !== 'string' || !filterParam) return;
    const wanted = FILTERS.find((f) => f.id === filterParam);
    if (wanted) setFilter(wanted.id);
    router.setParams({ filter: undefined });
  }, [filterParam, router]);
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const sortRef = useRef<any>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<any>(null);
  const [stopOpen, setStopOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [clearOpen, setClearOpen] = useState(false);

  const all = telemetry.torrents;
  const hasDownloading = all.some((t) => t.state === 'DOWNLOADING') || downloads.some((d) => d.state === 'downloading');
  const cruising = focused && hasDownloading;
  // Link downloads obey the same filters and name filter as torrents, and share one sorted list with them.
  const shownDownloads = useMemo(() => {
    const q = query.trim().toLowerCase();
    return plainDownloads.filter((d) => downloadMatchesFilter(d, filter) && (!q || d.name.toLowerCase().includes(q)));
  }, [plainDownloads, filter, query]);
  const shownDebrid = useMemo(() => {
    const q = query.trim().toLowerCase();
    return debridRows.filter((r) => debridMatchesFilter(r, filter) && (!q || r.job.name.toLowerCase().includes(q)));
  }, [debridRows, filter, query]);
  // The card buttons run the same handlers as the download page. "Paste new link" opens the page.
  const onDownloadAction = useCallback((d: DownloadSnapshot, action: DownloadAction) => downloadActions.run(d, action), [downloadActions]);
  const selectionMode = selectedIds.size > 0;
  const finished = useMemo(() => finishedTransfers(all, plainDownloads, debridRows), [all, plainDownloads, debridRows]);
  const finishedCount = finished.torrents.length + finished.downloads.length + finished.debrid.length;

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = all.filter((t) => matchesFilter(t, filter) && (!q || t.name.toLowerCase().includes(q)));
    return sortTorrents(filtered, sort);
  }, [all, filter, query, sort]);

  const anyRunning = useMemo(
    () =>
      all.some((t) => t.state === 'DOWNLOADING' || t.state === 'SEEDING' || t.state === 'QUEUED') ||
      downloads.some((d) => d.state === 'downloading' || d.state === 'queued'),
    [all, downloads],
  );
  // Resume all leaves rows added with Add to queue alone, so they don't count: their header has Start all.
  const anyPaused = useMemo(
    () => all.some((t) => t.state === 'PAUSED' && !isNotStarted(t)) || downloads.some((d) => d.state === 'paused' && !isNotStarted(d)),
    [all, downloads],
  );
  // Changes only when the list crosses the line, so scrolling doesn't re-render the screen.
  const [atTop, setAtTop] = useState(true);
  const onListScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    setAtTop(e.nativeEvent.contentOffset.y <= AT_TOP_DP);
  }, []);
  useTransfersOnScreen(focused && filter === 'all' && !query.trim() && atTop);

  // Someone who had blocked the old Problems channel hears once where those notices went now, with the way to mute it.
  useEffect(() => {
    if (!focused || needsYouNoteAsked) return;
    needsYouNoteAsked = true;
    void maglevEngine.takeNeedsYouNote().then((tell) => {
      if (!tell) return;
      showNotice(
        {
          message: messageBarCopy.notices.needsYou,
          actionLabel: messageBarCopy.openSettings,
          onAction: () => void maglevEngine.openNotificationSettings('problems'),
        },
        8000,
      );
    });
  }, [focused, showNotice]);

  // A batch or playlist where everything went in gets one toast, never a box; seen adding on the bar, it gets the train.
  const [arrival, setArrival] = useState<Arrival | null>(null);
  const addingVisibleRef = useRef(false);
  // The toast's Undo goes through the same path as the bar's and the row's, so it says how it went.
  const undoRef = useRef<(id: string) => Promise<void>>(async () => {});
  const onAllAdded = useCallback(
    (q: VideoQueue, sawItAdding: boolean, endedInView: boolean, othersAdding: boolean) => {
      const now = Date.now();
      // The toast offers Undo for exactly what is left of the batch's window, and not at all when less than a second
      // is left: an Undo that ends before it can be tapped, or outlives the window, only ends in a refusal.
      const undoLeft = batchCanUndo(q, now) ? (q.createdAt as number) + batchUndoWindowMs() - now : 0;
      const canUndo = undoLeft >= UNDO_TOAST_MIN_MS;
      // One that ended out of sight with nothing left to undo was told by its notification (or by nobody asking):
      // a late toast for it would be news twice. One that ended between two reads while Transfers stayed in front
      // may have had its notice skipped for the screen, so the toast says it even though no read saw it adding.
      if (!sawItAdding && !canUndo && !endedInView) return;
      showNotice(
        canUndo
          ? {
              message: messageBarCopy.notices.added(q.total, !!q.batch),
              actionLabel: messageBarCopy.undo,
              onAction: () => void undoRef.current(q.id),
              expiresAt: now + undoLeft,
            }
          : { message: messageBarCopy.notices.added(q.total, !!q.batch) },
        canUndo ? undoLeft : ADDED_TOAST_MS,
      );
      // With Remove animations on the arrival still shows: the line with its check and the full rail, with no train.
      // Not while another batch is still adding: "All 8 links added" and a full rail would stand over its count.
      if (sawItAdding && !othersAdding && addingVisibleRef.current) setArrival({ id: Date.now(), label: messageBarCopy.arrived(q.total, !!q.batch) });
    },
    [showNotice],
  );
  // A swipe on the arrival's line ends it there: the train stops and the bar shows what else holds, or folds. It gives
  // no Undo of its own: the batch's "Added" toast already says it, and its Undo (of the batch) must keep its place.
  const dismissArrival = useCallback(() => setArrival(null), []);
  useEffect(() => {
    if (!arrival) return;
    const timer = setTimeout(() => setArrival(null), ARRIVAL_HOLD_MS);
    return () => clearTimeout(timer);
  }, [arrival]);
  const work = useVideoWork(onAllAdded);
  undoRef.current = work.undo;
  const allWorkRows = useWorkRows(work);
  const workRows = useMemo(() => filterRows(allWorkRows, filter, query), [allWorkRows, filter, query]);
  // The pills count the work rows too, so a failed shared video under Errors shows in that count and in All.
  const counts = useMemo(() => {
    const c = countByFilter(all, plainDownloads, debridRows);
    for (const f of FILTERS) c[f.id] += allWorkRows.filter((r) => rowShown(r.working, f.id, r.paused)).length;
    return c;
  }, [all, plainDownloads, debridRows, allWorkRows]);

  const nothingHere = all.length === 0 && downloads.length === 0 && debridRows.length === 0 && allWorkRows.length === 0;
  const noTransfers = all.length === 0 && downloads.length === 0 && debridRows.length === 0;

  // Why transfers are held: one list for the banner and every card's line.
  const activeBlocks = useActiveBlocks();
  const queueLimit = queueLimitOf(settings.bandwidth.maxActiveDownloads);
  const blockCtx = useMemo(() => ({ blocks: activeBlocks, queueLimit }), [activeBlocks, queueLimit]);
  const hasUnfinished = useMemo(
    () => all.some((t) => !t.finished) || downloads.some((d) => d.state !== 'finished') || debridRows.some((r) => r.job.phase !== 'done'),
    [all, downloads, debridRows],
  );
  const hasSeedEligible = useMemo(() => all.some((t) => t.finished || t.state === 'SEEDING' || t.state === 'COMPLETED'), [all]);

  // Low-space banner. Free space and what unfinished downloads still need are read at the same
  // moment, so the numbers agree with each other (and the text changes every 30 s, not every tick).
  // Read again when the unfinished set changes. Free space never read shows nothing; a failed read keeps the last one.
  const [lowSpace, setLowSpace] = useState<LowSpaceWarning | null>(null);
  const bannerShownRef = useRef(false);
  bannerShownRef.current = lowSpace !== null;
  // Link downloads count too: see pendingNeedOf for which states and sizes.
  const allRef = useRef(all);
  allRef.current = all;
  const downloadsRef = useRef(downloads);
  downloadsRef.current = downloads;
  // The last good free-space reading, kept across failed reads (see read below).
  const lastFree = useRef<{ free: number; reserve: number; at: number; fails: number } | null>(null);
  const unfinishedKey = useMemo(
    () =>
      [...all.filter((t) => !t.finished).map((t) => t.id), ...downloads.filter((d) => d.state !== 'finished').map((d) => `d:${d.id}`)].join(','),
    [all, downloads],
  );
  const unfinishedKeyRef = useRef(unfinishedKey);
  unfinishedKeyRef.current = unfinishedKey;

  useEffect(() => {
    if (!unfinishedKey) {
      lastFree.current = null;
      bannerShownRef.current = false;
      setLowSpace((cur) => (cur === null ? cur : null));
    }
  }, [unfinishedKey]);

  const readFreeSpace = useCallback(
    async (isAlive: () => boolean) => {
      /*
       * A read that failed, or gave no free space, works on with the last good reading: clearing the warning for one
       * read would make the storage item leave and come back, and with it the bar. The warning is still worked out
       * again from that reading and the downloads now, so a download that finished or was removed clears it (the
       * storage item can't be swiped away, so a stale one would stay). A reading is dropped after a few failed reads
       * in a row or once it is a minute old: then the warning goes, as free space is unknown.
       */
      const apply = (good: { free: number; reserve: number } | null) => {
        if (!isAlive() || !unfinishedKeyRef.current) return;
        const at = clockNow();
        const prev = lastFree.current;
        if (good) lastFree.current = { ...good, at, fails: 0 };
        else if (prev) {
          const fails = prev.fails + 1;
          lastFree.current = fails >= FREE_SPACE_MAX_FAILS || at - prev.at >= FREE_SPACE_STALE_MS ? null : { ...prev, fails };
        }
        const l = lastFree.current;
        const next = l ? lowSpaceWarning(l.free, allRef.current, downloadsRef.current, l.reserve) : null;
        bannerShownRef.current = next !== null;
        setLowSpace((cur) => {
          if (cur === next) return cur;
          if (cur && next && sameFields(cur, next)) return cur;
          return next;
        });
      };
      try {
        const res = await getFreeSpace();
        if (!isAlive() || !unfinishedKeyRef.current) return;
        if (!res.ok) return apply(null);
        const free = usableFreeOf(res);
        // The line named is the storage guard's own reserve, from the total of the volume the guard reads.
        apply(free === null ? null : { free, reserve: guardReserveOf(res) });
      } catch {
        apply(null);
      }
    },
    [getFreeSpace],
  );

  useForegroundPoll(readFreeSpace, {
    enabled: focused && unfinishedKey.length > 0,
    intervalMs: () => (bannerShownRef.current ? FREE_SPACE_BANNER_EVERY_MS : FREE_SPACE_EVERY_MS),
    resetKey: unfinishedKey,
  });

  const clipboardIsNew = useMemo(() => {
    if (!clipboardMagnet || isDismissedClip(clipboardMagnet)) return false;
    const hash = magnetHash(clipboardMagnet);
    return !(hash && all.some((t) => t.id.toLowerCase() === hash));
  }, [clipboardMagnet, all]);

  // Drop selections that no longer exist (deleted or removed elsewhere).
  useEffect(() => {
    if (selectedIds.size === 0) return;
    const live = new Set([...all.map((t) => selectionKey('t', t.id)), ...plainDownloads.map((d) => selectionKey('d', d.id)), ...debridRows.map((r) => selectionKey('b', r.job.id))]);
    const next = new Set([...selectedIds].filter((key) => live.has(key)));
    if (next.size !== selectedIds.size) setSelectedIds(next);
  }, [all, plainDownloads, debridRows, selectedIds]);

  // The tab bar stays mounted and visible during selection. The bulk bar sits above it (the screen
  // ends where the tab bar begins), so no hide/show happens under the finger while a tap lands.
  // Hiding it used to re-show the bar in the same frame as the Pause tap, and the follow-up touch
  // reached the Search tab.

  // Android Back leaves selection mode before anything else.
  useEffect(() => {
    if (!selectionMode) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setSelectedIds(new Set());
      return true;
    });
    return () => sub.remove();
  }, [selectionMode]);

  const exitSelection = useCallback(() => setSelectedIds(new Set()), []);
  // Selection keys carry the kind ("t:" torrent, "d:" link download) so the two id spaces never collide.
  const toggleSelected = useCallback((key: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);
  const startSelection = useCallback((id: string) => {
    haptic('select');
    setSelectedIds((prev) => (prev.has(selectionKey('t', id)) ? prev : new Set(prev).add(selectionKey('t', id))));
  }, []);
  const startDownloadSelection = useCallback((id: string) => {
    haptic('select');
    setSelectedIds((prev) => (prev.has(selectionKey('d', id)) ? prev : new Set(prev).add(selectionKey('d', id))));
  }, []);
  const startDebridSelection = useCallback((id: string) => {
    haptic('select');
    setSelectedIds((prev) => (prev.has(selectionKey('b', id)) ? prev : new Set(prev).add(selectionKey('b', id))));
  }, []);
  const selectableCount = visible.length + shownDownloads.length + shownDebrid.length;
  const selectAll = useCallback(() => {
    setSelectedIds((prev) =>
      prev.size === selectableCount
        ? new Set()
        : new Set([
            ...visible.map((t) => selectionKey('t', t.id)),
            ...shownDownloads.map((d) => selectionKey('d', d.id)),
            ...shownDebrid.map((r) => selectionKey('b', r.job.id)),
          ]),
    );
  }, [visible, shownDownloads, shownDebrid, selectableCount]);

  const onCardPress = useCallback(
    (id: string) => {
      if (selectionMode) toggleSelected(selectionKey('t', id));
      else router.push({ pathname: '/torrent/[id]', params: { id } });
    },
    [selectionMode, toggleSelected, router],
  );
  const onDownloadPress = useCallback(
    (id: string) => {
      if (selectionMode) toggleSelected(selectionKey('d', id));
      // A tap on a link-download card opens its page.
      else router.push({ pathname: '/download/[id]', params: { id } });
    },
    [selectionMode, toggleSelected, router],
  );
  const onDebridPress = useCallback(
    (id: string) => {
      if (selectionMode) toggleSelected(selectionKey('b', id));
      else debrid.openJob(id);
    },
    [selectionMode, toggleSelected, debrid],
  );
  const onDebridAction = useCallback(
    (row: DebridRow, kind: DebridRowActionKind) => {
      void debrid.run(row, kind);
    },
    [debrid],
  );
  const onResumeAnyway = useCallback(
    (id: string) => {
      void maglevEngine.resumeAnyway(id).then((res) => {
        if (!res.ok) showNotice({ message: res.debugMessage || notices.common.retryFailed });
        else if (res.held) resumeHeldNotice(res.forOthers);
      });
    },
    [showNotice, resumeHeldNotice],
  );
  // A finished card's Open: the main file when there is one clear choice, else the detail screen (several videos).
  const onOpenTorrent = useCallback(
    (id: string) => {
      const toDetail = () => router.push({ pathname: '/torrent/[id]', params: { id } });
      void maglevEngine
        .getDetail(id)
        .then((res) => {
          const main = res.ok ? pickMainFile(res.files).main : null;
          if (!main) return toDetail();
          return openWithHelp(() => maglevEngine.openFile(id, main.index), { showNotice, showFolder: () => maglevEngine.openFolder(id) }).then(() => undefined);
        })
        .catch(toDetail);
    },
    [router, showNotice],
  );
  // Play on a card: the file list is fetched, the largest video or audio file is picked, then it opens or streams.
  const playListRef = useRef(all);
  playListRef.current = all;
  const onPlay = useCallback(
    (id: string) => {
      const t = playListRef.current.find((x) => x.id === id);
      if (!t) return;
      void playTorrentById(id, t, () => resumeTorrent(id)).then((res) => {
        if (!res.ok) showNotice({ message: res.message || playCopy.failed });
        else if (res.resumed) showNotice({ message: playCopy.resumedToPlay });
      });
    },
    [resumeTorrent, showNotice],
  );
  const onPause = useCallback((id: string) => void pauseTorrent(id), [pauseTorrent]);
  const onResume = useCallback((id: string) => void resumeTorrent(id), [resumeTorrent]);
  // Swipe left and the Remove accessibility action: out of the list now, files kept, "Removed . Undo" for 5 seconds.
  const onSwipeRemove = useCallback((id: string) => removeTransfers([id], []), [removeTransfers]);
  const onSwipeRemoveDownload = useCallback((id: string) => removeTransfers([], [id]), [removeTransfers]);
  const onSwipeRemoveDebrid = useCallback((id: string) => {
    haptic('warn');
    setRemoveJobId(id);
  }, []);
  const swipeEnabled = settings.appearance.swipeActions;
  const showFileIcons = settings.appearance.showFileIcons;
  const [nameLines] = useTransferNameLines();
  // Clear the no_peers tag so the torrent looks for peers again.
  const onKeepTrying = useCallback(
    (id: string) => {
      void maglevEngine.setHealth(id, '').then((res) => {
        if (!res.ok) showNotice({ message: res.debugMessage || notices.common.retryFailed });
      });
    },
    [showNotice],
  );

  const changeSort = useCallback((next: TransferSort) => {
    setSort(next);
    saveTransferSort(next);
  }, []);

  const bulk = useCallback(
    async (
      verb: BulkVerb,
      torrentFn: (id: string) => Promise<boolean>,
      downloadFn: (id: string) => Promise<boolean>,
      skipTorrent?: (id: string) => boolean,
      debridFn?: (row: DebridRow) => Promise<boolean>,
    ) => {
      const { torrents: allTIds, downloads: dIds, debrid: bIds } = splitSelection(selectedIds);
      // Pause and resume reach only a job's files: a job with none still open (it waits on the service) is left out,
      // so it neither counts as done nor as failed.
      const touches = (r: DebridRow) => verb === 'Deleted' || r.children.some((d) => d.state !== 'finished');
      const bRows = debridFn ? debridRows.filter((r) => bIds.includes(r.job.id) && touches(r)) : [];
      const tIds = skipTorrent ? allTIds.filter((id) => !skipTorrent(id)) : allTIds;
      // Leave selection after the press has fully finished, never inside the onPress frame.
      setTimeout(exitSelection, 0);
      const results = await Promise.all([
        ...tIds.map((id) => torrentFn(id).catch(() => false)),
        ...dIds.map((id) => downloadFn(id).catch(() => false)),
        ...bRows.map((r) => debridFn!(r).catch(() => false)),
      ]);
      // One notice for the whole action. It replaces the per-row "Couldn't pause X" notices.
      const summary = bulkSummary(verb, results);
      if (summary) showNotice({ message: summary });
    },
    [selectedIds, exitSelection, showNotice, debridRows],
  );
  const selectedBytes = useMemo(
    () =>
      all.reduce((sum, t) => (selectedIds.has(selectionKey('t', t.id)) ? sum + (t.heldBytes ?? t.downloadedBytes) : sum), 0) +
      plainDownloads.reduce((sum, d) => (selectedIds.has(selectionKey('d', d.id)) ? sum + d.downloaded : sum), 0) +
      debridRows.reduce((sum, r) => (selectedIds.has(selectionKey('b', r.job.id)) ? sum + r.children.reduce((n, d) => n + d.downloaded, 0) : sum), 0),
    [all, plainDownloads, debridRows, selectedIds],
  );
  // Only downloads that failed before their first byte are known to have no file. Zero bytes on anything else may still be a preallocated or partial file.
  const selectedNoFiles = useMemo(() => {
    const { torrents, downloads, debrid } = splitSelection(selectedIds);
    if (torrents.length || debrid.length || !downloads.length) return false;
    return downloads.every((id) => {
      const d = plainDownloads.find((x) => x.id === id);
      return d != null && (d.state === 'error' || d.state === 'needs_link') && d.downloaded <= 0;
    });
  }, [selectedIds, plainDownloads]);
  // With exactly one card selected, the bar above Pause, Resume and Delete shows its whole name.
  const selectedName = useMemo(() => {
    if (selectedIds.size !== 1) return null;
    const { torrents: [tId], downloads: [dId], debrid: [bId] } = splitSelection(selectedIds);
    const name =
      tId !== undefined ? all.find((t) => t.id === tId)?.name : dId !== undefined ? plainDownloads.find((d) => d.id === dId)?.name : debridRows.find((r) => r.job.id === bId)?.job.name;
    return name || null;
  }, [selectedIds, all, plainDownloads, debridRows]);
  // The bar floats over the list and grows with that name, so the list's end clears whatever height it has.
  const [bulkBarHeight, setBulkBarHeight] = useState(0);
  const listContentStyle = useMemo(
    () => (selectionMode && bulkBarHeight + spacing.lg > LIST_END ? [styles.listContent, { paddingBottom: bulkBarHeight + spacing.lg }] : styles.listContent),
    [selectionMode, bulkBarHeight, styles.listContent],
  );
  const confirmDelete = useCallback(
    (deleteFiles: boolean) => {
      setDeleteOpen(false);
      if (deleteFiles) {
        void bulk('Deleted', (id) => deleteTorrent(id, true), (id) => removeDownload(id, true), undefined, (r) => debrid.remove(r, true));
      } else {
        // Keep files: rows leave now and the notice offers Undo for 5 seconds, torrents and links alike.
        // A debrid job can't be brought back (its copy comes off the service), so it goes at once with no Undo.
        const { torrents: tIds, downloads: dIds, debrid: bIds } = splitSelection(selectedIds);
        exitSelection();
        removeTransfers(tIds, dIds);
        void Promise.all(debridRows.filter((r) => bIds.includes(r.job.id)).map((r) => debrid.remove(r, false)));
      }
    },
    [bulk, deleteTorrent, removeTransfers, removeDownload, selectedIds, exitSelection, debrid, debridRows],
  );

  // Files shared together: when this screen is focused again (the add flow closed), open the next one.
  useFocusEffect(
    useCallback(() => {
      const next = takeNextShared();
      if (next) router.push({ pathname: '/add-torrent', params: { source: next } });
    }, [router]),
  );

  // + opens a menu of every way in (paste, type, file, Search, Browser), not the torrent screen directly.
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const addFabRef = useRef<any>(null);
  const goAdd = useCallback(() => router.push('/add-torrent'), [router]);
  const openCopied = useCallback((link: string) => {
    dismissClip(link);
    clearClipboardMagnet();
    // A plain file link opens the same quick share card as a share from another app: one tap to Download.
    if (clipboardUsesCard(link) && openQuickShare(link)) return;
    router.push(clipboardRoute(link));
  }, [clearClipboardMagnet, router]);
  const addClipboard = useCallback(() => {
    // Answered already: a second quick tap must not open the same link twice.
    if (clipboardMagnet && !isDismissedClip(clipboardMagnet)) openCopied(clipboardMagnet);
  }, [clipboardMagnet, openCopied]);
  // Paste link in the + menu reads the clipboard on the tap: the last foreground read misses a link copied inside
  // Maglev (its browser), and there is none at all while the offer to download copied links is off.
  const pasteLink = useCallback(async () => {
    let clip = '';
    try {
      clip = (await Clipboard.getStringAsync()).trim();
    } catch {
      // No clipboard access reads as empty.
    }
    if (isAddableLink(clip)) openCopied(clip);
    // The menu is its own window while it closes, so a notice raised now would show under it.
    else afterSheetCloses(() => showNotice({ message: clip ? notices.inline.clipboardNoLink : notices.inline.clipboardEmpty }));
  }, [openCopied, showNotice]);
  const dismissClipboard = useCallback(() => {
    if (clipboardMagnet) dismissClip(clipboardMagnet);
    clearClipboardMagnet();
  }, [clipboardMagnet, clearClipboardMagnet]);
  const onFreeSpace = useCallback(() => void openStorageSettings(), []);

  // Everything that holds and is not one download, folded into the one bar above the list.
  const bar = useMessageBar({
    work,
    blocks: activeBlocks,
    hasTransfers: !noTransfers,
    hasUnfinished,
    hasDownloading,
    hasSeedEligible,
    lowSpace,
    onFreeSpace,
    oneConnection: downloads.some((d) => d.state === 'downloading' && d.boostOff === true),
    clip: clipboardMagnet && clipboardIsNew && !selectionMode ? clipboardMagnet : null,
    onAddClip: addClipboard,
    onDismissClip: dismissClipboard,
    arriving: !!arrival,
  });
  addingVisibleRef.current = focused && bar.shown && bar.addingVisible;
  const listHeader = useMemo(() => (workRows.length ? <WorkRows rows={workRows} /> : null), [workRows]);

  const openFile = useCallback(async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['application/x-bittorrent', 'application/octet-stream', '*/*'],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.length) return;
      const asset = res.assets[0];
      if (!/\.torrent$/i.test(asset.name)) {
        showNotice({ message: notices.inline.notTorrentFile });
        return;
      }
      router.push({ pathname: '/add-torrent', params: { source: asset.uri } });
    } catch {
      showNotice({ message: notices.inline.openFileFailed });
    }
  }, [router, showNotice]);

  const toggleSearch = useCallback(() => {
    setSearchOpen((open) => {
      if (open) setQuery('');
      return !open;
    });
  }, []);

  const renderTorrent = useCallback(
    (item: TransferItem<TransferTelemetry> & { kind: 'torrent' }) => (
      <TransferCard
        torrent={steadyRow(item.torrent)}
        selectionMode={selectionMode}
        selected={selectedIds.has(selectionKey('t', item.torrent.id))}
        onPress={onCardPress}
        onLongPress={startSelection}
        onPause={onPause}
        onResume={onResume}
        onKeepTrying={onKeepTrying}
        onOpen={onOpenTorrent}
        onResumeAnyway={onResumeAnyway}
        onPlay={onPlay}
        onRemove={onSwipeRemove}
        swipeEnabled={swipeEnabled}
        subtitle={subtitleIcon(`t:${item.torrent.id}`)}
        onSubtitles={onTorrentSubtitles}
        showFileIcon={showFileIcons}
        nameLines={nameLines}
      />
    ),
    [selectionMode, selectedIds, onCardPress, startSelection, onPause, onResume, onKeepTrying, onOpenTorrent, onResumeAnyway, onPlay, onSwipeRemove, swipeEnabled, subtitleIcon, onTorrentSubtitles, showFileIcons, nameLines],
  );
  // One list: torrents and link downloads, ordered by the current sort.
  const rows = useMemo(() => mergeTransfers(visible, shownDownloads, sort, shownDebrid), [visible, shownDownloads, sort, shownDebrid]);
  // Rows added with "Add to queue" and never started sit first under their own header; the rest keep the sort order.
  const notStartedRef = useRef<NotStartedItem | null>(null);
  const items = useMemo(() => {
    const next = groupNotStarted(rows, notStartedRef.current);
    notStartedRef.current = next[0]?.kind === 'notStarted' ? (next[0] as NotStartedItem) : null;
    return next;
  }, [rows]);
  // The ref stops a second tap in the same frame; the state turns the button off.
  const startingAllRef = useRef(false);
  const [startingAll, setStartingAll] = useState(false);
  const startAll = useCallback(() => {
    const group = notStartedRef.current;
    if (!group || startingAllRef.current) return;
    startingAllRef.current = true;
    setStartingAll(true);
    void startQueued(group.rows).finally(() => {
      startingAllRef.current = false;
      setStartingAll(false);
    });
  }, [startQueued]);
  // Select… from the menu starts a selection on the top row, because selection mode here means "at least one row
  // chosen" and the bulk bar needs a row to act on; the person taps more rows or Select all from there.
  const selectFirstRow = useCallback(() => {
    const first = rows[0];
    if (!first) return;
    if (first.kind === 'torrent') startSelection(first.torrent.id);
    else if (first.kind === 'download') startDownloadSelection(first.download.id);
    else startDebridSelection(first.row.job.id);
  }, [rows, startSelection, startDownloadSelection, startDebridSelection]);
  // The folder new downloads go to, in the system file manager. A phone with no file manager gets a notice, not silence.
  const openDownloadFolder = useCallback(() => {
    void maglevEngine
      .openDefaultFolder()
      .then((res) => {
        if (!res.ok) showNotice({ message: transfersMenuCopy.openFolderFailed });
      })
      .catch(() => showNotice({ message: transfersMenuCopy.openFolderFailed }));
  }, [showNotice]);
  const renderItem = useCallback(
    ({ item }: { item: ListItem }) =>
      item.kind === 'notStarted' ? (
        <NotStartedHeader count={item.rows.length} canStart={!selectionMode} busy={startingAll} onStartAll={startAll} />
      ) : item.kind === 'torrent' ? (
        renderTorrent(item)
      ) : item.kind === 'debrid' ? (
        <DebridCard
          row={item.row}
          onPress={onDebridPress}
          onAction={onDebridAction}
          selectionMode={selectionMode}
          selected={selectedIds.has(selectionKey('b', item.row.job.id))}
          onLongPress={startDebridSelection}
          onRemove={onSwipeRemoveDebrid}
          swipeEnabled={swipeEnabled}
          showFileIcon={showFileIcons}
          nameLines={nameLines}
        />
      ) : (
        <DownloadCard
          download={item.download}
          onPress={onDownloadPress}
          onAction={onDownloadAction}
          selectionMode={selectionMode}
          selected={selectedIds.has(selectionKey('d', item.download.id))}
          onLongPress={startDownloadSelection}
          onRemove={onSwipeRemoveDownload}
          swipeEnabled={swipeEnabled}
          subtitle={subtitleIcon(`d:${item.download.id}`)}
          onSubtitles={onDownloadSubtitles}
          showFileIcon={showFileIcons}
          nameLines={nameLines}
        />
      ),
    // A new nameLines re-renders the list, so FlashList measures the new card heights in the same pass.
    [renderTorrent, startingAll, startAll, onDownloadPress, onDownloadAction, onDebridPress, onDebridAction, startDebridSelection, onSwipeRemoveDebrid, selectionMode, selectedIds, startDownloadSelection, onSwipeRemoveDownload, swipeEnabled, subtitleIcon, onDownloadSubtitles, showFileIcons, nameLines],
  );
  const progressMotion = useMemo<ProgressMotion>(() => ({ active: focused, sweeps: null }), [focused]);

  const filtering = filter !== 'all' || query.trim().length > 0;
  const filterLabel = FILTERS.find((f) => f.id === filter)?.label ?? '';
  const emptyFilter = query.trim() ? empty.transfers.noMatch : empty.transfers.noneInFilter(filterLabel);

  return (
    <BlockContextProvider value={blockCtx}>
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <HeaderBar
        cruising={cruising}
        selection={
          selectionMode
            ? {
                count: selectedIds.size,
                allSelected: selectedIds.size === selectableCount,
                onClose: exitSelection,
                onSelectAll: selectAll,
              }
            : undefined
        }
        actions={
          <>
            <IconButton icon="sort" accessibilityLabel="Sort transfers" pressableRef={sortRef} onPress={() => setSortOpen(true)} />
            <IconButton
              icon="search"
              accessibilityLabel={searchOpen ? 'Close filter' : 'Filter transfers by name'}
              selected={searchOpen}
              color={searchOpen ? colors.accentText : undefined}
              onPress={toggleSearch}
            />
            <IconButton icon="more" accessibilityLabel="More options" pressableRef={moreRef} onPress={() => setMoreOpen(true)} />
          </>
        }
      />

      {searchOpen && !selectionMode ? (
        <View style={styles.searchWrap}>
          <TextField
            leadingIcon="search"
            clearable
            clearLabel="Clear filter text"
            size="lg"
            mono
            placeholder="Filter by name"
            value={query}
            onChangeText={setQuery}
            autoFocus
            returnKeyType="search"
            accessibilityLabel="Filter transfers by name"
          />
        </View>
      ) : null}

      <MessageBar shown={bar.shown} items={bar.items} lead={bar.lead} rail={bar.rail} arrival={arrival} onDismiss={bar.dismiss} onDismissArrival={dismissArrival} />

      {/* Off by default (Settings → Appearance → Speed totals); Pause all / Resume all also live in the notification. */}
      {settings.appearance.showSpeedTotals && !noTransfers ? (
        <SpeedTelemetryHeader
          downloadBytes={telemetry.totalDownloadSpeedBytes}
          uploadBytes={telemetry.totalUploadSpeedBytes}
          canPause={anyRunning && !selectionMode}
          canResume={!anyRunning && anyPaused && !selectionMode}
          onPauseAll={() => void pauseAll()}
          onResumeAll={() => void resumeAll()}
        />
      ) : null}

      {nothingHere ? (
        <TeachingEmptyState onAdd={goAdd} onOpenFile={openFile} onSearch={() => router.navigate('/search')} onBrowse={() => openBrowser(router)} searchSources={searchPrefs.enabled.length} />
      ) : (
        <ProgressMotionContext.Provider value={progressMotion}>
          <FilterPills value={filter} counts={counts} onChange={setFilter} />
          {filter === 'done' && finishedCount > 0 && !selectionMode ? (
            <View style={[styles.clearRow, stackClearRow && styles.clearRowStacked]}>
              <Text style={styles.clearCount}>{transfersMenuCopy.finishedCount(finishedCount)}</Text>
              <Button label="Clear finished" icon="trash" variant="secondary" fullWidth={stackClearRow} onPress={() => setClearOpen(true)} />
            </View>
          ) : null}
          {visible.length === 0 && shownDownloads.length === 0 && shownDebrid.length === 0 && workRows.length === 0 ? (
            <View style={styles.noMatch}>
              <EmptyBlock
                icon="filter"
                title={emptyFilter.title}
                body={emptyFilter.body}
                primary={
                  filtering
                    ? {
                        label: 'Clear filters',
                        onPress: () => {
                          setFilter('all');
                          setQuery('');
                        },
                      }
                    : undefined
                }
              />
            </View>
          ) : (
            <RefreshTrain onRefresh={pullRefresh}>
            <FlashList
              data={items}
              keyExtractor={keyOfItem}
              getItemType={typeOfItem}
              renderItem={renderItem}
              extraData={selectedIds}
              onScrollBeginDrag={closeOpenSwipe}
              // The pull is the train's own gesture (no platform spinner); this scroll view lets it start at the top.
              renderScrollComponent={renderRefreshScroll}
              onScroll={onListScroll}
              scrollEventThrottle={100}
              ItemSeparatorComponent={Separator}
              ListHeaderComponent={listHeader}
              contentContainerStyle={listContentStyle}
              maintainVisibleContentPosition={NO_ANCHOR}
              showsVerticalScrollIndicator={false}
            />
            </RefreshTrain>
          )}
        </ProgressMotionContext.Provider>
      )}

      {selectionMode ? (
        <BulkBar
          disabled={false}
          name={selectedName}
          onHeight={setBulkBarHeight}
          onPause={() => void bulk('Paused', pauseTorrent, pauseDownload, undefined, (r) => debrid.setPaused(r, true))}
          onResume={() =>
            // A torrent held by a file health tag needs Recheck, so Resume skips it.
            void bulk('Resumed', resumeTorrent, resumeDownload, (id) => {
              const t = all.find((x) => x.id === id);
              return !!t && isHeldByFiles(t);
            }, (r) => debrid.setPaused(r, false))
          }
          onDelete={() => {
            haptic('warn');
            setDeleteOpen(true);
          }}
        />
      ) : (
        <>
          <FloatingActionButton buttonRef={addFabRef} onPress={() => setAddMenuOpen(true)} />
          <AddMenuSheet
            visible={addMenuOpen}
            returnFocusRef={addFabRef}
            onClose={() => setAddMenuOpen(false)}
            clipboard={clipboardMagnet ?? undefined}
            onPaste={() => void pasteLink()}
            onType={goAdd}
            onAddMultiple={() => router.push({ pathname: '/add-torrent', params: { multiple: '1' } })}
            onOpenFile={() => void openFile()}
            onSearch={() => router.navigate('/search')}
            onBrowse={() => openBrowser(router)}
          />
        </>
      )}

      <SubtitleSheet target={subtitleTarget} onClose={() => setSubtitleTarget(null)} />
      <ClearFinishedSheet
        visible={clearOpen}
        count={finishedCount}
        onClose={() => setClearOpen(false)}
        onConfirm={() => {
          setClearOpen(false);
          removeTransfers(finished.torrents, finished.downloads);
          void debrid.clearFinished(debridRows.filter((r) => finished.debrid.includes(r.job.id)));
        }}
      />
      <TransfersMenuSheet
        visible={moreOpen}
        onClose={() => setMoreOpen(false)}
        returnFocusRef={moreRef}
        canPause={anyRunning}
        canResume={anyPaused}
        canSelect={items.length > 0}
        finishedCount={finishedCount}
        hiddenMessages={bar.hiddenCount}
        onShowHidden={bar.showHidden}
        onPauseAll={() => void pauseAll()}
        onResumeAll={() => void resumeAll()}
        onSelect={selectFirstRow}
        onClearFinished={() => setClearOpen(true)}
        onOpenFolder={openDownloadFolder}
        onStop={() => setStopOpen(true)}
      />
      <StopMaglevDialog visible={stopOpen} onClose={() => setStopOpen(false)} />
      <SortSheet
        visible={sortOpen}
        sort={sort}
        onChange={changeSort}
        onClose={() => setSortOpen(false)}
        returnFocusRef={sortRef}
        finishedCount={finishedCount}
        onClearFinished={() => {
          setSortOpen(false);
          setClearOpen(true);
        }}
      />
      <DeleteSheet visible={deleteOpen} count={selectedIds.size} bytes={selectedBytes} noFiles={selectedNoFiles} onClose={() => setDeleteOpen(false)} onConfirm={confirmDelete} />
      <DeleteSheet
        visible={!!removeRow}
        count={1}
        bytes={removeRow ? removeRow.children.reduce((n, d) => n + d.downloaded, 0) : 0}
        note={removeRow ? debridRemoveNote(removeRow.job) : null}
        onClose={() => setRemoveJobId(null)}
        onConfirm={(deleteFiles) => {
          const row = removeRow;
          setRemoveJobId(null);
          if (row) void debrid.remove(row, deleteFiles);
        }}
      />
    </View>
    </BlockContextProvider>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: c.bg },
    clearRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
    clearRowStacked: { flexDirection: 'column', alignItems: 'stretch', justifyContent: 'flex-start', gap: spacing.sm },
    clearCount: { ...type.body, flexShrink: 1, fontSize: type.size.md, color: c.textMuted },
    searchWrap: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
    noMatch: { flex: 1, justifyContent: 'center' },
    listContent: { paddingTop: spacing.xs, paddingBottom: LIST_END },
  });

export { ErrorBoundary } from '../../components/ErrorScreen';

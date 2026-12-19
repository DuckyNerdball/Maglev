import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Linking } from 'react-native';
import { useRouter } from 'expo-router';
import { maglevEngine, type ActiveBlock } from 'maglev-engine';
import { PLAYLIST_COPY as C, linkBatchCopy as BC, messageBarCopy as copy, networkCopy, signInCopy, workRowCopy } from '../../constants/copy';
import { clipboardCopy, clipboardLabel } from '../../constants/clipboardCopy';
import { useEngineActions } from '../../context/EngineContext';
import { useSettings } from '../../context/SettingsContext';
import { mergeNetworkBlocks, reasonForBlock, visibleBlocks } from '../../utils/blocks/reasons';
import { useMinuteTick } from '../../utils/blocks/useMinuteTick';
import { boostStripModel } from '../../utils/boost';
import type { LowSpaceWarning } from './lowSpace';
import {
  NOTHING_HIDDEN,
  NO_LEAD,
  addingKey,
  barShown,
  clockNow,
  dismissAll,
  forgetIn,
  getDismissed,
  hideable,
  nextDismissed,
  nextLead,
  setDismissed,
  settleItems,
  subscribeDismissed,
  undoDismiss,
  type LeadState,
  type MessageAction,
  type MessageItem,
  type SettleState,
} from './messageBarModel';
import { useBoostStatus } from './useBoostStatus';
import { UNDO_BASE_MS } from '../../utils/undoWindow';
import { batchCanUndo, batchDone, queueLive, type VideoWork } from './useVideoWork';

/** Renders again at [at] (a clockNow() time), or never when it is null, so the settle and lead waits end on time. */
function useWakeAt(at: number | null): void {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (at === null) return;
    const timer = setTimeout(() => setTick((n) => n + 1), Math.max(0, at - clockNow()) + 20);
    return () => clearTimeout(timer);
  }, [at]);
}

/** The same array as last time when its items are the same objects, so what reads it doesn't run again for nothing. */
function useStable(items: MessageItem[]): MessageItem[] {
  const last = useRef(items);
  if (last.current.length !== items.length || last.current.some((it, i) => it !== items[i])) last.current = items;
  return last.current;
}

/**
 * The settle layer between the poll and the bar: each item waits its kind's show time before it reaches the bar and
 * stays its linger time after it goes (settleItems). Worked out on each render from the time now, so a render for
 * another reason never shows something early or late; a timer renders again when the next wait ends.
 */
function useSettledItems(raw: readonly MessageItem[]): MessageItem[] {
  const state = useRef<SettleState>({});
  const res = settleItems(state.current, raw, clockNow());
  state.current = res.state;
  useWakeAt(res.wakeAt);
  return useStable(res.items);
}

/** The item that leads the folded bar (nextLead): a new first item takes over only once it has held a moment. */
function useLead(items: readonly MessageItem[]): MessageItem | null {
  const state = useRef<LeadState>(NO_LEAD);
  const res = nextLead(state.current, items, clockNow());
  state.current = res.state;
  useWakeAt(res.wakeAt);
  return items.find((i) => i.key === res.state.key) ?? null;
}

export interface MessageBarInputs {
  /** Batches and playlists: each one adding is an item with Stop adding, Undo and Show details. */
  work: VideoWork;
  blocks: readonly ActiveBlock[];
  /** Only transfers that aren't finished are held by rules, low space or Boost; with none, those items say nothing. */
  hasTransfers: boolean;
  hasUnfinished: boolean;
  hasDownloading: boolean;
  hasSeedEligible: boolean;
  lowSpace: LowSpaceWarning | null;
  onFreeSpace: () => void;
  /** A downloading link that Boost left on one connection. */
  oneConnection: boolean;
  /** The copied link to offer, or null. */
  clip: string | null;
  onAddClip: () => void;
  onDismissClip: () => void;
  /** The train is playing on the bar. */
  arriving: boolean;
}

export interface MessageBarState {
  items: MessageItem[];
  /** The one item the folded bar names. */
  lead: MessageItem | null;
  rail: number | null;
  shown: boolean;
  /** The adding item is on screen right now (not swiped away): a batch ending now may play the train. */
  addingVisible: boolean;
  /**
   * Hides the one message [key] (the folded bar's lead, or a row of the open bar) and offers Undo for it. [held] is what
   * the bar held when the finger lifted (every key now when it is left out).
   */
  dismiss: (key: string, held?: readonly string[]) => void;
  /** How many messages the bar holds that a swipe hid: the Transfers menu offers to show them while there are any. */
  hiddenCount: number;
  /** Shows every message a swipe hid. */
  showHidden: () => void;
}

/** One key per hold; no internet and Wi-Fi only share one, so a flip between them is the same item, not a new one. */
function blockKey(tag: string): string {
  if (tag === 'storage_full') return 'storage';
  if (tag === 'offline' || tag === 'wifi_only') return 'block:network';
  return 'block:' + tag;
}

/**
 * Everything that holds and is not one download, as message bar items, in the bar's order: adding (one per batch or
 * playlist, with its buttons; the list has no card for it), storage, what holds transfers, the copied link, Boost.
 * Also the rail and whether the bar shows (see messageBarModel.ts).
 */
export function useMessageBar(p: MessageBarInputs): MessageBarState {
  // Each input on its own, so the items below are rebuilt when one of them changes, not on every render of the screen
  // (the inputs object is new each time).
  const { lowSpace, hasTransfers, hasUnfinished, hasDownloading, hasSeedEligible, onFreeSpace, oneConnection, clip, onAddClip, onDismissClip, blocks } = p;
  const { stop, stopAccount, undo } = p.work;
  const router = useRouter();
  const { settings } = useSettings();
  const { showNotice, dismissNotice } = useEngineActions();
  const [boost, readBoost] = useBoostStatus(settings.network.boost.enabled && hasDownloading);
  // No internet and Wi-Fi only are one item: with no network at all the bar says that, never both joined.
  const shownBlocks = useMemo(
    () => (hasTransfers ? visibleBlocks(mergeNetworkBlocks(blocks), { hasUnfinished, hasSeedEligible }) : []),
    [blocks, hasTransfers, hasUnfinished, hasSeedEligible],
  );
  // A batch that waits with no network at all says so, not "Waiting for Wi-Fi".
  // Mobile data that is not validated yet raises both: Wi-Fi only is then the true reason.
  const offline = blocks.some((b) => b.tag === 'offline') && !blocks.some((b) => b.tag === 'wifi_only');
  // A schedule's "Resumes at" must not show a time that has passed.
  const now = useMinuteTick(shownBlocks.some((b) => b.tag === 'schedule'));

  const { queues, busy } = p.work;
  const live = useMemo(() => queues.filter(queueLive), [queues]);
  // Adding, or taking back what Undo removes: both stay on the bar until they end.
  const working = useMemo(() => queues.filter((q) => queueLive(q) || q.state === 'undoing'), [queues]);
  // Each count is what the last poll read: it moves once per poll, never counting up between two.
  const done = live.reduce((n, q) => n + batchDone(q), 0);
  const total = live.reduce((n, q) => n + q.total, 0);
  const rail = live.length && total > 0 ? done / total : null;
  // Undo goes when the batch's window ends: the ids that still offer it, so the items change then and not only on a poll.
  const undoable = working.filter((q) => batchCanUndo(q, Date.now())).map((q) => q.id).join(',');

  const raw = useMemo(() => {
    const out: MessageItem[] = [];
    const can = new Set(undoable.split(','));
    working.forEach((q, at) => {
      const off = !!busy[q.id];
      const details = { label: C.showDetails, onPress: () => router.push({ pathname: '/choose-videos', params: { queue: q.id } } as never), disabled: off };
      if (q.state === 'undoing') {
        out.push({ key: addingKey(q.id), kind: 'adding', tone: 'neutral', icon: 'download', short: BC.line.removing, title: BC.line.removing, actions: [] });
        return;
      }
      const n = batchDone(q);
      // A batch behind another that is still running hasn't started: it waits its turn.
      const turn = q.state === 'running' && n === 0 && working.slice(0, at).some((o) => o.state === 'running');
      const short = copy.adding(n, q.total, q.batch ? 'links' : 'videos');
      const actions: MessageAction[] = [{ label: C.stopAdding, onPress: () => void stop(q.id), disabled: off }];
      if (q.usesAccount) actions.push({ label: signInCopy.queueStopAccount, onPress: () => void stopAccount(q.id), disabled: off });
      if (can.has(q.id)) actions.push({ label: BC.undo, onPress: () => void undo(q.id), disabled: off });
      actions.push(details);
      out.push({
        key: addingKey(q.id),
        kind: 'adding',
        tone: 'download',
        icon: 'download',
        short,
        title: short,
        announce: copy.addingAnnounce(q.total, q.batch ? 'links' : 'videos'),
        body: q.state === 'waitingNetwork' ? (offline ? BC.line.waitingOnline : BC.line.waitingWifi) : turn ? BC.line.waitingTurn : undefined,
        actions,
      });
    });
    const held: MessageItem[] = shownBlocks.map((b) => {
      const r = reasonForBlock(b, undefined, now);
      const s = r.setting;
      return {
        key: blockKey(b.tag),
        kind: b.tag === 'storage_full' ? 'danger' : 'rule',
        tone: b.tag === 'storage_full' ? 'danger' : 'warning',
        icon: b.tag === 'storage_full' ? 'storage' : b.tag === 'schedule' ? 'schedule' : 'rule',
        short: r.title,
        title: r.title,
        body: r.body,
        actions: s ? [{ label: s.label, onPress: () => router.push(s.route as never) }] : [],
      };
    });
    // The measured warning joins the storage entry, so there is one storage item, not two.
    if (lowSpace && hasUnfinished && hasTransfers) {
      const storage: MessageItem = {
        key: 'storage',
        kind: 'danger',
        tone: 'danger',
        icon: 'storage',
        short: copy.lowSpace,
        title: lowSpace.title,
        body: lowSpace.body,
        actions: [{ label: workRowCopy.freeSpace, onPress: onFreeSpace }],
      };
      const at = held.findIndex((e) => e.key === 'storage');
      if (at >= 0) held[at] = storage;
      else held.unshift(storage);
    }
    out.push(...held);
    const model = hasTransfers ? boostStripModel(settings.network.boost.enabled, boost, oneConnection) : null;
    if (model) {
      const c = networkCopy.boost;
      const label = model.button === 'stop' ? c.stop : model.button === 'changeLimit' ? c.changeLimit : c.openSettings;
      const press = () => {
        if (model.button === 'stop') void maglevEngine.boostStop().then(readBoost, readBoost);
        else if (model.button === 'changeLimit') router.push({ pathname: '/settings/speed', params: { focus: 'speed-boost-limit' } } as never);
        else if (model.button === 'openSettings') void Linking.openSettings();
      };
      out.push({
        // One key for every Boost state: boosting, waiting and stopping are the same thing on the bar, so a flip
        // between them doesn't count as new and bring back everything a swipe hid.
        key: 'boost',
        kind: 'boost',
        tone: 'neutral',
        icon: model.icon,
        short: model.title,
        title: model.title,
        // One fixed line for every Boost state: its title changes with the speed and the phone's state, and a screen
        // reader must not read each change out while Boost leads.
        announce: copy.boostAnnounce,
        body: [model.speed, model.line].filter(Boolean).join(' ') || undefined,
        actions: model.button ? [{ label, onPress: press }] : [],
      });
    }
    if (clip) {
      out.push({
        key: 'clip:' + clip,
        kind: 'clip',
        tone: 'neutral',
        icon: 'clipboard',
        short: copy.copiedLink,
        title: clipboardCopy.title,
        body: clipboardLabel(clip),
        quick: { label: clipboardCopy.download, spoken: clipboardCopy.downloadSpoken, onPress: onAddClip },
        actions: [
          { label: clipboardCopy.download, onPress: onAddClip },
          { label: clipboardCopy.notNow, onPress: onDismissClip },
        ],
      });
    }
    return out;
  }, [working, busy, undoable, shownBlocks, offline, now, stop, stopAccount, undo, lowSpace, hasUnfinished, hasTransfers, onFreeSpace, oneConnection, clip, onAddClip, onDismissClip, router, settings.network.boost.enabled, boost, readBoost]);

  // What the bar holds: each item after its kind's settle time, in the bar's order (danger first).
  const items = useSettledItems(raw);
  const dismissed = useSyncExternalStore(subscribeDismissed, getDismissed, getDismissed).keys;
  const keys = items.map((i) => i.key).join('\n');
  // A key gone for longer than the grace is forgotten, so the same thing coming back later is new; one that flickers
  // out for a read is not. A timer reads again when the next gone key's grace ends.
  const [graceEnd, setGraceEnd] = useState(0);
  useEffect(() => {
    const now = clockNow();
    const next = nextDismissed(getDismissed(), items, now);
    setDismissed(next);
    const wait = forgetIn(next, now);
    if (wait === null) return;
    const timer = setTimeout(() => setGraceEnd((n) => n + 1), wait + 20);
    return () => clearTimeout(timer);
    // keys stands for items here: only a change in what holds matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys, graceEnd]);

  const itemsRef = useRef(items);
  itemsRef.current = items;
  const dismiss = useCallback((key: string, held?: readonly string[]) => {
    const before = getDismissed();
    const item = itemsRef.current.find((i) => i.key === key);
    // A danger or adding item is never hidden (hideable), and one already hidden or gone has nothing to hide: no
    // toast, so there is never an Undo that does nothing.
    if (!item || !hideable(item) || before.keys.has(key)) return;
    // Every key the bar held when the finger lifted is noted, the danger and adding items too: only one no swipe saw
    // brings back what it hid. One that came during the fly-off is left out, so it still counts as new.
    const at = held ? new Set(held) : null;
    const seen = itemsRef.current.map((i) => i.key).filter((k) => !at || at.has(k) || k === key);
    setDismissed(dismissAll(before, [key], seen));
    // Something reviving that came during the fly-off (so not noted above) brings everything back at once, as it would
    // on the next change of items; then nothing stayed hidden and there is no Undo to offer.
    const after = nextDismissed(getDismissed(), itemsRef.current, clockNow());
    setDismissed(after);
    if (!after.keys.has(key)) return;
    // Kept for the whole Undo window: a batch ending right after the swipe must not swap this toast for its own. A
    // second swipe's toast takes its place, and its Undo brings back only that second message. While a notice with a
    // live action is on screen (a removal's or a batch's Undo), this toast waits behind it instead (showNotice).
    showNotice(
      {
        message: copy.notices.hidden,
        actionLabel: copy.undo,
        onAction: () => {
          setDismissed(undoDismiss(getDismissed(), [key]));
          dismissNotice();
        },
        keep: true,
      },
      UNDO_BASE_MS,
    );
  }, [showNotice, dismissNotice]);
  // The Transfers menu's Show hidden messages: every message a swipe hid is back.
  const showHidden = useCallback(() => setDismissed(NOTHING_HIDDEN), []);

  // What the bar draws: every item, except the messages a swipe hid.
  const drawn = useMemo(() => items.filter((i) => !dismissed.has(i.key)), [items, dismissed]);
  const addingVisible = drawn.some((i) => i.kind === 'adding');
  const lead = useLead(drawn);
  const hiddenCount = items.length - drawn.length;
  return {
    items: drawn,
    lead,
    rail: addingVisible ? rail : null,
    shown: barShown(items, dismissed, p.arriving),
    addingVisible,
    dismiss,
    hiddenCount,
    showHidden,
  };
}

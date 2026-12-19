import type { PixelIconName } from '../PixelIcon';

/** What a message bar item asks for: the setting, the fix, or the offer's two answers. */
export interface MessageAction {
  label: string;
  onPress: () => void;
  /** A call for this item is in flight: one tap at a time. */
  disabled?: boolean;
}

export type MessageTone = 'neutral' | 'download' | 'warning' | 'danger';

/**
 * What an item is, which sets how long it waits before it shows, how long it stays after it goes, and its place on
 * the bar: storage full or low space (danger), links being added, a network or rule hold, a copied link, Boost.
 */
export type MessageKind = 'danger' | 'adding' | 'rule' | 'boost' | 'clip';

/** One thing that holds, which is not one download. */
export interface MessageItem {
  /** Stable while it is the same thing: a key the bar was dismissed with stays hidden until it leaves for good. */
  key: string;
  kind: MessageKind;
  tone: MessageTone;
  icon: PixelIconName;
  /** Its words when it leads the folded bar. */
  short: string;
  title: string;
  /** What a screen reader hears when it starts to lead, with no counts in it (the title when unset). */
  announce?: string;
  body?: string;
  actions: MessageAction[];
  /** Drawn as a button on the folded bar while this item leads, so its main answer is one tap away. */
  quick?: MessageAction & { spoken: string };
}

/*
 * Every time the bar waits on, in one place.
 *
 * show: how long a thing must hold before it reaches the bar, so a rule or Boost that flips for a moment never makes
 * the bar jump. linger: how long it stays on the bar after the poll stops seeing it, so a gap between two reads or two
 * files never folds it. Storage, links being added and copied links show at once, and links being added leave at once
 * (the arrival's line stands in for a batch that ended). A thing that keeps flipping faster than its show time never
 * reaches the bar at all: each flip back starts its wait again. That is meant: calm wins over a hold that can't make
 * up its mind, and storage full, which must always show, waits 0.
 */
export const SETTLE: Readonly<Record<MessageKind, { show: number; linger: number }>> = {
  danger: { show: 0, linger: 3000 },
  adding: { show: 0, linger: 0 },
  rule: { show: 2000, linger: 3000 },
  boost: { show: 2000, linger: 5000 },
  clip: { show: 0, linger: 0 },
};
/**
 * The time every wait above is measured on: a monotonic clock, so a change of the phone's clock (a time zone, a
 * network time fix) never ends a wait early or holds it for hours. Not a date: compare it only with itself.
 */
export function clockNow(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
}

/** A new item leads the folded bar only once it has stayed first this long; a danger item leads at once. */
export const LEAD_HOLD_MS = 1000;
/** How long a hidden key must be gone from the bar before it counts as new when it comes back. */
export const ABSENCE_GRACE_MS = 10000;
/** An open bar folds only once it has been gone this long (or the screen loses focus): a short hide keeps it open. */
export const OPEN_FORGET_MS = 3000;

/**
 * The bar's order, which is also who leads: danger, then links being added, a hold, a copied link, Boost. The copied
 * link is an offer with a button, and Boost only reports, so Boost never hides the button behind its own line.
 */
const RANK: Readonly<Record<MessageKind, number>> = { danger: 0, adding: 1, rule: 2, clip: 3, boost: 4 };

/** [items] in the bar's order; items of one kind keep the order they came in. */
export function byPriority<T extends { item: MessageItem; pos: number }>(entries: readonly T[]): T[] {
  return [...entries].sort((a, b) => RANK[a.item.kind] - RANK[b.item.kind] || a.pos - b.pos);
}

/** One thing as the settle layer tracks it: since when the poll sees it, whether it reached the bar, since when it is gone. */
export interface SettleEntry {
  item: MessageItem;
  seenAt: number;
  shown: boolean;
  goneAt: number | null;
  pos: number;
}
export type SettleState = Readonly<Record<string, SettleEntry>>;

/**
 * The items the bar holds now, from what the poll sees ([raw]) and what the bar held before ([prev]). A new item waits
 * its kind's show time before it reaches the bar, and one that goes stays its linger time; one that comes back during
 * its linger never left, and one that goes before it showed never shows. A batch that ended leaves at once, also while
 * its arrival plays: the open bar must not keep "Adding 23 of 24" with live buttons under the train. A new batch that
 * starts during the train is in [raw] and shows. [wakeAt] is when the next wait ends, or null.
 */
export function settleItems(prev: SettleState, raw: readonly MessageItem[], now: number): { state: SettleState; items: MessageItem[]; wakeAt: number | null } {
  const state: Record<string, SettleEntry> = {};
  let wakeAt: number | null = null;
  const wake = (at: number) => {
    wakeAt = wakeAt === null ? at : Math.min(wakeAt, at);
  };
  raw.forEach((item, pos) => {
    const e = prev[item.key];
    const { show } = SETTLE[item.kind];
    const seenAt = e ? e.seenAt : now;
    const shown = (e?.shown ?? false) || now - seenAt >= show;
    if (!shown) wake(seenAt + show);
    state[item.key] = { item, seenAt, shown, goneAt: null, pos };
  });
  for (const [key, e] of Object.entries(prev)) {
    if (state[key] || !e.shown) continue;
    const goneAt = e.goneAt ?? now;
    const { linger } = SETTLE[e.item.kind];
    if (now - goneAt >= linger) continue;
    wake(goneAt + linger);
    state[key] = { ...e, goneAt };
  }
  const items = byPriority(Object.values(state).filter((e) => e.shown)).map((e) => e.item);
  return { state, items, wakeAt };
}

/** Which item leads the folded bar, and the one waiting to take over since [since]. */
export interface LeadState {
  key: string | null;
  next: string | null;
  since: number;
}
export const NO_LEAD: LeadState = { key: null, next: null, since: 0 };

/**
 * The lead after a change of [items] (already in the bar's order): the first item, but a new first item replaces the
 * lead only once it has held LEAD_HOLD_MS, so two things trading places never make the line flicker. A danger item,
 * or a lead that left, is replaced at once. [wakeAt] is when the waiting item takes over, or null.
 */
export function nextLead(prev: LeadState, items: readonly MessageItem[], now: number): { state: LeadState; wakeAt: number | null } {
  const top = items[0];
  if (!top) return { state: NO_LEAD, wakeAt: null };
  const current = prev.key !== null && items.some((i) => i.key === prev.key) ? prev.key : null;
  if (current === null || current === top.key || top.kind === 'danger') return { state: { key: top.key, next: null, since: 0 }, wakeAt: null };
  const since = prev.next === top.key ? prev.since : now;
  if (now - since >= LEAD_HOLD_MS) return { state: { key: top.key, next: null, since: 0 }, wakeAt: null };
  return { state: { key: current, next: top.key, since }, wakeAt: since + LEAD_HOLD_MS };
}

/**
 * The bar shows while the train plays, or while any item holds that a swipe hasn't hidden.
 */
export function barShown(items: readonly MessageItem[], dismissed: ReadonlySet<string>, arriving: boolean): boolean {
  return arriving || items.some((i) => !dismissed.has(i.key));
}

/**
 * A swipe never hides a danger item: storage full stops every download, so the bar keeps saying why while it holds.
 * Nor links being added: their item holds the only Stop adding, Stop using my account and Show details while they run.
 */
export function hideable(item: MessageItem): boolean {
  return item.kind !== 'danger' && item.kind !== 'adding';
}

/**
 * Whether this item, new since the swipe, brings back everything the swipe hid: storage running out, a new batch and
 * a new copied link are news. A network or rule hold and Boost are not: they come and go with the phone's state, so
 * they show on their own and what you hid stays hidden.
 */
export function revives(item: MessageItem): boolean {
  return item.kind === 'danger' || item.kind === 'adding' || item.kind === 'clip';
}

/**
 * What the swipes hid ([keys]), every key the bar held at those swipes ([known]: the hidden ones and the danger and
 * adding items a swipe leaves), and for each known key the bar no longer holds, since when. A known key is forgotten
 * only once it has been gone for ABSENCE_GRACE_MS, so one that comes back sooner is the same thing, not a new one.
 */
export interface Dismissed {
  keys: ReadonlySet<string>;
  known: ReadonlySet<string>;
  goneAt: Readonly<Record<string, number>>;
}

export const NOTHING_HIDDEN: Dismissed = { keys: new Set(), known: new Set(), goneAt: {} };

/** The keys a swipe hides ([hidden], already left to hideable ones) and every key the bar held then ([held]). */
export function dismissAll(dismissed: Dismissed, hidden: readonly string[], held: readonly string[] = hidden): Dismissed {
  return {
    keys: new Set([...dismissed.keys, ...hidden]),
    known: new Set([...dismissed.known, ...hidden, ...held]),
    goneAt: dismissed.goneAt,
  };
}

/**
 * Undo of one swipe: shows again only the keys that swipe hid, and keeps every other key as it is now. Putting back
 * the whole set from before the swipe would be wrong: a key that left after the swipe and came back is new, and the
 * old set would hide it again.
 */
export function undoDismiss(dismissed: Dismissed, hidden: readonly string[]): Dismissed {
  const kept = [...dismissed.keys].filter((k) => !hidden.includes(k));
  if (kept.length === dismissed.keys.size) return dismissed;
  if (kept.length === 0) return NOTHING_HIDDEN;
  return { keys: new Set(kept), known: dismissed.known, goneAt: dismissed.goneAt };
}

/**
 * Forgets known keys that have been gone for ABSENCE_GRACE_MS, so the same thing coming back later is new; one back
 * sooner is still hidden. When a reviving item holds that no swipe saw (revives), the bar is back with every item on
 * it, so nothing stays hidden: a copied link shown again beside a new batch must not vanish when that batch ends (the
 * model's StaysWhileHeld).
 */
export function nextDismissed(dismissed: Dismissed, items: readonly MessageItem[], now: number): Dismissed {
  if (dismissed.keys.size === 0) return dismissed.known.size === 0 ? dismissed : NOTHING_HIDDEN;
  if (items.some((i) => revives(i) && !dismissed.known.has(i.key))) return NOTHING_HIDDEN;
  const held = new Set(items.map((i) => i.key));
  let changed = false;
  const known: string[] = [];
  const goneAt: Record<string, number> = {};
  for (const k of dismissed.known) {
    const since = dismissed.goneAt[k];
    if (held.has(k)) {
      known.push(k);
      if (since !== undefined) changed = true;
      continue;
    }
    if (since === undefined) changed = true;
    const from = since ?? now;
    if (now - from >= ABSENCE_GRACE_MS) {
      changed = true;
      continue;
    }
    known.push(k);
    goneAt[k] = from;
  }
  if (!changed) return dismissed;
  const keys = [...dismissed.keys].filter((k) => known.includes(k));
  return keys.length === 0 ? NOTHING_HIDDEN : { keys: new Set(keys), known: new Set(known), goneAt };
}

/** How long until the next gone key is due to be forgotten, or null when none is gone. */
export function forgetIn(dismissed: Dismissed, now: number): number | null {
  const times = Object.values(dismissed.goneAt);
  if (times.length === 0) return null;
  return Math.max(0, Math.min(...times) + ABSENCE_GRACE_MS - now);
}

/** An adding item's key, one per batch or playlist: a new batch is a new thing, even while another is still adding. */
export function addingKey(queueId: string): string {
  return 'adding:' + queueId;
}

/*
 * What the swipe hid, for the app run: module state, so a tab switch or a remount never brings a dismissed bar back.
 * The screen prunes it with nextDismissed on every change of items, and again when a gone key's grace ends.
 */
let dismissedKeys: Dismissed = NOTHING_HIDDEN;
const listeners = new Set<() => void>();

export function getDismissed(): Dismissed {
  return dismissedKeys;
}

export function setDismissed(next: Dismissed): void {
  if (next === dismissedKeys) return;
  dismissedKeys = next;
  listeners.forEach((l) => l());
}

export function subscribeDismissed(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

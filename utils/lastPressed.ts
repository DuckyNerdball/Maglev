import type { MutableRefObject, RefObject } from 'react';
import { AccessibilityInfo, findNodeHandle } from 'react-native';

/** How long after a press a sheet that opens still counts as opened by it. */
const WINDOW_MS = 2000;

let last: { ref: MutableRefObject<any>; at: number } | null = null;

/**
 * Remembers the control that was just pressed. Every shared pressable reports here, so a sheet can hand TalkBack focus
 * back to whatever opened it without each screen wiring a ref. A screen reader's double tap arrives as a press, which
 * is why this follows presses and not touches.
 */
export function notePressed(ref: MutableRefObject<any>): void {
  last = { ref, at: Date.now() };
}

/** The control pressed within the last couple of seconds, or null. A sheet reads this as it opens. */
export function recentlyPressed(): MutableRefObject<any> | null {
  return last && Date.now() - last.at <= WINDOW_MS ? last.ref : null;
}

/**
 * Where focus goes back to: a ref, or a getter shaped like one. It is read only when focus moves, so a control that
 * re-rendered meanwhile is found as it is now, and one that unmounted reads null and is skipped.
 */
export type FocusRef = { readonly current: unknown };

/**
 * Delays after an overlay's window is gone at which TalkBack focus is handed back. Android re-focuses the screen's first
 * element once the dismissed window stops being modal, and that can land after the first attempt, so the later ones win.
 * Setting focus on a node that already has it is harmless.
 */
const RETURN_FOCUS_DELAYS = [120, 450];
/** How long hand-backs wait for an overlay announced with overlayComing before they go ahead anyway. */
const COMING_MS = 1000;

let lastOverlay = 0;
/** Overlays (sheets, dialogs, cards) whose window is up, by the order they opened in. */
const openOverlays = new Set<number>();
/**
 * For an overlay that opened while an older one was handing focus back: the control that older one gave up on. When the
 * newer overlay closes and its own opener is gone (a menu row that opened it went with its menu), focus goes here.
 */
const fallbacks = new Map<number, FocusRef>();
/** The last control an overlay handed focus back to, and when. */
let lastReturn: { target: FocusRef; at: number } | null = null;
/** Until then, an overlay is about to open in place of the one that just closed (see overlayComing). */
let comingUntil = 0;

/**
 * Notes that an overlay opened and returns its number. Hand the number to returnFocusTo when it closes: focus then goes
 * back only if no overlay that opened after it is still up, so a sheet opened from a dialog's button keeps focus when
 * the dialog's late hand-back fires.
 */
export function overlayOpened(): number {
  lastOverlay += 1;
  openOverlays.add(lastOverlay);
  comingUntil = 0;
  // Opened right after another overlay closed (a menu row that opens a picker): when this one closes, its opener went
  // with the menu, so focus goes where the menu sent it.
  if (lastReturn && Date.now() - lastReturn.at <= WINDOW_MS) fallbacks.set(lastOverlay, lastReturn.target);
  return lastOverlay;
}

/**
 * Call when a press closes one overlay to open another once it is gone (a menu row that opens a picker). The closing
 * overlay's hand-back would otherwise read its control just before the new title is read. Hand-backs wait for the new
 * one and are dropped when it opens; it gives focus back itself. If nothing opens within a second, they go ahead.
 */
export function overlayComing(): void {
  comingUntil = Date.now() + COMING_MS;
}

/**
 * Where an overlay hands focus back. An explicit null means nowhere (false): the overlay opened by itself (a prompt, a
 * page's pop-up), or its button left the screen, so focus must not jump to whatever was last pressed. Otherwise the
 * explicit ref, then the control pressed just before it opened, both read when focus moves.
 */
export function focusTarget(explicit: RefObject<any> | null | undefined, opener: RefObject<any> | null): FocusRef | false | null {
  if (explicit === null) return false;
  if (!explicit && !opener) return null;
  return {
    get current() {
      return explicit?.current ?? opener?.current ?? null;
    },
  };
}

/** Moves TalkBack focus to a control now, if it is still on screen. */
function focusNow(target: FocusRef): void {
  const node = target.current;
  if (!node) return;
  try {
    const tag = findNodeHandle(node as never);
    if (tag) AccessibilityInfo.setAccessibilityFocus(tag);
  } catch {
    // Unmounted between the read and the lookup: nothing to focus.
  }
}

/**
 * Gives TalkBack focus to a control after an overlay closed. Deliberately module-level: a screen that mounts its overlay
 * only while it is open unmounts it on close, and anything the overlay's own effects own would be cancelled with it.
 * Pass the overlay's number from overlayOpened; with no target it still marks the overlay closed. When the target reads
 * null (its control is gone) the overlay's fallback is used; false means no hand-back at all.
 */
export function returnFocusTo(to: FocusRef | false | null | undefined, overlay?: number | null): void {
  let fallback: FocusRef | null = null;
  if (overlay != null) {
    openOverlays.delete(overlay);
    fallback = fallbacks.get(overlay) ?? null;
    fallbacks.delete(overlay);
  }
  if (to === false) return;
  const own = to ?? null;
  const target: FocusRef | null =
    own && fallback
      ? {
          get current() {
            return own.current ?? fallback.current;
          },
        }
      : own ?? fallback;
  if (!target) return;
  lastReturn = { target, at: Date.now() };
  const seen = lastOverlay;
  const attempt = () => {
    // An overlay opened after this one closed: it holds focus now and gives it back itself.
    if (lastOverlay > seen) return;
    const wait = comingUntil - Date.now();
    if (wait > 0) {
      setTimeout(attempt, wait);
      return;
    }
    if (overlay != null) {
      let newer = false;
      for (const o of openOverlays) {
        if (o <= overlay) continue;
        newer = true;
        if (!fallbacks.has(o)) fallbacks.set(o, target);
      }
      if (newer) return;
    }
    focusNow(target);
  };
  for (const delay of RETURN_FOCUS_DELAYS) setTimeout(attempt, delay);
}

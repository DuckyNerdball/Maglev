import type { MutableRefObject } from 'react';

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

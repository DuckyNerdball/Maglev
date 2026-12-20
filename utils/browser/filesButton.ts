/**
 * Where the browser's floating Files button rests. It sits on the left or right edge of the page area, at a share of the
 * free height (0 = top, 1 = bottom), so it lands in the same place on any screen size and moves up with the page area
 * when the keyboard opens instead of hiding behind it.
 *
 * Everything here runs on the UI thread too (the drag is a worklet), so each function is marked 'worklet'.
 */
export type FilesButtonSide = 'left' | 'right';

export interface FilesButtonSpot {
  side: FilesButtonSide;
  /** 0 at the top of the page area, 1 at the bottom. */
  y: number;
}

export interface Size {
  w: number;
  h: number;
}

/** Bottom right, where the button has always been. */
export const DEFAULT_FILES_BUTTON_SPOT: FilesButtonSpot = { side: 'right', y: 1 };

/** A stored spot: a bad side reads as right, a bad height as the bottom. */
export function normalizeFilesButtonSpot(v: unknown): FilesButtonSpot {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const side: FilesButtonSide = o.side === 'left' ? 'left' : 'right';
  const y = typeof o.y === 'number' && Number.isFinite(o.y) ? Math.min(1, Math.max(0, o.y)) : DEFAULT_FILES_BUTTON_SPOT.y;
  return { side, y };
}

/** The other side. In a right-to-left layout the stored side is mirrored, so the default still sits where lines end. */
export function otherSide(side: FilesButtonSide): FilesButtonSide {
  'worklet';
  return side === 'left' ? 'right' : 'left';
}

/**
 * The range the button's top-left corner can take along one axis: `edge` px in from both ends when it fits. When the page
 * area is too small for that (landscape with the keyboard open, very large text) the margin shrinks so the button stays
 * inside, and when even the button is too big it is pinned to the start.
 */
function span(area: number, size: number, edge: number): { lo: number; hi: number } {
  'worklet';
  const lo = Math.min(edge, Math.max(0, (area - size) / 2));
  return { lo, hi: Math.max(lo, area - size - lo) };
}

/** The top-left corner of the button for a spot, `edge` px in from the sides it touches. */
export function spotToPoint(spot: FilesButtonSpot, area: Size, size: Size, edge: number): { x: number; y: number } {
  'worklet';
  const sx = span(area.w, size.w, edge);
  const sy = span(area.h, size.h, edge);
  return { x: spot.side === 'left' ? sx.lo : sx.hi, y: sy.lo + spot.y * (sy.hi - sy.lo) };
}

/** Keeps a dragged button inside the page area. */
export function clampPoint(x: number, y: number, area: Size, size: Size, edge: number): { x: number; y: number } {
  'worklet';
  const sx = span(area.w, size.w, edge);
  const sy = span(area.h, size.h, edge);
  return { x: Math.min(sx.hi, Math.max(sx.lo, x)), y: Math.min(sy.hi, Math.max(sy.lo, y)) };
}

/**
 * Where a dropped button settles: the nearer side, at the height it was let go (rounded so the stored value stays short).
 * With no free height to move in, the height says nothing, so the saved share `keepY` is kept for when there is room again.
 */
export function pointToSpot(x: number, y: number, area: Size, size: Size, edge: number, keepY: number): FilesButtonSpot {
  'worklet';
  const side: FilesButtonSide = x + size.w / 2 < area.w / 2 ? 'left' : 'right';
  const sy = span(area.h, size.h, edge);
  const free = sy.hi - sy.lo;
  if (free < 1) return { side, y: keepY };
  const share = (y - sy.lo) / free;
  return { side, y: Math.round(Math.min(1, Math.max(0, share)) * 1000) / 1000 };
}

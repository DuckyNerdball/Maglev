/**
 * Where the browser's floating Files button rests. It sits on the left or right edge of the page area, at a share of the
 * free height (0 = top, 1 = bottom), so it lands in the same place on any screen size and moves up with the page area
 * when the keyboard opens instead of hiding behind it.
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

/** The top-left corner of the button for a spot, `edge` px in from the sides it touches. */
export function spotToPoint(spot: FilesButtonSpot, area: Size, size: Size, edge: number): { x: number; y: number } {
  const free = Math.max(0, area.h - size.h - 2 * edge);
  const x = spot.side === 'left' ? edge : Math.max(edge, area.w - size.w - edge);
  return { x, y: edge + spot.y * free };
}

/** Keeps a dragged button inside the page area. */
export function clampPoint(x: number, y: number, area: Size, size: Size, edge: number): { x: number; y: number } {
  const maxX = Math.max(edge, area.w - size.w - edge);
  const maxY = Math.max(edge, area.h - size.h - edge);
  return { x: Math.min(maxX, Math.max(edge, x)), y: Math.min(maxY, Math.max(edge, y)) };
}

/** Where a dropped button settles: the nearer side, at the height it was let go (rounded so the stored value stays short). */
export function pointToSpot(x: number, y: number, area: Size, size: Size, edge: number): FilesButtonSpot {
  const side: FilesButtonSide = x + size.w / 2 < area.w / 2 ? 'left' : 'right';
  const free = area.h - size.h - 2 * edge;
  const share = free > 0 ? (y - edge) / free : 1;
  return { side, y: Math.round(Math.min(1, Math.max(0, share)) * 1000) / 1000 };
}

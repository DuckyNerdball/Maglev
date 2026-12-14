import React, { useEffect, useState } from 'react';
import { PixelRatio, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useTheme } from '../../context/ThemeContext';
import { useReduceMotion } from '../motion/useReduceMotion';
import { MARK_BODY, MARK_LINES, MARK_RAILS } from './markPaths';

/** The whole arrival: the glide ends inside it and the train stands at the dock for the rest; the bar holds no longer. */
export const TRAIN_MS = 1600;
/** The glide from the left edge to the dock, one ease-out run that stops there: no overshoot. */
const GLIDE_MS = 760;

/**
 * The brand mark drawn as pixels: each cell is 1 dp, read from the mark's own paths (markPaths.ts) on a 2-unit grid,
 * so the train keeps its body, window band, nose, speed lines and rails and every edge falls on a whole dp. Built once.
 */
const CELL = 2;
const GRID_X = 10;
const GRID_Y = 44.5;
const GRID_COLS = 53;
const GRID_ROWS = 20;

type Poly = [number, number][];
type Tone = 'body' | 'cyan';
interface Block {
  x: number;
  y: number;
  w: number;
  h: number;
  tone: Tone;
}

/** The mark's paths use only absolute M, H, V and Z, so a tiny reader is enough. */
function polygons(d: string): Poly[] {
  const out: Poly[] = [];
  const t = d.match(/[MHVZ]|-?\d*\.?\d+/g) ?? [];
  let cur: Poly = [];
  let x = 0;
  let y = 0;
  for (let i = 0; i < t.length; ) {
    const c = t[i++];
    if (c === 'M') {
      x = +t[i++];
      y = +t[i++];
      cur = [[x, y]];
      out.push(cur);
    } else if (c === 'H') {
      x = +t[i++];
      cur.push([x, y]);
    } else if (c === 'V') {
      y = +t[i++];
      cur.push([x, y]);
    }
  }
  return out;
}

/** Even-odd fill, as the SVG mark is drawn: the window band is a hole in the body. */
function inside(polys: Poly[], px: number, py: number): boolean {
  let hit = false;
  for (const p of polys) {
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const [xi, yi] = p[i];
      const [xj, yj] = p[j];
      if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) hit = !hit;
    }
  }
  return hit;
}

/** A cell is lit when this share of it is covered; the thin speed lines and rails need less to keep one row. */
function cells(d: string, min: number): boolean[][] {
  const polys = polygons(d);
  const S = 6;
  const grid: boolean[][] = [];
  for (let r = 0; r < GRID_ROWS; r++) {
    const row: boolean[] = [];
    for (let c = 0; c < GRID_COLS; c++) {
      let n = 0;
      for (let a = 0; a < S; a++)
        for (let b = 0; b < S; b++) if (inside(polys, GRID_X + (c + (a + 0.5) / S) * CELL, GRID_Y + (r + (b + 0.5) / S) * CELL)) n++;
      row.push(n / (S * S) >= min);
    }
    grid.push(row);
  }
  return grid;
}

/** Lit cells as few rectangles: runs along each row, stacked down while the run below is the same. */
function sprite(): { blocks: Block[]; w: number; h: number } {
  const body = cells(MARK_BODY, 0.5);
  const lines = cells(MARK_LINES, 0.3);
  const rails = cells(MARK_RAILS, 0.4);
  const tone = (r: number, c: number): Tone | null => (body[r][c] ? 'body' : lines[r][c] || rails[r][c] ? 'cyan' : null);
  let top = GRID_ROWS;
  let bottom = -1;
  let left = GRID_COLS;
  let right = -1;
  for (let r = 0; r < GRID_ROWS; r++)
    for (let c = 0; c < GRID_COLS; c++)
      if (tone(r, c)) {
        top = Math.min(top, r);
        bottom = Math.max(bottom, r);
        left = Math.min(left, c);
        right = Math.max(right, c);
      }
  const blocks: Block[] = [];
  const open = new Map<string, Block>();
  for (let r = top; r <= bottom; r++) {
    const seen = new Set<string>();
    for (let c = left; c <= right; ) {
      const t = tone(r, c);
      if (!t) {
        c++;
        continue;
      }
      let e = c;
      while (e + 1 <= right && tone(r, e + 1) === t) e++;
      const key = `${c}:${e}:${t}`;
      const above = open.get(key);
      if (above && above.y + above.h === r - top) above.h++;
      else {
        const b = { x: c - left, y: r - top, w: e - c + 1, h: 1, tone: t };
        blocks.push(b);
        open.set(key, b);
      }
      seen.add(key);
      c = e + 1;
    }
    for (const k of [...open.keys()]) if (!seen.has(k)) open.delete(k);
  }
  return { blocks, w: right - left + 1, h: bottom - top + 1 };
}

const TRAIN = sprite();
/** The train's size on the bar, in dp: about 19 tall, so it reads as the brand's train and not a wedge. */
export const TRAIN_W = TRAIN.w;
export const TRAIN_H = TRAIN.h;

/** Moves land on whole device pixels, so the pixel train never blurs between two of them. */
const PX = PixelRatio.get();

/**
 * The brand's maglev train, gliding along the message bar's rail when a batch has gone in. It rides inside a box the
 * bar gives it ([left], [right] and [bottom] are the bar's insets: its padding, the chevron, and the rail's height),
 * so it comes in clipped by the box's straight left edge, not by the card's round corner, sits on the rail, and glides
 * once to just left of the chevron, where it stops. With Remove animations on it isn't drawn: the check and the full
 * rail say it.
 */
export function BarTrain({ left, right, bottom }: { left: number; right: number; bottom: number }) {
  const reduce = useReduceMotion();
  const { colors } = useTheme();
  const [boxW, setBoxW] = useState(0);
  const x = useSharedValue(-TRAIN_W);
  const dock = Math.max(0, boxW - TRAIN_W);

  useEffect(() => {
    if (reduce || boxW <= 0) return;
    x.value = -TRAIN_W;
    // The owner-approved arrival: one plain glide, longer than motion.duration.max on purpose so the train reads.
    x.value = withTiming(dock, { duration: GLIDE_MS, easing: Easing.out(Easing.cubic) }); // design-exception: the train's one glide
  }, [reduce, boxW, dock, x]);

  const trainStyle = useAnimatedStyle(() => ({ transform: [{ translateX: Math.round(x.value * PX) / PX }] }));

  const onLayout = (e: LayoutChangeEvent) => setBoxW(Math.floor(e.nativeEvent.layout.width));

  if (reduce) return null;
  return (
    <View
      style={[styles.box, { left, right, bottom, height: TRAIN_H }]}
      onLayout={onLayout}
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      {boxW > 0 ? (
        <Animated.View style={[styles.train, { width: TRAIN_W, height: TRAIN_H }, trainStyle]}>
          {TRAIN.blocks.map((b) => (
            <View
              key={`${b.x}:${b.y}:${b.tone}`}
              style={[styles.cell, { left: b.x, top: b.y, width: b.w, height: b.h, backgroundColor: b.tone === 'body' ? colors.accent : colors.download }]}
            />
          ))}
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // A straight mask inside the bar's padding: the train comes in from its left edge and never covers the chevron.
  box: { position: 'absolute', overflow: 'hidden' },
  train: { position: 'absolute', left: 0, bottom: 0 },
  cell: { position: 'absolute' },
});

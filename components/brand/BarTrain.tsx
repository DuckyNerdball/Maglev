import React, { useEffect, useState } from 'react';
import { PixelRatio, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useTheme } from '../../context/ThemeContext';
import { useReduceMotion } from '../motion/useReduceMotion';
import { TRAIN_BLOCKS, TRAIN_H, TRAIN_W } from './barTrain.generated';

/** The whole arrival: the glide ends inside it and the train stands at the dock for the rest; the bar holds no longer. */
export const TRAIN_MS = 1600;
/** The glide from the left edge to the dock, one ease-out run that stops there: no overshoot. */
const GLIDE_MS = 760;

/**
 * The brand mark drawn as pixels: each cell is 1 dp, read from the mark's own paths (markPaths.ts) on a 2-unit grid,
 * so the train keeps its body, window band, nose, speed lines and rails and every edge falls on a whole dp. The blocks
 * are made at build time (node scripts/gen-bar-train.js) so nothing is rasterised while the app starts.
 */
/** The train's size on the bar, in dp: about 19 tall, so it reads as the brand's train and not a wedge. */
export { TRAIN_W, TRAIN_H };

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
          {TRAIN_BLOCKS.map(([bx, by, bw, bh, tone]) => (
            <View
              key={`${bx}:${by}:${tone}`}
              style={[styles.cell, { left: bx, top: by, width: bw, height: bh, backgroundColor: tone === 'body' ? colors.accent : colors.download }]}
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

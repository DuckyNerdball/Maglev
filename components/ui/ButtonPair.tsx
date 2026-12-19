import React, { useRef, useState } from 'react';
import { LayoutChangeEvent, StyleSheet, View, useWindowDimensions } from 'react-native';
import { spacing } from '../../constants/theme';

export interface ButtonPairProps {
  /** Two `Button`s, the main one first (it sits on the right), then Cancel or Close (on the left). */
  children: React.ReactNode;
  /** Keep the written order: the first child on the left, and on top once stacked. Default is the main action first, on the right. */
  keepOrder?: boolean;
}

/** The narrowest a half gets, in points at the default font size, before the two buttons stack. */
const MIN_HALF = 132;

/**
 * Two short actions side by side in one row, each half the width: the main action on the right, Cancel on the left.
 * Buttons use tight side padding so a short label such as "Stay signed in" stays on one line at 360 dp.
 * When half the row is too narrow for a label (a small screen or a large font, or a label that measures as two
 * lines), the two wrap into a full-width stack with the main action on top, which is how they used to look. Screen readers meet the main action first in
 * both layouts, as before.
 */
export function ButtonPair({ children, keepOrder = false }: ButtonPairProps) {
  const { fontScale } = useWindowDimensions();
  // The report carries the font size it was made for, so it goes stale by itself when that changes. A reset in an effect
  // would also run after the first layout and throw away a report that had just come in.
  const [wrappedAt, setWrappedAt] = useState<number | null>(null);
  const stack = wrappedAt === fontScale;
  const basis = stack ? '100%' : MIN_HALF * Math.max(1, fontScale);
  const wrap = () => setWrappedAt(fontScale);
  // The row keeps its width whether stacked or not, so a new width (rotation, split screen) is the cue to measure the labels again.
  const width = useRef(0);
  const onLayout = (e: LayoutChangeEvent) => {
    const w = Math.round(e.nativeEvent.layout.width);
    if (stack && width.current && w !== width.current) setWrappedAt(null);
    width.current = w;
  };
  return (
    <View style={[styles.row, keepOrder && styles.inOrder]} onLayout={onLayout}>
      {React.Children.map(children, (child) => (child ? <View style={[styles.half, { flexBasis: basis }]}>{React.isValidElement(child) ? React.cloneElement(child as React.ReactElement<any>, { compact: !stack, onLabelWrap: wrap }) : child}</View> : null))}
    </View>
  );
}

const styles = StyleSheet.create({
  // row-reverse: the first child (the main action) lands on the right, and on top once the pair wraps.
  row: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: spacing.sm },
  inOrder: { flexDirection: 'row' },
  half: { flexGrow: 1 },
});

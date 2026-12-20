import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View, type AccessibilityActionEvent, type LayoutChangeEvent } from 'react-native';
import { GestureDetector, useExclusiveGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useTheme } from '../../context/ThemeContext';
import { ThemeColors, alpha, radius, spacing, type } from '../../constants/theme';
import { haptic } from '../../constants/haptics';
import { foundTray } from '../../constants/copy';
import { Button } from '../ui';
import { useMotion } from '../ui/useMotion';
import { clampPoint, pointToSpot, spotToPoint, type FilesButtonSpot, type Size } from '../../utils/browser/filesButton';

export interface FilesButtonProps {
  /** "Files · 3". */
  label: string;
  /** "Files, 3 found". */
  accessibilityLabel: string;
  /** Settings › Browser › Show Files button. Off: only `beside` is drawn, and no hint. */
  showButton: boolean;
  spot: FilesButtonSpot;
  /** A drop or the screen reader's move action: the new spot to remember. */
  onMove: (spot: FilesButtonSpot) => void;
  onOpen: () => void;
  /** The one-line "Maglev found 3 files" note, drawn next to the button; null when none is due. */
  hint: string | null;
  /** Drawn beside the button on the side facing the page, and moved with it (the downloading chip). */
  beside?: React.ReactNode;
}

const EDGE = spacing.md;
/** How long the button must be held before it lifts. */
const HOLD_MS = 400;
const NONE: Size = { w: 0, h: 0 };
const same = (a: FilesButtonSpot | null, b: FilesButtonSpot) => !!a && a.side === b.side && a.y === b.y;

/**
 * The Files button over a web page. A tap opens the list. A press held for 400 ms picks it up (a light tick, and it shows
 * lifted); it then follows the finger anywhere in the page area (never over the address bar, the tab bar or the keyboard,
 * as the area ends at all three). A quick swipe or scroll over it never moves it: moving before the hold ends cancels the
 * pick-up. On release it settles on the nearer side and
 * the spot is kept for every page. Screen readers get Open and "Move to the other side", and the page menu always has
 * Files too, so nothing needs a drag. Reduce Motion: the button jumps to its side with no slide.
 * Gesture API: react-native-gesture-handler 3.3 usePanGesture, useTapGesture and useExclusiveGestures.
 */
export function FilesButton({ label, accessibilityLabel, showButton, spot, onMove, onOpen, hint, beside }: FilesButtonProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { disabled, base, easing } = useMotion();
  const [area, setArea] = useState<Size>(NONE);
  const [group, setGroup] = useState<Size>(NONE);
  const [dragging, setDragging] = useState(false);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const ready = area.w > 0 && area.h > 0 && group.w > 0 && group.h > 0;

  // Gesture callbacks run on the JS thread and read the latest values through a ref.
  const live = useRef({ area, group, disabled, onMove, onOpen, startX: 0, startY: 0, settleTo: null as FilesButtonSpot | null });
  live.current.area = area;
  live.current.group = group;
  live.current.disabled = disabled;
  live.current.onMove = onMove;
  live.current.onOpen = onOpen;

  const moveTo = (to: { x: number; y: number }, animate: boolean) => {
    cancelAnimation(x);
    cancelAnimation(y);
    if (animate && !live.current.disabled) {
      x.value = withTiming(to.x, { duration: base, easing });
      y.value = withTiming(to.y, { duration: base, easing });
    } else {
      x.value = to.x;
      y.value = to.y;
    }
  };

  // Rest on the remembered spot; again whenever the page area or the button's size changes (keyboard, rotation, chip).
  // A drop already slides there, so the spot it stored is not jumped to a second time.
  useEffect(() => {
    if (!ready || dragging) return;
    // After a drop, wait for the stored spot to come back as a prop; until then the old one is not jumped to either.
    if (live.current.settleTo) {
      if (same(live.current.settleTo, spot)) live.current.settleTo = null;
      return;
    }
    moveTo(spotToPoint(spot, area, group, EDGE), false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, dragging, spot.side, spot.y, area.w, area.h, group.w, group.h]);

  const drop = () => {
    const l = live.current;
    const to = pointToSpot(x.value, y.value, l.area, l.group, EDGE);
    l.settleTo = to;
    moveTo(spotToPoint(to, l.area, l.group, EDGE), true);
    setDragging(false);
    l.onMove(to);
  };

  const pan = usePanGesture({
    runOnJS: true,
    enabled: showButton && ready,
    // Moving before the hold is up fails the pan, so a swipe that starts on the button is not a drag.
    activateAfterLongPress: HOLD_MS,
    onActivate: () => {
      cancelAnimation(x);
      cancelAnimation(y);
      live.current.startX = x.value;
      live.current.startY = y.value;
      haptic('select');
      setDragging(true);
    },
    onUpdate: (e) => {
      const l = live.current;
      const p = clampPoint(l.startX + e.translationX, l.startY + e.translationY, l.area, l.group, EDGE);
      x.value = p.x;
      y.value = p.y;
    },
    onDeactivate: () => drop(),
  });
  const tap = useTapGesture({
    runOnJS: true,
    enabled: showButton,
    maxDistance: 10,
    onActivate: () => {
      haptic('select');
      live.current.onOpen();
    },
  });
  // A hold that turns into a drag wins; a quick tap opens the list.
  const gesture = useExclusiveGestures(pan, tap);

  const onAction = (e: AccessibilityActionEvent) => {
    if (e.nativeEvent.actionName === 'activate') return onOpen();
    if (e.nativeEvent.actionName === 'moveSide') onMove({ side: spot.side === 'left' ? 'right' : 'left', y: spot.y });
  };

  const groupStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value }] }));
  const rest = ready ? spotToPoint(spot, area, group, EDGE) : null;
  // The note sits above the button in the lower half of the page and below it in the upper half, on the button's side.
  const hintPlace =
    rest && rest.y + group.h / 2 > area.h / 2
      ? { bottom: area.h - rest.y + spacing.sm }
      : { top: (rest?.y ?? 0) + group.h + spacing.sm };

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none" onLayout={(e: LayoutChangeEvent) => setArea({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      <Animated.View
        pointerEvents="box-none"
        onLayout={(e: LayoutChangeEvent) => setGroup({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
        style={[
          styles.group,
          spot.side === 'left' && styles.groupLeft,
          area.w > 0 && { maxWidth: area.w - 2 * EDGE },
          !ready && styles.unplaced,
          groupStyle,
        ]}
      >
        {beside}
        {showButton ? (
          <GestureDetector gesture={gesture}>
            <View
              collapsable={false}
              pointerEvents="box-only"
              accessible
              accessibilityRole="button"
              accessibilityLabel={accessibilityLabel}
              accessibilityHint={foundTray.buttonHint}
              accessibilityActions={[
                { name: 'activate', label: foundTray.buttonOpen },
                { name: 'moveSide', label: foundTray.buttonMoveSide },
              ]}
              onAccessibilityAction={onAction}
              style={styles.holder}
            >
              <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                <Button label={label} icon="file" variant="secondary" />
              </View>
              {dragging ? <View pointerEvents="none" style={styles.lifted} /> : null}
            </View>
          </GestureDetector>
        ) : null}
      </Animated.View>
      {hint && showButton && rest && !dragging ? (
        <View
          style={[styles.hint, spot.side === 'left' ? { left: EDGE } : { right: EDGE }, hintPlace]}
          pointerEvents="none"
          accessibilityLiveRegion="polite"
        >
          <Text style={styles.hintText}>{hint}</Text>
        </View>
      ) : null}
    </View>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    group: { position: 'absolute', left: 0, top: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    // On the left edge the chip goes to the button's right, toward the middle of the page.
    groupLeft: { flexDirection: 'row-reverse' },
    // Measured but not yet placed: drawn nowhere for the one frame before the page area is known.
    unplaced: { opacity: 0 },
    holder: { borderRadius: radius.md },
    // While held: an accent tint and border over the button, flat and still.
    lifted: { ...StyleSheet.absoluteFill, borderRadius: radius.md, borderWidth: 1, borderColor: alpha(c.accent, 0.7), backgroundColor: alpha(c.accent, 0.18) },
    hint: {
      position: 'absolute',
      maxWidth: '80%',
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
    },
    hintText: { ...type.body, fontSize: type.size.sm, color: c.textMuted },
  });

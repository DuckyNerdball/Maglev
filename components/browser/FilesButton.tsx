import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, I18nManager, StyleSheet, Text, View, type AccessibilityActionEvent, type LayoutChangeEvent } from 'react-native';
import { GestureDetector, useExclusiveGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useTheme } from '../../context/ThemeContext';
import { ThemeColors, alpha, radius, spacing, touch, type } from '../../constants/theme';
import { haptic } from '../../constants/haptics';
import { foundTray } from '../../constants/copy';
import { Button } from '../ui';
import { useMotion } from '../ui/useMotion';
import { clampPoint, otherSide, pointToSpot, spotToPoint, type FilesButtonSpot, type Size } from '../../utils/browser/filesButton';

export interface FilesButtonProps {
  /** "Files · 3". */
  label: string;
  /** "Files, 3 found". */
  accessibilityLabel: string;
  /** Settings › Browser › Show Files button. Off: no button, but `beside` and the hint are still drawn at its spot. */
  showButton: boolean;
  spot: FilesButtonSpot;
  /** A drop or the screen reader's move action: the new spot to remember. */
  onMove: (spot: FilesButtonSpot) => void;
  onOpen: () => void;
  /** The one-line "Maglev found 3 files" note, drawn next to the button (or where it would be); null when none is due. */
  hint: string | null;
  /** Drawn beside the button on the side facing the page, and moved with it (the downloading chip). */
  beside?: React.ReactNode;
}

const EDGE = spacing.md;
/**
 * How long the button must be held before it lifts. React Native gives no access to the system "Touch & hold delay"
 * setting, so this is fixed at 400 ms: longer than a tap or scroll start, short enough not to feel stuck.
 */
const HOLD_MS = 400;
const NONE: Size = { w: 0, h: 0 };
const same = (a: FilesButtonSpot | null, b: FilesButtonSpot) => !!a && a.side === b.side && a.y === b.y;
// Placement is done in screen pixels: the area below is laid out left to right whatever the language, so `left` and
// translateX mean the same thing everywhere. In a right-to-left language the stored side is mirrored, so the default
// spot sits at the bottom left there, where lines end, as the button always did.
const RTL = I18nManager.isRTL;
const onScreen = (s: FilesButtonSpot): FilesButtonSpot => (RTL ? { side: otherSide(s.side), y: s.y } : s);

/**
 * The Files button over a web page. A tap opens the list. A press held for 400 ms picks it up (a light tick, and it shows
 * lifted); it then follows the finger anywhere in the page area (never over the address bar, the tab bar or the keyboard,
 * as the area ends at all three). A quick swipe or scroll over it never moves it: moving before the hold ends cancels the
 * pick-up. On release it settles on the nearer side and
 * the spot is kept for every page. Screen readers get Open and "Move to the other side", and the page menu always has
 * Files too, so nothing needs a drag. Reduce Motion: the button jumps to its side with no slide.
 * Gesture API: react-native-gesture-handler 3.3 usePanGesture, useTapGesture and useExclusiveGestures. The drag runs as a
 * worklet on the UI thread (react-native-worklets scheduleOnRN for the haptic, the state and the stored spot), so the
 * button follows the finger even while the JS thread is busy with the page.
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
  // What the drag worklet reads on the UI thread: the sizes, where the drag began, the saved height and Reduce Motion.
  const areaUI = useSharedValue<Size>(NONE);
  const groupUI = useSharedValue<Size>(NONE);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const keepY = useSharedValue(spot.y);
  const still = useSharedValue(disabled);
  const ready = area.w > 0 && area.h > 0 && group.w > 0 && group.h > 0;
  const place = onScreen(spot);

  // Tap and screen reader callbacks run on the JS thread and read the latest values through a ref.
  const live = useRef({ onMove, onOpen, settleTo: null as FilesButtonSpot | null });
  live.current.onMove = onMove;
  live.current.onOpen = onOpen;
  useEffect(() => {
    keepY.value = spot.y;
    still.value = disabled;
  }, [spot.y, disabled, keepY, still]);

  const moveTo = (to: { x: number; y: number }) => {
    cancelAnimation(x);
    cancelAnimation(y);
    x.value = to.x;
    y.value = to.y;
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
    moveTo(spotToPoint(place, area, group, EDGE));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, dragging, spot.side, spot.y, area.w, area.h, group.w, group.h]);

  // Stable across renders (they read the latest props through the ref), so the UI-thread pan is not rebuilt each render.
  const startDrag = useCallback(() => {
    haptic('select');
    setDragging(true);
  }, []);
  // `to` is the spot as stored (already mirrored back in a right-to-left language).
  const dropped = useCallback((to: FilesButtonSpot) => {
    live.current.settleTo = to;
    setDragging(false);
    live.current.onMove(to);
  }, []);

  const pan = usePanGesture({
    enabled: showButton && ready,
    // Moving before the hold is up fails the pan, so a swipe that starts on the button is not a drag.
    activateAfterLongPress: HOLD_MS,
    onActivate: () => {
      'worklet';
      cancelAnimation(x);
      cancelAnimation(y);
      startX.value = x.value;
      startY.value = y.value;
      scheduleOnRN(startDrag);
    },
    onUpdate: (e) => {
      'worklet';
      const p = clampPoint(startX.value + e.translationX, startY.value + e.translationY, areaUI.value, groupUI.value, EDGE);
      x.value = p.x;
      y.value = p.y;
    },
    onDeactivate: () => {
      'worklet';
      const to = pointToSpot(x.value, y.value, areaUI.value, groupUI.value, EDGE, keepY.value);
      const at = spotToPoint(to, areaUI.value, groupUI.value, EDGE);
      if (still.value) {
        x.value = at.x;
        y.value = at.y;
      } else {
        x.value = withTiming(at.x, { duration: base, easing });
        y.value = withTiming(at.y, { duration: base, easing });
      }
      scheduleOnRN(dropped, RTL ? { side: otherSide(to.side), y: to.y } : to);
    },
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
    if (e.nativeEvent.actionName === 'moveSide') {
      onMove({ side: otherSide(spot.side), y: spot.y });
      // Say where it went: the side as seen on screen.
      AccessibilityInfo.announceForAccessibility(foundTray.buttonMoved(otherSide(place.side)));
    }
    // Up and down move a quarter of the free height, so a screen reader user can reach any spot without a drag.
    if (e.nativeEvent.actionName === 'moveUp' || e.nativeEvent.actionName === 'moveDown') {
      const up = e.nativeEvent.actionName === 'moveUp';
      onMove({ side: spot.side, y: Math.min(1, Math.max(0, Math.round((spot.y + (up ? -0.25 : 0.25)) * 1000) / 1000)) });
      AccessibilityInfo.announceForAccessibility(foundTray.buttonMovedVertical(up ? 'up' : 'down'));
    }
  };

  const groupStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value }] }));
  // The note sits above the button in the lower half of the page and below it in the upper half, on the button's side.
  // With the button turned off and no chip beside it, nothing is drawn there, so the note takes the button's own place.
  const occupied = ready;
  const anchorSize = occupied ? group : { w: 0, h: touch.min };
  const rest = area.w > 0 && area.h > 0 ? spotToPoint(place, area, anchorSize, EDGE) : null;
  const lower = !!rest && rest.y + anchorSize.h / 2 > area.h / 2;
  const gap = occupied ? spacing.sm : 0;
  // With the button on, the note waits until the button is measured, so it never jumps on the first frame.
  const placed = showButton ? ready : !!rest;
  const hintPlace = lower
    ? { bottom: area.h - (occupied ? rest!.y : rest!.y + anchorSize.h) + gap }
    : { top: (rest?.y ?? 0) + (occupied ? anchorSize.h : 0) + gap };

  return (
    <View
      style={styles.area}
      pointerEvents="box-none"
      onLayout={(e: LayoutChangeEvent) => {
        const s = { w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height };
        areaUI.value = s;
        setArea(s);
      }}
    >
      <Animated.View
        pointerEvents="box-none"
        onLayout={(e: LayoutChangeEvent) => {
          const s = { w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height };
          groupUI.value = s;
          setGroup(s);
        }}
        style={[
          styles.group,
          place.side === 'left' && styles.groupLeft,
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
                { name: 'moveUp', label: foundTray.buttonMoveUp },
                { name: 'moveDown', label: foundTray.buttonMoveDown },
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
      {hint && rest && placed && !dragging ? (
        <View
          style={[styles.hint, place.side === 'left' ? { left: EDGE } : { right: EDGE }, hintPlace]}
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
    // Laid out left to right in every language, so the pixel maths above holds (see RTL).
    area: { ...StyleSheet.absoluteFill, direction: 'ltr' },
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

import React, { useCallback, useRef } from 'react';
import { Pressable, PressableProps, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Animated, { cancelAnimation, interpolate, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { haptic as buzz, HapticVerb } from '../../constants/haptics';
import { motion } from '../../constants/theme';
import { PRESS_SINK } from '../motion';
import { useMotion } from './useMotion';
import { useFocusRing } from './useFocusRing';
import { useDebugButton } from '../../utils/debug/debugControls';
import { notePressed } from '../../utils/lastPressed';

export interface PressableScaleProps extends Omit<PressableProps, 'style' | 'children'> {
  /** Style for the animated wrapper. Receives `pressed` to swap backgrounds. */
  style?: StyleProp<ViewStyle> | ((pressed: boolean) => StyleProp<ViewStyle>);
  /** Extra style for the outer Pressable (layout only). */
  containerStyle?: StyleProp<ViewStyle>;
  children: React.ReactNode;
  /** Pressed-state scale for `feedback="scale"`. Default `motion.pressScale` (0.97). */
  scaleTo?: number;
  /**
   * How the press looks. `scale` (default) shrinks the whole surface, for buttons and rows.
   * `sink` moves it down 2 whole pixels, for bare pixel icons, which blur when scaled.
   */
  feedback?: 'scale' | 'sink';
  /** Haptic verb played after the press, or false for none (default). Opt in only where it helps. */
  haptic?: HapticVerb | false;
  /** Ref to the outer Pressable, e.g. to return screen reader focus to it. */
  pressableRef?: React.Ref<any>;
  /** Override the focus ring outlineOffset (default 2 dp). Pass `0` or a negative inset inside clipped containers. */
  focusRingOffset?: number;
}

const OUTER_KEYS = new Set([
  'flex', 'flexGrow', 'flexShrink', 'flexBasis', 'alignSelf', 'width', 'height', 'minWidth', 'minHeight',
  'maxWidth', 'maxHeight', 'margin', 'marginHorizontal', 'marginVertical', 'marginTop', 'marginBottom',
  'marginLeft', 'marginRight', 'marginStart', 'marginEnd', 'position', 'top', 'bottom', 'left', 'right',
  'zIndex', 'aspectRatio',
]);

/** Splits layout props (which must live on the outer Pressable) from visual props. */
function splitStyle(style: StyleProp<ViewStyle>): { outer: ViewStyle; inner: ViewStyle } {
  const flat = (StyleSheet.flatten(style) ?? {}) as Record<string, unknown>;
  const outer: Record<string, unknown> = {};
  const inner: Record<string, unknown> = {};
  for (const k of Object.keys(flat)) (OUTER_KEYS.has(k) ? outer : inner)[k] = flat[k];
  return { outer: outer as ViewStyle, inner: inner as ViewStyle };
}

/**
 * How the inner view fills the Pressable. A growing child normally takes the Pressable's whole height, which keeps the
 * look as tall as the hit area when the Pressable is stretched or sized by its owner. But when the Pressable has only a
 * `minHeight`, Yoga on Android grows the child into all the room the parent offers once the content is taller than that
 * minimum (a large font), so a button in a bounded column turns into a tall block. Then the inner view takes the same
 * `minHeight` and stays as tall as its content.
 */
function fillStyle(outer: ViewStyle): ViewStyle {
  const sizedByOwner = outer.height !== undefined || outer.flex !== undefined || outer.flexGrow !== undefined || outer.aspectRatio !== undefined;
  return !sizedByOwner && outer.minHeight !== undefined ? { minHeight: outer.minHeight } : styles.fill;
}

/**
 * Shared pressable: a short press response (scale or sink). Silent unless `haptic` names a verb.
 * The Pressable owns the hit area; the inner Animated.View owns the look.
 * Press in and release are both 120 ms ease-out, driven by a Reanimated shared value on the UI thread.
 * With reduce motion on there is no scale or sink at all; a `style(pressed)` background still shows the press.
 */
export function PressableScale({
  style,
  containerStyle,
  children,
  scaleTo = motion.pressScale,
  feedback = 'scale',
  haptic = false,
  pressableRef,
  focusRingOffset,
  onPress,
  onPressIn,
  onPressOut,
  onFocus,
  onBlur,
  focusable,
  disabled,
  ...rest
}: PressableScaleProps) {
  const m = useMotion();
  const reduce = m.disabled;
  // The owner's ref and ours both need the node: ours lets a sheet that this press opens return focus here.
  const ownRef = useRef<any>(null);
  const setRef = useCallback(
    (node: any) => {
      ownRef.current = node;
      if (typeof pressableRef === 'function') pressableRef(node);
      else if (pressableRef) (pressableRef as React.MutableRefObject<any>).current = node;
    },
    [pressableRef],
  );
  // Pull request builds let a debug action press this control by its accessibility label (icon buttons have no other
  // name). Button and ListRow report the same handler under their own label, and the registry joins the two.
  useDebugButton(rest['aria-label'] ?? rest.accessibilityLabel ?? '', disabled ? undefined : (onPress as (() => void) | null | undefined) ?? undefined);
  // 0 at rest, 1 fully pressed. At rest every transform is exactly identity.
  const press = useSharedValue(0);
  const sink = feedback === 'sink';
  const animated = useAnimatedStyle(
    () =>
      sink
        ? // Whole pixels only, so a held icon stays crisp.
          { transform: [{ translateY: Math.round(interpolate(press.value, [0, 1], [0, PRESS_SINK])) }] }
        : { transform: [{ scale: interpolate(press.value, [0, 1], [1, scaleTo]) }] },
    [sink, scaleTo],
  );
  const [pressed, setPressed] = React.useState(false);
  // Only a style function reads `pressed`; skip the re-render otherwise.
  const tracksPressed = typeof style === 'function';

  const to = useCallback(
    (v: 0 | 1) => {
      if (reduce) {
        cancelAnimation(press);
        press.value = 0;
        return;
      }
      press.value = withTiming(v, { duration: m.press, easing: m.easing });
    },
    [press, reduce, m],
  );

  const { outer, inner } = splitStyle(typeof style === 'function' ? style(pressed) : style);
  const flatContainer = containerStyle ? StyleSheet.flatten(containerStyle) : undefined;
  const ringRadius =
    typeof inner.borderRadius === 'number'
      ? inner.borderRadius
      : typeof flatContainer?.borderRadius === 'number'
        ? flatContainer.borderRadius
        : undefined;
  const { focusStyle, onFocus: handleFocus, onBlur: handleBlur } = useFocusRing({
    disabled,
    onFocus,
    onBlur,
    borderRadius: ringRadius,
    offset: focusRingOffset,
  });

  return (
    <Pressable
      {...rest}
      ref={setRef}
      focusable={focusable ?? !disabled}
      style={[outer, containerStyle, focusStyle]}
      disabled={disabled}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onPressIn={(e) => {
        if (tracksPressed) setPressed(true);
        to(1);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        if (tracksPressed) setPressed(false);
        to(0);
        onPressOut?.(e);
      }}
      onPress={(e) => {
        // A press that navigates away can lose its onPressOut; never leave the pressed look behind.
        if (tracksPressed) setPressed(false);
        to(0);
        notePressed(ownRef);
        // Navigation first; the haptic must never sit in front of it.
        onPress?.(e);
        if (haptic) buzz(haptic);
      }}
      // A hold that opens a menu makes this the menu's opener too, so focus comes back here when it closes.
      onLongPress={
        rest.onLongPress
          ? (e) => {
              notePressed(ownRef);
              rest.onLongPress?.(e);
            }
          : undefined
      }
    >
      <Animated.View style={[inner, fillStyle({ ...outer, ...StyleSheet.flatten(containerStyle) }), animated]}>{children}</Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({ fill: { flexGrow: 1 } });

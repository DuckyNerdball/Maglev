import { useCallback, useEffect, useMemo, useState } from 'react';
import { PressableProps, ViewStyle } from 'react-native';
import { useTheme } from '../../context/ThemeContext';

const FOCUS_RING_WIDTH = 2;
const DEFAULT_FOCUS_RING_OFFSET = 2;

export interface UseFocusRingOptions {
  /** When true, focus state is cleared and no focus ring is shown. */
  disabled?: boolean | null;
  /** Caller onFocus callback to chain after updating focus state. */
  onFocus?: PressableProps['onFocus'];
  /** Caller onBlur callback to chain after clearing focus state. */
  onBlur?: PressableProps['onBlur'];
  /** Corner radius (dp) so the outline matches the control's corners. */
  borderRadius?: number;
  /** Gap (dp) between the control and the 2 dp focus ring. Default `2`. Pass `0` or a negative inset inside clipped containers. */
  offset?: number;
}

export interface FocusRingResult {
  /** True when the control is focused and not disabled. */
  focused: boolean;
  /** React Native outline ViewStyle when focused and enabled, otherwise undefined. */
  focusStyle: ViewStyle | undefined;
  /** Focus handler to attach to the focusable control. */
  onFocus: NonNullable<PressableProps['onFocus']>;
  /** Blur handler to attach to the focusable control. */
  onBlur: NonNullable<PressableProps['onBlur']>;
}

/**
 * Shared keyboard and switch focus ring backed by `colors.focus`.
 * Renders a 2 dp solid outline separated by `offset` (default 2 dp) so the ring maintains >= 3:1 contrast
 * against bg, surface, and surfaceRaised even on filled cyan or lime controls.
 * Uses `outline*` properties without animation or borderWidth changes to avoid layout shift and honour reduce motion.
 */
export function useFocusRing(options: UseFocusRingOptions = {}): FocusRingResult {
  const {
    disabled = false,
    onFocus: callerOnFocus,
    onBlur: callerOnBlur,
    borderRadius,
    offset = DEFAULT_FOCUS_RING_OFFSET,
  } = options;
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (disabled) setFocused(false);
  }, [disabled]);

  const onFocus = useCallback<NonNullable<PressableProps['onFocus']>>(
    (e) => {
      if (!disabled) setFocused(true);
      callerOnFocus?.(e);
    },
    [disabled, callerOnFocus],
  );

  const onBlur = useCallback<NonNullable<PressableProps['onBlur']>>(
    (e) => {
      setFocused(false);
      callerOnBlur?.(e);
    },
    [callerOnBlur],
  );

  const active = focused && !disabled;

  const focusStyle = useMemo<ViewStyle | undefined>(() => {
    if (!active) return undefined;
    return {
      outlineWidth: FOCUS_RING_WIDTH,
      outlineStyle: 'solid',
      outlineColor: colors.focus,
      outlineOffset: offset,
      ...(typeof borderRadius === 'number' ? { borderRadius } : undefined),
    };
  }, [active, colors.focus, offset, borderRadius]);

  return { focused: active, focusStyle, onFocus, onBlur };
}

import { useEffect } from 'react';
import { Platform } from 'react-native';
import { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useKeyboardInset } from '../assistant/useKeyboardInset';
import { useMotion } from './useMotion';

/**
 * Bottom padding that follows the on-screen keyboard on Android, where edge-to-edge means the window is not resized
 * for it. A scrolling body padded by it shrinks by what the keyboard covers, so its last field and button stay
 * reachable. Put `ref` on an outer flex: 1 view that never gets the padding, so its measured bottom stays put while
 * the padding moves, and `style` on the view inside it. The keyboard event arrives once the keyboard is already up,
 * so the padding eases in instead of jumping; with Reduce motion on it goes straight to the end.
 */
export function useKeyboardPad() {
  const android = Platform.OS === 'android';
  const { ref, inset } = useKeyboardInset(android);
  const kb = android ? inset : 0;
  const m = useMotion();
  const pad = useSharedValue(0);
  useEffect(() => {
    if (m.disabled) pad.value = kb;
    else pad.value = withTiming(kb, { duration: m.fast, easing: m.easing });
  }, [kb, m, pad]);
  const style = useAnimatedStyle(() => ({ paddingBottom: pad.value }));
  return { ref, style };
}

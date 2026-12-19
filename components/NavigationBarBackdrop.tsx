import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../context/ThemeContext';

/** Android 10 brought gesture navigation. Below it the bar is always the three buttons (or hidden). */
const LEGACY_BAR_MAX_API = 28;

/**
 * A solid strip behind the three-button navigation bar on Android 9 and older. The app draws edge-to-edge, so a list
 * scrolls under the bar, and those versions draw the buttons over the content with only a faint scrim: rows and
 * labels show through the buttons. The strip stops content at the bar. Screens already pad their last row by the same
 * inset, so nothing is cut off. It renders nothing where there is no bar to protect.
 */
export default function NavigationBarBackdrop() {
  const { colors } = useTheme();
  const bottom = useSafeAreaInsets().bottom;
  if (Platform.OS !== 'android' || Number(Platform.Version) > LEGACY_BAR_MAX_API || bottom <= 0) return null;
  return <View pointerEvents="none" style={[styles.strip, { height: bottom, backgroundColor: colors.bg }]} />;
}

const styles = StyleSheet.create({
  strip: { position: 'absolute', left: 0, right: 0, bottom: 0 },
});

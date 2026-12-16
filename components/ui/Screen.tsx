import React, { useMemo } from 'react';
import { Dimensions, PixelRatio, Platform, ScrollView, StyleSheet, Text, View, ViewStyle, StyleProp, useWindowDimensions } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../context/ThemeContext';
import { ThemeColors, spacing, type } from '../../constants/theme';
import { IconButton } from './IconButton';
import { ScreenTitleTrace } from '../debug/UiTraceHost';
import { uiTraceOn } from '../../utils/debug/uiTrace';

export interface ScreenProps {
  /** Leave it out to keep back and actions with no title, when the screen shows its own heading. */
  title?: string;
  /** What a screen reader says for the title, when it should say more than the title shows (a name and a state). */
  titleAccessibilityLabel?: string;
  onBack?: () => void;
  /** Right-side header actions (IconButtons). */
  actions?: React.ReactNode;
  scroll?: boolean;
  /**
   * Safe-area edges to pad. Default: all four, so a pushed screen's last buttons clear the system navigation bar
   * (the app draws edge-to-edge, so the bar overlaps the bottom of the window). Tab screens and screens that pad the bottom
   * themselves pass EDGES_NO_BOTTOM.
   */
  edges?: ('top' | 'bottom' | 'left' | 'right')[];
  contentStyle?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
  testID?: string;
}

/** The tab bar owns the bottom inset, so a tab screen leaves that edge out. */
export const EDGES_NO_BOTTOM: NonNullable<ScreenProps['edges']> = ['top', 'left', 'right'];
const EDGES_ALL: NonNullable<ScreenProps['edges']> = ['top', 'left', 'right', 'bottom'];

/**
 * Bottom padding for a bar or list end that a screen draws itself (the screen leaves the bottom edge out). The inset is the
 * height of the system navigation bar, so padding by it alone leaves the last control touching the bar; the extra
 * keeps it clear. The window reaches under that bar on every Android version, but Android 9 and older can report a
 * bottom inset of 0 while the three-button bar is showing. There the bar is the gap between the screen and the
 * window, which is read as a fallback. Larger gaps are a split-screen window, not a bar.
 */
const MAX_LEGACY_BAR_DP = 64;
export function useBottomBarPadding(): number {
  const inset = useSafeAreaInsets().bottom;
  const { height: windowH } = useWindowDimensions();
  let bar = inset;
  if (inset === 0 && Platform.OS === 'android' && Number(Platform.Version) < 30) {
    const gap = Dimensions.get('screen').height - windowH;
    if (gap > 0 && gap <= MAX_LEGACY_BAR_DP) bar = PixelRatio.roundToNearestPixel(gap);
  }
  return bar + spacing.sm;
}

export function Screen({
  title,
  titleAccessibilityLabel,
  onBack,
  actions,
  scroll = false,
  edges = EDGES_ALL,
  contentStyle,
  children,
  testID,
}: ScreenProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const hasHeader = !!title || !!onBack || !!actions;
  return (
    <SafeAreaView style={styles.root} edges={edges} testID={testID}>
      {uiTraceOn() ? <ScreenTitleTrace title={title} /> : null}
      {hasHeader ? (
        <View style={styles.header}>
          {onBack ? <IconButton icon="back" onPress={onBack} accessibilityLabel="Go back" /> : null}
          {title ? (
            <Text style={[styles.title, !onBack && styles.titleNoBack]} numberOfLines={1} accessibilityRole="header" accessibilityLabel={titleAccessibilityLabel}>
              {title}
            </Text>
          ) : (
            // No title: the screen draws its own heading below (a detail screen's name), and an empty
            // heading here would be a stop with nothing to read. The spacer keeps the actions on the right.
            <View style={styles.spacer} />
          )}
          <View style={styles.actions}>{actions}</View>
        </View>
      ) : null}
      {scroll ? (
        <ScrollView style={styles.fill} contentContainerStyle={contentStyle} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.fill, contentStyle]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: c.bg },
    fill: { flex: 1 },
    header: { minHeight: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.sm },
    title: { ...type.heading, fontSize: type.size.xl, color: c.text, flex: 1, marginLeft: spacing.xs },
    titleNoBack: { marginLeft: spacing.sm },
    spacer: { flex: 1 },
    actions: { flexDirection: 'row', alignItems: 'center' },
  });

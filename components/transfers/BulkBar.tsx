import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useTheme } from '../../context/ThemeContext';
import { ThemeColors, motion, radius, spacing, touch, type } from '../../constants/theme';
import { PixelIcon, PixelIconName } from '../PixelIcon';
import { LongName, PressableScale } from '../ui';
import { useMotion } from '../ui/useMotion';

// Rough width of one label character as a share of the font size, with a margin for wider fonts.
const CHAR_WIDTH_EM = 0.7;
const ACTION_LABELS = ['Pause', 'Resume', 'Delete'] as const;
const LONGEST_LABEL = Math.max(...ACTION_LABELS.map((label) => label.length));

export interface BulkBarProps {
  visible: boolean;
  disabled: boolean;
  onPause: () => void;
  onResume: () => void;
  onDelete: () => void;
  /** The one selected transfer's name, shown whole above the buttons. Null with none or several selected. */
  name?: string | null;
  /** The bar's height as it changes (it grows with the name), so the list can end above it. */
  onHeight?: (height: number) => void;
}

export function BulkBar({ visible, disabled, onPause, onResume, onDelete, name, onHeight }: BulkBarProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { width: windowW, fontScale } = useWindowDimensions();
  const m = useMotion();

  const [mounted, setMounted] = useState(visible);
  const translateY = useSharedValue(visible ? 0 : spacing.lg);
  const opacity = useSharedValue(visible ? 1 : 0);
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  // Keep the last single-item name while sliding out so the strip does not vanish before the bar leaves.
  const lastName = useRef(name);
  if (visible) lastName.current = name;
  const shownName = visible ? name : lastName.current;

  const finishExit = useCallback(() => {
    if (!visibleRef.current) setMounted(false);
  }, []);

  useEffect(() => {
    if (visible) {
      if (!mounted) {
        setMounted(true);
        if (!m.disabled) {
          translateY.value = spacing.lg;
          opacity.value = 0;
        }
      }
      cancelAnimation(translateY);
      cancelAnimation(opacity);
      if (m.disabled) {
        translateY.value = 0;
        opacity.value = 1;
      } else {
        translateY.value = withTiming(0, { duration: m.base, easing: m.easing });
        opacity.value = withTiming(1, { duration: m.base, easing: m.easing });
      }
      return;
    }
    if (!mounted) return;
    cancelAnimation(translateY);
    cancelAnimation(opacity);
    if (m.disabled) {
      translateY.value = spacing.lg;
      opacity.value = 0;
      setMounted(false);
      return;
    }
    translateY.value = withTiming(spacing.lg, { duration: motion.duration.exit, easing: m.easing });
    opacity.value = withTiming(0, { duration: motion.duration.exit, easing: m.easing }, (finished) => {
      if (finished) scheduleOnRN(finishExit);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, m.disabled]);

  const barStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  if (!mounted) return null;

  // With a large font on a narrow phone the three words no longer fit side by side: the cells wrap into rows of equal
  // width (Pause and Resume on top, Delete centred under them) instead of cutting the words. The bar spans the window.
  const count = ACTION_LABELS.length;
  let perRow: number = count;
  let itemWidth = 0;
  if (fontScale > 1) {
    const inner = Math.max(0, windowW - 2 * spacing.lg);
    const cellNeeds = LONGEST_LABEL * CHAR_WIDTH_EM * type.size.sm * fontScale + 2 * spacing.xs;
    const fit = Math.max(1, Math.min(count, Math.floor((inner + spacing.sm) / (cellNeeds + spacing.sm))));
    perRow = Math.ceil(count / Math.ceil(count / fit));
    itemWidth = Math.floor((inner - (perRow - 1) * spacing.sm) / perRow);
  }
  const wrapped = perRow < count;

  const cell = (label: string, icon: PixelIconName, onPress: () => void, tint: string) => (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`${label} selected`}
      accessibilityState={{ disabled }}
      style={(pressed) => [
        styles.cell,
        // flexBasis, not width: the cell's flex: 1 would otherwise size it from 0 and ignore a width.
        wrapped && { flexGrow: 0, flexShrink: 0, flexBasis: itemWidth },
        pressed && styles.cellPressed,
        disabled && styles.cellDisabled,
      ]}
    >
      <PixelIcon name={icon} size={20} color={tint} />
      <Text style={[styles.label, { color: tint }]} numberOfLines={2}>
        {label}
      </Text>
    </PressableScale>
  );
  return (
    // The tab bar below already clears the system navigation bar, so no safe-area inset here.
    <Animated.View
      style={[styles.bar, barStyle]}
      pointerEvents={visible ? 'auto' : 'none'}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
      onLayout={onHeight && visible ? (e) => onHeight(Math.ceil(e.nativeEvent.layout.height)) : undefined}
    >
      {shownName ? (
        <View style={styles.nameStrip}>
          <LongName name={shownName} size="line" testID="bulk-bar-name" />
        </View>
      ) : null}
      <View style={[styles.cells, wrapped && styles.cellsWrapped]}>
        {cell('Pause', 'pause', onPause, colors.text)}
        {cell('Resume', 'play', onResume, colors.text)}
        {cell('Delete', 'trash', onDelete, colors.danger)}
      </View>
    </Animated.View>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    bar: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: c.surface,
      borderTopWidth: 1,
      borderTopColor: c.border,
    },
    nameStrip: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: c.border },
    cells: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
    cellsWrapped: { flexWrap: 'wrap', justifyContent: 'center' },
    cell: {
      flex: 1,
      minHeight: 52,
      minWidth: touch.min,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.xs,
      paddingVertical: spacing.xs,
      borderRadius: radius.md,
    },
    cellPressed: { backgroundColor: c.surfaceRaised },
    cellDisabled: { opacity: 0.4 },
    label: { ...type.bodyStrong, fontSize: type.size.sm, textAlign: 'center' },
  });

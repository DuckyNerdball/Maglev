import React, { useMemo, useRef, useState } from 'react';
import { LayoutChangeEvent, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { ThemeColors, radius, type, touch } from '../../constants/theme';
import { PixelIcon, type PixelIconName } from '../PixelIcon';
import { PressableScale } from './PressableScale';

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  accessibilityLabel?: string;
  /** A 20 dp Pixelarticons icon before the label. */
  icon?: PixelIconName;
  /**
   * A second tap target at the end of the segment, at least 44 dp wide, with a chevron-down. The label part still picks
   * the segment; this part runs `onPress` (for example, to open a list of choices) and never changes the value.
   */
  trailing?: { onPress: () => void; accessibilityLabel: string };
}

export interface SegmentedControlProps<T extends string> {
  /** 2 to 5 options. When a label does not fit its segment, the options stack in full-width rows of at least 44 dp. */
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel?: string;
  testID?: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
  testID,
}: SegmentedControlProps<T>) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { fontScale } = useWindowDimensions();
  // Side by side while every label fits its segment; one full-width row per option once any label would wrap.
  // The report carries the font size and labels it was made for, so it goes stale by itself when those change. A reset
  // in an effect would also run after the first layout and throw away a report that had just come in.
  const labelsKey = `${fontScale}|${options.map((o) => o.label).join('|')}`;
  const [wrappedAt, setWrappedAt] = useState<string | null>(null);
  const stack = wrappedAt === labelsKey;
  const wrap = () => setWrappedAt(labelsKey);
  // A stacked control keeps the width it was given, so a new width is the cue to try the row again. Side by side the
  // labels report by themselves.
  const width = useRef<number | null>(null);
  const onLayout = (e: LayoutChangeEvent) => {
    const w = Math.round(e.nativeEvent.layout.width);
    if (stack && width.current !== null && w !== width.current) setWrappedAt(null);
    width.current = w;
  };
  return (
    <View style={[styles.wrap, stack && styles.wrapStack]} onLayout={onLayout} accessibilityRole="radiogroup" accessibilityLabel={accessibilityLabel} testID={testID}>
      {options.map((o) => {
        const active = o.value === value;
        const color = active ? colors.onAccent : colors.textMuted;
        const face = (
          <>
            {o.icon ? <PixelIcon name={o.icon} size={20} color={color} /> : null}
            <Text
              style={[styles.label, { color }]}
              // Side by side a label that needs a second line (or breaks inside a word) is the cue to stack. onTextLayout
              // can report one line on the first pass, so the measured height is the second witness.
              onTextLayout={stack ? undefined : (e) => e.nativeEvent.lines.length > 1 && wrap()}
              onLayout={stack ? undefined : (e) => e.nativeEvent.layout.height > type.size.md * fontScale * 1.9 && wrap()}
            >
              {o.label}
            </Text>
          </>
        );
        const main = (
          <PressableScale
            onPress={() => !active && onChange(o.value)}
            haptic={active ? false : 'select'}
            accessibilityRole="radio"
            accessibilityLabel={o.accessibilityLabel ?? o.label}
            accessibilityState={{ selected: active, checked: active }}
            // Clipped inside styles.seg (overflow: 'hidden') when trailing is present; inset by 2 dp to stay unclipped.
            focusRingOffset={o.trailing ? -2 : 0}
            containerStyle={o.trailing ? styles.mainOuter : stack ? styles.segOuterStack : styles.segOuter}
            style={(pressed) => [styles.face, !o.trailing && (active ? styles.active : pressed && styles.pressed)]}
          >
            {face}
          </PressableScale>
        );
        if (!o.trailing) return <React.Fragment key={o.value}>{main}</React.Fragment>;
        // The segment's background sits on a wrapper so the label and the chevron read as one selected shape.
        // collapsable={false} keeps Android from flattening the wrapper while it draws nothing: re-creating it on
        // selection could drop its corner radius, so the selected Debrid side showed square corners.
        return (
          <View key={o.value} collapsable={false} style={[styles.seg, stack && styles.segStack, active && styles.active]}>
            {main}
            <PressableScale
              onPress={o.trailing.onPress}
              haptic="select"
              accessibilityRole="button"
              accessibilityLabel={o.trailing.accessibilityLabel}
              focusRingOffset={-2}
              containerStyle={styles.trailingOuter}
              style={styles.face}
            >
              <PixelIcon name="chevron-down" size={24} color={color} />
            </PressableScale>
          </View>
        );
      })}
    </View>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    wrap: {
      flexDirection: 'row',
      minHeight: touch.min,
      padding: 3, // design-exception: track inset 3 gives the active segment an even optical border with its radius
      gap: 3, // design-exception: track inset 3 gives the active segment an even optical border with its radius
      borderRadius: radius.md,
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
    },
    seg: { flex: 1, flexDirection: 'row', alignItems: 'center', borderRadius: radius.sm + 1, overflow: 'hidden', backgroundColor: 'transparent' },
    wrapStack: { flexDirection: 'column' },
    segOuter: { flex: 1 },
    segOuterStack: { alignSelf: 'stretch', minHeight: touch.min },
    segStack: { flex: 0, alignSelf: 'stretch', minHeight: touch.min },
    mainOuter: { flex: 1, alignSelf: 'stretch' },
    trailingOuter: { width: touch.min, alignSelf: 'stretch' },
    face: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: radius.sm + 1 }, // design-exception: icon-to-label gap tighter than spacing.sm so the Debrid segment fits a narrow phone
    active: { backgroundColor: c.accent },
    pressed: { backgroundColor: c.surfaceRaised },
    label: { ...type.bodyStrong, fontSize: type.size.md, flexShrink: 1 },
  });

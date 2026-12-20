import React, { useMemo } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { ThemeColors, spacing, touch, type } from '../../constants/theme';
import { PixelIcon } from '../PixelIcon';
import { PressableScale } from '../ui';

interface Props {
  label: string;
  /** Plain text value, muted. Ignored when `valueNode` is given. */
  value?: string;
  /** A value that sets its own colours, such as the speed (cyan down, lime up). */
  valueNode?: React.ReactNode;
  /** Makes the row tappable and shows a chevron. */
  onPress?: () => void;
  /** Set for a row that folds open (Speed): the chevron points down, and up while open. */
  expanded?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  disabled?: boolean;
  testID?: string;
}

/**
 * One fact on a detail page (Link, Saved to, Started, Speed): a label and its value on the page itself, with no box, no
 * icon tile and no divider. Rows are spaced by their own height so they stay 44 px to tap.
 */
export function InfoRow({ label, value, valueNode, onPress, expanded, accessibilityLabel, accessibilityHint, disabled, testID }: Props) {
  const { colors } = useTheme();
  const { fontScale } = useWindowDimensions();
  // Android stores 1.3 as a float32 (1.2999999), so the comparison leaves a little room below 1.3.
  const stack = fontScale >= 1.29;
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const valueEl = valueNode ?? (
    <Text style={[styles.value, stack && styles.valueStacked]} numberOfLines={stack ? undefined : 2}>
      {value}
    </Text>
  );
  const body = (
    <>
      {stack ? (
        <View style={styles.stackedBody}>
          <Text style={styles.label}>{label}</Text>
          <View style={styles.valueBoxStacked}>{valueEl}</View>
        </View>
      ) : (
        <>
          <Text style={styles.label}>{label}</Text>
          <View style={styles.valueBox}>{valueEl}</View>
        </>
      )}
      {onPress ? (
        <View style={expanded ? styles.flip : null}>
          <PixelIcon name={expanded === undefined ? 'chevron-right' : 'chevron-down'} size={16} color={colors.textMuted} />
        </View>
      ) : null}
    </>
  );
  if (!onPress) {
    return (
      <View style={[styles.row, stack && styles.rowStacked]} accessible accessibilityLabel={accessibilityLabel ?? `${label}, ${value ?? ''}`} testID={testID}>
        {body}
      </View>
    );
  }
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? `${label}, ${value ?? ''}`}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!disabled, ...(expanded === undefined ? null : { expanded }) }}
      style={(pressed) => [styles.row, stack && styles.rowStacked, pressed && styles.pressed, disabled && styles.disabled]}
    >
      {body}
    </PressableScale>
  );
}

/** The spaced column the rows sit in: a gap between them, never a line. */
export function InfoRows({ children }: { children: React.ReactNode }) {
  return <View style={styles0.rows}>{children}</View>;
}

const styles0 = StyleSheet.create({ rows: { gap: spacing.xs } });

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    row: { minHeight: touch.min, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    rowStacked: { paddingVertical: spacing.xs },
    // The press feedback that still shows with reduce motion on (the scale does not).
    pressed: { backgroundColor: c.surface },
    disabled: { opacity: 0.4 },
    stackedBody: { flex: 1, minWidth: 0, gap: 2 },
    label: { ...type.body, fontSize: type.size.base, color: c.text },
    valueBox: { flex: 1, alignItems: 'flex-end' },
    valueBoxStacked: { alignItems: 'flex-start' },
    value: { ...type.body, fontSize: type.size.md, color: c.textMuted, textAlign: 'right' },
    valueStacked: { textAlign: 'left' },
    flip: { transform: [{ scaleY: -1 }] },
  });

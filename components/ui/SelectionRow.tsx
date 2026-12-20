import React, { useMemo } from 'react';
import { StyleProp, StyleSheet, Text, TextStyle, View, ViewStyle } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { ThemeColors, alpha, radius, spacing, touch, type } from '../../constants/theme';
import { PixelIcon } from '../PixelIcon';
import { PressableScale } from './PressableScale';

export interface SelectionRowProps {
  /** Whether the row is checked. `'mixed'` shows a dash; pressing a mixed row checks it. */
  checked: boolean | 'mixed';
  onChange: (next: boolean) => void;
  /** Screen-reader label for the checkbox row. Defaults to title + subtitle. */
  accessibilityLabel?: string;
  accessibilityHint?: string;
  /** Primary row label (used when `children` is omitted). */
  title?: string;
  /** Secondary row label shown under `title`. */
  subtitle?: string;
  /** Use `type.mono` for the title (filenames, links). */
  titleMono?: boolean;
  /** Use `type.mono` for the subtitle (sizes, telemetry). */
  subtitleMono?: boolean;
  titleLines?: number;
  titleEllipsizeMode?: 'head' | 'middle' | 'tail' | 'clip';
  subtitleLines?: number;
  titleStyle?: StyleProp<TextStyle>;
  subtitleStyle?: StyleProp<TextStyle>;
  /** Custom body content instead of `title`/`subtitle`. */
  children?: React.ReactNode;
  /** Optional leading media or icon rendered inside the pressable area. */
  leading?: React.ReactNode;
  /** Independent trailing control (e.g. an IconButton) rendered outside the checkbox pressable. */
  trailing?: React.ReactNode;
  /** Checkbox placement inside the pressable row. Default `'leading'`. */
  checkboxPosition?: 'leading' | 'trailing';
  /** Hides the checkbox box while keeping its slot width (for non-tickable disabled rows). */
  hideCheckbox?: boolean;
  /** Renders the row as a bordered `surface` card (`radius.lg`) whose border turns accent when checked. */
  card?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  testID?: string;
  /** Ref to the row's pressable, e.g. to return screen-reader focus to it. */
  pressableRef?: React.Ref<any>;
}

/**
 * Full-row multi-select item. Wraps the checkbox visual, optional leading media/icon and text in one
 * `PressableScale` so TalkBack focuses the row once and tapping anywhere on the row toggles it.
 * Optional `trailing` actions sit outside the checkbox pressable so row buttons never toggle selection.
 */
export function SelectionRow({
  checked,
  onChange,
  accessibilityLabel,
  accessibilityHint,
  title,
  subtitle,
  titleMono = false,
  subtitleMono = false,
  titleLines,
  titleEllipsizeMode,
  subtitleLines,
  titleStyle,
  subtitleStyle,
  children,
  leading,
  trailing,
  checkboxPosition = 'leading',
  hideCheckbox = false,
  card = false,
  disabled = false,
  style,
  contentStyle,
  testID,
  pressableRef,
}: SelectionRowProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const isChecked = checked !== false;
  const label = accessibilityLabel ?? [title, subtitle].filter(Boolean).join(', ');

  const checkboxVisual = (
    <View
      style={[
        styles.boxSlot,
        !hideCheckbox && styles.box,
        !hideCheckbox && isChecked && styles.boxOn,
      ]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {!hideCheckbox && checked === 'mixed' ? (
        <PixelIcon name="minus" size={16} color={colors.onAccent} />
      ) : !hideCheckbox && checked ? (
        <PixelIcon name="check" size={16} color={colors.onAccent} />
      ) : null}
    </View>
  );

  return (
    <View
      style={[
        styles.outer,
        card && styles.card,
        isChecked && (card ? styles.cardSelected : styles.selected),
        disabled && styles.disabled,
        style,
      ]}
    >
      <PressableScale
        pressableRef={pressableRef}
        onPress={() => onChange(checked !== true)}
        disabled={disabled}
        scaleTo={0.99}
        haptic="select"
        testID={testID}
        accessibilityRole="checkbox"
        accessibilityLabel={label}
        accessibilityHint={accessibilityHint}
        accessibilityState={{ checked: checked === 'mixed' ? 'mixed' : checked, disabled }}
        containerStyle={styles.pressContainer}
        style={(pressed) => [
          styles.pressInner,
          trailing ? styles.pressWithTrailing : null,
          pressed && styles.pressed,
          contentStyle,
        ]}
      >
        {checkboxPosition === 'leading' ? checkboxVisual : null}
        {leading ? <View style={styles.leading}>{leading}</View> : null}
        <View style={styles.body}>
          {children ?? (
            <>
              {title !== undefined ? (
                <Text
                  style={[titleMono ? styles.titleMono : styles.title, titleStyle]}
                  numberOfLines={titleLines}
                  ellipsizeMode={titleEllipsizeMode}
                >
                  {title}
                </Text>
              ) : null}
              {subtitle ? (
                <Text
                  style={[subtitleMono ? styles.subtitleMono : styles.subtitle, subtitleStyle]}
                  numberOfLines={subtitleLines}
                >
                  {subtitle}
                </Text>
              ) : null}
            </>
          )}
        </View>
        {checkboxPosition === 'trailing' ? checkboxVisual : null}
      </PressableScale>
      {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
    </View>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    outer: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 56,
    },
    card: {
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: radius.lg,
      overflow: 'hidden',
    },
    selected: {
      backgroundColor: alpha(c.accent, 0.08),
    },
    cardSelected: {
      borderColor: c.accent,
      backgroundColor: alpha(c.accent, 0.08),
    },
    disabled: {
      opacity: 0.6,
    },
    pressContainer: {
      flex: 1,
      minWidth: 0,
      alignSelf: 'stretch',
    },
    pressInner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      minHeight: touch.min,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.sm,
    },
    pressWithTrailing: {
      paddingRight: spacing.sm,
    },
    pressed: {
      backgroundColor: c.surfaceRaised,
    },
    boxSlot: {
      width: 20,
      height: 20,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    box: {
      borderRadius: radius.sm,
      borderWidth: 1,
      borderColor: c.borderStrong,
      backgroundColor: 'transparent',
    },
    boxOn: {
      backgroundColor: c.accent,
      borderColor: c.accent,
    },
    leading: {
      flexShrink: 0,
      alignItems: 'center',
      justifyContent: 'center',
    },
    body: {
      flex: 1,
      minWidth: 0,
      justifyContent: 'center',
    },
    title: {
      ...type.body,
      fontSize: type.size.md,
      color: c.text,
    },
    titleMono: {
      ...type.mono,
      fontSize: type.size.md,
      color: c.text,
    },
    subtitle: {
      ...type.body,
      fontSize: type.size.sm,
      color: c.textMuted,
      marginTop: spacing.xs,
    },
    subtitleMono: {
      ...type.mono,
      fontSize: type.size.sm,
      color: c.textMuted,
      marginTop: spacing.xs,
    },
    trailing: {
      flexShrink: 0,
      paddingRight: spacing.xs,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });

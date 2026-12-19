import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { ThemeColors, radius, spacing, type, touch } from '../../constants/theme';
import { FocusAnchor, sectionKey } from '../settings/settingsFocus';
import { useFocusRing } from './useFocusRing';

export interface SectionHeaderProps {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  /** Small element after the title, such as a tag. */
  trailing?: React.ReactNode;
}

export function SectionHeader({ title, actionLabel, onAction, trailing }: SectionHeaderProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { focusStyle, onFocus, onBlur } = useFocusRing({ borderRadius: radius.sm });
  return (
    <FocusAnchor anchorKey={sectionKey(title)}>
      <View style={styles.row}>
        <Text style={styles.title} accessibilityRole="header" numberOfLines={1}>
          {title}
        </Text>
        {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
        {actionLabel && onAction ? (
          <Pressable
            onPress={onAction}
            focusable={true}
            onFocus={onFocus}
            onBlur={onBlur}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            accessibilityRole="button"
            accessibilityLabel={actionLabel}
            style={({ pressed }) => [styles.action, pressed && styles.pressed, focusStyle]}
          >
            <Text style={styles.actionText}>{actionLabel}</Text>
          </Pressable>
        ) : null}
      </View>
    </FocusAnchor>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    row: {
      minHeight: touch.min,
      flexDirection: 'row',
      alignItems: 'flex-end',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.lg,
      paddingBottom: spacing.sm,
    },
    title: {
      ...type.bodyStrong,
      fontSize: type.size.sm,
      color: c.textMuted,
      flexShrink: 1,
    },
    trailing: { marginLeft: spacing.sm, marginRight: 'auto' },
    action: { minHeight: 20, justifyContent: 'center' },
    pressed: { opacity: 0.6 },
    actionText: { ...type.bodyStrong, fontSize: type.size.sm, color: c.accentText },
  });

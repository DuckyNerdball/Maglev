import React, { memo, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '../ui/index';
import { useTheme } from '../../context/ThemeContext';
import { ThemeColors, spacing, type } from '../../constants/theme';
import { queueCopy } from '../../constants/copy';

interface NotStartedHeaderProps {
  count: number;
  /** False while rows are selected: the bulk bar owns the actions then. */
  canStart: boolean;
  busy: boolean;
  onStartAll: () => void;
}

/**
 * The line above the rows added with "Add to queue". It wraps instead of cutting at large text sizes. `onStartAll` must
 * keep its identity, so this only re-renders when the count or a flag changes, never on a telemetry tick.
 */
export const NotStartedHeader = memo(function NotStartedHeader({ count, canStart, busy, onStartAll }: NotStartedHeaderProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={styles.row}>
      <Text style={styles.title} accessibilityRole="header">
        {queueCopy.groupTitle(count)}
      </Text>
      {canStart ? <Button label={queueCopy.startAll} icon="play" variant="secondary" disabled={busy} onPress={onStartAll} accessibilityLabel={queueCopy.startAllLabel(count)} /> : null}
    </View>
  );
});

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
    title: { ...type.body, flexShrink: 1, fontSize: type.size.md, color: c.textMuted },
  });

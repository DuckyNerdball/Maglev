import React, { useMemo } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { useEngineTelemetry } from '../../context/EngineContext';
import { ThemeColors, radius, spacing, touch, type } from '../../constants/theme';
import { haptic } from '../../constants/haptics';
import { foundTray } from '../../constants/copy';
import { PressableScale } from '../ui';
import { activeLabel, activeSummary } from './foundTransfers';

export interface ActiveDownloadChipProps {
  onPress: () => void;
}

/**
 * Bottom-right active downloads pill shown over web pages. Subscribes to telemetry locally so
 * 1 Hz download ticks do not re-render BrowserScreen, mounted WebViews, or closed sheets.
 */
export const ActiveDownloadChip = React.memo(function ActiveDownloadChip({ onPress }: ActiveDownloadChipProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { downloads } = useEngineTelemetry();
  const active = useMemo(() => activeSummary(downloads), [downloads]);

  if (!active) return null;

  const label = activeLabel(active);
  return (
    <PressableScale
      onPress={() => {
        haptic('select');
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={foundTray.downloadingLabel(label)}
      style={styles.activeChip}
    >
      <Text style={styles.activeText} numberOfLines={1}>
        {label}
      </Text>
    </PressableScale>
  );
});

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    activeChip: {
      minHeight: touch.min,
      paddingHorizontal: spacing.md,
      justifyContent: 'center',
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: c.download,
      backgroundColor: c.surface,
      flexShrink: 1,
    },
    activeText: { ...type.mono, fontSize: type.size.sm, color: c.download },
  });

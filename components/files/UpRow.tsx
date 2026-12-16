import React, { memo, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { ThemeColors, radius, spacing, touch, type } from '../../constants/theme';
import { folderViewCopy as copy } from '../../constants/copy';
import { PixelIcon } from '../PixelIcon';
import { PressableScale } from '../ui';

interface Props {
  /** Name of the folder one level up, or "" for the top of the list. */
  parentName: string;
  onPress: () => void;
}

/** The first row inside a folder: ".." goes up one level. */
function UpRowBase({ parentName, onPress }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const line = parentName ? copy.backTo(parentName) : copy.backToAll;
  return (
    <PressableScale
      onPress={onPress}
      scaleTo={0.99}
      accessibilityRole="button"
      accessibilityLabel={copy.upLabel(parentName || 'all files')}
      style={styles.row}
    >
      <PixelIcon name="back" size={20} color={colors.textMuted} />
      <View style={styles.body}>
        <Text style={styles.name}>{copy.upTitle}</Text>
        <Text style={styles.line} numberOfLines={1}>{line}</Text>
      </View>
    </PressableScale>
  );
}

export const UpRow = memo(UpRowBase);

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      minHeight: 56,
      paddingHorizontal: spacing.md,
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: radius.md,
      marginBottom: spacing.sm,
    },
    body: { flex: 1, minHeight: touch.min, justifyContent: 'center' },
    name: { ...type.mono, fontSize: type.size.md, color: c.text },
    line: { ...type.mono, fontSize: type.size.xs, color: c.textMuted, marginTop: 2 },
  });

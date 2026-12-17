import React, { useMemo } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { saveToRowCopy } from '../../constants/copy';
import { ThemeColors, radius, spacing, touch, type } from '../../constants/theme';
import { PixelIcon } from '../PixelIcon';
import { Button } from '../ui';

/** Below this many dp of window width per unit of font scale, the path and the button no longer fit side by side. */
const STACK_BELOW = 260;

export interface SaveToRowProps {
  /** The short path to show, such as `Download/Maglev`, as the add screen already worked it out. */
  destination: string;
  /** The muted line under the path (sorting, "Only for this download"). */
  note?: string | null;
  onChange: () => void;
  /** While the add is running the folder can't change. */
  disabled?: boolean;
  /** Pass it only when a folder was picked for this add: it shows "Use default folder" and clears that pick. */
  onUseDefault?: () => void;
  /** A problem with the folder itself (picker failed, folder not direct). Shown under the row with an icon. */
  error?: string | null;
  /** No card around the row, for a sheet that already has its own surface. */
  plain?: boolean;
  /** Font of the label and the note: the add screens use mono, the options sheets use the body font. */
  textFont?: 'mono' | 'body';
}

/**
 * The "Save to" row on every add screen: the folder this add will use beside a Change button, a note line, and
 * "Use default folder" once a folder was picked for this add only. When the window is narrow for the font size
 * (width divided by font scale under 260 dp, the STACK_BELOW constant) the row stacks: the whole path wraps over as many lines as it
 * needs, then the note, then a full-width "Change folder", so no part of the path is cut.
 */
export function SaveToRow({ destination, note, onChange, disabled = false, onUseDefault, error, plain = false, textFont = 'mono' }: SaveToRowProps) {
  const { colors } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const styles = useMemo(() => makeStyles(colors, textFont), [colors, textFont]);
  const stacked = width / (fontScale || 1) < STACK_BELOW;
  const label = `${saveToRowCopy.title} ${destination}`;
  return (
    <View>
      <View style={[styles.row, !plain && styles.card, stacked && styles.rowStacked]}>
        <View style={stacked ? undefined : styles.text}>
          <Text style={[styles.meta, plain && styles.metaPlain]}>{saveToRowCopy.title}</Text>
          {stacked ? (
            <Text style={[styles.dest, plain && styles.destPlain]} textBreakStrategy="simple" accessibilityLabel={label}>
              {destination}
            </Text>
          ) : (
            <Text style={[styles.dest, plain && styles.destPlain]} numberOfLines={1} ellipsizeMode="middle" accessibilityLabel={label}>
              {destination}
            </Text>
          )}
          {note ? <Text style={styles.meta}>{note}</Text> : null}
        </View>
        {stacked ? (
          <View style={styles.changeStacked}>
            <Button label={saveToRowCopy.changeFolder} variant="secondary" fullWidth disabled={disabled} onPress={onChange} />
          </View>
        ) : (
          <Button label={saveToRowCopy.change} variant="secondary" disabled={disabled} onPress={onChange} />
        )}
      </View>
      {/* Always mounted, so a screen reader announces the text when it appears. */}
      <View accessibilityLiveRegion="polite">
        {error ? (
          <View style={styles.error}>
            <PixelIcon name="warning" size={20} color={colors.danger} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}
      </View>
      {onUseDefault ? (
        <View style={styles.useDefault}>
          <Button label={saveToRowCopy.useDefault} variant="ghost" disabled={disabled} onPress={onUseDefault} />
        </View>
      ) : null}
    </View>
  );
}

const makeStyles = (c: ThemeColors, font: 'mono' | 'body') =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    card: {
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: radius.md,
      padding: spacing.md,
      minHeight: touch.min,
    },
    rowStacked: { flexDirection: 'column', alignItems: 'stretch' },
    text: { flex: 1 },
    meta: { ...(font === 'mono' ? type.mono : type.body), fontSize: type.size.sm, color: c.textMuted },
    metaPlain: { marginTop: 2 },
    dest: { ...type.mono, fontSize: type.size.md, color: c.text, marginTop: 2 },
    destPlain: { marginTop: 0 },
    changeStacked: { marginTop: spacing.xs },
    error: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, marginTop: spacing.sm },
    errorText: { ...type.body, fontSize: type.size.md, color: c.danger, flex: 1 },
    useDefault: { alignSelf: 'flex-start', marginTop: spacing.xs },
  });

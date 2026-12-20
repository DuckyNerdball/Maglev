import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { partsRow } from '../../constants/copy';
import { ThemeColors, spacing, touch, type } from '../../constants/theme';
import { PART_CHOICES, type DownloadParts, type PartsDecided } from '../../utils/prefs/linkDownloads';
import { Chip, PressableScale, useNarrowText } from '../ui';

export interface PartsRowProps {
  /** The Settings value. */
  defaultParts: DownloadParts;
  /** The value picked for this download, or null while the default stands. */
  picked: DownloadParts | null;
  onPick: (n: DownloadParts) => void;
  /** Set when the file decides the count: one plain row with the reason and no Change. */
  decided?: PartsDecided | null;
  disabled?: boolean;
}

/**
 * Parts on Add a link, a plain row in the options list. "Parts" left, the value right, then a text button. Change opens
 * the same chips as Save to in place; a pick is for this download only and closes them. The Settings value is never changed here.
 */
export function PartsRow({ defaultParts, picked, onPick, decided = null, disabled = false }: PartsRowProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const narrow = useNarrowText();
  const [open, setOpen] = useState(false);
  const value = picked ?? defaultParts;

  const tag = decided ? partsRow.decided[decided] : picked != null ? partsRow.thisFile : partsRow.defaultTag;
  const read = decided ? partsRow.readDecided(1, partsRow.decided[decided]) : picked != null ? partsRow.readPicked(value) : partsRow.readDefault(value);
  const shown = decided ? 1 : value;

  // The value reads "Parts, 8, your default" as one sentence, so the title beside it is not read again on its own.
  const valueNode = (
    <View style={styles.valueWrap} accessible accessibilityLabel={read}>
      <Text style={styles.value}>
        <Text style={styles.number}>{shown}</Text>
        <Text style={styles.tag}>{` · ${tag}`}</Text>
      </Text>
    </View>
  );
  const changeNode = decided ? null : (
    <PressableScale
      onPress={() => setOpen((o) => !o)}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={open ? partsRow.close : partsRow.change}
      accessibilityState={{ expanded: open, disabled }}
      containerStyle={styles.changeHit}
      style={styles.change}
    >
      <Text style={styles.changeText}>{open ? partsRow.close : partsRow.change}</Text>
    </PressableScale>
  );

  return (
    <View style={styles.root}>
      {narrow ? (
        // Large text: Parts and Change share the first line, the value takes the next.
        <>
          <View style={styles.line}>
            <Text style={styles.title} importantForAccessibility="no">
              {partsRow.title}
            </Text>
            {changeNode}
          </View>
          {valueNode}
        </>
      ) : (
        <View style={styles.line}>
          <Text style={styles.title} importantForAccessibility="no">
              {partsRow.title}
            </Text>
          <View style={styles.spacer} />
          {valueNode}
          {changeNode}
        </View>
      )}
      {open && !decided ? (
        <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={partsRow.title}>
          {PART_CHOICES.map((n) => (
            <Chip
              key={n}
              role="radio"
              label={n === defaultParts ? partsRow.chipDefault(n) : String(n)}
              selected={n === value}
              disabled={disabled}
              onPress={() => {
                onPick(n);
                setOpen(false);
              }}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    root: { gap: spacing.sm },
    line: { flexDirection: 'row', alignItems: 'center', minHeight: touch.min, gap: spacing.md },
    spacer: { flex: 1 },
    title: { ...type.bodyStrong, fontSize: type.size.base, color: c.text, flexShrink: 1 },
    valueWrap: { flexShrink: 1, justifyContent: 'center', minHeight: touch.min },
    value: { fontSize: type.size.lg },
    number: { ...type.monoBold, fontSize: type.size.lg, color: c.text },
    tag: { ...type.body, fontSize: type.size.lg, color: c.textMuted },
    changeHit: { minHeight: touch.min, minWidth: touch.min, justifyContent: 'center', alignItems: 'flex-end' },
    change: { minHeight: touch.min, minWidth: touch.min, justifyContent: 'center', alignItems: 'flex-end' },
    changeText: { ...type.bodyStrong, fontSize: type.size.base, color: c.accentText },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  });

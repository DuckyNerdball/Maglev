import React, { memo, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { ThemeColors, radius, spacing, touch, type } from '../../constants/theme';
import { folderViewCopy as copy } from '../../constants/copy';
import { formatBytes } from '../../constants/format';
import type { TickState } from '../../utils/fileTree';
import { fileNameTextProps, useFileNameLines } from '../../utils/prefs/transfers';
import { PixelIcon } from '../PixelIcon';
import { PressableScale, ProgressBar } from '../ui';
import { ArrivalSlide } from '../ui/ArrivalSlide';
import { Checkbox } from '../detail/Checkbox';

interface Props {
  name: string;
  /** Size, file count and anything else the line after the name says, already worded. */
  line: string;
  /** Spoken in front of the line (a percent, "Done") and drawn coloured when `leadDone`. */
  lead?: string;
  leadDone?: boolean;
  state: TickState;
  /** The dashed, faded look. Default: nothing ticked. The torrent page's selection mode ticks for a different purpose, so it says it. */
  skipped?: boolean;
  /** A box at the start that ticks every file inside. Left out where folders are only opened (the torrent page). */
  showBox: boolean;
  onToggle: () => void;
  onPress: () => void;
  onLongPress?: () => void;
  /** Files of this folder that were deleted outside Maglev: "3 missing", in the danger colour after the line. */
  missing?: number;
  /** Selection mode on the torrent page: the card has an accent border while it is fully selected. */
  selected?: boolean;
  /** 0 to 1: the full-width bar under the row, for the torrent page. */
  progress?: number;
  resetKey?: string;
  paused?: boolean;
  /** The whole spoken label, built by the screen. */
  accessibilityLabel: string;
  boxLabel: string;
  arrivalIndex?: number;
}

/**
 * One folder in a file list. Tapping the row goes in; the box (where there is one) ticks every file inside, in every
 * folder below. Nothing ticked reads "Skipped" in the same dashed card a skipped file has.
 */
function FolderRowBase({
  name,
  line,
  lead,
  leadDone = false,
  state,
  skipped: skippedProp,
  showBox,
  onToggle,
  onPress,
  onLongPress,
  selected = false,
  missing = 0,
  progress,
  resetKey,
  paused = false,
  accessibilityLabel,
  boxLabel,
  arrivalIndex,
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [nameLines] = useFileNameLines();
  const skipped = skippedProp ?? state === 'none';
  return (
    <ArrivalSlide index={arrivalIndex}>
      <View style={[styles.card, skipped && styles.cardSkipped, selected && styles.cardSelected]}>
        <View style={styles.row}>
          {showBox ? <Checkbox checked={state === 'all' ? true : state === 'some' ? 'mixed' : false} onChange={onToggle} accessibilityLabel={boxLabel} /> : null}
          <PressableScale
            style={[styles.press, !showBox && styles.pressNoBox]}
            scaleTo={0.99}
            onPress={onPress}
            onLongPress={onLongPress}
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel}
            accessibilityHint={copy.openFolder}
          >
            <PixelIcon name="folder" size={20} color={skipped ? colors.textFaint : colors.textMuted} />
            <View style={styles.body}>
              <Text style={[styles.name, skipped && styles.nameOff]} {...fileNameTextProps(nameLines)}>
                {name}
              </Text>
              <Text style={styles.line} numberOfLines={1}>
                {lead ? <Text style={leadDone ? styles.leadDone : undefined}>{lead}</Text> : null}
                {lead ? ' · ' : ''}
                {line}
                {missing > 0 ? <Text style={styles.missing}>{` · ${copy.missing(missing)}`}</Text> : null}
              </Text>
            </View>
            <PixelIcon name="chevron-right" size={20} color={colors.textMuted} />
          </PressableScale>
        </View>
        {progress !== undefined && !skipped && progress < 1 ? (
          <View style={styles.bar}>
            <ProgressBar progress={progress} tone={paused ? 'paused' : 'download'} resetKey={resetKey ?? name} accessibilityLabel={`${Math.floor(progress * 100)} percent`} />
          </View>
        ) : null}
      </View>
    </ArrivalSlide>
  );
}

export const FolderRow = memo(FolderRowBase);

/** "42.0 GB · 18 files", "37.8 of 42.0 GB · 17 of 18 files" or "Skipped · 27.4 GB · 3 files". */
export function folderLine(totalBytes: number, ticked: { count: number; bytes: number }, fileCount: number, sizesKnown = true, noun?: string): { line: string; skipped: boolean } {
  const total = formatBytes(totalBytes);
  const files = (n: number) => (noun ? `${n} ${noun}` : copy.files(n));
  const filesOf = (k: number, n: number) => (noun ? `${k} of ${n} ${noun}` : copy.filesOf(k, n));
  const size = (s: string) => (sizesKnown ? [s] : []);
  if (ticked.count === 0) return { line: [copy.skipped, ...size(total), files(fileCount)].join(' · '), skipped: true };
  if (ticked.count === fileCount) return { line: [...size(total), files(fileCount)].join(' · '), skipped: false };
  const part = sizesKnown ? [`${formatBytes(ticked.bytes)} of ${total}`] : [];
  return { line: [...part, filesOf(ticked.count, fileCount)].join(' · '), skipped: false };
}

/** The torrent page's line: what is wanted of the folder ("37.8 GB · 17 of 18 files"), or "Skipped · 27.4 GB · 3 files". */
export function folderDoneLine(totalBytes: number, ticked: { count: number; bytes: number }, fileCount: number, noun?: string): { line: string; skipped: boolean } {
  const files = (n: number) => (noun ? `${n} ${noun}` : copy.files(n));
  const filesOf = (k: number, n: number) => (noun ? `${k} of ${n} ${noun}` : copy.filesOf(k, n));
  if (ticked.count === 0) return { line: [copy.skipped, formatBytes(totalBytes), files(fileCount)].join(' · '), skipped: true };
  return { line: [formatBytes(ticked.bytes), ticked.count === fileCount ? files(fileCount) : filesOf(ticked.count, fileCount)].join(' · '), skipped: false };
}

/** What a screen reader says for a folder row: "Season 1, folder, 18 files, all ticked". */
export function folderSpoken(name: string, fileCount: number, ticked: number, extra?: string, noun?: string, words: 'ticked' | 'wanted' = 'ticked'): string {
  const w = words === 'wanted' ? copy.wanted : copy.ticked;
  const state = ticked === fileCount ? w.all : ticked === 0 ? w.none : w.some(ticked, fileCount);
  return [name, copy.folderWord, noun ? `${fileCount} ${noun}` : copy.files(fileCount), state, extra].filter(Boolean).join(', ');
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    card: {
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: radius.md,
      marginBottom: spacing.sm,
      paddingLeft: spacing.xs,
    },
    cardSkipped: { backgroundColor: 'transparent', borderStyle: 'dashed', opacity: 0.6 },
    cardSelected: { borderColor: c.accent },
    row: { flexDirection: 'row', alignItems: 'center', minHeight: 56 },
    press: {
      flex: 1,
      minHeight: touch.min,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingRight: spacing.md,
      paddingVertical: spacing.sm,
    },
    pressNoBox: { paddingLeft: spacing.sm },
    body: { flex: 1 },
    name: { ...type.mono, fontSize: type.size.md, color: c.text },
    nameOff: { color: c.textMuted },
    line: { ...type.mono, fontSize: type.size.xs, color: c.textMuted, marginTop: 2 },
    leadDone: { color: c.success },
    missing: { color: c.danger },
    bar: { paddingHorizontal: spacing.sm, paddingBottom: spacing.sm },
  });

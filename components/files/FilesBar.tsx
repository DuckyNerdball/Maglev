import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { ThemeColors, radius, spacing, type } from '../../constants/theme';
import { addTorrentFilterCopy, folderViewCopy as copy } from '../../constants/copy';
import type { TickState } from '../../utils/fileTree';
import { Button, IconButton, TextField } from '../ui';
import { Checkbox } from '../detail/Checkbox';
import type { FileBrowser } from './useFileBrowser';
import { FilesSortSheet } from './FilesSortSheet';

interface Props {
  browser: FileBrowser<any>;
  /** The box's state over what is visible (the folder, or the matches), worked out by the screen from its own ticks. */
  boxState: TickState;
  onBox: () => void;
  title: string;
  subtitle?: string;
  subtitleTone?: 'muted' | 'warn' | 'bad';
  /** Search and sort need two files or more. */
  canSearch: boolean;
  searchTestID?: string;
  /** The screen's own tools under the bar: the room-left bar, Biggest first, Check again. */
  children?: React.ReactNode;
}

/**
 * The summary card over a file list: a box that ticks what is visible, how much is picked, and the search and sort
 * buttons. It replaces the All and None buttons, the filter box and the extension chips.
 */
export function FilesBar({ browser, boxState, onBox, title, subtitle, subtitleTone = 'muted', canSearch, searchTestID, children }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { view, filtering } = browser;
  const boxLabel = filtering
    ? boxState === 'all' ? addTorrentFilterCopy.deselectAllMatching : addTorrentFilterCopy.selectAllMatching
    : browser.dirLabel
      ? boxState === 'all' ? copy.deselectAllIn(browser.dirLabel) : copy.selectAllIn(browser.dirLabel)
      : boxState === 'all' ? addTorrentFilterCopy.deselectAll : addTorrentFilterCopy.selectAll;
  const toneColor = subtitleTone === 'bad' ? colors.danger : subtitleTone === 'warn' ? colors.warning : colors.textMuted;
  const kindWord = browser.show ? copy.kinds[browser.show] : null;
  const matchLine = filtering ? [copy.matches(view.matched.length), kindWord ? copy.only(kindWord) : null].filter(Boolean).join(' · ') : null;

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Checkbox
          checked={boxState === 'all' ? true : boxState === 'some' ? 'mixed' : false}
          onChange={onBox}
          disabled={view.visible.length === 0}
          accessibilityLabel={boxLabel}
        />
        <View style={styles.body}>
          <Text style={styles.title}>{title}</Text>
          {subtitle ? <Text style={[styles.sub, { color: toneColor }]}>{subtitle}</Text> : null}
        </View>
        {canSearch ? (
          <>
            <IconButton
              icon="search"
              selected={browser.searchOpen}
              onPress={browser.toggleSearch}
              accessibilityLabel={browser.searchOpen ? copy.closeSearch : copy.search}
              testID={searchTestID ? `${searchTestID}-button` : undefined}
            />
            <IconButton icon="sort" dot={browser.active} onPress={() => browser.setSortOpen(true)} accessibilityLabel={copy.sort} />
          </>
        ) : null}
      </View>

      {canSearch && browser.searchOpen ? (
        <View style={styles.field}>
          <TextField
            leadingIcon="search"
            clearable
            clearLabel={addTorrentFilterCopy.clear}
            size="lg"
            mono
            autoFocus
            value={browser.query}
            onChangeText={browser.setQuery}
            placeholder={addTorrentFilterCopy.placeholder}
            returnKeyType="search"
            accessibilityLabel={addTorrentFilterCopy.label}
            testID={searchTestID}
          />
        </View>
      ) : null}

      {matchLine ? (
        <View style={styles.matchRow}>
          <Text style={styles.match} accessibilityLiveRegion="polite">{matchLine}</Text>
          <Button label={copy.clear} variant="ghost" accessibilityLabel={copy.clearLabel} onPress={browser.clearFilter} />
        </View>
      ) : null}

      {children}

      <FilesSortSheet
        visible={browser.sortOpen}
        onClose={() => browser.setSortOpen(false)}
        sort={browser.sort}
        onSort={browser.setSort}
        show={browser.show}
        onShow={browser.setShow}
        counts={view.counts}
      />
    </View>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    card: {
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: radius.lg,
      paddingLeft: spacing.xs,
      paddingRight: spacing.sm,
      paddingBottom: spacing.sm,
      gap: spacing.sm,
    },
    head: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
    body: { flex: 1, paddingVertical: spacing.sm, gap: 2 },
    title: { ...type.mono, fontSize: type.size.md, color: c.text },
    sub: { ...type.body, fontSize: type.size.sm },
    field: { paddingLeft: spacing.sm },
    matchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, paddingLeft: spacing.md },
    match: { ...type.mono, fontSize: type.size.sm, color: c.textMuted, flexShrink: 1 },
  });

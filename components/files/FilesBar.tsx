import React, { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { ThemeColors, spacing, touch, type } from '../../constants/theme';
import { addTorrentFilterCopy, folderViewCopy as copy } from '../../constants/copy';
import type { TickState } from '../../utils/fileTree';
import { Button, IconButton, TextField } from '../ui';
import type { TextFieldRef } from '../ui/TextField';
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
  /** The select-all box. Default on. The torrent page shows it only in selection mode, where it means "select". */
  showBox?: boolean;
  /** The screen's own tools under the bar: the room-left bar, Biggest first, Check again. */
  children?: React.ReactNode;
}

/**
 * The summary bar over a file list, on the screen background so it reads as a control and not as one more file: a box that ticks what is visible, how much is picked, and the search and sort
 * buttons. It replaces the All and None buttons, the filter box and the extension chips.
 */
export function FilesBar({ browser, boxState, onBox, title, subtitle, subtitleTone = 'muted', canSearch, searchTestID, showBox = true, children }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { view, filtering } = browser;
  // A Show chip on its own keeps the folders: the box and the counts then belong to the folder being looked at.
  const inFolder = !view.flat && view.dir !== '';
  const boxLabel = filtering && !inFolder
    ? boxState === 'all' ? addTorrentFilterCopy.deselectAllMatching : addTorrentFilterCopy.selectAllMatching
    : browser.dirLabel
      ? boxState === 'all' ? copy.deselectAllIn(browser.dirLabel) : copy.selectAllIn(browser.dirLabel)
      : boxState === 'all' ? addTorrentFilterCopy.deselectAll : addTorrentFilterCopy.selectAll;
  const toneColor = subtitleTone === 'bad' ? colors.danger : subtitleTone === 'warn' ? colors.warning : colors.textMuted;
  const kindWord = browser.show ? copy.kinds[browser.show] : null;
  const hasQuery = browser.query.trim().length > 0;
  const matchLine = filtering
    ? [hasQuery ? copy.matches(inFolder ? view.visible.length : view.matched.length) : null, kindWord ? copy.only(kindWord) : null].filter(Boolean).join(' · ')
    : null;
  const searching = canSearch && browser.searchOpen;
  // autoFocus is unreliable inside a list header on Android, so focus once the field has mounted and the layout settled.
  const fieldRef = useRef<TextFieldRef>(null);
  useEffect(() => {
    if (!searching) return undefined;
    const t = setTimeout(() => fieldRef.current?.focus(), 60);
    return () => clearTimeout(t);
  }, [searching]);

  return (
    <View style={styles.bar}>
      <View style={styles.head}>
        {showBox ? (
          <Checkbox
            checked={boxState === 'all' ? true : boxState === 'some' ? 'mixed' : false}
            onChange={onBox}
            disabled={view.visible.length === 0}
            accessibilityLabel={boxLabel}
          />
        ) : (
          <View style={styles.glyphSpacer} />
        )}
        {searching ? (
          <View style={styles.field}>
            <TextField
              leadingIcon="search"
              clearable
              clearLabel={addTorrentFilterCopy.clear}
              size="lg"
              mono
              ref={fieldRef}
              value={browser.query}
              onChangeText={browser.setQuery}
              placeholder={addTorrentFilterCopy.placeholder}
              returnKeyType="search"
              accessibilityLabel={addTorrentFilterCopy.label}
              testID={searchTestID}
            />
          </View>
        ) : (
          <View style={styles.body}>
            <Text style={styles.title}>{title}</Text>
            {subtitle ? <Text style={[styles.sub, { color: toneColor }]}>{subtitle}</Text> : null}
          </View>
        )}
        {canSearch ? (
          <>
            <IconButton
              icon={searching ? 'close' : 'search'}
              selected={searching}
              onPress={browser.toggleSearch}
              accessibilityLabel={browser.searchOpen ? copy.closeSearch : copy.search}
              testID={searchTestID ? `${searchTestID}-button` : undefined}
            />
            <IconButton icon="sort" dot={browser.active} onPress={() => browser.setSortOpen(true)} accessibilityLabel={copy.sort} />
          </>
        ) : null}
      </View>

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
    // No fill, border or radius: the bar sits on the screen. Its left inset is a file card's border plus padding, so the
    // title lines up with the file names below (the box takes the place of a row's checkbox, the spacer that of its glyph). The right inset matches, and the
    // children (room bar, tools) sit inside the same insets.
    bar: { paddingHorizontal: 1 + spacing.sm, gap: spacing.xs },
    head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 56 },
    body: { flex: 1, justifyContent: 'center', gap: 2 },
    title: { ...type.mono, fontSize: type.size.md, color: c.text },
    sub: { ...type.body, fontSize: type.size.sm },
    field: { flex: 1, justifyContent: 'center' },
    // Same width as the glyph column of a file row.
    glyphSpacer: { width: 28 },
    matchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
    match: { ...type.mono, fontSize: type.size.sm, color: c.textMuted, flexShrink: 1 },
  });

import React, { useMemo, useRef, useState } from 'react';
import { FlatList, Image, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { sanitizeFileName, type FoundItem } from 'maglev-engine';
import { useTheme } from '../../context/ThemeContext';
import { useEngineActions, useEngineTelemetry } from '../../context/EngineContext';
import { ThemeColors, radius, spacing, type, touch } from '../../constants/theme';
import { haptic } from '../../constants/haptics';
import { banners, empty, foundTray, notices } from '../../constants/copy';
import { useBrowserPrefs } from '../../utils/prefs/browser';
import { PixelIcon, PixelIconName } from '../PixelIcon';
import { Button, Chip, EmptyBlock, PressableScale, Sheet } from '../ui';
import { useFoundSize, useKnownFiles } from './useFoundSize';
import { isMeaninglessFileName, preferredFoundFileName, stripSiteSuffix, usablePageTitle } from './defaultName';
import { BATCH_CAP, allSelected, canSelect, selectAllIds, toggleSelected } from './foundBatch';
import { FILTER_LABEL, chosenFilter, countByKind, defaultFilter, effectiveFilter, foundDetail, foundSizeLabel, isInstaller, pageKeyOf, sortFound, sourceLabel, splitSmall, streamHostLabel, visibleFilters, type FoundFilter } from './foundFilter';
import { matchTransfers } from './foundTransfers';
import { connectionTest } from '../../constants/copy';
import { debugActionsOn } from '../../utils/debug/uiTrace';
import { ConnectionTestPanel } from './ConnectionTestPanel';

const KIND_ICON: Record<FoundItem['kind'], PixelIconName> = {
  video: 'file-video',
  audio: 'file-audio',
  image: 'file-image',
  document: 'file-doc',
  other: 'file',
};

function iconFor(item: FoundItem): PixelIconName {
  if (item.stream) return 'stream';
  if (isInstaller(item)) return 'file-app';
  return KIND_ICON[item.kind];
}

function Row({
  item,
  userAgent,
  onPress,
  onLongPress,
  onRemove,
  onTest,
  inTransfers = false,
  selecting = false,
  checked = false,
  small = false,
}: {
  /** A small file kept on the list only because it was listed when the tray opened (or because the user showed small files). */
  small?: boolean;
  /** Selection mode: the row shows a box instead of Remove, and a tap ticks it. */
  selecting?: boolean;
  checked?: boolean;
  item: FoundItem;
  /** The file is already a download in Transfers: the row says so and a tap opens it. */
  inTransfers?: boolean;
  userAgent: string;
  onPress: () => void;
  onLongPress: () => void;
  onRemove: () => void;
  /** Pull request builds only: "Test this download's connection" for this file. */
  onTest?: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { probeStream } = useEngineActions();
  const [thumbFailed, setThumbFailed] = useState(false);
  const installer = isInstaller(item);
  // While ticking, a stream can't be ticked (it is saved from its own sheet): it is dimmed and takes no tap.
  const unavailable = selecting && !canSelect(item);
  const probed = useFoundSize(item, userAgent, probeStream);
  const detail = foundDetail({ ...item, height: item.height ?? probed.height });
  const sizeText = foundSizeLabel(probed);
  // A page's title ends with its site ("Me at the zoo - YouTube"); the row's line already names the site, so the name drops it once.
  // A file with no real name of its own (`videoplayback`) shows the page-title name the download sheet and Transfers give it.
  const [{ nameFilesAfterPage }] = useBrowserPrefs();
  const titled = !item.stream && nameFilesAfterPage
    ? preferredFoundFileName({ pageTitle: item.pageTitle, itemName: item.name, pageUrl: item.pageUrl, mime: item.mime, video: item.kind === 'video', titleFirst: true })
    : '';
  // Until the sheet's probe tells the file's type there may be no extension to add, so the row shows the page title alone.
  const titleOnly =
    !item.stream && nameFilesAfterPage && (!titled || titled === item.name) && isMeaninglessFileName(item.name)
      ? stripSiteSuffix(usablePageTitle(item.pageTitle, item.pageUrl), item.pageUrl)
      : '';
  // Cleaned the way the download is saved, so the row shows the name the file will get.
  const shownName = item.stream
    ? stripSiteSuffix(item.name, item.pageUrl)
    : titled && titled !== item.name
      ? sanitizeFileName(titled)
      : titleOnly
        ? sanitizeFileName(titleOnly)
        : item.name;
  const meta = [sizeText, detail, streamHostLabel({ ...item, height: item.height ?? probed.height }), sourceLabel(item, shownName)].filter(Boolean).join(' · ');
  return (
    <View style={styles.rowWrap}>
      <PressableScale
        onPress={onPress}
        onLongPress={onLongPress}
        disabled={unavailable}
        accessibilityRole="button"
        accessibilityLabel={`${shownName}, ${meta}${small ? `, ${foundTray.smallTag}` : ''}${inTransfers ? `, ${foundTray.inTransfers}` : ''}`}
        accessibilityHint={selecting ? undefined : 'Long-press to select several files'}
        accessibilityState={selecting ? (unavailable ? { disabled: true } : { checked }) : undefined}
        style={[styles.row, unavailable && styles.rowUnavailable]}
        containerStyle={styles.rowMain}
      >
        <View style={[styles.thumb, selecting && checked && styles.thumbChecked]}>
          {selecting && !unavailable ? (
            <PixelIcon name={checked ? 'check' : 'checkbox-empty'} size={20} color={checked ? colors.accentText : colors.textMuted} />
          ) : item.kind === 'image' && !thumbFailed ? (
            <Image source={{ uri: item.url }} style={styles.thumbImage} resizeMode="cover" onError={() => setThumbFailed(true)} />
          ) : (
            <PixelIcon name={iconFor(item)} size={20} color={installer ? colors.warning : colors.textMuted} />
          )}
        </View>
        <View style={styles.main}>
          <Text style={styles.name} numberOfLines={1}>
            {shownName}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {meta}
          </Text>
          {inTransfers ? <Text style={styles.tag}>{foundTray.inTransfers}</Text> : null}
          {small ? <Text style={styles.tag}>{foundTray.smallTag}</Text> : null}
          {installer ? (
            <Text style={styles.warning}>
              {banners.browser.installer.title}. {banners.browser.installer.body}
            </Text>
          ) : null}
        </View>
      </PressableScale>
      {selecting || !onTest ? null : (
        <PressableScale
          onPress={onTest}
          haptic="select"
          feedback="sink"
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={connectionTest.action(item.name)}
          style={styles.remove}
        >
          <PixelIcon name="network" size={20} color={colors.textMuted} />
        </PressableScale>
      )}
      {selecting ? null : (
        <PressableScale
          onPress={onRemove}
          haptic="select"
          feedback="sink"
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={foundTray.remove(item.name)}
          style={styles.remove}
        >
          <PixelIcon name="close" size={20} color={colors.textMuted} />
        </PressableScale>
      )}
    </View>
  );
}

export interface FoundTrayProps {
  visible: boolean;
  items: readonly FoundItem[];
  onClose: () => void;
  /** A file row was tapped. */
  onPick: (item: FoundItem) => void;
  /** A stream row (HLS or DASH) was tapped. */
  onPickStream: (item: FoundItem) => void;
  /** Removes one file from the list. */
  onRemove: (item: FoundItem) => void;
  /** Empties the list. */
  onClear: () => void;
  /** Forgets the list and scans the page again. */
  onScanAgain: () => void;
  /** The picked rows go to the batch sheet. */
  onDownloadSelected: (items: FoundItem[]) => void;
  /** A row tagged "In Transfers" was tapped. */
  onOpenTransfer?: (downloadId: string) => void;
  /** Set for 5 seconds after Remove or Clear. Shows a one-line Undo row. */
  undo?: { message: string } | null;
  onUndo?: () => void;
  /** The user agent the page used. Sent with size requests, like a download. */
  userAgent?: string;
}

interface FoundListProps {
  items: readonly FoundItem[];
  shown: readonly FoundItem[];
  picked: ReadonlySet<string> | null;
  setPicked: React.Dispatch<React.SetStateAction<ReadonlySet<string> | null>>;
  selecting: boolean;
  userAgent: string;
  /** Ids of small files that are still listed: they are marked, and leave at the next open or "Hide small". */
  smallIds: ReadonlySet<string>;
  maxHeight: number;
  onOpenTransfer?: (downloadId: string) => void;
  onPickStream: (item: FoundItem) => void;
  onPick: (item: FoundItem) => void;
  onRemove: (item: FoundItem) => void;
  onTest?: (item: FoundItem) => void;
}

/** The rows. Mounted only while the tray is open, so a closed tray reads no downloads. */
function FoundList({
  items,
  shown,
  picked,
  setPicked,
  selecting,
  userAgent,
  smallIds,
  maxHeight,
  onOpenTransfer,
  onPickStream,
  onPick,
  onRemove,
  onTest,
}: FoundListProps) {
  const { downloads } = useEngineTelemetry();
  const transfers = useMemo(() => matchTransfers(items, downloads), [items, downloads]);
  const extraData = useMemo(() => ({ picked, transfers, smallIds }), [picked, transfers, smallIds]);
  return (
    <FlatList
      data={shown}
      extraData={extraData}
      keyExtractor={(i) => i.id}
      style={{ maxHeight }}
      // Only rows near the screen are drawn, and only drawn rows look up their size, so a page with hundreds of links doesn't send hundreds of requests.
      initialNumToRender={10}
      maxToRenderPerBatch={6}
      windowSize={5}
      renderItem={({ item }) => (
        <Row
          item={item}
          userAgent={userAgent}
          inTransfers={transfers.has(item.id)}
          selecting={selecting}
          checked={picked?.has(item.id) ?? false}
          small={smallIds.has(item.id)}
          onPress={() => {
            if (picked) {
              if (canSelect(item)) setPicked(toggleSelected(picked, item.id));
              return;
            }
            const dl = transfers.get(item.id);
            if (dl && onOpenTransfer) onOpenTransfer(dl);
            else if (item.stream) onPickStream(item);
            else onPick(item);
          }}
          onLongPress={() => {
            if (!picked && canSelect(item)) setPicked(new Set([item.id]));
          }}
          onRemove={() => onRemove(item)}
          onTest={onTest ? () => onTest(item) : undefined}
        />
      )}
    />
  );
}

/** The files the page loaded or links to, filtered by kind. Tap a row to download it. */
export function FoundTray({ visible, items, onClose, onPick, onPickStream, onRemove, onClear, onScanAgain, onDownloadSelected, undo = null, onUndo, onOpenTransfer, userAgent = '' }: FoundTrayProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { showNotice } = useEngineActions();
  const { height } = useWindowDimensions();
  const [prefs, updatePrefs] = useBrowserPrefs();
  const [choice, setChoice] = useState<{ key: string; filter: FoundFilter } | null>(null);
  const [revealed, setRevealed] = useState<string | null>(null);
  const pageKey = useMemo(() => pageKeyOf(items), [items]);
  // What the rows looked up counts too: a link that only looks like a video is hidden once its size or page answer is known.
  const known = useKnownFiles();
  const small = useMemo(() => splitSmall(items, known.sizeOf, known.pageOf), [items, known]);
  const hiding = prefs.hideSmallFiles && revealed !== pageKey && small.hidden.length > 0;
  // The rows the list holds when it is opened. While it stays open a row never leaves it (it would jump under the
  // finger, and a screen reader loses its place); a file that turns out small is marked instead and leaves the next
  // time the list is opened, or when "Hide small" is tapped. New files may still be added.
  const pin = useRef<{ key: string; ids: Set<string> } | null>(null);
  if (!visible) pin.current = null;
  else if (!pin.current || pin.current.key !== pageKey) pin.current = { key: pageKey, ids: new Set((hiding ? small.shown : items).map((i) => i.id)) };
  const [, setPinTick] = useState(0);
  const repin = () => {
    pin.current = null;
    setPinTick((t) => t + 1);
  };
  const keep = pin.current?.ids;
  const hiddenIds = useMemo(() => new Set(small.hidden.map((i) => i.id)), [small]);
  const listed = useMemo(() => (hiding && keep ? items.filter((i) => keep.has(i.id) || !hiddenIds.has(i.id)) : hiding ? small.shown : items), [hiding, keep, items, small, hiddenIds]);
  // A file that arrives while the list is open is held too once it has been listed, so a later size answer can't pull it out.
  if (pin.current) for (const i of listed) pin.current.ids.add(i.id);
  // The one count: the same number as the Files button. Small files that are still listed are said apart.
  const countRule = prefs.hideSmallFiles ? small.shown.length : items.length;
  const smallListed = useMemo(() => new Set(prefs.hideSmallFiles ? listed.filter((i) => hiddenIds.has(i.id)).map((i) => i.id) : []), [prefs.hideSmallFiles, listed, hiddenIds]);
  const stale = hiding ? smallListed.size : 0;
  const counts = useMemo(() => countByKind(listed), [listed]);
  const active = effectiveFilter(chosenFilter(choice, pageKey) ?? defaultFilter(counts), counts);
  const shown = useMemo(() => sortFound(listed, active), [listed, active]);

  // null = not selecting. A long press on a row starts it.
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(null);
  const selecting = picked != null;
  const pickedItems = useMemo(() => (picked ? shown.filter((i) => picked.has(i.id)) : []), [picked, shown]);
  const selectable = useMemo(() => shown.filter(canSelect).length, [shown]);
  const everything = picked != null && allSelected(picked, shown);
  const stopSelecting = () => setPicked(null);
  // Pull request builds only: the row's connection test, shown in place of the list.
  const testOn = useMemo(() => debugActionsOn(), []);
  const [testing, setTesting] = useState<FoundItem | null>(null);
  const close = () => {
    setPicked(null);
    setTesting(null);
    onClose();
  };

  const copyLink = async (item: FoundItem) => {
    try {
      await Clipboard.setStringAsync(item.url);
      haptic('done');
      showNotice({ message: notices.browser.linkCopied }, 2500);
    } catch {
      haptic('fail');
      showNotice({ message: notices.browser.linkCopyFailed });
    }
  };

  return (
    <Sheet visible={visible} onClose={close} title={foundTray.title} subtitle={listed.length ? (smallListed.size > 0 ? foundTray.countWithSmall(countRule, smallListed.size) : foundTray.count(countRule)) : undefined} scroll={false}>
      {testing ? (
        <ConnectionTestPanel item={testing} userAgent={userAgent} onBack={() => setTesting(null)} />
      ) : (
        <>
          {undo ? (
            <View style={styles.undoRow} accessibilityLiveRegion="polite">
              <Text style={styles.undoText} numberOfLines={1}>
                {undo.message}
              </Text>
              <PressableScale onPress={onUndo} haptic="select" accessibilityRole="button" accessibilityLabel={foundTray.undo} style={styles.undoButton}>
                <Text style={styles.undoAction}>{foundTray.undo}</Text>
              </PressableScale>
            </View>
          ) : null}
          {items.length === 0 ? (
            <EmptyBlock
              icon="file"
              title={empty.browser.noFiles.title}
              body={empty.browser.noFiles.body}
              primary={{ label: foundTray.scanAgain, onPress: onScanAgain }}
            />
          ) : (
            <View>
              {selecting ? (
                <View style={styles.selectBar}>
                  <PressableScale
                    onPress={() => setPicked(everything ? new Set() : new Set(selectAllIds(shown)))}
                    haptic="select"
                    accessibilityRole="button"
                    style={styles.selectButton}
                  >
                    <Text style={styles.selectText}>{everything ? foundTray.selectNone : foundTray.selectAll}</Text>
                  </PressableScale>
                  {pickedItems.length === 1 ? (
                    <PressableScale onPress={() => void copyLink(pickedItems[0])} haptic="select" accessibilityRole="button" style={styles.selectButton}>
                      <Text style={styles.selectText}>{foundTray.copyLink}</Text>
                    </PressableScale>
                  ) : null}
                  <PressableScale onPress={stopSelecting} haptic="select" accessibilityRole="button" style={styles.selectButton}>
                    <Text style={styles.selectText}>{foundTray.cancelSelect}</Text>
                  </PressableScale>
                  <View style={styles.selectDownload}>
                    <Button
                      label={foundTray.downloadN(pickedItems.length)}
                      disabled={pickedItems.length === 0}
                      onPress={() => {
                        onDownloadSelected(pickedItems);
                        stopSelecting();
                      }}
                    />
                  </View>
                </View>
              ) : null}
              {selecting && picked && picked.size >= BATCH_CAP ? <Text style={styles.capNote}>{foundTray.capNote(BATCH_CAP)}</Text> : null}
              <View style={[styles.chipRow, selecting && styles.hidden]} pointerEvents={selecting ? 'none' : 'auto'} accessibilityElementsHidden={selecting} importantForAccessibility={selecting ? 'no-hide-descendants' : 'auto'}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll} contentContainerStyle={styles.chips} accessibilityRole="radiogroup">
                  {visibleFilters(counts).map((f) => (
                    <Chip key={f} role="radio" label={FILTER_LABEL[f]} count={counts[f]} selected={f === active} onPress={() => setChoice({ key: pageKey, filter: f })} />
                  ))}
                </ScrollView>
                {selectable >= 2 ? (
                  <PressableScale
                    onPress={() => setPicked(new Set())}
                    haptic="select"
                    accessibilityRole="button"
                    accessibilityLabel={foundTray.selectLabel}
                    style={styles.clear}
                  >
                    <Text style={styles.selectText}>{foundTray.select}</Text>
                  </PressableScale>
                ) : null}
                <PressableScale
                  onPress={onClear}
                  haptic="select"
                  accessibilityRole="button"
                  accessibilityLabel={foundTray.clearLabel}
                  style={styles.clear}
                >
                  <Text style={styles.clearText}>{foundTray.clear}</Text>
                </PressableScale>
              </View>
              <View style={styles.smallRow}>
                <Chip
                  label={foundTray.hideSmall}
                  selected={prefs.hideSmallFiles}
                  onPress={() => {
                    repin();
                    updatePrefs({ hideSmallFiles: !prefs.hideSmallFiles });
                    setRevealed(null);
                  }}
                />
                {small.hidden.length > 0 && prefs.hideSmallFiles ? (
                  <PressableScale
                    onPress={() => {
                      repin();
                      // Small files still listed: this tap takes them off. Otherwise it shows the hidden ones, or hides them again.
                      setRevealed(hiding && stale === 0 ? pageKey : null);
                    }}
                    haptic="select"
                    accessibilityRole="button"
                    accessibilityLabel={hiding ? (stale > 0 ? foundTray.hideNow(stale) : foundTray.showHidden(small.hidden.length)) : foundTray.hideAgain}
                    style={styles.hiddenButton}
                  >
                    <Text style={styles.hiddenText}>{hiding ? (stale > 0 ? foundTray.hideNow(stale) : foundTray.hidden(small.hidden.length)) : foundTray.hideAgain}</Text>
                  </PressableScale>
                ) : null}
              </View>
              <FoundList
                items={items}
                shown={shown}
                picked={picked}
                setPicked={setPicked}
                selecting={selecting}
                userAgent={userAgent}
                smallIds={smallListed}
                maxHeight={height * 0.55}
                onOpenTransfer={onOpenTransfer}
                onPickStream={onPickStream}
                onPick={onPick}
                onRemove={onRemove}
                onTest={testOn ? setTesting : undefined}
              />
              <PressableScale
                onPress={onScanAgain}
                haptic="select"
                accessibilityRole="button"
                accessibilityLabel={foundTray.scanAgainLabel}
                style={styles.scanAgain}
              >
                <PixelIcon name="retry" size={20} color={colors.accentText} />
                <Text style={styles.scanAgainText}>{foundTray.scanAgain}</Text>
              </PressableScale>
            </View>
          )}
        </>
      )}
    </Sheet>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    chipRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingBottom: spacing.md },
    chipScroll: { flex: 1 },
    chips: { flexDirection: 'row', gap: spacing.sm },
    clear: { minWidth: touch.min, minHeight: touch.min, paddingHorizontal: spacing.sm, alignItems: 'center', justifyContent: 'center' },
    clearText: { ...type.mono, fontSize: type.size.md, color: c.danger },
    // Wraps, so with large text on a narrow phone Download drops to its own line instead of running off the edge.
    selectBar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xs, paddingBottom: spacing.sm },
    selectButton: { minWidth: touch.min, minHeight: touch.min, paddingHorizontal: spacing.sm, alignItems: 'center', justifyContent: 'center' },
    selectText: { ...type.mono, fontSize: type.size.md, color: c.accentText },
    rowUnavailable: { opacity: 0.45 },
    selectDownload: { marginLeft: 'auto' },
    capNote: { ...type.mono, fontSize: type.size.sm, color: c.textMuted, paddingBottom: spacing.sm },
    hidden: { display: 'none' },
    thumbChecked: { backgroundColor: c.selBg, borderColor: c.selBorder },
    undoRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: touch.min, paddingBottom: spacing.sm },
    undoText: { ...type.body, flex: 1, minWidth: 0, fontSize: type.size.md, color: c.text },
    undoButton: { minWidth: touch.min, minHeight: touch.min, paddingHorizontal: spacing.sm, alignItems: 'center', justifyContent: 'center' },
    undoAction: { ...type.mono, fontSize: type.size.md, color: c.accentText },
    scanAgain: { minHeight: touch.min, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, marginTop: spacing.sm },
    scanAgainText: { ...type.mono, fontSize: type.size.md, color: c.accentText },
    smallRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingBottom: spacing.sm },
    hiddenButton: { minHeight: touch.min, paddingHorizontal: spacing.sm, justifyContent: 'center' },
    hiddenText: { ...type.mono, fontSize: type.size.sm, color: c.accentText },
    rowWrap: { flexDirection: 'row', alignItems: 'center' },
    rowMain: { flex: 1, minWidth: touch.min },
    row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
    remove: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center' },
    thumb: {
      width: 40,
      height: 40,
      borderRadius: radius.md,
      backgroundColor: c.surfaceRaised,
      borderWidth: 1,
      borderColor: c.border,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    thumbImage: { width: 40, height: 40 },
    main: { flex: 1, minWidth: touch.min },
    name: { ...type.mono, fontSize: type.size.md, color: c.text },
    meta: { ...type.mono, fontSize: type.size.sm, color: c.textMuted, marginTop: 2 },
    tag: { ...type.mono, fontSize: type.size.sm, color: c.accentText, marginTop: 2 },
    warning: { ...type.body, fontSize: type.size.sm, lineHeight: 17, color: c.warning, marginTop: 2 },
  });

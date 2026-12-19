import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { folderLeaf, type SortCategoryId } from 'maglev-engine';
import { useTheme } from '../../context/ThemeContext';
import { saveToCard } from '../../constants/copy';
import { ThemeColors, radius, spacing, type } from '../../constants/theme';
import { friendlySavePath } from '../../utils/sortDestination';
import { sameChoice, type SaveChoice } from '../../utils/saveChoice';
import { saveFolder, subfolderName } from '../browser/saveTo';
import { afterSheetCloses } from '../browser/FloatingSheet';
import { PixelIcon } from '../PixelIcon';
import { Banner, ButtonPair, Button, Chip, ListRow, Sheet, TextField } from '../ui';
import type { TextFieldRef } from '../ui/TextField';
import type { SaveTo } from './useSaveTo';

/** How many of the saved folders get a chip of their own. The rest are under More. */
const CHIPS_SHOWN = 3;

export interface SaveToCardProps {
  save: SaveTo;
  /** While the add is running the choice can't change. */
  disabled?: boolean;
  /** Font of the label and the note: the add screens use mono, the options sheets use the body font. */
  textFont?: 'mono' | 'body';
  /** No card around it, for a sheet that already has its own surface. */
  plain?: boolean;
  /** Show the "Maglev can't save to" warning under the card. Off where the screen shows it itself (see SaveBlockedBanner). */
  showBlocked?: boolean;
}

/**
 * "Save to" for one download, on every add screen and in the browser's download card. The real path, then chips:
 * Default, the type Maglev read from the file, the last three folders of the person's own, and More. A pick is for this
 * download only. More lists every choice and adds a folder: a new one inside the download folder, or one from the phone.
 *
 * The card never opens one sheet over another that is still closing: New folder and Choose from phone wait for More
 * to leave the screen first.
 */
export function SaveToCard({ save, disabled = false, textFont = 'mono', plain = false, showBlocked = true }: SaveToCardProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors, textFont), [colors, textFont]);
  const [moreOpen, setMoreOpen] = useState(false);
  const [nameOpen, setNameOpen] = useState(false);
  const moreRef = useRef<any>(null);
  const { choice, saved, savedLabels, typeFolders, detectedFolder, sortEnabled, followSettings } = save;

  const pick = useCallback(
    (next: SaveChoice | null) => {
      save.select(next);
      setMoreOpen(false);
    },
    [save],
  );

  const detectedId = useMemo(() => {
    if (!detectedFolder) return null;
    const lower = detectedFolder.trim().toLowerCase();
    return save.offerableTypes.find((id) => typeFolders[id].trim().toLowerCase() === lower) ?? null;
  }, [detectedFolder, save.offerableTypes, typeFolders]);

  // The folders that get a chip: the last three, plus the chosen one when it is further down the list, so a pick made in
  // More is always visible and selected.
  const shown = useMemo(() => {
    const first = saved.slice(0, CHIPS_SHOWN);
    if (choice.kind === 'folder' && !first.includes(choice.path)) first.push(choice.path);
    return first;
  }, [saved, choice]);
  const labelOf = (path: string) => {
    const i = saved.indexOf(path);
    return i >= 0 ? savedLabels[i] : folderLeaf(path);
  };

  const chips: React.ReactNode[] = [];
  if (save.offerDefault) {
    const selected = choice.kind === 'default' || (followSettings && choice.kind === 'auto');
    chips.push(
      <Chip key="default" label={saveToCard.chipDefault} role="radio" selected={selected} disabled={disabled} onPress={() => save.select(followSettings ? null : { kind: 'default' })} />,
    );
  }
  if (!followSettings) {
    if (choice.kind === 'type') {
      chips.push(<Chip key="type" label={typeFolders[choice.id]} role="radio" selected disabled={disabled} onPress={() => save.select(choice)} />);
    } else if (sortEnabled) {
      chips.push(
        <Chip
          key="type"
          label={save.batch ? saveToCard.chipByType : (detectedFolder ?? saveToCard.chipByType)}
          role="radio"
          selected={choice.kind === 'auto'}
          disabled={disabled}
          onPress={() => save.select({ kind: 'auto' })}
        />,
      );
    }
  }
  for (const path of shown) {
    chips.push(
      <Chip
        key={path}
        label={labelOf(path)}
        role="radio"
        selected={choice.kind === 'folder' && choice.path === path}
        disabled={disabled}
        onPress={() => save.select({ kind: 'folder', path })}
      />,
    );
  }

  const openNameSheet = () => {
    setMoreOpen(false);
    afterSheetCloses(() => setNameOpen(true));
  };
  const openPhonePicker = () => {
    setMoreOpen(false);
    afterSheetCloses(() => void save.pickFromPhone());
  };

  return (
    <View>
      <View style={plain ? styles.boxPlain : styles.box}>
        <Text style={styles.meta}>{saveToCard.title}</Text>
        <Text style={styles.dest} textBreakStrategy="simple" accessibilityLabel={`${saveToCard.title} ${save.destination}`}>
          {save.destination}
        </Text>
        <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={saveToCard.groupLabel}>
          {chips.map((c, i) => (
            <View key={i} style={styles.chipBox}>
              {c}
            </View>
          ))}
          <View style={styles.chipBox}>
            <Chip pressableRef={moreRef} label={saveToCard.chipMore} disabled={disabled} onPress={() => setMoreOpen(true)} />
          </View>
        </View>
        {save.note ? <Text style={styles.meta}>{save.note}</Text> : null}
      </View>
      {/* Always mounted, so a screen reader announces the text when it appears. */}
      <View accessibilityLiveRegion="polite">
        {save.error ? (
          <View style={styles.error}>
            <PixelIcon name="warning" size={20} color={colors.danger} />
            <Text style={styles.errorText}>{save.error}</Text>
          </View>
        ) : null}
      </View>
      {showBlocked ? <SaveBlockedBanner save={save} /> : null}
      <MoreSheet
        save={save}
        visible={moreOpen}
        returnFocusRef={moreRef}
        detectedId={detectedId}
        onClose={() => setMoreOpen(false)}
        onPick={pick}
        onNewFolder={openNameSheet}
        onChoosePhone={openPhonePicker}
      />
      <NewFolderSheet save={save} visible={nameOpen} returnFocusRef={moreRef} onClose={() => setNameOpen(false)} />
    </View>
  );
}

/**
 * The warning for a chosen folder that can't be written. A folder from Saved folders was moved or deleted, or access was
 * removed; one picked just now was never saved and never worked. Start and Add to queue wait while it shows; Pick again opens Android's folder picker.
 */
export function SaveBlockedBanner({ save }: { save: SaveTo }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors, 'body'), [colors]);
  if (!save.blocked || save.choice.kind !== 'folder') return null;
  const i = save.saved.indexOf(save.choice.path);
  const name = i >= 0 ? save.savedLabels[i] : folderLeaf(save.choice.path);
  return (
    <View style={styles.banner}>
      <Banner
        tone="warning"
        title={saveToCard.missingTitle(name)}
        body={i >= 0 ? saveToCard.missingBody : saveToCard.neverWorkedBody}
        actionLabel={saveToCard.pickAgain}
        onAction={() => void save.pickFromPhone()}
        actionBeside
      />
    </View>
  );
}

function SheetLabel({ text }: { text: string }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors, 'body'), [colors]);
  return (
    <Text style={styles.sheetLabel} accessibilityRole="header">
      {text}
    </Text>
  );
}

/** Every choice, and the two ways to add a folder of your own. */
function MoreSheet({
  save,
  visible,
  returnFocusRef,
  detectedId,
  onClose,
  onPick,
  onNewFolder,
  onChoosePhone,
}: {
  save: SaveTo;
  visible: boolean;
  returnFocusRef: React.RefObject<any>;
  detectedId: SortCategoryId | null;
  onClose: () => void;
  onPick: (next: SaveChoice | null) => void;
  onNewFolder: () => void;
  onChoosePhone: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors, 'body'), [colors]);
  const { choice, saved, savedLabels, typeFolders } = save;
  const typeOn = (id: SortCategoryId) => (choice.kind === 'type' && choice.id === id) || (choice.kind === 'auto' && detectedId === id);
  return (
    <Sheet visible={visible} onClose={onClose} title={saveToCard.title} subtitle={saveToCard.sheetSubtitle} returnFocusRef={returnFocusRef}>
      <View accessibilityRole="radiogroup">
        {save.offerDefault ? (
          <ListRow
            icon="folder"
            title={saveToCard.defaultFolder}
            subtitle={friendlySavePath(save.rootDisplay)}
            selected={choice.kind === 'default' || (save.followSettings && choice.kind === 'auto')}
            onPress={() => onPick(save.followSettings ? null : { kind: 'default' })}
          />
        ) : null}
        {save.offerableTypes.length > 0 ? (
          <>
            <SheetLabel text={saveToCard.typeFolders} />
            <View style={styles.sheetChips} accessibilityRole="radiogroup">
              {save.offerableTypes.map((id) => (
                <View key={id} style={styles.chipBox}>
                  <Chip label={typeFolders[id]} role="radio" selected={typeOn(id)} onPress={() => onPick({ kind: 'type', id })} />
                </View>
              ))}
            </View>
          </>
        ) : null}
        {saved.length > 0 ? (
          <>
            <SheetLabel text={saveToCard.yourFolders} />
            {saved.map((path, i) => (
              <ListRow
                key={path}
                icon="folder"
                title={savedLabels[i]}
                subtitle={friendlySavePath(path)}
                selected={sameChoice(choice, { kind: 'folder', path })}
                onPress={() => onPick({ kind: 'folder', path })}
              />
            ))}
          </>
        ) : null}
      </View>
      <View style={styles.hairline} />
      {save.root ? (
        <ListRow icon="plus" title={saveToCard.newFolder} subtitle={saveToCard.newFolderHint(friendlySavePath(save.rootDisplay))} onPress={onNewFolder} />
      ) : null}
      <ListRow icon="folder" title={saveToCard.choosePhone} subtitle={saveToCard.choosePhoneHint} onPress={onChoosePhone} />
    </Sheet>
  );
}

/** A name for a folder made inside the download folder. An existing folder of that name is simply used. */
function NewFolderSheet({
  save,
  visible,
  returnFocusRef,
  onClose,
}: {
  save: SaveTo;
  visible: boolean;
  returnFocusRef: React.RefObject<any>;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors, 'body'), [colors]);
  const [text, setText] = useState('');
  const fieldRef = useRef<TextFieldRef>(null);
  useEffect(() => {
    if (visible) setText('');
    else fieldRef.current?.blur();
  }, [visible]);
  // The keyboard only rises once the sheet has finished sliding in.
  const focusField = useCallback(() => fieldRef.current?.focus(), []);
  const clean = subfolderName(text);
  const full = save.root ? saveFolder(save.root, clean) : null;
  const preview = friendlySavePath(full ?? save.rootDisplay);
  const submit = () => {
    if (!clean) return;
    if (save.useNewFolder(clean)) onClose();
  };
  return (
    <Sheet visible={visible} onClose={onClose} onOpened={focusField} title={saveToCard.nameTitle} subtitle={saveToCard.nameHint} returnFocusRef={returnFocusRef}>
      <TextField
        ref={fieldRef}
        onSurface
        value={text}
        onChangeText={(t) => setText(t.replace(/[\\/]/g, ''))}
        placeholder={saveToCard.nameLabel}
        mono
        maxLength={64}
        autoCapitalize="words"
        autoCorrect={false}
        returnKeyType="done"
        onSubmitEditing={submit}
        accessibilityLabel={saveToCard.nameLabel}
      />
      <Text style={styles.preview} textBreakStrategy="simple">
        {preview}
      </Text>
      <ButtonPair>
        <Button label={saveToCard.useFolder} fullWidth disabled={!clean} onPress={submit} />
        <Button label={saveToCard.cancel} variant="ghost" fullWidth onPress={onClose} />
      </ButtonPair>
    </Sheet>
  );
}

const makeStyles = (c: ThemeColors, font: 'mono' | 'body') =>
  StyleSheet.create({
    box: { gap: spacing.xs, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: radius.md, padding: spacing.md },
    boxPlain: { gap: spacing.xs },
    meta: { ...(font === 'mono' ? type.mono : type.body), fontSize: type.size.sm, color: c.textMuted },
    dest: { ...type.mono, fontSize: type.size.md, color: c.text },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginVertical: spacing.xs },
    // A chip with a long folder name wraps its text inside the line instead of running off it.
    chipBox: { maxWidth: '100%' },
    error: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, marginTop: spacing.sm },
    errorText: { ...type.body, fontSize: type.size.md, color: c.danger, flex: 1 },
    banner: { marginTop: spacing.sm },
    sheetLabel: { ...type.body, fontSize: type.size.sm, color: c.textMuted, marginTop: spacing.md, marginBottom: spacing.xs, paddingHorizontal: spacing.lg },
    sheetChips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingHorizontal: spacing.lg },
    hairline: { height: 1, backgroundColor: c.border, marginVertical: spacing.sm },
    preview: { ...type.mono, fontSize: type.size.sm, color: c.textMuted, marginTop: spacing.sm, marginBottom: spacing.md },
  });

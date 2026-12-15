/**
 * The Stats sheets: the ⋮ menu (Keep stats, What Stats keeps, Share year card, Forget history), What Stats keeps (what is
 * stored and for how long), and the confirm that does the forgetting. Forgetting never touches downloaded files or the
 * transfer list.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { statsCopy as C, notices } from '../../constants/copy';
import { ThemeColors, motion, spacing, type } from '../../constants/theme';
import { useEngineActions } from '../../context/EngineContext';
import { useTheme } from '../../context/ThemeContext';
import { Button, ButtonPair, ListRow, Sheet, Toggle } from '../ui';
import { PixelIcon } from '../PixelIcon';
import { forgetHistory } from '../../utils/stats';
import { setStatsPrefs, useStatsPrefs } from '../../utils/stats/prefs';

/** The ⋮ menu. Share year card is left out unless the card is offered. */
export function StatsMenuSheet({ visible, onClose, returnFocusRef, onOpenKeeps, onOpenForget, onShare }: {
  visible: boolean;
  onClose: () => void;
  returnFocusRef?: React.RefObject<any>;
  onOpenKeeps: () => void;
  onOpenForget: () => void;
  /** Only given while the year card is offered. */
  onShare?: () => void;
}) {
  const p = C.privacy;
  const keep = useStatsPrefs().keepStats;
  // Each row closes the menu first and opens its sheet once the menu has slid away: two modals swapping in one tick can
  // flash or drop the second on Android.
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const then = (fn: () => void) => () => {
    onClose();
    clearTimeout(timer.current);
    timer.current = setTimeout(fn, motion.duration.base + 40);
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={C.menu.title} returnFocusRef={returnFocusRef}>
      {/* Off, the recorder writes nothing and forgets its baseline; what is already kept stays until Forget history. */}
      <ListRow
        title={p.keep}
        subtitle={keep ? p.keepOn : p.keepOff}
        icon="clock"
        accessory={<Toggle value={keep} onValueChange={(v) => setStatsPrefs({ keepStats: v })} accessibilityLabel={p.keep} />}
      />
      {onShare ? <ListRow title={C.menu.shareCard} icon="share" onPress={then(onShare)} /> : null}
      <ListRow title={C.menu.keepsLabel} icon="shield" onPress={then(onOpenKeeps)} />
      <ListRow title={p.forget} icon="trash" destructive onPress={then(onOpenForget)} />
    </Sheet>
  );
}

export function PrivacySheets({ privacy, onClosePrivacy, forget, onCloseForget }: {
  privacy: boolean;
  onClosePrivacy: () => void;
  forget: boolean;
  onCloseForget: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { showNotice } = useEngineActions();
  const [busy, setBusy] = useState(false);
  const p = C.privacy;
  // Name on the left, how long it is kept on the right in one column; what it holds sits under the name.
  const kept = (r: { title: string; keep: string; what: string }) => (
    <View key={r.title} style={styles.item} accessible accessibilityLabel={`${r.title}. ${r.keep}. ${r.what}`}>
      <View style={styles.itemTop}>
        <Text style={styles.itemTitle}>{r.title}</Text>
        <Text style={styles.itemKeep}>{r.keep}</Text>
      </View>
      <Text style={styles.itemWhat}>{r.what}</Text>
    </View>
  );
  const note = (icon: 'file' | 'lock' | 'storage', text: string) => (
    <View key={icon} style={styles.note} accessible accessibilityLabel={text}>
      <View style={styles.noteIcon}>
        <PixelIcon name={icon} size={16} color={colors.textMuted} />
      </View>
      <Text style={styles.noteText}>{text}</Text>
    </View>
  );
  const doForget = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await forgetHistory();
      showNotice({ message: notices.statsForgotten }, 4000);
    } catch {
      showNotice({ message: notices.statsForgetFailed });
    } finally {
      setBusy(false);
      onCloseForget();
    }
  };
  return (
    <>
      <Sheet visible={privacy} onClose={onClosePrivacy} title={p.title}>
        <View style={styles.list}>
          {kept(p.rows)}
          {kept(p.days)}
          {kept(p.months)}
        </View>
        <View style={styles.notes}>
          {note('file', p.names)}
          {note('lock', p.never)}
          {note('storage', p.backup)}
        </View>
        <View style={styles.actions}>
          <Button label={p.close} variant="secondary" fullWidth onPress={onClosePrivacy} />
        </View>
      </Sheet>
      <Sheet visible={forget} onClose={onCloseForget} title={C.forget.title}>
        <Text style={styles.itemWhat}>{C.forget.body}</Text>
        <View style={styles.actions}>
          <ButtonPair>
            <Button label={C.forget.confirm} variant="dangerFilled" fullWidth disabled={busy} onPress={doForget} />
            <Button label={C.forget.cancel} variant="ghost" fullWidth onPress={onCloseForget} />
          </ButtonPair>
        </View>
      </Sheet>
    </>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    list: { gap: spacing.lg, paddingTop: spacing.xs },
    item: { gap: spacing.xs },
    itemTop: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: spacing.md },
    itemTitle: { ...type.bodyStrong, fontSize: type.size.base, color: c.text, flex: 1 },
    // Right-aligned and never wrapped, so the keep times line up down the sheet.
    itemKeep: { ...type.body, fontSize: type.size.md, color: c.textMuted, fontVariant: ['tabular-nums'], textAlign: 'right', flexShrink: 0 },
    itemWhat: { ...type.body, fontSize: type.size.md, lineHeight: 18, color: c.textMuted },
    notes: { gap: spacing.md, paddingTop: spacing.xl },
    note: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
    // The icon box is as tall as the first text line, so the glyph sits on it instead of floating above.
    noteIcon: { height: 18, justifyContent: 'center' },
    noteText: { ...type.body, fontSize: type.size.md, lineHeight: 18, color: c.textMuted, flex: 1 },
    actions: { paddingTop: spacing.xl },
  });

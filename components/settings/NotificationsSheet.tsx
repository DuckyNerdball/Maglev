import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { DownloadNoticeMode } from 'maglev-engine';
import { useTheme } from '../../context/ThemeContext';
import { ThemeColors, spacing, type, radius } from '../../constants/theme';
import { notificationsCopy as copy, notificationPreviewCopy as previewCopy } from '../../constants/copy';
import { PixelIcon, type PixelIconName } from '../PixelIcon';
import { PressableScale, Sheet } from '../ui';
import { NotificationPreview } from './NotificationPreview';

const OPTIONS: { value: DownloadNoticeMode; name: string; text: string; icon: PixelIconName }[] = [
  { value: 'summary', name: copy.summaryTitle, text: copy.summaryBody, icon: 'bell' },
  { value: 'each', name: copy.eachTitle, text: copy.eachBody, icon: 'copy' },
];

export interface NotificationsSheetProps {
  visible: boolean;
  onClose: () => void;
  value: DownloadNoticeMode;
  /** The "Own notification for big downloads" switch, which changes the summary preview. */
  bigOwn: boolean;
  /** Saves the setting at once; the sheet stays open. */
  onChange: (value: DownloadNoticeMode) => void;
}

/**
 * Choose how downloads show in the notification shade, with a drawn preview of each. Same shape as the Download page
 * look sheet: two cards side by side, and tapping one saves it at once.
 */
export function NotificationsSheet({ visible, onClose, value, bigOwn, onChange }: NotificationsSheetProps) {
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  return (
    <Sheet visible={visible} onClose={onClose} title={copy.downloadsTitle} testID="notifications-sheet" scroll={false}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.content}>
        <View style={s.cards} accessibilityRole="radiogroup" accessibilityLabel={copy.downloadsTitle}>
          {OPTIONS.map((o) => {
            const selected = value === o.value;
            const spoken = `${o.name}. ${o.text} ${o.value === 'each' ? previewCopy.spokenEach : bigOwn ? previewCopy.spokenSummaryBig : previewCopy.spokenSummary}`;
            return (
              <PressableScale
                key={o.value}
                scaleTo={0.96}
                haptic={selected ? false : 'select'}
                onPress={() => !selected && onChange(o.value)}
                accessibilityRole="radio"
                accessibilityLabel={selected ? `${spoken} Selected.` : spoken}
                accessibilityState={{ selected, checked: selected }}
                style={[s.card, { borderColor: selected ? colors.accent : colors.border }]}
                containerStyle={s.cardOuter}
                testID={`notifications-card-${o.value}`}
              >
                <NotificationPreview kind={o.value === 'each' ? 'each' : 'summary'} bigOwn={o.value === 'summary' && bigOwn} compact />
                <View style={s.titleRow}>
                  {/* The check replaces the icon, so a selected card never loses title width. */}
                  <PixelIcon name={selected ? 'check' : o.icon} size={16} color={selected ? colors.accentText : colors.textMuted} />
                  <Text style={s.name} numberOfLines={2}>
                    {o.name}
                  </Text>
                </View>
                <Text style={s.desc}>{o.text}</Text>
              </PressableScale>
            );
          })}
        </View>
      </ScrollView>
    </Sheet>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    content: { gap: spacing.md, paddingBottom: spacing.sm },
    cards: { flexDirection: 'row', gap: spacing.sm + 2, alignItems: 'stretch' },
    cardOuter: { flex: 1, minWidth: 0 },
    card: { flex: 1, borderRadius: radius.lg, padding: spacing.sm, borderWidth: 1, backgroundColor: c.surface, gap: spacing.sm },
    titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, minHeight: 24 },
    name: { ...type.bodyStrong, flex: 1, fontSize: type.size.base, color: c.text },
    desc: { ...type.body, fontSize: type.size.md, lineHeight: 18, color: c.textMuted },
  });

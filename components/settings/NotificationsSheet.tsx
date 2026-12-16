import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { DownloadNoticeMode } from 'maglev-engine';
import { useTheme } from '../../context/ThemeContext';
import { ThemeColors, spacing, type } from '../../constants/theme';
import { notificationsCopy as copy, notificationPreviewCopy as previewCopy } from '../../constants/copy';
import { type PixelIconName } from '../PixelIcon';
import { RadioCard, Sheet } from '../ui';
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
 * Choose how downloads show in the notification shade. Two full-width choices, each with a plain line on what happens,
 * and one drawn preview underneath that follows the choice. Tapping a choice saves it at once and the sheet stays open.
 */
export function NotificationsSheet({ visible, onClose, value, bigOwn, onChange }: NotificationsSheetProps) {
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  return (
    <Sheet visible={visible} onClose={onClose} title={copy.downloadsTitle} testID="notifications-sheet" scroll={false}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.content}>
        <View style={s.cards} accessibilityRole="radiogroup" accessibilityLabel={copy.downloadsTitle}>
          {OPTIONS.map((o) => {
            const spoken = `${o.name}. ${o.text} ${o.value === 'each' ? previewCopy.spokenEach : bigOwn ? previewCopy.spokenSummaryBig : previewCopy.spokenSummary}`;
            return (
              <RadioCard
                key={o.value}
                title={o.name}
                description={o.text}
                icon={o.icon}
                selected={value === o.value}
                onPress={() => value !== o.value && onChange(o.value)}
                accessibilityLabel={spoken}
                testID={`notifications-card-${o.value}`}
              />
            );
          })}
        </View>
        <Text style={s.previewLabel}>{previewCopy.previewLabel}</Text>
        <NotificationPreview kind={value === 'each' ? 'each' : 'summary'} bigOwn={value === 'summary' && bigOwn} />
      </ScrollView>
    </Sheet>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    content: { gap: spacing.md, paddingBottom: spacing.sm },
    cards: { gap: spacing.sm },
    previewLabel: { ...type.bodyStrong, fontSize: type.size.sm, color: c.textMuted, marginTop: spacing.xs },
  });

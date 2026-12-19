import React, { useEffect, useMemo, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { SvgXml } from 'react-native-svg';
import { haptic } from '../../constants/haptics';
import { useTheme } from '../../context/ThemeContext';
import { useEngineActions } from '../../context/EngineContext';
import { ThemeColors, radius, spacing, touch, type } from '../../constants/theme';
import { KOFI_URL, SPONSORS_URL, UPI_ID, aboutExtrasCopy } from '../../constants/aboutCopy';
import { UPI_QR_TILE, UPI_QR_XML } from '../../constants/upiQr';
import { Button, ListRow, PressableScale, Sheet } from '../ui';
import { PixelIcon } from '../PixelIcon';

const copy = aboutExtrasCopy.support;
const upi = copy.upi;
const QR_SIZE = 200;

async function copyText(text: string): Promise<boolean> {
  try {
    await Clipboard.setStringAsync(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * The ways to support Maglev. One sheet with two views: the list of options, and one step in, the UPI code with the
 * ID to copy. There is no button that opens a payment app: the link did not complete a payment on real phones. Back (hardware or the on-screen control) leaves the
 * UPI view first and only then closes the sheet.
 */
export function SupportSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const { showNotice } = useEngineActions();
  const [view, setView] = useState<'pick' | 'upi'>('pick');

  // Every open starts on the list.
  useEffect(() => {
    if (visible) setView('pick');
  }, [visible]);

  const onBack = () => (view === 'upi' ? setView('pick') : onClose());

  // A phone with no browser to take the link must not leave a dead tap: copy the link, or show it if copying fails too.
  const openSponsors = () => {
    Linking.openURL(SPONSORS_URL).catch(async () => {
      const sp = copy.sponsors;
      showNotice({ message: (await copyText(SPONSORS_URL)) ? sp.linkCopied : sp.linkFailed(SPONSORS_URL) });
    });
  };
  const openKofi = () => {
    Linking.openURL(KOFI_URL).catch(async () => {
      const k = copy.kofi;
      showNotice({ message: (await copyText(KOFI_URL)) ? k.linkCopied : k.linkFailed(KOFI_URL) });
    });
  };
  const onCopy = async () => {
    const ok = await copyText(UPI_ID);
    if (ok) haptic('done');
    showNotice({ message: ok ? upi.copied : upi.copyFailed });
  };

  return (
    <Sheet visible={visible} onClose={onBack} title={view === 'upi' ? upi.title : copy.sheetTitle}>
      {view === 'pick' ? (
        <View style={s.body}>
          <Text style={s.intro}>{copy.intro}</Text>
          <View style={s.options}>
            <ListRow
              title={copy.sponsors.title}
              subtitle={copy.sponsors.subtitle}
              icon="heart"
              iconTone="accent"
              accessory={<PixelIcon name="external" size={16} color={colors.textFaint} />}
              onPress={openSponsors}
              accessibilityHint={copy.sponsors.hint}
            />
            <ListRow
              title={copy.kofi.title}
              subtitle={copy.kofi.subtitle}
              icon="coffee"
              accessory={<PixelIcon name="external" size={16} color={colors.textFaint} />}
              onPress={openKofi}
              accessibilityHint={copy.kofi.hint}
            />
            <ListRow
              title={upi.title}
              subtitle={upi.subtitle}
              icon="upi"
              onPress={() => setView('upi')}
              accessibilityHint={upi.hint}
            />
          </View>
        </View>
      ) : (
        <View style={s.body}>
          <PressableScale
            onPress={() => setView('pick')}
            style={s.back}
            accessibilityRole="button"
            accessibilityLabel={upi.back}
            accessibilityHint={upi.backHint}
          >
            <PixelIcon name="back" size={20} color={colors.textMuted} />
          </PressableScale>
          <View style={s.tile} accessible accessibilityRole="image" accessibilityLabel={upi.qrLabel}>
            <SvgXml xml={UPI_QR_XML} width={QR_SIZE} height={QR_SIZE} />
          </View>
          <Text style={s.id} selectable>
            {UPI_ID}
          </Text>
          <Button label={upi.copy} fullWidth onPress={() => void onCopy()} />
          <Text style={s.note}>{upi.note}</Text>
        </View>
      )}
    </Sheet>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    body: { gap: spacing.md, alignItems: 'stretch' },
    intro: { ...type.body, fontSize: type.size.sm, lineHeight: 20, color: c.textMuted },
    options: { borderWidth: 1, borderColor: c.border, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: c.bg },
    back: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start' },
    tile: { alignSelf: 'center', backgroundColor: UPI_QR_TILE, borderRadius: radius.md, overflow: 'hidden' },
    id: { ...type.mono, fontSize: type.size.md, color: c.text, textAlign: 'center' },
    note: { ...type.body, fontSize: type.size.sm, lineHeight: 17, color: c.textMuted, textAlign: 'center' },
  });

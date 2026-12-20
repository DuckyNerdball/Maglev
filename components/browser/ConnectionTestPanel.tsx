import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { getCookies, type FoundItem } from 'maglev-engine';
import { useTheme } from '../../context/ThemeContext';
import { useEngineActions } from '../../context/EngineContext';
import { ThemeColors, spacing, type } from '../../constants/theme';
import { haptic } from '../../constants/haptics';
import { connectionTest as copy } from '../../constants/copy';
import { answerLine, answerTone, reportText, testConnection, type ConnResult } from '../../utils/debug/connectionTest';
import { Button, ButtonPair } from '../ui';
import { buildDownloadHeaders } from './downloadHeaders';

/**
 * "Test this download's connection", shown in the Files tray in place of the list (pull request builds only). It sends
 * the file's request with the headers its download would get (a stream's with the page's Origin, as a stream sends)
 * and lists the four answers.
 */
export function ConnectionTestPanel({ item, userAgent, onBack }: { item: FoundItem; userAgent: string; onBack: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { showNotice } = useEngineActions();
  const [result, setResult] = useState<ConnResult | null>(null);
  const [round, setRound] = useState(0);

  useEffect(() => {
    let live = true;
    setResult(null);
    void (async () => {
      const headers = await buildDownloadHeaders(
        { url: item.url, pageUrl: item.pageUrl, userAgent: item.userAgent || userAgent, referer: item.referer, noReferer: item.noReferer },
        getCookies,
        { stream: item.stream != null },
      );
      const r = await testConnection(item.url, headers);
      if (live) setResult(r);
    })();
    return () => {
      live = false;
    };
  }, [item, userAgent, round]);

  const copyReport = async () => {
    if (!result?.ok) return;
    try {
      await Clipboard.setStringAsync(reportText(result.report));
      haptic('done');
      showNotice({ message: copy.copied }, 2500);
    } catch {
      haptic('fail');
      showNotice({ message: copy.copyFailed });
    }
  };

  const toneColor = { good: colors.success, bad: colors.danger, muted: colors.textMuted } as const;

  return (
    <View style={styles.wrap}>
      <Text style={styles.name} numberOfLines={2}>
        {item.name}
      </Text>
      {result == null ? (
        <Text style={styles.note} accessibilityLiveRegion="polite">
          {copy.running}
        </Text>
      ) : !result.ok ? (
        <Text style={[styles.note, { color: colors.danger }]} accessibilityLiveRegion="polite">
          {copy.failed(result.message)}
        </Text>
      ) : (
        <View accessibilityLiveRegion="polite">
          <Text style={styles.meta}>{copy.host(result.report.host)}</Text>
          <Text style={styles.meta}>{copy.phone(result.report.android, result.report.proxy)}</Text>
          <Text style={styles.meta}>{copy.sent(result.report.sent)}</Text>
          {result.report.answers.map((a) => (
            <View key={a.client} style={styles.answer}>
              <Text style={styles.client}>{copy.clients[a.client] ?? a.client}</Text>
              <Text style={[styles.line, { color: toneColor[answerTone(a)] }]}>{answerLine(a)}</Text>
            </View>
          ))}
        </View>
      )}
      <View style={styles.actions}>
        <ButtonPair>
          <Button label={copy.copy} icon="copy" compact disabled={!result?.ok} onPress={() => void copyReport()} />
          <Button label={copy.again} icon="retry" variant="secondary" compact disabled={result == null} onPress={() => setRound((n) => n + 1)} />
        </ButtonPair>
        <Button label={copy.back} variant="ghost" icon="back" onPress={onBack} />
      </View>
    </View>
  );
}

function makeStyles(c: ThemeColors) {
  return StyleSheet.create({
    wrap: { gap: spacing.sm, paddingBottom: spacing.sm },
    name: { ...type.mono, fontSize: type.size.md, color: c.text },
    note: { ...type.body, fontSize: type.size.base, color: c.textMuted },
    meta: { ...type.mono, fontSize: type.size.sm, color: c.textMuted },
    answer: { marginTop: spacing.sm },
    client: { ...type.bodyStrong, fontSize: type.size.base, color: c.text },
    line: { ...type.mono, fontSize: type.size.sm, marginTop: 2 },
    actions: { gap: spacing.sm, marginTop: spacing.md },
  });
}

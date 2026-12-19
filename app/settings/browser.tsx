import React, { useMemo } from 'react';
import { Stack, useRouter } from 'expo-router';
import { bookmarkCopy } from '../../constants/bookmarkCopy';
import { historyCopy } from '../../constants/copy';
import { browserSettingsCopy, hubSummaries } from '../../constants/browserSettingsCopy';
import { ListRow } from '../../components/ui';
import { Card, Section, SettingsPage } from '../../components/settings/SettingsParts';
import { useBrowserPrefs } from '../../utils/prefs/browser';
import { useEngineActions } from '../../context/EngineContext';
import { useBookmarks } from '../../utils/browser/bookmarks';
import { exportBookmarksToFile, importBookmarksFromFile } from '../../utils/browser/bookmarkTransfer';

/** Settings › Browser: grouped rows, each opening its own screen (app/settings/browser-*.tsx). */
export default function BrowserSettings() {
  const router = useRouter();
  const { showNotice } = useEngineActions();
  const hasBookmarks = useBookmarks().length > 0;
  const [prefs] = useBrowserPrefs();
  const summary = useMemo(() => hubSummaries(prefs), [prefs]);
  const { sections, groups } = browserSettingsCopy;
  const go = (route: string) => () => router.push(route as never);

  return (
    <SettingsPage title={browserSettingsCopy.hubTitle}>
      <Stack.Screen options={{ headerShown: false }} />

      <Section title={groups.browsing}>
        <Card>
          <ListRow icon="settings" title={sections.general} subtitle={summary.general} onPress={go('/settings/browser-general')} />
          <ListRow icon="grid" title={sections.startPage} subtitle={summary.startPage} onPress={go('/settings/browser-start')} />
        </Card>
      </Section>

      <Section title={groups.privacySafety}>
        <Card>
          <ListRow icon="lock" title={sections.privacy} subtitle={summary.privacy} onPress={go('/settings/browser-privacy')} />
          <ListRow icon="shield" title={sections.blocking} subtitle={summary.blocking} onPress={go('/settings/browser-blocking')} />
        </Card>
      </Section>

      <Section title={groups.pages}>
        <Card>
          <ListRow icon="bookmark" title={bookmarkCopy.screenTitle} onPress={() => router.push('/browser-bookmarks')} />
          <ListRow icon="download" title={bookmarkCopy.transfer.importRow} subtitle={bookmarkCopy.transfer.importSubtitle} onPress={() => void importBookmarksFromFile(showNotice)} />
          <ListRow
            icon="upload"
            title={bookmarkCopy.transfer.exportRow}
            subtitle={bookmarkCopy.transfer.exportSubtitle}
            disabled={!hasBookmarks}
            onPress={() => void exportBookmarksToFile(showNotice)}
          />
          <ListRow icon="clock" title={historyCopy.settings.open} onPress={() => router.push('/browser-history')} />
        </Card>
      </Section>

      <Section title={groups.more}>
        <Card>
          <ListRow icon="interface" title={sections.extras} subtitle={summary.more} onPress={go('/settings/browser-more')} />
        </Card>
      </Section>
    </SettingsPage>
  );
}

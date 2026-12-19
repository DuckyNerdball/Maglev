import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Stack } from 'expo-router';
import { maglevEngine, type DownloadNoticeMode } from 'maglev-engine';
import { spacing } from '../../constants/theme';
import { useEngineActions, useEngineState } from '../../context/EngineContext';
import { useSettings } from '../../context/SettingsContext';
import { ListRow, SegmentedControl, Toggle } from '../../components/ui';
import { Card, ChipGroup, SettingsPage } from '../../components/settings/SettingsParts';
import { NotificationPreview } from '../../components/settings/NotificationPreview';
import { notificationsCopy as copy } from '../../constants/copy';

/** Live Updates (promoted notifications) exist from Android 16 (API 36). */
const LIVE_UPDATES_API = 36;

const s = StyleSheet.create({ pick: { gap: spacing.md } });

const CHOICES: readonly { value: DownloadNoticeMode; label: string }[] = [
  { value: 'summary', label: copy.summaryTitle },
  { value: 'each', label: copy.eachTitle },
];

export default function NotificationSettings() {
  const { permissionStatus } = useEngineState();
  const { openLiveUpdateSettings } = useEngineActions();
  const showLiveUpdates = Platform.OS === 'android' && Number(Platform.Version) >= LIVE_UPDATES_API;
  const liveUpdatesOn = permissionStatus?.liveUpdates === 'granted';
  const { settings, updateSettings } = useSettings();
  const notices = settings.notifications;
  const setNotices = (p: Partial<typeof notices>) => updateSettings((prev) => ({ notifications: { ...prev.notifications, ...p } }));

  return (
    <SettingsPage title="Notifications">
      <Stack.Screen options={{ headerShown: false }} />
      {Platform.OS === 'android' ? (
        <>
          <Card>
            <ChipGroup
              label={copy.downloadsTitle}
              caption={notices.downloads === 'each' ? copy.eachBody : copy.summaryBody}
              control={
                <View style={s.pick}>
                  <NotificationPreview kind={notices.downloads === 'each' ? 'each' : 'summary'} bigOwn={notices.downloads !== 'each' && notices.bigOwn} />
                  <SegmentedControl<DownloadNoticeMode>
                    options={CHOICES}
                    value={notices.downloads === 'each' ? 'each' : 'summary'}
                    onChange={(downloads) => setNotices({ downloads })}
                    accessibilityLabel={copy.downloadsTitle}
                    testID="download-notices-choice"
                  />
                </View>
              }
            />
          </Card>
          {notices.downloads !== 'each' ? (
            <Card>
              <ListRow
                title={copy.bigTitle}
                subtitle={copy.bigBody}
                accessory={<Toggle value={notices.bigOwn} onValueChange={(bigOwn) => setNotices({ bigOwn })} accessibilityLabel={copy.bigTitle} />}
              />
            </Card>
          ) : null}
        </>
      ) : null}
      {Platform.OS === 'android' ? (
        <Card>
          <ListRow
            title="Finished-download alerts"
            subtitle="Choose sound and banners in Android settings."
            onPress={() => void maglevEngine.openNotificationSettings('completed')}
            accessibilityHint="Opens Android settings"
          />
        </Card>
      ) : null}
      {showLiveUpdates ? (
        <Card>
          <ListRow
            title="Live progress in status bar"
            subtitle="Shows download progress at the top of your screen."
            value={liveUpdatesOn ? 'On' : 'Off'}
            onPress={() => void openLiveUpdateSettings()}
            accessibilityHint="Opens Android settings"
          />
        </Card>
      ) : null}
    </SettingsPage>
  );
}

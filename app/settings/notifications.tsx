import React, { useState } from 'react';
import { Platform } from 'react-native';
import { Stack } from 'expo-router';
import { maglevEngine } from 'maglev-engine';
import { useMaglevEngine } from '../../context/EngineContext';
import { useSettings } from '../../context/SettingsContext';
import { ListRow, Toggle } from '../../components/ui';
import { Card, Section, SettingsPage } from '../../components/settings/SettingsParts';
import { NotificationsSheet } from '../../components/settings/NotificationsSheet';
import { notificationsCopy as copy } from '../../constants/copy';

/** Live Updates (promoted notifications) exist from Android 16 (API 36). */
const LIVE_UPDATES_API = 36;

export default function NotificationSettings() {
  const { permissionStatus, openLiveUpdateSettings } = useMaglevEngine();
  const showLiveUpdates = Platform.OS === 'android' && Number(Platform.Version) >= LIVE_UPDATES_API;
  const liveUpdatesOn = permissionStatus?.liveUpdates === 'granted';
  const { settings, updateSettings } = useSettings();
  const notices = settings.notifications;
  const setNotices = (p: Partial<typeof notices>) => updateSettings((prev) => ({ notifications: { ...prev.notifications, ...p } }));
  const [pickerOpen, setPickerOpen] = useState(false);

  return (
    <SettingsPage title="Notifications">
      <Stack.Screen options={{ headerShown: false }} />
      {Platform.OS === 'android' ? (
        <Section title={copy.downloadsTitle}>
          <Card>
            <ListRow
              title={copy.downloadsTitle}
              value={notices.downloads === 'each' ? copy.eachTitle : copy.summaryTitle}
              onPress={() => setPickerOpen(true)}
              accessibilityLabel={`${copy.downloadsTitle}, ${notices.downloads === 'each' ? copy.eachTitle : copy.summaryTitle}`}
              accessibilityHint="Opens the choice with previews"
              testID="download-notices-row"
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
        </Section>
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
      {/* Tapping a card saves at once and the sheet stays open. */}
      <NotificationsSheet
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        value={notices.downloads === 'each' ? 'each' : 'summary'}
        bigOwn={notices.bigOwn}
        onChange={(downloads) => setNotices({ downloads })}
      />
    </SettingsPage>
  );
}

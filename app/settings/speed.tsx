import React from 'react';
import { Stack } from 'expo-router';
import { SectionHeader } from '../../components/ui';
import { SettingsPage } from '../../components/settings/SettingsParts';
import { NetworkRestartBanner, useNetworkStatus } from '../../components/settings/NetworkRestartBanner';
import { SpeedSection } from '../../components/settings/SpeedSection';
import { QueueSection } from '../../components/settings/QueueSection';
import { BoostCard } from '../../components/settings/BoostCard';
import { networkCopy } from '../../constants/copy';

export default function SpeedSettings() {
  const { restartPending, busy, restart } = useNetworkStatus();
  return (
    <SettingsPage title="Speed and sharing">
      <Stack.Screen options={{ headerShown: false }} />
      <NetworkRestartBanner restartPending={restartPending} busy={busy} onRestart={() => void restart()} />
      <SectionHeader title="Speed" />
      <SpeedSection />
      <SectionHeader title={networkCopy.boost.header} />
      <BoostCard />
      <SectionHeader title="Queue" />
      <QueueSection />
    </SettingsPage>
  );
}

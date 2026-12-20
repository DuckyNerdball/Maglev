import React from 'react';
import { Stack } from 'expo-router';
import { ListRow, Toggle } from '../../components/ui';
import { View } from 'react-native';
import { Card, Caption, SettingsPage } from '../../components/settings/SettingsParts';
import { spacing } from '../../constants/theme';
import { ExperimentalTag } from '../../components/ui';
import { assistantPrefs, useAssistantPrefs } from '../../utils/prefs/assistantApp';
import { ProviderSection } from '../../components/assistant/provider/ProviderSection';
import { SectionHeader } from '../../components/ui';

const fmt = (n: number) => n.toLocaleString();

export default function AssistantSettings() {
  const p = useAssistantPrefs();
  const used = p.tokensUsed.input + p.tokensUsed.output;
  return (
    <SettingsPage title="Assistant">
      <Stack.Screen options={{ headerShown: false }} />
      <Card>
        <ListRow
          title="Assistant"
          subtitle="Adds an Assistant tab. Nothing is sent while it's off."
          accessory={
            <Toggle
              value={p.enabled}
              onValueChange={(v) => assistantPrefs.update({ enabled: v })}
              accessibilityLabel="Assistant"
            />
          }
        />
        {used > 0 ? (
          <ListRow
            title="Tokens used"
            value={fmt(used)}
            subtitle={`${fmt(p.tokensUsed.input)} sent · ${fmt(p.tokensUsed.output)} received`}
          />
        ) : null}
        {p.warningAcceptedAt ? (
          <ListRow
            title="Show the usage notice again"
            subtitle="You'll see it next time you open the Assistant tab."
            onPress={() => assistantPrefs.update({ warningAcceptedAt: null })}
          />
        ) : null}
      </Card>
      <View style={{ gap: spacing.sm }}>
        <ExperimentalTag />
        <Caption>Experimental. It can be wrong, and features may change.</Caption>
      </View>
      <SectionHeader title="Provider" />
      <ProviderSection />
    </SettingsPage>
  );
}

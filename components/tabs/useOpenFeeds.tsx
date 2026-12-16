import React, { useCallback, useState } from 'react';
import { Text } from 'react-native';
import { useRouter } from 'expo-router';
import { Button, ButtonPair, Dialog } from '../ui';
import { useTheme } from '../../context/ThemeContext';
import { type } from '../../constants/theme';
import { feedsTabOffCopy } from '../../constants/copy';
import { setTabShown } from './tabPrefs';
import { getTabPrefs, setTabPrefs } from './tabPrefsStore';

/**
 * One "Open Feeds" for every button that has one. A hidden tab is not reachable by route (it lands on
 * Transfers), so while Feeds is off the user is asked first, and only "Show Feeds tab" turns it on. Render
 * `dialog` once in the screen.
 */
export function useOpenFeeds(): { open: () => void; dialog: React.ReactElement } {
  const router = useRouter();
  const { colors } = useTheme();
  const [asking, setAsking] = useState(false);

  const open = useCallback(() => {
    if (getTabPrefs().hidden.includes('feeds')) setAsking(true);
    else router.navigate('/feeds' as never);
  }, [router]);

  const show = useCallback(() => {
    setAsking(false);
    setTabPrefs((p) => setTabShown(p, 'feeds', true));
    router.navigate('/feeds' as never);
  }, [router]);

  const dialog = (
    <Dialog
      visible={asking}
      onClose={() => setAsking(false)}
      title={feedsTabOffCopy.title}
      actions={
        <ButtonPair>
          <Button label={feedsTabOffCopy.show} fullWidth onPress={show} />
          <Button label={feedsTabOffCopy.notNow} variant="secondary" fullWidth onPress={() => setAsking(false)} />
        </ButtonPair>
      }
    >
      <Text style={{ ...type.body, fontSize: type.size.md, color: colors.textMuted }}>{feedsTabOffCopy.body}</Text>
    </Dialog>
  );
  return { open, dialog };
}

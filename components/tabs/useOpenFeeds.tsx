import React, { useCallback, useEffect, useState } from 'react';
import { Text } from 'react-native';
import { useRouter } from 'expo-router';
import { Button, ButtonPair, Dialog } from '../ui';
import { useTheme } from '../../context/ThemeContext';
import { type } from '../../constants/theme';
import { feedsTabOffCopy } from '../../constants/copy';
import { setTabShown } from './tabPrefs';
import { getTabPrefs, setTabPrefs, useTabPrefs } from './tabPrefsStore';

/**
 * One "Open Feeds" for every button that has one. While the Feeds tab is turned off the user is asked first,
 * and only "Show Feeds tab" turns it on. The tab bar registers Feeds with no route (href null) until it
 * re-renders with the tab shown, so Feeds opens from an effect once the saved tab list says it is shown, not in
 * the same tick as the change. Render `dialog` once in the screen.
 */
export function useOpenFeeds(): { open: () => void; dialog: React.ReactElement } {
  const router = useRouter();
  const { colors } = useTheme();
  const [asking, setAsking] = useState(false);
  const [pending, setPending] = useState(false);
  const feedsOff = useTabPrefs().hidden.includes('feeds');

  useEffect(() => {
    if (!pending || feedsOff) return;
    setPending(false);
    router.navigate('/feeds' as never);
  }, [pending, feedsOff, router]);

  const open = useCallback(() => {
    if (getTabPrefs().hidden.includes('feeds')) setAsking(true);
    else router.navigate('/feeds' as never);
  }, [router]);

  const show = useCallback(() => {
    setAsking(false);
    setPending(true);
    setTabPrefs((p) => setTabShown(p, 'feeds', true));
  }, []);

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

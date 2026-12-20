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
  // Set by "Show Feeds tab": the screen is left at once, so the dialog must not give TalkBack focus back to the button
  // on the screen behind; Feeds takes it.
  const [leaving, setLeaving] = useState(false);
  const feedsOff = useTabPrefs().hidden.includes('feeds');

  // Feeds is a tab, so it opens on the tab bar as the root: pages pushed over it (Auto-download settings) are
  // closed first, and Back from Feeds then goes to Transfers and out of the app, not through those pages.
  const goFeeds = useCallback(() => {
    if (router.canDismiss()) router.dismissAll();
    router.navigate('/feeds' as never);
  }, [router]);

  useEffect(() => {
    if (!pending || feedsOff) return;
    setPending(false);
    goFeeds();
  }, [pending, feedsOff, goFeeds]);

  const open = useCallback(() => {
    if (getTabPrefs().hidden.includes('feeds')) {
      setLeaving(false);
      setAsking(true);
    }
    else goFeeds();
  }, [goFeeds]);

  const show = useCallback(() => {
    setLeaving(true);
    setAsking(false);
    setPending(true);
    setTabPrefs((p) => setTabShown(p, 'feeds', true));
  }, []);

  const dialog = (
    <Dialog
      visible={asking}
      onClose={() => setAsking(false)}
      returnFocusRef={leaving ? null : undefined}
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

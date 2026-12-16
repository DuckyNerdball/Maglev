import { setTabShown } from './tabPrefs';
import { getTabPrefs, setTabPrefs } from './tabPrefsStore';

/** Whether the user has the Feeds tab turned off (the default on a new install). */
export const feedsTabOff = (): boolean => getTabPrefs().hidden.includes('feeds');

/**
 * Opens Feeds. A hidden tab is not reachable by route (it lands on Transfers), so the tab is turned on first.
 * Every "Open Feeds" button goes through here so they all behave the same.
 */
export function openFeeds(router: { navigate(href: any): void }): void {
  if (feedsTabOff()) setTabPrefs((p) => setTabShown(p, 'feeds', true));
  router.navigate('/feeds');
}

import { router } from 'expo-router';
import { foundTray, notices } from '../constants/copy';

/**
 * The "already in Transfers" notice. With the id of the download that holds the link it gets an Open button for that
 * download's page; the engine gives no id when it can't name one (a playlist), and then there is only the message. The
 * singleton router is used so a notice raised while a sheet closes still works after its screen is gone, and `navigate`
 * so a second tap on a notice that is still up stays on the page. An id removed meanwhile lands on the download page's own
 * "not found" state.
 */
export function duplicateNotice(id?: string) {
  return id
    ? { message: notices.addDownload.duplicate, actionLabel: foundTray.open, onAction: () => router.navigate({ pathname: '/download/[id]', params: { id } }) }
    : { message: notices.addDownload.duplicate };
}

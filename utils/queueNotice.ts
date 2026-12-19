import { router } from 'expo-router';
import { queueCopy } from '../constants/copy';

/**
 * The notice after "Add to queue": it says the link is waiting and View goes to Transfers, where it sits under Not
 * started. The singleton router is used, as in duplicateNotice, so a notice raised while a screen closes still works.
 */
export function queuedNotice() {
  return { message: queueCopy.added, actionLabel: queueCopy.view, onAction: () => router.navigate('/') };
}

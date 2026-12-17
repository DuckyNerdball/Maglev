/**
 * What Resume does for a torrent that a file health tag holds. Pure, so
 * scripts/test-resume-held.js can check it.
 *
 * A torrent held by `files_changed` needs Recheck (on its page), and one held by `files_missing` or `files_foreign`
 * needs a choice there (Needs your choice), not Resume. Resume is not offered for it, "Resume all" and bulk Resume
 * skip it, and a Resume that reaches the engine anyway explains itself.
 */
import { notices } from '../../constants/copy.ts';
import { isHeldByFiles, needsChoice } from './model.ts';

/** The toast action that goes to the torrent's page, where the Recheck banner or the folder choice is. */
export const OPEN_TORRENT_LABEL = 'Open';

export interface ResumeNotice {
  message: string;
  /** The toast carries an "Open" action that goes to the torrent's page. */
  openTorrent: boolean;
}

/**
 * The toast for a resume that failed. A file-health hold shows the engine's own message ("Files were changed after
 * downloading. Recheck them first.") with Open. Any other failure keeps the generic text.
 */
export function resumeFailureNotice(
  res: { code?: string; debugMessage?: string },
  torrent: { pausedBy?: string | null; health?: string | null } | undefined,
  label: string,
): ResumeNotice {
  // FILES_MISSING always leads to the page: the engine tags the torrent in the same call, so the row may not show
  // the tag yet when the toast appears.
  if (res.code === 'FILES_MISSING' && res.debugMessage) return { message: res.debugMessage, openTorrent: true };
  if (res.code === 'UNSUPPORTED' && torrent && isHeldByFiles(torrent) && res.debugMessage) return { message: res.debugMessage, openTorrent: true };
  return { message: notices.engine.resumeFailed(label), openTorrent: false };
}

/**
 * True when a resume failed because the torrent's files are gone or belong to an earlier install: the failures that
 * Needs your choice answers. Only these invite the choice dialog on the torrent's page; any other failure (a network
 * error, a full disk) must not open it, even if a file scan finds a problem a moment later.
 */
export function resumeFailedOnFiles(
  res: { ok?: boolean; code?: string },
  torrent: { pausedBy?: string | null; health?: string | null } | undefined,
): boolean {
  if (res.ok) return false;
  if (res.code === 'FILES_MISSING') return true;
  return res.code === 'UNSUPPORTED' && !!torrent && needsChoice(torrent);
}

/** The torrents "Resume all" and bulk Resume act on: paused by the user (or by nothing), and not held by a file health tag. */
export function resumableIds<T extends { id: string; state: string; pausedBy?: string | null; health?: string | null }>(
  torrents: readonly T[],
  skip: (id: string) => boolean = () => false,
): string[] {
  return torrents
    .filter((t) => t.state === 'PAUSED' && (!t.pausedBy || t.pausedBy === 'user') && !isHeldByFiles(t) && !skip(t.id))
    .map((t) => t.id);
}

/**
 * The fields of a torrent row or a link download that tell whether it ever ran. A torrent says `PAUSED` and counts
 * `downloadedBytes`; a link download says `paused` and counts `downloaded`.
 */
export interface NotStartedRow {
  state: string;
  pausedBy?: string | null;
  finished?: boolean;
  allSkipped?: boolean;
  health?: string | null;
  downloadedBytes?: number;
  heldBytes?: number;
  downloaded?: number;
  sessionBytes?: number;
  activeSecs?: number;
  stream?: { segmentsDone: number } | null;
  debridJobId?: string | null;
  existing?: unknown;
}

/**
 * True for a transfer that was added to the queue and has never run: paused by the user (or by nothing), with no byte
 * downloaded and no second spent downloading. It is worked out from the row, not stored, so it needs no new engine
 * state: the first byte or the first second of work moves the row out of the group by itself, and a transfer the user
 * paused after it ran keeps its bytes or seconds and never matches. Seeding, finished, skip-all, file-health-held,
 * waiting-for-a-choice and debrid rows never match. A stream or joined video counts its parts as bytes too.
 */
export function isNotStarted(row: NotStartedRow): boolean {
  if (row.state !== 'PAUSED' && row.state !== 'paused') return false;
  if (row.pausedBy && row.pausedBy !== 'user') return false;
  if (row.finished || row.allSkipped || row.health || row.debridJobId || row.existing) return false;
  const bytes = Math.max(row.downloadedBytes ?? 0, row.heldBytes ?? 0, row.downloaded ?? 0, row.sessionBytes ?? 0);
  return bytes === 0 && (row.activeSecs ?? 0) === 0 && (row.stream?.segmentsDone ?? 0) === 0;
}

/** The "Not started" header row of the Transfers list, with what Start all acts on. */
export interface NotStartedHeader {
  kind: 'notStarted';
  key: 'g:not-started';
  count: number;
  torrentIds: string[];
  downloadIds: string[];
}

type ListRow = { kind: string; key: string; torrent?: NotStartedRow & { id: string }; download?: NotStartedRow & { id: string } };

/**
 * Moves the not-started rows to the top of the list, in their current order, under one header row. Rows that follow
 * the filter, search and sort are already the only ones passed in, so the group does too. With none, the list is
 * returned as it came (same array, so nothing re-renders).
 */
export function groupNotStarted<T extends ListRow>(items: readonly T[]): readonly (T | NotStartedHeader)[] {
  const group: T[] = [];
  const rest: T[] = [];
  for (const it of items) {
    const row = it.kind === 'torrent' ? it.torrent : it.kind === 'download' ? it.download : undefined;
    (row && isNotStarted(row) ? group : rest).push(it);
  }
  if (group.length === 0) return items;
  const header: NotStartedHeader = {
    kind: 'notStarted',
    key: 'g:not-started',
    count: group.length,
    torrentIds: group.flatMap((g) => (g.kind === 'torrent' && g.torrent ? [g.torrent.id] : [])),
    downloadIds: group.flatMap((g) => (g.kind === 'download' && g.download ? [g.download.id] : [])),
  };
  return [header, ...group, ...rest];
}

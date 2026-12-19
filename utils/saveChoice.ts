import type { SortByTypeFolders, SortCategoryId } from '../modules/maglev-engine/src/MaglevEngine.types.ts';
import { cleanSortFolderName } from '../modules/maglev-engine/src/sortFolders.ts';
import { normalizeFolderPath } from '../modules/maglev-engine/src/savedFolders.ts';
import { saveToCard } from '../constants/copy.ts';
import { buildSavePreview, friendlySavePath, type SavePreviewInput } from './sortDestination.ts';

/**
 * Where one download goes, as the "Save to" card offers it. The default folder setting never changes because of a pick.
 *  - `default`: straight into the download folder, no type folder.
 *  - `auto`: sorted by type, the type Maglev reads from the file (Sort by type is on and nothing else was picked).
 *  - `type`: one type folder (Videos, Music...), under the name the person gave it in Settings.
 *  - `folder`: a folder of the person's own, as a plain path.
 */
export type SaveChoice =
  | { kind: 'default' }
  | { kind: 'auto' }
  | { kind: 'type'; id: SortCategoryId }
  | { kind: 'folder'; path: string };

/** What goes to `startDownload` and `addTorrent` (a torrent reads `folder` as `outputFolder`). */
export interface SaveTarget {
  sort: boolean;
  category?: SortCategoryId;
  folder?: string;
}

/** The three options as they sit in a `startDownload` or `addTorrent` call (a torrent names its folder `outputFolder`). */
export function saveOptions(t: SaveTarget): { sort: boolean; category?: SortCategoryId; folder?: string } {
  return { sort: t.sort, ...(t.category ? { category: t.category } : {}), ...(t.folder ? { folder: t.folder } : {}) };
}

/** The same choice twice, for deciding which chip is selected. */
export function sameChoice(a: SaveChoice, b: SaveChoice): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'type' && b.kind === 'type') return a.id === b.id;
  if (a.kind === 'folder' && b.kind === 'folder') return a.path === b.path;
  return true;
}

/**
 * What is in force: the person's pick, or what they would get with no pick, which is the detected type when Sort by
 * type is on and the download folder when it is off. A pick of "by type" is void once the setting is turned off.
 */
export function effectiveChoice(picked: SaveChoice | null, sortEnabled: boolean): SaveChoice {
  if (picked) return picked.kind === 'auto' && !sortEnabled ? { kind: 'default' } : picked;
  return sortEnabled ? { kind: 'auto' } : { kind: 'default' };
}

/**
 * The options for one download or torrent. `detectedId` is the type Maglev read from the file, or null while it is
 * unknown: the engine then decides when the download starts. `other` is left to the engine too, as it always was.
 */
export function saveTarget(choice: SaveChoice, detectedId: SortCategoryId | null): SaveTarget {
  switch (choice.kind) {
    case 'default':
      return { sort: false };
    case 'auto':
      return detectedId && detectedId !== 'other' ? { sort: true, category: detectedId } : { sort: true };
    case 'type':
      return { sort: true, category: choice.id };
    case 'folder':
      return { sort: false, folder: choice.path };
  }
}

/** `<root>/<name>` with one slash between, or null with no root. */
function under(root: string | null, name: string): string | null {
  const clean = cleanSortFolderName(name);
  if (!root || !clean) return null;
  return `${root.replace(/\/+$/, '')}/${clean}`;
}

/** The plain path a type folder has under the download folder, or null while the download folder is staged. */
export function typeFolderPath(root: string | null, folders: SortByTypeFolders, id: SortCategoryId): string | null {
  return under(root, folders[id]);
}

/**
 * Queues and batches (a post's photos, a list of links) take a folder and nothing else, so the choice has to be said as
 * one: Default is the download folder itself and a type is its folder under it. Sorting by type as a whole and "no folder"
 * need none. Null when the choice can't be said as a folder, which is Default or a type while the download folder is
 * staged and so has no path to name.
 */
export function queueFolder(
  choice: SaveChoice,
  ctx: { root: string | null; sortEnabled: boolean; folders: SortByTypeFolders },
): { folder: string | null } | null {
  switch (choice.kind) {
    case 'auto':
      return { folder: null };
    case 'default':
      if (!ctx.sortEnabled) return { folder: null };
      return ctx.root ? { folder: ctx.root.replace(/\/+$/, '') } : null;
    case 'type': {
      const p = typeFolderPath(ctx.root, ctx.folders, choice.id);
      return p ? { folder: p } : null;
    }
    case 'folder':
      return { folder: choice.path };
  }
}

/** The type whose folder is `path` under the download folder, or null. Case does not matter, as on the phone's storage. */
export function typeForPath(path: string, root: string | null, folders: SortByTypeFolders, ids: readonly SortCategoryId[]): SortCategoryId | null {
  const p = normalizeFolderPath(path)?.toLowerCase();
  if (!p) return null;
  for (const id of ids) {
    const t = typeFolderPath(root, folders, id);
    if (t && t.toLowerCase() === p) return id;
  }
  return null;
}

export interface SaveCardPreviewInput {
  choice: SaveChoice;
  /** The type folder name Maglev read from the file(s), or null while unknown. */
  detectedFolder: string | null;
  /** Several files at once: there is no single type, each file goes to its own. */
  batch: boolean;
  folders: SortByTypeFolders;
  isStagingRoot: boolean;
  storageStatus: SavePreviewInput['storageStatus'];
  rootDisplay: string;
  torrentSubfolder?: string | null;
  largestFileName?: string | null;
}

/**
 * The path and the line under it on the card. A type keeps the wording the add screens already had (it is picked when
 * the download starts, the unwritable-folder fallback, the torrent's largest file decides); the other two say
 * where the file goes in plain words.
 */
export function saveCardPreview(i: SaveCardPreviewInput): { destination: string; note: string | null } {
  const root = friendlySavePath(i.rootDisplay);
  switch (i.choice.kind) {
    case 'default':
      return { destination: root, note: saveToCard.noteDefault };
    case 'folder':
      return { destination: friendlySavePath(i.choice.path), note: saveToCard.noteOnlyThis };
    case 'type': {
      const p = buildSavePreview({
        sortEnabled: true,
        customFolderLabel: null,
        isStagingRoot: i.isStagingRoot,
        previewFolder: i.folders[i.choice.id],
        storageStatus: i.storageStatus,
        rootDisplay: i.rootDisplay,
        torrentSubfolder: i.torrentSubfolder,
      });
      return { destination: p.destination, note: p.note };
    }
    case 'auto': {
      if (i.batch) return { destination: root, note: saveToCard.noteBatchByType };
      const p = buildSavePreview({
        sortEnabled: true,
        customFolderLabel: null,
        isStagingRoot: i.isStagingRoot,
        previewFolder: i.detectedFolder,
        storageStatus: i.storageStatus,
        rootDisplay: i.rootDisplay,
        torrentSubfolder: i.torrentSubfolder,
        largestFileName: i.largestFileName,
      });
      return { destination: p.destination, note: p.note };
    }
  }
}

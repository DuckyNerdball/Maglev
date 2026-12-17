/**
 * Pure helpers for the folders a person picked for one download and Maglev remembers ("Saved folders").
 * No React or native module imports so Node tests can import directly.
 *
 * A saved folder is a plain absolute path the engine can write into. The default folder never changes because of one:
 * choosing it only sends that path with that one download.
 */

/** The list keeps this many folders. A new one pushes the oldest off. */
export const SAVED_FOLDERS_MAX = 20;

const MAX_PATH_LENGTH = 1024;

/**
 * An absolute path with one slash between segments and none at the end, or null when it can't be a folder Maglev may
 * write into: not absolute, a control character, a "." or ".." segment, too long, or the filesystem root itself.
 */
export function normalizeFolderPath(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed.startsWith('/') || trimmed.length > MAX_PATH_LENGTH) return null;
  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x1f\x7f]/.test(trimmed)) return null;
  const segments = trimmed.split('/').filter((s) => s !== '');
  if (segments.length === 0) return null;
  if (segments.some((s) => s === '.' || s === '..')) return null;
  return '/' + segments.join('/');
}

/** The last segment of a path, which is the name a person knows the folder by. */
export function folderLeaf(path: string): string {
  const parts = path.split('/').filter(Boolean);
  return parts[parts.length - 1] ?? path;
}

/**
 * Reads a stored list. Anything that is not an array of usable paths is dropped, repeats keep their first place
 * (paths compare exactly, upper and lower case are different folders), and the list stops at SAVED_FOLDERS_MAX.
 * Bad data gives an empty list, never a throw.
 */
export function sanitizeSavedFolders(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const p = normalizeFolderPath(item);
    if (!p || seen.has(p)) continue;
    seen.add(p);
    out.push(p);
    if (out.length >= SAVED_FOLDERS_MAX) break;
  }
  return out;
}

/**
 * The list after using `path`: it moves to the front, or is added there, and the oldest falls off past the cap.
 * Folders in `skip` (the download folder itself and the type folders) are never saved, because they already have
 * their own choice. They compare without regard to case, as the phone's storage does.
 */
export function rememberSavedFolder(list: readonly string[], path: string, skip: readonly string[] = []): string[] {
  const p = normalizeFolderPath(path);
  if (!p) return [...list];
  const lower = p.toLowerCase();
  for (const s of skip) {
    const n = normalizeFolderPath(s);
    if (n && n.toLowerCase() === lower) return [...list];
  }
  return [p, ...list.filter((x) => x !== p)].slice(0, SAVED_FOLDERS_MAX);
}

/** The list without `path`. */
export function forgetSavedFolder(list: readonly string[], path: string): string[] {
  return list.filter((x) => x !== path);
}

/**
 * A short name for each saved folder, in the same order. The last segment, except where two folders share it: those
 * add their parent ("Family/2024" and "Work/2024"), and further parents while they still match.
 */
export function savedFolderLabels(paths: readonly string[]): string[] {
  const parts = paths.map((p) => p.split('/').filter(Boolean));
  const depth = paths.map(() => 1);
  const label = (i: number) => parts[i].slice(Math.max(0, parts[i].length - depth[i])).join('/');
  for (let round = 0; round < 32; round++) {
    const groups = new Map<string, number[]>();
    paths.forEach((_p, i) => {
      const k = label(i).toLowerCase();
      groups.set(k, [...(groups.get(k) ?? []), i]);
    });
    let grew = false;
    for (const idx of groups.values()) {
      if (idx.length < 2) continue;
      for (const i of idx) {
        if (depth[i] < parts[i].length) {
          depth[i] += 1;
          grew = true;
        }
      }
    }
    if (!grew) break;
  }
  return paths.map((_p, i) => label(i) || paths[i]);
}

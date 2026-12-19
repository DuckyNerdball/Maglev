import { fileKind } from './fileKind.ts';

/** What the tree needs of a file. The engine's own file number (`index`) is the key for every tick: padding files leave gaps in it, so a row's position is never used. */
export interface TreeFile {
  index: number;
  path: string;
  length: number;
  /** Bytes on disk, for the torrent page. Left out where nothing is downloading yet. */
  progressBytes?: number;
}

/** One folder: its direct folders and files, and every file below it (`all`) for sizes, counts and ticking. */
export interface DirNode<T extends TreeFile = TreeFile> {
  /** Path from the top of the list, no root folder, "/" between names. The top itself is "". */
  path: string;
  name: string;
  folders: DirNode<T>[];
  files: T[];
  all: T[];
  bytes: number;
}

export interface FileTree<T extends TreeFile = TreeFile> {
  /** The one top folder every path sits under, skipped so the list starts one level in. "" when there is none. */
  root: string;
  /** Some path still holds a "/" after the root is skipped. Without it the list stays flat, as it always was. */
  hasFolders: boolean;
  top: DirNode<T>;
  dirs: Map<string, DirNode<T>>;
  files: readonly T[];
  /** A file's path from the top of the list ("Season 1/Episode 1.mkv"), by file number. */
  rel: Map<number, string>;
}

export type TickState = 'all' | 'some' | 'none';
export type ShowKind = 'video' | 'audio' | 'subtitles' | 'image' | 'other';
export const SHOW_KINDS: readonly ShowKind[] = ['video', 'audio', 'subtitles', 'image', 'other'];
export type FileSortKey = 'name' | 'size' | 'type';
export interface FileSort {
  key: FileSortKey;
  dir: 'asc' | 'desc';
}
export const DEFAULT_FILE_SORT: FileSort = { key: 'name', dir: 'asc' };

const SUBTITLE_EXT = new Set(['srt', 'sub', 'ass', 'ssa', 'vtt', 'idx', 'sup']);

/** Kind and lower-cased path of a file, worked out once per file object: a view is rebuilt on every search key and sort change. */
const metaCache = new WeakMap<object, { kind: ShowKind; lower: string }>();
function metaOf(f: { path: string }): { kind: ShowKind; lower: string } {
  let m = metaCache.get(f);
  if (!m) {
    m = { kind: showKind(f.path), lower: f.path.toLowerCase() };
    metaCache.set(f, m);
  }
  return m;
}

const segmentsOf = (path: string): string[] => {
  const segs = path.split('/').filter((s) => s.length > 0);
  return segs.length > 0 ? segs : [path];
};

/** Builds the folders of a file list. The top folder is skipped when every path sits under the same one. */
export function buildTree<T extends TreeFile>(files: readonly T[], keep?: { root: string; hasFolders: boolean }): FileTree<T> {
  const split = files.map((f) => segmentsOf(f.path));
  let root = '';
  if (split.length > 0 && split.every((s) => s.length >= 2 && s[0] === split[0][0])) root = split[0][0];
  // A subset of a list (one Show kind) keeps the root and folders of the whole list, so its rows line up with it.
  if (keep) root = keep.root;
  const rels = split.map((s) => (root ? s.slice(1) : s));
  const hasFolders = keep ? keep.hasFolders : rels.some((s) => s.length > 1);

  const top: DirNode<T> = { path: '', name: '', folders: [], files: [], all: [], bytes: 0 };
  const dirs = new Map<string, DirNode<T>>([['', top]]);
  const rel = new Map<number, string>();
  files.forEach((f, i) => {
    const segs = rels[i];
    rel.set(f.index, segs.join('/'));
    top.all.push(f);
    top.bytes += f.length;
    if (!hasFolders) {
      top.files.push(f);
      return;
    }
    let node = top;
    for (let d = 0; d < segs.length - 1; d++) {
      const path = segs.slice(0, d + 1).join('/');
      let next = dirs.get(path);
      if (!next) {
        next = { path, name: segs[d], folders: [], files: [], all: [], bytes: 0 };
        dirs.set(path, next);
        node.folders.push(next);
      }
      next.all.push(f);
      next.bytes += f.length;
      node = next;
    }
    node.files.push(f);
  });
  return { root, hasFolders, top, dirs, files, rel };
}

export const parentDir = (dir: string): string => dir.split('/').slice(0, -1).join('/');
export const dirName = (dir: string): string => dir.split('/').pop() ?? '';

/** Which "Show" chip a file belongs to. */
export function showKind(path: string): ShowKind {
  const ext = /\.([A-Za-z0-9]+)$/.exec(path)?.[1].toLowerCase();
  if (ext && SUBTITLE_EXT.has(ext)) return 'subtitles';
  const k = fileKind(path);
  return k === 'video' || k === 'audio' || k === 'image' ? k : 'other';
}

/** Ticked, partly ticked or unticked, from the files a row stands for. An empty folder reads unticked. */
export function tickState(files: readonly Pick<TreeFile, 'index'>[], selected: ReadonlySet<number>): TickState {
  let on = 0;
  for (const f of files) if (selected.has(f.index)) on++;
  return on === 0 ? 'none' : on === files.length ? 'all' : 'some';
}

/** How many of these files are ticked, and their bytes. */
export function tickTotals(files: readonly TreeFile[], selected: ReadonlySet<number>): { count: number; bytes: number } {
  let count = 0;
  let bytes = 0;
  for (const f of files) {
    if (!selected.has(f.index)) continue;
    count++;
    bytes += f.length;
  }
  return { count, bytes };
}

/**
 * Progress over the ticked files only. A skipped file can hold bytes written by a piece it shares with a neighbour; those
 * never count, so a folder is "done" only when every ticked file is.
 */
export function tickedProgress(
  files: readonly TreeFile[],
  selected: ReadonlySet<number>,
  /** Where a file's bytes on disk come from. Default: the file's own `progressBytes`. The torrent page reads them fresh each tick from a map, so the tree itself never rebuilds for progress. */
  bytesOf?: (f: TreeFile) => number,
): { doneBytes: number; wantBytes: number; allDone: boolean; fraction: number } {
  let doneBytes = 0;
  let wantBytes = 0;
  let allDone = true;
  let any = false;
  for (const f of files) {
    if (!selected.has(f.index)) continue;
    any = true;
    wantBytes += f.length;
    const have = Math.min(Math.max((bytesOf ? bytesOf(f) : f.progressBytes) ?? 0, 0), f.length);
    doneBytes += have;
    if (f.length > 0 && have < f.length) allDone = false;
  }
  return { doneBytes, wantBytes, allDone: any && allDone, fraction: wantBytes > 0 ? doneBytes / wantBytes : 0 };
}

/** The box on a folder or on the bar: unticks everything when all of it is ticked, otherwise ticks all of it. */
export function toggleFiles(selected: ReadonlySet<number>, files: readonly Pick<TreeFile, 'index'>[]): Set<number> {
  const next = new Set(selected);
  const untick = files.length > 0 && tickState(files, selected) === 'all';
  for (const f of files) {
    if (untick) next.delete(f.index);
    else next.add(f.index);
  }
  return next;
}

/** Sets every one of these files ticked or unticked. */
export function setFiles(selected: ReadonlySet<number>, files: readonly Pick<TreeFile, 'index'>[], on: boolean): Set<number> {
  const next = new Set(selected);
  for (const f of files) {
    if (on) next.add(f.index);
    else next.delete(f.index);
  }
  return next;
}

const CHUNK = /(\d+)|(\D+)/g;
const chunkCache = new Map<string, string[]>();
function chunksOf(name: string): string[] {
  let c = chunkCache.get(name);
  if (!c) {
    if (chunkCache.size > 20000) chunkCache.clear();
    c = name.toLowerCase().match(CHUNK) ?? [];
    chunkCache.set(name, c);
  }
  return c;
}

/** Names the way people count: "Episode 2" before "Episode 10", capitals ignored. */
export function compareNames(a: string, b: string): number {
  const ca = chunksOf(a);
  const cb = chunksOf(b);
  for (let i = 0; i < Math.min(ca.length, cb.length); i++) {
    const x = ca[i];
    const y = cb[i];
    if (x === y) continue;
    const nx = /^\d/.test(x);
    const ny = /^\d/.test(y);
    if (nx && ny) {
      // Digit runs of any length compare as text once the leading zeros are gone: Number() would lose the last digits.
      const sx = x.replace(/^0+/, '');
      const sy = y.replace(/^0+/, '');
      if (sx.length !== sy.length) return sx.length < sy.length ? -1 : 1;
      if (sx !== sy) return sx < sy ? -1 : 1;
      if (x.length !== y.length) return x.length - y.length;
    } else {
      const d = x.localeCompare(y, undefined, { sensitivity: 'base' });
      if (d !== 0) return d < 0 ? -1 : 1;
      return x < y ? -1 : 1;
    }
  }
  if (ca.length !== cb.length) return ca.length - cb.length;
  return a < b ? -1 : a > b ? 1 : 0;
}

const extOf = (name: string): string => /\.([A-Za-z0-9]+)$/.exec(name)?.[1].toLowerCase() ?? '';

export type FileRow<T extends TreeFile = TreeFile> =
  | { kind: 'up'; key: string; parent: string }
  | { kind: 'folder'; key: string; node: DirNode<T> }
  | { kind: 'file'; key: string; file: T; label: string };

export interface FileViewOptions {
  /** The folder being looked at, "" for the top. Ignored while a search or Show chip is on. */
  dir: string;
  query: string;
  show: ShowKind | null;
  sort: FileSort;
}

export interface FileView<T extends TreeFile = TreeFile> {
  rows: FileRow<T>[];
  /** What the bar's box acts on: this folder and everything below it, or the matches. */
  visible: T[];
  /** Every file the search and Show chip let through, wherever it sits. */
  matched: T[];
  /** The folder shown ("" when searching, filtering or flat). */
  dir: string;
  /** A search or Show chip is on. */
  filtering: boolean;
  /** The rows are one flat list (a search, or a torrent with no folders): no ".." row and no folder to go back from. */
  flat: boolean;
  /** Counts for the Show chips, over the files the search lets through. */
  counts: { all: number } & Record<ShowKind, number>;
}

function sortFiles<T extends TreeFile>(list: readonly T[], sort: FileSort, nameOf: (f: T) => string): T[] {
  const sign = sort.dir === 'asc' ? 1 : -1;
  const byName = (a: T, b: T) => compareNames(nameOf(a), nameOf(b));
  const cmp = (a: T, b: T): number => {
    if (sort.key === 'size') return a.length - b.length || byName(a, b);
    if (sort.key === 'type') {
      const x = extOf(a.path);
      const y = extOf(b.path);
      return x === y ? byName(a, b) : x < y ? -1 : 1;
    }
    return byName(a, b);
  };
  return [...list].sort((a, b) => sign * cmp(a, b) || a.index - b.index);
}

function sortFolders<T extends TreeFile>(list: readonly DirNode<T>[], sort: FileSort): DirNode<T>[] {
  const sign = sort.dir === 'asc' ? 1 : -1;
  const cmp = (a: DirNode<T>, b: DirNode<T>) => (sort.key === 'size' ? a.bytes - b.bytes || compareNames(a.name, b.name) : compareNames(a.name, b.name));
  return [...list].sort((a, b) => sign * cmp(a, b));
}

/**
 * The rows for one look at the list: a folder's contents, or flat results while searching. A Show chip alone filters
 * inside the folders: folders without that kind drop out, and a folder's size and counts are that kind's.
 */
export function buildView<T extends TreeFile>(tree: FileTree<T>, opts: FileViewOptions): FileView<T> {
  const q = opts.query.trim().toLowerCase();
  const queried = q ? tree.files.filter((f) => metaOf(f).lower.includes(q)) : [...tree.files];
  const counts = { all: queried.length, video: 0, audio: 0, subtitles: 0, image: 0, other: 0 };
  for (const f of queried) counts[metaOf(f).kind]++;
  const matched = opts.show ? queried.filter((f) => metaOf(f).kind === opts.show) : queried;
  const filtering = q.length > 0 || opts.show !== null;
  // Never the one top folder: the same words before every file would push out the part that tells them apart.
  const labelOf = (f: T) => tree.rel.get(f.index) ?? f.path;

  const searching = q.length > 0;
  if (searching || !tree.hasFolders) {
    const list = filtering ? matched : tree.files;
    const rows = sortFiles(list, opts.sort, labelOf).map((file): FileRow<T> => ({ kind: 'file', key: String(file.index), file, label: labelOf(file) }));
    return { rows, visible: [...list], matched, dir: '', filtering, flat: true, counts };
  }

  // Only a Show chip is on: browse the folders of just that kind.
  const shown = opts.show ? buildTree(matched, { root: tree.root, hasFolders: true }) : tree;
  // A folder the chip emptied is gone: stand in the nearest folder above that still has files.
  let want = opts.dir;
  while (want !== '' && !shown.dirs.has(want)) want = parentDir(want);
  const node = shown.dirs.get(want) ?? shown.top;
  const rows: FileRow<T>[] = [];
  if (node.path !== '') rows.push({ kind: 'up', key: 'up', parent: parentDir(node.path) });
  for (const d of sortFolders(node.folders, opts.sort)) rows.push({ kind: 'folder', key: 'd:' + d.path, node: d });
  const leaf = (f: T) => shown.rel.get(f.index)?.split('/').pop() ?? f.path;
  for (const file of sortFiles(node.files, opts.sort, leaf)) rows.push({ kind: 'file', key: String(file.index), file, label: leaf(file) });
  return { rows, visible: node.all, matched, dir: node.path, filtering, flat: false, counts };
}

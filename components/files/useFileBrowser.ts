import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { BackHandler } from 'react-native';
import { useFocusEffect } from 'expo-router';
import {
  DEFAULT_FILE_SORT,
  buildTree,
  buildView,
  dirName,
  parentDir,
  type FileSort,
  type FileTree,
  type FileView,
  type ShowKind,
  type TreeFile,
} from '../../utils/fileTree';

export interface FileBrowser<T extends TreeFile = TreeFile> {
  tree: FileTree<T>;
  view: FileView<T>;
  /** The folder shown, "" at the top. */
  dir: string;
  /** Name of that folder, for the bar and for screen readers. */
  dirLabel: string;
  canGoUp: boolean;
  enter: (dir: string) => void;
  goUp: () => void;
  query: string;
  setQuery: (q: string) => void;
  show: ShowKind | null;
  setShow: (k: ShowKind | null) => void;
  sort: FileSort;
  setSort: (s: FileSort) => void;
  searchOpen: boolean;
  toggleSearch: () => void;
  sortOpen: boolean;
  setSortOpen: (open: boolean) => void;
  /** A search or Show chip is on. */
  filtering: boolean;
  /** The rows are one flat list (a search, or no folders). A Show chip alone keeps the folders. */
  flat: boolean;
  /** The sort is not Name, ascending, or a Show chip is on: the dot on the sort button. */
  active: boolean;
  /** Drops the search and the Show chip. */
  clearFilter: () => void;
  /** Back to the top with no search or Show chip, for a new torrent. */
  reset: () => void;
}

/**
 * Where the user is in a torrent's file list: the folder, the search, the Show chip and the sort, and the rows they make.
 * One hook for Add torrent, the torrent page and the debrid Choose files page. Android back goes up a folder first
 * (while `backEnabled`: the torrent page turns it off on its other tabs).
 */
export function useFileBrowser<T extends TreeFile>(files: readonly T[], backEnabled = true): FileBrowser<T> {
  const tree = useMemo(() => buildTree(files), [files]);
  const [dirState, setDir] = useState('');
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [show, setShow] = useState<ShowKind | null>(null);
  const [sort, setSort] = useState<FileSort>(DEFAULT_FILE_SORT);
  const [searchOpen, setSearchOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);

  const view = useMemo(() => buildView(tree, { dir: dirState, query: deferredQuery, show, sort }), [tree, dirState, deferredQuery, show, sort]);
  const dir = view.dir;
  // A Show chip can empty the folder being looked at. The view stands in a folder above; make that the real place, so
  // Clear does not jump back into the folder.
  useEffect(() => {
    if (!view.flat && dirState !== view.dir) setDir(view.dir);
  }, [view.flat, view.dir, dirState]);
  const canGoUp = dir !== '' && !view.flat;
  const goUp = useCallback(() => setDir(parentDir(dir)), [dir]);

  useFocusEffect(
    useCallback(() => {
      if (!canGoUp || !backEnabled) return undefined;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        goUp();
        return true;
      });
      return () => sub.remove();
    }, [canGoUp, backEnabled, goUp]),
  );

  const toggleSearch = useCallback(() => {
    setSearchOpen((open) => {
      if (open) setQuery('');
      return !open;
    });
  }, []);
  const clearFilter = useCallback(() => {
    setQuery('');
    setShow(null);
    setSearchOpen(false);
  }, []);
  const reset = useCallback(() => {
    setDir('');
    clearFilter();
  }, [clearFilter]);

  return {
    tree,
    view,
    dir,
    dirLabel: dirName(dir),
    canGoUp,
    enter: setDir,
    goUp,
    query,
    setQuery,
    show,
    setShow,
    sort,
    setSort,
    searchOpen,
    toggleSearch,
    sortOpen,
    setSortOpen,
    filtering: view.filtering,
    flat: view.flat,
    active: show !== null || sort.key !== DEFAULT_FILE_SORT.key || sort.dir !== DEFAULT_FILE_SORT.dir,
    clearFilter,
    reset,
  };
}

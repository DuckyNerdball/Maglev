import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  SORT_CATEGORY_IDS,
  maglevEngine,
  normalizeFolderPath,
  rememberSavedFolder,
  savedFolderLabels,
  type SortByTypeFolders,
  type SortCategoryId,
} from 'maglev-engine';
import { useSettings } from '../../context/SettingsContext';
import { useEngineState } from '../../context/EngineContext';
import { notices } from '../../constants/copy';
import { pickFolderForThisDownload } from '../../utils/downloadFolder';
import { categoryIdForFolder } from '../../utils/sortDestination';
import {
  effectiveChoice,
  queueFolder,
  saveCardPreview,
  saveTarget,
  typeFolderPath,
  typeForPath,
  type SaveChoice,
  type SaveTarget,
} from '../../utils/saveChoice';
import { saveFolder, saveRoot, subfolderName } from '../browser/saveTo';

/** What an add screen tells the card about the download it is for. */
export interface SaveToInput {
  /** The type folder name Maglev read from the file or files (the engine's own answer), or null while unknown. */
  detectedFolder?: string | null;
  /** Several files at once: no single type, so the card offers "By type" as a whole. */
  batch?: boolean;
  /** This add can only name a folder (a queue of photos, a batch of links), so only choices that can be said as one are offered. */
  folderOnly?: boolean;
  /** The add takes a folder and nothing else, and what is left follows the settings (a torrent sent to a debrid service). */
  followSettings?: boolean;
  /** A torrent with several files lands in a folder of its own name. */
  torrentSubfolder?: string | null;
  /** The file that decides a torrent's type. */
  largestFileName?: string | null;
}

export interface SaveTo {
  /** What is in force, after the pick and the settings. */
  choice: SaveChoice;
  select: (next: SaveChoice | null) => void;
  /** For `startDownload` (`sort`, `category`, `folder`) and `addTorrent` (`folder` is its `outputFolder`). */
  target: SaveTarget;
  /** For a queue or a batch, which take a folder only. */
  queue: () => { folder: string | null };
  destination: string;
  note: string | null;
  /** The download folder as a plain path, or null while it is staged (no per-download subfolder can be made there). */
  root: string | null;
  rootDisplay: string;
  sortEnabled: boolean;
  typeFolders: SortByTypeFolders;
  detectedFolder: string | null;
  batch: boolean;
  folderOnly: boolean;
  followSettings: boolean;
  /** Every saved folder, newest first, and a short name for each. */
  saved: readonly string[];
  savedLabels: readonly string[];
  /** The type folders the card may offer. */
  offerableTypes: readonly SortCategoryId[];
  /** Default can be said (it can't for a queue while the download folder is staged and Sort by type is on). */
  offerDefault: boolean;
  /** A problem with the folder itself (the picker failed, the folder has no plain path). */
  error: string | null;
  /** The chosen folder can't be written: Start and Add to queue wait for a new pick. */
  blocked: boolean;
  pickFromPhone: () => Promise<void>;
  /** Uses `<download folder>/<name>`. False when the name is empty after cleaning or there is no folder to put it in. */
  useNewFolder: (name: string) => boolean;
  /** Call once an add worked: a folder in use moves to the front of the saved list. A new pick is saved when it is made. */
  remember: () => void;
  /** Call with the code of a failed add: a refused write into the chosen folder blocks it. */
  noteAddFailure: (code?: string) => void;
}

/**
 * The state behind the "Save to" card. A pick is for one download: it is held here, goes out with that download,
 * and never touches the default folder. The first chip follows the settings until something is picked.
 */
export function useSaveTo(input: SaveToInput = {}): SaveTo {
  const { detectedFolder = null, batch = false, folderOnly = false, followSettings = false, torrentSubfolder = null, largestFileName = null } = input;
  const { settings, updateSettings } = useSettings();
  const { defaultStoragePath, storageStatus } = useEngineState();
  const [picked, setPicked] = useState<SaveChoice | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [probe, setProbe] = useState<{ path: string; writable: boolean } | null>(null);
  // Goes up with every pick, so picking the same folder again after putting it back looks at it again.
  const [picks, setPicks] = useState(0);

  const sortEnabled = settings.storage.sortByType.enabled;
  const typeFolders = settings.storage.sortByType.folders;
  const saved = settings.storage.savedFolders;
  const root = saveRoot(defaultStoragePath, settings.downloadFolder);
  const rootDisplay = settings.downloadFolder?.displayName ?? storageStatus?.path ?? defaultStoragePath;
  const isStaging = settings.downloadFolder?.mode === 'staging';

  const queueCtx = useMemo(() => ({ root, sortEnabled, folders: typeFolders }), [root, sortEnabled, typeFolders]);
  const offerDefault = !folderOnly || queueFolder({ kind: 'default' }, queueCtx) !== null;
  const offerableTypes = useMemo(
    () =>
      batch || followSettings
        ? []
        : SORT_CATEGORY_IDS.filter((id) => !folderOnly || queueFolder({ kind: 'type', id }, queueCtx) !== null),
    [batch, followSettings, folderOnly, queueCtx],
  );

  // A choice that this add can't say any more (the screen switched to a queue while Default was picked, or a torrent
  // went to a debrid service, which takes a folder and nothing else) falls back to what the settings give, rather than
  // sending something the card does not show.
  const choice = useMemo(() => {
    const c = effectiveChoice(picked, sortEnabled);
    if (followSettings && (c.kind === 'type' || c.kind === 'default')) return effectiveChoice(null, sortEnabled);
    if (folderOnly && queueFolder(c, queueCtx) === null) return effectiveChoice(null, sortEnabled);
    return c;
  }, [picked, sortEnabled, followSettings, folderOnly, queueCtx]);

  const detectedId = batch ? null : categoryIdForFolder(typeFolders, detectedFolder);
  const target = useMemo(() => saveTarget(choice, detectedId), [choice, detectedId]);
  const preview = useMemo(
    () =>
      saveCardPreview({
        choice,
        detectedFolder: batch ? null : detectedFolder,
        batch,
        folders: typeFolders,
        isStagingRoot: isStaging,
        storageStatus,
        rootDisplay,
        torrentSubfolder,
        largestFileName,
      }),
    [choice, detectedFolder, batch, typeFolders, isStaging, storageStatus, rootDisplay, torrentSubfolder, largestFileName],
  );

  const select = useCallback((next: SaveChoice | null) => {
    setPicked(next);
    setPicks((n) => n + 1);
    setError(null);
    setRefused(null);
  }, []);

  // A saved folder is looked at each time it is chosen, not on a timer. A probe that can't answer counts as fine: the
  // add itself still reports a real refusal.
  const folderPath = choice.kind === 'folder' ? choice.path : null;
  // The folder a person just picked, kept out of Saved folders until it is known to work.
  const unsavedPick = useRef<string | null>(null);
  const saveRef = useRef<(path: string) => void>(() => {});
  useEffect(() => {
    if (!folderPath) {
      setProbe(null);
      return;
    }
    let alive = true;
    maglevEngine
      .folderWritable(folderPath)
      .then((r) => {
        if (!alive) return;
        setProbe(r.ok ? { path: folderPath, writable: r.writable } : null);
        // A folder just picked or named joins Saved folders only once it can be written. One the probe can't judge is
        // saved by the add that succeeds (`remember`).
        if (r.ok && r.writable && unsavedPick.current === folderPath) {
          unsavedPick.current = null;
          saveRef.current(folderPath);
        }
      })
      .catch(() => {
        if (alive) setProbe(null);
      });
    return () => {
      alive = false;
    };
  }, [folderPath, picks]);
  const blocked = folderPath != null && ((probe?.path === folderPath && !probe.writable) || refused === folderPath);

  // The folders that already have a chip of their own are never saved: the download folder and the type folders.
  const neverSaved = useMemo(() => {
    const out: string[] = [];
    if (root) {
      out.push(root);
      for (const id of SORT_CATEGORY_IDS) {
        const p = typeFolderPath(root, typeFolders, id);
        if (p) out.push(p);
      }
    }
    return out;
  }, [root, typeFolders]);

  const save = useCallback(
    (path: string) => {
      updateSettings((prev) => ({
        storage: { ...prev.storage, savedFolders: rememberSavedFolder(prev.storage.savedFolders, path, neverSaved) },
      }));
    },
    [updateSettings, neverSaved],
  );
  saveRef.current = save;

  // One place that turns a folder a person named or picked into a choice. The download folder and a type folder are not
  // "their own folders": they select the chip they already have and are not saved.
  const adopt = useCallback(
    (raw: string) => {
      const path = normalizeFolderPath(raw);
      if (!path) {
        setError(notices.inline.folderNotDirect);
        return;
      }
      if (root && path.toLowerCase() === root.replace(/\/+$/, '').toLowerCase()) {
        select(followSettings ? null : { kind: 'default' });
        return;
      }
      const type = typeForPath(path, root, typeFolders, SORT_CATEGORY_IDS);
      if (type && !followSettings) {
        select({ kind: 'type', id: type });
        return;
      }
      // Saved once the check says it can be written, so a folder that never worked doesn't end up in the list.
      unsavedPick.current = type ? null : path;
      select({ kind: 'folder', path });
    },
    [root, typeFolders, followSettings, select, save],
  );

  const pickFromPhone = useCallback(async () => {
    setError(null);
    try {
      const res = await pickFolderForThisDownload(() => maglevEngine.pickFolder());
      if (res.kind === 'cancelled') return;
      if (res.kind === 'unsupported') {
        setError(notices.inline.folderNotDirect);
        return;
      }
      adopt(res.path);
    } catch {
      setError(notices.inline.folderPickerFailed);
    }
  }, [adopt]);

  const useNewFolder = useCallback(
    (name: string) => {
      const path = root ? saveFolder(root, subfolderName(name)) : null;
      if (!path) return false;
      adopt(path);
      return true;
    },
    [root, adopt],
  );

  const remember = useCallback(() => {
    if (choice.kind === 'folder') save(choice.path);
  }, [choice, save]);

  const noteAddFailure = useCallback(
    (code?: string) => {
      if (choice.kind === 'folder' && (code === 'PERMISSION' || code === 'STORAGE_UNAVAILABLE')) setRefused(choice.path);
    },
    [choice],
  );

  const queue = useCallback(() => queueFolder(choice, queueCtx) ?? { folder: null }, [choice, queueCtx]);
  const savedLabels = useMemo(() => savedFolderLabels(saved), [saved]);

  return {
    choice,
    select,
    target,
    queue,
    destination: preview.destination,
    note: preview.note,
    root,
    rootDisplay,
    sortEnabled,
    typeFolders,
    detectedFolder,
    batch,
    folderOnly,
    followSettings,
    saved,
    savedLabels,
    offerableTypes,
    offerDefault,
    error,
    blocked,
    pickFromPhone,
    useNewFolder,
    remember,
    noteAddFailure,
  };
}

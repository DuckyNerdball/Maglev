import React, { useEffect, useState } from 'react';
import { Stack, useRouter } from 'expo-router';
import {
  DEFAULT_SORT_FOLDERS,
  maglevEngine,
  SORT_CATEGORY_IDS,
  type SortCategoryId,
  type StorageStatus,
} from 'maglev-engine';
import { useSettings } from '../../context/SettingsContext';
import { useEngineActions, useEngineState } from '../../context/EngineContext';
import { Banner, Button, ListRow, Toggle } from '../../components/ui';
import { FocusAnchor, rowKey } from '../../components/settings/settingsFocus';
import { Caption, Card, Section, SettingsPage, friendlyPath } from '../../components/settings/SettingsParts';
import { RenameTypeFolderSheet } from '../../components/settings/RenameTypeFolderSheet';
import { banners, notices, savedFoldersCopy, sortByTypeCopy } from '../../constants/copy';
import { haptic } from '../../constants/haptics';

const hideCopy = {
  title: 'Hide from gallery',
  subtitle: "Photos and video apps won't list Maglev's downloads. Your files stay in the folder.",
  caption: 'Turning this off shows only new files. Files already hidden show up the next time they are scanned.',
} as const;

export default function StorageSettings() {
  const { settings, updateSettings } = useSettings();
  const router = useRouter();
  const { storageStatus: contextStorageStatus, defaultStoragePath } = useEngineState();
  const { showNotice } = useEngineActions();
  const [liveStorageStatus, setLiveStorageStatus] = useState<StorageStatus | null>(null);
  const [error, setError] = useState<{ kind: 'pick' | 'reset'; message: string } | null>(null);
  const [editingCategory, setEditingCategory] = useState<SortCategoryId | null>(null);
  const folder = settings.downloadFolder;
  const sortByType = settings.storage.sortByType;
  const folders = sortByType.folders;
  const storageStatus = liveStorageStatus ?? contextStorageStatus;

  const refreshStorageStatus = () => {
    maglevEngine.getStorageStatus().then(setLiveStorageStatus).catch(() => {});
  };

  // The engine pushes a status whenever the folder's state changes (access lost, a copy failing). Following it keeps the
  // banner true while this screen stays open, instead of showing the snapshot taken when it opened.
  useEffect(() => {
    if (contextStorageStatus) setLiveStorageStatus(contextStorageStatus);
  }, [contextStorageStatus]);

  useEffect(() => {
    refreshStorageStatus();
  }, [folder?.uri, folder?.displayName, sortByType.enabled, folders]);

  const change = async () => {
    setError(null);
    try {
      const res = await maglevEngine.pickDownloadFolder();
      if ('cancelled' in res) return;
      updateSettings({ downloadFolder: { uri: res.uri, displayName: res.displayName, mode: res.mode } });
      haptic('done');
      showNotice({ message: notices.storage.folderUpdated }, 2500);
    } catch {
      haptic('fail');
      setError({ kind: 'pick', message: notices.inline.folderPickerFailed });
    }
  };

  // The native side keeps its own copy of the picked folder and saves there, so it is cleared first.
  const useDefault = async () => {
    setError(null);
    try {
      await maglevEngine.useDefaultDownloadFolder();
      updateSettings({ downloadFolder: null });
      haptic('done');
      showNotice({ message: notices.storage.defaultFolderRestored }, 2500);
    } catch {
      haptic('fail');
      setError({ kind: 'reset', message: notices.inline.defaultFolderFailed });
    }
  };

  const handleRenameSave = (id: SortCategoryId, name: string) => {
    updateSettings((prev) => ({
      storage: {
        ...prev.storage,
        sortByType: {
          ...prev.storage.sortByType,
          folders: {
            ...prev.storage.sortByType.folders,
            [id]: name,
          },
        },
      },
    }));
    setEditingCategory(null);
  };

  const rootDisplay = folder ? folder.displayName : friendlyPath(storageStatus?.path || defaultStoragePath);
  const rootLeaf = (folder?.displayName || rootDisplay).split(/[\\/]/).filter(Boolean).pop() || 'Maglev';
  const unwritableFolder =
    sortByType.enabled && !storageStatus?.safLost && !storageStatus?.fallback
      ? storageStatus?.typeFolders?.find((f) => !f.usable) ?? null
      : null;

  const caption = !folder
    ? 'Files are saved to the default folder.'
    : folder.mode === 'staging'
      ? 'Files are copied there when they finish.'
      : 'Files are saved straight to this folder.';

  return (
    <SettingsPage title="Storage">
      <Stack.Screen options={{ headerShown: false }} />
      {storageStatus?.safLost ? (
        <Banner tone="danger" title={banners.storage.folderAccessLost.title} body={banners.storage.folderAccessLost.body} actionLabel="Pick again" onAction={change} actionBeside />
      ) : storageStatus?.fallback ? (
        <Banner tone="info" title={banners.storage.appStorageFallback.title} body={banners.storage.appStorageFallback.body} actionLabel="Choose folder" onAction={change} actionBeside />
      ) : unwritableFolder ? (
        <Banner
          tone="warning"
          title={sortByTypeCopy.unwritableBanner.title(unwritableFolder.name)}
          body={sortByTypeCopy.unwritableBanner.body(rootLeaf)}
          actionLabel={sortByTypeCopy.unwritableBanner.action}
          onAction={() => setEditingCategory(unwritableFolder.id)}
          actionBeside
        />
      ) : null}
      {error ? (
        <Banner
          tone="danger"
          title={error.message}
          actionLabel="Retry"
          onAction={error.kind === 'reset' ? useDefault : change}
        />
      ) : null}
      <Card>
        <ListRow
          icon="folder"
          title="Download folder"
          subtitle={rootDisplay}
          onPress={change}
        />
      </Card>
      <Caption>{caption}</Caption>
      <Button label="Change folder" onPress={change} variant="primary" fullWidth />
      {folder ? (
        <Button label="Use default folder" onPress={useDefault} variant="ghost" fullWidth />
      ) : null}
      <Card>
        <ListRow
          title={sortByTypeCopy.toggle.title}
          subtitle={sortByTypeCopy.toggle.subtitle}
          accessory={
            <Toggle
              value={sortByType.enabled}
              onValueChange={(v) =>
                updateSettings((prev) => ({
                  storage: {
                    ...prev.storage,
                    sortByType: { ...prev.storage.sortByType, enabled: v },
                  },
                }))
              }
              accessibilityLabel={sortByTypeCopy.toggle.title}
            />
          }
        />
      </Card>
      {/* Always shown, greyed out while Sort by type is off, so a search for these rows still has somewhere to land. */}
      <FocusAnchor anchorKey={rowKey('Type folders')}>
        <Section title="Type folders" caption={sortByType.enabled ? sortByTypeCopy.section.caption : sortByTypeCopy.section.captionOff}>
          {/* Literal title keeps settings search section matching aligned with the rendered heading. */}
          <Card>
            {SORT_CATEGORY_IDS.map((id) => (
              <ListRow
                key={id}
                title={folders[id]}
                subtitle={sortByTypeCopy.subtitles[id]}
                disabled={!sortByType.enabled}
                onPress={() => setEditingCategory(id)}
              />
            ))}
          </Card>
        </Section>
      </FocusAnchor>
      <Card>
        <ListRow
          icon="folder"
          title={savedFoldersCopy.title}
          subtitle={savedFoldersCopy.subtitle}
          value={String(settings.storage.savedFolders.length)}
          onPress={() => router.push('/settings/saved-folders' as never)}
        />
      </Card>
      <Card>
        <ListRow
          title={hideCopy.title}
          subtitle={hideCopy.subtitle}
          accessory={
            <Toggle
              value={settings.storage.hideFromGallery}
              onValueChange={(v) => updateSettings((prev) => ({ storage: { ...prev.storage, hideFromGallery: v } }))}
              accessibilityLabel={hideCopy.title}
            />
          }
        />
      </Card>
      <Caption>{hideCopy.caption}</Caption>
      <RenameTypeFolderSheet
        visible={editingCategory !== null}
        categoryId={editingCategory}
        folders={folders}
        onClose={() => setEditingCategory(null)}
        onSave={handleRenameSave}
      />
    </SettingsPage>
  );
}

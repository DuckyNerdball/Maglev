import React, { useMemo, useState } from 'react';
import { StyleSheet } from 'react-native';
import { Stack } from 'expo-router';
import { savedFolderLabels } from 'maglev-engine';
import { useSettings } from '../../context/SettingsContext';
import { useMaglevEngine as useEngine } from '../../context/EngineContext';
import { Button, ButtonPair, Dialog, EmptyBlock, IconButton, ListRow } from '../../components/ui';
import { Caption, Card, SettingsPage } from '../../components/settings/SettingsParts';
import { savedFoldersCopy } from '../../constants/copy';
import { haptic } from '../../constants/haptics';
import { friendlySavePath } from '../../utils/sortDestination';

/**
 * The folders picked for one download. Taking one off the list never touches the files in it, and Undo (through the
 * usual notice) puts it back where it was.
 */
export default function SavedFoldersSettings() {
  const { settings, updateSettings } = useSettings();
  const { showNotice } = useEngine();
  const [confirmClear, setConfirmClear] = useState(false);
  const saved = settings.storage.savedFolders;
  const labels = useMemo(() => savedFolderLabels(saved), [saved]);

  const setList = (change: (list: string[]) => string[]) =>
    updateSettings((prev) => ({ storage: { ...prev.storage, savedFolders: change(prev.storage.savedFolders) } }));

  // Undo puts a folder back at its old place, unless it was added again meanwhile.
  const restore = (paths: string[], at: number[]) =>
    setList((list) => {
      const next = [...list];
      paths.forEach((p, i) => {
        if (!next.includes(p)) next.splice(Math.min(at[i], next.length), 0, p);
      });
      return next;
    });

  const remove = (index: number) => {
    const path = saved[index];
    const name = labels[index];
    haptic('tap');
    setList((list) => list.filter((p) => p !== path));
    showNotice({ message: savedFoldersCopy.removed(name), actionLabel: savedFoldersCopy.undo, onAction: () => restore([path], [index]) }, 6000);
  };

  const clearAll = () => {
    const paths = saved;
    setConfirmClear(false);
    haptic('commit');
    setList(() => []);
    showNotice(
      { message: savedFoldersCopy.cleared(paths.length), actionLabel: savedFoldersCopy.undo, onAction: () => restore(paths, paths.map((_, i) => i)) },
      6000,
    );
  };

  return (
    <SettingsPage title={savedFoldersCopy.title}>
      <Stack.Screen options={{ headerShown: false }} />
      {saved.length === 0 ? (
        <EmptyBlock icon="folder" title={savedFoldersCopy.emptyTitle} body={savedFoldersCopy.emptyBody} />
      ) : (
        <>
          <Card>
            {saved.map((path, i) => (
              <ListRow
                key={path}
                icon="folder"
                title={labels[i]}
                subtitle={friendlySavePath(path)}
                accessory={<IconButton icon="trash" accessibilityLabel={savedFoldersCopy.remove(labels[i])} onPress={() => remove(i)} />}
              />
            ))}
          </Card>
          <Caption>{savedFoldersCopy.caption}</Caption>
          <Button
            label={savedFoldersCopy.clearAll}
            variant="danger"
            onPress={() => {
              haptic('warn');
              setConfirmClear(true);
            }}
          />
        </>
      )}
      <Dialog
        visible={confirmClear}
        onClose={() => setConfirmClear(false)}
        title={savedFoldersCopy.clearTitle}
        icon="trash"
        actions={
          <ButtonPair>
            <Button label={savedFoldersCopy.clearAll} variant="danger" fullWidth onPress={clearAll} />
            <Button label={savedFoldersCopy.keep} variant="ghost" fullWidth onPress={() => setConfirmClear(false)} />
          </ButtonPair>
        }
      >
        {savedFoldersCopy.clearBody}
      </Dialog>
    </SettingsPage>
  );
}

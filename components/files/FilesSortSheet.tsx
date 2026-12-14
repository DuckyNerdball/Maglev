import React from 'react';
import { StyleSheet, View } from 'react-native';
import { spacing } from '../../constants/theme';
import { folderViewCopy as copy } from '../../constants/copy';
import type { FileSort, FileSortKey, ShowKind } from '../../utils/fileTree';
import { SHOW_KINDS } from '../../utils/fileTree';
import { Chip, ListRow, SegmentedControl, Sheet } from '../ui';

const KEYS: readonly FileSortKey[] = ['name', 'size', 'type'];

export interface FilesSortSheetProps {
  visible: boolean;
  onClose: () => void;
  sort: FileSort;
  onSort: (next: FileSort) => void;
  show: ShowKind | null;
  onShow: (kind: ShowKind | null) => void;
  /** Files each Show chip would list, for the search that is on. Kinds with none are left out. */
  counts: { all: number } & Record<ShowKind, number>;
}

/**
 * The sort sheet of a file list. Laid out like the Transfers sort sheet (direction, then keys), with the Show chips
 * under it. The sheet stays open on a pick, so a sort and a chip can be set in one visit.
 */
export function FilesSortSheet({ visible, onClose, sort, onSort, show, onShow, counts }: FilesSortSheetProps) {
  const kinds = SHOW_KINDS.filter((k) => counts[k] > 0 || show === k);
  return (
    <Sheet visible={visible} onClose={onClose} title={copy.sortTitle}>
      <View style={styles.dir}>
        <SegmentedControl<FileSort['dir']>
          value={sort.dir}
          onChange={(dir) => onSort({ ...sort, dir })}
          options={[
            { value: 'asc', label: copy.ascending },
            { value: 'desc', label: copy.descending },
          ]}
        />
      </View>
      {KEYS.map((key) => (
        <ListRow key={key} title={copy.sortKeys[key]} selected={sort.key === key} onPress={() => onSort({ ...sort, key })} />
      ))}
      {kinds.length > 0 ? (
        <View style={styles.show}>
          <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={copy.show}>
            <Chip label={copy.all} count={counts.all} selected={show === null} role="radio" onPress={() => onShow(null)} />
            {kinds.map((k) => (
              <Chip key={k} label={copy.kinds[k]} count={counts[k]} selected={show === k} role="radio" onPress={() => onShow(show === k ? null : k)} />
            ))}
          </View>
        </View>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  dir: { marginBottom: spacing.md },
  show: { marginTop: spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});

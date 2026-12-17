import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { ThemeColors, spacing, type } from '../../constants/theme';
import { tabsCopy } from '../../constants/copy';
import { IconButton, Sheet } from '../ui';
import { LOCKED_TABS, type TabId } from './tabPrefs';

const copy = tabsCopy.reorder;

/**
 * Move up / Move down for every tab, for anyone who can't hold and drag. The rows are the same list the drag uses and
 * a move goes through the same step function, so the order and the announcement match.
 */
export function ReorderTabsSheet({
  visible,
  onClose,
  rows,
  onStep,
  returnFocusRef,
}: {
  visible: boolean;
  onClose: () => void;
  rows: TabId[];
  onStep: (id: TabId, dir: 'up' | 'down') => void;
  returnFocusRef: React.RefObject<any>;
}) {
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  return (
    <Sheet visible={visible} onClose={onClose} title={copy.title} returnFocusRef={returnFocusRef}>
      <View style={s.list}>
        {rows.map((id, i) => {
          const name = tabsCopy.names[id];
          return (
            <View key={id} style={s.row} testID={`reorder-row-${id}`}>
              {/* The name wraps instead of being cut, so a large font never splits it mid-word. */}
              <View style={s.text}>
                <Text style={s.title}>{name}</Text>
                <Text style={s.subtitle}>{copy.position(i + 1, rows.length)}</Text>
                {LOCKED_TABS.includes(id) ? <Text style={s.subtitle}>{tabsCopy.alwaysShown}</Text> : null}
              </View>
              <IconButton icon="arrow-up" accessibilityLabel={copy.moveUp(name)} disabled={i === 0} onPress={() => onStep(id, 'up')} />
              <IconButton icon="arrow-down" accessibilityLabel={copy.moveDown(name)} disabled={i === rows.length - 1} onPress={() => onStep(id, 'down')} />
            </View>
          );
        })}
      </View>
    </Sheet>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    list: { paddingBottom: spacing.lg },
    row: { flexDirection: 'row', alignItems: 'center', minHeight: 64, paddingHorizontal: spacing.lg, gap: spacing.xs },
    text: { flex: 1, paddingVertical: spacing.sm },
    title: { ...type.body, fontSize: type.size.lg, color: c.text },
    subtitle: { ...type.body, fontSize: type.size.sm, color: c.textMuted, marginTop: 2 },
  });

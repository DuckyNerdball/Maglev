import React from 'react';
import { browserTabs } from '../../constants/copy';
import { haptic } from '../../constants/haptics';
import { ListRow, Sheet } from '../ui';

const G = browserTabs.groups;

export interface TabMenuProps {
  visible: boolean;
  /** The tab's title, as the sheet title. */
  title: string;
  /** The tab is in a group: offer "Remove from group". */
  grouped: boolean;
  /** False for a sign-in tab: it never joins a group (it is never saved, so its group would vanish half-empty). */
  canGroup: boolean;
  onAddToGroup: () => void;
  onRemoveFromGroup: () => void;
  onCloseTab: () => void;
  /** Opened from a group page: move the tab one place in the group. Left out at the top or bottom, and on the tab list. */
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onClose: () => void;
  /** Where TalkBack focus goes when the menu closes: the tab's row. A group page row leaves it out: its ⋮ opened the menu. */
  returnFocusRef?: React.RefObject<any>;
}

/** A tab row's ⋮ button or a long press: the menu rows behind the gestures, so nothing is gesture-only. */
export function TabMenu({ visible, title, grouped, canGroup, onAddToGroup, onRemoveFromGroup, onCloseTab, onMoveUp, onMoveDown, onClose, returnFocusRef }: TabMenuProps) {
  const run = (fn: () => void) => () => {
    haptic('select');
    fn();
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={title} returnFocusRef={returnFocusRef} testID="tab-menu">
      {onMoveUp ? <ListRow icon="arrow-up" title={G.moveUp} onPress={run(onMoveUp)} /> : null}
      {onMoveDown ? <ListRow icon="arrow-down" title={G.moveDown} onPress={run(onMoveDown)} /> : null}
      {canGroup ? <ListRow icon="grid-3x2" title={G.addToGroup} onPress={run(onAddToGroup)} /> : null}
      {grouped ? <ListRow icon="minus" title={G.removeFromGroup} onPress={run(onRemoveFromGroup)} /> : null}
      <ListRow icon="close" title={G.closeTab} onPress={run(onCloseTab)} />
    </Sheet>
  );
}

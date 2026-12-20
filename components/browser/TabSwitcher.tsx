import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, FlatList, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../context/ThemeContext';
import { ThemeColors, radius, spacing, touch, type } from '../../constants/theme';
import { browserTabs } from '../../constants/copy';
import { haptic } from '../../constants/haptics';
import { hostOf } from '../../utils/browserUrl';
import {
  getGroup,
  getTab,
  groupTabs,
  isBlank,
  nextGroupColor,
  pickerGroups,
  type SwitcherEntry,
  type Tab,
  type TabGroup,
  type TabsState,
} from '../../utils/browser/tabs';
import { Button, IconButton, ListRow, PressableScale, Sheet, useNarrowText } from '../ui';
import { afterSheetCloses } from './FloatingSheet';
import { overlayComing, returnFocusTo } from '../../utils/lastPressed';
import { GroupDot, colourName, groupTitle } from './groupParts';
import { GroupPage, type TabRowPart } from './GroupPage';
import { GroupPicker } from './GroupPicker';
import { GroupSheet } from './GroupSheet';
import { TabMenu } from './TabMenu';
import type { GroupActions } from './useGroupActions';

const G = browserTabs.groups;

export interface TabSwitcherProps {
  state: TabsState;
  /** Newest first, a group as one entry (`switcherEntries`). */
  entries: SwitcherEntry[];
  activeId: string;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  /** A new tab, in `groupId` when given ("+" on a group page). */
  onNewTab: (groupId?: string) => void;
  onCloseAll: () => void;
  /** Leaves the switcher without choosing. */
  onDismiss: () => void;
  /** Opens straight on this group's page (the strip's group button); Back then leaves the switcher. */
  initialGroup?: string | null;
  groups: GroupActions;
  /** False for a tab that may never join a group (a sign-in tab). */
  canGroup: (tabId: string) => boolean;
}

export const titleOf = (t: Tab): string => t.title || (isBlank(t) ? browserTabs.switcher.blankTitle : hostOf(t.url) || t.url);

/** The hosts of a group's first tabs, for the second line of its card. */
function hostsOf(tabs: Tab[]): string {
  const hosts = [...new Set(tabs.map((t) => (isBlank(t) ? '' : hostOf(t.url))).filter(Boolean))].slice(0, 4);
  return hosts.length ? hosts.join(', ') : browserTabs.switcher.blankTitle;
}

type SheetState =
  | null
  | { mode: 'create'; tabId: string | null }
  | { mode: 'edit'; groupId: string; focus: 'name' | 'colour' };

/** The full-screen tab list, and the group page over it. The parent unmounts it when closed. */
export function TabSwitcher({ state, entries, activeId, onSelect, onClose, onNewTab, onCloseAll, onDismiss, initialGroup, groups, canGroup }: TabSwitcherProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<any>(null);
  const [page, setPage] = useState<string | null>(initialGroup ?? null);
  const [tabMenu, setTabMenu] = useState<string | null>(null);
  const [picker, setPicker] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SheetState>(null);
  const dotRef = useRef<any>(null);
  const titleRef = useRef<any>(null);
  // Each tab row's node by tab id. The list re-renders rows while the menu is up, so the node pressed to open the menu can
  // be gone by the time it closes; the menu and the group picker hand TalkBack focus back to the tab's row as it is now.
  const rowRefs = useRef(new Map<string, any>());
  // The same for each group's card in the list, and each row's main button and ⋮ on the group page.
  const cardRefs = useRef(new Map<string, any>());
  const pageRows = useRef(new Map<string, Partial<Record<TabRowPart, any>>>());
  const onPageRowNode = (id: string, part: TabRowPart, node: any) => {
    const parts = pageRows.current.get(id) ?? {};
    if (node) parts[part] = node;
    else delete parts[part];
    if (parts.row || parts.more) pageRows.current.set(id, parts);
    else pageRows.current.delete(id);
  };
  const focusTab = useRef<string | null>(null);
  // Which control of a group page row opened its menu: focus goes back to that one while the row is still there.
  const menuFrom = useRef<TabRowPart>('row');
  if (tabMenu) focusTab.current = tabMenu;
  if (picker) focusTab.current = picker;
  // Read when focus moves, so they hold what is on screen then, not when the menu opened.
  const latest = useRef({ state, page: null as string | null });
  const tabRowRef = useMemo(
    () => ({
      get current() {
        const id = focusTab.current ?? '';
        const { state: now, page: onPage } = latest.current;
        const tab = getTab(now, id);
        // In the list: the tab's row, or the card of the group it just joined.
        if (!onPage) return rowRefs.current.get(id) ?? (tab?.group ? cardRefs.current.get(tab.group) : null) ?? null;
        // On a group page the list under it is hidden from TalkBack, so never its rows. While the tab is still in the
        // group, the control of its row that opened the menu takes focus back (the ⋮ says the new place after a move);
        // once the tab left (removed, moved to another group, closed), the page's title does.
        if (tab?.group !== onPage) return titleRef.current;
        const parts = pageRows.current.get(id);
        return parts?.[menuFrom.current] ?? parts?.row ?? parts?.more ?? titleRef.current;
      },
    }),
    [],
  );
  // Opens a sheet once the menu that asked for it is gone. The menu's own hand-back waits for it, so its tab row is not
  // read just before the new sheet's title.
  const openNext = (fn: () => void) => {
    overlayComing();
    afterSheetCloses(fn);
  };
  // A row taken out of the group with no menu (the screen reader's action, or a drop on "Remove from group") leaves
  // focus on nothing, so it goes to the page's title, or to the tab's row once the emptied page has closed.
  const removeFromPage = (id: string) => {
    focusTab.current = id;
    groups.removeFromGroup(id);
    returnFocusTo(tabRowRef);
  };
  const openTabMenu = (id: string, from: TabRowPart) => {
    menuFrom.current = from;
    setTabMenu(id);
  };
  // Large text: the words "New tab" would leave no room for the heading.
  const narrow = useNarrowText();

  const pageGroup = getGroup(state, page);
  latest.current = { state, page: pageGroup?.id ?? null };
  // The group page is drawn over this list, not in a modal, so while it is open the list and its header are hidden
  // from a screen reader; otherwise it would walk the covered tabs behind the group.
  const underGroup = pageGroup ? ({ accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const) : null;
  // The group went (deleted, emptied, ungrouped): back to the list, or out when the page was opened from the strip.
  useEffect(() => {
    if (page && !pageGroup) {
      if (initialGroup) onDismiss();
      else setPage(null);
    }
  }, [page, pageGroup, initialGroup, onDismiss]);

  const back = () => {
    if (initialGroup) onDismiss();
    else setPage(null);
  };
  // Android back on a group page opened from the list goes back to the list. Added after the screen's own handler, so
  // it runs first.
  useEffect(() => {
    if (!page || initialGroup) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setPage(null);
      return true;
    });
    return () => sub.remove();
  }, [page, initialGroup]);

  const menuTab = tabMenu ? getTab(state, tabMenu) : undefined;
  // On a group page the menu also moves the tab one place, the same as a drag or the screen reader's actions. Focus then
  // goes back to the row's ⋮ button, whose label says the new position, so nothing is announced over it.
  const pageTabs = pageGroup ? groupTabs(state, pageGroup.id) : [];
  const menuAt = menuTab ? pageTabs.findIndex((t) => t.id === menuTab.id) : -1;
  const moveMenuTab = (to: number) => {
    const tab = menuTab;
    setTabMenu(null);
    if (!tab) return;
    groups.moveInGroup(tab.id, to);
  };
  const pickerTab = picker ? getTab(state, picker) : undefined;
  const editGroup = sheet?.mode === 'edit' ? getGroup(state, sheet.groupId) : undefined;
  const sheetInitial = editGroup ? { name: editGroup.name, color: editGroup.color } : { name: '', color: nextGroupColor(state) };

  const submitSheet = (meta: { name?: string; color?: TabGroup['color'] }) => {
    const cur = sheet;
    setSheet(null);
    if (!cur) return;
    if (cur.mode === 'edit') groups.updateGroup(cur.groupId, meta);
    else if (cur.tabId) groups.addToNewGroup(cur.tabId, meta);
    else {
      const id = groups.createGroup(meta);
      if (id) setPage(id);
    }
  };

  const renderTab = (item: Tab) => {
    const title = titleOf(item);
    const host = isBlank(item) ? '' : hostOf(item.url);
    const active = item.id === activeId;
    return (
      <View style={[styles.row, styles.tabRow, active && styles.rowActive]}>
        <PressableScale
          pressableRef={(node: any) => {
            if (node) rowRefs.current.set(item.id, node);
            else rowRefs.current.delete(item.id);
          }}
          onPress={() => {
            haptic('select');
            onSelect(item.id);
          }}
          onLongPress={() => {
            haptic('tap');
            openTabMenu(item.id, 'row');
          }}
          accessibilityRole="button"
          accessibilityLabel={host && host !== title ? `${title}, ${host}` : title}
          accessibilityState={{ selected: active }}
          accessibilityActions={canGroup(item.id) ? [{ name: 'longpress', label: G.addToGroup }] : []}
          onAccessibilityAction={(e) => {
            if (e.nativeEvent.actionName === 'longpress') openTabMenu(item.id, 'row');
          }}
          style={[styles.rowMain, styles.tabMain]}
        >
          {/* One line: the title takes the room and ends in "…", the host sits after it at up to 40% of the row. */}
          <View style={styles.tabLine}>
            <Text style={styles.title} numberOfLines={1}>
              {title}
            </Text>
            {host ? (
              <Text style={styles.host} numberOfLines={1}>
                {host}
              </Text>
            ) : null}
          </View>
        </PressableScale>
        <IconButton
          icon="close"
          accessibilityLabel={browserTabs.switcher.closeTabLabel(title)}
          onPress={() => {
            haptic('tap');
            onClose(item.id);
          }}
        />
      </View>
    );
  };

  const renderGroup = (group: TabGroup, tabs: Tab[]) => {
    const active = tabs.some((t) => t.id === activeId);
    const title = groupTitle(group, tabs.length);
    return (
      <View style={[styles.row, active && styles.rowActive]}>
        <PressableScale
          pressableRef={(node: any) => {
            if (node) cardRefs.current.set(group.id, node);
            else cardRefs.current.delete(group.id);
          }}
          onPress={() => {
            haptic('select');
            setPage(group.id);
          }}
          accessibilityRole="button"
          accessibilityLabel={G.cardLabel(group.name, tabs.length, colourName(group))}
          accessibilityState={{ selected: active }}
          style={styles.rowMain}
        >
          <View style={styles.groupLine}>
            <GroupDot group={group} />
            <Text style={styles.groupName} numberOfLines={1}>
              {title}
            </Text>
            {group.name ? <Text style={styles.count}>{G.count(tabs.length)}</Text> : null}
          </View>
          <Text style={styles.host} numberOfLines={1}>
            {hostsOf(tabs)}
          </Text>
        </PressableScale>
        <IconButton
          icon="close"
          accessibilityLabel={G.deleteGroupLabel(group.name)}
          onPress={() => {
            haptic('warn');
            groups.deleteGroup(group.id);
          }}
        />
      </View>
    );
  };

  return (
    // accessibilityViewIsModal only works on iOS. On Android the browser screen hides everything behind this list with
    // importantForAccessibility, and the list hides its own header and tabs while a group page is open.
    <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]} accessibilityViewIsModal>
      <View style={styles.header} {...underGroup}>
        <IconButton icon="back" accessibilityLabel="Close" onPress={onDismiss} />
        <Text style={styles.heading} numberOfLines={1} accessibilityRole="header">
          {browserTabs.switcher.title}
        </Text>
        {narrow ? (
          <IconButton icon="plus" accessibilityLabel={browserTabs.switcher.newTab} onPress={() => onNewTab()} />
        ) : (
          <Button label={browserTabs.switcher.newTab} icon="plus" variant="secondary" onPress={() => onNewTab()} />
        )}
        <IconButton icon="more" accessibilityLabel={browserTabs.switcher.menuLabel} pressableRef={menuRef} onPress={() => setMenuOpen(true)} />
      </View>
      <FlatList
        {...underGroup}
        data={entries}
        keyExtractor={(e) => (e.kind === 'tab' ? e.tab.id : e.group.id)}
        extraData={activeId}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (item.kind === 'tab' ? renderTab(item.tab) : renderGroup(item.group, item.tabs))}
      />
      <Sheet visible={menuOpen} onClose={() => setMenuOpen(false)} title={browserTabs.switcher.menuLabel} returnFocusRef={menuRef}>
        <ListRow
          icon="grid-3x2"
          title={G.newGroup}
          onPress={() => {
            setMenuOpen(false);
            haptic('select');
            openNext(() => setSheet({ mode: 'create', tabId: null }));
          }}
        />
        <ListRow
          icon="trash"
          title={browserTabs.switcher.closeAll}
          destructive
          onPress={() => {
            setMenuOpen(false);
            haptic('warn');
            onCloseAll();
          }}
        />
      </Sheet>
      {pageGroup ? (
        <GroupPage
          group={pageGroup}
          tabs={pageTabs}
          activeId={activeId}
          onBack={back}
          onSelect={onSelect}
          onCloseTab={onClose}
          onNewTab={() => onNewTab(pageGroup.id)}
          onRename={() => setSheet({ mode: 'edit', groupId: pageGroup.id, focus: 'name' })}
          onChangeColour={() => setSheet({ mode: 'edit', groupId: pageGroup.id, focus: 'colour' })}
          onUngroup={() => groups.ungroup(pageGroup.id)}
          onDelete={() => groups.deleteGroup(pageGroup.id)}
          onTabMenu={openTabMenu}
          onMove={groups.moveInGroup}
          onRemove={removeFromPage}
          onRowNode={onPageRowNode}
          dotRef={dotRef}
          titleRef={titleRef}
        />
      ) : null}
      <TabMenu
        visible={!!menuTab}
        title={menuTab ? titleOf(menuTab) : ''}
        grouped={!!getGroup(state, menuTab?.group)}
        canGroup={!!menuTab && canGroup(menuTab.id)}
        onAddToGroup={() => {
          const id = tabMenu;
          setTabMenu(null);
          openNext(() => setPicker(id));
        }}
        onRemoveFromGroup={() => {
          if (tabMenu) groups.removeFromGroup(tabMenu);
          setTabMenu(null);
        }}
        onCloseTab={() => {
          if (tabMenu) onClose(tabMenu);
          setTabMenu(null);
        }}
        onMoveUp={menuAt > 0 ? () => moveMenuTab(menuAt - 1) : undefined}
        onMoveDown={menuAt >= 0 && menuAt < pageTabs.length - 1 ? () => moveMenuTab(menuAt + 1) : undefined}
        onClose={() => setTabMenu(null)}
        returnFocusRef={tabRowRef}
      />
      <GroupPicker
        visible={!!pickerTab}
        returnFocusRef={tabRowRef}
        tabTitle={pickerTab ? titleOf(pickerTab) : ''}
        groups={pickerTab ? pickerGroups(state, pickerTab.id).map((group) => ({ group, count: groupTabs(state, group.id).length })) : []}
        currentId={pickerTab?.group ?? null}
        onPick={(groupId) => {
          if (picker) groups.addToGroup(picker, groupId);
          setPicker(null);
        }}
        onNewGroup={() => {
          const id = picker;
          setPicker(null);
          openNext(() => setSheet({ mode: 'create', tabId: id }));
        }}
        onClose={() => setPicker(null)}
      />
      <GroupSheet
        visible={sheet !== null && (sheet.mode === 'create' || !!editGroup)}
        mode={sheet?.mode === 'edit' ? 'edit' : 'create'}
        initial={sheetInitial}
        focus={sheet?.mode === 'edit' ? sheet.focus : undefined}
        onSubmit={submitSheet}
        onClose={() => setSheet(null)}
        returnFocusRef={sheet?.mode === 'edit' ? (sheet.focus === 'colour' ? dotRef : titleRef) : undefined}
      />
    </View>
  );
}

const makeStyles = (c: ThemeColors) =>
  StyleSheet.create({
    root: { ...StyleSheet.absoluteFill, backgroundColor: c.bg, zIndex: 10 },
    header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.xs, minHeight: 56 },
    heading: { ...type.heading, flex: 1, fontSize: type.size.lg, color: c.text },
    list: { padding: spacing.md, gap: spacing.sm },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 56,
      paddingLeft: spacing.md,
      paddingRight: spacing.xs,
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: radius.md,
    },
    rowActive: { borderColor: c.accent },
    rowMain: { flex: 1, minHeight: 56, justifyContent: 'center', paddingVertical: spacing.sm },
    tabRow: { minHeight: touch.min },
    tabMain: { minHeight: touch.min, paddingVertical: spacing.xs },
    tabLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    title: { ...type.mono, flex: 1, fontSize: type.size.md, color: c.text },
    host: { ...type.body, flexShrink: 0, maxWidth: '40%', fontSize: type.size.sm, color: c.textMuted },
    groupLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: touch.min / 2 },
    groupName: { ...type.bodyStrong, fontSize: type.size.md, color: c.text, flexShrink: 1 },
    count: { ...type.body, fontSize: type.size.sm, color: c.textMuted },
  });

import React from 'react';
import { IconActionRow, ListRow, Sheet, Toggle } from '../ui';
import type { IconAction } from '../ui/IconActionRow';
import { RELINK, notificationsCopy } from '../../constants/copy';

interface Props {
  visible: boolean;
  onClose: () => void;
  /** The file name, as the sheet's title. */
  title: string;
  onCopyLink: () => void;
  /** Delete: opens the two-step Remove flow. */
  onDelete: () => void;
  /** Change link…: left out unless this download can take a new link. */
  onChangeLink?: () => void;
  limitText: string;
  onSpeedLimit: () => void;
  /** Show in notifications: left out unless the download is unfinished. */
  follow?: { on: boolean; onChange: (on: boolean) => void };
  /** The ⋮ button that opened this sheet: TalkBack focus goes back to it on close. */
  returnFocusRef?: React.RefObject<any>;
}

/** The link download's overflow menu, laid out like the torrent's: two quick actions, then the settings-like rows. Share and Open folder are the page's own buttons. */
export function DownloadMoreSheet({ visible, onClose, title, onCopyLink, onDelete, onChangeLink, limitText, onSpeedLimit, follow, returnFocusRef }: Props) {
  const actions: IconAction[] = [];
  actions.push({ key: 'copy', icon: 'link', label: RELINK.copyLink, onPress: onCopyLink });
  actions.push({ key: 'delete', icon: 'trash', label: 'Delete', destructive: true, onPress: onDelete });
  return (
    <Sheet visible={visible} onClose={onClose} title={title} returnFocusRef={returnFocusRef}>
      <IconActionRow actions={actions} />
      {onChangeLink ? <ListRow title="Change link…" icon="link" onPress={onChangeLink} /> : null}
      <ListRow title="Speed limit" value={limitText} icon="speed-limit" onPress={onSpeedLimit} accessibilityLabel={`Speed limit, ${limitText}. Opens the speed limit options.`} />
      {follow ? (
        <ListRow
          title={notificationsCopy.followTitle}
          subtitle={notificationsCopy.followBody}
          icon="bell"
          accessory={<Toggle value={follow.on} onValueChange={follow.onChange} accessibilityLabel={notificationsCopy.followTitle} />}
        />
      ) : null}
    </Sheet>
  );
}

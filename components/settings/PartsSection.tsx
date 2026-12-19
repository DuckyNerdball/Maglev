import React from 'react';
import { Card } from './SettingsParts';
import { SliderSetting } from './SliderSetting';
import {
  DownloadParts,
  PART_CHOICES,
  STREAM_CHUNK_CHOICES,
  StreamChunks,
  useLinkDownloadPrefs,
} from '../../utils/prefs/linkDownloads';

/** Parts per download: links, video sites, the browser and playlists, and the video stream parts fetched at once that go with it. Rendered on Settings > Downloads. */
export function PartsSection() {
  const [prefs, update] = useLinkDownloadPrefs();
  return (
    <Card>
      <SliderSetting
        label="Parts per download"
        caption="More can be faster. Some servers allow only one."
        stops={PART_CHOICES}
        value={prefs.downloadParts}
        format={String}
        onChange={(v) => update({ downloadParts: v as DownloadParts })}
      />
      <SliderSetting
        label="Video stream parts at once"
        caption="For videos saved from sites. Faster on a fast connection. Uses more memory."
        stops={STREAM_CHUNK_CHOICES}
        value={prefs.streamChunks}
        format={String}
        onChange={(v) => update({ streamChunks: v as StreamChunks })}
      />
    </Card>
  );
}

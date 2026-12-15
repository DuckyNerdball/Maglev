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

/** "1, 2, 4, 8, 16 or 32": the allowed values read out for the typed-value sheet. */
const listed = (choices: readonly number[]) => `${choices.slice(0, -1).join(', ')} or ${choices[choices.length - 1]}`;

/** Both settings are a closed set (the engine only knows these), so typing accepts exactly the stops. */
const choiceTyping = (title: string, choices: readonly number[]) => ({
  title,
  subtitle: `Enter ${listed(choices)}.`,
  toText: String,
  parse: (raw: string) => {
    const n = /^\d+$/.test(raw) ? parseInt(raw, 10) : NaN;
    return choices.includes(n) ? n : null;
  },
  error: `Enter ${listed(choices)}.`,
});

/** Parts per download: links, video sites, the browser and playlists, and the video stream chunks that go with it. Rendered on Settings > Downloads. */
export function PartsSection() {
  const [prefs, update] = useLinkDownloadPrefs();
  return (
    <Card>
      <SliderSetting
        label="Parts per download"
        caption="More parts can be faster. Some servers refuse many at once, and Maglev then uses one."
        stops={PART_CHOICES}
        value={prefs.downloadParts}
        format={String}
        onChange={(v) => update({ downloadParts: v as DownloadParts })}
        typing={choiceTyping('Parts per download', PART_CHOICES)}
      />
      <SliderSetting
        label="Video stream chunks at once"
        caption="More can be faster on a fast connection. It also uses more memory."
        stops={STREAM_CHUNK_CHOICES}
        value={prefs.streamChunks}
        format={String}
        onChange={(v) => update({ streamChunks: v as StreamChunks })}
        typing={choiceTyping('Video stream chunks at once', STREAM_CHUNK_CHOICES)}
      />
    </Card>
  );
}

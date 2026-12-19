import React, { useState } from 'react';
import type { TorrentLimits } from 'maglev-engine';
import { SPEED_PRESET_MAP } from 'maglev-engine';
import { useSettings } from '../../context/SettingsContext';
import { Caption, BYTES_PER_MB, InputSheet } from '../settings/SettingsParts';
import { SliderSetting } from '../settings/SliderSetting';
import { SPEED_STOPS, formatMb, parseMb } from '../settings/SpeedSection';
import { Sheet } from '../ui';

type Dir = 'down' | 'up';

interface Props {
  visible: boolean;
  onClose: () => void;
  limits: TorrentLimits;
  /** Applied right away, no Save button. */
  onChange: (limits: TorrentLimits) => void;
  /** 'download' is for one link download: only a download limit, no upload field. */
  mode?: 'both' | 'download';
}

/** Overall limit from settings in bytes per second, 0 = none. */
function useGlobalLimit(dir: Dir): number {
  const { settings } = useSettings();
  const b = settings.bandwidth;
  const preset = dir === 'down' ? b.downloadPreset : b.uploadPreset;
  const custom = dir === 'down' ? b.downloadLimitBytesPerSec : b.uploadLimitBytesPerSec;
  return preset === 'CUSTOM' ? custom : SPEED_PRESET_MAP[preset];
}

// The slider works in MB/s like Settings > Speed and sharing, with No limit (Infinity) at its right end. The saved
// value stays bytes per second, 0 for none, so a limit set by the old buttons (512 KB/s, 1 MB/s, 5 MB/s) lands on a stop.
const toMb = (bps: number) => (bps > 0 ? bps / BYTES_PER_MB : Infinity);
const toBps = (mb: number) => (mb === Infinity ? 0 : Math.round(mb * BYTES_PER_MB));

/** Per-torrent download and upload limits. The overall limit still applies. */
export function SpeedLimitSheet({ visible, onClose, limits, onChange, mode = 'both' }: Props) {
  const [custom, setCustom] = useState<Dir | null>(null);
  const globalDown = useGlobalLimit('down');
  const globalUp = useGlobalLimit('up');
  const bps = (dir: Dir) => (dir === 'down' ? limits.downBps : limits.upBps);

  const set = (dir: Dir, value: number) =>
    onChange(dir === 'down' ? { downBps: value, upBps: limits.upBps } : { downBps: limits.downBps, upBps: value });

  return (
    <>
      <Sheet visible={visible && custom === null} onClose={onClose} title="Speed limit" subtitle={mode === 'download' ? 'Only for this download' : 'Only for this torrent'}>
        <SliderSetting
          label="Download limit"
          stops={SPEED_STOPS}
          value={toMb(limits.downBps)}
          format={formatMb}
          onChange={(mb) => set('down', toBps(mb))}
          customLabel="Custom"
          onCustom={() => setCustom('down')}
        />
        {mode !== 'download' ? (
          <SliderSetting
            label="Upload limit"
            stops={SPEED_STOPS}
            value={toMb(limits.upBps)}
            format={formatMb}
            onChange={(mb) => set('up', toBps(mb))}
            customLabel="Custom"
            onCustom={() => setCustom('up')}
          />
        ) : null}
        {(mode === 'download' ? globalDown > 0 : globalDown > 0 || globalUp > 0) ? (
          <Caption>The overall limit in Settings still applies. The lower of the two wins.</Caption>
        ) : null}
      </Sheet>
      <InputSheet
        visible={visible && custom !== null}
        title={custom === 'up' ? 'Custom upload limit' : 'Custom download limit'}
        subtitle="Enter a speed from 0.1 to 1000 MB/s. Drag the slider to the right end for No limit."
        initial={custom && bps(custom) > 0 ? String(parseFloat(toMb(bps(custom)).toFixed(2))) : ''}
        unit="MB/s"
        numeric
        decimal
        validate={(raw) => (parseMb(raw) === null ? 'Enter a number from 0.1 to 1000.' : null)}
        onClose={() => setCustom(null)}
        onSubmit={(raw) => {
          const mb = parseMb(raw);
          if (custom && mb !== null) set(custom, toBps(mb));
          setCustom(null);
        }}
      />
    </>
  );
}

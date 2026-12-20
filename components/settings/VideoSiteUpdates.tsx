import React, { useCallback, useEffect, useState } from 'react';
import { maglevEngine } from 'maglev-engine';
import { useEngineActions } from '../../context/EngineContext';
import { Button, ListRow, SectionHeader, Toggle } from '../ui';
import { Caption, Card } from './SettingsParts';
import { listsCopy } from '../../constants/copy';
import { videoSitesCopy } from '../../constants/selfUpdateCopy';
import { useUpdatePrefs } from '../../utils/prefs/update';
import { getVideoSitesReport, type VideoSitesReport } from '../../utils/videoSitesStatus';
import { relativeTime } from '../../utils/feeds';

/** The library's version name already reads "yt-dlp 2026.11.23"; keep only the number, since Settings never names the library. */
const bareVersion = (v: string | null | undefined): string | null => (v ? v.replace(/^yt-dlp\s+/i, '') : null);

/** Notice text for the video site reader's Check now button. A failure says which kind, from the updater's record. */
function readerNotice(status: string, rawVersion: string | null, report: VideoSitesReport | null): string {
  const version = bareVersion(rawVersion);
  const n = videoSitesCopy.notices;
  if (status === 'updated') return n.updated(version);
  if (status === 'current') return n.current(version);
  if (report?.result === 'rolledBack') return n.rolledBack;
  if (report?.result === 'blocked') return n.blocked;
  return n.failed;
}

/** The line under the reader row: why the last check didn't update, or that the built-in copy still runs. */
function readerResult(report: VideoSitesReport | null): string | null {
  if (!report) return null;
  const r = videoSitesCopy.results;
  // The run's own words (Python errors) stay in the debug log; Settings only says which kind of failure it was.
  if (report.result === 'rolledBack') {
    if (report.errorKind === 'timeout') return `${r.rolledBack}\n${r.rolledBackTimeout}`;
    return report.error ? `${r.rolledBack}\n${r.rolledBackError}` : r.rolledBack;
  }
  if (report.result === 'blocked') return r.blocked;
  if (report.result === 'failed') return r.failed(report.error);
  return report.builtIn ? videoSitesCopy.builtIn : null;
}

/** The updater's own report; where it isn't there (an older native build), the version and check time alone. */
async function readReport(): Promise<VideoSitesReport> {
  const full = await getVideoSitesReport();
  if (full) return full;
  const r = await maglevEngine.videoSitesStatus();
  return { version: r.version, lastCheckAt: r.lastCheckAt, result: null, error: null, errorKind: null, builtIn: false };
}

const VIDEO_SITES_CAPTION = 'Sites change often, so Maglev gets the newest video reader from GitHub.';

/** "Video support": the reader behind video page links changes often, so the app keeps it current. */
export function VideoSiteUpdates() {
  const { showNotice } = useEngineActions();
  const [prefs, setPrefs] = useUpdatePrefs();
  const [status, setStatus] = useState<VideoSitesReport | null>(null);
  const [checking, setChecking] = useState(false);
  useEffect(() => {
    let alive = true;
    void readReport().then((r) => {
      if (alive) setStatus(r);
    });
    return () => {
      alive = false;
    };
  }, []);
  const check = useCallback(async () => {
    setChecking(true);
    const res = await maglevEngine.videoSitesUpdate();
    const next = await readReport();
    setChecking(false);
    setStatus(next);
    showNotice({ message: readerNotice(res.ok ? res.status : 'failed', res.ok ? res.version : null, next) }, 3000);
  }, [showNotice]);
  const subtitle = status
    ? [videoSitesCopy.readerLine(bareVersion(status.version), status.lastCheckAt ? relativeTime(status.lastCheckAt) : null), readerResult(status)]
        .filter(Boolean)
        .join('\n')
    : ' ';
  return (
    <>
      <SectionHeader title="Video support" />
      <Caption>{VIDEO_SITES_CAPTION}</Caption>
      <Card>
        <ListRow
          title="Update automatically"
          subtitle={prefs.videoSitesMobile ? 'Once a day.' : 'Once a day on Wi-Fi.'}
          accessory={
            <Toggle
              value={prefs.videoSitesAuto}
              onValueChange={(videoSitesAuto) => setPrefs({ videoSitesAuto })}
              accessibilityLabel="Update the video reader automatically"
            />
          }
        />
        <ListRow
          title="Update on mobile data"
          accessory={
            <Toggle
              value={prefs.videoSitesMobile}
              onValueChange={(videoSitesMobile) => setPrefs({ videoSitesMobile })}
              accessibilityLabel="Update on mobile data"
            />
          }
        />
        <ListRow
          title="Video reader"
          subtitle={subtitle}
          accessory={
            <Button
              label={listsCopy.checkNow}
              variant="secondary"
              loading={checking}
              onPress={() => void check()}
              accessibilityLabel="Check now: Video reader"
            />
          }
        />
      </Card>
    </>
  );
}


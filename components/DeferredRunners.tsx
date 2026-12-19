import { useSubtitleRequests } from './subtitles/useSubtitleRequests';
import { useVideoSiteRefresh } from './transfers/useVideoSiteRefresh';

/** Runs the subtitle requests. Renders nothing; does no work while there are none. */
export function SubtitleRequestRunner() {
  useSubtitleRequests();
  return null;
}

/** Renders nothing. Keeps its own telemetry subscription so the navigator doesn't re-render on every tick. */
export function VideoSiteRefresher() {
  useVideoSiteRefresh();
  return null;
}

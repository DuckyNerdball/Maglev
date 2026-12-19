/**
 * Speed limits in one place: the slider stops shared by Settings > Speed and sharing and a transfer's own Speed limit
 * sheet, the typed-value rules, and the words a limit is shown with. Pure, so the checks can run it.
 */

/** Bytes in one MB as speed limits count it (1024 × 1024). */
export const BYTES_PER_MB = 1_048_576;

/**
 * Slider stops in MB/s. Infinity is the last stop: No limit. 0.5, 1, 2, 5 and 10 are the old preset buttons (512 KB/s
 * was one of them), so a limit saved with one lands exactly on its stop.
 */
export const SPEED_STOPS: readonly number[] = [0.25, 0.5, 1, 2, 3, 5, 7.5, 10, 15, 20, 30, 50, 75, 100, Infinity];
export const MIN_MB = 0.1;
export const MAX_MB = 1000;

/** "512 KB/s" below 1 MB/s, "5 MB/s" or "7.5 MB/s" above; "Unlimited" for 0. */
export function formatLimit(bytesPerSec: number): string {
  if (bytesPerSec <= 0) return 'Unlimited';
  const mb = bytesPerSec / BYTES_PER_MB;
  return mb >= 1 ? `${Number.isInteger(mb) ? mb : mb.toFixed(1)} MB/s` : `${Math.round(bytesPerSec / 1024)} KB/s`;
}

/** A slider value in MB/s as Settings shows it: "0.5 MB/s", "No limit". */
export const formatMb = (mb: number) => (mb === Infinity ? 'No limit' : `${parseFloat(mb.toFixed(2))} MB/s`);

/** Typed MB/s in [0.1, 1000], or null. A comma works as the decimal mark. */
export function parseMb(raw: string): number | null {
  const t = raw.trim().replace(',', '.');
  if (!/^(\d+\.?\d*|\.\d+)$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= MIN_MB && n <= MAX_MB ? n : null;
}

/** A saved limit (bytes per second, 0 = none) as a slider value in MB/s, Infinity for none. */
export const bpsToMb = (bps: number) => (bps > 0 ? bps / BYTES_PER_MB : Infinity);

/** A slider value in MB/s as the saved limit: bytes per second, 0 for No limit. */
export const mbToBps = (mb: number) => (mb === Infinity || !(mb > 0) ? 0 : Math.round(mb * BYTES_PER_MB));

/** A slider value with the same words as a transfer page's Speed limit row: "512 KB/s", "5 MB/s", "No limit". */
export const formatLimitMb = (mb: number) => (mb === Infinity ? 'No limit' : formatLimit(mbToBps(mb)));

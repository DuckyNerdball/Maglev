/**
 * "Test this download's connection" on a file the browser found, in pull request builds only (`debugActionsOn`). The
 * native side (debug/ConnectionTest.kt) sends that file's request four ways with the headers a download of it sends:
 * Maglev's downloader over HTTP/1.1 and HTTP/2, OkHttp, and Android's HttpEngine. This file makes the call and words
 * the answers; header values never come back from native, only which headers were sent.
 */
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { connectionTest as copy } from '../../constants/copy';
import { formatBytes } from '../../constants/format';

export type ConnClient = keyof typeof copy.clients;

export interface ConnAnswer {
  client: ConnClient;
  status: number | null;
  /** `http/1.1`, `h2` or `h3`. */
  protocol: string | null;
  server: string | null;
  cfRay: boolean;
  contentType: string | null;
  /** Where a 3xx answer points. No client follows it. */
  locationHost: string | null;
  blockPage: boolean;
  /** What makes Maglev's downloader switch protocol: any 403, or Cloudflare's 503 page. */
  refused: boolean;
  bytes: number;
  ms: number;
  error: string | null;
  skipped: string | null;
  /** Header names this client left out because it refused their values. Never the values. */
  unsent?: string[];
}

export interface ConnReport {
  host: string;
  android: number;
  proxy: boolean;
  sent: { cookie: boolean; referer: boolean; origin: boolean; userAgent: boolean };
  answers: ConnAnswer[];
}

export type ConnResult = { ok: true; report: ConnReport } | { ok: false; message: string };

type Native = { testConnection?: (url: string, optionsJson: string) => Promise<Record<string, unknown> | null> };
let native: Native | null = null;
try {
  native = Platform.OS === 'android' ? requireOptionalNativeModule<Native>('MaglevDebug') : null;
} catch {
  native = null;
}

/** Runs the test for `url` with the headers a download of it gets (`buildDownloadHeaders`). Never throws. */
export async function testConnection(url: string, headers: object): Promise<ConnResult> {
  if (!native?.testConnection) return { ok: false, message: copy.unavailable };
  try {
    const r = await native.testConnection(url, JSON.stringify({ headers }));
    if (!r || r.ok !== true || !Array.isArray(r.answers)) {
      return { ok: false, message: typeof r?.message === 'string' && r.message ? r.message : copy.unavailable };
    }
    return { ok: true, report: r as unknown as ConnReport };
  } catch (e) {
    return { ok: false, message: e instanceof Error && e.message ? e.message : copy.unavailable };
  }
}

/** One answer on one line: status, protocol, server, what it means, size and time. */
export function answerLine(a: ConnAnswer): string {
  if (a.skipped) return copy.skipped(a.skipped);
  if (a.status == null) return copy.noAnswer(a.error ?? '');
  return [
    String(a.status),
    a.protocol,
    a.server ? `server ${a.server}` : null,
    a.cfRay ? 'CF-Ray' : null,
    a.locationHost ? copy.redirect(a.locationHost) : null,
    a.blockPage ? copy.blockPage : null,
    a.refused ? copy.refused : null,
    a.unsent?.length ? copy.unsent(a.unsent.join(', ')) : null,
    formatBytes(a.bytes),
    `${a.ms} ms`,
    a.error,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** How an answer reads at a glance: the file came back, the site said no, or nothing to judge. */
export function answerTone(a: ConnAnswer): 'good' | 'bad' | 'muted' {
  if (a.skipped) return 'muted';
  if (a.status == null || a.blockPage || a.refused || a.status >= 400) return 'bad';
  return a.status < 300 ? 'good' : 'muted';
}

/** The text Copy puts on the clipboard: the host, never the full link, and no header value. */
export function reportText(r: ConnReport): string {
  return [
    copy.reportTitle,
    copy.host(r.host),
    copy.phone(r.android, r.proxy),
    copy.sent(r.sent),
    ...r.answers.map((a) => `${copy.clients[a.client] ?? a.client}: ${answerLine(a)}`),
  ].join('\n');
}

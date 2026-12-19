/**
 * fetch with every redirect followed by hand, so each hop is judged before it is asked.
 *
 * A start the user set up themselves (a search mirror they typed, a self-hosted indexer, a feed on a NAS) may be on the own
 * network, and only the caller knows it is one: it says so with allowOwnStart. Any address read from a site's answer (a
 * detail page, a download link, a scraped file) is judged like an outside one. No outside host, the start or a later hop,
 * may send Maglev to the own network or to this phone. The Kotlin side keeps the same rule for feeds and .torrent links
 * (OwnNetwork.kt).
 *
 * Only the written host is judged: JavaScript has no name lookup, so a public name that answers with a home address is
 * not caught here. Explicit login headers (Authorization, Cookie, API keys) never follow a hop to another origin; the
 * cookie jar only ever sends a site its own cookies.
 */
import { hostOf, isOwnNetworkHost } from './ownNetwork.ts';

/** Same words as the Kotlin side, so a refused link reads the same wherever it was fetched. */
export const OWN_NETWORK_REFUSED = 'That link sent Maglev to a device on your own network or to this phone, so it was not followed.';
export const UNCLEAR_LINK = 'That link is not valid.';

/** A link refused by the own-network rule, or one whose host two parsers could read differently. */
export class LinkRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LinkRefused';
  }
}

// As many as Android's HTTP client followed on its own, so a link that worked before still does.
const MAX_HOPS = 20;
const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const LOGIN_HEADERS = new Set(['authorization', 'proxy-authorization', 'cookie', 'api-key', 'x-api-key']);
const BODY_HEADERS = new Set(['content-type', 'content-length']);

export interface HopOptions {
  headers?: Record<string, string>;
  credentials?: RequestCredentials;
}

export interface GuardedInit {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
  credentials?: RequestCredentials;
  /**
   * True only for an address the user set up (a search mirror, a Torznab server, a feed they added): it may then start on
   * the own network. Left off for every address read from a site's answer, which is refused when it points there.
   */
  allowOwnStart?: boolean;
  /** Asked before every hop with that hop's address: headers and cookie use for that host only. */
  perHop?: (url: string) => HopOptions | undefined;
}

/**
 * True when [url]'s host is on the own network or this phone. The URL parser and a plain reading of the address can settle
 * on different hosts (`a@b@127.0.0.1`), so either reading being local counts; a backslash, a space or a control character
 * in the host part, which the HTTP client may read another way again, makes the link unclear.
 */
export function isOwnNetworkLink(url: string): boolean {
  const authority = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]*)/i.exec(url)?.[1] ?? '';
  if (/[\\\s\x00-\x1f\x7f]/.test(authority)) throw new LinkRefused(UNCLEAR_LINK);
  let parsed = '';
  try {
    parsed = new URL(url).hostname;
  } catch {
    parsed = '';
  }
  return isOwnNetworkHost(hostOf(url)) || (parsed !== '' && isOwnNetworkHost(parsed));
}

function originOf(url: string): string {
  try {
    const u = new URL(url);
    return `${u.protocol}//${u.host}`.toLowerCase();
  } catch {
    return '';
  }
}

function webAddress(location: string, base: string): string | null {
  try {
    const next = new URL(location, base);
    return next.protocol === 'http:' || next.protocol === 'https:' ? next.toString() : null;
  } catch {
    return null;
  }
}

function without(headers: Record<string, string>, names: Set<string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) if (!names.has(k.toLowerCase())) out[k] = v;
  return out;
}

/**
 * One request, its redirects followed here. Throws LinkRefused for an own-network start not allowed by allowOwnStart, the
 * outside-to-own-network case and an unclear host,
 * and a TypeError past MAX_HOPS, like fetch's own network errors. A redirect to anything but http or https is not followed:
 * the caller gets the 3xx answer, as Android's client did.
 */
export async function guardedFetch(url: string, init: GuardedInit = {}): Promise<Response> {
  let current = url;
  let own = isOwnNetworkLink(current);
  if (own && !init.allowOwnStart) throw new LinkRefused(OWN_NETWORK_REFUSED);
  let method = (init.method ?? 'GET').toUpperCase();
  let body = init.body;
  let headers: Record<string, string> = { ...init.headers };
  for (let hop = 0; ; hop++) {
    const extra = init.perHop?.(current);
    const res = await fetch(current, {
      method,
      headers: { ...headers, ...extra?.headers },
      body,
      signal: init.signal,
      credentials: extra?.credentials ?? init.credentials ?? 'omit',
      redirect: 'manual',
    });
    const location = REDIRECTS.has(res.status) ? res.headers.get('location') : null;
    const next = location ? webAddress(location.trim(), current) : null;
    if (!next) {
      // A fetch that ignores redirect: 'manual' follows on its own, and not every one says so (expo/fetch never sets
      // `redirected`): an answer from another address than the one asked still answers to the rule.
      if (!own && res.url && res.url !== current && isOwnNetworkLink(res.url)) throw new LinkRefused(OWN_NETWORK_REFUSED);
      return res;
    }
    try {
      void res.body?.cancel().catch(() => undefined);
    } catch {
      // A body that cannot be canceled is left to the garbage collector.
    }
    if (hop >= MAX_HOPS) throw new TypeError('Too many redirects');
    const nextOwn = isOwnNetworkLink(next);
    if (!own && nextOwn) throw new LinkRefused(OWN_NETWORK_REFUSED);
    own = nextOwn;
    // What browsers and Android's client do: a 303, and a 301 or 302 after a POST, ask again with a plain GET.
    if ((res.status === 303 && method !== 'HEAD') || ((res.status === 301 || res.status === 302) && method === 'POST')) {
      method = 'GET';
      body = undefined;
      headers = without(headers, BODY_HEADERS);
    }
    if (originOf(next) !== originOf(current)) headers = without(headers, LOGIN_HEADERS);
    current = next;
  }
}

/**
 * The body of [res] as bytes, or null once it passes [maxBytes]. A stated length past the cap is refused before reading.
 * Where the fetch offers the body as a stream it is read in pieces and dropped at the cap, so an endless answer never
 * fills memory; a fetch without one (React Native's own) is read whole and then measured.
 */
export async function readCapped(res: Response, maxBytes: number): Promise<Uint8Array | null> {
  const stated = res.headers.get('content-length');
  if (stated !== null && Number(stated) > maxBytes) {
    try {
      void res.body?.cancel().catch(() => undefined);
    } catch {
      // A body that cannot be canceled is left to the garbage collector.
    }
    return null;
  }
  const reader = res.body && typeof res.body.getReader === 'function' ? res.body.getReader() : null;
  if (!reader) {
    const whole = new Uint8Array(await res.arrayBuffer());
    return whole.length > maxBytes ? null : whole;
  }
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      void reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
}

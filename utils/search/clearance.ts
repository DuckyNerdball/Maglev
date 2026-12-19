// Hosts the user has passed a Cloudflare check on, with the User-Agent the WebView used.
// The same User-Agent must be reused for the cookie to be accepted. Memory only here; utils/prefs/search.ts persists and hydrates it.

import { hostOf } from './challenge.ts';
import { redirectSiteKey } from '../browser/siteRules.ts';

export interface Clearance {
  host: string;
  userAgent: string;
  at: number;
}

const table = new Map<string, Clearance>();
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((l) => l());

export function onClearancesChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Replaces the whole table without notifying (used when prefs load). */
export function hydrateClearances(list: Clearance[]): void {
  table.clear();
  for (const c of list) if (c.host && c.userAgent) table.set(c.host.toLowerCase(), c);
}

export function listClearances(): Clearance[] {
  return Array.from(table.values());
}

export function setClearance(host: string, userAgent: string, at: number = Date.now()): void {
  const h = host.toLowerCase();
  if (!h || !userAgent) return;
  table.set(h, { host: h, userAgent, at });
  emit();
}

/** The user's solved check for the host of `url`, if any. */
export function clearanceFor(url: string): Clearance | undefined {
  return table.get(hostOf(url));
}

/**
 * The solved check that covers [url]: its own host's, or else one of the same site (`example.org` and `www.example.org`),
 * since Cloudflare's clearance cookie is set for the whole site and a site often redirects between the two. Separate
 * accounts on a shared host (`a.github.io`, `b.github.io`) are separate sites, and an address only matches itself.
 */
export function clearanceForSite(url: string): Clearance | undefined {
  const exact = clearanceFor(url);
  if (exact) return exact;
  const host = hostOf(url);
  if (!host) return undefined;
  const site = redirectSiteKey(host);
  if (!site || !site.includes('.')) return undefined;
  for (const c of table.values()) if (redirectSiteKey(c.host) === site) return c;
  return undefined;
}

/** A cleared host answered with a challenge again: forget it so the chip returns. */
export function dropClearance(host: string): void {
  if (table.delete(host.toLowerCase())) emit();
}

/** Forgets every cleared host and returns what was there (to remove their cookies). */
export function clearAllClearances(): Clearance[] {
  const old = listClearances();
  table.clear();
  if (old.length) emit();
  return old;
}

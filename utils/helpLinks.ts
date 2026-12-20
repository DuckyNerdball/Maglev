/**
 * The app's links into the user docs at https://harshdayal.dev/maglev/docs.
 *
 * One map for every docs URL, so a link is written once and checked: the docs build runs
 * docs-site/scripts/check-app-links.mjs, which proves each page and anchor here exists in the built site.
 * The slugs are a contract: do not rename a docs page without updating this map.
 */
export const DOCS_URL = 'https://harshdayal.dev/maglev/docs';

export const HELP_LINKS = {
  /** The docs home: install, first download, torrents, troubleshooting. */
  home: DOCS_URL,
  /** Every error message, grouped by area, with what to do. */
  errorMessages: `${DOCS_URL}/errors`,
  /** Storage, folders, type folders and the SD card limit. */
  storage: `${DOCS_URL}/guides/storage-and-folders`,
  /** The diagnosis checklist and common problems. */
  troubleshooting: `${DOCS_URL}/troubleshooting`,
  /** Every Settings screen and option. */
  settings: `${DOCS_URL}/settings`,
  /** How to send a useful bug report without leaking private data. */
  reportBug: `${DOCS_URL}/troubleshooting/report-a-bug`,
} as const;

export type HelpLinkKey = keyof typeof HELP_LINKS;

// Words for the parts that update themselves with no app update: the video page reader and the ad block
// list. Only About and the licences name yt-dlp.

export const videoSitesCopy = {
  /** "Version 2026.11.23 · checked 2 h ago". */
  readerLine: (version: string | null, checked: string | null) =>
    `Version ${version ?? 'built in'} · ${checked ? `checked ${checked}` : 'not checked yet'}`,
  /** Under the reader line while the copy that came with the app still runs. */
  builtIn: 'Still the version that came with the app, which sites refuse. It updates on Wi-Fi, or tap Check now.',
  results: {
    blocked: 'Your network settings block this download right now.',
    rolledBack: "The newest version didn't run on this phone, so Maglev kept the one that works. Tap Check now to try again.",
    /** Under the rolled-back line: which kind of failure it was. The run's own text stays in the debug log. */
    rolledBackError: 'It stopped with an error.',
    rolledBackTimeout: 'It took too long.',
    failed: (why: string | null) => (why ? `The last check didn't finish: ${why}` : "The last check didn't finish. Maglev tries again later."),
  },
  notices: {
    updated: (version: string | null) => `Updated the video reader to ${version ?? 'the newest version'}`,
    current: (version: string | null) => `The video reader is up to date${version ? ` (${version})` : ''}`,
    rolledBack: "The newest video reader didn't run on this phone, so Maglev kept the one that works.",
    blocked: 'Your network settings block this download right now.',
    failed: "Couldn't update the video reader. Check your connection.",
  },
  /** The add screen, after a read failed on the copy that came with the app. */
  add: {
    updateNow: 'Update now',
    updateFailed: "Couldn't update video support. Check your connection and try again.",
  },
} as const;

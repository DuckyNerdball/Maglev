/** Copy for bookmarks and the browser start page. Kept apart from copy.ts so it lands without touching shared files. */
/** 4982 -> "4,982". Written out because Intl isn't something every phone's JS engine ships. */
function groupDigits(n: number): string {
  return String(Math.max(0, Math.floor(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export const bookmarkCopy = {
  section: 'Bookmarks',
  sectionLabel: 'Bookmarks',
  frequent: 'Frequent sites',
  frequentLabel: 'Frequent sites',
  recent: 'Recent',
  recentLabel: 'Recent pages',
  seeAll: 'See all',
  seeAllLabel: 'See all history',
  seeAllBookmarksLabel: 'See all bookmarks',
  screenTitle: 'Bookmarks',
  menuRow: 'Bookmarks',
  searchPlaceholder: 'Search bookmarks',
  searchLabel: 'Search bookmarks',
  noResults: { title: 'No matches', body: 'Try another word or part of an address.' },
  moreLabel: (title: string | number) => `Options for ${title}`,
  empty: { title: 'No bookmarks yet', body: 'Open a page, then choose Bookmark from the page menu.' },
  savedIndicator: 'Bookmarked',
  tileHint: 'Opens the page. Long press for more.',
  menu: { openNewTab: 'Open in new tab', moveToTop: 'Move to top', rename: 'Rename', remove: 'Remove bookmark' },
  sheet: {
    addTitle: 'Add bookmark',
    editTitle: 'Edit bookmark',
    nameLabel: 'Name',
    addressLabel: 'Address',
    save: 'Save',
    cancel: 'Cancel',
  },
  toggle: { add: 'Add bookmark', remove: 'Remove bookmark', addSubtitle: 'Keeps this page on the start page.', removeSubtitle: 'Saved on the start page.' },
  menuButtonLabel: 'Bookmark options',
  transfer: {
    importRow: 'Import bookmarks',
    importSubtitle: "From an HTML file or Safari's ZIP.",
    exportRow: 'Export bookmarks',
    exportSubtitle: 'Save them as an HTML file.',
    importLabel: 'Import bookmarks',
  },
  /** One line after an import or export. Plain counts, no jargon. */
  importResult: {
    notBookmarks: "This isn't a bookmarks file. Export bookmarks as HTML from your other browser.",
    empty: 'No bookmarks in this file.',
    unreadable: "Maglev couldn't read that file.",
    tooBig: 'That file is too big to be a bookmarks file.',
    zipNoEntry: 'No bookmarks file in that ZIP. Export bookmarks as HTML from your other browser.',
    zipUnreadable: "Maglev couldn't open that ZIP.",
    importing: 'Importing bookmarks…',
    undoGone: 'Those bookmarks were already removed.',
    pickAnother: 'Pick another file',
    full: (cap: number) => `Bookmarks are full. Maglev keeps up to ${groupDigits(cap)}.`,
    allThere: (n: number) => (n === 1 ? 'That bookmark was already there.' : `All ${groupDigits(n)} bookmarks were already there.`),
    fileTooLong: (limit: number) => ` Only the first ${groupDigits(limit)} links in the file were read.`,
    added: (added: number, duplicates: number, overCap: number, cap: number, fileLimit: number = 0) => {
      const head = `Added ${groupDigits(added)} ${added === 1 ? 'bookmark' : 'bookmarks'}.`;
      const dup = duplicates > 0 ? ` ${duplicates === 1 ? '1 was' : `${groupDigits(duplicates)} were`} already there.` : '';
      const rest = overCap > 0 ? ` The rest didn't fit: Maglev keeps up to ${groupDigits(cap)}.` : '';
      return head + dup + rest + (fileLimit > 0 ? bookmarkCopy.importResult.fileTooLong(fileLimit) : '');
    },
  },
  exportResult: {
    saved: (count: number) => `Saved ${groupDigits(count)} ${count === 1 ? 'bookmark' : 'bookmarks'}.`,
    folder: "Couldn't save the file. Pick the folder again.",
    downloadRoot: "Android doesn't let apps save straight into Download. Pick or create a folder inside it, like Download/Maglev.",
    picker: "Maglev couldn't open the folder picker.",
    pickFolder: 'Pick folder again',
  },
  notices: {
    added: 'Bookmark added.',
    exists: 'Already in your bookmarks.',
    full: 'Bookmarks are full. Remove one first.',
    invalid: "Only web pages can be bookmarked.",
    removed: (title: string) => `Removed ${title}.`,
    undo: 'Undo',
  },
} as const;

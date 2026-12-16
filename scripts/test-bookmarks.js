#!/usr/bin/env node
// Bookmarks: pure logic, persistence, frequent sites, and source checks on the start page and sheet. Needs Node 22.18+.
process.removeAllListeners('warning');

const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

let failed = 0;
function check(name, cond, extra) {
  if (cond) console.log(`  ok   ${name}`);
  else {
    failed++;
    console.error(`  FAIL ${name}${extra ? ` (${extra})` : ''}`);
  }
}

(async () => {
  const B = await import('../utils/browser/bookmarks.ts');
  const BF = await import('../utils/browser/bookmarkFile.ts');
  const { bookmarkCopy } = await import('../constants/bookmarkCopy.ts');
  const F = await import('../utils/browser/frequentSites.ts');
  const kv = await import('../utils/prefs/kv.ts');

  console.log('[normalise]');
  check('case, fragment and bare slash ignored', B.normalizeUrl('HTTPS://Example.com/#top') === B.normalizeUrl('https://example.com'));
  check('query and path kept', B.normalizeUrl('https://a.com/x?y=1') !== B.normalizeUrl('https://a.com/x'));
  check('non-web gives empty', B.normalizeUrl('magnet:?xt=1') === '' && B.normalizeUrl('javascript:1') === '' && B.normalizeUrl('') === '');

  console.log('[logic]');
  let l = [];
  const a = B.addTo(l, 'https://a.com/', 'Alpha', 1, 'a');
  check('add', a.reason === 'added' && a.list.length === 1 && a.added.host === 'a.com');
  l = a.list;
  check('dedupe by normalised address', B.addTo(l, 'https://A.com', 'x', 2, 'z').reason === 'exists');
  check('invalid refused', B.addTo(l, 'about:blank', 'x', 2, 'z').reason === 'invalid');
  check('blank title falls back to host', B.addTo(l, 'https://b.com/p', '  ', 2, 'b').added.title === 'b.com');
  l = B.addTo(l, 'https://b.com/p', 'Beta', 2, 'b').list;
  l = B.addTo(l, 'https://c.com/', 'Gamma', 3, 'c').list;
  check('isBookmarkedIn', B.isBookmarkedIn(l, 'https://b.com/p#x') && !B.isBookmarkedIn(l, 'https://b.com/q'));
  check('rename', B.renameIn(l, 'a', 'New')[0].title === 'New' && B.renameIn(l, 'a', ' ')[0].title === 'a.com');
  check('move to front and end', B.moveIn(l, 'c', 0).map((x) => x.id).join() === 'c,a,b' && B.moveIn(l, 'a', 99).map((x) => x.id).join() === 'b,c,a');
  check('move unknown id changes nothing', B.moveIn(l, 'nope', 0).map((x) => x.id).join() === 'a,b,c');
  const without = B.removeFrom(l, 'b');
  check('remove', without.map((x) => x.id).join() === 'a,c');
  check('restore puts it back in place', B.restoreIn(without, l[1], 1).map((x) => x.id).join() === 'a,b,c');
  check('restore skips a page saved again meanwhile', B.restoreIn(B.addTo(without, 'https://b.com/p', 'again', 9, 'b2').list, l[1], 1).length === 3);
  check('cap is 5,000', B.BOOKMARK_CAP === 5000);
  const bigLinks = Array.from({ length: B.BOOKMARK_CAP }, (_, i) => ({ url: `https://s${i}.com/`, title: 't', addedAt: null }));
  const big = B.mergeImported([], bigLinks, 1, (() => { let n = 0; return () => `i${n++}`; })()).list;
  check('cap', big.length === B.BOOKMARK_CAP && B.addTo(big, 'https://over.com/', 't', 1, 'o').reason === 'full');
  const t0 = Date.now();
  for (let i = 0; i < 20000; i++) B.isBookmarkedIn(big, `https://s${i % 7000}.com/x`);
  check('lookups on a full list use one table (20,000 checks under 1.5 s)', Date.now() - t0 < 1500, `${Date.now() - t0} ms`);

  console.log('[parse]');
  check('corrupt JSON gives []', B.parseBookmarks('{nope').length === 0 && B.parseBookmarks('{"a":1}').length === 0 && B.parseBookmarks(null).length === 0);
  const messy = JSON.stringify([{ id: 'x', url: 'https://x.com', title: 'X', addedAt: 1 }, { id: 'y', url: 'https://X.com/' }, { url: 'https://z.com' }, 5, { id: 'w', url: 'ftp://w.com' }]);
  const parsed = B.parseBookmarks(messy);
  check('keeps good rows, drops bad and duplicate ones', parsed.length === 1 && parsed[0].id === 'x');

  console.log('[store]');
  kv.kvSet(B.BOOKMARKS_KEY, '{garbage');
  B.resetBookmarksCache();
  check('store starts empty on corrupt kv', B.listBookmarks().length === 0);
  const r1 = B.addBookmark('https://one.com/', 'One', 10);
  B.addBookmark('https://two.com/', 'Two', 11);
  check('addBookmark persists to kv', JSON.parse(kv.kvGet(B.BOOKMARKS_KEY)).length === 2 && r1.reason === 'added');
  B.resetBookmarksCache();
  check('reload reads back', B.listBookmarks().length === 2 && B.isBookmarked('https://ONE.com'));
  const removed = B.removeBookmarkByUrl('https://one.com');
  check('removeBookmarkByUrl returns index for Undo', removed && removed.index === 0 && B.listBookmarks().length === 1);
  B.restoreBookmark(removed.bookmark, removed.index);
  check('restoreBookmark', B.listBookmarks()[0].url === 'https://one.com/');
  B.renameBookmark(B.listBookmarks()[0].id, 'Uno');
  check('renameBookmark persists', JSON.parse(kv.kvGet(B.BOOKMARKS_KEY))[0].title === 'Uno');
  B.moveBookmark(B.listBookmarks()[0].id, 1);
  check('moveBookmark persists', JSON.parse(kv.kvGet(B.BOOKMARKS_KEY))[1].title === 'Uno');

  console.log('[merge]');
  const bm = (id, url, title = 't', addedAt = 1) => ({ id, url, title, host: 'h', addedAt });
  const have = [bm('a', 'https://a.com/'), bm('b', 'https://b.com/p')];
  const m1 = B.mergeBookmarks(have, [bm('x', 'https://B.com/p#frag'), bm('c', 'https://c.com/'), bm('d', 'https://d.com/')]);
  check('merge keeps existing order, appends new ones, skips a duplicate address', m1.map((x) => x.id).join() === 'a,b,c,d');
  check('merge with nothing new returns the same rows', B.mergeBookmarks(have, have).length === 2 && B.mergeBookmarks(have, []).length === 2);
  check('merge into empty keeps incoming order', B.mergeBookmarks([], [bm('q', 'https://q.com'), bm('r', 'https://r.com')]).map((x) => x.id).join() === 'q,r');
  check('merge drops corrupt rows', B.mergeBookmarks(have, [5, null, { id: 'n', url: 'ftp://n.com' }, { url: 'https://nid.com' }, bm('ok', 'https://ok.com')]).map((x) => x.id).join() === 'a,b,ok');
  check('merge of a non-array changes nothing', B.mergeBookmarks(have, { a: 1 }).length === 2 && B.mergeBookmarks(have, 'x').length === 2);
  check('merge dedupes inside the incoming list', B.mergeBookmarks([], [bm('1', 'https://z.com'), bm('2', 'https://Z.com/')]).length === 1);
  check('merge gives a clashing id a new one', (() => { const r = B.mergeBookmarks(have, [bm('a', 'https://other.com')]); return r.length === 3 && new Set(r.map((x) => x.id)).size === 3; })());
  const nearFull = [];
  for (let i = 0; i < B.BOOKMARK_CAP - 1; i++) nearFull.push(bm(`e${i}`, `https://e${i}.com/`));
  const capped = B.mergeBookmarks(nearFull, [bm('n1', 'https://n1.com'), bm('n2', 'https://n2.com')]);
  check('merge respects the cap, existing first', capped.length === B.BOOKMARK_CAP && capped[B.BOOKMARK_CAP - 1].id === 'n1' && !capped.some((x) => x.id === 'n2'));
  check('merge does not change its inputs', have.length === 2 && nearFull.length === B.BOOKMARK_CAP - 1);
  kv.kvSet(B.BOOKMARKS_KEY, JSON.stringify([bm('k1', 'https://k1.com/')]));
  B.resetBookmarksCache();
  let notified = 0;
  const unsub = B.subscribeBookmarks(() => { notified++; });
  check('importBookmarks returns how many were added', B.importBookmarks([bm('k1', 'https://k1.com'), bm('k2', 'https://k2.com/')]) === 1);
  check('importBookmarks updates the cache, kv and listeners', B.listBookmarks().length === 2 && JSON.parse(kv.kvGet(B.BOOKMARKS_KEY)).length === 2 && notified === 1);
  check('importing the same list again adds nothing and stays quiet', B.importBookmarks(B.listBookmarks()) === 0 && notified === 1);
  unsub();

  console.log('[file import]');
  const NOW = Date.UTC(2026, 11, 10);
  const links = (html) => { const r = BF.parseBookmarkFile(html, NOW); return r.kind === 'links' ? r : null; };
  const chrome = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<!-- This is an automatically generated file. -->
<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">
<TITLE>Bookmarks</TITLE>
<H1>Bookmarks</H1>
<DL><p>
    <DT><H3 ADD_DATE="1600000000" LAST_MODIFIED="1600000001" PERSONAL_TOOLBAR_FOLDER="true">Bookmarks bar</H3>
    <DL><p>
        <DT><A HREF="https://example.com/a?x=1&amp;y=2" ADD_DATE="1600000100" ICON="data:image/png;base64,${'A'.repeat(20000)}">Tom &amp; Jerry &lt;3 &#39;quoted&#39; &quot;x&quot;</A>
        <DT><A HREF="javascript:alert(1)" ADD_DATE="1">bookmarklet</A>
        <DT><A HREF="chrome://settings">settings</A>
        <DT><A HREF="">empty</A>
    </DL><p>
    <DT><A HREF="https://news.example.org/">News</A>
</DL><p>`;
  const c1 = links(chrome);
  check('chrome: folders flattened, file order kept, junk skipped', c1 && c1.links.map((l) => l.url).join() === 'https://example.com/a?x=1&y=2,https://news.example.org/' && c1.skipped === 3);
  check('chrome: entities decoded and title cleaned', c1.links[0].title === "Tom & Jerry <3 'quoted' \"x\"");
  check('chrome: ADD_DATE seconds becomes ms, missing is null', c1.links[0].addedAt === 1600000100000 && c1.links[1].addedAt === null);
  const firefox = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<meta http-equiv="Content-Type" content="text/html; charset=UTF-8">
<TITLE>Bookmarks</TITLE>
<H1>Bookmarks Menu</H1>
<DL><p>
    <DT><H3 ADD_DATE="1500000000" LAST_MODIFIED="1500000000">Mozilla Firefox</H3>
    <DL><p>
        <DT><A HREF='https://www.mozilla.org/en-US/firefox/' ADD_DATE=1500000000 LAST_MODIFIED=1500000000 ICON_URI="fake-favicon-uri:https://www.mozilla.org/">Get Help</A>
        <DT><A HREF=https://x.com/unquoted>Unquoted</A>
        <DD>a description line
        <DT><a href="place:parent=1">place</a>
    </DL><p>
</DL>`;
  const f1 = links(firefox);
  check('firefox: single quotes, unquoted href, lower-case tags, unclosed DT, place: skipped', f1 && f1.links.length === 2 && f1.links[1].url === 'https://x.com/unquoted' && f1.skipped === 1);
  check('firefox: unquoted ADD_DATE', f1.links[0].addedAt === 1500000000000);
  const safari = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<HTML><META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8"><Title>Bookmarks</Title><H1>Bookmarks</H1><DL><p>
<DT><H3 FOLDED ADD_DATE="1700000000">Favorites</H3><DL><p>
<DT><A HREF="https://www.apple.com/">Apple</A>
<DT><A HREF="file:///Users/me/a.html">local</A>
</DL><p></DL><p></HTML>`;
  const s1 = links(safari);
  check('safari: one-line layout, file: skipped', s1 && s1.links.length === 1 && s1.links[0].title === 'Apple' && s1.skipped === 1);
  const uni = links('<!DOCTYPE NETSCAPE-Bookmark-file-1><DL><DT><A HREF="https://例え.jp/日本語?q=ü">日本語のページ</A><DT><A HREF="https://ar.example/">صفحة</A><DT><A HREF="https://e.com/">&#x1F680; &#128640; &bogus; &#0;</A></DL>');
  check('unicode urls and titles kept, numeric entities decoded, unknown ones become a space', uni && uni.links[0].title === '日本語のページ' && uni.links[1].title === 'صفحة' && uni.links[2].title === '🚀 🚀');
  const dates = ['1600000000', '1600000000000', '1600000000000000', '0', '-5', 'abc', '99999999999999999999'].map((d) => BF.parseAddDate(d, NOW));
  check('ADD_DATE: seconds, ms and microseconds agree; zero and junk are null', dates[0] === 1600000000000 && dates[1] === 1600000000000 && dates[2] === 1600000000000 && dates.slice(3).every((d) => d === null) && BF.parseAddDate('4102444800', NOW) === null && BF.parseAddDate(undefined, NOW) === null);
  check('not a bookmarks file', BF.parseBookmarkFile('{"a":1}').kind === 'notBookmarks' && BF.parseBookmarkFile('').kind === 'notBookmarks' && BF.parseBookmarkFile('<html><body><a href="https://a.com">x</a></body></html>').kind === 'notBookmarks');
  check('a real file with nothing usable has no links', links('<!DOCTYPE NETSCAPE-Bookmark-file-1><DL><p></DL>').links.length === 0 && links('<!DOCTYPE NETSCAPE-Bookmark-file-1><DT><A HREF="data:text/html,x">d</A>').links.length === 0);
  check('BOM and a tag with no end are survived', links(String.fromCharCode(0xfeff) + '<!DOCTYPE NETSCAPE-Bookmark-file-1><DT><A HREF="https://ok.com/">ok</A><DT><A HREF="https://broken.com/ ').links.length === 1);
  check('a link with no title is merged as its host', (() => { const r = links('<!DOCTYPE NETSCAPE-Bookmark-file-1><DT><A HREF="https://h.com/p"></A>'); const m = B.mergeImported([], r.links, 5, () => 'x'); return m.list[0].title === 'h.com'; })());
  // Huge and hostile input stays fast and bounded.
  let huge = '<!DOCTYPE NETSCAPE-Bookmark-file-1><DL>';
  for (let i = 0; i < 60000; i++) huge += `<DT><A HREF="https://h${i}.com/p" ADD_DATE="1600000000">T${i}</A>\n`;
  const th = Date.now();
  const h1 = links(huge);
  check('huge file stops at the link limit, in time', h1 && h1.links.length === BF.FILE_LINK_LIMIT && h1.truncated && Date.now() - th < 3000, `${Date.now() - th} ms`);
  const tj = Date.now();
  const junk = links('<!DOCTYPE NETSCAPE-Bookmark-file-1>' + '<a href="'.repeat(20000) + '<a  '.repeat(20000) + '<a x="'.repeat(20000));
  check('unterminated tags are not quadratic', junk && Date.now() - tj < 3000, `${Date.now() - tj} ms`);

  console.log('[merge file]');
  const mk = () => { let n = 0; return () => `n${n++}`; };
  const ex = [bm('a', 'https://a.com/'), bm('b', 'https://b.com/p')];
  const lk = (url, t = 't', addedAt = null) => ({ url, title: t, addedAt });
  const mi = B.mergeImported(ex, [lk('https://B.com/p#x'), lk('https://c.com/', 'C', 1600000000000), lk('https://c.com/'), lk('https://d.com/')], 77, mk());
  check('import appends after existing, counts added and duplicates (also repeats in the file)', mi.added === 2 && mi.duplicates === 2 && mi.overCap === 0 && mi.list.map((x) => x.url).join() === 'https://a.com/,https://b.com/p,https://c.com/,https://d.com/');
  check('import keeps ADD_DATE, else uses the import time', mi.list[2].addedAt === 1600000000000 && mi.list[3].addedAt === 77 && mi.list[2].host === 'c.com');
  check('import ids are new and unique', new Set(mi.list.map((x) => x.id)).size === 4 && ex.length === 2);
  const room = [];
  for (let i = 0; i < B.BOOKMARK_CAP - 2; i++) room.push(bm(`r${i}`, `https://r${i}.com/`));
  const mc = B.mergeImported(room, [lk('https://n1.com/'), lk('https://n2.com/'), lk('https://n3.com/'), lk('https://r1.com/')], 1, mk());
  check('import stops at the cap and counts the rest', mc.added === 2 && mc.overCap === 1 && mc.duplicates === 1 && mc.list.length === B.BOOKMARK_CAP);
  check('import into a full list adds nothing', B.mergeImported(mc.list, [lk('https://z.com/')], 1, mk()).overCap === 1);
  kv.kvSet(B.BOOKMARKS_KEY, JSON.stringify([bm('s1', 'https://s1.com/')]));
  B.resetBookmarksCache();
  let ping = 0;
  const off = B.subscribeBookmarks(() => { ping++; });
  const ir = B.importBookmarkLinks([lk('https://s1.com/'), lk('https://s2.com/', 's2')], 5);
  check('importBookmarkLinks persists once and refreshes once', ir.added === 1 && ir.duplicates === 1 && JSON.parse(kv.kvGet(B.BOOKMARKS_KEY)).length === 2 && ping === 1);
  check('importing only duplicates stays quiet', B.importBookmarkLinks([lk('https://s2.com')]).added === 0 && ping === 1);
  off();

  console.log('[file export]');
  const out = [
    { id: '1', url: 'https://a.com/p?x=1&y=<2>"q"', title: 'Tom & "Jerry" <3 \'x\'', host: 'a.com', addedAt: 1600000100000 },
    { id: '2', url: 'https://日本.jp/ü', title: '日本語 🚀', host: '日本.jp', addedAt: 0 },
    { id: '3', url: 'http://b.com', title: 'b.com', host: 'b.com', addedAt: 1700000000500 },
  ];
  const html = BF.bookmarksToHtml(out);
  check('export header is the Netscape format with UTF-8 and ADD_DATE in seconds', /^<!DOCTYPE NETSCAPE-Bookmark-file-1>/.test(html) && /charset=UTF-8/.test(html) && /<TITLE>Bookmarks<\/TITLE>/.test(html) && /<H1>Bookmarks<\/H1>/.test(html) && html.includes('ADD_DATE="1600000100"') && !/ADD_DATE="0"/.test(html));
  check('export escapes markup', !/<2>|"q"/.test(html.split('\n').find((l) => l.includes('a.com'))));
  const back = links(html);
  check('round trip keeps url, title and order', back && back.links.map((l) => l.url).join('|') === out.map((b) => b.url).join('|') && back.links.map((l) => l.title).join('|') === out.map((b) => b.title).join('|'));
  check('round trip keeps dates to the second', back.links[0].addedAt === 1600000100000 && back.links[1].addedAt === null && back.links[2].addedAt === 1700000000000);
  check('export of nothing is still a valid file', links(BF.bookmarksToHtml([])).links.length === 0);
  check('a full list round-trips', links(BF.bookmarksToHtml(big)).links.length === B.BOOKMARK_CAP);
  check('file name', BF.bookmarksFileName(new Date(2026, 11, 9, 23, 59).getTime()) === 'maglev-bookmarks-2026-12-09.html');

  console.log('[import copy]');
  const ic = bookmarkCopy.importResult;
  check('added with duplicates', ic.added(312, 18, 0, 5000) === 'Added 312 bookmarks. 18 were already there.');
  check('added without duplicates, singular', ic.added(1, 0, 0, 5000) === 'Added 1 bookmark.' && ic.added(2, 1, 0, 5000) === 'Added 2 bookmarks. 1 was already there.');
  check('all already there', ic.allThere(18) === 'All 18 bookmarks were already there.' && ic.allThere(1) === 'That bookmark was already there.');
  check('cap reached', ic.added(4982, 0, 30, 5000) === "Added 4,982 bookmarks. The rest didn't fit: Maglev keeps up to 5,000." && ic.full(5000) === 'Bookmarks are full. Maglev keeps up to 5,000.');
  check('empty and wrong file', ic.empty === 'No bookmarks in this file.' && ic.notBookmarks === "This isn't a bookmarks file. Export bookmarks as HTML from your other browser.");

  console.log('[frequent]');
  const rows = [
    { url: 'https://www.a.com/x', host: 'www.a.com', visits: 3 },
    { url: 'https://a.com/', host: 'a.com', visits: 4 },
    { url: 'http://b.com/p', host: 'b.com', visits: 9 },
    { url: 'https://c.com/', host: 'c.com', visits: 1 },
    { url: 'magnet:?x', host: 'm', visits: 50 },
  ];
  const f = F.frequentSites(rows, 8, 2);
  check('www merged, sorted by visits, singletons and non-web dropped', f.map((s) => `${s.host}:${s.visits}`).join() === 'b.com:9,a.com:7');
  check('tile goes to the front page on the top page scheme', f[0].url === 'http://b.com/' && f[1].url === 'https://a.com/');
  check('limit', F.frequentSites(rows, 1, 1).length === 1);

  console.log('[source]');
  const start = read('components/browser/StartPage.tsx');
  const sheet = read('components/browser/BookmarkSheet.tsx');
  const toggle = read('components/browser/BookmarkToggle.tsx');
  const actions = read('components/browser/bookmarkActions.ts');
  const all = { start, sheet, toggle, actions, store: read('utils/browser/bookmarks.ts') };
  check('no hex or rgb colours', !Object.values(all).some((s) => /['"`]#[0-9a-fA-F]{3,8}['"`]|['"`]\s*rgba?\(/.test(s)));
  check('no raw TextInput, no raw fontSize numbers', !/<TextInput|from 'react-native'[^;]*TextInput/.test(sheet) && !Object.values(all).some((s) => /fontSize:\s*\d/.test(s)));
  check('sheet uses TextField and Sheet', /<TextField/.test(sheet) && /<Sheet\b/.test(sheet));
  check('tiles and rows are 44px or more', /touch\.min/.test(start) && /minHeight:\s*56/.test(start));
  check('remove offers Undo through the notice', /actionLabel/.test(actions) && /restoreBookmark/.test(actions) && /removeWithUndo/.test(start) && /removeWithUndo/.test(toggle));
  check('privateMode hides frequent sites and recent pages', /privateMode \? \[\]/.test(start) && /prefs\.saveHistory && !privateMode/.test(start));
  check('start page has no network or favicon fetch', !/fetch\(|Image\b|uri:/.test(start));
  check('long-press menu: new tab, rename, remove', /openNewTab/.test(start) && /M\.rename/.test(start) && /M\.remove/.test(start) && /onLongPress/.test(start));
  check('toggle swaps its label', /saved \? c\.remove : c\.add/.test(toggle));
  const icons = read('components/icons.generated.ts');
  check('bookmark icon exists', /"?bookmark"?:\s*"/.test(icons));
  const fmt = read('utils/backup/format.ts');
  check('bookmarks travel in the backup (the user\'s own choices), history does not', /bookmarks: 'maglev\.browser\.bookmarks\.v1'/.test(fmt) && !/history/i.test(fmt.replace(/Browsing history[^\n]*/g, '')));
  const screen = read('app/browser-bookmarks.tsx');
  const hub = read('app/settings/browser.tsx');
  const xfer = read('utils/browser/bookmarkTransfer.ts');
  check('bookmarks screen: header menu with Import and Export, Import also in the empty state, Export hidden when empty', /actions=\{/.test(screen) && /T\.importRow/.test(screen) && /T\.exportRow/.test(screen) && /primary=\{\{ label: T\.importRow/.test(screen) && /bookmarks\.length > 0 \?[\s\S]{0,80}T\.exportRow/.test(screen));
  check('browser settings: Import and Export rows, Export disabled with no bookmarks', /transfer\.importRow/.test(hub) && /transfer\.exportRow/.test(hub) && /disabled=\{!hasBookmarks\}/.test(hub));
  check('settings search finds Import and Export bookmarks', /"Import bookmarks"/.test(read('utils/settingsIndex.ts')) && /"Export bookmarks"/.test(read('utils/settingsIndex.ts')));
  check('transfer uses the document picker, the folder picker and the ZIP bridge; no hex', /getDocumentAsync/.test(xfer) && /pickDirectoryAsync/.test(xfer) && /readZipEntryText/.test(xfer) && !/['"`]#[0-9a-fA-F]{3,8}['"`]/.test(xfer));
  check('mock engine never returns ZIP content', /readZipEntryText[\s\S]{0,260}UNSUPPORTED/.test(read('modules/maglev-engine/src/MaglevMockEngine.ts')));
  check('backup restore merges bookmarks through the store', /importBookmarks/.test(read('utils/backup/io.ts')));

  if (failed) {
    console.error(`\n${failed} failed`);
    process.exit(1);
  }
  console.log('\nall passed');
})();

#!/usr/bin/env node
/**
 * File list contract: the folder tree (root folder skipped, flat torrents stay flat), tick states, search and Show
 * filtering, sort (folders above files), selection scoped to what is visible, and the wiring of the three screens.
 */
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

let failed = 0;
function check(name, cond, detail) {
  if (cond) console.log(`  ok   ${name}`);
  else {
    failed++;
    console.error(`  FAIL ${name}${detail !== undefined ? ` (${JSON.stringify(detail)})` : ''}`);
  }
}

async function main() {
  const T = await import(pathToFileURL(path.join(root, 'utils/fileTree.ts')).href);
  const { buildTree, buildView, tickState, tickTotals, tickedProgress, toggleFiles, setFiles, compareNames, showKind, DEFAULT_FILE_SORT } = T;
  const f = (index, p, length, progressBytes) => ({ index, path: p, length, progressBytes });
  const view = (tree, o = {}) => buildView(tree, { dir: '', query: '', show: null, sort: DEFAULT_FILE_SORT, ...o });
  const names = (v) => v.rows.map((r) => (r.kind === 'up' ? '..' : r.kind === 'folder' ? r.node.name + '/' : r.label));

  // Index 3 is missing: a padding file sits there. Every rule works on the file number, never on the position.
  const files = [
    f(0, 'Show/Extras/Poster.jpg', 400),
    f(1, 'Show/Season 1/Episode 10.mkv', 4000),
    f(2, 'Show/Season 1/Episode 2.mkv', 3000),
    f(4, 'Show/Season 1/Episode 2.srt', 50),
    f(5, 'Show/Season 2/Episode 1.mkv', 5000),
    f(6, 'Show/Show.nfo', 4),
  ];

  console.log('tree');
  const tree = buildTree(files);
  check('the single root folder is skipped', tree.root === 'Show' && tree.hasFolders);
  check('top level lists folders then files, names in counting order', JSON.stringify(names(view(tree))) === JSON.stringify(['Extras/', 'Season 1/', 'Season 2/', 'Show.nfo']), names(view(tree)));
  const inS1 = view(tree, { dir: 'Season 1' });
  check('inside a folder: ".." first, then file names only, Episode 2 before Episode 10', JSON.stringify(names(inS1)) === JSON.stringify(['..', 'Episode 2.mkv', 'Episode 2.srt', 'Episode 10.mkv']), names(inS1));
  check('a folder counts every file below it', tree.dirs.get('Season 1').all.length === 3 && tree.dirs.get('Season 1').bytes === 7050);
  check('an unknown folder falls back to the top', view(tree, { dir: 'Gone' }).dir === '');
  const nested = buildTree([f(0, 'a/b/c/x.mkv', 1), f(1, 'a/b/y.mkv', 2), f(2, 'a/z.mkv', 3)]);
  check('no single root when paths differ at the top, nested folders reach their files', buildTree([f(0, 'a/x', 1), f(1, 'b/y', 1)]).root === '' && nested.root === 'a' && nested.dirs.get('b').all.length === 2);
  check('flat torrent stays flat, labels are today\'s paths', (() => {
    const t = buildTree([f(0, 'one.mkv', 1), f(1, 'two.mkv', 2)]);
    const v = view(t);
    return !t.hasFolders && v.rows.length === 2 && v.rows[0].label === 'one.mkv';
  })());
  check('one root folder with only files in it is flat', !buildTree([f(0, 'Root/a.mkv', 1), f(1, 'Root/b.mkv', 2)]).hasFolders);
  check('a single file torrent is flat', !buildTree([f(0, 'movie.mkv', 1)]).hasFolders);
  check('"Episode 2" sorts before "Episode 10"', compareNames('Episode 2', 'Episode 10') < 0 && compareNames('a', 'B') < 0);

  console.log('\nticks');
  const all = new Set(files.map((x) => x.index));
  const s1 = tree.dirs.get('Season 1');
  check('state of a folder: all, some, none', tickState(s1.all, all) === 'all' && tickState(s1.all, new Set([1])) === 'some' && tickState(s1.all, new Set([0])) === 'none');
  check('ticks are keyed by file number, a gap in numbers does not shift them', tickState(s1.all, new Set([1, 2, 4])) === 'all' && tickTotals(s1.all, new Set([4])).bytes === 50);
  const afterFolder = toggleFiles(all, s1.all);
  check('the folder box unticks every file inside when all are ticked, and nothing else', afterFolder.size === 3 && !afterFolder.has(1) && afterFolder.has(0));
  check('a partly ticked folder ticks fully on the next tap', tickState(s1.all, toggleFiles(new Set([1]), s1.all)) === 'all');
  check('toggling the top ticks everything below it', toggleFiles(new Set(), tree.top.all).size === files.length);
  check('setFiles keeps what lies outside', setFiles(new Set([0]), s1.all, true).size === 4 && setFiles(all, s1.all, false).size === 3);

  console.log('\nprogress');
  const prog = tickedProgress(
    [f(0, 'a/x', 100, 100), f(1, 'a/y', 100, 40), f(2, 'a/z', 100, 100)],
    new Set([0, 1]),
  );
  check('bytes written into a skipped file never count', prog.doneBytes === 140 && prog.wantBytes === 200 && !prog.allDone);
  check('done only when every wanted file is', tickedProgress([f(0, 'a/x', 10, 10), f(1, 'a/y', 10, 0)], new Set([0])).allDone);

  console.log('\nsearch, show and sort');
  const q = view(tree, { query: 'episode 2' });
  check('a flat torrent with a chip stays flat', view(buildTree([f(0, 'a.mkv', 1), f(1, 'b.srt', 1)]), { show: 'video' }).flat);
  check('search looks through every folder and keeps the folder path', JSON.stringify(names(q)) === JSON.stringify(['Season 1/Episode 2.mkv', 'Season 1/Episode 2.srt']), names(q));
  check('search matches are what the bar box acts on', q.filtering && q.visible.length === 2 && q.matched.length === 2);
  check('counts for the Show chips follow the search', q.counts.all === 2 && q.counts.video === 1 && q.counts.subtitles === 1 && q.counts.other === 0);
  const vids = view(tree, { show: 'video' });
  check('a Show chip alone filters inside the folders: folders without that kind drop out', JSON.stringify(names(vids)) === JSON.stringify(['Season 1/', 'Season 2/']), names(vids));
  check('a folder row counts only that kind, and the box acts on just those files', vids.rows[0].node.all.length === 2 && vids.rows[0].node.bytes === 7000 && vids.visible.length === 3 && !vids.flat);
  const vidsIn = view(tree, { dir: 'Season 1', show: 'video' });
  check('you can still go into a folder with a Show chip on', JSON.stringify(names(vidsIn)) === JSON.stringify(['..', 'Episode 2.mkv', 'Episode 10.mkv']) && vidsIn.visible.length === 2, names(vidsIn));
  check('a search stays flat with folder paths, with or without a chip', view(tree, { query: 'episode', show: 'video' }).flat && view(tree, { query: 'episode' }).rows[0].label.includes('/'));
  check('subtitles and kinds', showKind('x.SRT') === 'subtitles' && showKind('x.flac') === 'audio' && showKind('x.jpg') === 'image' && showKind('x.bin') === 'other');
  check('nothing matches: no rows', view(tree, { query: 'zzz' }).rows.length === 0);
  const bySize = view(tree, { sort: { key: 'size', dir: 'desc' } });
  check('size sort puts folders above files, biggest folder first', JSON.stringify(names(bySize)) === JSON.stringify(['Season 1/', 'Season 2/', 'Extras/', 'Show.nfo']), names(bySize));
  const byType = view(tree, { dir: 'Season 1', sort: { key: 'type', dir: 'asc' } });
  check('type sort groups by extension', JSON.stringify(names(byType)) === JSON.stringify(['..', 'Episode 2.mkv', 'Episode 10.mkv', 'Episode 2.srt']), names(byType));
  check('descending reverses', names(view(tree, { dir: 'Season 1', sort: { key: 'name', dir: 'desc' } })).slice(1)[0] === 'Episode 10.mkv');

  // Issue #419 workflow: None, search "episode 2", All, search "episode 1", All, then None on the subtitles.
  let selected = setFiles(all, tree.top.all, false);
  selected = setFiles(selected, view(tree, { query: 'episode 2' }).visible, true);
  check('All on the first search ticks the matches only', selected.size === 2 && selected.has(2) && selected.has(4));
  selected = setFiles(selected, view(tree, { query: 'episode 1' }).visible, true);
  check('All on a second search keeps the first', selected.size === 4 && selected.has(1) && selected.has(5) && !selected.has(0));
  selected = setFiles(selected, view(tree, { query: '.', show: 'subtitles' }).visible, false);
  check('None while filtered removes only what is visible', selected.size === 3 && !selected.has(4));

  console.log('\nlarge torrent');
  const large = Array.from({ length: 20_000 }, (_, i) => f(i, `Archive/Disc ${i % 50}/Part ${Math.floor(i / 100)}/Track_${i}.flac`, 1024));
  const t0 = Date.now();
  const bigTree = buildTree(large);
  const hit = view(bigTree, { query: 'track_19999' });
  const open = view(bigTree, { dir: 'Disc 7' });
  const elapsed = Date.now() - t0;
  check(`20,000 files: build, search and open a folder in under 500 ms (${elapsed} ms)`, elapsed < 500 && hit.rows.length === 1 && hit.rows[0].file.index === 19_999 && open.dir === 'Disc 7' && open.visible.length === 400);

  console.log('\nfixes');
  check('long digit runs compare exactly, past what a Number holds', compareNames('x 12345678901234567891', 'x 12345678901234567890') > 0 && compareNames('a007', 'a7') > 0 && compareNames('a7', 'a007') < 0 && compareNames('a 9', 'a 10') < 0);
  check('text chunks ignore capitals and accents of case', compareNames('Banana', 'apple') > 0 && compareNames('APPLE', 'banana') < 0);
  {
    const t = buildTree([f(0, 'R/A/x.mkv', 10), f(1, 'R/A/y.srt', 1), f(2, 'R/B/z.mkv', 10)]);
    const gone = view(t, { dir: 'A', show: 'image' });
    check('a Show chip that empties the folder stands in the nearest folder above', gone.dir === '' && !gone.flat, gone.dir);
    const deep = buildTree([f(0, 'R/A/B/C/x.mkv', 10), f(1, 'R/A/B/y.srt', 1), f(2, 'R/Z/z.mkv', 10)]);
    check('and goes up one level at a time to a folder that still has files', view(deep, { dir: 'A/B/C', show: 'subtitles' }).dir === 'A/B', view(deep, { dir: 'A/B/C', show: 'subtitles' }).dir);
    const lonely = view(t, { dir: 'A', show: 'video' });
    check('a Show chip that keeps the folder stays in it', lonely.dir === 'A' && lonely.visible.length === 1);
  }
  {
    const tf = [f(0, 'a.mkv', 100, 0), f(1, 'b.mkv', 100, 0)];
    const fresh = { 0: 100, 1: 40 };
    const p = tickedProgress(tf, new Set([0, 1]), (x) => fresh[x.index]);
    check('progress can be read from outside the tree, so a tick never rebuilds it', p.doneBytes === 140 && p.wantBytes === 200 && !p.allDone, p);
  }

  console.log('\nscreen wiring');
  const addTorrent = read('app/add-torrent.tsx');
  const torrent = read('app/torrent/[id].tsx');
  const debrid = read('app/debrid/[id].tsx');
  const bar = read('components/files/FilesBar.tsx');
  const checkbox = read('components/detail/Checkbox.tsx');
  const copy = read('constants/copy.ts');
  for (const [name, src] of [['Add torrent', addTorrent], ['torrent page', torrent], ['debrid page', debrid]]) {
    check(`${name} reads folders through the shared hook and its rows`, /useFileBrowser\(/.test(src) && /FolderRow/.test(src) && /UpRow/.test(src) && /browser\.view\.rows|browser\.view\.visible/.test(src));
  }
  check('Add torrent: FlatList shows the browser rows and keeps taps while the keyboard is open', /data=\{browser\.view\.rows\}/.test(addTorrent) && /keyboardShouldPersistTaps="handled"/.test(addTorrent));
  check('Add torrent: search and filter reset when the torrent changes', (addTorrent.match(/resetBrowser\(\)/g) || []).length >= 3);
  check('Add torrent: the empty state offers Clear filter', /empty\.addTorrent\.noMatchingFiles/.test(addTorrent) && /noMatchingFiles:\s*\{\s*title:\s*'No files match'/.test(copy));
  check('the old filter box and extension chips are gone from Add torrent', !/<Chip\b/.test(addTorrent) && !/leadingIcon="search"[\s\S]{0,200}placeholder=\{fileFilterCopy/.test(addTorrent));
  check('the bar has the box, search field, sort button and the Clear line', /<Checkbox/.test(bar) && /leadingIcon="search"/.test(bar) && /icon="sort"/.test(bar) && /dot=\{browser\.active\}/.test(bar) && /browser\.clearFilter/.test(bar));
  check('the checkbox has a mixed state a screen reader hears', /'mixed'/.test(checkbox) && /name="minus"/.test(checkbox));
  check('Android back goes up one folder first', /hardwareBackPress/.test(read('components/files/useFileBrowser.ts')));
  check('torrent page: folders open on tap, selection starts on long press, files keep their priority sheet', /browser\.enter\(node\.path\)/.test(torrent) && /onLongPress=\{\(\) => \{[\s\S]{0,120}setSelection/.test(torrent) && /handleFilePress/.test(torrent));
  check('debrid page: picks map from list place to path key when sent', /job\.files\.filter\(\(_, i\) => picked\.has\(i\)\)\.map\(\(f\) => f\.key\)/.test(debrid));

  console.log(failed === 0 ? '\nadd-file-filter: all checks passed' : `\nadd-file-filter: ${failed} check(s) failed`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

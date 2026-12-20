#!/usr/bin/env node
// Static checks for link-download native actions: open folder, completion "Open", notification routing.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const kt = 'modules/maglev-engine/android/src/main/java/com/maglev/engine/';

let failed = 0;
function check(name, cond) {
  if (cond) console.log(`  ok   ${name}`);
  else { failed++; console.error(`  FAIL ${name}`); }
}

const module_ = read(kt + 'MaglevEngineModule.kt');
const host = read(kt + 'EngineHost.kt');
const files = read(kt + 'storage/FileActions.kt');
const types = read('modules/maglev-engine/src/MaglevEngine.types.ts');
const bridge = read('modules/maglev-engine/src/MaglevNativeBridge.ts');
const mock = read('modules/maglev-engine/src/MaglevMockEngine.ts');
const intent = read('app/+native-intent.tsx');

check('module exposes openDownloadFolder', /AsyncFunction\("openDownloadFolder"\)/.test(module_));
check('host has openDownloadFolder reading the downloads list', /fun openDownloadFolder\(id: String\)/.test(host) && /openDownloadFolder[\s\S]{0,900}downloads/.test(host));
check('openDownloadFolder is not limited to finished', !/openDownloadFolder[\s\S]{0,900}state"\] != "finished"/.test(host));
check('TS type has openDownloadFolder', /openDownloadFolder\(id: string\): Promise<EngineResult>/.test(types));
check('bridge routes openDownloadFolder', /openDownloadFolder\(id: string\)[\s\S]{0,80}route\('openDownloadFolder'/.test(bridge));
check('mock has openDownloadFolder', /async openDownloadFolder\(/.test(mock));
check('link completion keeps an open action for the batch notice', /openActionFor\(c, id, name, folder, d\["sorted_into"\] as\? String\)\?\.let \{ finishOpen\[key\] = it \}/.test(host));
check('folder open has a fallback chain and plain error', /No file manager could open this folder/.test(files) && /ACTION_OPEN_DOCUMENT_TREE/.test(files));
check('native-intent routes dl_ ids to the download page', /`\/download\/\$\{dl\[1\]\}`/.test(intent));

const saf = read(kt + 'storage/SafStorageManager.kt');
const safTemp = read(kt + 'storage/SafCopyTemp.kt');
check('SAF copies stage under a .maglev.tmp name and rename only once complete (#387)',
  safTemp.includes('".maglev.tmp"')
  && saf.includes('SafCopyTemp.tempName')
  && saf.includes('DocumentsContract.renameDocument(')
  && saf.includes('FLAG_SUPPORTS_RENAME'));
check('EngineHost removes only the temp documents it recorded, in the background (#387)',
  saf.includes('fun sweepRecordedTemps(')
  && host.includes('SafStorageManager.sweepRecordedTemps(')
  && host.includes('startSafTempSweep(c)')
  && !saf.includes('fun sweepTempFiles('));
// A copy cut off at a FAT32 card's 4 GB still reports the full size, so a copy counts only when a fresh read handle
// sees the full size and its last byte: after the write, under the final name, and for an earlier run's finished copy.
const landed = saf.match(/fun landed\([\s\S]*?\n    }\n/)?.[0] ?? '';
check('a copy into the folder is checked through a fresh read handle before the phone copy is freed',
  /openFileDescriptor\(uri, "r"\)/.test(landed) && /st\.st_size != expected -> Landed\.SHORT/.test(saf)
  && /Os\.pread\(fd, ByteArray\(1\), 0, 1, expected - 1\) == 1\) Landed\.WHOLE else Landed\.SHORT/.test(saf)
  && /val found = landed\(context, doc\.uri, source\.length\(\)\)/.test(saf)
  && /val found = landed\(context, placedUri, source\.length\(\)\)/.test(saf)
  && /when \(landed\(context, done\.uri, source\.length\(\)\)\)/.test(saf)
  && /android\.system\.Os\.fsync\(fd\)/.test(saf)
  && !/doc\.length\(\) != source\.length\(\)/.test(saf));
// A folder provider can hand out a pipe for reads: its size says nothing and it can't read at an offset, so its bytes
// are counted. A copy that can't be read back may well be whole: it is never deleted and never counts as cut off.
check('a streamed folder is checked by counting its bytes, and a copy that can\'t be read back stays',
  /OsConstants\.S_ISREG\(st\.st_mode\)/.test(saf)
  && /e\.errno == android\.system\.OsConstants\.ESPIPE -> null/.test(saf)
  && /return byHandle \?: countedLength\(context, uri, expected\)/.test(landed)
  && /pfd\.checkError\(\)/.test(saf) && /total < expected -> Landed\.SHORT/.test(saf)
  && /if \(found == Landed\.SHORT && deleteDocument\(context, placedUri\)\)/.test(saf)
  && /if \(!written\.unreadable\) \{/.test(saf)
  && /Landed\.UNREADABLE -> return CopyOutcome\(unreadable\(pending\.name\), null, null\)/.test(saf));
// An earlier run's copy is found by the exact document Maglev made and the folder it made it in, never by name, so a
// file of the user's with the same name, or one in a folder picked since, is never adopted or deleted.
const storageMgr = read(kt + 'storage/StorageManager.kt');
check('an earlier run\'s copy is checked only at the document Maglev made, in the same folder',
  /data class PendingFinal\(val name: String, val folder: String\?, val doc: String\?\)/.test(storageMgr)
  && /pending\.doc\?\.takeIf \{ sameFolder \}/.test(saf)
  && /markPendingFinal\(context, pendingKey, placed\.name \?: first, dir\.uri\.toString\(\), placedUri\.toString\(\)\)/.test(saf)
  && /markPendingFinal\(context, pendingKey, actualName, dir\.uri\.toString\(\), target\.uri\.toString\(\)\)/.test(saf)
  && !/findFile\(pending/.test(saf));
// A cut-off copy over 4 GB is not retried every minute (each try would write up to 4 GB to the card): it waits for the
// folder to be picked again, a remove or a download again.
check('a cut-off copy over 4 GB waits for the folder to be picked again',
  /if \(copyNoAutoRetry\.contains\(id\)\) continue/.test(host) && /if \(copyNoAutoRetry\.contains\(key\)\) continue/.test(host)
  && /if \(outcome\.notWhole && source\.length\(\) > FAT32_MAX_FILE\) \{\s*copyNoAutoRetry\.add\(key\)/.test(host)
  && /if \(cutOffBig\) \{\s*copyNoAutoRetry\.add\(id\)/.test(host)
  && /short = after == Landed\.SHORT/.test(saf)
  && (read(kt + 'MaglevEngineModule.kt').match(/EngineHost\.forgetCopyNoAutoRetry\(\)/g) || []).length === 2);

if (failed) { console.error(`\n${failed} check(s) failed`); process.exit(1); }
console.log('\nAll download-native checks passed');

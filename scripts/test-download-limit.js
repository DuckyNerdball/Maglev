#!/usr/bin/env node
// Speed limit for one link download: wrapper, down-only sheet mode, download page row, shared handler.
process.removeAllListeners('warning');
const fs = require('fs');
const path = require('path');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
let failed = 0;
function check(name, cond) {
  if (cond) console.log(`  ok   ${name}`);
  else { failed++; console.error(`  FAIL ${name}`); }
}

const ctx = read('context/EngineContext.tsx');
check('EngineContext type declares setDownloadLimits', /setDownloadLimits: \(id: string, downLimitBps: number\) => Promise<boolean>/.test(ctx));
check('wrapper goes through downloadCall', /setDownloadLimits = useCallback\([\s\S]{0,200}downloadCall\([\s\S]{0,120}maglevEngine\.setDownloadLimits\(id, \{ downLimitBps/.test(ctx));
check('wrapper is provided', /^\s+setDownloadLimits,$/m.test(ctx));

const sheet = read('components/detail/SpeedLimitSheet.tsx');
check('SpeedLimitSheet has a mode prop', /mode\?: 'both' \| 'download'/.test(sheet));
check('upload group hidden in download mode', /mode !== 'download'|mode === 'both'/.test(sheet));
check('download mode says link, torrent copy kept', /Only for this download/.test(sheet) && /Only for this torrent/.test(sheet));
// The per-transfer limit is the Settings slider (same stops, No limit at the right end), not a row of preset chips.
check('limit is the shared SliderSetting, no chips', /<SliderSetting/.test(sheet) && !/ChipGroup/.test(sheet) && /SPEED_STOPS/.test(sheet));
check('Custom opens the exact-value field', /customLabel="Custom"/.test(sheet) && /onCustom=\{\(\) => setCustom\('down'\)\}/.test(sheet) && /parseMb\(raw\)/.test(sheet));
check('SliderSetting Custom can be handled by its owner', /onCustom \? onCustom\(\) : setOpen\(true\)/.test(read('components/settings/SliderSetting.tsx')));

const ds = read('app/download/[id].tsx');
check('download page imports SpeedLimitSheet', /SpeedLimitSheet/.test(ds));
check('download page has Speed limit row', /label="Speed limit"/.test(ds));
check('row shows No limit or formatted limit', /No limit/.test(ds) && /formatLimit\(/.test(ds));
check('row reads downLimitBps', /downLimitBps/.test(ds));
check('page sets the limit through the shared handler', /await actions\.setLimit\(downId, bps\)/.test(ds) && /onChange=\{\(l\) => setLimit\(d\.id, l\.downBps\)\}/.test(ds));
check('page holds the picked limit until the engine reports it', /limitPending \?\? d\.downLimitBps/.test(ds) && /mine === limitSeq\.current/.test(ds));
check('torrent page: an older failed call leaves a newer limit showing', /mine === limitSeq\.current\) setLimitPending\(null\)/.test(read('app/torrent/[id].tsx')));
check('sheet holds the dragged value and sends once the slider rests', /draft \?\? limits/.test(sheet) && /setTimeout\(flush, SEND_AFTER_MS\)/.test(sheet));
check('sheet thumb rests between stops for a typed value', (sheet.match(/exactPosition/g) || []).length === 2);
check('limit sheet opened in download mode', /mode="download"/.test(ds));

const hook = read('components/transfers/useDownloadActions.ts');
check('shared hook pulls setDownloadLimits', /setDownloadLimits,/.test(hook));
check('shared hook passes the limit on and its answer back', /setLimit = useCallback\(\(id: string, bps: number\) => setDownloadLimits\(id, bps\)/.test(hook));
// A screen reader step from a value between two stops must land on the next stop; the touch guard must not eat it.
const slider = read('components/ui/StepSlider.tsx');
check('reader increment and decrement bypass the between-stops touch guard', /if \(!stepping && !Number\.isInteger\(l\.index\) && next === l\.nearest\) return;/.test(slider) && /move\(Math\.floor\(live\.current\.index\) \+ 1, true\)/.test(slider) && /move\(Math\.ceil\(live\.current\.index\) - 1, true\)/.test(slider));
(async () => {
  // Run the conversions themselves: the saved bytes per second <-> the slider's MB/s stops.
  const L = await import('../utils/speedLimits.ts');
  const { stopPosition, nearestStop } = await import('../utils/sliderStops.ts');
  const MB = 1024 * 1024;
  check('No limit (slider end) saves 0', L.mbToBps(Infinity) === 0 && L.SPEED_STOPS[L.SPEED_STOPS.length - 1] === Infinity);
  check('a saved 0 reads as the No limit end', L.bpsToMb(0) === Infinity && nearestStop(L.SPEED_STOPS, L.bpsToMb(0)) === L.SPEED_STOPS.length - 1);
  check('old presets 512 KB/s, 1 MB/s, 5 MB/s land on a stop and round-trip', [512 * 1024, MB, 5 * MB].every((b) => L.SPEED_STOPS.includes(L.bpsToMb(b)) && L.mbToBps(L.bpsToMb(b)) === b));
  check('typed 4 MB/s saves 4 MB and sits between the 3 and 5 stops', L.parseMb('4') === 4 && L.mbToBps(4) === 4 * MB && stopPosition(L.SPEED_STOPS, 4) === 4.5);
  check('decrement from 4 MB/s goes to 3 MB/s', L.SPEED_STOPS[Math.ceil(stopPosition(L.SPEED_STOPS, 4)) - 1] === 3);
  check('typed values: comma decimal, range 0.1 to 1000', L.parseMb('2,5') === 2.5 && L.parseMb('0.05') === null && L.parseMb('1001') === null);
  check('sheet and page row use the same words', L.formatLimitMb(0.5) === L.formatLimit(512 * 1024) && L.formatLimitMb(0.5) === '512 KB/s' && L.formatLimitMb(Infinity) === 'No limit');
  check('Settings uses the same words, typed values keep two decimals', L.formatMb(0.25) === '256 KB/s' && L.formatMb(Infinity) === 'No limit' && L.formatLimitMb(2.55) === '2.55 MB/s' && L.formatLimitMb(7.5) === '7.5 MB/s');
  if (failed) { console.error(`\n${failed} failed`); process.exit(1); }
  console.log('\nall passed');
})();

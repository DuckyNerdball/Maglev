#!/usr/bin/env node
process.removeAllListeners('warning');
// Static checks: the browser's controls float over the page, and the download sheets are floating cards.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
let failed = 0;
function check(name, cond) {
  if (cond) console.log(`  ok   ${name}`);
  else { failed++; console.error(`  FAIL ${name}`); }
}
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const styleBlock = (src, key) => {
  const m = src.match(new RegExp(`\\n    ${key}: \\{[\\s\\S]*?\\n    \\},?\\n|\\n    ${key}: \\{[^\\n]*\\},?\\n`));
  return m ? m[0] : '';
};
const HEX = /#[0-9a-fA-F]{3,8}\b/;

const scr = read('app/browser.tsx');
console.log('overlay');
check('no full-width footer bar is left', !/styles\.footer\b/.test(scr) && !/\n    footer: \{/.test(scr));
const overlay = styleBlock(scr, 'overlay');
check('the overlay fills the page area the Files button moves in', /overlay: \{ \.\.\.StyleSheet\.absoluteFill \}/.test(scr));
check('the overlay lets touches through to the page', /styles\.overlay\} pointerEvents="box-none"/.test(scr));
check('the overlay sits inside the body, above the web view', scr.indexOf('<TabWebView') < scr.indexOf('styles.overlay}') && scr.indexOf('styles.overlay}') < scr.indexOf('<FoundTray'));
check('Files label and accessibility label give the one found count', /label=\{`Files · \$\{foundCount\}`\}/.test(scr) && /accessibilityLabel=\{`Files, \$\{foundCount\} found`\}/.test(scr));

console.log('files button');
const fb = read('components/browser/FilesButton.tsx');
check('the overlay draws the Files button with the remembered spot and the setting', /<FilesButton\b/.test(scr) && /showButton=\{prefs\.showFilesButton\}/.test(scr) && /spot=\{prefs\.filesButtonSpot\}/.test(scr) && /updateBrowserPrefs\(\{ filesButtonSpot \}\)/.test(scr));
check('the button is dragged with a pan and opened with a tap', /usePanGesture\(/.test(fb) && /useTapGesture\(/.test(fb) && /useExclusiveGestures\(pan, tap\)/.test(fb));
check('a hold of 400 ms picks it up; a swipe before that never moves it', /activateAfterLongPress: HOLD_MS/.test(fb) && /HOLD_MS = 400/.test(fb) && !/activeOffset/.test(fb));
check('held: tint and border', /styles\.lifted/.test(fb));
check('a drop snaps to a side and is stored', /pointToSpot\(/.test(fb) && /live\.current\.onMove\(to\)/.test(fb));
check('Reduce Motion: no slide', /useMotion\(\)/.test(fb) && /if \(still\.value\) \{\s*x\.value = at\.x;/.test(fb));
const panCfg = fb.slice(fb.indexOf('usePanGesture({'), fb.indexOf('useTapGesture({'));
check('the drag runs on the UI thread: worklet callbacks, no runOnJS', !/runOnJS/.test(panCfg) && (panCfg.match(/'worklet';/g) || []).length === 3 && /scheduleOnRN\(dropped/.test(panCfg));
const spotSrc = read('utils/browser/filesButton.ts');
check('the spot maths the drag calls are worklets', ['otherSide', 'span', 'spotToPoint', 'clampPoint', 'pointToSpot'].every((n) => new RegExp(`function ${n}\\([^\\n]*\\{\\n\\s*'worklet';`).test(spotSrc)));
check('placement is laid out left to right in every language, the side mirrored in right-to-left', /area: \{ \.\.\.StyleSheet\.absoluteFill, direction: 'ltr' \}/.test(fb) && /const RTL = I18nManager\.isRTL/.test(fb) && /RTL \? \{ side: otherSide\(to\.side\)/.test(fb));
check('the found-files note shows with the button turned off too', /\{hint && rest && placed && !dragging \?/.test(fb) && /const placed = showButton \? ready : !!rest;/.test(fb) && /const startDrag = useCallback\(/.test(fb) && /const dropped = useCallback\(/.test(fb) && !/hint && showButton/.test(fb));
check('screen readers can open and move it', /name: 'activate'/.test(fb) && /name: 'moveSide'/.test(fb) && /accessibilityRole="button"/.test(fb));
check('the screen reader hint only says how to open the list; moves are actions (side, up, down) that announce the result', !/drag|long-press/i.test(read('constants/copy.ts').match(/buttonHint: '[^']*'/)[0]) && /name: 'moveUp'/.test(fb) && /name: 'moveDown'/.test(fb) && /buttonMovedVertical\(/.test(fb) && /announceForAccessibility\(foundTray\.buttonMoved\(/.test(fb));
check('the button keeps the 44 dp Button and no hex or shadow', /<Button label=\{label\} icon="file" variant="secondary" \/>/.test(fb) && !HEX.test(fb) && !/shadow|elevation/.test(fb));
check('the setting row exists in Found files', /prefs\.showFilesButton/.test(read('app/settings/browser-more.tsx')));
const menuStart = scr.indexOf('<IconActionRow');
const menuRow = scr.slice(menuStart, scr.indexOf('/>', scr.indexOf(']}', menuStart)));
check('menu icon row: Bookmark, Reload, Share, Block ads, Files in that order; no Back or Forward', ['bookmark', 'reload', 'share', 'ads', 'files'].every((k, n, a) => menuRow.includes(`key: '${k}'`) && (n === 0 || menuRow.indexOf(`key: '${a[n - 1]}'`) < menuRow.indexOf(`key: '${k}'`))) && !/key: 'back'|key: 'forward'/.test(menuRow));
check('menu Block ads reuses the site switch and its reload', /onPress: toggleAdsFromMenu/.test(menuRow) && /toggleAds\(\);\s*closeSiteSettings\(\);/.test(scr));
check('Forward is a row shown only with a page ahead', /page\?\.canGoForward \? \(\s*<ListRow\s+icon="forward"/.test(scr));
check('the blocked count is not an overlay pill', !/blockedPill/.test(scr));
check('the blocked count shows in Site settings (ads toggle subtitle) and in the menu summary', /adsBlockedCount > 0 \? c\.blockedOnPage\(adsBlockedCount\)/.test(read('components/browser/SiteSettingsSheet.tsx')) && /blockedHereTotal > 0 \? pageMenuCopy\.blockedHere\(blockedHereTotal\)/.test(scr));
const chip = read('components/browser/ActiveDownloadChip.tsx');
check('the downloading chip keeps its accessibility label', /foundTray\.downloadingLabel\(/.test(chip) && /activeLabel\(active\)/.test(chip));
const pills = styleBlock(scr, 'overlay') + styleBlock(chip, 'activeChip');
check('the pills have a card background and a hairline border', /backgroundColor: c\.surface/.test(styleBlock(chip, 'activeChip')) && /borderWidth: 1/.test(pills));
check('no hex colour in the overlay styles', pills.length > 0 && !HEX.test(pills));
check('no shadows on the pills', !/shadow|elevation/.test(pills));

console.log('floating sheets');
const fl = read('components/browser/FloatingSheet.tsx');
check('FloatingSheet takes the same props as Sheet', ['visible', 'onClose', 'title', 'subtitle', 'children', 'testID'].every((p) => new RegExp(`\\b${p}\\??:`).test(fl.split('export function FloatingSheet')[0])));
check('FloatingSheet is inset 16 px and sits above the bottom inset', /paddingHorizontal: spacing\.lg/.test(fl) && /marginBottom: kb > 0 \? spacing\.lg : Math\.max\(insets\.bottom, spacing\.lg\)/.test(fl));check('FloatingSheet closes from the scrim and from Back', /onPress=\{onClose\}/.test(fl) && /accessibilityLabel="Close"/.test(fl) && /onRequestClose=\{onClose\}/.test(fl));
check('FloatingSheet follows its content height and moves TalkBack focus', !/\n\s+height: /.test(fl) && /setAccessibilityFocus/.test(fl) && /accessibilityViewIsModal/.test(fl));
check('FloatingSheet honours reduce motion', /m\.disabled/.test(fl));
check('FloatingSheet hands TalkBack focus back to its opener once it is gone', /recentlyPressed\(\)/.test(fl) && /overlayOpened\(\)/.test(fl) && /returnFocusTo\(focusTarget\(returnRef\.current, openerRef\.current\), overlayRef\.current\)/.test(fl) && /scheduleOnRN\(gone\)/.test(fl));
// A card that opens by itself must not send focus to whatever was pressed last.
for (const [f, re] of [['components/browser/PopupCard.tsx', /<FloatingSheet[^>]*returnFocusRef=\{null\}/], ['components/StarPrompt.tsx', /<FloatingSheet[^>]*returnFocusRef=\{null\}/], ['components/HighlightSheet.tsx', /returnFocusRef=\{null\}/]]) {
  check(`${f} opens by itself and gives no focus back`, re.test(read(f)));
}
check('FoundDownload cards give no focus back', (read('components/browser/FoundDownload.tsx').match(/<FloatingSheet[^>]*returnFocusRef=\{null\}/g) || []).length === 2);
{
  // Reordering a group by drag has a tap and keyboard way too: each row's ⋮ opens the tab menu with Move up and Move down.
  const gp = read('components/browser/GroupPage.tsx');
  const tm = read('components/browser/TabMenu.tsx');
  const sw = read('components/browser/TabSwitcher.tsx');
  check('a group page row has a ⋮ button that opens its tab menu and says the row position', /<IconButton\s+icon="more"\s+accessibilityLabel=\{G\.tabMenuLabel\(title, index \+ 1, count\)\}[\s\S]{0,120}?onPress=\{\(\) => onTabMenu\(tab\.id, 'more'\)\}\s*\/>/.test(gp));
  check('the tab menu offers Move up and Move down when given them', /onMoveUp \? <ListRow icon="arrow-up" title=\{G\.moveUp\}/.test(tm) && /onMoveDown \? <ListRow icon="arrow-down" title=\{G\.moveDown\}/.test(tm));
  check('the tab switcher moves the tab in its group from the menu, and announces nothing over the focus hand-back', /onMoveUp=\{menuAt > 0 \?/.test(sw) && /groups\.moveInGroup\(tab\.id, to\)/.test(sw) && !/announceForAccessibility/.test(sw));
  check('the tab menu and the group picker hand focus back to the tab row as it is now, found by tab id', /rowRefs\.current\.set\(item\.id, node\)/.test(sw) && (sw.match(/returnFocusRef=\{tabRowRef\}/g) || []).length === 2 && /returnFocusRef=\{returnFocusRef\}/.test(tm) && /returnFocusRef=\{returnFocusRef\}/.test(read('components/browser/GroupPicker.tsx')));
}
check('FloatingSheet has no hex colour and no shadow', !HEX.test(fl) && !/shadow|elevation/.test(fl));
check('the quiet note row uses a PixelIcon and has no tinted fill', /<PixelIcon name="about"/.test(fl) && !/alpha\(/.test(fl));
check('Sheet itself is untouched in kind: still exports Sheet', /export function Sheet\b/.test(read('components/ui/Sheet.tsx')));

for (const f of ['FoundDownload', 'StreamSheet', 'BatchSheet']) {
  const src = read(`components/browser/${f}.tsx`);
  check(`${f} uses FloatingSheet`, /<FloatingSheet visible/.test(src) && /from '\.\/FloatingSheet'/.test(src));
  check(`${f} no longer uses the bottom Sheet`, !/<Sheet\b/.test(src) && !/\bSheet \}|, Sheet\b/.test(src.replace(/FloatingSheet/g, '')));
  check(`${f} has no tone="info" banner`, !/tone="info"/.test(src));
  // The no-space banner is NoSpaceBanner, a danger Banner of its own.
  check(`${f} keeps its warning/danger banners`, /tone="danger"|<NoSpaceBanner /.test(src));
  check(`${f} has no hex colour`, !HEX.test(src));
}


console.log('notices');
const host = fs.readFileSync(path.join(root, 'components/ui/NoticeHost.tsx'), 'utf8');
const banner = fs.readFileSync(path.join(root, 'components/ui/Banner.tsx'), 'utf8');
check('notices use the neutral card tone, not the cyan info tint', /tone="neutral"/.test(host) && !/tone="info"/.test(host));
check('the neutral tone is a solid card (surface + border)', /tone === 'neutral' \? \{ backgroundColor: colors\.surface, borderColor: colors\.border \}/.test(banner));
for (const f of ['FoundDownload', 'StreamSheet']) {
  const src = fs.readFileSync(path.join(root, `components/browser/${f}.tsx`), 'utf8');
  const i = src.indexOf('notices.browser.addedToTransfers');
  const before = src.slice(Math.max(0, i - 260), i);
  check(`${f}: "Added to Transfers." is raised after the sheet closes`, i > 0 && /afterSheetCloses\(\(\) => showNotice\(\{ message: notices\.browser\.addedToTransfers/.test(src) && /onClose|onStarted/.test(before));
}

(async () => {
  console.log('files button spot');
  const s = await import('../utils/browser/filesButton.ts');
  const prefs = await import('../utils/prefs/browser.ts');
  const area = { w: 400, h: 600 };
  const size = { w: 120, h: 44 };
  const d = prefs.defaultBrowserPrefs();
  check('on by default, bottom right', d.showFilesButton === true && d.filesButtonSpot.side === 'right' && d.filesButtonSpot.y === 1);
  check('a missing or bad value reads as on, bottom right', prefs.normalizeBrowserPrefs({ filesButtonSpot: { side: 'up', y: 'x' } }).showFilesButton === true && JSON.stringify(prefs.normalizeBrowserPrefs({ filesButtonSpot: { side: 'up', y: 'x' } }).filesButtonSpot) === '{"side":"right","y":1}');
  check('off and a left spot survive a parse', prefs.normalizeBrowserPrefs({ showFilesButton: false, filesButtonSpot: { side: 'left', y: 0.25 } }).showFilesButton === false && prefs.normalizeBrowserPrefs({ filesButtonSpot: { side: 'left', y: 0.25 } }).filesButtonSpot.y === 0.25);
  check('a height outside 0..1 is clamped', s.normalizeFilesButtonSpot({ side: 'left', y: 7 }).y === 1 && s.normalizeFilesButtonSpot({ y: -2 }).y === 0);
  const br = s.spotToPoint({ side: 'right', y: 1 }, area, size, 12);
  check('bottom right sits 12 px in from both edges', br.x === 400 - 120 - 12 && br.y === 600 - 44 - 12);
  check('a drop left of the middle snaps left', s.pointToSpot(100, 300, area, size, 12, 1).side === 'left' && s.pointToSpot(200, 300, area, size, 12, 1).side === 'right');
  const back = s.spotToPoint(s.pointToSpot(250, 200, area, size, 12, 1), area, size, 12);
  check('a drop keeps its height', Math.abs(back.y - 200) < 1 && back.x === 268);
  const c = s.clampPoint(-50, 900, area, size, 12);
  check('a drag never leaves the page area', c.x === 12 && c.y === 600 - 44 - 12);
  const kb = s.spotToPoint({ side: 'right', y: 1 }, { w: 400, h: 300 }, size, 12);
  check('a smaller page area (keyboard open) keeps the button inside it', kb.y + 44 <= 300 - 12);
  const flat = { w: 400, h: 60 };
  check('with no free height a drop keeps the saved height', s.pointToSpot(300, 8, flat, size, 12, 0.4).y === 0.4 && s.pointToSpot(300, 8, flat, size, 12, 0.4).side === 'right');
  const tight = s.spotToPoint({ side: 'right', y: 1 }, flat, size, 12);
  const tc = s.clampPoint(500, 500, flat, size, 12);
  check('a page area too short for the margins still keeps the button inside', tight.y >= 0 && tight.y + 44 <= 60 && tc.y + 44 <= 60 && tc.x + 120 <= 400);
  check('the other side of left is right', s.otherSide('left') === 'right' && s.otherSide('right') === 'left');
  if (failed) { console.error(`\n${failed} failed`); process.exit(1); }
  console.log('\nall ok');
})();

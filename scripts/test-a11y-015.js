#!/usr/bin/env node
// 0.15 accessibility and polish: source checks for TalkBack focus, announcements, roles, tokens and motion.
process.removeAllListeners('warning');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');

let failed = 0;
function check(name, cond) {
  if (cond) console.log(`  ok   ${name}`);
  else {
    failed++;
    console.error(`  FAIL ${name}`);
  }
}

const sheet = strip(read('components/ui/Sheet.tsx'));
const search = strip(read('app/(tabs)/search.tsx'));
const transfers = read('app/(tabs)/index.tsx');
const iconButton = strip(read('components/ui/IconButton.tsx'));
const tabs = strip(read('components/tabs/TabsSection.tsx'));
const detail = strip(read('app/torrent/[id].tsx'));
const ticket = strip(read('components/settings/StarTicket.tsx'));
const shell = strip(read('components/settings/TicketShell.tsx'));
const chip = strip(read('components/ui/Chip.tsx'));
const theme = read('constants/theme.ts');
const press = read('components/ui/PressableScale.tsx');
const row = strip(read('components/search/ResultRow.tsx'));
const icons = strip(read('components/settings/AppIconSection.tsx'));

console.log('Sheet');
check('Sheet calls setAccessibilityFocus', /setAccessibilityFocus/.test(sheet));
check('Sheet takes returnFocusRef', /returnFocusRef/.test(sheet));
check('Sheet moves focus to its title', /ref=\{titleRef\}/.test(sheet));
check('Sort sheet returns focus to its button', /returnFocusRef=\{sortBtnRef\}/.test(search));
check('IconButton can hand its pressable back for focus return', /pressableRef\?: React\.Ref/.test(iconButton) && /pressableRef=\{pressableRef\}/.test(iconButton));
check('Transfers More sheet returns focus to its button', /returnFocusRef=\{moreRef\}/.test(transfers) && /pressableRef=\{moreRef\}/.test(transfers));

console.log('Search announcements');
check('announces Removed', /`Removed \$\{text\}`/.test(search));
check('announces Recent searches cleared', /Recent searches cleared/.test(search));
check('announces Searching N sources', /Searching \$\{plural\(eligible\.length/.test(search));
check('announces results and No results', /'No results'/.test(search) && /plural\(shown\.length, 'result', 'results'\)/.test(search));
check('announces Hidden for a day', /Hidden for a day/.test(search));
check('recents card is labelled', /accessibilityLabel="Recent searches"/.test(search));
check('fix line is one element', /accessible accessibilityLabel=\{fixLine\}/.test(search));
check('no live region left in search', !/accessibilityLiveRegion/.test(search));
check('category group is a radiogroup', /accessibilityRole="radiogroup" accessibilityLabel="Category"/.test(search));
check('category chips are radios', /role="radio" label=\{CATEGORY_LABEL/.test(search));
check('recents and fix banner use Reveal', /<Reveal visible=\{showRecents\}>/.test(search) && /<Reveal visible animate=/.test(search));

console.log('Tabs, detail, ticket, chip');
check('TabsSection announces "moved to position"', /moved to position/.test(tabs));
check('peer and tracker keys do not use the render index', !/keyExtractor=\{\(item, i\)/.test(detail) && !/\}-\$\{i\}`/.test(detail));
check('StarTicket burst hidden from a11y', /s\.burst\}[^>]*accessibilityElementsHidden[^>]*no-hide-descendants/.test(ticket));
check('StarTicket text is full strength on light', /dark \? 0\.7 : 1/.test(shell) && /dark \? 0\.8 : 1/.test(shell));
check('Chip has a radio role with checked state', /role\?: 'button' \| 'radio'/.test(chip) && /checked: selected/.test(chip));

console.log('Tokens and motion');
check('every palette has an outline token', (theme.match(/outline: 'rgba\((255, 255, 255|0, 0, 0), 0\.1\)'/g) || []).length === 3);
check('light outline is black 10%', /border: '#DAD9CF'[^\n]*outline: 'rgba\(0, 0, 0, 0\.1\)'/.test(theme));
check('app icon preview uses the outline token', /borderColor: c\.outline/.test(icons));
const scale = Number((theme.match(/pressScale:\s*([0-9.]+)/) || [])[1]);
check(`press scale ${scale} is within 0.95-0.97`, scale >= 0.95 && scale <= 0.97);
check('PressableScale defaults to the token', /scaleTo = motion\.pressScale/.test(press));
const ring = strip(read('components/ui/useFocusRing.ts'));
check('focus ring is a 2 dp colors.focus outline with no layout shift', /outlineColor: colors\.focus/.test(ring) && /FOCUS_RING_WIDTH = 2/.test(ring) && !/borderWidth|elevation|shadow/.test(ring));
check('focus ring goes when the control is disabled', /focused && !disabled/.test(ring));
check('PressableScale, Toggle and SectionHeader draw the focus ring', ['components/ui/PressableScale.tsx', 'components/ui/Toggle.tsx', 'components/ui/SectionHeader.tsx'].every((f) => {
  const src = strip(read(f));
  return /useFocusRing\(/.test(src) && /onFocus=\{/.test(src) && /onBlur=\{/.test(src) && /focusStyle/.test(src);
}));
check('SegmentedControl keeps the ring inside its clipped segment', /focusRingOffset=\{-2\}/.test(strip(read('components/ui/SegmentedControl.tsx'))));
{
  // Focus goes back to the opener after every kind of overlay, and a late hand-back never takes focus from a newer one.
  const lp = read('utils/lastPressed.ts');
  check('the shared focus hand-back skips while a newer overlay is up, and that overlay falls back to its control', /export function overlayOpened\(\)/.test(lp) && /export function returnFocusTo\(to: FocusRef \| false \| null \| undefined, overlay\?: number \| null\)/.test(lp) && /if \(!fallbacks\.has\(o\)\) fallbacks\.set\(o, target\)/.test(lp) && /return own\.current \?\? fallback\.current;/.test(lp) && /fallbacks\.set\(lastOverlay, lastReturn\.target\)/.test(lp));
  check('the hand-back keeps refs and reads them when focus moves, skipping a control that is gone', /export type FocusRef = \{ readonly current: unknown \}/.test(lp) && /const fallbacks = new Map<number, FocusRef>\(\)/.test(lp) && /function focusNow\(target: FocusRef\): void \{\s*const node = target\.current;\s*if \(!node\) return;/.test(lp) && /return explicit\?\.current \?\? opener\?\.current \?\? null;/.test(lp));
  check('an overlay announced as coming, or opened since, drops an older hand-back', /export function overlayComing\(\)/.test(lp) && /if \(lastOverlay > seen\) return;/.test(lp) && /const wait = comingUntil - Date\.now\(\);\s*if \(wait > 0\) \{\s*setTimeout\(attempt, wait\);/.test(lp) && /openOverlays\.add\(lastOverlay\);\s*comingUntil = 0;/.test(lp));
  const sw = read('components/browser/TabSwitcher.tsx');
  const gpg = read('components/browser/GroupPage.tsx');
  check('a tab that leaves a group page, or joins a group from the list, hands focus to the page title or the group card', /if \(tab\?\.group !== onPage\) return titleRef\.current;/.test(sw) && /rowRefs\.current\.get\(id\) \?\? \(tab\?\.group \? cardRefs\.current\.get\(tab\.group\) : null\)/.test(sw) && /groups\.removeFromGroup\(id\);\s*returnFocusTo\(tabRowRef\);/.test(sw) && /onRemove=\{removeFromPage\}/.test(sw));
  check('the screen reader\'s menu action on a group page row counts the row as the opener', /notePressed\(mainRef\);\s*onTabMenu\(tab\.id, 'row'\);/.test(gpg) && /return parts\?\.\[menuFrom\.current\] \?\? parts\?\.row \?\? parts\?\.more \?\? titleRef\.current;/.test(sw));
  check('the tab menu waits for the sheet it opens, and never hands focus to the list hidden under a group page', (sw.match(/openNext\(\(\) => /g) || []).length === 3 && !/afterSheetCloses\(\(\) => set(Picker|Sheet)/.test(sw) && /if \(!onPage\) return rowRefs/.test(sw));
  check('a long press also counts as the opener of what it opens', /rest\.onLongPress\s*\?\s*\(e\) => \{\s*notePressed\(ownRef\);/.test(read('components/ui/PressableScale.tsx')));
  check('an explicit null returnFocusRef gives no focus back', /if \(explicit === null\) return false;/.test(lp));
  check('Show Feeds tab gives no focus back to the screen it leaves', /returnFocusRef=\{leaving \? null : undefined\}/.test(read('components/tabs/useOpenFeeds.tsx')));
  check('Sheet uses the shared hand-back with its overlay number', /returnFocusTo\(focusTarget\(returnRef\.current, openerRef\.current\), overlayRef\.current\)/.test(sheet) && !/function returnFocusTo/.test(sheet));
  const cf = read('components/search/CloudflareSolverSheet.tsx');
  check('the Cloudflare check focuses its title on show and again for the next source', /onShow=\{focusTitle\}/.test(cf) && /ref=\{titleRef\}/.test(cf) && /if \(visible && shown\.current\) focusTitle\(\);\s*\}, \[providerName, visible, focusTitle\]\)/.test(cf) && /const opener = recentlyPressed\(\);\s*const overlay = overlayOpened\(\);\s*return \(\) => returnFocusTo\(focusTarget\(returnRef\.current, opener\), overlay\);/.test(cf));
  const srch = read('app/(tabs)/search.tsx');
  const srcs = read('app/settings/search-providers.tsx');
  check('the Cloudflare check hands focus back itself: Fix, then the sources line, in Search; the "?" or the row in Settings', /returnFocusRef=\{fixReturnRef\}/.test(srch) && /return fixBtnRef\.current \?\? noteBtnRef\.current \?\? inputRef\.current;/.test(srch) && !/focusView\(fixBtnRef\.current\)/.test(srch) && /returnFocusRef=\{checkReturnRef\}/.test(srcs) && /return checkBtns\.current\.get\(id\) \?\? onRows\.current\.get\(id\) \?\? null;/.test(srcs));
  const bar = read('components/transfers/MessageBar.tsx');
  check('an open message that a swipe hides also has a Hide button', /\{canHide \? <Button label=\{copy\.hide\} variant="ghost" accessibilityLabel=\{copy\.hideOne\} onPress=\{hideByButton\} \/> : null\}/.test(bar));
}
check('progress and count text use tabular-nums', /summary: \{[^}]*tabular-nums/.test(search) && /age: \{[^}]*tabular-nums/.test(row));

if (failed) {
  console.error(`\n${failed} failed`);
  process.exit(1);
}
console.log('\nall passed');

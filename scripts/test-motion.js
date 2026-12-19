#!/usr/bin/env node
// Motion tokens and pure helpers in constants/theme.ts: durations, the press scale, mono slot widths,
// the progress fill, sheet drag-to-dismiss thresholds and the finish-moment trigger.
// Needs Node 22.18+ (runs the TypeScript source directly via type stripping).

process.removeAllListeners('warning');

let passed = 0;
let failed = 0;
function check(name, cond, extra) {
  if (cond) {
    passed++;
    console.log(`  ok   ${name}`);
  } else {
    failed++;
    console.error(`  FAIL ${name}${extra ? ` (${extra})` : ''}`);
  }
}

async function main() {
  const T = await import('../constants/theme.ts');
  const { motion } = T;

  // ---- tokens
  check('tokens: fast is 150 ms', motion.duration.fast === 150);
  check('tokens: base is 220 ms', motion.duration.base === 220);
  check('tokens: press is at most 120 ms', motion.duration.press <= 120);
  const durations = Object.entries(motion.duration).filter(([k]) => k !== 'max');
  check('tokens: every duration is within the 250 ms ceiling', durations.every(([, v]) => v > 0 && v <= motion.duration.max), JSON.stringify(motion.duration));
  check('tokens: the ceiling is 250 ms', motion.duration.max === 250);
  check('tokens: press scale is 0.97', motion.pressScale === 0.97);
  check('tokens: the curve is ease-out cubic', JSON.stringify(motion.easeOutBezier) === '[0.33,1,0.68,1]');

  // ---- easeOutCubic
  check('easeOutCubic: starts at 0', T.easeOutCubic(0) === 0);
  check('easeOutCubic: ends at 1', T.easeOutCubic(1) === 1);
  check('easeOutCubic: front-loaded (ease-out)', T.easeOutCubic(0.5) > 0.5, String(T.easeOutCubic(0.5)));
  check('easeOutCubic: clamps outside 0..1', T.easeOutCubic(-1) === 0 && T.easeOutCubic(2) === 1);
  let mono = true;
  for (let i = 1; i <= 20; i++) if (T.easeOutCubic(i / 20) < T.easeOutCubic((i - 1) / 20)) mono = false;
  check('easeOutCubic: never goes backwards (no bounce)', mono);

  // ---- monoSlotWidth
  check('monoSlotWidth: Space Mono advance is 0.612 em', T.MONO_ADVANCE === 0.612);
  check('monoSlotWidth: 11 glyphs at 12 px', T.monoSlotWidth(11, 12) === Math.ceil(11 * 12 * 0.612), String(T.monoSlotWidth(11, 12)));
  check('monoSlotWidth: the widest speed fits its slot', T.monoSlotWidth('0.98 MB/s'.length, 12) >= '0.98 MB/s'.length * 12 * 0.612);
  check('monoSlotWidth: grows with the system font size', T.monoSlotWidth(11, 12, 1.5) > T.monoSlotWidth(11, 12, 1));
  check('monoSlotWidth: a bad font scale falls back to 1', T.monoSlotWidth(11, 12, NaN) === T.monoSlotWidth(11, 12) && T.monoSlotWidth(11, 12, 0) === T.monoSlotWidth(11, 12));
  check('monoSlotWidth: whole dp', Number.isInteger(T.monoSlotWidth(13, 12, 1.15)));
  check('monoSlotWidth: never negative', T.monoSlotWidth(-3, 12) === 0);

  // ---- fillTranslateX
  check('fillTranslateX: full bar sits at 0', Object.is(T.fillTranslateX(1, 200), -0) || T.fillTranslateX(1, 200) === 0);
  check('fillTranslateX: empty bar is fully off the left edge', T.fillTranslateX(0, 200) === -200);
  check('fillTranslateX: half', T.fillTranslateX(0.5, 200) === -100);
  check('fillTranslateX: clamps over 1 and under 0', T.fillTranslateX(1.4, 200) === 0 && T.fillTranslateX(-1, 200) === -200);
  check('fillTranslateX: NaN reads as empty', T.fillTranslateX(NaN, 200) === -200);
  check('fillTranslateX: no width, no travel', Math.abs(T.fillTranslateX(0.3, 0)) === 0);

  // ---- sheetDragOffset
  check('sheetDragOffset: follows the finger down', T.sheetDragOffset(120) === 120);
  check('sheetDragOffset: resists upward drags', T.sheetDragOffset(-40) === -8, String(T.sheetDragOffset(-40)));
  check('sheetDragOffset: upward overdrag is capped', T.sheetDragOffset(-1000) === -motion.sheet.overdrag);
  check('sheetDragOffset: NaN stays put', T.sheetDragOffset(NaN) === 0);

  // ---- shouldDismissSheet
  const H = 400;
  check('dismiss: a fast downward fling closes, even when short', T.shouldDismissSheet(20, 1200, H));
  check('dismiss: a slow short drag springs back', !T.shouldDismissSheet(60, 100, H));
  check('dismiss: a slow long drag closes (30% of the height)', T.shouldDismissSheet(121, 0, H));
  check('dismiss: just under the distance springs back', !T.shouldDismissSheet(119, 0, H));
  check('dismiss: a tall sheet needs at most 160 points', T.shouldDismissSheet(160, 0, 2000) && !T.shouldDismissSheet(159, 0, 2000));
  check('dismiss: a long drag flicked back up stays open', !T.shouldDismissSheet(300, -600, H));
  check('dismiss: dragged above rest never closes', !T.shouldDismissSheet(-10, 2000, H));
  check('dismiss: unknown height uses the 160 point cap', T.shouldDismissSheet(160, 0, 0) && !T.shouldDismissSheet(100, 0, 0));
  check('dismiss: NaN offset stays open', !T.shouldDismissSheet(NaN, 2000, H));

  // ---- backdropOpacity
  check('backdrop: opaque at rest', T.backdropOpacity(0, H) === 1);
  check('backdrop: clear when the sheet is gone', T.backdropOpacity(H, H) === 0);
  check('backdrop: half way is half', T.backdropOpacity(200, H) === 0.5);
  check('backdrop: overdrag up stays at 1', T.backdropOpacity(-16, H) === 1);
  check('backdrop: no height yet, rest is opaque and anything else clear', T.backdropOpacity(0, 0) === 1 && T.backdropOpacity(5, 0) === 0);

  // ---- finish moment
  const dl = { id: 'a', state: 'DOWNLOADING', pausedBy: null };
  check('finish: downloading to done plays', T.isFinishTransition(dl, { id: 'a', state: 'COMPLETED' }));
  check('finish: downloading to seeding plays', T.isFinishTransition(dl, { id: 'a', state: 'SEEDING' }));
  check('finish: downloading to seed-limit pause plays', T.isFinishTransition(dl, { id: 'a', state: 'PAUSED', pausedBy: 'seed_limit' }));
  check('finish: downloading to a user pause does not', !T.isFinishTransition(dl, { id: 'a', state: 'PAUSED', pausedBy: 'user' }));
  check('finish: first render does not', !T.isFinishTransition(null, { id: 'a', state: 'COMPLETED' }));
  check('finish: a recycled row (other id) does not', !T.isFinishTransition(dl, { id: 'b', state: 'COMPLETED' }));
  check('finish: already done stays quiet', !T.isFinishTransition({ id: 'a', state: 'SEEDING' }, { id: 'a', state: 'COMPLETED' }));
  check('finish: checking to done stays quiet (a recheck, not a download)', !T.isFinishTransition({ id: 'a', state: 'CHECKING' }, { id: 'a', state: 'SEEDING' }));
  check('finish: done states', T.isFinishedState({ id: 'a', state: 'COMPLETED' }) && !T.isFinishedState({ id: 'a', state: 'ERROR' }));
  check('finish: the hold is not motion but stays short', motion.finishHold > 0 && motion.finishHold <= 1200);

  // ---- small touches (constants/touches.ts)
  const K = await import('../constants/touches.ts');
  const fsx = require('fs');
  const srcOf = (f) => fsx.readFileSync(require('path').join(__dirname, '..', f), 'utf8');
  check('touches: finish flip is three 90 ms frames', K.FINISH_FLIP_FRAMES === 3 && K.FINISH_FLIP_FRAME_MS === 90);
  check('touches: every one-shot stays within 600 ms', [K.MORPH_MS, K.REFRESH_TRAIN_MS, K.REFRESH_SPRINT_MS, K.REFRESH_BACK_MS, K.REFRESH_COLLAPSE_MS, K.COUNT_UP_MS, K.FILE_CASCADE_MS, K.FINISH_FLIP_FRAMES * K.FINISH_FLIP_FRAME_MS].every((ms) => ms <= 600), String(K.FILE_CASCADE_MS));
  check('touches: the copied check lasts 1.2 s', K.COPIED_MS === 1200);
  check('touches: pull to refresh arms at 90 px and disarms only below 84', K.REFRESH_PULL_PX === 90 && K.REFRESH_DISARM_PX === 84 && K.refreshArmed(90, false) && !K.refreshArmed(89, false) && K.refreshArmed(84, true) && !K.refreshArmed(83.9, true));
  check('touches: the pull follows the finger, then resists, and never passes its cap', K.refreshPull(-20) === 0 && K.refreshPull(100) === 60 && K.refreshPull(150) === 90 && K.refreshPull(200) < 120 && K.refreshPull(1e4) === K.REFRESH_PULL_MAX_PX);
  check('touches: refresh train timings (16-step pull, 250 ms sprint in 8, 240 ms roll back in 8, 450 ms crossing in 20, 28 px band)', K.REFRESH_PULL_STEPS === 16 && K.REFRESH_SPRINT_MS === 250 && K.REFRESH_SPRINT_STEPS === 8 && K.REFRESH_BACK_MS === 240 && K.REFRESH_BACK_STEPS === 8 && K.REFRESH_TRAIN_MS === 450 && K.REFRESH_TRAIN_STEPS === 20 && K.REFRESH_STRIP_PX === 28 && K.REFRESH_HUM_MS === 60 && K.REFRESH_WORD_PX === 40);
  check('touches: every refresh train step lasts at least one frame at 60 Hz, so none is dropped', [[K.REFRESH_TRAIN_MS, K.REFRESH_TRAIN_STEPS], [K.REFRESH_SPRINT_MS, K.REFRESH_SPRINT_STEPS], [K.REFRESH_BACK_MS, K.REFRESH_BACK_STEPS]].every(([ms, n]) => ms / n >= 16.7), String(K.REFRESH_TRAIN_MS / K.REFRESH_TRAIN_STEPS));
  check('touches: stepped holds flat levels', K.stepped(0, 4) === 0 && K.stepped(0.26, 4) === 0.25 && K.stepped(0.99, 4) === 0.75 && K.stepped(1, 4) === 1 && K.stepped(NaN, 4) === 0 && K.stepped(2, 4) === 1);
  check('touches: file rows stagger 20 ms apart', K.fileStaggerDelay(0) === 0 && K.fileStaggerDelay(3) === 60);
  check('touches: the stagger stops after the first 20 rows', K.fileStaggerDelay(19) === 380 && K.fileStaggerDelay(20) === null && K.fileStaggerDelay(-1) === null && K.fileStaggerDelay(1.5) === null);
  check('touches: count-up starts at zero, ends at the real total, never backwards', K.countUpShare(0) === 0 && K.countUpShare(K.COUNT_UP_STEPS) === 1 && Array.from({ length: 12 }, (_, i) => K.countUpShare(i + 1) >= K.countUpShare(i)).every(Boolean));
  check('touches: count-up is fast at first', K.countUpShare(1) > 1 / K.COUNT_UP_STEPS * 2);
  check('touches: count-up keeps decimals and units', K.countUpText('48.2 GB', 0) === '0.0 GB' && K.countUpText('213', 0.5) === '107' && K.countUpText('2 h 5 min', 0) === '0 h 0 min');
  check('touches: count-up with commas', K.countUpText('1,204', 0.5) === '602');
  check('touches: count-up at 1 leaves the text alone', K.countUpText('48.2 GB', 1) === '48.2 GB' && K.countUpText('—', 0) === '—');
  const hap = srcOf('constants/haptics.ts');
  check('finish tick: light tap, gated by app state, screen focus and a 3 s gap', /FINISH_TICK_GAP_MS = 3000/.test(hap) && /haptic\('tap'\)/.test(hap) && /AppState\.currentState/.test(hap) && !/FINISH_TICK_ENABLED/.test(hap));
  check('finish tick: allowed only in front, on a visible screen, 3 s after the last', (() => {
    const gap = 3000;
    const ok = (st, vis, now, last) => st === 'active' && vis && (last === null || now - last >= gap);
    return ok('active', true, 0, null) && !ok('background', true, 0, null) && !ok('inactive', true, 0, null) && !ok('active', false, 0, null) && !ok('active', true, 2999, 0) && ok('active', true, 3000, 0);
  })() && /return lastTick === null \|\| now - lastTick >= FINISH_TICK_GAP_MS/.test(hap));
  const flip = srcOf('components/transfers/FinishFlip.tsx');
  check('finish flip: reads reduce motion and calls the tick only through finishTick', /useMotion/.test(flip) && /finishTick\(focused\)/.test(flip) && /useIsFocused/.test(flip) && !/haptic\(/.test(flip));
  check('finish flip: a finished card with no action still shows the check (the flip is not inside the action branch)', /\(!!action \|\| finishing\) && !selectionMode/.test(srcOf('components/TransferCard.tsx')));
  check('finish flip: TransferCard shows it for the finish transition, also with motion off', /<FinishFlip/.test(srcOf('components/TransferCard.tsx')) && !/isFinishTransition\(prev, next\) && !m\.disabled/.test(srcOf('components/TransferCard.tsx')));
  const morph = srcOf('components/ui/MorphButton.tsx');
  check('morph button: stepped squeeze, reads reduce motion', /MORPH_STEPS/.test(morph) && /useMotion/.test(morph));
  check('morph button: Add a link and the download options use it', /<MorphButton/.test(srcOf('app/add-download.tsx')) && /<MorphButton/.test(srcOf('app/download-options.tsx')));
  const train = srcOf('components/transfers/RefreshTrain.tsx');
  check('refresh train: the brand mark, never held by a minimum', /MARK_BODY/.test(train) && /useReduceMotion/.test(train) && !/setTimeout/.test(train));
  check('refresh train: a refresh that outlasts the crossing keeps a still train until it ends', /setSettled\(true\)/.test(train) && /\{settled \? \(/.test(train) && /if \(settledRef\.current\) scheduleOnUI\(collapse\)/.test(train));
  check('refresh train: a refresh over during the sprint skips the crossing', /if \(!live\.value\) \{\s*collapse\(\);/.test(train));
  check('refresh train: the pull is a gesture-handler pan on the UI thread, the list waits for it, one tick through haptics', /usePanGesture\(/.test(train) && /requireToFail=\{pull\?\.pan\}/.test(train) && /haptic\('tap'\)/.test(train) && /importantForAccessibility="no-hide-descendants"/.test(train));
  const home = srcOf('app/(tabs)/index.tsx');
  check('Transfers: pull to refresh re-reads the list and ends with it', /<RefreshTrain onRefresh=\{pullRefresh\}>/.test(home) && /renderScrollComponent=\{renderRefreshScroll\}/.test(home) && /useCallback\(\(\) => refreshTransfers\(\), \[refreshTransfers\]\)/.test(home) && !/<RefreshControl/.test(home));
  const row = srcOf('components/add/AddFileRow.tsx');
  const slide = srcOf('components/ui/ArrivalSlide.tsx');
  check('file rows: stagger only while arriving, reads reduce motion', /<ArrivalSlide index=\{arrivalIndex\}>/.test(row) && /fileStaggerDelay\(index\)/.test(slide) && /m\.disabled/.test(slide) && /arrivalIndex=\{fresh \? index : undefined\}/.test(srcOf('app/add-torrent.tsx')));
  check('every file or item list slides in as it arrives', ['app/torrent/[id].tsx', 'app/add-links.tsx', 'app/choose-videos.tsx', 'app/download-options.tsx', 'app/debrid/[id].tsx'].every((f) => /useArrival\(/.test(srcOf(f))));
  check('every start button becomes the bar', ['app/add-torrent.tsx', 'app/add-links.tsx', 'app/choose-videos.tsx', 'components/browser/StreamSheet.tsx'].every((f) => /<MorphButton/.test(srcOf(f)) && /settleMorph\(\)/.test(srcOf(f))));
  check('every transfer card plays the finish flip', ['components/transfers/DownloadCard.tsx', 'components/transfers/DebridCard.tsx'].every((f) => /<FinishFlip/.test(srcOf(f)) && /useFinishMoment\(/.test(srcOf(f))));
  check('Boost flow reaches torrents on the card and both detail pages', /flow=\{boosting \? "boost" : null\}/.test(srcOf('components/TransferCard.tsx')) && /torrentBoosting\(/.test(srcOf('app/torrent/[id].tsx')) && /flow=\{barFlow\}/.test(srcOf('app/download/[id].tsx')) && /flow=\{job\.phase === 'downloading'/.test(srcOf('app/debrid/[id].tsx')));
  check('feeds refresh shows the train', /<RefreshTrain onRefresh=\{onRefresh\}>/.test(srcOf('app/(tabs)/feeds.tsx')) && /renderScrollComponent=\{renderRefreshScroll\}/.test(srcOf('app/(tabs)/feeds.tsx')));
  const stats = srcOf('app/stats.tsx');
  check('Stats: totals count up inside one provider, hero and tiles', /<CountUpProvider>/.test(stats) && /useCountUp\(fmtSize\(cards\.downloaded\)\)/.test(srcOf('components/stats/OverviewSection.tsx')) && /\{off \? '—' : total\}/.test(srcOf('components/stats/OverviewSection.tsx')) && /useCountUp/.test(srcOf('components/stats/StatCard.tsx')));
  check('Stats: the count-up clock starts when the totals load, not when the screen opens', /useStartCountUp\(loaded != null \|\| failed\)/.test(stats) && /if \(!started\) return undefined;/.test(srcOf('components/stats/CountUp.tsx')));
  const copiedSites = ['components/browser/HistorySuggestions.tsx', 'components/browser/StreamSheet.tsx', 'components/settings/DebridAccountSheet.tsx', 'components/transfers/ChangeLinkSheet.tsx', 'components/search/ResultPreviewSheet.tsx'];
  check('copy buttons turn into a check and announce, no toast', copiedSites.every((f) => /useCopied\(\)/.test(srcOf(f)) && /'check' : 'copy'/.test(srcOf(f))));
  check('copy: the check shows only once the clipboard write succeeded', ['components/browser/HistorySuggestions.tsx', 'components/browser/StreamSheet.tsx'].every((f) => /\.then\(\(ok\) => ok && flashCopied/.test(srcOf(f))));
  check('add link: the recognised-link line is no hook below the early returns', /const recognised = recognisedLink\(text\);/.test(srcOf('app/add-download.tsx')));
  check('morph button: the resting height grows with the label', /rest\.value = Math\.max\(BUTTON_H/.test(srcOf('components/ui/MorphButton.tsx')));
  check('copy: the announcement goes to screen readers', /announceForAccessibility/.test(srcOf('components/motion/useCopied.ts')));
  const messageBar = srcOf('components/transfers/MessageBar.tsx');
  check('message bar: its content measures on its own, so the height never settles short or at nothing', /content: \{ position: 'absolute'/.test(messageBar) && /<View onLayout=\{onLayout\} style=\{styles\.content\}>/.test(messageBar));
  check('message bar: with Remove animations on, the height is set at once', /if \(reduce\) height\.value = target;/.test(messageBar) && /entering=\{reduce \? undefined/.test(messageBar));
  check('message bar: the train runs only in the lane right of the text', /onLayout=\{onLaneLayout\}/.test(messageBar) && /<BarTrain[^>]*left=\{lane\.x\}/.test(messageBar));
  check('message bar: the hide Undo is kept, only an error takes its slot and it comes back after', /keep: true,\s*\},\s*UNDO_BASE_MS/.test(srcOf('components/transfers/useMessageBar.ts')) && /const held = noticeHold\.current != null/.test(srcOf('context/EngineContext.tsx')) && /cur\.next\.keep && next\.error/.test(srcOf('context/EngineContext.tsx')));
  // One swipe hides one message: the folded bar's lead (or the arrival's line, which ends the train), or one row of the
  // open bar, which a vertical drag still scrolls. Its Undo brings back only that message, and the Transfers menu
  // shows every hidden one again.
  const messageBarHook = srcOf('components/transfers/useMessageBar.ts');
  check('message bar: a folded swipe hides only what its line shows, never mid cross-fade, and only while folded', /lineKey === null \|\| lineKey !== want\s*\? null/.test(messageBar) && /lineHeld && lineItem && hideable\(lineItem\)/.test(messageBar) && /const canSwipe = !open;/.test(messageBar) && /if \(swipeKeySV\.value !== null\) tx\.value = e\.translationX;/.test(messageBar) && /\.enabled\(canSwipe\)/.test(messageBar));
  check('message bar: a folded swipe keeps the old words hidden while they are on screen, and a new lead clears it once it takes the line', /if \(lineKeyRef\.current === key\) flown\.current = key;/.test(messageBar) && /oldGone\.value = 1;/.test(messageBar) && /if \(flying\.current !== null\) return;/.test(messageBar) && /if \(lineKey !== swiped\.current\) oldGone\.value = 0;/.test(messageBar));
  check('message bar: what the bar held at finger-lift goes with the swipe, hidden as it commits so the next lead is ready when the card lands', /onDismiss\(key, held\.current\)/.test(messageBar) && /hideKey\(key, keysNow\.current\)/.test(messageBar) && /dismissAll\(before, \[key\], seen\)/.test(messageBarHook));
  check('message bar: rows after a hidden one glide up, and a hidden row never flashes back with Remove animations on', /layout=\{reduce \? undefined : ROW_MOVE\}/.test(messageBar) && !/tx\.value = reduce \? 0 : withDelay/.test(messageBar));
  check('message bar: each open row swipes on its own and a vertical drag scrolls', /<MessageRow\s+key=\{item\.key\}/.test(messageBar) && /function MessageRow\([\s\S]*\.enabled\(canHide\)\s*\.activeOffsetX\(\[-12, 12\]\)\s*\.failOffsetY\(\[-8, 8\]\)/.test(messageBar) && /import \{ Gesture, GestureDetector, ScrollView \} from 'react-native-gesture-handler';/.test(messageBar));
  check('message bar: a screen reader hides one message (then focus goes to the bar), and the folded bar its lead', /label: copy\.hideOne/.test(messageBar) && /copy\.hideLead/.test(messageBar) && /copy\.hideArrival\(/.test(messageBar) && /AccessibilityInfo\.setAccessibilityFocus\(tag\)/.test(messageBar));
  check('message bar: a swipe\'s Undo brings back only that message', /dismissAll\(before, \[key\], seen\)/.test(messageBarHook) && /undoDismiss\(getDismissed\(\), \[key\]\)/.test(messageBarHook));
  check('message bar: the Transfers menu shows hidden messages while there are any', /hiddenMessages=\{bar\.hiddenCount\}/.test(srcOf('app/(tabs)/index.tsx')) && /p\.hiddenMessages > 0/.test(srcOf('components/transfers/TransfersMenuSheet.tsx')) && /setDismissed\(NOTHING_HIDDEN\)/.test(messageBarHook));
  check('message bar: a swipe on the arrival ends the train', /onDismissArrival=\{dismissArrival\}/.test(srcOf('app/(tabs)/index.tsx')) && /if \(key\.startsWith\('arrival:'\)\) onDismissArrival\(\);/.test(messageBar));

  // The message bar's settle times and swipe rules are the model's (specs/message-bar/MessageBar.cfg): storage full
  // never waits, only the model's Delayed keys wait, the Pinned keys can't be swiped away and the Revivers bring back
  // what a swipe hid. Boost is not in the model; it behaves as a rule does.
  const MB = await import('../components/transfers/messageBarModel.ts');
  const cfg = srcOf('specs/message-bar/MessageBar.cfg');
  const cfgSet = (name) => {
    const m = cfg.match(new RegExp(`\\b${name} = \\{([^}]*)\\}`));
    return m ? new Set(m[1].split(',').map((s) => s.trim().replace(/"/g, '')).filter(Boolean)) : null;
  };
  const pinned = cfgSet('Pinned');
  const revivers = cfgSet('Revivers');
  const delayed = cfgSet('Delayed');
  const kindOf = { storage: 'danger', adding: 'adding', rule: 'rule', clip: 'clip' };
  const item = (kind) => ({ key: kind, kind, tone: 'neutral', icon: 'bell', short: '', title: '', actions: [] });
  check('message bar: storage full shows at once (SETTLE.danger.show is 0)', MB.SETTLE.danger.show === 0);
  check('message bar: the model names Pinned, Revivers and Delayed', !!pinned && !!revivers && !!delayed);
  if (pinned && revivers && delayed) {
    const keys = Object.keys(kindOf);
    check('message bar: hideable is the model\'s Pinned, the other way round', keys.every((k) => MB.hideable(item(kindOf[k])) === !pinned.has(k)));
    check('message bar: revives is the model\'s Revivers', keys.every((k) => MB.revives(item(kindOf[k])) === revivers.has(k)));
    check('message bar: only the model\'s Delayed keys wait before they show', keys.every((k) => MB.SETTLE[kindOf[k]].show > 0 === delayed.has(k)));
    check('message bar: Boost is like a rule (waits, hideable, no revive)', MB.SETTLE.boost.show > 0 && MB.hideable(item('boost')) && !MB.revives(item('boost')));
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

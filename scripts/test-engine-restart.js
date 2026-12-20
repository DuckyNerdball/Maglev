#!/usr/bin/env node
/**
 * Engine restart contract: after the native engine was stopped (notification "Shut down", auto-exit) the process
 * and the bridge survive. A call that returns NOT_INITIALIZED restarts the engine once with the last config
 * and retries once, but only for user actions (NATIVE_CONTRACT 39.3 E1; reads return NOT_INITIALIZED untouched).
 * Concurrent calls share one init. A failed restart surfaces its own error.
 *
 *   node scripts/test-engine-restart.js
 */
const { register } = require('node:module');

let failed = 0;
function check(name, ok, detail) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === undefined ? '' : '  ' + JSON.stringify(detail)}`);
  if (!ok) failed++;
}

const calls = [];
let running = true;
let initResult = { ok: true };
let initDelay = 0;
const native = {
  addListener: () => ({ remove() {} }),
  init: async (cfg) => {
    calls.push({ m: 'init', cfg });
    if (initDelay) await new Promise((r) => setTimeout(r, initDelay));
    if (initResult.ok) running = true;
    return initResult;
  },
  shutdown: async () => {
    calls.push({ m: 'shutdown' });
    return { ok: true };
  },
  setGovernance: async () => ({ ok: true }),
  setGlobalLimits: async () => ({ ok: true }),
  addTorrent: async () => {
    calls.push({ m: 'addTorrent' });
    return running ? { ok: true, id: 'a', info_hash: 'h' } : { ok: false, code: 'NOT_INITIALIZED', message: "The download engine isn't running yet." };
  },
  listTorrents: async () => {
    calls.push({ m: 'listTorrents' });
    return running ? { ok: true, torrents: [] } : { ok: false, code: 'NOT_INITIALIZED', message: 'stopped' };
  },
};
const inits = () => calls.filter((c) => c.m === 'init');
const count = (m) => calls.filter((c) => c.m === m).length;

register(
  'data:text/javascript,' +
    encodeURIComponent(
      `export async function resolve(s,c,n){ if(s==='expo-modules-core') return {url:'data:text/javascript,'+encodeURIComponent('export const Platform=globalThis.__fake.Platform;export const requireOptionalNativeModule=()=>globalThis.__fake.native;'),shortCircuit:true}; return n(s,c);}`
    )
);
globalThis.__DEV__ = false;
globalThis.__fake = { Platform: { OS: 'android' }, native };

(async () => {
  const { MaglevEngineBridge } = await import('../modules/maglev-engine/src/MaglevNativeBridge.ts');
  const { DEFAULT_SETTINGS } = await import('../modules/maglev-engine/src/MaglevSettings.types.ts');
  const { toNativeConfig } = await import('../modules/maglev-engine/src/toNativeConfig.ts');
  const { addErrorNotice, engineFailureAction } = await import('../utils/addErrorNotice.ts');
  const cfg = toNativeConfig(DEFAULT_SETTINGS);

  const fresh = async () => {
    calls.length = 0;
    running = true;
    initResult = { ok: true };
    initDelay = 0;
    const b = new MaglevEngineBridge();
    await b.start(DEFAULT_SETTINGS);
    calls.length = 0;
    return b;
  };

  // (a) stopped engine: add restarts with lastConfig and succeeds
  {
    const b = await fresh();
    running = false;
    const r = await b.addTorrent('magnet:?xt=urn:btih:x');
    check('a: add succeeds after a restart', r.ok === true, r);
    check('a: init ran once with the last config', inits().length === 1 && JSON.stringify(inits()[0].cfg) === JSON.stringify(cfg), inits());
    check('a: add was tried twice (original, retry)', count('addTorrent') === 2, count('addTorrent'));
    check('a: later calls do not restart again', (await b.listTorrents()).ok && inits().length === 1);
  }

  // (b) concurrent calls: one init
  {
    const b = await fresh();
    running = false;
    initDelay = 30;
    const rs = await Promise.all(Array.from({ length: 10 }, (_, i) => b.addTorrent('x' + i)));
    check('b: all ten calls succeed', rs.every((r) => r.ok), rs.map((r) => r.code));
    check('b: exactly one init', inits().length === 1, inits().length);
  }

  // (c) init fails: the call carries init's failure, no second retry
  {
    const b = await fresh();
    running = false;
    initResult = { ok: false, code: 'STORAGE_UNAVAILABLE', message: 'Pick the folder again.' };
    const r = await b.addTorrent('x');
    check('c: result is the init failure', !r.ok && r.code === 'STORAGE_UNAVAILABLE' && r.debugMessage === 'Pick the folder again.', r);
    check('c: one init, one add attempt', inits().length === 1 && count('addTorrent') === 1, { i: inits().length, a: count('addTorrent') });
    check('c: the failure is marked engineStopped for the UI', r.engineStopped === true, r);
    check('c: screens stay mounted (status unchanged)', b.engineStatus.kind === 'ready', b.engineStatus);
  }

  // (d) init and shutdown never trigger a restart
  {
    const b = await fresh();
    running = false;
    initResult = { ok: false, code: 'NOT_INITIALIZED', message: 'x' };
    const r = await b.init(cfg);
    check('d: a failing init is not retried', !r.ok && inits().length === 1, inits().length);
    calls.length = 0;
    const s = await b.shutdown();
    check('d: shutdown does not init', inits().length === 0 && count('shutdown') === 1 && s.ok === true);
  }

  // (e) copy and the button
  {
    const n = addErrorNotice({ code: 'NOT_INITIALIZED', message: "The download engine isn't running yet." });
    check('e: bare NOT_INITIALIZED gets the plain fallback body, no button without a handler',
      n.notice.title === 'The downloader stopped' && n.notice.body === "It couldn't be started again." && !n.notice.actionLabel && !n.duplicate, n);
    check('e: DUPLICATE still maps', addErrorNotice({ code: 'DUPLICATE' }).duplicate === true);
  }

  // (f) button path: restart fails -> notice with action -> press it -> restart works -> retry succeeds
  {
    const b = await fresh();
    running = false;
    initResult = { ok: false, code: 'STORAGE_UNAVAILABLE', message: 'The folder is not available.' };
    const failedAdd = await b.addTorrent('x');
    const err = Object.assign(new Error(failedAdd.debugMessage), { code: failedAdd.code, engineStopped: failedAdd.engineStopped });
    let retried = null;
    const { notice } = addErrorNotice(err, () => {
      retried = b.restart().then(async (r) => (r.ok ? b.addTorrent('x') : r));
    });
    check('f: notice shows the real reason with a Start the downloader button',
      notice.title === 'The downloader stopped' && notice.body === 'The folder is not available.' && notice.actionLabel === 'Start the downloader' && typeof notice.onAction === 'function', notice);
    initResult = { ok: true }; // the user fixed the cause
    notice.onAction();
    const r = await retried;
    check('f: pressing it restarts and the retried add succeeds', r.ok === true && b.engineStatus.kind === 'ready', r);
    check('f: two inits in total (automatic attempt, button)', inits().length === 2, inits().length);
    // restart() reports a failure with the reason
    running = false;
    initResult = { ok: false, code: 'INTERNAL', message: 'boom' };
    const bad = await b.restart();
    check('f: restart() failure carries the reason', !bad.ok && bad.debugMessage === 'boom', bad);
  }

  // (g) unavailable-screen action mapping
  {
    check('g: PERMISSION -> Pick folder again', engineFailureAction('PERMISSION').action === 'pickFolder' && engineFailureAction('PERMISSION').label === 'Pick folder again');
    check('g: DISK_FULL and STORAGE_UNAVAILABLE -> Pick folder again', engineFailureAction('DISK_FULL').action === 'pickFolder' && engineFailureAction('STORAGE_UNAVAILABLE').action === 'pickFolder');
    check('g: other and unknown codes -> Start the downloader', engineFailureAction('INTERNAL').label === 'Start the downloader' && engineFailureAction(undefined).action === 'startEngine' && engineFailureAction('ENGINE_UNAVAILABLE').action === 'startEngine');
  }

  // (h) boot failure: status carries the code; restart() starts the engine
  {
    calls.length = 0;
    running = false;
    initResult = { ok: false, code: 'PERMISSION', message: 'No access to the folder.' };
    const b = new MaglevEngineBridge();
    await b.start(DEFAULT_SETTINGS);
    check('h: unavailable status carries the init code', b.engineStatus.kind === 'unavailable' && b.engineStatus.code === 'PERMISSION', b.engineStatus);
    initResult = { ok: true };
    const r = await b.restart(DEFAULT_SETTINGS);
    check('h: restart() after a failed boot brings the engine up', r.ok === true && b.engineStatus.kind === 'ready', { r, s: b.engineStatus });
  }

  console.log(failed ? `\n${failed} FAILED` : '\nall passed');
  process.exit(failed || process.exitCode ? 1 : 0);
})();

// Notification and tile actions start the engine first when Android killed it (Pause all / Resume all).
{
  const host = require('fs').readFileSync(require('path').join(__dirname, '../modules/maglev-engine/android/src/main/java/com/maglev/engine/EngineHost.kt'), 'utf8');
  const body = (name) => { const i = host.indexOf(`fun ${name}()`); return i < 0 ? '' : host.slice(i, host.indexOf('\n    }\n', i)); };
  for (const fn of ['pauseAllFromNotification', 'resumeAllFromNotification']) {
    const b = body(fn);
    const guard = b.indexOf('engineReadyForAction(');
    const work = b.search(/pauseAll\(\)|resumeAll\((onlyPausedByAll = true)?\)/);
    if (!(guard >= 0 && work > guard)) { console.error(`  FAIL ${fn} starts the engine before acting`); process.exitCode = 1; }
    else console.log(`  ok   ${fn} starts the engine before acting`);
  }
  if (!/private fun engineReadyForAction[\s\S]*?ensureStarted\(\)/.test(host)) { console.error('  FAIL engineReadyForAction uses ensureStarted (lifecycle lock)'); process.exitCode = 1; }
  else console.log('  ok   engineReadyForAction uses ensureStarted (lifecycle lock)');
}

// Headless start takes the lifecycle lock, and a start queued before a shutdown never resurrects it (contract 8.1).
{
  const fs = require('fs');
  const path = require('path');
  const dir = path.join(__dirname, '../modules/maglev-engine/android/src/main/java/com/maglev/engine');
  const host = fs.readFileSync(path.join(dir, 'EngineHost.kt'), 'utf8');
  const ok = (name, cond) => {
    if (!cond) { console.error(`  FAIL ${name}`); process.exitCode = 1; } else console.log(`  ok   ${name}`);
  };
  const fnBody = (src, sig) => { const i = src.indexOf(sig); return i < 0 ? '' : src.slice(i, src.indexOf('\n    }\n', i)); };

  const head = fnBody(host, 'fun headlessStart(');
  ok('headlessStart runs its body under synchronized(lifecycleLock)', /synchronized\(lifecycleLock\)\s*\{\s*headlessStartLocked\(/.test(head));
  const locked = fnBody(host, 'private fun headlessStartLocked(');
  ok('headlessStartLocked exists and reads the user-intent flags', locked.includes('KEY_USER_SHUTDOWN') && locked.includes('RestartPolicy.decide'));
  ok('headlessStartLocked starts via startEngine, never the locking init/ensureStarted (no self-deadlock)',
    locked.includes('startEngine("")') && !/\b(ensureStarted|init)\(/.test(locked.replace(/nativeInit/g, '')));
  ok('headlessStartLocked never takes pollLock (order is lifecycleLock then pollLock)', !locked.includes('synchronized(pollLock)'));
  ok('every engine start and stop entry point takes lifecycleLock',
    /fun init\([^\n]*synchronized\(lifecycleLock\)/.test(host) && /fun ensureStarted\(\)[^\n]*synchronized\(lifecycleLock\)/.test(host) &&
    /fun shutdownEngine\(\)[^\n]*synchronized\(lifecycleLock\)/.test(host));
  ok('headlessStart records the shutdown epoch when it is called, before it is queued',
    head.indexOf('shutdownEpoch.get()') >= 0 && head.indexOf('shutdownEpoch.get()') < head.indexOf('scope.launch'));
  ok('headlessStartLocked compares the epoch before it does anything else', (() => {
    const cmp = locked.indexOf('shutdownEpoch.get() != epochAtCall');
    return cmp > 0 && cmp < locked.indexOf('startEngine(') && cmp < locked.indexOf('putInt(KEY_KILLS');
  })());
  ok('a stale headless start stops the service only while the engine is not running', /shutdownEpoch\.get\(\) != epochAtCall\)\s*\{[^}]*if \(!initialized\) stopService\(\)\s*return/.test(locked));
  ok('shutdownEngineLocked raises the epoch first', /private fun shutdownEngineLocked\(\)[^{]*\{\s*shutdownEpoch\.incrementAndGet\(\)/.test(host));
  ok('callers of headlessStart stay non-user paths (service restart, scheduleResume)',
    fs.readFileSync(path.join(dir, 'service/MaglevTorrentService.kt'), 'utf8').includes('EngineHost.headlessStart(') && /fun scheduleResume\(\)[\s\S]*?headlessStart\(countKill = false\)/.test(host));
  const drive = fnBody(host, 'private fun driveService(');
  ok('driveService does not treat holdForPaused as wanted (keeps user_paused_all intact)',
    /val realWork\s*=/.test(drive) && /setWanted\(c,\s*realWork\s*\|\|\s*s\.pausedBySchedule\s*>\s*0\)/.test(drive));
  const pauseAll = fnBody(host, 'fun pauseAll(');
  const heldByRule = fnBody(host, 'private fun heldByRule(');
  ok('pauseAll also holds rule-paused and schedule-paused torrents (keeps user, seed_limit and the health tags that wait for the user untouched)',
    /t\["state"\] != "PAUSED"\) return false/.test(heldByRule) &&
    /by != "user" && by != "seed_limit"/.test(heldByRule) &&
    /setOf\("files_changed", "files_missing", "files_foreign", "files_mismatch", "no_peers"\)/.test(heldByRule) &&
    /\|\|\s*heldByRule\(t\)/.test(pauseAll));

  // Notification actions follow the service (contract 8.2).
  const notif = fs.readFileSync(path.join(dir, 'service/Notifications.kt'), 'utf8');
  const ongoing = fnBody(notif, 'fun ongoing(');
  const model = fs.readFileSync(path.join(dir, 'service/DownloadNoticeModel.kt'), 'utf8');
  const poster = fs.readFileSync(path.join(dir, 'service/NoticePoster.kt'), 'utf8');
  ok('ongoing(): Stop Maglev is always the last action and goes to the service (the same path as the Settings row)',
    /b\.addAction\(0, DownloadNoticeText\.STOP_MAGLEV, serviceAction\(context, MaglevTorrentService\.ACTION_SHUTDOWN, 3\)\)\s*return b\.build\(\)/.test(ongoing) &&
    !/DownloadNoticeText\.OPEN_MAGLEV|openLabel/.test(ongoing + model) &&
    /action == ACTION_SHUTDOWN\) \{[\s\S]{0,200}EngineHost\.shutdownFromNotification\(\)/.test(fs.readFileSync(path.join(dir, 'service/MaglevTorrentService.kt'), 'utf8')));
  const svcSrc = fs.readFileSync(path.join(dir, 'service/MaglevTorrentService.kt'), 'utf8');
  const onStart = fnBody(svcSrc, 'override fun onStartCommand(');
  ok('Stop Maglev never enters the foreground just to stop (a second tap would post the notification again)',
    onStart.indexOf('ACTION_SHUTDOWN') >= 0 && onStart.indexOf('ACTION_SHUTDOWN') < onStart.indexOf('enterForeground()'));
  const exit = fnBody(host, 'private fun shutdownAndExit(');
  const start = fnBody(host, 'private fun startEngine(');
  const pending = fnBody(host, 'private fun runPendingStop(');
  ok('Stop Maglev never starts the engine: with none it saves the stop, and the next start pauses (twice if need be) before the startup hold lifts, which stays until that pause works',
    !/engineReadyForAction\("stop"\)/.test(host) &&
    /synchronized\(feedAddGate\) \{\}[\s\S]*?synchronized\(lifecycleLock\)[\s\S]*?StopPolicy\.onStopTap\(initialized, shut\)[\s\S]*?pauseAll\(\)[\s\S]*?putBoolean\(KEY_STOP_PENDING, true\)[\s\S]*?shutdownEngineLocked\(\)/.test(exit) &&
    start.indexOf('runPendingStop(c)') > 0 && start.indexOf('runPendingStop(c)') < start.indexOf('REASON_STARTUP)') &&
    /if \(startupHeldForStop\)[\s\S]{0,120}else call \{ NativeCore\.nativeSetTransfersAllowed\(true, REASON_STARTUP\) \}/.test(start) &&
    /repeat\(2\)[\s\S]*?Thread\.sleep\(PENDING_STOP_RETRY_MS\)[\s\S]*?res\["failed"\][\s\S]*?remove\(KEY_STOP_PENDING\)/.test(pending));
  ok('a stop whose pause the engine refused with the engine up leaves stop_pending, and Resume all tries the held start again',
    /val paused = pauseAll\(\)[\s\S]{0,400}paused\["failed"\][\s\S]{0,200}putBoolean\(KEY_STOP_PENDING, true\)/.test(exit) &&
    /retryHeldStart\(\)/.test(fnBody(host, 'fun resumeAll(')) &&
    /if \(startupHeldForStop\) scope\.launch \{ retryHeldStart\(\) \}/.test(fnBody(host, 'fun onForeground(')));
  const pauseAllSrc = fnBody(host, 'fun pauseAll(byYou: Boolean = true): Map');
  ok('Pause all counts a refused pause as failed, but not a Not started row it paused (a stop left for the next start would never end)',
    /if \(!isOk\(call \{ NativeCore\.nativePause\(id\) \}\)\) \{\s*failed\+\+\s*\} else if \(!NotStarted\.waits\(marks, key, t\)\)/.test(pauseAllSrc) &&
    /if \(!isOk\(call \{ NativeCore\.nativePauseDownload\(id\) \}\)\) \{\s*failed\+\+\s*\} else if \(waiting\) \{[\s\S]{0,600}?\} else if \(!NotStarted\.waits\(marks, key, d\)\)/.test(pauseAllSrc));
  ok('Pause all, Stop Maglev and the pause a stop left for the next start all mark every download waiting for its link (a refusal counts as failed; a wait it marks is not counted)',
    /val waiting = st == "needs_link"\s*\n\s*if \(st in setOf\("downloading", "queued", "resolving"\) \|\| heldByRule \|\| waiting\)/.test(pauseAllSrc) &&
    /failed\+\+\s*\} else if \(waiting\) \{[\s\S]{0,300}if \(d\["keeps_pause"\] != true && !NotStarted\.waits\(marks, key, d\)\) stopped\.add\(key\)\s*\} else if/.test(pauseAllSrc) &&
    !/if \(!byYou\)/.test(pauseAllSrc));
  ok('Resume all clears the mark of a download waiting for its link, and only what Pause all stopped from the notification',
    /\} else if \(keepsPause\(d\)\) \{[\s\S]{0,400}if \(only != null && DownloadNoticeModel\.keyOfDownload\(id\) !in only\) continue\s*\n\s*call \{ NativeCore\.nativeResumeDownload\(id\) \}/.test(fnBody(host, 'fun resumeAll(')) &&
    /private fun keepsPause\(d: Map<String, Any\?>\): Boolean = d\["state"\] == "needs_link" && d\["keeps_pause"\] == true/.test(host));
  const stopTap = fnBody(host, 'fun shutdownFromNotification(');
  const resumeTap = fnBody(host, 'fun resumeAllFromNotification(');
  ok('a second Stop Maglev tap, while the stop runs or once stopped, does nothing; one while Resume all starts the engine is a new stop',
    /if \(!stopping\.compareAndSet\(false, true\)\) return/.test(stopTap) &&
    /finally \{\s*if \(userStop\) stopping\.set\(false\)/.test(exit) &&
    resumeTap.indexOf('putBoolean(KEY_USER_SHUTDOWN, false)') > 0 && resumeTap.indexOf('putBoolean(KEY_USER_SHUTDOWN, false)') < resumeTap.indexOf('scope.launch') &&
    /synchronized\(lifecycleLock\) \{\s*if \(shutdownEpoch\.get\(\) != epoch\)/.test(resumeTap));
  const drain = fnBody(host, 'fun drainFeedAdds(');
  ok('only Stop Maglev holds feed matches (also while it runs with the engine up, judged again for each add under the gate the stop passes), and they keep their Tap to download notice',
    /StopPolicy\.holdsFeedMatches\(initialized,/.test(drain) && /Notifications\.notifyFeedMatches\(c, FeedStore\.pending\(c\)\)/.test(drain) &&
    /synchronized\(feedAddGate\) \{\s*\/\/[\s\S]*?StopPolicy\.holdsFeedMatches\(initialized, stopping\.get\(\)/.test(drain) &&
    !/RestartPolicy\.decide/.test(drain));
  const videoWorkSrc = fs.readFileSync(path.join(dir, 'videosites/VideoWork.kt'), 'utf8');
  const queueSrc = fs.readFileSync(path.join(dir, 'videosites/PlaylistQueue.kt'), 'utf8');
  const jobsSrc = fs.readFileSync(path.join(dir, 'videosites/VideoJobs.kt'), 'utf8');
  const moduleSrc = fs.readFileSync(path.join(dir, 'MaglevEngineModule.kt'), 'utf8');
  ok('Stop Maglev holds the playlist queues and video jobs it finds until each is resumed on its row or Resume all; an add already on its way is held at the add, under the lock the stop takes before its pause',
    /holdVideoWork\(it\) \}[\s\S]*?pauseAll\(\)/.test(exit) &&
    /fun holdVideoWork\(c: Context\) \{\s*synchronized\(com\.maglev\.engine\.videosites\.VideoWork\.lock\)/.test(host) &&
    /if \(!stopping\.get\(\)\) return false/.test(fnBody(host, 'fun videoAddHeld(')) &&
    /internal val addLock: Any get\(\) = VideoWork\.lock/.test(queueSrc) &&
    /lock = addLock,[\s\S]{0,400}isHeld = \{ EngineHost\.videoAddHeld\(c, it\) \}/.test(fnBody(queueSrc, 'private fun commit(')) &&
    /if \(isHeld\(qid\)\) return@synchronized null\s*val res = add\(fresh\)/.test(fnBody(queueSrc, 'internal fun commitWithStore(')) &&
    /if \(EngineHost\.videoAddHeld\(c, qid\)\) return/.test(fnBody(queueSrc, 'private fun addPhoto(')) &&
    /if \(EngineHost\.videoAddHeld\(c, id\)\) return false[\s\S]*?AudioAdd\.add/.test(fnBody(jobsSrc, 'private fun add(c: Context, id: String)')) &&
    /!EngineHost\.videoHeld\(c, it\.optString\("id"\)\)/.test(fnBody(queueSrc, 'fun nextRunning(')) &&
    /it\.optString\("id"\) !in held/.test(fnBody(jobsSrc, 'fun resume(c: Context)')) &&
    /PlaylistQueue\.kick\(c\.applicationContext\)/.test(fnBody(videoWorkSrc, 'fun resume(c: Context)')) &&
    /releaseVideoHold\(it\)/.test(fnBody(host, 'fun resumeAll(')) &&
    /AsyncFunction\("videoWorkResume"\) \{ id: String\?, promise: Promise ->\s*videoWork\(promise\) \{ com\.maglev\.engine\.videosites\.VideoWork\.resumeHeld\(it, id\) \}/.test(moduleSrc));
  ok('a playlist queue written while Stop Maglev runs, or for a job it held (a post\'s photos), is held in the lock that writes it (hold first, so a kill leaves an id the next engine start drops), and an item that ends leaves the held set',
    /synchronized\(addLock\) \{\s*val held = EngineHost\.holdNewVideo\(c, id, parentJob\)\s*VideoWork\.save\(c, q, sync = true\)\s*checkpoint\.markSynced\(\)\s*held\s*\}/.test(fnBody(queueSrc, 'fun start(c: Context, spec')) &&
    /catch \(t: Throwable\) \{\s*EngineHost\.unholdVideo\(c, id\)/.test(fnBody(queueSrc, 'fun start(c: Context, spec')) &&
    /dropStaleVideoHolds\(c\)\s*com\.maglev\.engine\.videosites\.VideoWork\.resume\(c\)/.test(fnBody(host, 'private fun startEngine(')) &&
    /held\.filterTo\(HashSet\(\)\) \{ com\.maglev\.engine\.videosites\.VideoWork\.exists\(c, it\) \}/.test(fnBody(host, 'private fun dropStaleVideoHolds(')) &&
    /if \(held\) return mapOf\("ok" to true, "id" to id\)\s*\/\/[^\n]*\n\s*BackgroundStart\.start/.test(fnBody(queueSrc, 'fun start(c: Context, spec')) &&
    /if \(!stopping\.get\(\) && \(parent == null \|\| parent !in held\)\) return false/.test(fnBody(host, 'fun holdNewVideo(')) &&
    /PlaylistQueue\.start\(c, spec, parentJob = id\)/.test(fnBody(jobsSrc, 'private fun addPhotos(')) &&
    /EngineHost\.unholdVideo\(c, id\)/.test(fnBody(videoWorkSrc, 'fun delete(c: Context, id: String)')) &&
    /q\.put\("state", "stopped"\)\s*VideoWork\.save\(c, q, sync = true\)[\s\S]{0,200}EngineHost\.unholdVideo\(c, id\)/.test(fnBody(queueSrc, 'fun stop(c: Context, id: String)')));
  const startQueuedSrc = fnBody(host, 'fun startQueued(');
  ok('Start all ends at its next row once Stop Maglev is tapped (stopping) or a Pause all counted, with no lock (the stop runs behind it on maglev-control); the pause a stop left for the next start is not counted as a Pause all, the stop is',
    /if \(stopping\.get\(\) \|\| pauseAlls\.get\(\) != pauseAllsBefore\) \{\s*stopped = true\s*break/.test(startQueuedSrc) &&
    /val res = if \(torrent\) resumeTorrent\(id\) else resumeDownload\(id\)/.test(startQueuedSrc) && !startQueuedSrc.includes('lifecycleLock') &&
    /private fun shutdownAndExit\(userStop: Boolean = false\) \{\s*scope\.launch/.test(host) &&
    /if \(byYou\) pauseAlls\.incrementAndGet\(\)/.test(pauseAllSrc) &&
    /val res = pauseAll\(byYou = false\)/.test(pending) &&
    /pauseAllRequested\(\)\s*c\?\.let \{\s*prefs\(it\)\.edit\(\)\.putBoolean\(KEY_STOP_PENDING, true\)\.putBoolean\(KEY_USER_PAUSED_ALL, true\)/.test(exit));
  ok('tapping Tap to download starts Maglev again after Stop Maglev',
    /serviceStart\(context, MaglevTorrentService\.ACTION_DRAIN_FEED_ADDS, 11, byUser = true\)/.test(notif) &&
    /drainFeedAdds\(byUser = intent\.getBooleanExtra\(EXTRA_BY_USER, false\)\)/.test(svcSrc) &&
    /if \(byUser && saved\.getBoolean\(KEY_USER_SHUTDOWN, false\)\) saved\.edit\(\)\.putBoolean\(KEY_USER_SHUTDOWN, false\)/.test(drain));
  const fg = fnBody(host, 'fun onForeground(');
  ok('opening Maglev clears Stop Maglev and adds the feed matches that waited',
    /putBoolean\(KEY_USER_SHUTDOWN, false\)/.test(fg) && /FeedStore\.pending\(c\)\.isNotEmpty\(\)\) drainFeedAdds\(\)/.test(fg));
  ok('ongoing(): Pause all only when something runs', /val pauseAll = s\.busy > 0/.test(model) && /if \(n\.pauseAll\) b\.addAction\(0, DownloadNoticeText\.PAUSE_ALL/.test(ongoing));
  ok('ongoing(): Resume all only when Pause all stopped something', /val resumeAll = s\.pausedByAll > 0/.test(model) && /if \(n\.resumeAll\) b\.addAction\(0, DownloadNoticeText\.RESUME_ALL/.test(ongoing));
  const batch = fnBody(notif, 'fun batchDone(');
  ok('the batch-done notice is a CH_COMPLETED notice: no Pause/Resume/Stop Maglev', batch.includes('CH_COMPLETED') && !/Pause all|Resume all|Shut down|STOP_MAGLEV/.test(batch));
  ok('the foreground service always starts with the actionful ongoing() notification',
    fs.readFileSync(path.join(dir, 'service/MaglevTorrentService.kt'), 'utf8').includes('Notifications.ongoing(this, EngineHost.foregroundNotice())'));
  ok('the poster skips a post only when the whole content key is the same, so the buttons change with the state',
    /val pauseAll: Boolean,\s*val resumeAll: Boolean/.test(model) && /val contentKey: String get\(\) = toString\(\)/.test(model) && /Request\(notice\.contentKey, notice\.grouped\)/.test(poster));
}

// Tile and plain notification taps open maglev://from/... so the launch is not "plain" (no new-feature dialog).
{
  const fs = require('fs');
  const path = require('path');
  const dir = path.join(__dirname, '../modules/maglev-engine/android/src/main/java/com/maglev/engine/service');
  const tile = fs.readFileSync(path.join(dir, 'MaglevTileService.kt'), 'utf8');
  const notif = fs.readFileSync(path.join(dir, 'Notifications.kt'), 'utf8');
  const ok = (n, c) => { if (!c) { console.error(`  FAIL ${n}`); process.exitCode = 1; } else console.log(`  ok   ${n}`); };
  const open = tile.slice(tile.indexOf('private fun openApp()'));
  // The tap reaches the app through the one-shot store (the card puts the route there and starts the app plainly), so
  // the route is the card intent's allowlisted extra rather than the app's own VIEW intent.
  ok('tile opens maglev://from/tile through the one-shot store', /ShareHandoff\.routeIntent\(this, "maglev:\/\/from\/tile"\)/.test(open));
  ok('tile keeps the API 34 PendingIntent branch', /SDK_INT >= 34[\s\S]*startActivityAndCollapse\(PendingIntent\.getActivity\(/.test(open) && /startActivityAndCollapse\(launch\)/.test(open));
  ok('tile no longer uses the launcher intent', !tile.includes('getLaunchIntentForPackage'));
  ok('no-route notification tap opens maglev://from/notification through the one-shot store', /else -> "maglev:\/\/from\/notification"/.test(notif) && /ShareHandoff\.routeIntent\(context, link\)/.test(notif) && !notif.includes('getLaunchIntentForPackage'));
  const nat = fs.readFileSync(path.join(__dirname, '../app/+native-intent.tsx'), 'utf8');
  ok('JS maps both hosts to "/"', /from\\\/\(tile\|notification\)/.test(nat));
}

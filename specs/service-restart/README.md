# Background service and restart

Maglev keeps downloads running in a foreground service (`MaglevTorrentService`) after you leave the app. Android can kill the process in the background and restart the service later (`START_STICKY`), or a schedule alarm can wake it up, while you tap **Pause all** or **Stop Maglev** on the notification.

The model checks that **Pause all** holds every transfer until **Resume all**, including ones a rule (Wi-Fi only, battery, metered seeding, ...) or the schedule had already paused, and that a headless restart never brings back transfers you stopped, never starts the engine after **Pause all** and process death, never keeps the foreground service running while the schedule holds transfers, never leaves a foreground notification up with no engine behind it, never leaves a torrent marked "SD card isn't there" after the card is back, and that **Stop Maglev** never starts the engine to stop it, leaves nothing running until you start something (playlist queues and video jobs included, also an add one of them had on its way, also when its own pause or the pause it left for the next start fails, and when a feed check or a **Resume all** races it), and keeps a feed check from starting the engine until you start Maglev again.

Check it:

```bash
node scripts/check-models.js specs/service-restart
```

## States

The chart shows the design that passes (`ServiceRestart.cfg`).

```mermaid
stateDiagram-v2
  state "App open, idle" as Idle
  state "Downloading (service up)" as Running
  state "Paused by a rule (service up)" as RulePaused
  state "SD card gone (service up)" as SdGone
  state "Paused from notification (hold)" as PausedHold
  state "Held by schedule (service down)" as SchedHeld
  state "Shut down by user" as ShutDown
  state "Process killed by Android" as Dead
  state "Headless restart check" as Checking

  [*] --> Idle
  Idle --> Running: you add a transfer
  Running --> Idle: all transfers finish
  Running --> PausedHold: you tap Pause all
  Running --> RulePaused: a rule pauses transfers
  RulePaused --> Running: the rule clears
  RulePaused --> PausedHold: you tap Pause all (the rule's transfers are held too)
  PausedHold --> Running: you tap Resume all
  PausedHold --> RulePaused: you tap Resume all while the SD card is gone or the disk is full
  Running --> SdGone: you remove the SD card (the service's receiver tags the torrent)
  SdGone --> Running: the card is back (receiver, or the next poll's mount check)
  SdGone --> PausedHold: you tap Pause all (the tag stays, the poll still checks the mount)
  PausedHold --> Idle: you open Maglev
  Running --> SchedHeld: schedule pauses transfers
  SchedHeld --> Checking: schedule window opens
  Running --> ShutDown: you tap Stop Maglev
  PausedHold --> ShutDown: you tap Stop Maglev
  Dead --> ShutDown: you tap Stop Maglev (saved; the next start pauses first)
  ShutDown --> Running: you tap a feed match's Tap to download
  ShutDown --> Idle: you open Maglev
  Running --> Dead: Android kills process
  PausedHold --> Dead: Android kills process
  SchedHeld --> Dead: Android kills process
  ShutDown --> Dead: Android kills process
  Dead --> Checking: Android sticky-restarts service
  Dead --> Idle: you open Maglev
  Checking --> Running: wanted and no stop flag
  Checking --> ShutDown: user_shutdown or stale epoch
  Checking --> Dead: user_paused_all or scheduleHeld (service stops)
```

## Rules

Each rule is an invariant in `ServiceRestart.tla`. TLC checks it in every state it can reach.

| Rule | In plain words |
|---|---|
| `ShutdownStaysStopped` | After you tap **Stop Maglev**, nothing starts headlessly until you start Maglev again: open it, tap a feed match's **Tap to download**, or start work. Opening Maglev clears `user_shutdown`; `user_paused_all` and `service_wanted`, which the stop also set, still keep a headless restart down. |
| `StopStaysStopped` | After **Stop Maglev** the engine stays stopped until you open Maglev, tap a feed match's notice, or tap **Resume all**. A feed check on its own never starts it: its matches wait with their notice. |
| `StopHoldsEverything` | After **Stop Maglev** nothing runs until you start something yourself (add or resume work, **Resume all**, start video work, or a feed match added once Maglev is started again), also when the tap found no engine and the pause had to wait for the next start, when that pause failed, and when a feed check or a **Resume all** races the stop. Playlist queues and video jobs wait too (`video_held_ids`): they are not transfers **Pause all** can pause, and an add one of them had on its way when you tapped is held at the add. A transfer whose pause the engine refused runs only until the stop's shutdown, just after, and the next start pauses it first. |
| `StopPendingOnlyWhileStopped` | A pause that **Stop Maglev** left for the next start (`stop_pending`) waits only while the engine is stopped, or while the engine keeps Rust's startup hold because that pause failed: every start runs it first, and the stop itself never starts the engine. A stop whose own pause the engine refused saves it too, between that pause and its shutdown. |
| `HeldOnlyWhileLive` | A queue or job stays in `video_held_ids` only while it has work left. One you stop, cancel, undo or take back leaves the set in the same lock as the change, so the set never names a finished item and the service's busy check can use its cached answer again. |
| `StartAllEndsOnlyForYou` | A **Start all** ends early only for a **Pause all** or a **Stop Maglev** tapped after it, never for the pause Maglev runs by itself at the next start after a stop that found no engine (or when it tries that pause again). |
| `HoldOnlyWhileOwed` | The engine keeps Rust's startup hold only while the pause **Stop Maglev** left is still owed: it lifts once that pause works (tried twice at the start, 300 ms apart, and again when you open Maglev or tap **Resume all**). |
| `PauseAllHoldsEverything` | After you tap **Pause all**, nothing runs until you tap **Resume all** or add work. A transfer that a rule or the schedule had paused before does not start when that rule clears or the schedule window opens. |
| `PausedAllStaysStopped` | After you tap **Pause all**, once the notification hold is gone (for example after Android kills the process), `service_wanted` stays false, the service stays stopped, and a headless restart never starts the engine. Transfers a rule or the schedule had paused do not lift this. |
| `ResumeAllKeepsHandPauses` | **Resume all** on the notification or the tile starts only what **Pause all** stopped. A transfer you paused by hand stays paused. |
| `StorageReturnNoticed` | A poll that runs with the SD card in never leaves a torrent marked "SD card isn't there". Resume refuses such a torrent and its banner only offers Move, so it would be stuck. |
| `ScheduleHoldStopsService` | While the schedule holds transfers (and no active, rule-paused or notification-held work keeps the service up), the foreground service does not stay running. |
| `NoOrphanService` | Once any pending headless check has finished, the foreground service never stays up without a running engine. |
| `MemoryDiesWithProcess` | In-memory flags and queued coroutines are cleared whenever Android kills the process. |
| `TypeOK` | Every variable holds the kind of value its comment promises. |

## Designs tried

Each design is a `.cfg` that sets `DESIGN`. The rejected ones stay, with the rule they break, so `check-models.js` keeps proving why they were rejected.

| Design | What it did | Result |
|---|---|---|
| `ServiceRestart.cfg` | `lifecycleLock` + `shutdownEpoch` guard queued headless starts, `RestartPolicy.decide` honours `user_shutdown` / `user_paused_all` / `scheduleHeld`, `holdForPaused` keeps the notification visible without setting `service_wanted` or clearing `user_paused_all`, and **Pause all** marks rule-paused and schedule-paused torrents as paused by the user. Pause all also pauses a finished torrent parked without a seed slot, and the poll re-checks the mount of any torrent tagged `storage_unavailable`. | All rules hold in all 5,119,220 reachable states. |
| `SkipRulePaused.cfg` | **Pause all** paused only downloading, seeding, queued and starting torrents, and left rule-paused and schedule-paused ones under their rule tag. | `PauseAllHoldsEverything` breaks in 5 steps: you add a transfer, a rule pauses it, you add another, you tap Pause all, and the rule clears, so the first transfer runs again. While it waits, the poll also counts it as work, sets `service_wanted` and clears `user_paused_all`, so a sticky restart would pass `RestartPolicy`. |
| `SkipParked.cfg` | **Pause all** left out COMPLETED torrents, so a finished torrent parked for want of a seed slot (no tag) stayed parked. | `PauseAllHoldsEverything` breaks in 4 steps: you add a transfer, it finishes while every seed slot is taken and is parked, you tap Pause all, and the planner gives a freed seed slot to the parked torrent, which seeds. It counts as busy work, so the poll also sets `service_wanted` and clears `user_paused_all`. |
| `NoMountRecheck.cfg` | Only the media receiver cleared `storage_unavailable`, and `resumeAll` always handed a storage-tagged torrent back to its tag. The receiver is registered only while the service runs. | `StorageReturnNoticed` breaks in 6 steps: you add a transfer on the SD card, remove the card (the receiver tags it), tap Stop Maglev (the receiver goes with the service), put the card back (no one hears it), open Maglev, and the poll leaves the tag. Without Shut down and process death TLC finds the same gap in 7 steps through Pause all: the torrent becomes paused by you, the service stops once the hold is gone, and the card comes back unheard. |
| `HoldClearsPaused.cfg` | `driveService` included `holdForPaused && pausedByUser > 0` in `setWanted(true)`, which cleared `user_paused_all` right after notification **Pause all**. | `PausedAllStaysStopped` breaks in 5 steps: you add a transfer, tap Pause all on the notification, the next poll sets `service_wanted = true` and clears `user_paused_all`, you go home, and Android kills the process with `service_wanted` still true (so a sticky restart would spin the engine back up headlessly). |
| `NoEpochGuard.cfg` | A `headlessStart` queued before **Stop Maglev** runs without checking `shutdownEpoch`. | `ShutdownStaysStopped` breaks in 6 steps: the schedule pauses and re-opens (queuing `headlessStart`), you tap Stop Maglev (its pause, then its shutdown), and the stale coroutine starts the engine anyway. |
| `ResumeHandPaused.cfg` | **Resume all** started every transfer paused by you, including one you had paused by hand. | `ResumeAllKeepsHandPauses` breaks in 6 steps: you add a transfer, pause it by hand, add another, tap Pause all, then Resume all (the tap, then its run), and the one you paused yourself starts too. |
| `DrainIgnoresStopping.cfg` | A feed check held its matches after **Stop Maglev** only while no engine ran (`!engineRunning && (stopping \|\| userShutdown)`). | `StopHoldsEverything` breaks in 2 steps: you tap Stop Maglev, and between its pause and its shutdown a feed check adds a match, which is saved as running and starts on the next open. The fix holds matches while `stopping`, and judges the hold again for each add under `feedAddGate`, which the stop passes before it pauses. |
| `LiftHoldOnFailedPause.cfg` | When the pause a stop left failed at the next start, `startEngine` lifted the startup hold anyway and kept `stop_pending` for later. | `StopPendingOnlyWhileStopped` breaks in 3 steps: you tap Stop Maglev and the engine refuses its pause (saved for the next start), it shuts down, you open Maglev and the pause fails again: what was saved as running starts. The fix tries twice, keeps the hold while it fails, and tries again when you open Maglev or tap Resume all. |
| `ResumeKeepsShutdown.cfg` | **Resume all** from the notification or the tile left `user_shutdown` for the poll to clear, and a Stop Maglev tap read it before the lock. | `StopHoldsEverything` breaks in 6 steps: you tap Stop Maglev and the engine can't list what to pause (saved for the next start), you start a video while it stops, it shuts down, you tap Resume all on the tile, then Stop Maglev while Resume all starts the engine: the stop reads `user_shutdown`, takes Maglev for already stopped and does nothing, and opening Maglev runs the video. The fix clears `user_shutdown` at the Resume all tap and decides the stop under `lifecycleLock`; a Resume all that finds a new `shutdownEpoch` does nothing. |
| `VideoIgnoresStop.cfg` | **Stop Maglev** paused transfers only; playlist queues and video jobs on disk carried on at the next start (`VideoWork.resume`). | `StopHoldsEverything` breaks in 2 steps: you start a playlist queue and tap Stop Maglev, and the queue still counts as running work. The fix saves the ids of every queue and job with work left (`video_held_ids`); the runners, `networkBack` and `videoBusy` skip them, an add already on its way is held at the add, and Resume on the item's row (that one only) or **Resume all** (every one) releases them. |
| `HandOffUnheld.cfg` | A job whose post has photos checked its hold, then handed the photos to a new playlist queue in a later `VideoWork.lock` section, and that queue was written unheld. | `StopHoldsEverything` breaks in 5 steps: you start a video job, it reads, passes its check at the add and hands its photos on, you tap Stop Maglev (which holds the job), and the new queue is written unheld, so its runner downloads the photos after the stop. The fix holds the new queue in the lock that writes it when a stop runs or the job it came from is held (`EngineHost.holdNewVideo`). |
| `HeldOutlivesItem.cfg` | An id stayed in `video_held_ids` after its queue was stopped or its job cancelled or taken back. | `HeldOnlyWhileLive` breaks in 3 steps: you tap Stop Maglev, start a playlist queue while it stops (held, as its add would be), and stop the queue on its row. The set is never empty again, so `VideoWork.busy` reads every file under the lock on each poll. The fix drops the id in `VideoWork.delete` and `PlaylistQueue.stop`. |
| `PendingPauseCounts.cfg` | The pause a stop left for the next start (`runPendingStop`, from `startEngine` or `retryHeldStart`) counted as a Pause all in `pauseAlls`. | `StartAllEndsOnlyForYou` breaks in 6 steps: you add a transfer and pause it by hand, tap Stop Maglev and its pause is refused (saved for the next start), tap Start all while it stops, it shuts down, and you open Maglev: the start's pause of what the stop left ends the Start all at its next row, saying nothing. A Start all tapped just after Resume all while the startup hold is kept ends the same way (`retryHeldStart`). The fix runs that pause with `pauseAll(byYou = false)`, and counts a stop that found no engine at the tap instead. |
| `NoIntentFlags.cfg` | `headlessStart` restarts whenever saved transfers exist, ignoring `user_shutdown`, `user_paused_all` and `scheduleHeld`. | `ScheduleHoldStopsService` breaks in 5 steps: the schedule pauses, re-opens, pauses again before the queued `headlessStart` runs, and the restart ignores `scheduleHeld` and keeps the foreground service running. |

## Actions and the code they stand for

| Action | Code |
|---|---|
| `YouAddSdWork`, `CardRemoved`, `CardReturns` | `addTorrent` to a folder on the SD card; `StorageHealthDriver.kt` media receiver (`onMedia`, `StorageHealth.unmountTargets` / `mountTargets`), registered in `MaglevTorrentService.onCreate` and dropped in `onDestroy`. |
| `SeedGetsParked`, `ParkedTakesSlot` | Rust `scheduler.rs` `plan` queue loop: `Park` for a finished torrent with no seed slot, `Resume` when a slot frees. |
| `YouAddWork`, `WorkFinishes` | `EngineHost.kt` `addTorrent` / `pollLocked` (`summarize` + `driveService`). |
| `RulePausesWork`, `RuleClearsWork` | `EngineHost.kt` `evaluateGovernance` (transfers paused by Wi-Fi / VPN / battery / offline still count as real work in `driveService`). |
| `YouOpenApp` | `EngineHost.kt` `init` + `onForeground` (starts the engine, clears `holdForPaused` and `user_shutdown`, and drains waiting feed matches). `startEngine` runs a pending stop's `pauseAll` (`runPendingStop`, twice at most, 300 ms apart) before it lifts the startup hold, and keeps the hold (`startupHeldForStop`) while it fails; `onForeground` and `resumeAll` try it again (`retryHeldStart`). In the model the pause works or fails (`PendingPauseWorks`, `PendingPauseFails`). |
| `YouPauseAllFromNotification` | `MaglevTorrentService.kt` `ACTION_PAUSE_ALL` / `MaglevTileService.kt` → `EngineHost.kt` `pauseAllFromNotification` → `engineReadyForAction` + `pauseAll` (starts engine if dead, sets `user_paused_all`, clears `service_wanted`, pauses active torrents and the ones `heldByRule` and `parkedSeed` pick as paused by the user, sets `holdForPaused = true`). The in-app **Pause all** calls the same `pauseAll`. `pauseAll` (also Stop Maglev's, and the pause a stop left for the next start) marks every link download waiting for its link too, so the link the app reads from its page leaves it paused, and `resumeAll` clears that mark; this model has no such downloads, `specs/link-downloads` (`YouPauseAll`, `YouResumeWaiting`) and `specs/add-to-queue` check them. |
| `YouTapResumeAll`, `RunResumeAll` | `MaglevTorrentService.kt` `ACTION_RESUME_ALL` / `MaglevTileService.kt` → `EngineHost.kt` `resumeAllFromNotification`: the tap clears `user_shutdown` and reads `shutdownEpoch`; then, under `lifecycleLock` and only with the same epoch, `engineReadyForAction` + `resumeAll(onlyPausedByAll = true)` (starts engine if dead, clears `holdForPaused`; `resumeAll` first tries a held start again with `retryHeldStart`, which the model folds into the run, and releases every held queue and job). `pauseAll` saves the keys it stopped in `paused_by_all`; this Resume all starts only those (everything you paused when none of them is still paused). In the model `hasUserPaused` is Pause all's set and `hasHandPaused` the rest. A rule that still blocks pauses the released torrents again on Rust's next tick; the model leaves that step to `RulePausesWork`. A torrent whose SD card is still gone or whose disk is still full is handed back to its storage tag by `nativeReleaseToHealth` instead of resumed, so in the model Resume all can also leave rule-paused work. One whose card is back (`folderMounted`) or whose disk has room again is resumed. |
| `PollAndDriveService` | `EngineHost.kt` `driveService` + `setWanted`, and `StorageHealthDriver.onTelemetry` → `recheckMounts` (clears `storage_unavailable` where `folderMounted`, at most every 10 s, first poll after the service starts). |
| `SchedulePauses` | `EngineHost.kt` `driveService` (`SCHEDULE_STOP_DELAY_MS` → `ScheduleManager.setHeld(c, true)` + `stopService`). |
| `ScheduleWindowOpens` | `ScheduleReceiver.kt` → `MaglevTorrentService.kt` `ACTION_SCHEDULE_RESUME` → `EngineHost.kt` `scheduleResume`. |
| `YouStopTap`, `StopShutdown` | The notification's Stop Maglev and the Settings row, one path: `MaglevTorrentService.kt` `ACTION_SHUTDOWN` (handled before `enterForeground`) → `EngineHost.kt` `shutdownFromNotification` (a tap while `stopping` does nothing) → `shutdownAndExit`: passes `feedAddGate`, then under `lifecycleLock` `StopPolicy.onStopTap` (`RestartPolicy.kt`) decides: `pauseAll` when the engine runs (a refused pause, or a list that failed, saves `stop_pending` too), else `stop_pending` and `user_paused_all` saved, and either way `holdVideoWork` saves every live queue and job in `video_held_ids` under `VideoWork.lock`, before the pause; nothing once Maglev is already stopped; then `shutdownEngineLocked` + `finishAppTasks` (increments `shutdownEpoch`, sets `user_shutdown`). The tap only sets `stopping`; the decision, the pause and the shutdown are one task on `maglev-control` (`scope.launch`), the thread a Start all runs on. That thread is the unit that makes the tap and the pause one step here: a Start all row between its check and its start is the same kind of task, so the stop waits for it and its pause covers the row (`startAll /= "resuming"`). A Start all between rows sees `stopping` at its next row and ends; the model ends it at the stop's step (`PauseAllCounted`), which reaches the same states. The stop counts `pauseAlls` too (its `pauseAll`, or `pauseAllRequested` when it found no engine). The code holds `lifecycleLock` from the decision to the shutdown; the model splits them because a feed drain, a poll or an add in the app takes no such lock and can land in between. |
| `FeedDrain` | `FeedWorker.kt` → `MaglevTorrentService.kt` `ACTION_DRAIN_FEED_ADDS` (`EXTRA_BY_USER` from the "Tap to download" notice) → `EngineHost.kt` `drainFeedAdds` (`StopPolicy.holdsFeedMatches`, judged first and again for each add under `feedAddGate`; held matches get `Notifications.notifyFeedMatches`). |
| `YouStartVideo`, `VideoFinishes` | `PlaylistQueue.start` / `VideoJobs.create` / Try again: a new job is never in `video_held_ids`, and a new queue is only while a stop runs (`EngineHost.holdNewVideo`, in the lock that writes it; a held queue doesn't start the service or its runner); a retry or Undo of a held item takes it out (`EngineHost.unholdVideo`). The queue runner (`nextRunning`, `wakeWaiting`), `VideoJobs.resume` and `VideoJobs.run` skip held items, and `videoBusy` leaves them out of the service and restart counts. |
| `VideoStartsAdd`, `VideoAddLands` | The runner passes its hold check and reads (`PlaylistQueue.loop` → `runEntry`, `VideoJobs.run` → `read`); the add runs under `VideoWork.lock` after `EngineHost.videoAddHeld` (`PlaylistQueue.commit` / `addPhoto`, `VideoJobs.add`). A stop that runs adds the item to `video_held_ids` there; the item stays at `adding` and is looked up, then added, when it is resumed. |
| `VideoHandOffSaves` | `VideoJobs.add` → `addPhotos` → `PlaylistQueue.start(c, spec, parentJob = id)`: the job's check is its own `VideoWork.lock` section; the queue is written, and held when a stop runs or the job is held (`EngineHost.holdNewVideo`), in a later one; then the job file goes. A job taken back meanwhile takes its queue back (`PlaylistQueue.takeBack`). |
| `YouEndVideo` | Stop on a queue's row (`PlaylistQueue.stop`), Cancel or Undo on a job (`VideoJobs.cancel`), Undo on a post's photo queue (`PlaylistQueue.takeBack`): the id leaves `video_held_ids` (`EngineHost.unholdVideo`) under the same `VideoWork.lock`, in `PlaylistQueue.stop` and in `VideoWork.delete`. |
| `YouTapStartAll`, `StartAllRowChecks`, `StartAllRowLands` | **Start all** in Transfers → `EngineHost.startQueued` on `maglev-control` (one row here; the rows you paused by hand stand for the Not started ones). Each row is judged and started in one `maglev-control` task: it ends with `stopped: true` when `stopping` is set or `pauseAlls` changed since the tap, else `resumeTorrent` / `resumeDownload`. The model splits the judging and the start and keeps only the stop's run out between them, which allows more than the code. The pause a stop left for the next start (`runPendingStop`) runs `pauseAll(byYou = false)` and isn't counted (`PendingPauseCounted`). |
| `YouResumeVideoRow` | Resume on a held row in Transfers (`WorkRows.tsx`) → `videoWorkResume(id)` → `VideoWork.resumeHeld` → `EngineHost.releaseVideoHold(c, id)`: that item only. |
| `RunQueuedHeadless` | `EngineHost.kt` `headlessStartLocked` + `RestartPolicy.kt` `RestartPolicy.decide`. |
| `YouPauseOne`, `YouResumeOne` | The in-app Pause and Resume on one transfer (`MaglevEngineModule.kt` `pause` / `EngineHost.resumeTorrent`, `pauseDownload` / `resumeDownload`). A resume by hand takes the key out of `paused_by_all` (`forgetPausedByAll`). |
| `YouGoHome`, `AndroidKillsProcess`, `AndroidStickyRestart` | Android does these (`START_STICKY` null-intent restart in `MaglevTorrentService.onStartCommand`). |

## What the model leaves out

- **Boot and package-replaced receivers (`BootReceiver.kt`, `RestartEntryPolicy.plan`):** they feed the same `RestartPolicy.decide` flags and `ACTION_RESTART` → `headlessStart(countKill = false)`. The Android 15 `dataSync` boot restriction only decides whether to post a "Tap to continue" reminder instead of calling `startForegroundService`.
- **Android 15 `dataSync` 6-hour timeout (`onTimeout` / `KEY_FGS_TIMEOUT`):** stops the service unconditionally until the user opens the app.
- **Per-transfer counts:** the model tracks whether any active, rule-paused, user-paused, or schedule-paused transfer exists (`hasActive`, `hasRulePaused`, `hasUserPaused`, `hasSchedPaused`) rather than exact counts. One transfer of each kind exercises mixed states and every restart race.
- **Health tags that wait for you:** torrents with changed or missing files, or no peers, never resume by themselves, so **Pause all** leaves their tag alone. A seed-limit pause is left alone for the same reason. Storage tags (SD card gone, disk full) do clear by themselves, so **Pause all** holds those torrents too, and **Resume all** gives them back their storage tag.
- **A magnet waiting for its metadata:** a user pause shows it as PAUSED (Rust `pending_view`), so it is not busy work and Resume all finds it. The lookup goes on and the torrent is added paused, still paused by you. The model counts it in `hasUserPaused`.
- **Rows added with Add to queue:** they are paused and marked Not started, and **Resume all** never starts them (`NotStarted.waits`). They behave like `hasHandPaused` in the model: only a start by hand runs them.
- **Several SD torrents and a full disk:** one SD transfer (`sd`) covers the receiver gap. `storage_full` has its own 60 s free-space poll and is left to `hasRulePaused`.
- **Which feed matches wait:** the model adds one match per drain and leaves out the queue itself, the "Tap to download" notice, and adds that fail and stay queued.
- **Timers and throttles:** the 10 s schedule grace, 10 s service retry throttle, and 2 s notification throttle affect timing, not which states are reachable.

## On a phone

The `SkipRulePaused` path. The **Pause all** button only shows while something runs, so one torrent runs and one waits for a rule:

1. In Settings, set a schedule that pauses transfers now. Two torrents show as paused by your schedule.
2. Tap **Resume anyway** on one of them. It starts; the other stays paused by your schedule.
3. Tap **Pause all** (in the app header with speed totals on, or on the notification). Both torrents show as plain **Paused**.
4. Turn the schedule off and wait 10 seconds. With the fix, both stay paused.
5. Tap **Resume all**. Both start.
6. Repeat steps 1 to 3, then tap **Resume all** while the schedule still pauses. Both go back to paused by your schedule (the **Resume anyway** one lost its exemption when Pause all paused it).
7. On a phone with an SD card: download to the card and start a second torrent on internal storage. Unmount the card in Settings so the first shows the SD card is missing. Tap **Pause all**, mount the card again: it stays paused. Unmount it, tap **Resume all**: it shows the SD card is missing again (not paused by you), and starts by itself once the card is back.

The `SkipParked` path:

1. In Settings, set **Sharing at once** to 1. Have two finished torrents: one seeds, the other shows as done and not seeding.
2. Start a download so **Pause all** shows, then tap it.
3. Wait 10 seconds. With the fix, neither finished torrent seeds, and all show as paused by you.
4. Tap **Resume all**. One finished torrent seeds again; the other goes back to done.

The `NoMountRecheck` path (needs an SD card):

1. Start a download to the SD card and one to internal storage.
2. Unmount the card in Settings. The SD torrent shows the SD card is missing.
3. Tap **Pause all** in the app, then leave and reopen Maglev so the notification goes away.
4. Mount the card again and wait 10 seconds with Maglev open. The SD torrent shows as paused by you, not "SD card isn't there".
5. Tap **Resume all**. Both torrents start.

A magnet still looking for its info: add a magnet with few peers, tap **Pause all** while it looks. It shows as paused. **Resume all** sets it looking again.

The `HoldClearsPaused` path reproduces the bug fixed alongside this model:

1. Start a download and go home so the foreground notification is visible.
2. Tap **Pause all** on the notification (the notification stays up showing **Resume all** and **Stop Maglev**).
3. Wait 2 seconds for a telemetry poll, then run `adb shell am kill com.maglev`.
4. With the fix, `user_paused_all` stays `true` and `service_wanted` stays `false`, so Android's sticky restart stops the service immediately without starting the engine.

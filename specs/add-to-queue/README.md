# Add to queue

"Add to queue" adds a torrent or a link download paused, and the row sits under **Not started** in Transfers until you start it: with its own Resume, Try again, or **Start all** on the group. Resume all and Pause all leave it alone. Nothing else may start it, not a rule clearing, not free space coming back, not auto-retry, and not Android closing and restarting Maglev.

One add is two writes in two places. Rust saves the item paused (and, for a link download, `start_paused`, a hold its first link check must end on). Kotlin then marks it in `NotStarted` (SharedPreferences, written with `apply()`). The writes run on different threads, and Android can close Maglev between any two steps. The model checks every order of those steps against the rules below.

Check it:

```bash
node scripts/check-models.js specs/add-to-queue
```

## States

The chart shows the shipped design (`AddToQueue.cfg`, every fix in `AllFixes` on) for one link download. A torrent skips "Being checked": Rust adds it paused at once.

```mermaid
stateDiagram-v2
  state "Being checked" as Checking
  state "Not started" as NotStarted
  state "Paused by a rule or Storage full" as Held
  state "Couldn't download" as Error
  state "Paused (no mark)" as Paused
  [*] --> Checking: you tap Add to queue
  [*] --> NotStarted: you tap Add to queue while a rule stops transfers
  Checking --> NotStarted: the check ends (the hold pauses it)
  Checking --> NotStarted: a rule or a full phone stops the check (paused by you, not by the rule)
  Checking --> Error: the server doesn't answer
  Error --> Checking: auto-retry or Try again (the hold stays, also across a restart)
  NotStarted --> Queued: Resume, Try again or Start all (the mark goes first)
  Queued --> Downloading: a slot is free
  Downloading --> Held: a rule, or no room
  Held --> Queued: the rule clears, or room comes back
  Downloading --> Paused: you pause it
  Paused --> Queued: Resume or Resume all
  NotStarted --> Paused: Android closes Maglev before the mark reaches the disk
  state "Waiting for its link" as NeedsLink
  NotStarted --> NeedsLink: Android closes Maglev and the signed link is lost
  NeedsLink --> NotStarted: the same link added with Add to queue (the mark stays)
  NeedsLink --> Queued: the same link added the normal way (the mark goes first)
```

## Rules

| Rule | In plain words |
|---|---|
| `NeverStartsByItself` | An item added with Add to queue never transfers before somebody taps something, mark or no mark. |
| `QueuedWaitsForYou` | Only its own Resume, Try again or Start all starts it. The one exception: Maglev closed before its mark reached the disk, so it is an ordinary paused item and Resume all may start it. |
| `ResumeAllSkipsMarked` | Resume all never starts an item that is marked and still waits. |
| `NotStartedIsTrue` | A row under Not started was added with Add to queue and has moved no bytes since. |
| `LostMarkStaysPaused` | An item whose mark was lost to a restart stays paused until you start it. |
| `PauseAllEndsStartAll` | Once you tap Pause all, anywhere, a Start all still working through its rows starts no more. |
| `RemovedRowNotStarted` | Start all starts no row you removed after tapping it, even one that is only hidden while Undo is open. |
| `PlainRelinkRuns` | A link added the normal way to a download that waited for its link starts it. It is never left paused with no Not started mark. |
| `QueuedRelinkStaysPaused` | A link added again with Add to queue never starts the download that waited for it, also when the same link makes it start over from 0. |
| `TypeOK` | Every variable holds the kind of value its comment promises. |

## Designs tried

`FIXES` switches twelve code changes on and off, so one `.tla` holds the shipped code and the design it should become. `AddToQueue.cfg`, `OneLink.cfg` and `OneTorrent.cfg` have all twelve. The `Open*.cfg` files each leave one out. They are the code before the change, kept so the failure stays checked: each file shows what goes wrong without that change.

| Design | What it did | Result |
|---|---|---|
| `AddToQueue.cfg` | All twelve fixes, one link download and one torrent, rules and free space fixed. | Every rule holds in all 1,183,612 reachable states. |
| `OneLink.cfg` | The same on one link download, with rules and free space coming and going. | Every rule holds (23,976 states). |
| `OneTorrent.cfg` | The same on one torrent. | Every rule holds (15,824 states). |
| `TorrentsToday.cfg` | The code as it is (no fixes), on one torrent. | `NeverStartsByItself` and `LostMarkStaysPaused` hold (1,558,208 states): a torrent has no link check to go wrong. |
| `ZeroBytes.cfg` | Rejected: no mark; a row paused by you with no bytes counts as Not started. | `NotStartedIsTrue` breaks in 3 steps: you add a link the normal way, Android closes Maglev during its check and the signed link is lost, and you add the link again with Add to queue; it shows under Not started. Pausing it during its check does the same in 4. |
| `StoragePause.cfg` | Rejected: a queued add's first check also checks the room and pauses for storage. | `NeverStartsByItself` breaks in 6 steps: the phone is full when the check ends, so it is held as Storage full; room comes back and it downloads by itself. |
| `ResumeAllTakesAll.cfg` | Rejected: Resume all starts everything paused by you. | `ResumeAllSkipsMarked` breaks in 4 steps. |
| `StartAllGoesOn.cfg` | Rejected: Start all works through its rows without looking for a Pause all. | `PauseAllEndsStartAll` breaks in 5 steps. |
| `RemovedRowStarts.cfg` | Rejected: Start all hands every row over without asking whether you removed it since you tapped it. | `RemovedRowNotStarted` breaks in 5 steps: you tap Start all, remove a row it has not reached, and it still starts it. |
| `NoAddsGuard.cfg` | Rejected: a poll settles the marks with a list it read before an add under the same id. | `QueuedWaitsForYou` breaks in 11 steps: a torrent you downloaded is removed and added again with Add to queue while a poll is out; the poll, holding the old list, drops the new mark, and Resume all starts it. |
| `DropMissingAtOnce.cfg` | Rejected: a poll drops the mark of any item its list doesn't show. | `QueuedWaitsForYou` breaks in 10 steps: Maglev restarts, a poll runs before the engine has loaded its torrents and drops the mark, and Resume all starts it. |
| `OpenFailedCheckRestart.cfg` | Fixed (`holdKept`): the code dropped the hold of a failed item on restart. | `NeverStartsByItself` breaks in 6 steps: the first check fails (server down), Android closes Maglev, auto-retry starts the engine again, and the new check finds no hold and downloads. |
| `OpenRuleDuringCheck.cfg` | Fixed (`holdBeatsRule`): a rule that stopped the first check paused it for the rule. | `NeverStartsByItself` breaks in 6 steps: Wi-Fi goes during the check (Wi-Fi only), the item is paused by the rule, Wi-Fi comes back and it downloads. The same for offline during the check, and for a retry held as Storage full. |
| `OpenHoldOffFirst.cfg` | Fixed (`pauseInOneLock`): the hold was taken away one lock before the pause that replaces it. | `LostMarkStaysPaused` breaks in 5 steps: the check ends and drops the hold in memory, another download's save writes that, Android closes Maglev before the pause is saved, and it comes back queued. Without a restart the same gap lets a check that ends during your Pause start it for a moment. |
| `OpenNotificationPauseAll.cfg` | Fixed (`pauseAllTold`): only the app's Pause all stopped a running Start all. | `PauseAllEndsStartAll` breaks in 5 steps: you tap Start all, then Pause all on the notification or the tile; Start all starts the next row. |
| `OpenResumeAllDuringAdd.cfg` | Fixed (`oneLock`): an add and Resume all didn't share a lock. | `QueuedWaitsForYou` breaks in 4 steps: Rust has added the torrent paused, Resume all reads the list and the marks before Kotlin marks it, and starts it. |
| `OpenClearedMarkLost.cfg` | Fixed (`clearFirst`): a start by hand called Rust first and cleared the mark after, with `apply()`. | `NotStartedIsTrue` breaks in 9 steps: you resume a Not started link, it downloads, Android closes Maglev before the cleared mark is on disk and the signed link is lost; you add the link again with Add to queue and it shows under Not started again. Without the lost link, a pause after the restart does the same in 10. |
| `OpenRelinkStarts.cfg` | Fixed (`relinkHeld`): the link of a waiting download added again with Add to queue put it back in the queue, and Kotlin paused it afterwards. | `NeverStartsByItself` breaks in 4 steps: you add a signed link with Add to queue, Android closes Maglev during its check, you add the link again with Add to queue, and the queue starts it before Kotlin's pause. |
| `OpenRelinkDropsMark.cfg` | Fixed (`relinkKeepsMark`): giving a waiting download its link always cleared the Not started mark. | `QueuedWaitsForYou` breaks in 8 steps: a Not started link waits for its link (after a restart, or after a first check that met a link needing a login); you add the link again with Add to queue, it stays paused but leaves Not started, and Resume all starts it. |

| `OpenRelinkHeldPaused.cfg` | Fixed (`relinkPlainStarts`): a download added with Add to queue whose first check met a link that needs a login kept its hold while it waited, and the same link added the normal way was paused by that leftover hold. | `PlainRelinkRuns` breaks in 5 steps: you add a link with Add to queue, its check needs a login, you add the same link again the normal way, and it ends paused with no Not started mark. |
| `OpenRelinkStartOverRuns.cfg` | Fixed (`relinkOverHeld`): the same link added again with Add to queue on a wait whose link had sent the file whole with nothing to prove it started over on it, paused only when you had paused the download before a restart. | `QueuedRelinkStaysPaused` breaks in 7 steps: you download a link, it moves some bytes, it waits for its link, you add the same link again with Add to queue, and it starts over and downloads. |
| `OpenRelinkMarkPaused.cfg` | Fixed (`relinkMarkStarts`): a download you paused, whose signed link a restart lost, waits with a mark that keeps your pause, and the same link added the normal way was paused again by it, as the app's page read is. | `PlainRelinkRuns` breaks in 5 steps: you pause a download, Android closes Maglev, it waits for its link marked, you add the same link again the normal way, and it ends paused with no Not started mark. |

## The twelve fixes

| Fix | What the code does after it |
|---|---|
| `holdBeatsRule` | A rule, offline or a missing room that stops a held item (first check, or a retry) pauses it as paused by you and drops the hold in the same `dispatch_if`: `dispatch_blocked` (`dispatch.rs`), used by `govern`'s second pass, `run_probe`'s offline arm and `retry`. |
| `holdKept` | Rust's restore (`manager.rs`) keeps `start_paused` on an item in error, so its next check still ends paused. |
| `pauseInOneLock` | `run_probe`'s hold and `pause` clear `start_paused` in the same `dispatch_if` as the `UserPause`. |
| `oneLock` | An add, a removal, a start by hand, Resume all and Pause all hold `NotStarted.held` over Rust's part and the mark, or over reading the list and the marks (`EngineHost.listWithMarks`, `clearedFirst`, `addTorrent`, `addDownload`). |
| `clearFirst` | A start by hand, Try again or a removal clears the mark with `NotStarted.clearNow` (`commit()`) before calling Rust (`EngineHost.clearedFirst`); a call that fails puts the mark back. |
| `leavingSkipped` | The app tells the engine side which rows are hidden for Undo (`setLeaving`, `EngineHost.leaving`, not queued behind `maglev-control`); `EngineHost.startQueued` skips such a row, and the mark ends on Undo or when the delete finishes. |
| `relinkHeld` | `refresh_url` (`actions.rs`) and `refresh_stream_url` (`stream_run.rs`), under `start_lock`: the new link and `start_paused` (set from `paused`, which Add to queue's `queued` becomes) in one `dispatch_if`, then `hold_after_link` clears `start_paused` and steps `UserPause` in one `dispatch_if`. The queue takes `start_lock` to start a download, and a list saved in between restores it paused. |
| `relinkKeepsMark` | `EngineHost.giveWaitingLink`: a paused add (Add to queue) leaves the Not started mark alone; a plain one clears it with `NotStarted.clearNow` (`commit()`) before Rust takes the link, and puts it back when that fails. |
| `relinkPlainStarts` | `hold_after_link` (`actions.rs`) acts only when the add that gave the link was paused (`opts.paused`); a plain add takes `start_paused` away with the link, in the same `start_lock` section, so it starts. Both `refresh_url` and `refresh_stream_url` pass the flag. |
| `relinkMarkStarts` | `EngineHost.addDownload` sends `start: true` with a plain add's link (`giveWaitingLink`); `refresh_url` and `refresh_stream_url` turn the restart's pause mark (`resume_paused`, the `needsLinkMarked` state) into the hold only without `start`, so the app's own page read keeps your pause and a plain Download starts it. The mark goes in the same step either way. |
| `relinkOverHeld` | `start_over_with` (`actions.rs`), the same unproven link given again: it starts over as `UserStartOverBlocked(User)`, paused by you in the same step, when the link was added with Add to queue (`paused`), or when the wait kept your pause (`resume_paused`) and the add was not a plain one (`start`). |
| `pauseAllTold` | Every Pause all path counts `EngineHost.pauseAlls` on its caller's thread; Start all is one call, `EngineHost.startQueued`, that looks at the count before each row. |

## Actions and the code they stand for

One step in the model is one lock or one write in the code. "Matches" means the code does that step in one lock today.

| Action | Code | Atomicity |
|---|---|---|
| `AddNative` | `EngineHost.addTorrent` / `addDownload` (`takeQueued` turns `queued` into `paused`) → `nativeAddTorrent` (`engine/add.rs` `add_torrent`) / `nativeAddDownload` (`http_dl/driver/actions.rs` `add`: `start_paused = opts.paused && block.is_none()`, then `save`, then `run_probe`). Called from `app/add-torrent.tsx`, `app/add-download.tsx`, `app/download-options.tsx`, the browser sheets and `QuickShareAdd.kt`. Runs on `ioScope` (`MaglevEngineModule.kt` `io(...)`), not on `maglev-control`. | Matches: `addTorrent` / `addDownload` hold `NotStarted.held` over `AddNative` and `AddMark`, and over nothing that reads the network: a .torrent at a web address is fetched before it (`localizeSource`), and a link that a `needs_link` download waits for is given to it after it (`giveWaitingLink`). |
| `AddMark` | `NotStarted.onAdded`, inside the add's `NotStarted.held`. | Matches (`NotStarted.lock`). |
| `MarksWritten` | `NotStarted.save`: `apply()` writes SharedPreferences a moment later. | Matches. |
| `YouRemove`, `RemoveGoesOn` | `EngineHost.removeDownload` / `deleteTorrent` → `clearedFirst`: `NotStarted.clearNow` (`commit()`), then `nativeRemoveDownload` / `nativeDelete`, both under `NotStarted.held`; then `dropPausedByAll`. | Matches. |
| `CheckEnds`, `CheckDropsHold`, `CheckPauses` | `transfer.rs` `run_probe`, under `start_lock`: `ProbeOk` with `slot_free: false` (saved as queued), then one `dispatch_if` that clears `start_paused` and steps `UserPause` (saved). Room is not checked for a held item. | Matches: the hold goes in the same lock as the pause. |
| `CheckFails` | `run_probe`'s error arms (`ProbeStatus`, `NetErr`). | Matches. |
| `RuleBlocks` | `govern.rs` `govern`, second pass (`gov_event` → `GovBlock`), and `run_probe`'s offline arm (`GovBlock(Offline)`). `dispatch_blocked` pauses a held item as paused by you and drops `start_paused` in the same lock. | Matches. |
| `RuleClears`, `StorageClears` | `govern`, first pass: `GovClear(r)` and `GovClear(Storage)` → `Queued` (`machine.rs`). | Matches. |
| `QueueStarts` | `govern`, the queue loop: `SlotFree` under `start_lock`, so it can't fall between `CheckEnds` and `CheckPauses`. | Matches. |
| `BytesArrive`, `ListSaved` | The transfer task counting `timing.session_bytes`; `manager.rs` `save` writes the whole list on any change and on the timing save. | Matches. |
| `ResumeNative` | `actions.rs` `resume`: a `needs_link` download only loses its `resume_paused` mark (saved), under the lock `refresh_url` reads it in; during the check, only `start_paused = false` under `start_lock`; else `UserResume`, or Storage full without room. Torrents: `engine/control.rs` `resume`. | Matches. |
| `YouStart`, `StartGoesOn` | `EngineContext.tsx` `resumeTorrent` (`sendTap`) / `resumeDownload` → `EngineHost.resumeTorrent` / `resumeDownload` → `clearedFirst`: `NotStarted.clearNow` (`commit()`), then Rust's resume, under `NotStarted.held`, on `maglev-control`; then `dropPausedByAll`. | Matches. |
| `YouStartAll`, `StartAllGoesOn` | `NotStartedHeader.tsx` → `app/(tabs)/index.tsx` → `EngineContext.tsx` `startQueued` → `MaglevNativeBridge.ts` `startQueued` → `EngineHost.startQueued`: one call on `maglev-control`, one row at a time, stops when `pauseAlls` changed since the tap or a Stop Maglev was tapped (`stopping`; the stop's own run is queued behind this call on `maglev-control`, so it can't land between a row's check and its start; see `specs/service-restart`), and skips a row in `EngineHost.leaving` (named in `skipped`, so the screen stops showing it as starting). An engine found stopped ends the call with `NOT_INITIALIZED`; the bridge restarts it and calls again, and the row it stopped at keeps its mark. | Matches. |
| `HideRow` | `EngineContext.tsx` `removeTransfers` / `deleteTorrent` → `maglevEngine.setLeaving` → `EngineHost.setLeaving`; cleared by `undoRemove`, or when the engine delete ends. | Matches. |
| `YouRetry`, `RetryGoesOn` | `EngineHost.retryDownload` → `clearedFirst`: `NotStarted.clearNow`, then `nativeRetryDownload`, then `nativeResumeDownload` when it was marked and not `held`, all under `NotStarted.held`. Rust: `actions.rs` `retry` (`UserRetryBlocked` for a rule or no room, else `UserRetry` → `run_probe`); a held item gets `UserRetryBlocked(User)` through `dispatch_blocked`, except a tap on Try again without room: that one is held as Storage full (`retry`, `auto` false), so it starts when room is back, as `RetryNative` has it; Maglev's own retry (`retry_auto`) leaves it paused by you. | Matches. |
| `CheckWantsLink` | `run_probe` (`transfer.rs`): a first check that meets a link needing a login moves the download to waiting for its link and keeps its `start_paused` hold. | Matches: one `dispatch_if`. |
| `YouRelink`, `RelinkGoesOn` | `EngineHost.addDownload` → `nativeAddDownload` answers `refresh_link` for the link a `needs_link` download waits for → `giveWaitingLink`, after the add let go of `NotStarted.held` (the refresh reads the network): a plain add clears the mark first (`clearNow`), then `nativeRefreshDownloadUrl` (`refresh_url` / `refresh_stream_url`) with `start: true`. The same link on a wait marked `unproven_whole` (`over`) goes to `start_over_with` instead. | Matches: Rust's part is one `start_lock` section, or one `dispatch_if` for the start over. |
| `AutoRetry` | `AutoRetryWorker.kt` → `EngineHost.autoRetryDownload` (on `maglev-control`, skips while a rule blocks; starts the engine in a fresh process if needed) → `nativeRetryDownload`. | Matches. |
| `YouPause`, `PauseGoesOn` | `EngineHost.pauseDownload` → `actions.rs` `pause`: one `dispatch_if` that clears `start_paused` and steps `UserPause`. Torrents: `engine/control.rs` `pause`, one step. | Matches. |
| `YouPauseAll` | In the app: `EngineContext.tsx` `pauseAll` → `MaglevEngineModule.kt` `pauseAll`, which counts `EngineHost.pauseAlls` (`pauseAllRequested`) on its own thread, then `EngineHost.pauseAll`. Notification and tile: `MaglevTorrentService` / `MaglevTileService` → `EngineHost.pauseAllFromNotification`, which counts before it queues, → `pauseAll`. A stop counts too (its `pauseAll`, or `pauseAllRequested` when it found no engine); the pause it leaves for the next start (`runPendingStop`) does not (`pauseAll(byYou = false)`). Every path also pauses each `needs_link` download: `actions.rs` `pause` saves the `resume_paused` mark (`needsLinkMarked`) and returns. | Matches. |
| `YouResumeAll`, `ResumeAllGoesOn` | `EngineHost.resumeAll`: `listWithMarks` reads the list and `NotStarted.marks` under `NotStarted.held`, drops rows that `NotStarted.waits`, resumes the rest one by one, and resumes each `needs_link` row with `keeps_pause` (which only clears its mark). | Matches: an add holds the same lock over Rust's part and its mark. |
| `PollReads`, `PollSettles` | `EngineHost.pollLocked`: `NotStarted.addsSoFar`, the list, then `NotStarted.settle` (leaves everything when an add came since; drops marks of items that ran, and of items missing for 120 polls in a row). | Matches; the 120 polls are drawn as "any poll, once the item is gone". |
| `MaglevRestarts` | Android does this. What runs after: `manager.rs` restore (`Restore`, `RestoreStartPaused`, then `start_paused = false` on every record except one in error, then `SecretsLost` for a link that needed a signed query, a cookie or a sign-in), librqbit's session restore, `NotStarted.load`. | Matches. |
| `TorrentsLoad` | librqbit finishing its session restore; until then the list has no torrents. | No code of its own. |
| `RuleChanges`, `RoomChanges` | Wi-Fi, battery, schedule, network and free space change. | No Maglev code runs. |

## What the model leaves out

- Giving a `needs_link` download its link from its own page (Change link), the "file already in the folder" question, Continue from existing files and Resume anyway. Each ends in a tap, and each clears the mark when it lets the item go on. Adding the link it waits for, with Add to queue or plainly, is in the model (`YouRelink`).
- Pause all's own record of what it stopped (`pausedByAll`) and the notification's Resume all, which starts only that. Both skip marked items the same way.
- A mark whose torrent exists but stays out of a non-empty list for 120 polls in a row. The code drops that mark; the model only drops marks of items that are gone.
- Speeds, slots beyond one, and the subtitle and lyrics work an add starts.

## On a phone

1. Turn on Wi-Fi only. Add a link with Add to queue and turn Wi-Fi off during its first check, then on again. It stays under Not started.
2. Add to queue a link whose server is down. Swipe Maglev away and wait for auto-retry. It never downloads by itself.
3. Add three items to the queue, tap Start all and at once Pause all on the notification. Nothing after the first row starts.
4. Add three items to the queue, tap Start all and at once swipe-remove the last one (Undo still open). It does not start.
5. Resume all never starts a Not started row; Start all and its own Resume do.
6. Add to queue a link with a token in its address, swipe Maglev away and open it again: the row waits for its link. Share the same link again with Add to queue. It stays under Not started and downloads nothing.

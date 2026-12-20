# Giving a download a new link

A link download can take a new link to the same file: one you paste on its page, or one you find again in Maglev's browser with **Get a new link from the page**. A download that waits for a new link (`needs_link`) always could. A paused download can too, so you can swap a slow mirror or a link that is about to expire. **Update link** on a running download pauses it first.

Maglev checks the new link against what it saved about the file:

- **The same file**: the saved size is known and the new link has the same size, the new link can continue (it answers a range request, and has an ETag or date of its own unless the bytes vouch for it), and either the ETag or date agree or the bytes agree. The download keeps its progress and takes the new link, and the size, ETag and resume support are read again from it. It goes back to what it was doing: a paused download stays paused, and one that Update link paused runs again.
- **The overlap check**: an ETag or date belongs to one server, so a mirror on another host rarely repeats it. When the size matches but the ETag or date don't (or the saved record had none), Maglev downloads small slices of the new link from the part you already have (up to six of 64 KiB, 384 KiB at most: just before where the download stopped, then evenly spaced over every byte that is written; fewer when less is on disk) and compares them byte for byte with the part file. A download split over several connections compares only bytes already written, never the gaps. If they all match it's the same file. If any differ, the server can't give a range or a read comes up short, it is treated as another file. The slices are fetched as part of probing the link, outside the lock, while nothing writes; the decision, the swap and the state change are still one step under one lock, which first checks that the record and the bytes on disk are as they were when the slices were read.
- **A link with no ETag or date**: equal bytes are enough to keep the progress, as long as the link answers a range request with a 206 and the same total size. A new download whose first probe gets such a 206 (its total size, no ETag or date) is the same kind of record from the start: it pauses and resumes instead of starting over from byte 0. Only a link that ignores the range (a 200) or gives no total (`*`) can't resume. Such a record has no validator, so the transfer resumes with a plain `Range` and no `If-Range`. Nothing then proves "still the same file" except the link itself, so before every resume or reconnect the transfer asks it: the 206 `Content-Range` total must equal the saved size, and the same spread of slices (up to six, 384 KiB) must equal the bytes on disk. Any difference ends in `FILE_CHANGED` ("That link points to a different file") before a byte is written (the part file is kept; Start over drops it). Slices only prove the bytes they cover, so a change between them is not seen at resume. That is why, once every byte is in, the same spread is read again over the whole file when the bytes came from more than one answer (a resume, a reconnect, the parts of a split). A file sent whole by one answer from byte 0 is that answer's own file and needs no look, so a link that runs out by the end can't fail it. The look: a difference ends in `CHANGED_WHILE_DOWNLOADING` ("The file changed on the server while downloading", Download again), the part is kept and the download is never reported as finished. A look that is refused (401, 403, 404, 410) or answered with a page is the link no longer serving the file, not other bytes: the download waits for a new link with every byte kept. A busy host (408, 429, 5xx) or any other answer is asked again after the usual wait. A resume answered with the whole file again (a 200 of file bytes with no length or the saved one, from a server node that ignores ranges) starts over from byte 0 by itself, as such a link did before it could resume; a 200 of another length still waits for a new link. What stays unproven is a change that falls between all the slices, both at resume and at the end. A link like this never starts a split: with no `If-Range`, every part would rest on the slices alone and every such download would be stitched from many answers. A split layout the download already holds is kept: every complete segment stays and the rest is fetched with plain ranges (each 206 held to the saved total).
- **Another file, a server that can't continue from where it stopped, or a download that never knew its size but holds bytes**: nothing changes. You choose **Keep the old link** or **Start over with this link**.
- A paused download with no bytes yet takes any link.

**Start over with this link** happens in one step under one lock, and only while the download is still paused: the part file goes, and so do the name, size and ETag of the old file (a name you typed yourself stays). Then the link is bound and the download probes it, or stays paused when a rule (Wi-Fi only, battery, schedule) holds it. A transfer that finds no name probes before it writes, so the probe also happens when the rule clears.

Leaving the page, closing the browser or cancelling puts back what Update link paused: the download runs again. One you paused yourself stays paused.

A link found in the browser carries the page's cookies, which are kept in memory only. When Android closes Maglev, a download on such a link waits for a new link on restart ("Sign in again"), with its bytes. A link from a video-site read (a signed link, often with the cookies the read set) waits the same way, but as an expired link the app fetches again from its page ("Link expired · Update"): the states are the same, only the words and the refresh differ. A pasted link without secrets stays paused or running as it was.

A download you paused yourself, or that **Stop Maglev** paused (it pauses everything the same way before Maglev stops), keeps that pause while it waits for its link after the restart: the wait carries a saved mark (`resume_paused`). The app reads a video-site page again as soon as it opens, and the link that read finds is taken with the bytes and the download is paused again, in the same lock that gives the link, so nothing starts it. Any other way out of the wait (Start over, another file) is your own, and ends the mark. The same link added again as a plain download is a start by you (Kotlin's `giveWaitingLink` sends `start`), so it runs, and the mark goes with the link. A same link that can't prove the bytes (`unproven`) starts over paused by you, in the same step. A **Stop Maglev** that couldn't pause (no engine, or a pause refused) saves its pause for the next start (`stop_pending`, `YouStopUnpaused`); that pause runs before anything can start, pauses what runs and gives the mark to every download waiting for its link, since the restart sent rows saved running to wait with no pause kept (Rust's `pause` of a `needs_link` download saves the mark and changes no state). While a marked download waits, its row says Paused, not Link expired (`keepsPause` in the snapshot).

A resume that gets anything but the file back (a sign-in page, an API's JSON error, plain text, a 200 with no type that doesn't prove it is the same file) waits for a new link with its bytes, as an expired link, also for a signed link: the answer is never written and the part file is never emptied or deleted. A split download keeps every part where it was and splits on after the new link. A server that answers a resume with the whole file starts over only when it sends back the saved size and ETag or date and they match. It is `FILE_CHANGED` (bytes kept until Start over) only when it sends a different ETag or date; any other answer that can't prove the file waits for a new link. Both reuse `LinkExpires` and the existing `FILE_CHANGED` path, so the model gains no transition.

While it waits with bytes held, **Paste new link** (or Find it on the page) goes on from the bytes when the link proves the same file. A resume that got the file sent whole with no length and no ETag or date marks the wait `unproven` (`unproven_whole`, saved): no link that answers like that can prove the bytes, so two ways drop them and download from the start, as Start over from a pause does (wipe, then probe, or a pause while a rule holds it, in one step under one lock). Pasting that same link again starts over by itself instead of waiting again, and **Start over** on the card (`YouStartOverWaiting`) starts over on the link the download has. The card offers it only for such a wait, and only when the link is saved whole: a browser link's cookies or a video-site read's signed link may be gone or expired after a restart, and their probe would fail with the bytes gone. A link that sent a real page keeps the bytes and offers no Start over. A download already waiting as an expired link keeps that reason, and its mark, across a restart.

Check it:

```bash
node scripts/check-models.js specs/link-downloads
```

### A link whose only secret is its query (`KeptLink.tla`)

A TorBox direct link with `?token=`, or any signed link with no cookie or sign-in, is kept whole across a restart, so the download goes on instead of asking for the link again. The download list on disk still holds scheme, host and path only. The whole link sits in the phone's encrypted store (`KeptLinkStore`, AES-GCM under an Android Keystore key, the same pattern as the debrid keys). Rust saves the list and Kotlin copies Rust's set of whole links into the store as two separate steps, so either can land first and Android can close Maglev between them:

- The list first, then Maglev closes: the store has no link for that download, and it waits for a new link with its bytes ("Paste the link again to continue"), as every such download did before.
- The store first, then Maglev closes: the store holds a link the list doesn't know yet (or no longer knows). Nothing takes it, and the first poll after the start, which always copies the whole set, deletes it.
- A download whose link changed (Paste new link) before Kotlin copied the new one: the store still holds the old link. At the start a download takes a stored link only when its scheme, host and path are the ones the list saved, so a link to another file never goes on writing these bytes.
- The Keystore key is gone (a restore onto another phone, cleared data): nothing opens, and the downloads wait for their link with their bytes.
- The Keystore fails for a moment at the start (after boot): the download waits, but the store keeps its link while it does (Rust lists it as `waiting`), and Kotlin gives it back once it opens (`refreshDownloadUrl` with `kept_link`, which Rust takes only for that wait and the saved path). A hiccup never loses a good link.

The model is a helper module in this folder; it has its own rules and rejected designs (the `Kept*.cfg` files).

| Rule | In plain words |
|---|---|
| `BytesMatchLink` | A download only goes on writing the file its bytes came from: a stored link is taken only for its own path. |
| `StoreMatchesWhenSettled` | Once Kotlin has caught up, the store holds the whole links of downloads that still need them, or the link a download waiting for its lost link may still get back, and nothing else: nothing for a removed or finished download, nothing left from before a restart. |
| `GoodLinkKept` | A link the Keystore failed to open for a moment is not lost: the store keeps it while its download waits for it. |
| `ListHasNoToken` | The saved list holds a path, never a token. |
| `RunsOnlyWithWholeLink` | A download never runs on a link it lost: without its whole link it waits for one, with its bytes. |

| Design | What it did | Result |
|---|---|---|
| `KeptLink.cfg` | The design above. | All rules hold. |
| `KeptNoLinkCheck.cfg` | The start gives a download whatever link the store holds for it. | `BytesMatchLink` breaks in 8 steps: a link to file a is stored, you paste a link to file b and start over, b's bytes are written, Android closes Maglev before Kotlin copied the new link, and the start resumes b's bytes from a. |
| `KeptForgetOnRemove.cfg` | Kotlin stores a link after an add and deletes it after a remove call, instead of copying Rust's whole set. | `StoreMatchesWhenSettled` breaks in 6 steps: the link is stored, you remove the download, Android closes Maglev before Kotlin deletes it, and nothing ever does. |
| `KeptPrunesUnopened.cfg` | A link the Keystore failed to open at the start is deleted at the next sync like any other (the first version). | `GoodLinkKept` breaks in 8 steps: the link is stored, Android closes Maglev, the Keystore fails for a moment at the start, the download waits, and the next sync deletes the good link for good. |
| `KeptNoSyncAtStart.cfg` | The first poll after a start copies only a change. | `StoreMatchesWhenSettled` breaks in 5 steps: the link is stored, you remove the download, Maglev closes before the copy, and after the start nothing changes, so the link stays. |

| Action | Code |
|---|---|
| `YouAdd`, `YouGiveLink` (the `keep_link` mark) | `native/maglev-core/src/http_dl/driver/actions.rs` `add`, `driver.rs` `NewLinkBind::apply` (`keeps_whole_link`) |
| `SaveList` | `driver/manager.rs` `save` (`persisted` cuts the query; the set's fingerprint moves `kept_gen`) |
| `SyncRead`, `SyncWrite` | `EngineHost.kt` `pollLocked` → `links/KeptLinkStore.kt` `sync` (`nativeKeptLinks`, `kept_links_since`: `links` and `waiting`) and `replaceAll` (keeps what it holds for `waiting`; a failed copy is tried again at the next poll) |
| `Start` | `EngineHost.kt` `startEngine`: `KeptLinkStore.handToEngine` (`nativeSetKeptLinks`) before `nativeInit`; `driver/manager.rs` `restore` takes the link only when `safe_url` of it equals the saved link, else `SecretsLost` with `not_kept_info` |
| `KeyLost` | `KeptLinkStore` `readAllLocked`: a ciphertext the Keystore can never open is left out (and deleted at the next copy, or by `giveBackWaiting`) |
| `KotlinGivesBack` | `KeptLinkStore.giveBackWaiting` → `EngineHost.giveKeptLink` → `refreshDownloadUrl` with `kept_link`; `driver/actions.rs` `refresh_url` refuses it unless `lost_kept_link` and the saved path, probes it like a pasted link to the same file, and checks both again inside the `dispatch_if` step that takes it (the model's one step). A refresh that fails for now (no network yet, Wi-Fi only on mobile data, a busy server) is given again after that download's backoff (`afterGiveBack`); any other answer settles it; the model's step is the one that succeeds |
| `Write` | the transfer, started after `dispatch` saved the state change that starts it |

## States

```mermaid
stateDiagram-v2
  state "Downloading" as Running
  state "Paused" as Paused
  state "Paused by a rule" as Held
  state "Checking the link" as Checking
  state "Keep the old link or start over?" as Ask
  state "Needs a new link" as NeedsLink
  state "That link points to a different file" as Changed
  state "The file changed while downloading" as ChangedAtEnd
  [*] --> Running
  Running --> Paused: you pause, or tap Update link
  Running --> Held: a rule holds downloads
  Held --> Running: the rule clears (probes first after Start over)
  Paused --> Running: you resume, or leave after Update link
  Running --> NeedsLink: the server refuses the link, or answers a resume with a web page
  Paused --> Checking: you paste a link, or use one found in the browser
  Checking --> Paused: same file, it was paused
  Checking --> Running: same file, Update link paused it
  Checking --> Ask: another file, can't continue, bytes differ, or size unknown
  Ask --> Paused: Keep the old link, or you edit the link
  Ask --> Checking: Start over with this link
  Checking --> Running: start over, probes the new link
  Checking --> Held: start over while a rule holds it
  NeedsLink --> Checking: you paste a link
  NeedsLink --> Running: Start over, or the same link pasted again (the link sent the file whole, nothing to prove it)
  NeedsLink --> Held: the same, while a rule holds it
  NeedsLink --> Checking: the app reads a video-site page again (an expired or refused link)
  Checking --> Changed: another file, it needed a link
  Changed --> Running: Start over
  Running --> ChangedAtEnd: no ETag or date, and the finished bytes differ from the link
  ChangedAtEnd --> Running: Download again
  Paused --> NeedsLink: Android closed Maglev, the link needed a browser cookie
  Checking --> Paused: same file, you had paused it before Android closed Maglev, or Pause all or Stop Maglev paused it while it waited
```

## Rules

| Rule | In plain words |
|---|---|
| `OneWriter` | At most one transfer writes the part file. |
| `WriterOnlyWhenRunning` | Only a running download has a transfer. |
| `PartMatchesLink` | The bytes on disk belong to the file the download's link points at: the size is known and equal on both sides, and the ETag or date agree or the overlap slices equal the bytes on disk. One exception is kept on purpose: `needs_link` still uses the old comparison, which trusts a record that never knew its size or ETag (see below). |
| `ProgressKeptOnMismatch` | A link to another file never costs progress. Only Start over (with a link, or on the card of an `unproven` wait), Restart, and the same link pasted again on an `unproven` wait drop it. |
| `ChoiceOnlyForPaused` | The choice is only open on a paused download, never on `needs_link`. |
| `ChoiceMatchesField` | The choice names the link on screen. Editing the link closes it, so Start over binds the link you see. |
| `WriteNeedsProbe` | A transfer never writes a started-over file it hasn't probed, even when a rule held it in between. |
| `StartOverTookEffect` | Start over never answers OK without having moved the download on. |
| `NothingPendingWhenClosed` | When Android closes Maglev, no check, choice, browser hand-off or "run it again after" is left waiting. |
| `ExpiredReadLinkIsRead` | A link from a video-site read that a restart lost waits as an expired link (`LINK_EXPIRED`), never a sign-in (`AUTH_REQUIRED`), and an expired link of a read is always read again: the read can start whenever no other link is being checked or asked about. |
| `NeedsLinkUnchanged` | `needs_link` behaves as before: the same file queues with its bytes (or stays paused, when you had paused it before the restart); another file is `FILE_CHANGED` with its bytes kept until Restart. The one exception: the same link pasted again on an `unproven` wait starts over (to a probe, or a pause for a rule). |
| `UnprovenWaitsWithBytes` | Only a wait for a new link that holds bytes carries the `unproven` mark, and it reads as an expired link, also after a restart. |
| `PausedByYouStaysPaused` | A download you had paused when Maglev opens again (Stop Maglev pauses the same way), or one waiting for its link when you tapped Pause all or Stop Maglev, runs only when you start it, not when the app reads its page again for its link. |
| `PauseMarkOnlyWhileWaiting` | The mark that keeps your pause lives only while the download waits for its link. |
| `StartOverNeedsAWorkingLink` | Start over on the card never drops bytes for a link that can't be shown to answer: a wait that isn't `unproven` (a page, a 404, a sign-in), a browser link with cookies, or a video-site read's link. |
| `RangedLinkResumes` | A link that answers a range request with its total size never starts over from byte 0 because it sends no ETag or date. |
| `ChangedMeansOtherBytes` | A finished file is called changed only for other bytes. A link that refuses the last look (401, 403, 404, 410) or sends a page waits for a new link with every byte kept; a busy host (408, 429, 5xx) or any other answer is asked again. |
| `TypeOK` | Every variable holds the kind of value its comment promises. |

## Designs tried

| Design | What it did | Result |
|---|---|---|
| `LinkRefresh.cfg` | The design above. | All rules hold in all 11,531,840 reachable states. |
| `ForgetsPause.cfg` | Only a debrid link keeps your pause through a restart (how it was at first). | `PausedByYouStaysPaused` breaks in 8 steps: you pause, take a link found on the page (with its cookies), Android closes Maglev, on opening the download waits for its link with no mark, the app reads the page again, and the fresh link starts it. |
| `PauseAllSkipsWaiting.cfg` | Pause all and Stop Maglev pause only what runs or a rule holds (how it was before): a download waiting for its link gets no mark. | `PausedByYouStaysPaused` breaks in 4 steps: the link of a video-site download expires, you tap Pause all, the app reads the page again, and the fresh link starts it. |
| `StopSkipsWaiting.cfg` | The pause a stop that couldn't pause leaves for the next start pauses only what runs, as Pause all does. | `PausedByYouStaysPaused` breaks in 5 steps: the link expires, Stop Maglev can't pause, on opening the owed pause skips the wait, and you give it the same link, which starts it. |
| `StartOverAnyWait.cfg` | Start over on the card of any wait for a new link with bytes (the first version of the way out of Link expired). | `StartOverNeedsAWorkingLink` breaks in 3 steps: some bytes, the link answers a resume with a page, and Start over drops the bytes for a link that only sends a page (or, after a restart, lost its secret), so the probe that follows fails with nothing kept. |
| `ReadLostAsSignIn.cfg` | A video-site link lost to a restart waits as a sign-in, like a browser link (the first version of TikTok downloads). | `ExpiredReadLinkIsRead` breaks in 5 steps: the link expires, the app reads the page again, the read's link (with its cookies) is taken, Android closes Maglev, and on opening it waits for a sign-in that the app never refreshes. |
| `BareNoRecheck.cfg` | A link with no ETag or date keeps its bytes after the overlap, then resumes with a plain Range and never looks at the file again. | `PartMatchesLink` breaks in 2 steps: a link with no ETag or date that answers ranges with its size, some bytes, and on a resume the file on that link has changed: the new bytes are written after the old. (Before such a link could resume from its first probe, the shortest path went through a new link whose slices equal the bytes, in 5 steps.) |
| `NoPauseFirst.cfg` | Update link on a running download without pausing it. | `OneWriter` breaks in 4 steps: you give another file's link, the choice opens, you tap Start over, and a new transfer starts while the old one still writes. |
| `NoRecheck.cfg` | The engine applies a checked link without looking at the state again. | `OneWriter` breaks in 6 steps: you pause, give another file's link, tap Start over, resume while it is checked, and the restart starts a second transfer. |
| `WipesOnMismatch.cfg` | Another file drops the bytes before asking, the way `FILE_CHANGED` does. | `ProgressKeptOnMismatch` breaks in 4 steps: some bytes, pause, another file's link, and the progress is gone before you chose. |
| `SavesPending.cfg` | The browser hand-off and "run it again after" are saved to disk. | `NothingPendingWhenClosed` breaks in 2 steps: you open the page in the browser and Android closes Maglev. |
| `KeepsName.cfg` | Start over keeps the file name (the first version of this feature). | `WriteNeedsProbe` breaks in 6 steps: a rule holds the download, you give another file's link, tap Start over, it stays paused for the rule, the rule clears, and the transfer writes without a probe (no size, no ETag, no resume). |
| `TwoLocks.cfg` | Start over wipes under one lock and moves on under another (the first version). | `StartOverTookEffect` breaks in 7 steps: you pause, give another file's link, tap Start over, resume between the two halves, and the move is a no-op that answers OK. |
| `StaleChoice.cfg` | The choice keeps the link it opened for while you edit the field (the first version). | `ChoiceMatchesField` breaks in 4 steps: you pause, paste link A, the choice opens, you type link B, and Start over would bind A. |
| `RangesNeedTag.cfg` | Only an ETag or date makes a link resumable (the old rule): a link that answers the range probe with a 206 and its size but sends neither starts over from byte 0 when its connection breaks. | `RangedLinkResumes` breaks in 2 steps: such a link from the start, some bytes, and the connection breaks: the download starts over from byte 0. |
| `RefusedIsChanged.cfg` | The last look at a file stitched from several answers of a link with no ETag or date calls any answer but equal bytes a changed file (the first version). | `ChangedMeansOtherBytes` breaks in 3 steps: such a link from the start, some bytes, the connection breaks and the download goes on, and the last look is refused: a whole file fails as changed. |
| `TrustsUnknown.cfg` | A paused record that never knew its size takes any link and keeps its bytes (`link_matches(None, None, _)` is true; the first version). | `PartMatchesLink` breaks in 4 steps: bytes from a server that sent no size, pause, another file's link, and the old bytes are continued from the new file. |
| `SizeOnly.cfg` | Keep the bytes for any link of the same size, with no ETag or byte comparison (the quick answer to a mirror on another host). | `PartMatchesLink` breaks in 4 steps: some bytes, pause, another file's link of that size, and the old bytes are continued from the other file. |

## Actions and the code they stand for

| Action | Code |
|---|---|
| `Probe` | `native/maglev-core/src/http_dl/driver.rs` `do_probe`, from the `Probe` effect, or from `transfer` when the record has no name; what it finds (`facts`) is `classify_probe` in `http_dl/rules.rs`: a 206 with a total is `resumable`, with or without a validator |
| `ResumeFromZero` | `driver/transfer.rs` `resume_point` and `prepare_part`: a record `can_resume` refuses goes on from byte 0 (`NO_RESUME_NOTICE`). Also `transfer` (`sent_whole`): a resume of a record with no validator whose server answered the probe with a 206 but now answers the open range with a 200 (another node that ignores `Range`) starts again from byte 0 instead of waiting for a new link; the model has no step for it, as `ResumeFromZero` there needs a record that can't resume at all |
| `ResumeWrite` | `driver.rs` `transfer`: `recheck_bare` before the first request and after every break or stall of a record with no validator (`run_parts` does it before a split layout goes on), and the strict total in `judge_get` |
| `Finish` | `driver/transfer.rs` `finish_checked` (`stitched`: `offset > 0` in `transfer`, always for the parts of a split): `check_finished_bare` reads the spread again for a record with no validator whose bytes came from more than one answer; other bytes are `ChangedAtEnd`, a 401, 404, 410 or a page is the `Auth` wait (`LinkExpires`), a 403 is retried with back-off and is that wait only after three in a row (as in a transfer), anything else is retried |
| `Write`, `LinkExpires` | `driver.rs` `transfer` (bytes) and the `Auth` event (`needs_link`), also sent by `driver/transfer.rs` `wait_after_page` (the marks and the step under one lock) when a resume holding bytes, or a part of a split download (`driver/segments.rs`, `PartReply::Page`), gets a web page back, or the file sent whole with nothing to prove it (`unproven_whole`, the `unproven` mark) |
| `RuleHolds`, `RuleClears` | governance: `GovBlock` and `GovClear` in `http_dl/machine.rs` |
| `YouPause`, `YouResume` | `driver.rs` `pause`, `resume` |
| `YouPauseAll` | `EngineHost.kt` `pauseAll` (Pause all in the app, on the notification and the tile, and Stop Maglev's own pause, `specs/service-restart`): a running or rule-held download gets `driver/actions.rs` `pause` (`UserPause`), and a `needs_link` one the same call, which only saves the `resume_paused` mark |
| `YouResumeWaiting` | `EngineHost.kt` `resumeAll` (rows with `keeps_pause`), and `resumeDownload` (Start all): `driver/actions.rs` `resume` takes the `resume_paused` mark of a `needs_link` download away and saves, under the lock `refresh_url` reads it in |
| `YouTapUpdateOnRunning` | `app/download/[id].tsx` `startUpdateLink`: pauses a downloading download and remembers to run it again (memory only) |
| `YouGiveLink`, `YouEditField` | `app/download/[id].tsx` `applyLink`; any change to the field closes the choice |
| `YouOpenPage`, `YouUseFoundLink` | `[id].tsx` `linkFromPage` opens the browser with `relink=<id>` (`utils/browser/openBrowser.ts`); `components/browser/useRelinkHandOff.ts` keeps it in memory; `components/browser/FoundDownload.tsx` "Use this link for …" sends the page's headers and cookies |
| `YouLeave` | `[id].tsx` on leaving the page and on Cancel; `useRelinkHandOff` when the browser loses focus, its tab closes, or the offer is cancelled |
| `YouGiveLink`, `YouUseFoundLink` also run the probe (`probe`) | `driver.rs` `refresh_url`: `probe_request`, then `OverlapPlan::take` and `overlap_matches` (ranged GETs of the slices, compared with the part file) before any lock is taken for the swap |
| `CheckEnds` | `driver/actions.rs` `refresh_url`: compares and binds under the lock with the transition in the same lock (`dispatch_if`), for the same file, for `needs_link` (only while it still waits) and for `start_over`; `paused_link_fit` reads what the probe found, and `OverlapPlan::still_holds` refuses the swap when the record or the part file moved. The same link pasted again on an `unproven` wait goes to `start_over`. A wait marked `resume_paused` turns the mark into the `start_paused` hold in the step that takes the link (unless `options.start`), and `hold_after_link` pauses it under the same `start_lock` (`stream_run.rs` `refresh_stream_url` does the same in one `dispatch_if`); the same unproven link starts over as `UserStartOverBlocked(User)` (`start_over_with`); `driver/dispatch.rs` drops the mark on any other way out of `needs_link` |
| `YouStartOverWaiting` | `utils/downloadCopy.ts` `downloadActions` offers Start over on `needs_link` only when the snapshot's `unprovenWhole` is true; it runs `driver/actions.rs` `retry`, which takes it only when `starts_over_in_place` holds (the same check feeds the snapshot) and starts over in `start_over_with` under one lock (`UserStartOver` or `UserStartOverBlocked` from `NeedsLink` in `http_dl/machine.rs`) |
| `StartOverMovesOn` | Only the rejected `TwoLocks` design. |
| `YouKeepOld`, `YouStartOver` | `components/transfers/RelinkChoice.tsx`; Start over is `refreshDownloadUrl` with `restart: true` and the link the choice shows |
| `YouRestart` | `driver.rs` `retry` after `FILE_CHANGED`, unchanged |
| `YouStopUnpaused` | `EngineHost.kt` `shutdownAndExit`: a stop that finds no engine, or whose pause is refused, saves `stop_pending`; `runPendingStop` runs `pauseAll(byYou = false)` at the next start under Rust's startup hold, which also pauses `needs_link` rows (`driver/actions.rs` `pause`: the saved `resume_paused` mark) |
| `AndroidKillsMaglev`, `YouOpenMaglev` | Android does these. On restart a record whose link needed a cookie gets `SecretsLost` and waits for a new link (`http_dl/driver/manager.rs`, restore), marked `resume_paused` (saved) when you had paused it; `needs_link_info` in `driver.rs` names the reason, `LINK_EXPIRED` for a record with `from_read`. One already waiting as `LINK_EXPIRED` keeps that error and its saved `unproven_whole`. A joined pair waits the same way unless all its parts are in and only the join is left. |
| `AppReadsPage` | `components/transfers/useVideoSiteRefresh.ts` (`refreshVideoSiteDownload`, started by `shouldRefresh` in `utils/videoSiteRefresh.ts` for `LINK_EXPIRED` and `LINK_REFUSED` only); the new link goes to `refreshDownloadUrl` marked `fromRead`, so Kotlin adds the read's cookies (`ReadCookies`) |

## What the model leaves out

- Video streams (HLS and DASH). They take a new link only when they need one, as before. Update link is offered on plain files only. A stream's new link from another video than its own is refused with `FILE_CHANGED` while it holds segments (a segment count can't tell two clips apart), and the page stays as it was (`stream_run.rs` `refresh_stream_url`, `another_video` in `driver.rs`, tested in Rust). Another video is another site and id from the read, or another page however it is spelled.
- `needs_link` with a record that never knew its size or ETag keeps the old comparison, which accepts any link. It was asked to stay as it was; `PartMatchesLink` names it as the one exception, and the stricter comparison is the fix if it should change. One guard sits in front of it, outside the model since the model has no pages: while bytes are held, a link read from another video (`another_video`) is refused with `FILE_CHANGED` and nothing changes (`refresh_url` in `driver/actions.rs`, tested in Rust). Such a record never resumes (`can_resume` needs a size or a validator), so a link it takes starts at byte 0 either way.
- The size and ETag comparison itself (`link_matches`, `paused_link_fit`, Rust unit tests) and how the slices are chosen (`overlap_slices`, `complete_ranges`). The model only needs "the probe vouched for the file" or "it did not".
- A local-network host the user allowed: the same host, or one of its pinned addresses, keeps the permission across a new link (`driver.rs`, tested in Rust).

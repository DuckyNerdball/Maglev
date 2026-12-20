------------------------------- MODULE AddToQueue -------------------------------
(* "Add to queue" adds a torrent or a link download paused and marks it Not
   started. It waits for its own Resume, or for Start all. Kotlin keeps the mark
   (NotStarted.kt); Rust only knows "paused by you". So one add is two writes in
   two places, made on different threads, and Android can close Maglev between
   any two steps.

   One step here is one lock or one write in the code. A Rust step and the save
   that follows it are one step, because Maglev closing between them leaves the
   disk as it was before the step. A change Rust does not save by itself is in
   memory only until some other save writes the list (ListSaved). *)

EXTENDS FiniteSets

CONSTANTS
  Links,     \* link downloads: each has a first link check, and never gets its id back after a removal
  Torrents,  \* torrents: added paused at once, and come back under the same id (the info hash)
  FIXES,     \* which of the code changes in AllFixes are in; {} is the code as it is
  WORLD,     \* "changes": rules and free space come and go. "still": they don't, which keeps two items small enough
  DESIGN     \* "marked" (shipped), or a rejected one: "zeroBytes", "storagePause", "resumeAllTakesAll", "noAddsGuard", "dropMissingAtOnce", "startAllGoesOn"

Items == Links \cup Torrents

AllFixes == {
  "holdBeatsRule",   \* a rule that stops a queued add during its link check pauses it as paused by you
  "holdKept",        \* a queued add whose link check failed is still held after a restart
  "pauseInOneLock",  \* the hold is taken away in the same lock as the pause that replaces it
  "oneLock",         \* an add, a removal, a start by hand and Resume all each hold one lock over Rust's part and the mark
  "clearFirst",      \* a start by hand or a removal writes the cleared mark to disk before Rust starts or removes the item
  "pauseAllTold",    \* Pause all on the notification or the tile stops a running Start all too, as the app's own does
  "leavingSkipped",  \* a row removed (hidden, Undo open) while a Start all walks its rows is skipped: EngineHost.leaving
  "relinkHeld",      \* the link of a waiting download added again with Add to queue: Rust takes it and pauses in one lock
  "relinkKeepsMark", \* ...and its Not started mark stays; added plainly, the mark goes on disk before Rust starts it
  "relinkPlainStarts", \* a waiting download that still holds its start_paused hold and is given its link plainly starts: the hold goes
  "relinkMarkStarts", \* one you had paused before the restart that lost its link (resume_paused), given its link plainly, starts too
  "relinkOverHeld" }  \* the same link that sent the file whole with nothing to prove it, added again with Add to queue, starts over paused

VARIABLES
  \* Rust. The state is saved with every change to it.
  st,          \* "none", "checking", "queued", "running", "pausedYou", "pausedRule", "pausedStorage", "error", "gone",
               \* "needsLink" (a restart lost its signed link; it waits for the link to be added again),
               \* "needsLinkMarked" (the same, and you had paused it before that restart: resume_paused, saved)
  hold,        \* start_paused: the first link check must end paused
  holdDisk,    \* start_paused in the saved list
  moved,       \* it has moved bytes (session_bytes)
  movedDisk,   \* the same in the saved list
  check,       \* a link check that found the hold and is pausing the item: "no", "found" or "holdOff"
  rule,        \* a rule stops transfers now (Wi-Fi only, battery, offline, the storage guard, ...)
  room,        \* there is room for a file
  loaded,      \* the engine lists its torrents; they come a moment after it starts
  \* Kotlin
  marks,       \* items marked Not started, in memory
  marksDisk,   \* the same in SharedPreferences; apply() writes it a moment later
  adding,      \* an add between Rust's part and the mark: "no", "queued" or "plain"; or the link of a waiting download
               \* added again (giveWaitingLink), with steps left: "relinkRust", "relinkClear", "relinkClearQ", "relinkPause"
  removing,    \* what a removal has left to do: "no" (nothing), "mark" (Rust is done) or "rust" (the mark is done)
  ctl,         \* the call running on the maglev-control thread, which runs one at a time
  poll,        \* the poll between reading the list and settling the marks
  \* The app (EngineContext.tsx)
  startAll,    \* Start all: the rows it has left, whether it was told of a Pause all, and whether there was one
  \* What happened, kept only for the rules
  queued,      \* it was added with Add to queue
  by,          \* who started it: "nobody", "hand" (Resume, Try again, Start all) or "all" (Resume all)
  ran,         \* it was added with Add to queue and has moved bytes since
  lost,        \* Maglev closed before its mark reached the disk
  tookMarked,  \* Resume all started an item that was marked and waiting
  wentOn,      \* Start all started a row after a Pause all
  startedHidden, \* Start all started a row you had removed (hidden, Undo open) since you tapped it
  relinkRan    \* a link added again with Add to queue started the download that waited for it

rust == <<st, hold, holdDisk, moved, movedDisk, check>>
world == <<rule, room, loaded>>
kotlin == <<marks, marksDisk, adding, removing, ctl, poll, startAll>>
story == <<queued, by, ran, lost, tookMarked, wentOn, startedHidden, relinkRan>>
vars == <<st, hold, holdDisk, moved, movedDisk, check, rule, room, loaded,
          marks, marksDisk, adding, removing, ctl, poll, startAll, queued, by, ran, lost, tookMarked, wentOn, startedHidden,
          relinkRan>>

NoStartAll == [rows |-> {}, told |-> FALSE, paused |-> FALSE, hidden |-> {}]
Idle == [op |-> "idle", todo |-> {}, half |-> FALSE]
NoPoll == [on |-> FALSE, ran |-> {}, stale |-> FALSE]

Working == {"checking", "queued", "running"}
Relinking == {"relinkRust", "relinkClear", "relinkClearQ", "relinkPause"}
Waiting == {"needsLink", "needsLinkMarked"}
Held == {"pausedRule", "pausedStorage"}

TypeOK ==
  /\ st \in [Items -> {"none", "gone", "error", "pausedYou", "needsLink", "needsLinkMarked", "stuck"} \cup Working \cup Held]
  /\ hold \in [Items -> BOOLEAN] /\ holdDisk \in [Items -> BOOLEAN]
  /\ moved \in [Items -> BOOLEAN] /\ movedDisk \in [Items -> BOOLEAN]
  /\ check \in [Items -> {"no", "found", "holdOff"}]
  /\ rule \in BOOLEAN /\ room \in BOOLEAN /\ loaded \in BOOLEAN
  /\ marks \subseteq Items /\ marksDisk \subseteq Items
  /\ adding \in [Items -> {"no", "queued", "plain"} \cup Relinking]
  /\ removing \in [Items -> {"no", "mark", "rust"}]
  /\ ctl \in [op : {"idle", "clear", "start", "retryClear", "retry", "retryResume", "pause", "resumeAll"},
              todo : SUBSET Items, half : BOOLEAN]
  /\ poll \in [on : BOOLEAN, ran : SUBSET Items, stale : BOOLEAN]
  /\ startAll \in [rows : SUBSET Items, told : BOOLEAN, paused : BOOLEAN, hidden : SUBSET Items]
  /\ queued \in [Items -> BOOLEAN] /\ ran \in [Items -> BOOLEAN] /\ lost \in [Items -> BOOLEAN]
  /\ by \in [Items -> {"nobody", "hand", "all"}]
  /\ tookMarked \in BOOLEAN /\ wentOn \in BOOLEAN /\ startedHidden \in BOOLEAN /\ relinkRan \in BOOLEAN
  /\ FIXES \subseteq AllFixes /\ WORLD \in {"changes", "still"}

Init ==
  /\ st = [i \in Items |-> "none"]
  /\ hold = [i \in Items |-> FALSE] /\ holdDisk = hold
  /\ moved = [i \in Items |-> FALSE] /\ movedDisk = moved
  /\ check = [i \in Items |-> "no"]
  /\ rule = FALSE /\ room = TRUE /\ loaded = TRUE
  /\ marks = {} /\ marksDisk = {}
  /\ adding = [i \in Items |-> "no"] /\ removing = [i \in Items |-> "no"]
  /\ ctl = Idle /\ poll = NoPoll /\ startAll = NoStartAll
  /\ queued = [i \in Items |-> FALSE] /\ by = [i \in Items |-> "nobody"]
  /\ ran = [i \in Items |-> FALSE] /\ lost = [i \in Items |-> FALSE]
  /\ tookMarked = FALSE /\ wentOn = FALSE /\ startedHidden = FALSE /\ relinkRan = FALSE

\* ---- helpers ----

\* Link downloads are saved in one list and torrents in another; a save writes the whole list it belongs to.
SameList(i, j) == (i \in Links) = (j \in Links)
Saves(i) ==
  /\ holdDisk' = [j \in Items |-> IF SameList(i, j) THEN hold'[j] ELSE holdDisk[j]]
  /\ movedDisk' = [j \in Items |-> IF SameList(i, j) THEN moved'[j] ELSE movedDisk[j]]
NoSave == UNCHANGED <<holdDisk, movedDisk>>

There(i) == st[i] \notin {"none", "gone"}
InList(i) == There(i) /\ (i \in Links \/ loaded)

\* NotStarted.hasRun: bytes moved, or a state only a started item reaches. A link download can be "queued" from its
\* add alone, a torrent can't.
HasRun(i) == moved[i] \/ st[i] = "running" \/ (i \in Torrents /\ st[i] = "queued")

\* NotStarted.waits
Waits(i) == IF DESIGN = "zeroBytes" THEN st[i] = "pausedYou" /\ ~moved[i]
            ELSE i \in marks /\ ~HasRun(i)

\* The row sits under Not started (NotStarted.shows).
Shown(i) == InList(i) /\ st[i] = "pausedYou" /\ Waits(i)

\* With the fix, a call that touches both Rust and the mark waits for another such call to end. Giving a waiting download
\* its link reads the network, so it runs outside that lock and keeps nobody waiting.
Busy == (\E i \in Items : adding[i] \in {"queued", "plain"} \/ removing[i] # "no") \/ ctl.op \notin {"idle", "pause"}
MayTouchBoth == "oneLock" \in FIXES => ~Busy

\* ---- adding and removing (any worker thread) ----

\* nativeAddTorrent / nativeAddDownload with paused when q. A link download a rule already stops is never checked: it is
\* saved paused, by you when it was queued. Any other goes to its first link check.
AddNative(i, q) ==
  /\ MayTouchBoth
  /\ st[i] = "none" /\ adding[i] = "no"
  /\ i \in Torrents => loaded
  /\ st' = [st EXCEPT ![i] = IF i \in Torrents THEN (IF q THEN "pausedYou" ELSE "queued")
                             ELSE IF rule THEN (IF q THEN "pausedYou" ELSE "pausedRule")
                             ELSE "checking"]
  /\ hold' = [hold EXCEPT ![i] = q /\ i \in Links /\ ~rule]
  /\ moved' = [moved EXCEPT ![i] = FALSE]
  /\ Saves(i)
  /\ adding' = [adding EXCEPT ![i] = IF q THEN "queued" ELSE "plain"]
  /\ queued' = [queued EXCEPT ![i] = q]
  /\ by' = [by EXCEPT ![i] = "nobody"]
  /\ ran' = [ran EXCEPT ![i] = FALSE]
  /\ lost' = [lost EXCEPT ![i] = FALSE]
  /\ UNCHANGED <<check, rule, room, loaded, marks, marksDisk, removing, ctl, poll, startAll, tookMarked, wentOn, startedHidden,
                 relinkRan>>

\* NotStarted.onAdded: marks a queued add, drops a mark left under the same id for any other, and counts the add.
AddMark(i) ==
  /\ adding[i] \in {"queued", "plain"}
  /\ marks' = IF adding[i] = "queued" THEN marks \cup {i} ELSE marks \ {i}
  /\ adding' = [adding EXCEPT ![i] = "no"]
  /\ poll' = IF poll.on THEN [poll EXCEPT !.stale = TRUE] ELSE poll
  /\ UNCHANGED <<rust, world, marksDisk, removing, ctl, startAll, story>>

ClearMark(i) == marks' = marks \ {i} /\ UNCHANGED marksDisk
ClearMarkNow(i) == marks' = marks \ {i} /\ marksDisk' = marks'   \* the fix: commit() and not apply()

\* nativeDelete / nativeRemoveDownload
RustRemoves(i) ==
  /\ st' = [st EXCEPT ![i] = IF i \in Links THEN "gone" ELSE "none"]
  /\ hold' = [hold EXCEPT ![i] = FALSE]
  /\ moved' = [moved EXCEPT ![i] = FALSE]
  /\ Saves(i)
  /\ queued' = [queued EXCEPT ![i] = FALSE]
  /\ by' = [by EXCEPT ![i] = "nobody"]
  /\ ran' = [ran EXCEPT ![i] = FALSE]
  /\ lost' = [lost EXCEPT ![i] = FALSE]
  /\ UNCHANGED <<check, tookMarked, wentOn, startedHidden, relinkRan>>

\* Rust first, then the mark (forgetPausedByAll -> NotStarted.clear). With the fix, the other way round.
YouRemove(i) ==
  /\ MayTouchBoth
  /\ InList(i) /\ removing[i] = "no"
  /\ IF "clearFirst" \in FIXES
       THEN /\ ClearMarkNow(i)
            /\ removing' = [removing EXCEPT ![i] = "rust"]
            /\ UNCHANGED <<rust, story>>
       ELSE /\ RustRemoves(i)
            /\ removing' = [removing EXCEPT ![i] = "mark"]
            /\ UNCHANGED <<marks, marksDisk>>
  /\ UNCHANGED <<world, adding, ctl, poll, startAll>>

RemoveGoesOn(i) ==
  /\ \/ removing[i] = "mark" /\ ClearMark(i) /\ UNCHANGED <<rust, story>>
     \/ removing[i] = "rust" /\ RustRemoves(i) /\ UNCHANGED <<marks, marksDisk>>
  /\ removing' = [removing EXCEPT ![i] = "no"]
  /\ UNCHANGED <<world, adding, ctl, poll, startAll>>

\* ---- the first link check (run_probe) ----

\* The check went well. A held item is put in the queue and, two locks later, paused. The room is not checked for it.
CheckEnds(i) ==
  /\ st[i] = "checking" /\ check[i] = "no"
  /\ IF hold[i] /\ ~(DESIGN = "storagePause" /\ ~room)
       THEN IF "pauseInOneLock" \in FIXES
              THEN /\ st' = [st EXCEPT ![i] = "pausedYou"]
                   /\ hold' = [hold EXCEPT ![i] = FALSE]
                   /\ UNCHANGED check
              ELSE /\ st' = [st EXCEPT ![i] = "queued"]
                   /\ check' = [check EXCEPT ![i] = "found"]
                   /\ UNCHANGED hold
       ELSE /\ st' = [st EXCEPT ![i] = IF room THEN "queued" ELSE "pausedStorage"]
            /\ UNCHANGED <<hold, check>>
  /\ UNCHANGED moved
  /\ Saves(i)
  /\ UNCHANGED <<world, kotlin, story>>

\* The check met a link that needs a login: the download waits for its link and keeps its hold (run_probe's
\* needs-link arm), so the first check's result is still owed.
CheckWantsLink(i) ==
  /\ i \in Links /\ st[i] = "checking" /\ check[i] = "no" /\ hold[i]
  /\ st' = [st EXCEPT ![i] = "needsLink"]
  /\ UNCHANGED <<hold, moved, check>>
  /\ Saves(i)
  /\ UNCHANGED <<world, kotlin, story>>

\* The hold is taken away, in memory only.
CheckDropsHold(i) ==
  /\ check[i] = "found"
  /\ check' = [check EXCEPT ![i] = "holdOff"]
  /\ hold' = [hold EXCEPT ![i] = FALSE]
  /\ NoSave
  /\ UNCHANGED <<st, moved, world, kotlin, story>>

CheckPauses(i) ==
  /\ check[i] = "holdOff"
  /\ check' = [check EXCEPT ![i] = "no"]
  /\ st' = [st EXCEPT ![i] = IF @ \in Working \cup Held THEN "pausedYou" ELSE @]
  /\ UNCHANGED <<hold, moved>>
  /\ Saves(i)
  /\ UNCHANGED <<world, kotlin, story>>

\* The server didn't answer, or answered with an error.
CheckFails(i) ==
  /\ st[i] = "checking" /\ check[i] = "no"
  /\ st' = [st EXCEPT ![i] = "error"]
  /\ UNCHANGED <<hold, moved, check>>
  /\ Saves(i)
  /\ UNCHANGED <<world, kotlin, story>>

\* ---- Rust on its own: rules, room, the queue ----

RuleChanges == WORLD = "changes" /\ rule' = ~rule /\ UNCHANGED <<rust, room, loaded, kotlin, story>>
RoomChanges == WORLD = "changes" /\ room' = ~room /\ UNCHANGED <<rust, rule, loaded, kotlin, story>>

\* A pause Rust lifts by itself (GovBlock, UserRetryBlocked). With the fix a held item is paused by you instead.
PauseFor(i, why) ==
  IF hold[i] /\ "holdBeatsRule" \in FIXES
    THEN st' = [st EXCEPT ![i] = "pausedYou"] /\ hold' = [hold EXCEPT ![i] = FALSE]
    ELSE st' = [st EXCEPT ![i] = why] /\ UNCHANGED hold

RuleBlocks(i) ==
  /\ rule /\ st[i] \in Working
  /\ PauseFor(i, "pausedRule")
  /\ UNCHANGED <<moved, check>>
  /\ Saves(i)
  /\ UNCHANGED <<world, kotlin, story>>

RuleClears(i) ==
  /\ ~rule /\ st[i] = "pausedRule"
  /\ st' = [st EXCEPT ![i] = IF room THEN "queued" ELSE "pausedStorage"]
  /\ UNCHANGED <<hold, moved, check>>
  /\ Saves(i)
  /\ UNCHANGED <<world, kotlin, story>>

StorageClears(i) ==
  /\ room /\ st[i] = "pausedStorage"
  /\ st' = [st EXCEPT ![i] = "queued"]
  /\ UNCHANGED <<hold, moved, check>>
  /\ Saves(i)
  /\ UNCHANGED <<world, kotlin, story>>

\* A slot is free. start_lock keeps this out while a link check is pausing an item.
QueueStarts(i) ==
  /\ st[i] = "queued" /\ ~rule /\ check[i] = "no"
  /\ i \in Torrents => loaded
  /\ st' = [st EXCEPT ![i] = "running"]
  /\ UNCHANGED <<hold, moved, check>>
  /\ Saves(i)
  /\ UNCHANGED <<world, kotlin, story>>

BytesArrive(i) ==
  /\ st[i] = "running" /\ ~moved[i]
  /\ moved' = [moved EXCEPT ![i] = TRUE]
  /\ ran' = [ran EXCEPT ![i] = queued[i]]
  /\ NoSave
  /\ UNCHANGED <<st, hold, check, world, kotlin, queued, by, lost, tookMarked, wentOn, startedHidden, relinkRan>>

\* Another item's change, or the save every 30 seconds, writes the list with what is in memory now.
ListSaved(i) ==
  /\ hold[i] # holdDisk[i] \/ moved[i] # movedDisk[i]
  /\ UNCHANGED <<hold, moved>>
  /\ Saves(i)
  /\ UNCHANGED <<st, check, world, kotlin, story>>

\* ---- taps and auto-retry (the maglev-control thread) ----

\* Who started it only matters for an item added with Add to queue, and the first start by hand settles it.
StartedBy(i, who) == by' = [by EXCEPT ![i] = IF ~queued[i] \/ @ = "hand" THEN @ ELSE who]

\* Rust's resume. During a link check it only takes the hold away, in memory. Else it queues the item, or holds it for
\* room, which ends by itself.
\* A wait for its link with a pause kept for it (`resume_paused`) only loses that mark, saved: nothing runs before its link.
ResumeNative(i, who) ==
  /\ check[i] = "no"
  /\ IF InList(i) /\ st[i] = "needsLinkMarked"
       THEN /\ st' = [st EXCEPT ![i] = "needsLink"]
            /\ UNCHANGED <<hold, moved, by>>
            /\ Saves(i)
     ELSE IF ~InList(i) \/ st[i] \in {"error", "running"} \cup Waiting
       THEN UNCHANGED <<st, hold, holdDisk, moved, movedDisk, by>>
       ELSE /\ StartedBy(i, who)
            /\ UNCHANGED moved
            /\ IF st[i] \in {"checking", "queued"}
                 THEN hold' = [hold EXCEPT ![i] = FALSE] /\ UNCHANGED st /\ NoSave
                 ELSE /\ st' = [st EXCEPT ![i] = IF room THEN "queued" ELSE "pausedStorage"]
                      /\ UNCHANGED hold
                      /\ Saves(i)
  /\ UNCHANGED check

\* A start by hand (resumeTorrent, resumeDownload): Rust first, then the mark. With the fix, the other way round.
StartByHand(i) ==
  /\ ctl = Idle /\ MayTouchBoth /\ InList(i)
  /\ IF "clearFirst" \in FIXES
       THEN /\ ClearMarkNow(i)
            /\ StartedBy(i, "hand")
            /\ ctl' = [Idle EXCEPT !.op = "start", !.todo = {i}]
            /\ UNCHANGED rust
       ELSE /\ ResumeNative(i, "hand")
            /\ ctl' = [Idle EXCEPT !.op = "clear", !.todo = {i}]
            /\ UNCHANGED <<marks, marksDisk>>
  /\ UNCHANGED <<world, adding, removing, poll, queued, ran, lost, tookMarked>>

\* Resume on the row, the page or the notification.
YouStart(i) ==
  /\ st[i] \in {"checking", "pausedYou"} \cup Held
  /\ StartByHand(i)
  /\ UNCHANGED <<startAll, wentOn, startedHidden, relinkRan>>

\* Start all takes the rows under Not started as they are now...
YouStartAll ==
  /\ startAll = NoStartAll
  /\ LET S == {i \in Items : Shown(i)} IN S # {} /\ startAll' = [NoStartAll EXCEPT !.rows = S]
  /\ UNCHANGED <<rust, world, marks, marksDisk, adding, removing, ctl, poll, story>>

\* ...and starts them one at a time, each once the one before is done. It looks for a Pause all before each row.
StartAllGoesOn(i) ==
  /\ ctl = Idle /\ i \in startAll.rows
  /\ IF startAll.told /\ DESIGN # "startAllGoesOn"
       THEN startAll' = NoStartAll /\ UNCHANGED <<rust, world, marks, marksDisk, adding, removing, ctl, poll, story>>
       ELSE /\ startAll' = IF startAll.rows = {i} THEN NoStartAll ELSE [startAll EXCEPT !.rows = @ \ {i}]
            /\ IF InList(i) /\ ~(i \in startAll.hidden /\ "leavingSkipped" \in FIXES)
                 THEN StartByHand(i) /\ wentOn' = (wentOn \/ startAll.paused)
                      /\ startedHidden' = (startedHidden \/ i \in startAll.hidden) /\ UNCHANGED relinkRan
                 ELSE UNCHANGED <<rust, world, marks, marksDisk, adding, removing, ctl, poll, story>>

\* You remove a row Start all has not reached yet: it is hidden at once, and deleted when the Undo window ends (YouRemove).
HideRow(i) ==
  /\ i \in startAll.rows /\ i \notin startAll.hidden
  /\ startAll' = [startAll EXCEPT !.hidden = @ \cup {i}]
  /\ UNCHANGED <<rust, world, marks, marksDisk, adding, removing, ctl, poll, story>>

StartGoesOn(i) ==
  /\ i \in ctl.todo
  /\ \/ /\ ctl.op = "clear"
        /\ ClearMark(i)
        /\ UNCHANGED <<rust, by>>
     \/ /\ ctl.op = "start"
        /\ ResumeNative(i, "hand")
        /\ UNCHANGED <<marks, marksDisk>>
  /\ ctl' = Idle
  /\ UNCHANGED <<world, adding, removing, poll, startAll, queued, ran, lost, tookMarked, wentOn, startedHidden, relinkRan>>

\* Rust's retry of a failed item. The hold stays, so a queued add's new check ends paused too.
RetryNative(i) ==
  /\ IF rule \/ ~room THEN PauseFor(i, IF rule THEN "pausedRule" ELSE "pausedStorage")
     ELSE st' = [st EXCEPT ![i] = "checking"] /\ UNCHANGED hold
  /\ UNCHANGED <<moved, check>>
  /\ Saves(i)

\* Try again: the retry, then the mark, then a resume when there was a mark and the retry wasn't held for room.
YouRetry(i) ==
  /\ ctl = Idle /\ MayTouchBoth
  /\ st[i] = "error"
  /\ IF "clearFirst" \in FIXES
       THEN /\ ClearMarkNow(i)
            /\ StartedBy(i, "hand")
            /\ ctl' = [op |-> "retry", todo |-> {i}, half |-> i \in marks]
            /\ UNCHANGED rust
       ELSE /\ RetryNative(i)
            /\ StartedBy(i, "hand")
            /\ ctl' = [op |-> "retryClear", todo |-> {i}, half |-> rule \/ room]
            /\ UNCHANGED <<marks, marksDisk>>
  /\ UNCHANGED <<world, adding, removing, poll, startAll, queued, ran, lost, tookMarked, wentOn, startedHidden, relinkRan>>

RetryGoesOn(i) ==
  /\ i \in ctl.todo
  /\ \/ /\ ctl.op = "retryClear"
        /\ ClearMark(i)
        /\ ctl' = IF i \in marks /\ ctl.half THEN [Idle EXCEPT !.op = "retryResume", !.todo = {i}] ELSE Idle
        /\ UNCHANGED <<rust, by>>
     \/ /\ ctl.op = "retry"
        /\ IF st[i] = "error" THEN RetryNative(i) ELSE UNCHANGED rust
        /\ UNCHANGED by
        /\ ctl' = IF ctl.half THEN [Idle EXCEPT !.op = "retryResume", !.todo = {i}] ELSE Idle
        /\ UNCHANGED <<marks, marksDisk>>
     \/ /\ ctl.op = "retryResume"
        /\ ResumeNative(i, "hand")
        /\ ctl' = Idle
        /\ UNCHANGED <<marks, marksDisk>>
  /\ UNCHANGED <<world, adding, removing, poll, startAll, queued, ran, lost, tookMarked, wentOn, startedHidden, relinkRan>>

\* ---- the same link added again while its download waits for it (giveWaitingLink) ----

\* Rust takes the link (refresh_url). Added with Add to queue and the fix: the hold goes on with the link and comes off
\* with the pause by you, both under start_lock, so the queue can't start it in between (and a list saved in between
\* restores it paused). Before the fix: it goes back in the queue, and Kotlin pauses it afterwards.
\* A plain link given to a download that still holds its hold from the first check (a held add whose check ended on a
\* link that needs a login): after the fix the hold goes with the link and it starts. Before it, hold_after_link found
\* the hold and paused it, leaving a paused row that is not under Not started ("stuck").
\* A plain link given to a download you had paused before the restart that lost its link (resume_paused): after the fix
\* the plain add tells Rust it is a start (`start`), and it starts. Before it, Rust paused it again, as it does for the
\* app's own page read, and the row was stuck the same way.
\* `over`: the wait holds bytes the link it had sent whole with nothing to prove they are the same file (`unproven`), and
\* this is that same link, so Rust starts over on it from 0 in the same step (`start_over_with`). With the fix, added with
\* Add to queue it starts over paused by you, marked or not. Before it, only a marked wait (one you had paused before the
\* restart that lost its link) did; an unmarked one started over and ran.
RelinkNative(i, q, over) ==
  /\ st' = [st EXCEPT ![i] = IF q /\ over /\ st[i] = "needsLink" /\ "relinkOverHeld" \notin FIXES THEN "queued"
                             ELSE IF q /\ "relinkHeld" \in FIXES THEN "pausedYou"
                             ELSE IF ~q /\ hold[i] /\ "relinkPlainStarts" \notin FIXES THEN "stuck"
                             ELSE IF ~q /\ st[i] = "needsLinkMarked" /\ "relinkMarkStarts" \notin FIXES THEN "stuck"
                             ELSE "queued"]
  /\ hold' = [hold EXCEPT ![i] = FALSE]
  /\ UNCHANGED moved
  /\ Saves(i)

\* Added plainly it is a start by hand; with Add to queue it is not. Before the fix Rust goes first, then the mark is
\* cleared (apply()), then a queued one is paused. With the fix a queued one keeps its mark and is done in Rust's one step,
\* and a plain one clears its mark on disk (commit()) before Rust starts it. It runs off the Not started lock: the refresh
\* reads the network.
RelinkTap(i, q, over) ==
  /\ i \in Links /\ st[i] \in Waiting /\ adding[i] = "no" /\ removing[i] = "no"
  /\ relinkRan' = (relinkRan \/ (q /\ over /\ st[i] = "needsLink" /\ "relinkOverHeld" \notin FIXES))
  /\ IF "relinkKeepsMark" \in FIXES
       THEN IF q
              THEN /\ RelinkNative(i, TRUE, over)
                   /\ adding' = [adding EXCEPT ![i] = IF "relinkHeld" \in FIXES THEN "no" ELSE "relinkPause"]
                   /\ UNCHANGED <<marks, marksDisk, by>>
              ELSE /\ ClearMarkNow(i)
                   /\ StartedBy(i, "hand")
                   /\ adding' = [adding EXCEPT ![i] = "relinkRust"]
                   /\ UNCHANGED <<st, hold, holdDisk, movedDisk>>
       ELSE /\ RelinkNative(i, q, over)
            /\ IF q THEN UNCHANGED by ELSE StartedBy(i, "hand")
            /\ adding' = [adding EXCEPT ![i] = IF q THEN "relinkClearQ" ELSE "relinkClear"]
            /\ UNCHANGED <<marks, marksDisk>>
  /\ UNCHANGED <<moved, check, world, removing, ctl, poll, startAll, queued, ran, lost, tookMarked, wentOn, startedHidden>>

\* A wait that holds bytes may be on the link it had (`over`, see RelinkNative); one with none never is.
YouRelink(i, q) == \E over \in IF moved[i] THEN BOOLEAN ELSE {FALSE} : RelinkTap(i, q, over)

RelinkGoesOn(i) ==
  /\ \/ /\ adding[i] = "relinkRust"
        /\ IF st[i] \in Waiting THEN RelinkNative(i, FALSE, FALSE) ELSE UNCHANGED <<st, hold, holdDisk, movedDisk>>
        /\ adding' = [adding EXCEPT ![i] = "no"]
        /\ UNCHANGED <<marks, marksDisk>>
     \/ /\ adding[i] \in {"relinkClear", "relinkClearQ"}
        /\ ClearMark(i)
        /\ adding' = [adding EXCEPT ![i] = IF @ = "relinkClearQ" THEN "relinkPause" ELSE "no"]
        /\ UNCHANGED <<st, hold, holdDisk, movedDisk>>
     \/ /\ adding[i] = "relinkPause"
        /\ st' = [st EXCEPT ![i] = IF @ \in Working \cup Held THEN "pausedYou" ELSE @]
        /\ UNCHANGED <<hold, moved>>
        /\ Saves(i)
        /\ adding' = [adding EXCEPT ![i] = "no"]
        /\ UNCHANGED <<marks, marksDisk>>
  /\ UNCHANGED <<moved, check, world, removing, ctl, poll, startAll, story>>

\* AutoRetryWorker -> autoRetryDownload: one call, and nobody tapped anything. It waits while a rule is on.
AutoRetry(i) ==
  /\ ctl = Idle /\ st[i] = "error" /\ ~rule
  /\ RetryNative(i)
  /\ UNCHANGED <<world, kotlin, story>>

CanPause(i) == InList(i) /\ st[i] \in Working \cup Held

YouPause(i) ==
  /\ ctl = Idle /\ CanPause(i)
  /\ ctl' = [Idle EXCEPT !.op = "pause", !.todo = {i}]
  /\ UNCHANGED <<rust, world, marks, marksDisk, adding, removing, poll, startAll, story>>

\* Pause all takes every item that works or that a rule holds, as the list shows it, and every link download waiting for
\* its link: Rust's pause of a wait is the saved mark that keeps a pause (`resume_paused`), so the link it takes next leaves
\* it paused, unless that link is added again plainly. The button in the app also tells a running Start all (pauseAlls).
\* The one on the notification or the tile goes to Kotlin, and the app isn't told. Stop Maglev pauses the same way.
WaitsForLink(i) == InList(i) /\ i \in Links /\ st[i] \in Waiting
YouPauseAll(inApp) ==
  /\ ctl = Idle
  /\ LET S == {i \in Items : CanPause(i) \/ WaitsForLink(i)}
     IN /\ S # {} \/ startAll # NoStartAll
        /\ ctl' = IF S = {} THEN Idle ELSE [Idle EXCEPT !.op = "pause", !.todo = S]
  /\ startAll' = IF startAll = NoStartAll THEN startAll
                 ELSE [startAll EXCEPT !.paused = TRUE, !.told = @ \/ inApp \/ "pauseAllTold" \in FIXES]
  /\ UNCHANGED <<rust, world, marks, marksDisk, adding, removing, poll, story>>

\* A link download first loses its hold, in memory, and is paused in the next lock.
PauseGoesOn(i) ==
  /\ ctl.op = "pause" /\ i \in ctl.todo
  /\ UNCHANGED moved
  /\ IF i \in Links /\ ~ctl.half /\ CanPause(i) /\ "pauseInOneLock" \notin FIXES
       THEN /\ hold' = [hold EXCEPT ![i] = FALSE]
            /\ ctl' = [ctl EXCEPT !.todo = {i}, !.half = TRUE]
            /\ NoSave
            /\ UNCHANGED st
       ELSE /\ st' = [st EXCEPT ![i] = IF CanPause(i) THEN "pausedYou" ELSE IF WaitsForLink(i) THEN "needsLinkMarked" ELSE @]
            /\ hold' = [hold EXCEPT ![i] = @ /\ ~CanPause(i)]
            /\ ctl' = IF ctl.todo = {i} THEN Idle ELSE [ctl EXCEPT !.todo = @ \ {i}, !.half = FALSE]
            /\ Saves(i)
  /\ UNCHANGED <<check, world, marks, marksDisk, adding, removing, poll, startAll, story>>

\* Resume all reads the list, then the marks, and picks every item paused by you that doesn't wait for its first start,
\* and every wait for a link with a pause kept for it, whose mark goes (ResumeNative).
YouResumeAll ==
  /\ ctl = Idle /\ MayTouchBoth
  /\ LET S == {i \in Items : InList(i) /\ ((st[i] = "pausedYou" /\ (DESIGN = "resumeAllTakesAll" \/ ~Waits(i)))
                                            \/ (st[i] = "needsLinkMarked" /\ ~Waits(i)))}
     IN S # {} /\ ctl' = [Idle EXCEPT !.op = "resumeAll", !.todo = S]
  /\ UNCHANGED <<rust, world, marks, marksDisk, adding, removing, poll, startAll, story>>

\* ...then resumes them one by one.
ResumeAllGoesOn(i) ==
  /\ ctl.op = "resumeAll" /\ i \in ctl.todo
  /\ ResumeNative(i, "all")
  /\ tookMarked' = (tookMarked \/ (i \in marks /\ Shown(i)))
  /\ ctl' = IF ctl.todo = {i} THEN Idle ELSE [ctl EXCEPT !.todo = @ \ {i}]
  /\ UNCHANGED <<world, marks, marksDisk, adding, removing, poll, startAll, queued, ran, lost, wentOn, startedHidden, relinkRan>>

\* ---- the poll (its own thread) ----

\* It notes how many adds there were and reads the list. Two steps in the code, but an add between them only makes the
\* poll leave the marks alone.
PollReads ==
  /\ ~poll.on
  /\ poll' = [on |-> TRUE, stale |-> FALSE,
              ran |-> {i \in Items : InList(i) /\ HasRun(i)}]
  /\ UNCHANGED <<rust, world, marks, marksDisk, adding, removing, ctl, startAll, story>>

\* NotStarted.settle: drops the marks of items that ran. A mark whose item is still gone goes after 120 polls in a row,
\* so at any poll here. An add since the list was read leaves everything to the next poll.
PollSettles ==
  /\ poll.on
  /\ \E swept \in IF DESIGN = "dropMissingAtOnce" THEN {{i \in Items : ~InList(i)}} ELSE {{}, {i \in Items : ~There(i)}} :
       marks' = IF poll.stale /\ DESIGN # "noAddsGuard" THEN marks ELSE marks \ (poll.ran \cup swept)
  /\ poll' = NoPoll
  /\ UNCHANGED <<rust, world, marksDisk, adding, removing, ctl, startAll, story>>

MarksWritten ==
  /\ marks # marksDisk
  /\ marksDisk' = marks
  /\ UNCHANGED <<rust, world, marks, adding, removing, ctl, poll, startAll, story>>

\* ---- Android closes Maglev, and it starts again ----

\* Rust's restore: what worked goes back in the queue, a held link download comes back paused by you, and the hold is
\* dropped from every item, also from one whose check had failed. A link download whose link needed what lived in memory
\* only (a signed query, a cookie) waits for that link again (SecretsLost), unless it is in error. One you had paused
\* keeps the pause as a saved mark while it waits (resume_paused).
MaglevRestarts ==
  /\ \E expired \in SUBSET {i \in Links : st[i] \in Working \cup Held \cup {"pausedYou"}} :
       st' = [i \in Items |-> IF i \in expired THEN (IF st[i] = "pausedYou" THEN "needsLinkMarked" ELSE "needsLink")
                              ELSE IF st[i] \in Working THEN (IF holdDisk[i] THEN "pausedYou" ELSE "queued") ELSE st[i]]
  /\ hold' = [i \in Items |-> "holdKept" \in FIXES /\ holdDisk[i] /\ st[i] = "error"]
  /\ holdDisk' = hold'
  /\ moved' = movedDisk /\ UNCHANGED movedDisk
  /\ check' = [i \in Items |-> "no"]
  /\ loaded' = FALSE
  /\ marks' = marksDisk /\ UNCHANGED marksDisk
  /\ adding' = [i \in Items |-> "no"] /\ removing' = [i \in Items |-> "no"]
  /\ ctl' = Idle /\ poll' = NoPoll /\ startAll' = NoStartAll
  /\ lost' = [i \in Items |-> lost[i] \/ (/\ There(i) /\ queued[i] /\ by[i] = "nobody"
                                          /\ i \notin marksDisk
                                          /\ (i \in marks \/ adding[i] = "queued" \/ removing[i] = "rust"))]
  /\ UNCHANGED <<rule, room, queued, by, ran, tookMarked, wentOn, startedHidden, relinkRan>>

TorrentsLoad == ~loaded /\ loaded' = TRUE /\ UNCHANGED <<rust, rule, room, kotlin, story>>

Next ==
  \/ \E i \in Items :
       \/ AddNative(i, TRUE) \/ AddNative(i, FALSE) \/ AddMark(i)
       \/ YouRemove(i) \/ RemoveGoesOn(i)
       \/ CheckEnds(i) \/ CheckWantsLink(i) \/ CheckDropsHold(i) \/ CheckPauses(i) \/ CheckFails(i)
       \/ RuleBlocks(i) \/ RuleClears(i) \/ StorageClears(i)
       \/ QueueStarts(i) \/ BytesArrive(i) \/ ListSaved(i)
       \/ YouStart(i) \/ StartGoesOn(i) \/ YouRetry(i) \/ RetryGoesOn(i) \/ AutoRetry(i)
       \/ StartAllGoesOn(i) \/ HideRow(i) \/ YouPause(i) \/ PauseGoesOn(i) \/ ResumeAllGoesOn(i)
       \/ YouRelink(i, TRUE) \/ YouRelink(i, FALSE) \/ RelinkGoesOn(i)
  \/ YouStartAll \/ YouPauseAll(TRUE) \/ YouPauseAll(FALSE) \/ YouResumeAll
  \/ PollReads \/ PollSettles \/ MarksWritten
  \/ RuleChanges \/ RoomChanges
  \/ MaglevRestarts \/ TorrentsLoad

Spec == Init /\ [][Next]_vars

\* ---- Rules ----

\* An item added with Add to queue never transfers before somebody taps something, mark or no mark.
NeverStartsByItself ==
  \A i \in Items : (queued[i] /\ st[i] = "running") => by[i] # "nobody"

\* Only its own Resume, Try again or Start all starts it. The one exception is an item whose mark was lost because
\* Maglev closed during the add: that is an ordinary paused item, so Resume all starts it.
QueuedWaitsForYou ==
  \A i \in Items : (queued[i] /\ st[i] = "running" /\ ~lost[i]) => by[i] = "hand"

\* Resume all never starts an item that is marked and waits.
ResumeAllSkipsMarked == ~tookMarked

\* What the list shows as Not started was added with Add to queue and has moved no bytes since. While an add is still
\* between its two writes, a mark left from an earlier item may show; the second write drops it.
NotStartedIsTrue == \A i \in Items : (Shown(i) /\ adding[i] = "no") => (queued[i] /\ ~ran[i])

\* An item whose mark was lost because Maglev closed stays paused until you start it: it doesn't run and isn't about to.
LostMarkStaysPaused ==
  \A i \in Items : (lost[i] /\ by[i] = "nobody") => st[i] \notin {"queued", "running"} \cup Held

\* Once you tap Pause all, a Start all that was still running starts no more rows.
PauseAllEndsStartAll == ~wentOn

\* Start all starts no row you removed after you tapped it, even one still hidden for Undo.
RemovedRowNotStarted == ~startedHidden

\* A link added plainly to a download that waited for its link starts it: it is never left paused with no Not started mark.
PlainRelinkRuns == \A i \in Items : st[i] # "stuck"

\* A link added again with Add to queue never starts the download that waited for it, also when it starts over on it.
QueuedRelinkStaysPaused == ~relinkRan
=============================================================================

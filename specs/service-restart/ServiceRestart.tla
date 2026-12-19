--------------------------- MODULE ServiceRestart ---------------------------
(* Models the background foreground service, EngineHost lifecycle and headless
   restart rules across process death:
     - MaglevTorrentService.kt (START_STICKY, notification actions, the feed drain)
     - VideoWork.kt, PlaylistQueue.kt, VideoJobs.kt (video work a Stop Maglev holds)
     - MaglevTileService.kt (Quick Settings tile Pause all / Resume all)
     - EngineHost.kt (lifecycleLock, shutdownEpoch, driveService, headlessStart,
       engineReadyForAction, setWanted)
     - RestartPolicy.kt (RestartPolicy.decide)
     - EngineHost.startQueued (Start all on the Not started rows, against Stop Maglev)

   After Android kills the process, a sticky restart, a schedule alarm, a
   Shut down tap, and a notification/tile Pause all or Resume all tap can race.
   The rules below ensure a user shutdown stays stopped headlessly, Pause all
   holds every transfer (including ones a rule or the schedule had paused) until
   Resume all, Pause all stays stopped after process death, a schedule hold keeps
   the service down, no orphan foreground service stays up without an engine, and a
   poll never leaves a torrent marked "SD card isn't there" while the card is back. *)

CONSTANTS
  DESIGN  \* "fixed", "holdClearsPaused", "skipRulePaused", "skipParked", "noMountRecheck",
          \* "noEpochGuard", "noIntentFlags", "resumeHandPaused", "drainIgnoresStopping",
          \* "liftHoldOnFailedPause", "resumeKeepsShutdown", "videoIgnoresStop", "handOffUnheld",
          \* "heldOutlivesItem" or "pendingPauseCounts"

VARIABLES
  process,         \* "alive" or "dead"
  app,             \* "front", "back" or "closed"
  engine,          \* "stopped" or "running" (EngineHost.initialized)
  service,         \* "stopped" or "foreground" (MaglevTorrentService)
  hasActive,       \* persisted: any downloading / seeding / queued / resolving transfer
  hasRulePaused,   \* persisted: any transfer paused by a governance rule (Wi-Fi, VPN, battery, offline, ...)
  hasUserPaused,   \* persisted: any transfer Pause all stopped (its key is in paused_by_all)
  hasHandPaused,   \* persisted: any transfer you paused yourself, one at a time (not in paused_by_all)
  handRunByAll,    \* ghost: Resume all started a transfer you had paused by hand
  hasSchedPaused,  \* persisted: any transfer paused by the schedule
  wanted,          \* persisted KEY_WANTED (service_wanted)
  userShutdown,    \* persisted KEY_USER_SHUTDOWN (user_shutdown)
  userPausedAll,   \* persisted KEY_USER_PAUSED_ALL (user_paused_all)
  scheduleHeld,    \* persisted ScheduleManager.isHeld
  holdForPaused,   \* in-memory EngineHost.holdForPaused
  queuedHeadless,  \* pending headlessStart coroutine: "none", "fresh", "stale"
  pausedAllIntent, \* ghost: user tapped Pause all and has not tapped Resume all or added work since
  card,            \* physical: the SD card is "in" or "out"
  sd,              \* persisted: one transfer on the SD card: "none", "active", "gone" (storage_unavailable,
                   \* counts as rule work), "user" (paused by you), "userGone" (paused by you, tag still set)
  polledStale,     \* ghost: the last poll ran with the card in and left the SD transfer tagged as gone
  hasParked,       \* persisted: a finished transfer parked (COMPLETED, no tag) because every seed slot is taken
  stopPending,     \* persisted KEY_STOP_PENDING: Stop Maglev found no engine, so the next engine start pauses first
  stopIntent,      \* ghost: you tapped Stop Maglev and have not started anything since
  stoppedByYou,    \* ghost: you tapped Stop Maglev and have not started Maglev again (opened it, tapped a feed
                   \* match's notice, Resume all)
  stopping,        \* in-memory EngineHost.stopping: a Stop Maglev between its pause and its shutdown
  startHeld,       \* in-memory EngineHost.startupHeldForStop: the engine runs but keeps Rust's startup hold, because
                   \* the pause Stop Maglev left for this start failed twice
  resumeTap,       \* a notification or tile Resume all whose engine start and resume have not run yet: "none",
                   \* "fresh", or "stale" (Stop Maglev shut down since the tap)
  hasVideo,        \* persisted: a playlist queue or a video job with work left (VideoWork.busy)
  videoHeld,       \* persisted KEY_VIDEO_HELD (video_held_ids): Stop Maglev holds the video work until you resume it
  videoAdding,     \* a queue's or job's runner passed its hold check and is reading or adding (a read takes seconds)
  videoHandOff,    \* a job passed its hold check and hands a post's photos to a new playlist queue it is writing
  startAll,        \* Start all on the Not started rows (EngineHost.startQueued, one row here): "none", "fresh" (tapped,
                   \* its row not judged yet) or "resuming" (the row passed its check and its start has not landed yet)
  startAllCut      \* ghost: a Start all ended with no Pause all or Stop Maglev of yours since you tapped it

vars == <<process, app, engine, service, hasActive, hasRulePaused,
          hasUserPaused, hasSchedPaused, wanted, userShutdown,
          userPausedAll, scheduleHeld, holdForPaused, queuedHeadless,
          pausedAllIntent, card, sd, polledStale, hasParked, hasHandPaused, handRunByAll,
          stopPending, stopIntent, stoppedByYou, stopping, startHeld, resumeTap, hasVideo, videoHeld, videoAdding,
          videoHandOff, startAll, startAllCut>>

\* The variables most actions leave alone.
StopVars == <<stopping, startHeld, resumeTap, hasVideo, videoHeld, videoAdding, videoHandOff, startAll, startAllCut>>

TypeOK ==
  /\ process \in {"alive", "dead"}
  /\ app \in {"front", "back", "closed"}
  /\ engine \in {"stopped", "running"}
  /\ service \in {"stopped", "foreground"}
  /\ hasActive \in BOOLEAN
  /\ hasRulePaused \in BOOLEAN
  /\ hasUserPaused \in BOOLEAN
  /\ hasHandPaused \in BOOLEAN
  /\ handRunByAll \in BOOLEAN
  /\ hasSchedPaused \in BOOLEAN
  /\ wanted \in BOOLEAN
  /\ userShutdown \in BOOLEAN
  /\ userPausedAll \in BOOLEAN
  /\ scheduleHeld \in BOOLEAN
  /\ holdForPaused \in BOOLEAN
  /\ queuedHeadless \in {"none", "fresh", "stale"}
  /\ pausedAllIntent \in BOOLEAN
  /\ card \in {"in", "out"}
  /\ sd \in {"none", "active", "gone", "user", "userGone"}
  /\ polledStale \in BOOLEAN
  /\ hasParked \in BOOLEAN
  /\ stopPending \in BOOLEAN
  /\ stopIntent \in BOOLEAN
  /\ stoppedByYou \in BOOLEAN
  /\ stopping \in BOOLEAN
  /\ startHeld \in BOOLEAN
  /\ resumeTap \in {"none", "fresh", "stale"}
  /\ hasVideo \in BOOLEAN
  /\ videoHeld \in BOOLEAN
  /\ videoAdding \in BOOLEAN
  /\ videoHandOff \in BOOLEAN
  /\ startAll \in {"none", "fresh", "resuming"}
  /\ startAllCut \in BOOLEAN

\* The SD transfer counts in summarize as busy ("active") or as rule work ("gone").
SdWork == sd \in {"active", "gone"}

RealWork == hasActive \/ hasRulePaused \/ SdWork

\* summarize's pausedByUser: paused by you, by Pause all or by hand.
AnyUserPaused == hasUserPaused \/ hasHandPaused

\* StorageHealthDriver's media receiver is registered only while MaglevTorrentService exists.
ReceiverLive == process = "alive" /\ service = "foreground"

Init ==
  /\ process = "alive"
  /\ app = "front"
  /\ engine = "running"
  /\ service = "stopped"
  /\ hasActive = FALSE
  /\ hasRulePaused = FALSE
  /\ hasUserPaused = FALSE
  /\ hasHandPaused = FALSE
  /\ handRunByAll = FALSE
  /\ hasSchedPaused = FALSE
  /\ wanted = FALSE
  /\ userShutdown = FALSE
  /\ userPausedAll = FALSE
  /\ scheduleHeld = FALSE
  /\ holdForPaused = FALSE
  /\ queuedHeadless = "none"
  /\ pausedAllIntent = FALSE
  /\ card = "in"
  /\ sd = "none"
  /\ polledStale = FALSE
  /\ hasParked = FALSE
  /\ stopPending = FALSE
  /\ stopIntent = FALSE
  /\ stoppedByYou = FALSE
  /\ stopping = FALSE
  /\ startHeld = FALSE
  /\ resumeTap = "none"
  /\ hasVideo = FALSE
  /\ videoHeld = FALSE
  /\ videoAdding = FALSE
  /\ videoHandOff = FALSE
  /\ startAll = "none"
  /\ startAllCut = FALSE

\* pauseAll's effect on what is saved: every running, rule-paused, schedule-paused or parked transfer becomes paused
\* by you (its key goes in paused_by_all), user_paused_all is set and service_wanted cleared. Stop Maglev runs it
\* with the engine up; with no engine, the next engine start runs it before the startup hold lifts.
PauseEverything ==
  LET skipRule == DESIGN = "skipRulePaused"
      skipParked == DESIGN = "skipParked"
  IN /\ hasActive' = FALSE
     /\ hasRulePaused' = IF skipRule THEN hasRulePaused ELSE FALSE
     /\ hasSchedPaused' = IF skipRule THEN hasSchedPaused ELSE FALSE
     /\ hasParked' = IF skipParked THEN hasParked ELSE FALSE
     /\ hasUserPaused' = (hasUserPaused \/ hasActive \/ sd = "active"
                          \/ (~skipRule /\ (hasRulePaused \/ hasSchedPaused \/ sd = "gone"))
                          \/ (~skipParked /\ hasParked))
     /\ sd' = IF sd = "active" THEN "user"
              ELSE IF sd = "gone" /\ ~skipRule THEN "userGone"
              ELSE sd
     /\ wanted' = FALSE
     /\ userPausedAll' = TRUE

\* The pause a Stop Maglev left for the next start (stop_pending) ran: tried twice in startEngine, and again when you
\* open Maglev while the startup hold is kept. It worked: stop_pending is cleared and the startup hold lifts.
PendingPauseWorks ==
  /\ PauseEverything
  /\ stopPending' = FALSE
  /\ startHeld' = FALSE

\* It failed twice (the list or a pause failed): stop_pending stays and Rust keeps its startup hold, so nothing it
\* restored runs. The rejected "liftHoldOnFailedPause" design lifted the hold anyway.
PendingPauseFails ==
  /\ UNCHANGED <<hasActive, hasRulePaused, hasSchedPaused, hasUserPaused, sd, hasParked, wanted, userPausedAll,
                 stopPending>>
  /\ startHeld' = (DESIGN /= "liftHoldOnFailedPause")

\* Pause all counts (EngineHost.pauseAlls), and a Start all tapped before it ends at its next row with stopped: true. That
\* row's check does nothing else, so here it ends at once. Stop Maglev ends it too: in the code the Start all sees
\* `stopping` (set at the tap) at its next row and ends, and the stop's run follows it on maglev-control; here the Start
\* all ends at the stop's step, which reaches the same states.
PauseAllCounted == startAll' = IF startAll = "fresh" THEN "none" ELSE startAll

\* The pause a stop left for the next start [ran]: startEngine or retryHeldStart (runPendingStop). It is no Pause all of
\* yours, so it is not counted (pauseAll(byYou = false)) and a Start all tapped meanwhile goes on. The rejected
\* "pendingPauseCounts" design counted it, and a Start all tapped just after Resume all ended, saying nothing.
PendingPauseCounted(ran) ==
  LET cut == ran /\ DESIGN = "pendingPauseCounts" /\ startAll = "fresh"
  IN /\ startAll' = IF cut THEN "none" ELSE startAll
     /\ startAllCut' = (startAllCut \/ cut)

\* Video work runs while the engine does, unless Stop Maglev holds it. Its add to the engine is two steps:
\* VideoStartsAdd (the runner passed its hold check and reads) and VideoAddLands (the add, judged again under the lock).
VideoRuns == engine = "running" /\ hasVideo /\ ~videoHeld

\* The user adds a transfer or resumes one in the app (setWanted(true) clears stop flags).
YouAddWork ==
  /\ UNCHANGED StopVars
  /\ UNCHANGED <<stopPending, stoppedByYou>>
  /\ stopIntent' = FALSE
  /\ UNCHANGED <<hasHandPaused, handRunByAll>>
  /\ process = "alive"
  /\ app = "front"
  /\ ~hasActive
  /\ engine' = "running"
  /\ hasActive' = TRUE
  /\ service' = "foreground"
  /\ wanted' = TRUE
  /\ userShutdown' = FALSE
  /\ userPausedAll' = FALSE
  /\ scheduleHeld' = FALSE
  /\ holdForPaused' = FALSE
  /\ pausedAllIntent' = FALSE
  /\ UNCHANGED <<process, app, hasRulePaused, hasUserPaused, hasSchedPaused, queuedHeadless>>
  /\ UNCHANGED <<card, sd, polledStale, hasParked>>

\* The user adds a transfer that downloads to the SD card.
YouAddSdWork ==
  /\ UNCHANGED StopVars
  /\ UNCHANGED <<stopPending, stoppedByYou>>
  /\ stopIntent' = FALSE
  /\ UNCHANGED <<hasHandPaused, handRunByAll>>
  /\ process = "alive"
  /\ app = "front"
  /\ card = "in"
  /\ sd = "none"
  /\ engine' = "running"
  /\ sd' = "active"
  /\ service' = "foreground"
  /\ wanted' = TRUE
  /\ userShutdown' = FALSE
  /\ userPausedAll' = FALSE
  /\ scheduleHeld' = FALSE
  /\ holdForPaused' = FALSE
  /\ pausedAllIntent' = FALSE
  /\ UNCHANGED <<process, app, hasActive, hasRulePaused, hasUserPaused, hasSchedPaused,
                 queuedHeadless, card, polledStale, hasParked>>

\* The SD card is removed. With the service up, its media receiver tags the SD transfer
\* storage_unavailable (StorageHealth.unmountTargets: any torrent on the volume with no health tag).
CardRemoved ==
  /\ UNCHANGED StopVars
  /\ UNCHANGED <<stopPending, stopIntent, stoppedByYou>>
  /\ UNCHANGED <<hasHandPaused, handRunByAll>>
  /\ card = "in"
  /\ card' = "out"
  /\ sd' = IF ~ReceiverLive THEN sd
           ELSE IF sd = "active" THEN "gone"
           ELSE IF sd = "user" THEN "userGone"
           ELSE sd
  /\ UNCHANGED <<process, app, engine, service, hasActive, hasRulePaused, hasUserPaused,
                 hasSchedPaused, wanted, userShutdown, userPausedAll, scheduleHeld,
                 holdForPaused, queuedHeadless, pausedAllIntent, polledStale, hasParked>>

\* The SD card comes back. Only a live receiver hears MEDIA_MOUNTED and clears the tag
\* (StorageHealth.mountTargets); a broadcast that reaches no receiver is lost.
CardReturns ==
  /\ UNCHANGED StopVars
  /\ UNCHANGED <<stopPending, stopIntent, stoppedByYou>>
  /\ UNCHANGED <<hasHandPaused, handRunByAll>>
  /\ card = "out"
  /\ card' = "in"
  /\ sd' = IF ~ReceiverLive THEN sd
           ELSE IF sd = "gone" THEN "active"
           ELSE IF sd = "userGone" THEN "user"
           ELSE sd
  /\ UNCHANGED <<process, app, engine, service, hasActive, hasRulePaused, hasUserPaused,
                 hasSchedPaused, wanted, userShutdown, userPausedAll, scheduleHeld,
                 holdForPaused, queuedHeadless, pausedAllIntent, polledStale, hasParked>>

\* A transfer finishes while every seed slot is taken: the planner parks it (COMPLETED, no tag).
\* COMPLETED is not counted by summarize, so it is not work that keeps the service up.
SeedGetsParked ==
  /\ UNCHANGED StopVars
  /\ UNCHANGED <<stopPending, stopIntent, stoppedByYou>>
  /\ UNCHANGED <<hasHandPaused, handRunByAll>>
  /\ process = "alive"
  /\ engine = "running"
  /\ hasActive
  /\ ~hasParked
  /\ hasParked' = TRUE
  /\ UNCHANGED <<process, app, engine, service, hasActive, hasRulePaused, hasUserPaused,
                 hasSchedPaused, wanted, userShutdown, userPausedAll, scheduleHeld,
                 holdForPaused, queuedHeadless, pausedAllIntent, card, sd, polledStale>>

\* A seed slot frees up (a seeder stopped) and the planner's queue loop resumes the parked torrent.
\* While the schedule pauses transfers its gate pauses the parked torrent instead of starting it.
ParkedTakesSlot ==
  /\ UNCHANGED StopVars
  /\ UNCHANGED <<stopPending, stopIntent, stoppedByYou>>
  /\ UNCHANGED <<hasHandPaused, handRunByAll>>
  /\ process = "alive"
  /\ engine = "running"
  /\ hasParked
  /\ ~hasSchedPaused
  /\ ~scheduleHeld
  /\ hasParked' = FALSE
  /\ hasActive' = TRUE
  /\ UNCHANGED <<process, app, engine, service, hasRulePaused, hasUserPaused,
                 hasSchedPaused, wanted, userShutdown, userPausedAll, scheduleHeld,
                 holdForPaused, queuedHeadless, pausedAllIntent, card, sd, polledStale>>

\* All active transfers finish while the engine is running.
WorkFinishes ==
  /\ UNCHANGED StopVars
  /\ UNCHANGED <<stopPending, stopIntent, stoppedByYou>>
  /\ UNCHANGED <<hasHandPaused, handRunByAll>>
  /\ process = "alive"
  /\ engine = "running"
  /\ hasActive
  /\ LET nextReal == hasRulePaused \/ SdWork
         nextHold == holdForPaused /\ AnyUserPaused
         nextWanted == IF DESIGN = "holdClearsPaused"
                       THEN nextReal \/ nextHold \/ hasSchedPaused
                       ELSE nextReal \/ hasSchedPaused
     IN /\ hasActive' = FALSE
        /\ wanted' = nextWanted
        /\ service' = IF nextReal \/ nextHold THEN "foreground"
                      ELSE IF queuedHeadless /= "none" THEN service
                      ELSE "stopped"
        /\ holdForPaused' = nextHold
  /\ UNCHANGED <<process, app, engine, hasRulePaused, hasUserPaused, hasSchedPaused,
                 userShutdown, userPausedAll, scheduleHeld, queuedHeadless, pausedAllIntent>>
  /\ UNCHANGED <<card, sd, polledStale, hasParked>>

\* A governance rule (Wi-Fi only, VPN, battery, offline) pauses active work.
\* Rule-paused transfers still count as real work so the service stays up to auto-resume.
RulePausesWork ==
  /\ UNCHANGED StopVars
  /\ UNCHANGED <<stopPending, stopIntent, stoppedByYou>>
  /\ UNCHANGED <<hasHandPaused, handRunByAll>>
  /\ UNCHANGED <<card, sd, polledStale, hasParked>>
  /\ process = "alive"
  /\ engine = "running"
  /\ hasActive
  /\ ~hasRulePaused
  /\ hasActive' = FALSE
  /\ hasRulePaused' = TRUE
  /\ UNCHANGED <<process, app, engine, service, hasUserPaused, hasSchedPaused,
                 wanted, userShutdown, userPausedAll, scheduleHeld, holdForPaused,
                 queuedHeadless, pausedAllIntent>>

\* The blocking governance rule clears and rule-paused work resumes.
RuleClearsWork ==
  /\ UNCHANGED StopVars
  /\ UNCHANGED <<stopPending, stopIntent, stoppedByYou>>
  /\ UNCHANGED <<hasHandPaused, handRunByAll>>
  /\ UNCHANGED <<card, sd, polledStale, hasParked>>
  /\ process = "alive"
  /\ engine = "running"
  /\ hasRulePaused
  /\ hasRulePaused' = FALSE
  /\ hasActive' = TRUE
  /\ UNCHANGED <<process, app, engine, service, hasUserPaused, hasSchedPaused,
                 wanted, userShutdown, userPausedAll, scheduleHeld, holdForPaused,
                 queuedHeadless, pausedAllIntent>>

\* You pause one running transfer by hand in the app. It is not Pause all's, so Resume all leaves it.
YouPauseOne ==
  /\ UNCHANGED StopVars
  /\ UNCHANGED <<stopPending, stopIntent, stoppedByYou>>
  /\ UNCHANGED <<card, sd, polledStale, hasParked, handRunByAll>>
  /\ process = "alive"
  /\ app = "front"
  /\ engine = "running"
  /\ hasActive
  /\ ~hasHandPaused
  /\ hasActive' = FALSE
  /\ hasHandPaused' = TRUE
  /\ UNCHANGED <<process, app, engine, service, hasRulePaused, hasUserPaused, hasSchedPaused,
                 wanted, userShutdown, userPausedAll, scheduleHeld, holdForPaused,
                 queuedHeadless, pausedAllIntent>>

\* You resume it by hand: new work, like adding a transfer (the poll's setWanted(true) clears the stop flags).
YouResumeOne ==
  /\ UNCHANGED StopVars
  /\ UNCHANGED <<stopPending, stoppedByYou>>
  /\ stopIntent' = FALSE
  /\ UNCHANGED <<card, sd, polledStale, hasParked, handRunByAll>>
  /\ process = "alive"
  /\ app = "front"
  /\ hasHandPaused
  /\ engine' = "running"
  /\ hasHandPaused' = FALSE
  /\ hasActive' = TRUE
  /\ service' = "foreground"
  /\ wanted' = TRUE
  /\ userShutdown' = FALSE
  /\ userPausedAll' = FALSE
  /\ scheduleHeld' = FALSE
  /\ holdForPaused' = FALSE
  /\ pausedAllIntent' = FALSE
  /\ UNCHANGED <<process, app, hasRulePaused, hasUserPaused, hasSchedPaused, queuedHeadless>>

\* The user leaves Maglev for the home screen or another app.
YouGoHome ==
  /\ UNCHANGED StopVars
  /\ UNCHANGED <<stopPending, stopIntent, stoppedByYou>>
  /\ UNCHANGED <<hasHandPaused, handRunByAll>>
  /\ UNCHANGED <<card, sd, polledStale, hasParked>>
  /\ process = "alive"
  /\ app = "front"
  /\ app' = "back"
  /\ UNCHANGED <<process, engine, service, hasActive, hasRulePaused, hasUserPaused,
                 hasSchedPaused, wanted, userShutdown, userPausedAll, scheduleHeld,
                 holdForPaused, queuedHeadless, pausedAllIntent>>

\* The user opens Maglev: EngineHost.init starts the engine and onForeground drops holdForPaused.
\* Opening the app is you starting Maglev again, so onForeground clears user_shutdown; user_paused_all and
\* service_wanted, which Stop Maglev also set, still keep a headless restart down. A pause Stop Maglev left for
\* the next start (stopPending) runs in startEngine before the startup hold lifts, so nothing it held runs.
YouOpenApp ==
  \* init waits for lifecycleLock, which a running Stop Maglev holds from its pause to its shutdown.
  /\ ~stopping
  /\ UNCHANGED <<videoAdding, videoHandOff>>
  \* startEngine runs a pause a stop left, which ends no Start all (PendingPauseCounted).
  /\ PendingPauseCounted(stopPending)
  /\ UNCHANGED <<hasHandPaused, handRunByAll>>
  /\ UNCHANGED <<card, polledStale, stopIntent, stopping, resumeTap, hasVideo, videoHeld>>
  /\ app \in {"back", "closed"}
  /\ process' = "alive"
  /\ app' = "front"
  /\ engine' = "running"
  /\ holdForPaused' = FALSE
  /\ userShutdown' = FALSE
  /\ stoppedByYou' = FALSE
  \* startEngine runs the pause a stop left; onForeground tries it again while the startup hold is kept for it.
  /\ IF stopPending
       THEN PendingPauseWorks \/ PendingPauseFails
       ELSE UNCHANGED <<hasActive, hasRulePaused, hasSchedPaused, hasUserPaused, sd, hasParked,
                        wanted, userPausedAll, stopPending, startHeld>>
  /\ service' = IF RealWork' THEN "foreground"
                ELSE IF queuedHeadless /= "none" THEN service
                ELSE "stopped"
  /\ UNCHANGED <<scheduleHeld, queuedHeadless, pausedAllIntent>>

\* The user taps "Pause all" on the foreground notification or Quick Settings tile.
\* The momentary sticky-restart placeholder (engine = "stopped") has no Pause all button;
\* after process death without shutdown, engineReadyForAction starts the engine first.
\* pauseAll marks active, rule-paused and schedule-paused transfers as paused by the user, so a rule
\* or the schedule that clears later finds nothing of its own to resume. It does not touch the
\* persisted schedule hold (ScheduleManager.isHeld). The rejected "skipRulePaused" design pauses
\* active transfers only and leaves rule- and schedule-paused ones under their rule tag.
\* The Pause all button only shows while something runs (Notifications.showPauseAll, the tile and the
\* in-app header); the fixed design also allows it with only held work, which covers more states.
YouPauseAllFromNotification ==
  /\ UNCHANGED <<stopIntent, stoppedByYou, stopping, resumeTap, hasVideo, videoHeld>>
  /\ UNCHANGED <<videoAdding, videoHandOff, startAllCut>>
  /\ PauseAllCounted
  \* After process death engineReadyForAction starts the engine, which runs a pause Stop Maglev left first.
  /\ IF process = "dead" /\ stopPending
       THEN \/ stopPending' = FALSE /\ startHeld' = FALSE
            \/ stopPending' = TRUE /\ startHeld' = (DESIGN /= "liftHoldOnFailedPause")
       ELSE UNCHANGED <<stopPending, startHeld>>
  /\ UNCHANGED <<hasHandPaused, handRunByAll>>
  /\ ((process = "alive" /\ service = "foreground" /\ engine = "running")
      \/ (process = "dead" /\ ~userShutdown))
  /\ (hasActive \/ sd = "active"
      \/ (DESIGN /= "skipRulePaused" /\ (hasRulePaused \/ hasSchedPaused \/ sd = "gone")))
  /\ process' = "alive"
  /\ app' = IF process = "dead" THEN "closed" ELSE app
  /\ engine' = "running"
  /\ service' = "foreground"
  /\ hasActive' = FALSE
  /\ hasRulePaused' = IF DESIGN = "skipRulePaused" THEN hasRulePaused ELSE FALSE
  /\ hasSchedPaused' = IF DESIGN = "skipRulePaused" THEN hasSchedPaused ELSE FALSE
  /\ hasUserPaused' = TRUE
  /\ wanted' = FALSE
  /\ userPausedAll' = TRUE
  /\ holdForPaused' = TRUE
  /\ pausedAllIntent' = TRUE
  \* The SD transfer becomes paused by you; one tagged storage_unavailable keeps the tag.
  /\ sd' = IF sd = "active" THEN "user"
           ELSE IF sd = "gone" /\ DESIGN /= "skipRulePaused" THEN "userGone"
           ELSE sd
  \* A parked seed is paused by you too, so a slot that Pause all frees can't restart it.
  \* The rejected "skipParked" design (COMPLETED left out of pauseAll) leaves it parked.
  /\ hasParked' = IF DESIGN = "skipParked" THEN hasParked ELSE FALSE
  /\ UNCHANGED <<userShutdown, scheduleHeld, queuedHeadless, card, polledStale>>

\* The user taps "Resume all" on the foreground notification or Quick Settings tile (resumeAllFromNotification). The
\* tap clears user_shutdown at once, so a Stop Maglev tapped while this Resume all starts the engine is not taken for a
\* tap on an already stopped Maglev. The start and the resume run later, under lifecycleLock (RunResumeAll). The
\* rejected "resumeKeepsShutdown" design left user_shutdown for the poll to clear after the resume.
YouTapResumeAll ==
  /\ UNCHANGED <<hasHandPaused, handRunByAll, stopping, startHeld, hasVideo, videoHeld, stopPending>>
  /\ UNCHANGED <<videoAdding, videoHandOff, startAll, startAllCut>>
  /\ resumeTap = "none"
  /\ ((process = "alive" /\ service = "foreground" /\ engine = "running") \/ engine = "stopped")
  /\ hasUserPaused \/ stopPending
  /\ resumeTap' = "fresh"
  /\ process' = "alive"
  /\ app' = IF process = "dead" THEN "closed" ELSE app
  /\ userShutdown' = IF DESIGN = "resumeKeepsShutdown" THEN userShutdown ELSE FALSE
  /\ stopIntent' = FALSE
  /\ stoppedByYou' = FALSE
  /\ UNCHANGED <<engine, service, hasActive, hasRulePaused, hasUserPaused, hasSchedPaused, wanted, userPausedAll,
                 scheduleHeld, holdForPaused, queuedHeadless, pausedAllIntent, card, sd, polledStale, hasParked>>

\* The tapped Resume all runs, under lifecycleLock: engineReadyForAction starts the engine when needed (which runs a
\* pause Stop Maglev left first), then resumeAll(onlyPausedByAll = true). A Stop Maglev since the tap (a new
\* shutdownEpoch) wins: the resume does nothing and a service started only for the tap stops.
RunResumeAll ==
  /\ UNCHANGED <<stopping, hasVideo>>
  /\ UNCHANGED <<videoAdding, videoHandOff>>
  /\ process = "alive"
  /\ resumeTap /= "none"
  /\ ~stopping
  /\ resumeTap' = "none"
  /\ IF resumeTap = "stale" THEN
       /\ service' = IF engine = "stopped" THEN "stopped" ELSE service
       /\ UNCHANGED <<process, app, engine, hasActive, hasRulePaused, hasUserPaused, hasHandPaused, handRunByAll,
                      hasSchedPaused, wanted, userShutdown, userPausedAll, scheduleHeld, holdForPaused,
                      queuedHeadless, pausedAllIntent, card, sd, polledStale, hasParked, stopPending, stopIntent,
                      stoppedByYou, startHeld, videoHeld, startAll, startAllCut>>
     ELSE
       \E ok \in BOOLEAN :
       \* The pause a stop left runs first: at the engine's start, or (retryHeldStart) while the startup hold is kept
       \* for it.
       LET start == stopPending /\ (engine = "stopped" \/ startHeld)
           p == start /\ ok
           failed == start /\ ~ok
       IN
       /\ stopPending' = (stopPending /\ ~p)
       /\ startHeld' = IF failed THEN DESIGN /= "liftHoldOnFailedPause" ELSE IF p THEN FALSE ELSE startHeld
       /\ PendingPauseCounted(start)
       /\ stopIntent' = FALSE
       /\ stoppedByYou' = FALSE
       \* resumeAll is you starting Maglev again: it releases the video work a stop held.
       /\ videoHeld' = FALSE
       /\ UNCHANGED <<process, app>>
       /\ engine' = "running"
       /\ service' = "foreground"
       /\ hasUserPaused' = FALSE
       \* Only what Pause all stopped (paused_by_all) starts. The rejected "resumeHandPaused" design started every
       \* transfer paused by you, including one you had paused by hand.
       /\ hasHandPaused' = IF DESIGN = "resumeHandPaused" THEN FALSE ELSE hasHandPaused
       /\ handRunByAll' = (handRunByAll \/ (DESIGN = "resumeHandPaused" /\ hasHandPaused))
       \* Released torrents start, or a torrent whose SD card is still gone or whose disk is still full
       \* goes back to its storage tag (nativeReleaseToHealth) and starts by itself once storage is back.
       /\ \/ /\ hasActive' = TRUE
             /\ UNCHANGED hasRulePaused
          \/ /\ hasRulePaused' = TRUE
             /\ UNCHANGED hasActive
       /\ wanted' = TRUE
       /\ userPausedAll' = FALSE
       /\ userShutdown' = FALSE
       /\ scheduleHeld' = FALSE
       /\ holdForPaused' = FALSE
       /\ pausedAllIntent' = FALSE
       \* resumeAll resumes the SD transfer. One still tagged storage_unavailable is resumed when the card
       \* is back (the tag is cleared first), and handed back to its tag by nativeReleaseToHealth if not.
       \* The rejected "noMountRecheck" design always hands it back.
       \* After a Stop Maglev that found no engine, the start runs that stop's pause first, so this Resume all also
       \* starts what the stop held: schedule-paused and parked transfers too.
       /\ hasSchedPaused' = IF p THEN FALSE ELSE hasSchedPaused
       /\ hasParked' = IF p THEN FALSE ELSE hasParked
       /\ LET sdNow == IF p /\ sd = "active" THEN "user"
                       ELSE IF p /\ sd = "gone" THEN "userGone"
                       ELSE sd
          IN sd' = IF sdNow = "user" THEN "active"
                   ELSE IF sdNow = "userGone"
                        THEN (IF card = "in" /\ DESIGN /= "noMountRecheck" THEN "active" ELSE "gone")
                   ELSE sdNow
       /\ UNCHANGED <<queuedHeadless, card, polledStale>>

\* The 1 s telemetry poll calls EngineHost.driveService(summary).
\* In the rejected "holdClearsPaused" design, holding the notification for a user
\* Pause all counts as wanted = TRUE, which clears user_paused_all.
PollAndDriveService ==
  /\ UNCHANGED StopVars
  /\ UNCHANGED <<stopPending, stopIntent, stoppedByYou>>
  /\ UNCHANGED <<hasHandPaused, handRunByAll>>
  /\ process = "alive"
  /\ engine = "running"
  /\ LET holdingPaused == (holdForPaused /\ AnyUserPaused)
         newWanted == IF DESIGN = "holdClearsPaused"
                      THEN RealWork \/ holdingPaused \/ hasSchedPaused
                      ELSE RealWork \/ hasSchedPaused
     IN /\ wanted' = newWanted
        /\ userPausedAll' = IF newWanted THEN FALSE ELSE userPausedAll
        /\ userShutdown' = IF newWanted THEN FALSE ELSE userShutdown
        /\ scheduleHeld' = IF hasActive /\ service = "foreground" THEN FALSE ELSE scheduleHeld
        /\ service' = IF RealWork \/ holdingPaused THEN "foreground"
                      ELSE IF queuedHeadless /= "none" THEN service
                      ELSE "stopped"
        /\ holdForPaused' = IF ~hasActive /\ ~AnyUserPaused THEN FALSE ELSE holdForPaused
  \* StorageHealthDriver.onTelemetry re-checks the mount on the poll: a transfer tagged
  \* storage_unavailable whose folder is back gets its tag cleared, as MEDIA_MOUNTED would.
  \* The rejected "noMountRecheck" design relies on the receiver alone.
  /\ LET recheck == DESIGN /= "noMountRecheck" /\ card = "in"
         nextSd == IF recheck /\ sd = "gone" THEN "active"
                   ELSE IF recheck /\ sd = "userGone" THEN "user"
                   ELSE sd
     IN /\ sd' = nextSd
        /\ polledStale' = (card = "in" /\ nextSd \in {"gone", "userGone"})
  /\ UNCHANGED <<process, app, engine, hasActive, hasRulePaused, hasUserPaused,
                 hasSchedPaused, queuedHeadless, pausedAllIntent, card, hasParked>>

\* The schedule window closes and the 10 s grace expires: pause active work, persist scheduleHeld,
\* and stop the service if no rule-paused work or notification hold keeps it up.
SchedulePauses ==
  /\ UNCHANGED StopVars
  /\ UNCHANGED <<stopPending, stopIntent, stoppedByYou>>
  /\ UNCHANGED <<hasHandPaused, handRunByAll>>
  /\ ~SdWork
  /\ UNCHANGED <<card, sd, polledStale, hasParked>>
  /\ process = "alive"
  /\ engine = "running"
  /\ hasActive
  /\ ~hasRulePaused
  /\ ~(holdForPaused /\ AnyUserPaused)
  /\ hasActive' = FALSE
  /\ hasSchedPaused' = TRUE
  /\ scheduleHeld' = TRUE
  /\ wanted' = TRUE
  /\ service' = "stopped"
  /\ holdForPaused' = FALSE
  /\ UNCHANGED <<process, app, engine, hasRulePaused, hasUserPaused,
                 userShutdown, userPausedAll, queuedHeadless, pausedAllIntent>>

\* The schedule alarm fires (ACTION_SCHEDULE_RESUME): clear scheduleHeld and queue headlessStart.
ScheduleWindowOpens ==
  /\ UNCHANGED StopVars
  /\ UNCHANGED <<stopPending, stopIntent, stoppedByYou>>
  /\ UNCHANGED <<hasHandPaused, handRunByAll>>
  /\ UNCHANGED <<card, sd, polledStale, hasParked>>
  /\ hasSchedPaused
  /\ scheduleHeld
  /\ process' = "alive"
  /\ app' = IF process = "dead" THEN "closed" ELSE app
  /\ service' = "foreground"
  /\ scheduleHeld' = FALSE
  /\ hasSchedPaused' = FALSE
  /\ hasActive' = TRUE
  /\ queuedHeadless' = "fresh"
  /\ UNCHANGED <<engine, hasRulePaused, hasUserPaused, wanted, userShutdown,
                 userPausedAll, holdForPaused, pausedAllIntent>>

\* The user taps "Stop Maglev" on the notification (or the Settings row; one path). A tap while a stop runs does
\* nothing (EngineHost.stopping). Otherwise the stop takes lifecycleLock and decides there (StopPolicy.onStopTap), so a
\* Resume all that is starting the engine has finished first. With the engine up, pauseAll runs. With no engine (the
\* process was dead, or only a sticky-restart placeholder was up) the tap never starts it: starting it would resume what
\* was saved as running, maybe over mobile data, before the pause. It saves stop_pending, user_paused_all and
\* service_wanted = false instead, and the next engine start pauses first. Either way it saves video_held, so no
\* playlist queue or video job carries on until you start Maglev again (the rejected "videoIgnoresStop" design left
\* them to VideoWork.resume at the next start). A tap once Maglev is already stopped changes nothing. The shutdown is
\* StopShutdown: the code holds lifecycleLock from here to there, but a feed drain, a poll or an add in the app does
\* not take that lock and can land in between.
\* The tap only sets `stopping` (shutdownFromNotification); the decision, the pause and the shutdown are one task on
\* maglev-control (shutdownAndExit), the thread a Start all runs on. That thread is what makes this one step: nothing
\* else on it runs between the tap's task and its pause. What reads `stopping` on other threads between the tap and
\* the run (a feed drain, a video add, holdNewVideo) holds, as it does after this step, and the model lets it land
\* before the tap or after this step, which reaches the same states.
YouStopTap ==
  /\ UNCHANGED <<hasHandPaused, handRunByAll>>
  /\ UNCHANGED <<videoAdding, videoHandOff, startAllCut>>
  \* A Start all row between its check and its start is the same maglev-control task, so the stop's run waits for it,
  \* and the stop's pause then covers that row.
  /\ startAll /= "resuming"
  /\ UNCHANGED <<card, polledStale, startHeld, resumeTap, hasVideo, stoppedByYou>>
  /\ UNCHANGED <<scheduleHeld, pausedAllIntent, queuedHeadless>>
  /\ ~stopping
  \* Ghost: you asked Maglev to stop. A tap the code takes for one on an already stopped Maglev counts too, unless
  \* Maglev really was stopped by you and not started since (then there is nothing new to stop).
  /\ stopIntent' = IF engine = "stopped" /\ userShutdown /\ stoppedByYou THEN stopIntent ELSE TRUE
  \* holdVideoWork holds every queue and job with work left.
  /\ LET held == IF DESIGN = "videoIgnoresStop" THEN videoHeld ELSE (videoHeld \/ hasVideo)
     IN \/ /\ process = "alive"
           /\ engine = "running"
           /\ (service = "foreground" \/ app = "front")
           \* pauseAll works, or the engine refuses a pause: that transfer is still saved as running, so the stop
           \* saves stop_pending and the next start pauses first, as after a stop that found no engine.
           /\ \/ /\ PauseEverything
                 /\ UNCHANGED stopPending
              \/ /\ wanted' = FALSE
                 /\ userPausedAll' = TRUE
                 /\ stopPending' = TRUE
                 /\ UNCHANGED <<hasActive, hasRulePaused, hasSchedPaused, hasUserPaused, sd, hasParked>>
           /\ videoHeld' = held
           /\ stopping' = TRUE
           /\ PauseAllCounted
           /\ UNCHANGED <<process, app, engine, service, userShutdown, holdForPaused>>
        \/ /\ engine = "stopped"
           /\ ~userShutdown
           /\ stopPending' = TRUE
           /\ wanted' = FALSE
           /\ userPausedAll' = TRUE
           /\ videoHeld' = held
           /\ stopping' = TRUE
           /\ PauseAllCounted
           /\ process' = "alive"
           /\ app' = IF process = "dead" THEN "closed" ELSE app
           /\ UNCHANGED <<hasActive, hasRulePaused, hasSchedPaused, hasUserPaused, sd, hasParked, engine, service,
                          userShutdown, holdForPaused>>
        \/ /\ engine = "stopped"
           /\ userShutdown
           /\ service' = "stopped"
           /\ UNCHANGED <<hasActive, hasRulePaused, hasSchedPaused, hasUserPaused, sd, hasParked, wanted,
                          userPausedAll, stopPending, videoHeld, stopping, process, app, engine, userShutdown,
                          holdForPaused, startAll>>

\* The stop's shutdown, still under the same lifecycleLock: shutdownEngineLocked bumps shutdownEpoch, stops engine and
\* service, clears service_wanted and persists user_shutdown; finishAppTasks closes the app task.
StopShutdown ==
  /\ UNCHANGED <<hasHandPaused, handRunByAll>>
  /\ UNCHANGED <<videoAdding, videoHandOff, startAll, startAllCut>>
  /\ UNCHANGED <<card, polledStale, hasVideo, videoHeld, stopIntent, stopPending>>
  /\ process = "alive"
  /\ stopping
  /\ stopping' = FALSE
  /\ app' = "closed"
  /\ engine' = "stopped"
  /\ service' = "stopped"
  /\ wanted' = FALSE
  /\ userShutdown' = TRUE
  /\ holdForPaused' = FALSE
  /\ startHeld' = FALSE
  /\ stoppedByYou' = TRUE
  /\ queuedHeadless' = IF queuedHeadless = "fresh" THEN "stale" ELSE queuedHeadless
  /\ resumeTap' = IF resumeTap = "fresh" THEN "stale" ELSE resumeTap
  /\ UNCHANGED <<process, hasActive, hasRulePaused, hasUserPaused, hasSchedPaused, userPausedAll, scheduleHeld,
                 pausedAllIntent, sd, hasParked>>

\* Android kills the process while Maglev is not in front. All in-memory state is lost.
AndroidKillsProcess ==
  /\ UNCHANGED <<stopPending, stopIntent, stoppedByYou, hasVideo, videoHeld>>
  \* A read or add on its way dies with the process; the item stays on disk and runs again at the next start.
  /\ videoAdding' = FALSE
  /\ videoHandOff' = FALSE
  \* A Start all dies with the process too; its rows keep their marks.
  /\ startAll' = "none"
  /\ UNCHANGED startAllCut
  /\ stopping' = FALSE
  /\ startHeld' = FALSE
  /\ resumeTap' = "none"
  /\ UNCHANGED <<hasHandPaused, handRunByAll>>
  /\ UNCHANGED <<card, sd, polledStale, hasParked>>
  /\ process = "alive"
  /\ app /= "front"
  /\ process' = "dead"
  /\ app' = "closed"
  /\ engine' = "stopped"
  /\ service' = "stopped"
  /\ holdForPaused' = FALSE
  /\ queuedHeadless' = "none"
  /\ UNCHANGED <<hasActive, hasRulePaused, hasUserPaused, hasSchedPaused,
                 wanted, userShutdown, userPausedAll, scheduleHeld, pausedAllIntent>>

\* Android restarts the START_STICKY service with a null intent: enterForeground, then queue headlessStart.
AndroidStickyRestart ==
  /\ UNCHANGED StopVars
  /\ UNCHANGED <<stopPending, stopIntent, stoppedByYou>>
  /\ UNCHANGED <<hasHandPaused, handRunByAll>>
  /\ UNCHANGED <<card, sd, polledStale, hasParked>>
  /\ process = "dead"
  /\ process' = "alive"
  /\ app' = "closed"
  /\ service' = "foreground"
  /\ queuedHeadless' = "fresh"
  /\ UNCHANGED <<engine, hasActive, hasRulePaused, hasUserPaused, hasSchedPaused,
                 wanted, userShutdown, userPausedAll, scheduleHeld, holdForPaused,
                 pausedAllIntent>>

\* The queued EngineHost.headlessStartLocked coroutine acquires lifecycleLock and runs.
RunQueuedHeadless ==
  /\ UNCHANGED <<hasHandPaused, handRunByAll>>
  /\ UNCHANGED <<videoAdding, videoHandOff, startAll, startAllCut>>
  /\ UNCHANGED <<card, polledStale, stopIntent, stoppedByYou, stopping, resumeTap, hasVideo, videoHeld>>
  \* headlessStartLocked waits for lifecycleLock, which a running Stop Maglev holds.
  /\ ~stopping
  /\ process = "alive"
  /\ queuedHeadless /= "none"
  /\ IF queuedHeadless = "stale" /\ DESIGN /= "noEpochGuard" THEN
       \* Shutdown happened after this start was queued: never resurrect the engine.
       /\ service' = IF engine = "stopped" THEN "stopped" ELSE service
       /\ queuedHeadless' = "none"
       /\ UNCHANGED <<process, app, engine, hasActive, hasRulePaused, hasUserPaused,
                      hasSchedPaused, wanted, userShutdown, userPausedAll,
                      scheduleHeld, holdForPaused, pausedAllIntent, sd, hasParked, stopPending, startHeld>>
     ELSE IF queuedHeadless = "stale" /\ DESIGN = "noEpochGuard" THEN
       \* Rejected design: without the shutdownEpoch guard, the stale start brings the engine back.
       /\ engine' = "running"
       /\ service' = "foreground"
       /\ queuedHeadless' = "none"
       /\ UNCHANGED <<process, app, hasActive, hasRulePaused, hasUserPaused,
                      hasSchedPaused, wanted, userShutdown, userPausedAll,
                      scheduleHeld, holdForPaused, pausedAllIntent, sd, hasParked, stopPending, startHeld>>
     ELSE
       LET allow == IF DESIGN = "noIntentFlags"
                    THEN (hasActive \/ hasRulePaused \/ AnyUserPaused \/ hasSchedPaused)
                    ELSE (~userShutdown /\ ~userPausedAll /\ ~scheduleHeld /\ wanted)
           hasCounted == RealWork \/ hasSchedPaused
       IN IF ~allow THEN
            /\ service' = "stopped"
            /\ queuedHeadless' = "none"
            /\ UNCHANGED <<process, app, engine, hasActive, hasRulePaused, hasUserPaused,
                           hasSchedPaused, wanted, userShutdown, userPausedAll,
                           scheduleHeld, holdForPaused, pausedAllIntent, sd, hasParked, stopPending, startHeld>>
          ELSE IF stopPending /\ engine = "stopped" THEN
            \* startEngine runs the pause Stop Maglev left first; what is left to count decides the service. When it
            \* fails twice the startup hold stays, and Rust's restored transfers count as held by a rule.
            /\ engine' = "running"
            /\ PendingPauseWorks \/ PendingPauseFails
            /\ service' = IF RealWork' \/ hasSchedPaused' THEN "foreground" ELSE "stopped"
            /\ queuedHeadless' = "none"
            /\ UNCHANGED <<process, app, userShutdown, scheduleHeld, holdForPaused, pausedAllIntent>>
          ELSE
            \* Start the engine, then keep the service only if active, rule-paused, or schedule-paused work exists.
            /\ engine' = "running"
            /\ wanted' = IF hasCounted THEN wanted ELSE FALSE
            /\ service' = IF hasCounted THEN "foreground" ELSE "stopped"
            /\ queuedHeadless' = "none"
            /\ UNCHANGED <<process, app, hasActive, hasRulePaused, hasUserPaused,
                           hasSchedPaused, userShutdown, userPausedAll,
                           scheduleHeld, holdForPaused, pausedAllIntent, sd, hasParked, stopPending, startHeld>>

\* FeedWorker queued feed matches and started the service with ACTION_DRAIN_FEED_ADDS; byUser is a tap on the
\* matches' "Tap to download" notice (EngineHost.drainFeedAdds). A check on its own keeps its matches queued (the notice
\* is posted, and the service stops when no engine runs) while a Stop Maglev runs, and after one until you start
\* Maglev again: StopPolicy.holdsFeedMatches. The rejected "drainIgnoresStopping" design held them only while no engine
\* ran, so a drain between the stop's pause and its shutdown added a match that ran on the next start. A tap is you
\* starting something, so it clears user_shutdown first. Otherwise the engine starts (running a pause Stop Maglev left
\* first) and the match is added: it runs, or waits for the schedule while the schedule holds. Each add re-checks the
\* hold under feedAddGate, which a stop passes before it pauses, so the check and the add are one step.
FeedDrain(byUser) ==
  /\ UNCHANGED <<hasHandPaused, handRunByAll>>
  /\ UNCHANGED <<videoAdding, videoHandOff, startAll, startAllCut>>
  /\ UNCHANGED <<card, polledStale, stopping, resumeTap, hasVideo, videoHeld>>
  /\ ~hasActive
  /\ LET holds == IF DESIGN = "drainIgnoresStopping"
                  THEN ~byUser /\ engine = "stopped" /\ (stopping \/ userShutdown)
                  ELSE ~byUser /\ (stopping \/ (engine = "stopped" /\ userShutdown))
     IN
     \* Starting the engine waits for lifecycleLock, which a running stop holds; its new shutdownEpoch then wins.
     /\ holds \/ ~(stopping /\ engine = "stopped")
     /\ process' = "alive"
     /\ app' = IF process = "dead" THEN "closed" ELSE app
     /\ IF holds THEN
          /\ service' = IF engine = "stopped" THEN "stopped" ELSE service
          /\ UNCHANGED <<engine, hasActive, hasRulePaused, hasUserPaused, hasSchedPaused, wanted,
                         userShutdown, userPausedAll, scheduleHeld, holdForPaused, queuedHeadless,
                         pausedAllIntent, sd, hasParked, stopPending, stopIntent, stoppedByYou, startHeld>>
        ELSE
          \E ok \in BOOLEAN :
          LET start == engine = "stopped" /\ stopPending
              p == start /\ ok
              failed == start /\ ~ok
              rule1 == IF p THEN FALSE ELSE hasRulePaused
              sched1 == IF p THEN FALSE ELSE hasSchedPaused
              parked1 == IF p THEN FALSE ELSE hasParked
              sd1 == IF p /\ sd = "active" THEN "user"
                     ELSE IF p /\ sd = "gone" THEN "userGone"
                     ELSE sd
              user1 == IF p THEN (hasUserPaused \/ hasRulePaused \/ hasSchedPaused \/ hasParked
                                  \/ sd \in {"active", "gone"})
                       ELSE hasUserPaused
          IN /\ engine' = "running"
             /\ hasActive' = ~scheduleHeld
             /\ hasSchedPaused' = (sched1 \/ scheduleHeld)
             /\ hasRulePaused' = rule1
             /\ hasUserPaused' = user1
             /\ hasParked' = parked1
             /\ sd' = sd1
             /\ wanted' = TRUE
             /\ userShutdown' = FALSE
             /\ userPausedAll' = FALSE
             /\ pausedAllIntent' = FALSE
             /\ stopPending' = (stopPending /\ ~p)
             /\ startHeld' = IF failed THEN DESIGN /= "liftHoldOnFailedPause" ELSE IF p THEN FALSE ELSE startHeld
             \* A match a check adds while a stop runs is not you starting anything.
             /\ stopIntent' = IF byUser \/ ~stopping THEN FALSE ELSE stopIntent
             /\ stoppedByYou' = IF byUser THEN FALSE ELSE stoppedByYou
             /\ service' = IF ~scheduleHeld \/ rule1 \/ sd1 \in {"active", "gone"}
                              \/ (holdForPaused /\ (user1 \/ hasHandPaused))
                           THEN "foreground"
                           ELSE IF queuedHeadless /= "none" THEN service
                           ELSE "stopped"
             /\ UNCHANGED <<scheduleHeld, holdForPaused, queuedHeadless>>

\* You start a playlist queue or a video job (PlaylistQueue.start, VideoJobs.create, Try again). The model has one
\* video item, so the new one is the item. A job is never held when it starts. A queue is written with its hold under
\* VideoWork.lock (EngineHost.holdNewVideo): while a stop runs it is held, as an add would be. Whatever a stop held stays
\* held. The rejected "handOffUnheld" design never held a new queue.
YouStartVideo ==
  /\ process = "alive"
  /\ app = "front"
  /\ ~hasVideo
  /\ ~videoAdding
  /\ ~videoHandOff
  /\ hasVideo' = TRUE
  /\ \E queue \in BOOLEAN : videoHeld' = (queue /\ stopping /\ DESIGN /= "handOffUnheld")
  /\ stopIntent' = FALSE
  /\ UNCHANGED <<process, app, engine, service, hasActive, hasRulePaused, hasUserPaused, hasSchedPaused, wanted,
                 userShutdown, userPausedAll, scheduleHeld, holdForPaused, queuedHeadless, pausedAllIntent, card, sd,
                 polledStale, hasParked, hasHandPaused, handRunByAll, stopPending, stoppedByYou, stopping, startHeld,
                 resumeTap, videoAdding, videoHandOff, startAll, startAllCut>>

\* You tap Resume on the row of a queue or job Stop Maglev held (videoWorkResume(id)): that one carries on. Other held
\* items stay held; the model has one.
YouResumeVideoRow ==
  /\ process = "alive"
  /\ app = "front"
  /\ hasVideo
  /\ videoHeld
  /\ videoHeld' = FALSE
  /\ stopIntent' = FALSE
  /\ UNCHANGED <<process, app, engine, service, hasActive, hasRulePaused, hasUserPaused, hasSchedPaused, wanted,
                 userShutdown, userPausedAll, scheduleHeld, holdForPaused, queuedHeadless, pausedAllIntent, card, sd,
                 polledStale, hasParked, hasHandPaused, handRunByAll, stopPending, stoppedByYou, stopping, startHeld,
                 resumeTap, hasVideo, videoAdding, videoHandOff, startAll, startAllCut>>

\* You end the item: Stop on a queue's row, Cancel or Undo on a job (or Undo on the queue a post's photos went to). Its
\* id leaves video_held_ids in the same VideoWork.lock section (VideoWork.delete, PlaylistQueue.stop), so a held set
\* that names no live item never outlasts it and busy() can cache again. A read or add on its way finds no item. The
\* rejected "heldOutlivesItem" design left the id in the set for good.
YouEndVideo ==
  /\ process = "alive"
  /\ app = "front"
  /\ hasVideo
  /\ hasVideo' = FALSE
  /\ videoHeld' = IF DESIGN = "heldOutlivesItem" THEN videoHeld ELSE FALSE
  /\ UNCHANGED <<process, app, engine, service, hasActive, hasRulePaused, hasUserPaused, hasSchedPaused, wanted,
                 userShutdown, userPausedAll, scheduleHeld, holdForPaused, queuedHeadless, pausedAllIntent, card, sd,
                 polledStale, hasParked, hasHandPaused, handRunByAll, stopPending, stopIntent, stoppedByYou, stopping,
                 startHeld, resumeTap, videoAdding, videoHandOff, startAll, startAllCut>>

\* The runner passes its hold check (PlaylistQueue's nextRunning, VideoJobs.run) and reads the page with yt-dlp.
VideoStartsAdd ==
  /\ VideoRuns
  /\ ~videoAdding
  /\ ~videoHandOff
  /\ videoAdding' = TRUE
  /\ UNCHANGED <<process, app, engine, service, hasActive, hasRulePaused, hasUserPaused, hasSchedPaused, wanted,
                 userShutdown, userPausedAll, scheduleHeld, holdForPaused, queuedHeadless, pausedAllIntent, card, sd,
                 polledStale, hasParked, hasHandPaused, handRunByAll, stopPending, stopIntent, stoppedByYou, stopping,
                 startHeld, resumeTap, hasVideo, videoHeld, videoHandOff, startAll, startAllCut>>

\* The read is done and the add runs, under VideoWork.lock, which Stop Maglev takes before its pause
\* (EngineHost.videoAddHeld in PlaylistQueue.commit / addPhoto and VideoJobs.add). A stop that runs, or holds the item,
\* holds the add: the item stays on disk at `adding` and joins the held ones. Otherwise the download is added and runs:
\* work you asked for when you started the queue or job, as a feed match is. With no engine the add fails and the item
\* ends failed. A job whose post has photos hands them on instead (VideoHandOffSaves). An item you ended while it read
\* is gone: the add finds no file. The rejected "videoIgnoresStop" design judged only video_held, which that design
\* never set.
VideoAddLands ==
  /\ process = "alive"
  /\ videoAdding
  /\ videoAdding' = FALSE
  /\ LET held == IF DESIGN = "videoIgnoresStop" THEN videoHeld ELSE (stopping \/ videoHeld)
     IN IF ~hasVideo THEN
          UNCHANGED <<engine, service, hasActive, hasSchedPaused, wanted, userShutdown, userPausedAll, pausedAllIntent,
                      hasVideo, videoHeld, videoHandOff>>
        ELSE IF held THEN
          /\ videoHeld' = TRUE
          /\ UNCHANGED <<engine, service, hasActive, hasSchedPaused, wanted, userShutdown, userPausedAll, pausedAllIntent,
                         hasVideo, videoHandOff>>
        ELSE
          \/ \* A post with photos (VideoJobs.add -> addPhotos): the check above is its own VideoWork.lock section, and
             \* the playlist queue that saves the photos is written in a later one (PlaylistQueue.start).
             /\ videoHandOff' = TRUE
             /\ UNCHANGED <<engine, service, hasActive, hasSchedPaused, wanted, userShutdown, userPausedAll,
                            pausedAllIntent, hasVideo, videoHeld>>
          \/ /\ UNCHANGED videoHandOff
             /\ IF engine = "running" THEN
                  \* While the schedule holds transfers the new download waits for it, as a feed match does.
                  /\ hasActive' = (hasActive \/ ~scheduleHeld)
                  /\ hasSchedPaused' = (hasSchedPaused \/ scheduleHeld)
                  /\ service' = IF scheduleHeld THEN service ELSE "foreground"
                  /\ hasVideo' = FALSE
                  /\ pausedAllIntent' = FALSE
                  /\ UNCHANGED <<engine, wanted, userShutdown, userPausedAll, videoHeld>>
                ELSE
                  /\ hasVideo' = FALSE
                  /\ UNCHANGED <<engine, service, hasActive, hasSchedPaused, wanted, userShutdown, userPausedAll,
                                 pausedAllIntent, videoHeld>>
  /\ UNCHANGED <<process, app, hasRulePaused, hasUserPaused, scheduleHeld, holdForPaused,
                 queuedHeadless, card, sd, polledStale, hasParked, hasHandPaused, handRunByAll, stopPending, stopIntent,
                 stoppedByYou, stopping, startHeld, resumeTap, startAll, startAllCut>>

\* PlaylistQueue.start writes the photos' queue under VideoWork.lock; the job ends and the queue is the item now. A stop
\* may have run since the job's check: the queue is written held when a stop runs or the job it came from is held
\* (EngineHost.holdNewVideo), so it doesn't download after the stop. A job you took back meanwhile has its queue taken
\* back too (PlaylistQueue.takeBack). The rejected "handOffUnheld" design wrote the queue unheld, and its runner went on
\* after Stop Maglev.
VideoHandOffSaves ==
  /\ process = "alive"
  /\ videoHandOff
  /\ videoHandOff' = FALSE
  /\ videoHeld' = IF ~hasVideo THEN videoHeld
                  ELSE IF DESIGN = "handOffUnheld" THEN FALSE
                  ELSE (stopping \/ videoHeld)
  /\ UNCHANGED <<process, app, engine, service, hasActive, hasRulePaused, hasUserPaused, hasSchedPaused, wanted,
                 userShutdown, userPausedAll, scheduleHeld, holdForPaused, queuedHeadless, pausedAllIntent, card, sd,
                 polledStale, hasParked, hasHandPaused, handRunByAll, stopPending, stopIntent, stoppedByYou, stopping,
                 startHeld, resumeTap, hasVideo, videoAdding, startAll, startAllCut>>

\* The video work that runs finishes with nothing left to add (everything was already in Transfers).
VideoFinishes ==
  /\ VideoRuns
  /\ ~videoAdding
  /\ ~videoHandOff
  /\ hasVideo' = FALSE
  /\ UNCHANGED <<process, app, engine, service, hasActive, hasRulePaused, hasUserPaused, hasSchedPaused, wanted,
                 userShutdown, userPausedAll, scheduleHeld, holdForPaused, queuedHeadless, pausedAllIntent, card, sd,
                 polledStale, hasParked, hasHandPaused, handRunByAll, stopPending, stopIntent, stoppedByYou, stopping,
                 startHeld, resumeTap, videoHeld, videoAdding, videoHandOff, startAll, startAllCut>>

\* You tap Start all on the Not started rows (the model's rows paused by hand stand for them). It is you starting
\* something, so a Stop Maglev before it no longer holds what it starts. EngineHost.startQueued runs on maglev-control.
YouTapStartAll ==
  /\ process = "alive"
  /\ app = "front"
  /\ engine = "running"
  /\ hasHandPaused
  /\ startAll = "none"
  /\ startAll' = "fresh"
  /\ stopIntent' = FALSE
  /\ UNCHANGED <<process, app, engine, service, hasActive, hasRulePaused, hasUserPaused, hasSchedPaused, wanted,
                 userShutdown, userPausedAll, scheduleHeld, holdForPaused, queuedHeadless, pausedAllIntent, card, sd,
                 polledStale, hasParked, hasHandPaused, handRunByAll, stopPending, stoppedByYou, stopping, startHeld,
                 resumeTap, hasVideo, videoHeld, videoAdding, videoHandOff, startAllCut>>

\* startQueued judges the row on maglev-control. A Pause all or a Stop Maglev since the tap ended the Start all already
\* (PauseAllCounted); a stop that is still running (`stopping`) or an engine found stopped (NOT_INITIALIZED) ends it here.
\* Otherwise it starts the row (StartAllRowLands) in the same maglev-control task, so the stop's run, queued on that
\* thread, can't come between them (YouStopTap). Other steps can, also ones the code runs on maglev-control (a headless
\* start, a Resume all from the notification), which only allows more.
StartAllRowChecks ==
  /\ process = "alive"
  /\ startAll = "fresh"
  /\ startAll' = IF engine = "running" /\ ~stopping THEN "resuming" ELSE "none"
  /\ UNCHANGED <<process, app, engine, service, hasActive, hasRulePaused, hasUserPaused, hasSchedPaused, wanted,
                 userShutdown, userPausedAll, scheduleHeld, holdForPaused, queuedHeadless, pausedAllIntent, card, sd,
                 polledStale, hasParked, hasHandPaused, handRunByAll, stopPending, stopIntent, stoppedByYou, stopping,
                 startHeld, resumeTap, hasVideo, videoHeld, videoAdding, videoHandOff, startAllCut>>

\* The row starts (resumeTorrent / resumeDownload), like a Resume by hand. With no engine by now it fails.
StartAllRowLands ==
  /\ process = "alive"
  /\ startAll = "resuming"
  /\ startAll' = "none"
  /\ IF engine = "running" /\ hasHandPaused
       THEN /\ hasHandPaused' = FALSE
            /\ hasActive' = TRUE
            /\ service' = "foreground"
            /\ wanted' = TRUE
            /\ userShutdown' = FALSE
            /\ userPausedAll' = FALSE
            /\ scheduleHeld' = FALSE
            /\ holdForPaused' = FALSE
            /\ pausedAllIntent' = FALSE
       ELSE UNCHANGED <<hasHandPaused, hasActive, service, wanted, userShutdown, userPausedAll, scheduleHeld,
                        holdForPaused, pausedAllIntent>>
  /\ UNCHANGED <<process, app, engine, hasRulePaused, hasUserPaused, hasSchedPaused, queuedHeadless, card, sd,
                 polledStale, hasParked, handRunByAll, stopPending, stopIntent, stoppedByYou, stopping, startHeld,
                 resumeTap, hasVideo, videoHeld, videoAdding, videoHandOff, startAllCut>>

Next ==
  \/ YouAddWork
  \/ YouAddSdWork
  \/ CardRemoved
  \/ CardReturns
  \/ SeedGetsParked
  \/ ParkedTakesSlot
  \/ WorkFinishes
  \/ RulePausesWork
  \/ RuleClearsWork
  \/ YouPauseOne
  \/ YouResumeOne
  \/ YouGoHome
  \/ YouOpenApp
  \/ YouPauseAllFromNotification
  \/ YouTapResumeAll
  \/ RunResumeAll
  \/ PollAndDriveService
  \/ SchedulePauses
  \/ ScheduleWindowOpens
  \/ YouStopTap
  \/ StopShutdown
  \/ AndroidKillsProcess
  \/ AndroidStickyRestart
  \/ RunQueuedHeadless
  \/ FeedDrain(FALSE)
  \/ FeedDrain(TRUE)
  \/ YouStartVideo
  \/ YouResumeVideoRow
  \/ VideoStartsAdd
  \/ VideoAddLands
  \/ VideoHandOffSaves
  \/ YouEndVideo
  \/ VideoFinishes
  \/ YouTapStartAll
  \/ StartAllRowChecks
  \/ StartAllRowLands

Spec == Init /\ [][Next]_vars

\* --- Rules (invariants) ---

\* In-memory state is always cleared when the process is dead.
MemoryDiesWithProcess ==
  process = "dead" =>
    (app = "closed" /\ engine = "stopped" /\ service = "stopped"
     /\ ~holdForPaused /\ queuedHeadless = "none"
     /\ ~stopping /\ ~startHeld /\ resumeTap = "none" /\ ~videoAdding /\ ~videoHandOff /\ startAll = "none")

\* After the user taps Stop Maglev, nothing starts headlessly until the user starts Maglev again (opening the app,
\* tapping a feed match's notice, or starting work).
ShutdownStaysStopped ==
  (userShutdown /\ app = "closed") =>
    (engine = "stopped" /\ (queuedHeadless = "none" => service = "stopped"))

\* After the user taps Pause all, once the notification hold is gone (e.g. after process death),
\* service_wanted must stay FALSE, the service must stay stopped, and a headless restart must
\* never start the engine. Transfers a rule or the schedule had paused do not lift this.
PausedAllStaysStopped ==
  (pausedAllIntent /\ app = "closed" /\ ~holdForPaused) =>
    (~wanted /\ (queuedHeadless = "none" => service = "stopped") /\ (userPausedAll => engine = "stopped"))

\* While the schedule holds transfers (and no other work or notification hold is active),
\* the foreground service does not stay running.
ScheduleHoldStopsService ==
  (scheduleHeld /\ ~RealWork /\ ~(holdForPaused /\ AnyUserPaused)) =>
    (queuedHeadless = "none" => service = "stopped")

\* After the user taps Pause all, nothing runs until Resume all (or new work): not a transfer
\* a rule or the schedule had paused before, when that rule clears or the schedule window opens.
PauseAllHoldsEverything ==
  pausedAllIntent => (~hasActive /\ sd /= "active")

\* Resume all from the notification or the tile starts only what Pause all stopped: a transfer you
\* paused by hand stays paused.
ResumeAllKeepsHandPauses ==
  ~handRunByAll

\* A poll that runs with the SD card in never leaves a transfer marked "SD card isn't there".
\* Resume refuses such a transfer and the banner only offers Move, so it would be stuck.
StorageReturnNoticed ==
  ~polledStale

\* After Stop Maglev the engine stays stopped until you start Maglev again: open it, tap a feed match's notice, or
\* Resume all. A feed check on its own never starts it.
StopStaysStopped ==
  stoppedByYou => engine = "stopped"

\* A pause that Stop Maglev left for the next start waits only while the engine is stopped, or while the engine keeps
\* Rust's startup hold because that pause failed: every start runs it first, and the stop itself never starts the
\* engine. A stop whose own pause the engine refused saves it too, between that pause and its shutdown.
StopPendingOnlyWhileStopped ==
  stopPending => (engine = "stopped" \/ startHeld \/ stopping)

\* Rust's startup hold stays only while the pause Stop Maglev left is still owed: it lifts once that pause works.
HoldOnlyWhileOwed ==
  startHeld => (stopPending /\ engine = "running")

\* After Stop Maglev nothing runs until you start something yourself (add or resume work, Resume all, start video
\* work, or a feed match added once Maglev is started again), also when the tap found no engine and the pause had to
\* wait, when that pause failed (the startup hold keeps what was restored), and when a feed check or a Resume all
\* races the stop. Playlist queues and video jobs wait too: they are not transfers Pause all can pause, and an add one
\* of them had on its way is held at the add. A transfer whose pause the engine refused runs only until the stop's
\* shutdown, just after; the next start pauses it first (stop_pending).
StopHoldsEverything ==
  stopIntent => (~VideoRuns /\ (engine = "stopped" \/ startHeld \/ (~hasActive /\ sd /= "active")
                                \/ (stopping /\ stopPending)))

\* A queue or job stays in video_held_ids only while it has work left: one you stopped or took back leaves the set.
HeldOnlyWhileLive ==
  videoHeld => hasVideo

\* A Start all ends early only for a Pause all or a Stop Maglev you tapped after it, never for a pause Maglev runs by
\* itself (the one a stop left for the next start).
StartAllEndsOnlyForYou ==
  ~startAllCut

\* The foreground service never stays up with no running engine once any queued start has finished.
NoOrphanService ==
  (queuedHeadless = "none" /\ service = "foreground") => engine = "running"
=============================================================================

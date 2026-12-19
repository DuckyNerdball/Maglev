--------------------------- MODULE ServiceRestart ---------------------------
(* Models the background foreground service, EngineHost lifecycle and headless
   restart rules across process death:
     - MaglevTorrentService.kt (START_STICKY, notification actions, the feed drain)
     - MaglevTileService.kt (Quick Settings tile Pause all / Resume all)
     - EngineHost.kt (lifecycleLock, shutdownEpoch, driveService, headlessStart,
       engineReadyForAction, setWanted)
     - RestartPolicy.kt (RestartPolicy.decide)

   After Android kills the process, a sticky restart, a schedule alarm, a
   Shut down tap, and a notification/tile Pause all or Resume all tap can race.
   The rules below ensure a user shutdown stays stopped headlessly, Pause all
   holds every transfer (including ones a rule or the schedule had paused) until
   Resume all, Pause all stays stopped after process death, a schedule hold keeps
   the service down, no orphan foreground service stays up without an engine, and a
   poll never leaves a torrent marked "SD card isn't there" while the card is back. *)

CONSTANTS
  DESIGN  \* "fixed", "holdClearsPaused", "skipRulePaused", "skipParked", "noMountRecheck",
          \* "noEpochGuard", "noIntentFlags", or "resumeHandPaused"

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
  stoppedByYou     \* ghost: you tapped Stop Maglev and have not started Maglev again (opened it, tapped a feed
                   \* match's notice, Resume all)

vars == <<process, app, engine, service, hasActive, hasRulePaused,
          hasUserPaused, hasSchedPaused, wanted, userShutdown,
          userPausedAll, scheduleHeld, holdForPaused, queuedHeadless,
          pausedAllIntent, card, sd, polledStale, hasParked, hasHandPaused, handRunByAll,
          stopPending, stopIntent, stoppedByYou>>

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

\* The user adds a transfer or resumes one in the app (setWanted(true) clears stop flags).
YouAddWork ==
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
  /\ UNCHANGED <<hasHandPaused, handRunByAll>>
  /\ UNCHANGED <<card, polledStale, stopIntent>>
  /\ app \in {"back", "closed"}
  /\ process' = "alive"
  /\ app' = "front"
  /\ engine' = "running"
  /\ holdForPaused' = FALSE
  /\ userShutdown' = FALSE
  /\ stoppedByYou' = FALSE
  /\ IF stopPending
       THEN PauseEverything /\ stopPending' = FALSE
       ELSE UNCHANGED <<hasActive, hasRulePaused, hasSchedPaused, hasUserPaused, sd, hasParked,
                        wanted, userPausedAll, stopPending>>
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
  /\ UNCHANGED <<stopPending, stopIntent, stoppedByYou>>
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

\* The user taps "Resume all" on the foreground notification or Quick Settings tile.
\* After process death, engineReadyForAction starts the engine first; poll then calls setWanted(true).
YouResumeAllFromNotification ==
  /\ ((process = "alive" /\ service = "foreground" /\ engine = "running")
      \/ process = "dead")
  /\ hasUserPaused \/ stopPending
  /\ stopPending' = FALSE
  /\ stopIntent' = FALSE
  /\ stoppedByYou' = FALSE
  /\ process' = "alive"
  /\ app' = IF process = "dead" THEN "closed" ELSE app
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
  \* After a Stop Maglev that found no engine, the start runs that stop's pause first, so this Resume all also starts
  \* what the stop held: schedule-paused and parked transfers too.
  /\ hasSchedPaused' = IF stopPending THEN FALSE ELSE hasSchedPaused
  /\ hasParked' = IF stopPending THEN FALSE ELSE hasParked
  /\ LET sdNow == IF stopPending /\ sd = "active" THEN "user"
                  ELSE IF stopPending /\ sd = "gone" THEN "userGone"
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

\* The user taps "Stop Maglev" on the notification (or the Settings row; one path, under lifecycleLock): bump
\* shutdownEpoch, stop engine and service, close the app task (finishAppTasks), and persist user_shutdown.
\* With the engine up, pauseAll runs first, so nothing comes back on the next start. With no engine (the process was
\* dead, or only a sticky-restart placeholder was up) the tap never starts it: starting it would resume what was saved
\* as running, maybe over mobile data, before the pause. It saves stop_pending, user_paused_all and service_wanted =
\* false instead, and the next engine start pauses first. A tap once Maglev is already stopped (a double tap, or the
\* Settings row right after) changes nothing.
YouShutdown ==
  /\ UNCHANGED <<hasHandPaused, handRunByAll>>
  /\ UNCHANGED <<card, polledStale>>
  /\ \/ /\ process = "alive"
        /\ engine = "running"
        /\ (service = "foreground" \/ app = "front")
        /\ PauseEverything
        /\ UNCHANGED stopPending
     \/ /\ engine = "stopped"
        /\ ~userShutdown
        /\ stopPending' = TRUE
        /\ wanted' = FALSE
        /\ userPausedAll' = TRUE
        /\ UNCHANGED <<hasActive, hasRulePaused, hasSchedPaused, hasUserPaused, sd, hasParked>>
  /\ process' = "alive"
  /\ app' = "closed"
  /\ engine' = "stopped"
  /\ service' = "stopped"
  /\ userShutdown' = TRUE
  /\ holdForPaused' = FALSE
  /\ stopIntent' = TRUE
  /\ stoppedByYou' = TRUE
  /\ queuedHeadless' = IF queuedHeadless = "fresh" THEN "stale" ELSE queuedHeadless
  /\ UNCHANGED <<scheduleHeld, pausedAllIntent>>

\* Android kills the process while Maglev is not in front. All in-memory state is lost.
AndroidKillsProcess ==
  /\ UNCHANGED <<stopPending, stopIntent, stoppedByYou>>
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
  /\ UNCHANGED <<card, polledStale, stopIntent, stoppedByYou>>
  /\ process = "alive"
  /\ queuedHeadless /= "none"
  /\ IF queuedHeadless = "stale" /\ DESIGN /= "noEpochGuard" THEN
       \* Shutdown happened after this start was queued: never resurrect the engine.
       /\ service' = IF engine = "stopped" THEN "stopped" ELSE service
       /\ queuedHeadless' = "none"
       /\ UNCHANGED <<process, app, engine, hasActive, hasRulePaused, hasUserPaused,
                      hasSchedPaused, wanted, userShutdown, userPausedAll,
                      scheduleHeld, holdForPaused, pausedAllIntent, sd, hasParked, stopPending>>
     ELSE IF queuedHeadless = "stale" /\ DESIGN = "noEpochGuard" THEN
       \* Rejected design: without the shutdownEpoch guard, the stale start brings the engine back.
       /\ engine' = "running"
       /\ service' = "foreground"
       /\ queuedHeadless' = "none"
       /\ UNCHANGED <<process, app, hasActive, hasRulePaused, hasUserPaused,
                      hasSchedPaused, wanted, userShutdown, userPausedAll,
                      scheduleHeld, holdForPaused, pausedAllIntent, sd, hasParked, stopPending>>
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
                           scheduleHeld, holdForPaused, pausedAllIntent, sd, hasParked, stopPending>>
          ELSE IF stopPending THEN
            \* startEngine runs the pause Stop Maglev left first; what is left to count decides the service.
            /\ engine' = "running"
            /\ PauseEverything
            /\ stopPending' = FALSE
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
                           scheduleHeld, holdForPaused, pausedAllIntent, sd, hasParked, stopPending>>

\* FeedWorker queued feed matches and started the service with ACTION_DRAIN_FEED_ADDS; byUser is a tap on the
\* matches' "Tap to download" notice (EngineHost.drainFeedAdds). Only Stop Maglev with no engine running keeps a
\* check from starting the engine: the matches stay queued, the notice is posted, and the service stops. A tap is
\* you starting something, so it clears user_shutdown first. Otherwise the engine starts (running a pause Stop
\* Maglev left first) and the match is added: it runs, or waits for the schedule while the schedule holds.
FeedDrain(byUser) ==
  /\ UNCHANGED <<hasHandPaused, handRunByAll>>
  /\ UNCHANGED <<card, polledStale>>
  /\ ~hasActive
  /\ process' = "alive"
  /\ app' = IF process = "dead" THEN "closed" ELSE app
  /\ IF userShutdown /\ ~byUser /\ engine = "stopped" THEN
       /\ service' = "stopped"
       /\ UNCHANGED <<engine, hasActive, hasRulePaused, hasUserPaused, hasSchedPaused, wanted,
                      userShutdown, userPausedAll, scheduleHeld, holdForPaused, queuedHeadless,
                      pausedAllIntent, sd, hasParked, stopPending, stopIntent, stoppedByYou>>
     ELSE
       LET p == stopPending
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
          /\ stopPending' = FALSE
          /\ stopIntent' = FALSE
          /\ stoppedByYou' = IF byUser THEN FALSE ELSE stoppedByYou
          /\ service' = IF ~scheduleHeld \/ rule1 \/ sd1 \in {"active", "gone"}
                           \/ (holdForPaused /\ (user1 \/ hasHandPaused))
                        THEN "foreground"
                        ELSE IF queuedHeadless /= "none" THEN service
                        ELSE "stopped"
          /\ UNCHANGED <<scheduleHeld, holdForPaused, queuedHeadless>>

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
  \/ YouResumeAllFromNotification
  \/ PollAndDriveService
  \/ SchedulePauses
  \/ ScheduleWindowOpens
  \/ YouShutdown
  \/ AndroidKillsProcess
  \/ AndroidStickyRestart
  \/ RunQueuedHeadless
  \/ FeedDrain(FALSE)
  \/ FeedDrain(TRUE)

Spec == Init /\ [][Next]_vars

\* --- Rules (invariants) ---

\* In-memory state is always cleared when the process is dead.
MemoryDiesWithProcess ==
  process = "dead" =>
    (app = "closed" /\ engine = "stopped" /\ service = "stopped"
     /\ ~holdForPaused /\ queuedHeadless = "none")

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

\* A pause that Stop Maglev left for the next start waits only while the engine is stopped: every start runs it
\* first, and the stop itself never starts the engine.
\* After Stop Maglev the engine stays stopped until you start Maglev again: open it, tap a feed match's notice, or
\* Resume all. A feed check on its own never starts it.
StopStaysStopped ==
  stoppedByYou => engine = "stopped"

StopPendingOnlyWhileStopped ==
  stopPending => engine = "stopped"

\* After Stop Maglev nothing runs until you start something yourself (add or resume work, Resume all, or a feed
\* match added once Maglev is started again), also when the tap found no engine and the pause had to wait.
StopHoldsEverything ==
  stopIntent => (engine = "stopped" \/ (~hasActive /\ sd /= "active"))

\* The foreground service never stays up with no running engine once any queued start has finished.
NoOrphanService ==
  (queuedHeadless = "none" /\ service = "foreground") => engine = "running"
=============================================================================

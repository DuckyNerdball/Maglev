---------------------------- MODULE SidecarFlush ----------------------------
(* The resume file (sidecar) of a link download, written next to the download
   in the user's folder. A running transfer writes it every 2 s. The write and
   its flush to the disk run with the download list unlocked; only the rename
   that puts it in place runs under the lock, and only when nothing has written
   or deleted the sidecar since the write took its ticket. A pause, a new link,
   a removal and Shut down write or delete the sidecar under the lock
   themselves. Android may close Maglev between a write's flush and its
   rename, which leaves the temp file in the user's folder.

   One download is enough: the writes of two downloads never touch the same
   file. Each action is one stretch of code under the download list's lock, or
   one stretch with no lock held; the README maps each to its code. *)

EXTENDS Naturals

CONSTANTS
  MaxClock,   \* bounds the writes, so TLC finishes; every write takes a fresh stamp
  DESIGN      \* "fixed" (SidecarFlush.cfg), "shutdownNoBump" (ShutdownNoBump.cfg) or "noStartSweep" (NoStartSweep.cfg)

VARIABLES
  engine,     \* "up", "shutDown" (Shut down ran, the process lives on a moment) or "dead" (Android closed Maglev)
  listed,     \* the download is in the list
  st,         \* "running" or "paused"
  task,       \* the transfer task runs and takes new tickets
  epoch,      \* Live::side_epoch: bumped by every write or deletion of the sidecar under the lock; memory only
  clock,      \* the last stamp given out; a bigger stamp means newer positions
  disk,       \* the stamp of the sidecar in place; 0 = no sidecar
  lastEvent,  \* the stamp of the newest sidecar an event wrote under the lock
  removed,    \* the download was removed
  wpc,        \* the periodic write: "idle", "ticketed" (ticket taken) or "staged" (temp file written and flushed)
  wticket,    \* the epoch the periodic write read with its ticket
  wsnap,      \* the stamp of the positions the periodic write staged
  youngTemps, \* temp files a kill left in the folder, younger than the sweep's minimum age
  oldTemps,   \* temp files a kill left in the folder, older than the sweep's minimum age
  justSwept   \* the start's sweep has just run (and nothing else since)

vars == <<engine, listed, st, task, epoch, clock, disk, lastEvent, removed, wpc, wticket, wsnap,
          youngTemps, oldTemps, justSwept>>

TypeOK ==
  /\ engine \in {"up", "shutDown", "dead"}
  /\ listed \in BOOLEAN
  /\ st \in {"running", "paused"}
  /\ task \in BOOLEAN
  /\ epoch \in Nat
  /\ clock \in 0..MaxClock
  /\ disk \in 0..MaxClock
  /\ lastEvent \in 0..MaxClock
  /\ removed \in BOOLEAN
  /\ wpc \in {"idle", "ticketed", "staged"}
  /\ wticket \in Nat
  /\ wsnap \in 0..MaxClock
  /\ youngTemps \in Nat
  /\ oldTemps \in Nat
  /\ justSwept \in BOOLEAN

Init ==
  /\ engine = "up"
  /\ listed = TRUE
  /\ st = "running"
  /\ task = TRUE
  /\ epoch = 0
  /\ clock = 0
  /\ disk = 0
  /\ lastEvent = 0
  /\ removed = FALSE
  /\ wpc = "idle"
  /\ wticket = 0
  /\ wsnap = 0
  /\ youngTemps = 0
  /\ oldTemps = 0
  /\ justSwept = FALSE

\* An event writes the sidecar under the lock with a fresh stamp and bumps the count.
EventWrites ==
  /\ clock < MaxClock
  /\ clock' = clock + 1
  /\ disk' = clock + 1
  /\ lastEvent' = clock + 1
  /\ epoch' = epoch + 1

Writer == <<wpc, wticket, wsnap>>
Temps == <<youngTemps, oldTemps>>

\* ---- the transfer's periodic write ----

\* Under the lock: read the count (side_ticket).
TransferTakesTicket ==
  /\ engine = "up" /\ listed /\ task /\ wpc = "idle"
  /\ wpc' = "ticketed"
  /\ wticket' = epoch
  /\ justSwept' = FALSE
  /\ UNCHANGED <<engine, listed, st, task, epoch, clock, disk, lastEvent, removed, wsnap, Temps>>

\* No lock: snapshot the positions, write them to a temp file and flush it (Sidecar::stage). The aborted task of a
\* pause or Shut down still finishes this stretch: it runs inside block_in_place, which an abort does not stop.
TransferStagesWrite ==
  /\ engine # "dead" /\ wpc = "ticketed" /\ clock < MaxClock
  /\ clock' = clock + 1
  /\ wsnap' = clock + 1
  /\ wpc' = "staged"
  /\ justSwept' = FALSE
  /\ UNCHANGED <<engine, listed, st, task, epoch, disk, lastEvent, removed, wticket, Temps>>

\* Under the lock: rename the temp file into place only when the download is listed and the count is the ticket's;
\* otherwise delete the temp file (save_side, Staged::commit / Drop).
TransferCommitsWrite ==
  /\ engine # "dead" /\ wpc = "staged"
  /\ disk' = IF listed /\ epoch = wticket THEN wsnap ELSE disk
  /\ wpc' = "idle"
  /\ justSwept' = FALSE
  /\ UNCHANGED <<engine, listed, st, task, epoch, clock, lastEvent, removed, wticket, wsnap, Temps>>

\* ---- what you do, each one step of the download machine under the lock ----

YouPause ==
  /\ engine = "up" /\ listed /\ st = "running"
  /\ EventWrites
  /\ st' = "paused"
  /\ task' = FALSE
  /\ justSwept' = FALSE
  /\ UNCHANGED <<engine, listed, removed, Writer, Temps>>

\* Resume steps the machine and the new transfer writes its first sidecar under the lock.
YouResume ==
  /\ engine = "up" /\ listed /\ st = "paused"
  /\ EventWrites
  /\ st' = "running"
  /\ task' = TRUE
  /\ justSwept' = FALSE
  /\ UNCHANGED <<engine, listed, removed, Writer, Temps>>

\* A new link for a paused download records the bytes it vouched for in the same step.
YouGiveNewLink ==
  /\ engine = "up" /\ listed /\ st = "paused"
  /\ EventWrites
  /\ justSwept' = FALSE
  /\ UNCHANGED <<engine, listed, st, task, removed, Writer, Temps>>

YouRemove ==
  /\ engine = "up" /\ listed
  /\ listed' = FALSE
  /\ disk' = 0
  /\ removed' = TRUE
  /\ task' = FALSE
  /\ epoch' = epoch + 1
  /\ justSwept' = FALSE
  /\ UNCHANGED <<engine, st, clock, lastEvent, Writer, Temps>>

\* Shut down (the notification, or the engine stopping): a running download's sidecar is written once more and its
\* task aborted. The state stays running on disk, so the next start queues it again.
YouShutDown ==
  /\ engine = "up"
  /\ engine' = "shutDown"
  /\ task' = FALSE
  /\ IF listed /\ st = "running"
       THEN /\ clock < MaxClock
            /\ clock' = clock + 1
            /\ disk' = clock + 1
            /\ lastEvent' = clock + 1
            /\ epoch' = IF DESIGN = "shutdownNoBump" THEN epoch ELSE epoch + 1
       ELSE UNCHANGED <<clock, disk, lastEvent, epoch>>
  /\ justSwept' = FALSE
  /\ UNCHANGED <<listed, st, removed, Writer, Temps>>

\* ---- Android and time ----

\* Memory is lost: the count and the periodic write. A staged temp file stays in the folder.
AndroidKillsMaglev ==
  /\ engine # "dead"
  /\ engine' = "dead"
  /\ youngTemps' = IF wpc = "staged" THEN youngTemps + 1 ELSE youngTemps
  /\ wpc' = "idle"
  /\ task' = FALSE
  /\ epoch' = 0
  /\ justSwept' = FALSE
  /\ UNCHANGED <<listed, st, clock, disk, lastEvent, removed, wticket, wsnap, oldTemps>>

\* The engine starts: the sweep deletes the temp files old enough (sweep_sidecar_temps), then a running download's
\* transfer starts again.
MaglevStarts ==
  /\ engine = "dead"
  /\ engine' = "up"
  /\ task' = (listed /\ st = "running")
  /\ oldTemps' = IF DESIGN = "noStartSweep" THEN oldTemps ELSE 0
  /\ justSwept' = TRUE
  /\ UNCHANGED <<listed, st, epoch, clock, disk, lastEvent, removed, Writer, youngTemps>>

MinutesPass ==
  /\ youngTemps > 0
  /\ oldTemps' = oldTemps + youngTemps
  /\ youngTemps' = 0
  /\ justSwept' = FALSE
  /\ UNCHANGED <<engine, listed, st, task, epoch, clock, disk, lastEvent, removed, Writer>>

Next ==
  \/ TransferTakesTicket
  \/ TransferStagesWrite
  \/ TransferCommitsWrite
  \/ YouPause
  \/ YouResume
  \/ YouGiveNewLink
  \/ YouRemove
  \/ YouShutDown
  \/ AndroidKillsMaglev
  \/ MaglevStarts
  \/ MinutesPass

Spec == Init /\ [][Next]_vars

\* ---- rules ----

\* The sidecar in place is never older than the newest one an event wrote: a pause, a new link or Shut down is never
\* undone by a periodic write that started before it.
NoStaleSidecar == listed => disk >= lastEvent

\* A removed download's sidecar never comes back.
RemovedStaysGone == removed => disk = 0

\* No temp file old enough to sweep survives the start's sweep.
NoTempSurvivesSweep == justSwept => oldTemps = 0

=============================================================================

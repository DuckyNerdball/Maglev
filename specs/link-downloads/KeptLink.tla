------------------------------ MODULE KeptLink ------------------------------
(* A link whose only secret is its query (a TorBox direct link with ?token=...,
   a signed CDN link) is kept whole across a restart.

   The download list on disk never holds the query: it keeps scheme, host and
   path. The whole link goes to the phone's encrypted store instead (Kotlin,
   AES-GCM under an Android Keystore key). The two writes are separate steps:
   Rust saves the list (SaveList) and Kotlin copies the set of whole links Rust
   holds into the store (SyncRead, then SyncWrite). Either can land first, and
   Android can close Maglev between them.

   At the next start Kotlin hands the store to Rust before the list is read
   (Start, one step under the engine's init lock). A record takes the stored link
   only when the link's scheme, host and path are the ones the list saved;
   otherwise, or with no stored link (the Keystore key is gone, or Maglev closed
   before Kotlin wrote it), it waits for a new link with its bytes, as before.
   The first sync after every start runs whatever changed, so a link whose record
   went away before Kotlin heard of it is dropped then.

   Links: a1 and a2 are two signed links to file a (same path, other token), b1
   is a link to another file b. *)

CONSTANTS
  DESIGN  \* "kept" (KeptLink.cfg), "noLinkCheck", "forgetOnRemove" or "noSyncAtStart" (rejected)

Links == {"a1", "a2", "b1"}
Paths == {"a", "b"}
Path(l) == IF l \in {"a1", "a2"} THEN "a" ELSE IF l = "b1" THEN "b" ELSE l

VARIABLES
  up,      \* Maglev's process runs with the engine started
  st,      \* the download in Rust's memory: "none" (no record), "active" (queued, running or paused), "waiting" (needs a new link), "done"
  link,    \* the link in Rust's memory: a whole link, a bare path ("a", "b") when the query was lost, "-" for no record
  bytes,   \* whose bytes the part file holds: "none", "a" or "b" (on disk, survives a restart)
  diskSt,  \* the state the saved list holds
  diskPath,\* the path the saved list holds ("-" with no record): never a token
  store,   \* Kotlin's encrypted store for this download: a whole link or "none" (survives a restart)
  dirty,   \* Rust's set of whole links changed since Kotlin last read it (memory)
  snap,    \* what Kotlin read and has not written yet: a whole link, "none", or "idle" (memory)
  forget   \* only "forgetOnRemove": Kotlin owes a delete after a remove (memory)

vars == <<up, st, link, bytes, diskSt, diskPath, store, dirty, snap, forget>>

States == {"none", "active", "waiting", "done"}

\* The whole link Rust would give Kotlin for this download, or "none".
Kept == IF st \in {"active", "waiting"} /\ link \in Links THEN link ELSE "none"
PathOf(l) == IF l = "-" THEN "-" ELSE Path(l)

TypeOK ==
  /\ up \in BOOLEAN
  /\ st \in States
  /\ link \in Links \cup Paths \cup {"-"}
  /\ bytes \in {"none"} \cup Paths
  /\ diskSt \in States
  /\ diskPath \in Paths \cup {"-"}
  /\ store \in Links \cup {"none"}
  /\ dirty \in BOOLEAN
  /\ snap \in Links \cup {"none", "idle"}
  /\ forget \in BOOLEAN

Init ==
  /\ up = TRUE
  /\ st = "none" /\ link = "-" /\ bytes = "none"
  /\ diskSt = "none" /\ diskPath = "-"
  /\ store = "none" /\ dirty = FALSE /\ snap = "idle" /\ forget = FALSE

\* ---- Rust: each step is one lock on the download list; every change marks the whole-link set as changed ----

YouAdd(l) ==
  /\ up /\ st = "none" /\ bytes = "none"
  /\ st' = "active" /\ link' = l /\ dirty' = TRUE
  /\ UNCHANGED <<up, bytes, diskSt, diskPath, store, snap, forget>>

\* The state change that starts a transfer is saved before the transfer runs (`dispatch` saves, then returns the
\* effect that starts it), so the list names the file before its first byte.
Write ==
  /\ up /\ st = "active" /\ link \in Links /\ diskPath = Path(link)
  /\ bytes \in {"none", Path(link)}
  /\ bytes' = Path(link)
  /\ UNCHANGED <<up, st, link, diskSt, diskPath, store, dirty, snap, forget>>

Finish ==
  /\ up /\ st = "active" /\ link \in Links /\ bytes = Path(link)
  /\ st' = "done" /\ dirty' = TRUE
  /\ UNCHANGED <<up, link, bytes, diskSt, diskPath, store, snap, forget>>

\* A resume met a page: the download waits for a new link, still holding its whole link and its bytes.
LinkRunsOut ==
  /\ up /\ st = "active"
  /\ st' = "waiting" /\ dirty' = TRUE
  /\ UNCHANGED <<up, link, bytes, diskSt, diskPath, store, snap, forget>>

\* Paste a link: the same file keeps the bytes; another file is your Start over, in the same step.
YouGiveLink(l) ==
  /\ up /\ st \in {"active", "waiting"} /\ l # link
  /\ bytes' = IF bytes = "none" \/ Path(l) = PathOf(link) THEN bytes ELSE "none"
  /\ st' = "active" /\ link' = l /\ dirty' = TRUE
  /\ UNCHANGED <<up, diskSt, diskPath, store, snap>>
  /\ forget' = forget

YouRemove ==
  /\ up /\ st # "none"
  /\ st' = "none" /\ link' = "-" /\ bytes' = "none" /\ dirty' = TRUE
  /\ forget' = (DESIGN = "forgetOnRemove")
  /\ UNCHANGED <<up, diskSt, diskPath, store, snap>>

\* The list is written: scheme, host and path only.
SaveList ==
  /\ up /\ <<diskSt, diskPath>> # <<st, PathOf(link)>>
  /\ diskSt' = st /\ diskPath' = PathOf(link)
  /\ UNCHANGED <<up, st, link, bytes, store, dirty, snap, forget>>

\* ---- Kotlin: read Rust's whole links, then write the store ----

SyncRead ==
  /\ up /\ dirty /\ snap = "idle"
  /\ snap' = Kept /\ dirty' = FALSE
  /\ UNCHANGED <<up, st, link, bytes, diskSt, diskPath, store, forget>>

\* The store becomes exactly what was read: a link that is not in the set is deleted.
\* "forgetOnRemove" only adds here and deletes after a remove (KotlinForgets).
SyncWrite ==
  /\ up /\ snap # "idle"
  /\ store' = IF DESIGN = "forgetOnRemove" /\ snap = "none" THEN store ELSE snap
  /\ snap' = "idle"
  /\ UNCHANGED <<up, st, link, bytes, diskSt, diskPath, dirty, forget>>

KotlinForgets ==
  /\ up /\ forget
  /\ store' = "none" /\ forget' = FALSE
  /\ UNCHANGED <<up, st, link, bytes, diskSt, diskPath, dirty, snap>>

\* ---- Android and the phone ----

AndroidKillsMaglev ==
  /\ up
  /\ up' = FALSE /\ st' = "none" /\ link' = "-" /\ dirty' = FALSE /\ snap' = "idle" /\ forget' = FALSE
  /\ UNCHANGED <<bytes, diskSt, diskPath, store>>

\* A restore onto another phone, or a Keystore that lost its key: nothing opens the store any more.
KeyLost ==
  /\ ~up /\ store # "none"
  /\ store' = "none"
  /\ UNCHANGED <<up, st, link, bytes, diskSt, diskPath, dirty, snap, forget>>

\* Kotlin hands the store to Rust, then Rust reads the list (one step: the engine's init lock).
Start ==
  /\ ~up
  /\ up' = TRUE
  /\ IF diskSt \in {"active", "waiting"}
       THEN IF store \in Links /\ (DESIGN = "noLinkCheck" \/ Path(store) = diskPath)
              THEN st' = diskSt /\ link' = store
              ELSE st' = "waiting" /\ link' = diskPath
       ELSE st' = diskSt /\ link' = IF diskSt = "done" THEN diskPath ELSE "-"
  \* Kotlin's last-read mark starts unknown, so the first poll reads and writes the whole set.
  /\ dirty' = (DESIGN # "noSyncAtStart")
  /\ UNCHANGED <<bytes, diskSt, diskPath, store, snap, forget>>

Next ==
  \/ \E l \in Links : YouAdd(l) \/ YouGiveLink(l)
  \/ Write \/ Finish \/ LinkRunsOut \/ YouRemove \/ SaveList
  \/ SyncRead \/ SyncWrite \/ KotlinForgets
  \/ AndroidKillsMaglev \/ KeyLost \/ Start

Spec == Init /\ [][Next]_vars

\* ---- Rules ----

\* A download only ever goes on writing the file its bytes came from: a stored link is taken only for its own path.
BytesMatchLink == up /\ st = "active" /\ bytes # "none" => bytes = Path(link)

\* Once Kotlin has caught up, the store holds exactly the whole link of a download that still needs it: nothing for a
\* removed or finished download, nothing left over from before a restart.
StoreMatchesWhenSettled == up /\ ~dirty /\ snap = "idle" /\ ~forget => store = Kept

\* The saved list never holds a token: only a path.
ListHasNoToken == diskPath \in Paths \cup {"-"}

\* A download never runs on a link it lost: with no whole link it waits for one, holding its bytes.
RunsOnlyWithWholeLink == up /\ st = "active" => link \in Links
=============================================================================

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

   The Keystore can also fail for a moment at the start (Start with the store not
   opening). The download waits then too, but Kotlin keeps the stored link while
   it waits and gives it back once it opens (KotlinGivesBack: refreshDownloadUrl
   with kept_link, which Rust takes only for that wait and the saved path).

   Links: a1 and a2 are two signed links to file a (same path, other token), b1
   is a link to another file b. *)

CONSTANTS
  DESIGN  \* "kept" (KeptLink.cfg), or a rejected one: "noLinkCheck", "forgetOnRemove", "noSyncAtStart", "prunesUnopened"

Links == {"a1", "a2", "b1"}
Paths == {"a", "b"}
Path(l) == IF l \in {"a1", "a2"} THEN "a" ELSE IF l = "b1" THEN "b" ELSE l

VARIABLES
  up,       \* Maglev's process runs with the engine started
  st,       \* the download in Rust's memory: "none" (no record), "active" (queued, running or paused), "waiting" (needs a new link), "done"
  link,     \* the link in Rust's memory: a whole link, a bare path ("a", "b") when the query was lost, "-" for no record
  bytes,    \* whose bytes the part file holds: "none", "a" or "b" (on disk, survives a restart)
  diskSt,   \* the state the saved list holds
  diskPath, \* the path the saved list holds ("-" with no record): never a token
  store,    \* Kotlin's encrypted store for this download: a whole link or "none" (survives a restart)
  dirty,    \* Rust's sets changed since Kotlin last read them (memory)
  snap,     \* the whole link Kotlin read and has not written yet, "none", or "idle" (memory)
  snapLost, \* with it: the download waits for a lost link ("waiting" in nativeKeptLinks)
  forget,   \* only "forgetOnRemove": Kotlin owes a delete after a remove (memory)
  good      \* ghost: the stored link a start failed to open for a moment, while its download still waits for it

vars == <<up, st, link, bytes, diskSt, diskPath, store, dirty, snap, snapLost, forget, good>>

States == {"none", "active", "waiting", "done"}

\* The whole link Rust would give Kotlin for this download, or "none".
Kept == IF st \in {"active", "waiting"} /\ link \in Links THEN link ELSE "none"
PathOf(l) == IF l = "-" THEN "-" ELSE Path(l)

\* The download waits because a restart lost its link (a link that ran out is still whole).
Lost == st = "waiting" /\ link \in Paths

\* The ghost after a step: it lasts only while the download still waits for that lost link.
GoodAfter == IF st' = "waiting" /\ link' \in Paths THEN good ELSE "none"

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
  /\ snapLost \in BOOLEAN
  /\ forget \in BOOLEAN
  /\ good \in Links \cup {"none"}

Init ==
  /\ up = TRUE
  /\ st = "none" /\ link = "-" /\ bytes = "none"
  /\ diskSt = "none" /\ diskPath = "-"
  /\ store = "none" /\ dirty = FALSE /\ snap = "idle" /\ snapLost = FALSE /\ forget = FALSE /\ good = "none"

\* ---- Rust: each step is one lock on the download list; every change marks Rust's sets as changed ----

YouAdd(l) ==
  /\ up /\ st = "none" /\ bytes = "none"
  /\ st' = "active" /\ link' = l /\ dirty' = TRUE
  /\ UNCHANGED <<up, bytes, diskSt, diskPath, store, snap, snapLost, forget>>
  /\ good' = GoodAfter

\* The state change that starts a transfer is saved before the transfer runs (dispatch saves, then returns the
\* effect that starts it), so the list names the file before its first byte.
Write ==
  /\ up /\ st = "active" /\ link \in Links /\ diskPath = Path(link)
  /\ bytes \in {"none", Path(link)}
  /\ bytes' = Path(link)
  /\ UNCHANGED <<up, st, link, diskSt, diskPath, store, dirty, snap, snapLost, forget, good>>

Finish ==
  /\ up /\ st = "active" /\ link \in Links /\ bytes = Path(link)
  /\ st' = "done" /\ dirty' = TRUE
  /\ UNCHANGED <<up, link, bytes, diskSt, diskPath, store, snap, snapLost, forget>>
  /\ good' = GoodAfter

\* A resume met a page: the download waits for a new link, still holding its whole link and its bytes.
LinkRunsOut ==
  /\ up /\ st = "active"
  /\ st' = "waiting" /\ dirty' = TRUE
  /\ UNCHANGED <<up, link, bytes, diskSt, diskPath, store, snap, snapLost, forget>>
  /\ good' = GoodAfter

\* Paste a link: the same file keeps the bytes; another file is your Start over, in the same step.
YouGiveLink(l) ==
  /\ up /\ st \in {"active", "waiting"} /\ l # link
  /\ bytes' = IF bytes = "none" \/ Path(l) = PathOf(link) THEN bytes ELSE "none"
  /\ st' = "active" /\ link' = l /\ dirty' = TRUE
  /\ UNCHANGED <<up, diskSt, diskPath, store, snap, snapLost, forget>>
  /\ good' = GoodAfter

YouRemove ==
  /\ up /\ st # "none"
  /\ st' = "none" /\ link' = "-" /\ bytes' = "none" /\ dirty' = TRUE
  /\ forget' = (DESIGN = "forgetOnRemove")
  /\ UNCHANGED <<up, diskSt, diskPath, store, snap, snapLost>>
  /\ good' = GoodAfter

\* The list is written: scheme, host and path only.
SaveList ==
  /\ up /\ <<diskSt, diskPath>> # <<st, PathOf(link)>>
  /\ diskSt' = st /\ diskPath' = PathOf(link)
  /\ UNCHANGED <<up, st, link, bytes, store, dirty, snap, snapLost, forget, good>>

\* A stored link that opens late goes back to its waiting download (refreshDownloadUrl with kept_link). Rust takes it in
\* one step, only while the download waits for its lost link and only for the saved path.
KotlinGivesBack ==
  /\ up /\ Lost /\ store \in Links /\ Path(store) = link
  /\ st' = "active" /\ link' = store /\ dirty' = TRUE
  /\ UNCHANGED <<up, bytes, diskSt, diskPath, store, snap, snapLost, forget>>
  /\ good' = "none"

\* ---- Kotlin: read Rust's sets, then write the store ----

SyncRead ==
  /\ up /\ dirty /\ snap = "idle"
  /\ snap' = Kept /\ snapLost' = Lost /\ dirty' = FALSE
  /\ UNCHANGED <<up, st, link, bytes, diskSt, diskPath, store, forget, good>>

\* The store becomes what was read: a link not in the set is deleted, except the one a waiting download may still get
\* back. "forgetOnRemove" only adds here and deletes after a remove (KotlinForgets); "prunesUnopened" deletes that too.
SyncWrite ==
  /\ up /\ snap # "idle"
  /\ store' = CASE DESIGN = "forgetOnRemove" /\ snap = "none" -> store
               [] DESIGN # "prunesUnopened" /\ snap = "none" /\ snapLost -> store
               [] OTHER -> snap
  /\ snap' = "idle"
  /\ UNCHANGED <<up, st, link, bytes, diskSt, diskPath, dirty, snapLost, forget, good>>

KotlinForgets ==
  /\ up /\ forget
  /\ store' = "none" /\ forget' = FALSE
  /\ UNCHANGED <<up, st, link, bytes, diskSt, diskPath, dirty, snap, snapLost, good>>

\* ---- Android and the phone ----

AndroidKillsMaglev ==
  /\ up
  /\ up' = FALSE /\ st' = "none" /\ link' = "-" /\ dirty' = FALSE /\ snap' = "idle" /\ forget' = FALSE
  /\ UNCHANGED <<bytes, diskSt, diskPath, store, snapLost, good>>

\* A restore onto another phone, or a Keystore that lost its key: nothing opens the store any more.
KeyLost ==
  /\ ~up /\ store # "none"
  /\ store' = "none" /\ good' = "none"
  /\ UNCHANGED <<up, st, link, bytes, diskSt, diskPath, dirty, snap, snapLost, forget>>

\* Kotlin hands the store to Rust, then Rust reads the list (one step: the engine's init lock). The Keystore may fail
\* for a moment (opens = FALSE): Rust gets nothing, but the store keeps the link.
Start ==
  /\ ~up
  /\ \E opens \in BOOLEAN :
       LET fits == diskSt \in {"active", "waiting"} /\ store \in Links
                   /\ (DESIGN = "noLinkCheck" \/ Path(store) = diskPath)
       IN /\ up' = TRUE
          /\ IF diskSt \in {"active", "waiting"}
               THEN IF opens /\ fits
                      THEN st' = diskSt /\ link' = store
                      ELSE st' = "waiting" /\ link' = diskPath
               ELSE st' = diskSt /\ link' = IF diskSt = "done" THEN diskPath ELSE "-"
          /\ good' = IF ~opens /\ fits /\ Path(store) = diskPath THEN store ELSE "none"
  \* Kotlin's last-read mark starts unknown, so the first poll reads and writes both sets.
  /\ dirty' = (DESIGN # "noSyncAtStart")
  /\ UNCHANGED <<bytes, diskSt, diskPath, store, snap, snapLost, forget>>

Next ==
  \/ \E l \in Links : YouAdd(l) \/ YouGiveLink(l)
  \/ Write \/ Finish \/ LinkRunsOut \/ YouRemove \/ SaveList
  \/ SyncRead \/ SyncWrite \/ KotlinForgets \/ KotlinGivesBack
  \/ AndroidKillsMaglev \/ KeyLost \/ Start

Spec == Init /\ [][Next]_vars

\* ---- Rules ----

\* A download only ever goes on writing the file its bytes came from: a stored link is taken only for its own path.
BytesMatchLink == up /\ st = "active" /\ bytes # "none" => bytes = Path(link)

\* Once Kotlin has caught up, the store holds the whole link of a download that still needs it, or the link a download
\* waiting for its lost link may still get back, and nothing else: nothing for a removed or finished download, nothing
\* left over from before a restart.
StoreMatchesWhenSettled == up /\ ~dirty /\ snap = "idle" /\ ~forget => store = Kept \/ (Lost /\ store \in Links)

\* A link the Keystore failed to open for a moment is not lost: the store keeps it while its download waits for it.
GoodLinkKept == good # "none" => store = good

\* The saved list never holds a token: only a path.
ListHasNoToken == diskPath \in Paths \cup {"-"}

\* A download never runs on a link it lost: without its whole link it waits for one, holding its bytes.
RunsOnlyWithWholeLink == up /\ st = "active" => link \in Links
=============================================================================

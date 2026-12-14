------------------------------ MODULE MessageBar ------------------------------
(* The message bar above Transfers: one bar for the things that are not one
   download (links being added, storage, a rule holding work, Boost, a copied
   link). Things come and go with the screen's polls. Between the poll and the
   bar sits a settle layer: a rule or Boost must hold for a moment (2 s in the
   code) before it reaches the bar, and a thing the poll stops seeing stays on
   the bar for its linger time; storage, links being added and a copied link
   reach it at once. You swipe one message away at a time (the folded bar's
   lead, or one row of the open bar), take that back with Undo for 5 s (which
   puts back only that message), or put back every hidden message from the
   Transfers menu. A batch that ends with everything in plays the train before
   its item goes, and a swipe on its line ends the train. A thing that leaves
   the bar may be back a moment later (a read that failed, Boost idle between
   two files): it is forgotten from what you hid only once it has been gone for
   good (the code waits 10 s).

   The rules worth checking: a thing that is new since you hid it shows as soon
   as it settles, a message you hid stays away until then, a message you didn't
   hide stays while it holds, and the bar is never drawn with nothing in it.
   Only storage, a new batch and a new copied link bring back what you hid; a
   rule or Boost shows on its own. *)

CONSTANTS
  Things,    \* item keys, e.g. {"adding", "storage", "clip", "rule"}
  Adding,    \* the key whose end plays the train
  Pinned,    \* the keys a swipe never hides: storage full stops every download,
             \* and links being added hold their only Stop adding
  Revivers,  \* the keys whose coming, unseen by any swipe, brings back what you hid
  Delayed,   \* the keys that wait a moment before they reach the bar (a rule, Boost)
  DESIGN     \* "forgets" (MessageBar.cfg), "hidesAll", "remembers",
             \* "trainIgnoresSwipe", "keepsHidden", "restoresBefore",
             \* "hidesDanger", "hidesAdding", "forgetsAtOnce" or "delaysDanger"

VARIABLES
  items,       \* what holds now, as the last poll saw it
  onBar,       \* what the settle layer passes to the bar: settled, and kept while it lingers
  gone,        \* things that left the bar and may still come back (grace)
  dismissed,   \* the keys your swipes hid
  known,       \* every key the bar held at your swipes, hidden or pinned
  swiped,      \* the keys your last swipe hid, which Undo shows again
  before,      \* dismissed as it was before the swipe (only the rejected Undo reads it)
  undoOpen,    \* the "Message hidden." toast still offers Undo
  arriving,    \* the train is playing
  fresh,       \* ghost: things that reached the bar as new and that you haven't hidden since
  hid,         \* ghost: the messages you hid that nothing has given back (news, Undo, the menu, 10 s gone)
  goneHidden,  \* ghost: things you hid that left the bar for now
  arrivalSwiped \* ghost: you swiped the arrival's line away

vars == <<items, onBar, gone, dismissed, known, swiped, before, undoOpen, arriving, fresh, hid, goneHidden, arrivalSwiped>>

\* The messages the bar draws.
Drawn == onBar \ dismissed

Shown == arriving \/ Drawn # {}

\* When something reviving brings the bar back it shows every item it holds, so
\* none stays hidden. The rejected designs "keepsHidden" (the first one shipped)
\* and "restoresBefore" (tried on top of it) kept the old keys hidden behind
\* the new one.
Revives == DESIGN \notin {"keepsHidden", "restoresBefore"}

\* What a swipe can hide. The rejected design "hidesDanger" hid storage full
\* with the rest, so nothing on screen said why every download had stopped.
\* The rejected design "hidesAdding" let a swipe hide links being added, and
\* with them the only Stop adding while the batch runs.
Hideable == CASE DESIGN = "hidesDanger" -> Things
              [] DESIGN = "hidesAdding" -> Things \ (Pinned \ {Adding})
              [] OTHER -> Things \ Pinned

\* What waits before it reaches the bar. The rejected design "delaysDanger"
\* gave storage full the same wait as a rule, so for a moment every download
\* had stopped and nothing said why.
Waits == IF DESIGN = "delaysDanger" THEN Delayed \cup Pinned ELSE Delayed

\* A thing no swipe saw that brings back everything the swipes hid.
News(t) == t \in Revivers /\ t \notin known

TypeOK ==
  /\ items \subseteq Things
  /\ onBar \subseteq Things
  /\ gone \subseteq Things
  /\ onBar \cap gone = {}
  /\ dismissed \subseteq Things
  /\ known \subseteq Things
  /\ swiped \subseteq Things
  /\ before \subseteq Things
  /\ undoOpen \in BOOLEAN
  /\ arriving \in BOOLEAN
  /\ fresh \subseteq Things
  /\ hid \subseteq Things
  /\ arrivalSwiped \in BOOLEAN
  /\ goneHidden \subseteq gone

Init ==
  /\ items = {}
  /\ onBar = {}
  /\ gone = {}
  /\ dismissed = {}
  /\ known = {}
  /\ swiped = {}
  /\ before = {}
  /\ undoOpen = FALSE
  /\ arriving = FALSE
  /\ fresh = {}
  /\ hid = {}
  /\ goneHidden = {}
  /\ arrivalSwiped = FALSE

\* A thing reaches the bar (at once, or once it has settled). Back before its
\* grace ended, it is the same thing: still hidden if it was. Otherwise it is
\* new. A reviving thing no swipe saw brings back everything: the set empties.
ReachesBar(t) ==
  LET same == t \in gone /\ t \in dismissed IN
  /\ onBar' = onBar \cup {t}
  /\ gone' = gone \ {t}
  /\ goneHidden' = goneHidden \ {t}
  /\ dismissed' = IF Revives /\ News(t) THEN {} ELSE dismissed
  /\ known' = IF Revives /\ News(t) THEN {} ELSE known
  /\ fresh' = IF same THEN fresh ELSE fresh \cup {t}
  /\ hid' = IF News(t) THEN {} ELSE IF same THEN hid ELSE hid \ {t}

\* A poll sees a thing. One still lingering on the bar never left it; one that
\* waits stays off the bar until it settles; the rest reach the bar at once.
ThingAppears(t) ==
  /\ t \notin items
  /\ items' = items \cup {t}
  /\ IF t \in onBar \/ t \in Waits
       THEN UNCHANGED <<onBar, gone, goneHidden, dismissed, known, fresh, hid>>
       ELSE ReachesBar(t)
  /\ UNCHANGED <<swiped, before, undoOpen, arriving, arrivalSwiped>>

\* It has held for its wait: it reaches the bar.
ThingSettles(t) ==
  /\ t \in items
  /\ t \notin onBar
  /\ ReachesBar(t)
  /\ UNCHANGED <<items, swiped, before, undoOpen, arriving, arrivalSwiped>>

\* A poll no longer sees it. On the bar it lingers; one still waiting never shows.
ThingLeaves(t) ==
  /\ t \in items
  /\ items' = items \ {t}
  /\ UNCHANGED <<onBar, gone, dismissed, known, swiped, before, undoOpen, arriving, fresh, hid, goneHidden, arrivalSwiped>>

\* Its linger ended: it leaves the bar. It may be back in a moment, so the
\* shipped design still counts it as hidden. The rejected design
\* "forgetsAtOnce" (the first build) forgot it at once, so one failed read
\* brought back the message you hid.
ThingFades(t) ==
  /\ t \in onBar
  /\ t \notin items
  /\ onBar' = onBar \ {t}
  /\ gone' = gone \cup {t}
  /\ goneHidden' = IF t \in dismissed THEN goneHidden \cup {t} ELSE goneHidden
  /\ dismissed' = IF DESIGN = "forgetsAtOnce" THEN dismissed \ {t} ELSE dismissed
  /\ known' = IF DESIGN = "forgetsAtOnce" THEN known \ {t} ELSE known
  /\ fresh' = fresh \ {t}
  /\ UNCHANGED <<items, swiped, before, undoOpen, arriving, hid, arrivalSwiped>>

\* It has been gone for good: the shipped design forgets it was dismissed or
\* seen, so the same thing coming back later is new.
ThingForgotten(t) ==
  /\ t \in gone
  /\ gone' = gone \ {t}
  /\ goneHidden' = goneHidden \ {t}
  /\ dismissed' = IF DESIGN = "remembers" THEN dismissed ELSE dismissed \ {t}
  /\ known' = IF DESIGN = "remembers" THEN known ELSE known \ {t}
  /\ hid' = hid \ {t}
  /\ UNCHANGED <<items, onBar, swiped, before, undoOpen, arriving, fresh, arrivalSwiped>>

\* The batch the bar showed as adding ends with everything in: its item goes
\* and the train plays on the bar (the code drops the item at once too: the
\* arrival's line stands in for it until the train ends).
BatchArrives ==
  /\ Adding \in items
  /\ Adding \in Drawn
  /\ ~arriving
  /\ items' = items \ {Adding}
  /\ onBar' = onBar \ {Adding}
  /\ fresh' = fresh \ {Adding}
  /\ arriving' = TRUE
  /\ arrivalSwiped' = FALSE
  /\ UNCHANGED <<gone, dismissed, known, swiped, before, undoOpen, hid, goneHidden>>

TrainDocks ==
  /\ arriving
  /\ arriving' = FALSE
  /\ UNCHANGED <<items, onBar, gone, dismissed, known, swiped, before, undoOpen, fresh, hid, goneHidden, arrivalSwiped>>

\* You swipe one message away: the folded bar's lead, or one row of the open
\* bar. A pinned item can't be swiped, so it stays drawn. Every key on the bar
\* is noted as seen, so only a new reviving one brings back what you hid. The
\* rejected design "hidesAll" (the first shipped bar, one swipe for the whole
\* bar) hid every message with the one you swiped.
YouSwipe(t) ==
  /\ t \in Drawn \cap Hideable
  /\ swiped' = IF DESIGN = "hidesAll" THEN Drawn \cap Hideable ELSE {t}
  /\ before' = dismissed
  /\ dismissed' = dismissed \cup swiped'
  /\ known' = known \cup onBar
  /\ undoOpen' = TRUE
  /\ fresh' = fresh \ {t}
  /\ hid' = hid \cup {t}
  /\ UNCHANGED <<items, onBar, gone, arriving, goneHidden, arrivalSwiped>>

\* You swipe the arrival's line away: the train ends there and the bar shows
\* what else holds, or folds. The rejected design takes the swipe and lets
\* the train play on, so the bar stays drawn with its card off the side.
YouSwipeArrival ==
  /\ arriving
  /\ arriving' = (DESIGN = "trainIgnoresSwipe")
  /\ arrivalSwiped' = TRUE
  /\ UNCHANGED <<items, onBar, gone, dismissed, known, swiped, before, undoOpen, fresh, hid, goneHidden>>

\* Undo shows again what this swipe hid and keeps every other key as it is
\* now. The rejected design put back the whole set from before the swipe: a
\* key that left after the swipe and came back as new was in that old set, so
\* Undo hid the new thing.
YouUndo ==
  /\ undoOpen
  /\ dismissed' = IF DESIGN = "restoresBefore"
                     THEN before \cap onBar
                     ELSE dismissed \ swiped
  /\ known' = IF dismissed' = {} THEN {} ELSE known
  /\ undoOpen' = FALSE
  /\ hid' = hid \ swiped
  /\ UNCHANGED <<items, onBar, gone, swiped, before, arriving, fresh, goneHidden, arrivalSwiped>>

UndoTimesOut ==
  /\ undoOpen
  /\ undoOpen' = FALSE
  /\ UNCHANGED <<items, onBar, gone, dismissed, known, swiped, before, arriving, fresh, hid, goneHidden, arrivalSwiped>>

\* "Show hidden messages" in the Transfers menu, offered while a message on the
\* bar is hidden: every hidden message is back.
ShowHidden ==
  /\ (onBar \cap dismissed) # {}
  /\ dismissed' = {}
  /\ known' = {}
  /\ hid' = {}
  /\ goneHidden' = {}
  /\ UNCHANGED <<items, onBar, gone, swiped, before, undoOpen, arriving, fresh, arrivalSwiped>>

Next ==
  \/ \E t \in Things : ThingAppears(t) \/ ThingSettles(t) \/ ThingLeaves(t) \/ ThingFades(t) \/ ThingForgotten(t) \/ YouSwipe(t)
  \/ BatchArrives
  \/ TrainDocks
  \/ YouSwipeArrival
  \/ YouUndo
  \/ UndoTimesOut
  \/ ShowHidden

Spec == Init /\ [][Next]_vars

\* A thing that reached the bar as new since you last hid it is drawn: within
\* its settle time of appearing, never later.
NewThingShows == (fresh \cap onBar) \cap dismissed = {}

\* A message you hid stays away until news, Undo or the menu gives it back, or
\* it has been gone for good and comes back new. The arrival's line you swiped
\* is gone at once: the train doesn't play on under a card that flew off.
StaysAway == /\ hid \cap Drawn = {}
             /\ arrivalSwiped => ~arriving

\* Storage full and links being added are drawn the moment they hold: no wait,
\* and a swipe never hides them.
PinnedShows == (items \cap Pinned) \subseteq Drawn

\* The bar is never drawn with nothing in it.
NeverEmpty == Shown => (onBar # {} \/ arriving)

\* A message on the bar that you didn't hide is drawn: swiping one message
\* never takes another with it, and a copied link you can see doesn't go with
\* the batch that ended.
StaysWhileHeld == (onBar \cap dismissed) \subseteq hid

\* Something you hid that leaves the bar for a moment stays hidden: a failed
\* read or Boost idle between two files never brings back a message you hid.
FlickerStaysHidden == (goneHidden \cap hid) \subseteq dismissed
=============================================================================

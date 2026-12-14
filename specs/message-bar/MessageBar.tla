------------------------------ MODULE MessageBar ------------------------------
(* The message bar above Transfers: one bar for the things that are not one
   download (links being added, storage, a rule holding work, Boost, a copied
   link). Things come and go with the screen's polls. Between the poll and the
   bar sits a settle layer: a rule or Boost must hold for a moment (2 s in the
   code) before it reaches the bar, and a thing the poll stops seeing stays on
   the bar for its linger time; storage, links being added and a copied link
   reach it at once. You can swipe the bar away, take that back with Undo for
   5 s (which puts back only what that swipe hid), and a batch that ends with
   everything in plays the train before its item goes. A thing that leaves the
   bar may be back a moment later (a read that failed, Boost idle between two
   files): it is forgotten from what the swipe hid only once it has been gone
   for good (the code waits 10 s).

   The rules worth checking: a thing that is new since your swipe shows the bar
   as soon as it settles, a bar you swiped away stays away until then, a bar you
   didn't swipe away stays while anything holds, and the bar is never drawn with
   nothing in it. Only storage, a new batch and a new copied link bring back
   what you hid; a rule or Boost shows on its own. *)

CONSTANTS
  Things,    \* item keys, e.g. {"adding", "storage", "clip", "rule"}
  Adding,    \* the key whose end plays the train
  Pinned,    \* the keys a swipe never hides: storage full stops every download,
             \* and links being added hold their only Stop adding
  Revivers,  \* the keys whose coming, unseen by any swipe, brings back what you hid
  Delayed,   \* the keys that wait a moment before they reach the bar (a rule, Boost)
  DESIGN     \* "forgets" (MessageBar.cfg), "remembers", "trainIgnoresSwipe",
             \* "keepsHidden", "restoresBefore", "hidesDanger", "hidesAdding",
             \* "forgetsAtOnce" or "delaysDanger"

VARIABLES
  items,       \* what holds now, as the last poll saw it
  onBar,       \* what the settle layer passes to the bar: settled, and kept while it lingers
  gone,        \* things that left the bar and may still come back (grace)
  dismissed,   \* the keys your swipes hid
  known,       \* every key the bar held at your swipes, hidden or pinned
  swiped,      \* the keys your last swipe hid, which Undo shows again
  before,      \* dismissed as it was before the swipe (only the rejected Undo reads it)
  undoOpen,    \* the "Message bar hidden." toast still offers Undo
  arriving,    \* the train is playing
  fresh,       \* ghost: things that reached the bar as new since your last swipe
  hiddenByYou, \* ghost: you swiped and nothing that brings the bar back has come since
  goneHidden,  \* ghost: things you hid that left the bar for now
  swipedOnTrain \* ghost: your swipe was taken while the train played

vars == <<items, onBar, gone, dismissed, known, swiped, before, undoOpen, arriving, fresh, hiddenByYou, goneHidden, swipedOnTrain>>

Shown == arriving \/ (onBar \ dismissed) # {}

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

\* A thing no swipe saw that brings back everything the swipe hid.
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
  /\ hiddenByYou \in BOOLEAN
  /\ swipedOnTrain \in BOOLEAN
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
  /\ hiddenByYou = FALSE
  /\ goneHidden = {}
  /\ swipedOnTrain = FALSE

\* A thing reaches the bar (at once, or once it has settled). Back before its
\* grace ended, it is the same thing: still hidden if it was. Otherwise it is
\* new. A reviving thing no swipe saw brings back everything: the set empties.
ReachesBar(t) ==
  /\ onBar' = onBar \cup {t}
  /\ gone' = gone \ {t}
  /\ goneHidden' = goneHidden \ {t}
  /\ dismissed' = IF Revives /\ News(t) THEN {} ELSE dismissed
  /\ known' = IF Revives /\ News(t) THEN {} ELSE known
  /\ fresh' = IF t \in gone /\ t \in dismissed THEN fresh ELSE fresh \cup {t}
  /\ hiddenByYou' = (hiddenByYou /\ ~News(t))

\* A poll sees a thing. One still lingering on the bar never left it; one that
\* waits stays off the bar until it settles; the rest reach the bar at once.
ThingAppears(t) ==
  /\ t \notin items
  /\ items' = items \cup {t}
  /\ IF t \in onBar \/ t \in Waits
       THEN UNCHANGED <<onBar, gone, goneHidden, dismissed, known, fresh, hiddenByYou>>
       ELSE ReachesBar(t)
  /\ UNCHANGED <<swiped, before, undoOpen, arriving, swipedOnTrain>>

\* It has held for its wait: it reaches the bar.
ThingSettles(t) ==
  /\ t \in items
  /\ t \notin onBar
  /\ ReachesBar(t)
  /\ UNCHANGED <<items, swiped, before, undoOpen, arriving, swipedOnTrain>>

\* A poll no longer sees it. On the bar it lingers; one still waiting never shows.
ThingLeaves(t) ==
  /\ t \in items
  /\ items' = items \ {t}
  /\ UNCHANGED <<onBar, gone, dismissed, known, swiped, before, undoOpen, arriving, fresh, hiddenByYou, goneHidden, swipedOnTrain>>

\* Its linger ended: it leaves the bar. It may be back in a moment, so the
\* shipped design still counts it as hidden. The rejected design
\* "forgetsAtOnce" (the first build) forgot it at once, so one failed read
\* brought back the bar you hid.
ThingFades(t) ==
  /\ t \in onBar
  /\ t \notin items
  /\ onBar' = onBar \ {t}
  /\ gone' = gone \cup {t}
  /\ goneHidden' = IF t \in dismissed THEN goneHidden \cup {t} ELSE goneHidden
  /\ dismissed' = IF DESIGN = "forgetsAtOnce" THEN dismissed \ {t} ELSE dismissed
  /\ known' = IF DESIGN = "forgetsAtOnce" THEN known \ {t} ELSE known
  /\ fresh' = fresh \ {t}
  /\ UNCHANGED <<items, swiped, before, undoOpen, arriving, hiddenByYou, swipedOnTrain>>

\* It has been gone for good: the shipped design forgets it was dismissed or
\* seen, so the same thing coming back later is new.
ThingForgotten(t) ==
  /\ t \in gone
  /\ gone' = gone \ {t}
  /\ goneHidden' = goneHidden \ {t}
  /\ dismissed' = IF DESIGN = "remembers" THEN dismissed ELSE dismissed \ {t}
  /\ known' = IF DESIGN = "remembers" THEN known ELSE known \ {t}
  /\ UNCHANGED <<items, onBar, swiped, before, undoOpen, arriving, fresh, hiddenByYou, swipedOnTrain>>

\* The batch the bar showed as adding ends with everything in: its item goes
\* and the train plays on the bar (the code drops the item at once too: the
\* arrival's line stands in for it until the train ends).
BatchArrives ==
  /\ Adding \in items
  /\ Adding \in onBar
  /\ Adding \notin dismissed
  /\ ~arriving
  /\ items' = items \ {Adding}
  /\ onBar' = onBar \ {Adding}
  /\ dismissed' = dismissed \ {Adding}
  /\ fresh' = fresh \ {Adding}
  /\ arriving' = TRUE
  /\ UNCHANGED <<gone, known, swiped, before, undoOpen, hiddenByYou, goneHidden, swipedOnTrain>>

TrainDocks ==
  /\ arriving
  /\ arriving' = FALSE
  /\ swipedOnTrain' = FALSE
  /\ UNCHANGED <<items, onBar, gone, dismissed, known, swiped, before, undoOpen, fresh, hiddenByYou, goneHidden>>

\* You swipe the bar away. The bar can't be swiped while the train plays: a
\* swipe then would hide nothing while the train keeps the bar drawn. The
\* rejected design takes the swipe anyway and the train plays on. A pinned
\* item stays, so the bar stays drawn with it; it is noted as seen, so only a
\* new one brings back what you hid.
YouSwipe ==
  /\ Shown
  /\ ~hiddenByYou
  /\ (~arriving \/ DESIGN = "trainIgnoresSwipe")
  /\ swiped' = (onBar \ dismissed) \cap Hideable
  /\ swiped' # {}
  /\ swipedOnTrain' = arriving
  /\ before' = dismissed
  /\ dismissed' = dismissed \cup (onBar \cap Hideable)
  /\ known' = known \cup onBar
  /\ undoOpen' = TRUE
  /\ fresh' = {}
  /\ hiddenByYou' = TRUE
  /\ goneHidden' = goneHidden \cap dismissed
  /\ UNCHANGED <<items, onBar, gone, arriving>>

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
  /\ hiddenByYou' = FALSE
  /\ UNCHANGED <<items, onBar, gone, swiped, before, arriving, fresh, goneHidden, swipedOnTrain>>

UndoTimesOut ==
  /\ undoOpen
  /\ undoOpen' = FALSE
  /\ UNCHANGED <<items, onBar, gone, dismissed, known, swiped, before, arriving, fresh, hiddenByYou, goneHidden, swipedOnTrain>>

Next ==
  \/ \E t \in Things : ThingAppears(t) \/ ThingSettles(t) \/ ThingLeaves(t) \/ ThingFades(t) \/ ThingForgotten(t)
  \/ BatchArrives
  \/ TrainDocks
  \/ YouSwipe
  \/ YouUndo
  \/ UndoTimesOut

Spec == Init /\ [][Next]_vars

\* A thing that reached the bar as new since your swipe shows the bar: within
\* its settle time of appearing, never later.
NewThingShows == (fresh \cap onBar) # {} => Shown

\* A bar you swiped away stays away: what it draws then is a pinned item or
\* something that came since (a rule or Boost on its own), never what you hid.
\* A swipe is never taken while the train plays (the card would stay off the
\* side). The train may still play after a swipe: links being added are
\* pinned, so the bar it docks on was still drawn.
StaysAway == /\ hiddenByYou => ((onBar \ dismissed) \ Pinned) \subseteq fresh
             /\ ~swipedOnTrain

\* Storage full and links being added are on the bar the moment they hold: no
\* wait, and a swipe never hides them.
PinnedShows == (items \cap Pinned) # {} => Shown

\* The bar is never drawn with nothing in it.
NeverEmpty == Shown => (onBar # {} \/ arriving)

\* While something holds and you haven't swiped the bar away since (or
\* something reviving came), it is drawn: an item you saw on it (a copied
\* link) never goes with another one (the batch that ended).
StaysWhileHeld == (~hiddenByYou /\ onBar # {}) => Shown

\* Something you hid that leaves the bar for a moment stays hidden: a failed
\* read or Boost idle between two files never brings back a bar you swiped away.
FlickerStaysHidden == hiddenByYou => goneHidden \subseteq dismissed
=============================================================================

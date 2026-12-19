------------------------------ MODULE NetworkRelay ------------------------------
(* The network relay for one download found in Maglev's browser (design: handbook/designs/network-relay.md).

   Some video hosts refuse Maglev's own downloader (Rust) while they serve the same addresses to Maglev's browser.
   When Rust is refused on both HTTP versions, it may ask Android's own network stack (Kotlin, the relay) to fetch
   the request for it, through a port on 127.0.0.1 that only this run of Maglev holds. The relay is used only for
   hosts the browser loaded for this download, at most once per host per round, and the answer is remembered for
   the rest of the round. When the relay is refused too, you see "The site refused this link" (LINK_REFUSED).

   One step is one lock: a step changes either Rust's state (one engine lock) or Kotlin's (the relay's table), or
   both only where one JNI call does both under Rust's lock. *)

EXTENDS Naturals

CONSTANTS
  Hosts,     \* the hosts the download needs, e.g. {"p", "s"}: the playlist's host and the segments' host
  Parts,     \* requests each host gets, e.g. 2 (enough for the second one to use what the first one learned)
  DESIGN     \* "ships", or a rejected design: "today", "anyHost", "retryForever", "noMemory", "closeFirst",
             \* "savedGrant" or "grantStarts" (see README.md)

Routes == {"direct", "wantRelay", "relay", "refused"}

VARIABLES
  app,       \* "on", or "off" after Android closed Maglev or you tapped Stop Maglev
  st,        \* the download: "new", "running", "paused", "refused" (LINK_REFUSED) or "done"; saved on disk
  youPaused, \* you paused it (or Stop Maglev did) and haven't resumed it; saved on disk
  loaded,    \* the hosts the browser loaded for this download, saved with it at the add (host names only)
  left,      \* [host -> requests still to make]; the bytes already written are on disk
  route,     \* [host -> how Rust reaches it this round]: "direct", "wantRelay", "relay" or "refused"; memory only
  asks,      \* [host -> relay tries this round]; memory only (it exists so a rule can count them)
  want,      \* Rust's snapshot asks Kotlin for a relay; memory only
  rGrant,    \* Rust holds the relay's port and this download's secret; memory only
  kGrant,    \* Kotlin's side of the grant: "none", "giving", "live" or "revoked"; memory only
  portOpen,  \* Kotlin's listening socket on 127.0.0.1; memory only
  why,       \* what refused it, saved with the error: "none", "direct", "relay" or "noRelay"
  whyHost,   \* the host that was refused, or "none"
  directOk,  \* the site: hosts that answer Maglev's own requests (one of the two HTTP versions). Never changes.
  relayOk    \* the site: hosts that answer the relay. Never changes.

vars == <<app, st, youPaused, loaded, left, route, asks, want, rGrant, kGrant, portOpen, why, whyHost, directOk, relayOk>>
memory == <<route, asks, want, rGrant, kGrant, portOpen>>
site == <<directOk, relayOk>>

TypeOK ==
  /\ app \in {"on", "off"}
  /\ st \in {"new", "running", "paused", "refused", "done"}
  /\ youPaused \in BOOLEAN
  /\ loaded \subseteq Hosts
  /\ left \in [Hosts -> 0..Parts]
  /\ route \in [Hosts -> Routes]
  /\ asks \in [Hosts -> 0..2]
  /\ want \in BOOLEAN
  /\ rGrant \in BOOLEAN
  /\ kGrant \in {"none", "giving", "live", "revoked"}
  /\ portOpen \in BOOLEAN
  /\ why \in {"none", "direct", "relay", "noRelay"}
  /\ whyHost \in Hosts \cup {"none"}
  /\ directOk \subseteq Hosts
  /\ relayOk \subseteq Hosts

Fresh == [h \in Hosts |-> "direct"]
NoAsks == [h \in Hosts |-> 0]

Init ==
  /\ app = "on"
  /\ st = "new"
  /\ youPaused = FALSE
  /\ loaded = {}
  /\ left = [h \in Hosts |-> Parts]
  /\ route = Fresh
  /\ asks = NoAsks
  /\ want = FALSE
  /\ rGrant = FALSE
  /\ kGrant = "none"
  /\ portOpen = FALSE
  /\ why = "none"
  /\ whyHost = "none"
  /\ directOk \in SUBSET Hosts
  /\ relayOk \in SUBSET Hosts

\* You tap Start in the browser's stream sheet. The add carries the hosts the browser loaded for this video; TLC
\* tries every set, including none (a link the browser never loaded).
YouAddFromBrowser ==
  /\ app = "on" /\ st = "new"
  /\ \E L \in SUBSET Hosts : loaded' = L
  /\ st' = "running"
  /\ UNCHANGED <<app, youPaused, left, memory, why, whyHost, site>>

\* Rust ends the download on LINK_REFUSED and stops asking for a relay, in one step.
Refuse(h, reason) ==
  /\ st' = "refused" /\ why' = reason /\ whyHost' = h /\ want' = FALSE

\* Rust sends one request to h itself (HTTP/1.1, then HTTP/2 once when refused: one step here).
RustFetchesDirect(h) ==
  /\ app = "on" /\ st = "running" /\ left[h] > 0 /\ route[h] = "direct"
  /\ IF h \in directOk
       THEN /\ left' = [left EXCEPT ![h] = @ - 1]
            /\ UNCHANGED <<st, route, why, whyHost, want>>
       ELSE IF DESIGN = "today" \/ (h \notin loaded /\ DESIGN # "anyHost")
         \* Maglev 1.6 refuses here whatever the browser loaded. The design refuses only a host the browser never
         \* loaded for this download.
         THEN /\ Refuse(h, "direct")
              /\ UNCHANGED <<left, route>>
         ELSE /\ route' = [route EXCEPT ![h] = "wantRelay"]
              /\ UNCHANGED <<st, left, why, whyHost, want>>
  /\ UNCHANGED <<app, youPaused, loaded, asks, rGrant, kGrant, portOpen, site>>

\* Rust needs the relay and holds no grant: its snapshot says so, and the request waits.
RustAsksForRelay ==
  /\ app = "on" /\ st = "running" /\ ~rGrant /\ ~want
  /\ \E h \in Hosts : route[h] \in {"wantRelay", "relay"} /\ left[h] > 0
  /\ want' = TRUE
  /\ UNCHANGED <<app, st, youPaused, loaded, left, route, asks, rGrant, kGrant, portOpen, why, whyHost, site>>

\* Kotlin's poll sees the ask, opens the port on 127.0.0.1 if it is closed and makes a secret for this download.
KotlinOpensRelay ==
  /\ app = "on" /\ want /\ kGrant = "none"
  /\ kGrant' = "giving" /\ portOpen' = TRUE
  /\ UNCHANGED <<app, st, youPaused, loaded, left, route, asks, want, rGrant, why, whyHost, site>>

\* Rust asks again while Kotlin still holds this download's grant (Rust stopped waiting, then you tapped Retry):
\* Kotlin gives the same port and secret again.
KotlinGivesAgain ==
  /\ app = "on" /\ want /\ kGrant = "live"
  /\ kGrant' = "giving"
  /\ UNCHANGED <<app, st, youPaused, loaded, left, route, asks, want, rGrant, portOpen, why, whyHost, site>>

\* Kotlin couldn't open a port and says so (nativeRelayGrant with no grant). Rust, under its lock, ends the wait.
KotlinCantOpenRelay ==
  /\ app = "on" /\ want /\ kGrant = "none"
  /\ want' = FALSE
  /\ IF st = "running"
       THEN \E h \in Hosts : route[h] = "wantRelay" /\ Refuse(h, "noRelay")
       ELSE UNCHANGED <<st, why, whyHost>>
  /\ UNCHANGED <<app, youPaused, loaded, left, route, asks, rGrant, kGrant, portOpen, site>>

\* Rust gets the port and secret (nativeRelayGrant). It keeps them only while it still wants them, and it never
\* changes the download's state: a paused download stays paused.
RustTakesGrant ==
  /\ app = "on" /\ kGrant = "giving"
  /\ kGrant' = "live"
  /\ rGrant' = (rGrant \/ want)
  /\ want' = FALSE
  /\ IF DESIGN = "grantStarts" /\ want /\ st = "paused"
       THEN st' = "running"
       ELSE UNCHANGED st
  /\ UNCHANGED <<app, youPaused, loaded, left, route, asks, portOpen, why, whyHost, site>>

\* Rust waited for a grant too long (the poll never answered). It stops waiting and shows the refusal.
RustStopsWaiting ==
  /\ app = "on" /\ st = "running" /\ want /\ ~rGrant
  /\ want' = FALSE
  /\ \E h \in Hosts : route[h] = "wantRelay" /\ Refuse(h, "noRelay")
  /\ UNCHANGED <<app, youPaused, loaded, left, route, asks, rGrant, kGrant, portOpen, site>>

\* Rust sends one request for h to the relay, which fetches it with Android's network stack.
RustFetchesViaRelay(h) ==
  /\ app = "on" /\ st = "running" /\ rGrant /\ left[h] > 0
  /\ route[h] \in {"wantRelay", "relay"}
  /\ asks[h] < 2
  /\ asks' = IF route[h] = "wantRelay" THEN [asks EXCEPT ![h] = @ + 1] ELSE asks
  /\ IF h \in relayOk
       THEN /\ left' = [left EXCEPT ![h] = @ - 1]
            \* The design remembers the relay for h for the rest of the round. The rejected one forgets.
            /\ route' = [route EXCEPT ![h] = IF DESIGN = "noMemory" THEN "direct" ELSE "relay"]
            /\ UNCHANGED <<st, why, whyHost, want>>
       ELSE IF DESIGN = "retryForever"
         THEN /\ route' = [route EXCEPT ![h] = "wantRelay"]
              /\ UNCHANGED <<st, left, why, whyHost, want>>
         ELSE /\ route' = [route EXCEPT ![h] = "refused"]
              /\ Refuse(h, "relay")
              /\ UNCHANGED left
  /\ UNCHANGED <<app, youPaused, loaded, rGrant, kGrant, portOpen, site>>

DownloadFinishes ==
  /\ app = "on" /\ st = "running"
  /\ \A h \in Hosts : left[h] = 0
  /\ st' = "done"
  /\ UNCHANGED <<app, youPaused, loaded, left, memory, why, whyHost, site>>

YouPause ==
  /\ app = "on" /\ st = "running"
  /\ st' = "paused" /\ youPaused' = TRUE
  /\ UNCHANGED <<app, loaded, left, memory, why, whyHost, site>>

YouResume ==
  /\ app = "on" /\ st = "paused"
  /\ st' = "running" /\ youPaused' = FALSE
  /\ UNCHANGED <<app, loaded, left, memory, why, whyHost, site>>

\* Retry on a refused download starts a new round: every host is tried directly again, with one relay try each.
YouRetry ==
  /\ app = "on" /\ st = "refused"
  /\ st' = "running"
  /\ route' = Fresh /\ asks' = NoAsks
  /\ why' = "none" /\ whyHost' = "none"
  /\ UNCHANGED <<app, youPaused, loaded, left, want, rGrant, kGrant, portOpen, site>>

\* Kotlin's poll sees a download that holds a grant and isn't running. The design asks Rust first
\* (nativeRelayRevoke): Rust, under its lock, forgets the port and secret unless the download runs again.
KotlinRevokes ==
  /\ app = "on" /\ kGrant = "live" /\ st # "running"
  /\ kGrant' = "revoked"
  /\ IF DESIGN = "closeFirst"
       THEN /\ portOpen' = FALSE
            /\ UNCHANGED <<rGrant, want>>
       ELSE /\ rGrant' = FALSE /\ want' = FALSE
            /\ UNCHANGED portOpen
  /\ UNCHANGED <<app, st, youPaused, loaded, left, route, asks, why, whyHost, site>>

\* Then Kotlin drops the secret and closes the port, since nothing else holds a grant.
KotlinCloses ==
  /\ app = "on" /\ kGrant = "revoked"
  /\ kGrant' = "none"
  /\ IF DESIGN = "closeFirst"
       THEN /\ rGrant' = FALSE /\ want' = FALSE
            /\ UNCHANGED portOpen
       ELSE /\ portOpen' = FALSE
            /\ UNCHANGED <<rGrant, want>>
  /\ UNCHANGED <<app, st, youPaused, loaded, left, route, asks, why, whyHost, site>>

Forget ==
  /\ route' = Fresh /\ asks' = NoAsks /\ want' = FALSE
  /\ kGrant' = "none" /\ portOpen' = FALSE
  \* The rejected design saves the grant with the download, so it outlives the port it names.
  /\ rGrant' = IF DESIGN = "savedGrant" THEN rGrant ELSE FALSE

\* Android closes Maglev. Memory is lost; a running download runs again when Maglev starts.
AndroidKillsMaglev ==
  /\ app = "on"
  /\ app' = "off"
  /\ Forget
  /\ UNCHANGED <<st, youPaused, loaded, left, why, whyHost, site>>

\* You tap Stop Maglev in the notification: the engine stops and a running download stays paused.
YouStopMaglev ==
  /\ app = "on"
  /\ app' = "off"
  /\ Forget
  /\ IF st = "running" THEN st' = "paused" /\ youPaused' = TRUE ELSE UNCHANGED <<st, youPaused>>
  /\ UNCHANGED <<loaded, left, why, whyHost, site>>

MaglevStarts ==
  /\ app = "off"
  /\ app' = "on"
  /\ UNCHANGED <<st, youPaused, loaded, left, memory, why, whyHost, site>>

\* Nothing left to do (finished, or refused and you leave it): a real end, not a deadlock.
Done ==
  /\ st \in {"done", "refused"} /\ kGrant = "none"
  /\ UNCHANGED vars

Next ==
  \/ YouAddFromBrowser
  \/ \E h \in Hosts : RustFetchesDirect(h) \/ RustFetchesViaRelay(h)
  \/ RustAsksForRelay \/ RustTakesGrant \/ RustStopsWaiting
  \/ KotlinOpensRelay \/ KotlinGivesAgain \/ KotlinCantOpenRelay \/ KotlinRevokes \/ KotlinCloses
  \/ DownloadFinishes \/ YouPause \/ YouResume \/ YouRetry
  \/ AndroidKillsMaglev \/ YouStopMaglev \/ MaglevStarts
  \/ Done

Spec == Init /\ [][Next]_vars

\* Rules.

\* The relay is asked only for hosts the browser loaded for this download.
OnlyBrowserHosts == \A h \in Hosts : route[h] \in {"wantRelay", "relay"} => h \in loaded

\* At most one relay try per host per round; a host that worked through the relay keeps using it.
OneRelayTryPerHost == \A h \in Hosts : asks[h] <= 1

\* Rust sends a relay request only to a port this run of Maglev holds open, so no other app can be listening there.
RelayPortIsOurs == rGrant => portOpen

\* The port is open only while Kotlin holds a grant for some download.
PortOnlyWhileGranted == portOpen => kGrant # "none"

\* A download you paused never runs until you resume it, whatever the relay does.
PausedStaysPaused == youPaused => st # "running"

\* "The site refused this link" for a host the browser loaded comes only after the relay was tried or couldn't start.
RelayTriedFirst == (st = "refused" /\ why = "direct") => whyHost \notin loaded
=============================================================================

------------------------------ MODULE NetworkRelay ------------------------------
(* The network relay (design: handbook/designs/network-relay.md).

   Some video hosts refuse Maglev's own downloader (Rust) while they serve the same addresses to Maglev's browser.
   When Rust is refused on both HTTP versions, it may ask Android's own network stack (Kotlin, the relay) to fetch
   the request for it, through one port on 127.0.0.1 that this run of Maglev holds and that every download and every
   quality check shares. The relay is used only for a host the browser loaded, at most once per host per round, and
   the answer is remembered for the round. When the relay is refused too, you see "The site refused this link".

   The model has two downloads and one quality check (the stream sheet's probe) on one host, so it covers the shared
   port. One step is one lock: Rust's engine lock, or Kotlin's relay table. Kotlin's poll (it copies what each download
   is doing) and its revoke call (Rust answers under its lock, from what the download is doing now) are separate
   steps, so Kotlin can act on an old poll. *)

EXTENDS Naturals

CONSTANTS
  Downloads, \* two downloads, e.g. {"a", "b"}
  Parts,     \* requests each download makes to the host, e.g. 2
  DESIGN     \* "ships", or a rejected design (see README.md)

H == "h"                    \* the host that serves the video
Q == "q"                    \* the quality check's grant
Grants == Downloads \cup {Q}

VARIABLES
  app,          \* "on", or "off" after Android closed Maglev or you tapped Stop Maglev
  proxy,        \* a proxy (Tor, Orbot) is set; the setting is saved
  st,           \* [download -> "new", "running", "paused", "refused" (LINK_REFUSED) or "done"]; saved
  youPaused,    \* [download -> you paused it and haven't resumed it]; saved
  loaded,       \* [download -> the browser loaded the host for it]; saved with it (host names only)
  left,         \* [download -> requests still to make]; the bytes already written are on disk
  route,        \* [download -> "direct", "wantRelay", "relay" or "refused"]; Rust's memory for this round
  asks,         \* [download -> relay tries this round]; memory (it exists so a rule can count them)
  want,         \* [download -> its snapshot asks Kotlin for a grant]; memory
  rGrant,       \* [download -> Rust holds the port and this download's secret]; memory
  kGrant,       \* [download or quality check -> Kotlin's side: "none", "giving", "live" or "revoked"]; memory
  seen,         \* [download -> Kotlin's last poll saw it running]; memory
  proxyFresh,   \* the proxy changed and Kotlin hasn't revoked its grants yet; memory
  onPlatform,   \* [download -> the rejected design's stack, picked at the grant: HttpEngine]; memory
  up,           \* [download -> its relayed request in flight: "none", or the stack carrying it, "platform" (HttpEngine) or "okhttp"]; memory
  hold,         \* Kotlin saw a proxy change: it has cancelled every relayed request and answers busy until the revoke; memory
  portOpen,     \* Kotlin's listening socket on 127.0.0.1; memory
  pst,          \* the quality check: "idle", "first", "wanted" (RELAY_WANTED), "second", "returned" or "done"
  pLoaded,      \* the browser loaded the host for the item the quality check reads
  pResult,      \* what the quality check learned, handed to the add: "none", "direct", "relay" or "refused"
  why,          \* [download -> what refused it: "none", "direct", "relay" or "noRelay"]; saved with the error
  platformWithProxy, \* HttpEngine sent a request while a proxy was set (it exists so a rule can see it)
  directOk,     \* the site answers Maglev's own requests. Never changes.
  relayOk       \* the site answers the relay. Never changes.

dl == <<st, youPaused, loaded, left, why>>
mem == <<route, asks, want, rGrant>>
kt == <<kGrant, seen, proxyFresh, onPlatform, portOpen, up, hold>>
probe == <<pst, pLoaded, pResult>>
site == <<directOk, relayOk>>
vars == <<app, proxy, dl, mem, kt, probe, platformWithProxy, site>>

TypeOK ==
  /\ app \in {"on", "off"} /\ proxy \in BOOLEAN
  /\ st \in [Downloads -> {"new", "running", "paused", "refused", "done"}]
  /\ youPaused \in [Downloads -> BOOLEAN] /\ loaded \in [Downloads -> BOOLEAN]
  /\ left \in [Downloads -> 0..Parts]
  /\ route \in [Downloads -> {"direct", "wantRelay", "relay", "refused"}]
  /\ asks \in [Downloads -> 0..2]
  /\ want \in [Downloads -> BOOLEAN] /\ rGrant \in [Downloads -> BOOLEAN]
  /\ kGrant \in [Grants -> {"none", "giving", "live", "revoked"}]
  /\ seen \in [Downloads -> BOOLEAN] /\ proxyFresh \in BOOLEAN /\ onPlatform \in [Downloads -> BOOLEAN]
  /\ portOpen \in BOOLEAN /\ up \in [Downloads -> {"none", "platform", "okhttp"}] /\ hold \in BOOLEAN
  /\ pst \in {"idle", "first", "wanted", "second", "returned", "done"}
  /\ pLoaded \in BOOLEAN /\ pResult \in {"none", "direct", "relay", "refused"}
  /\ why \in [Downloads -> {"none", "direct", "relay", "noRelay"}]
  /\ platformWithProxy \in BOOLEAN /\ directOk \in BOOLEAN /\ relayOk \in BOOLEAN

Init ==
  /\ app = "on" /\ proxy = FALSE
  /\ st = [d \in Downloads |-> "new"] /\ youPaused = [d \in Downloads |-> FALSE]
  /\ loaded = [d \in Downloads |-> FALSE] /\ left = [d \in Downloads |-> Parts]
  /\ route = [d \in Downloads |-> "direct"] /\ asks = [d \in Downloads |-> 0]
  /\ want = [d \in Downloads |-> FALSE] /\ rGrant = [d \in Downloads |-> FALSE]
  /\ kGrant = [g \in Grants |-> "none"] /\ seen = [d \in Downloads |-> FALSE]
  /\ proxyFresh = FALSE /\ onPlatform = [d \in Downloads |-> FALSE] /\ portOpen = FALSE
  /\ up = [d \in Downloads |-> "none"] /\ hold = FALSE
  /\ pst = "idle" /\ pLoaded = FALSE /\ pResult = "none"
  /\ why = [d \in Downloads |-> "none"] /\ platformWithProxy = FALSE
  /\ directOk \in BOOLEAN /\ relayOk \in BOOLEAN

On == app = "on"
OthersHold(g) == \E o \in Grants \ {g} : kGrant[o] # "none"

\* ---- The quality check (the stream sheet's probe: one blocking call, so it can't wait for a poll) ----

YouOpenStreamSheet ==
  /\ On /\ pst = "idle"
  /\ pst' = "first" /\ pLoaded' \in BOOLEAN
  /\ UNCHANGED <<app, proxy, dl, mem, kt, pResult, platformWithProxy, site>>

\* The first call: refused on both versions for a host the browser loaded answers RELAY_WANTED.
ProbeFirstCall ==
  /\ On /\ pst = "first"
  /\ IF directOk THEN pst' = "done" /\ pResult' = "direct"
     ELSE IF pLoaded THEN pst' = "wanted" /\ UNCHANGED pResult
     ELSE pst' = "done" /\ pResult' = "refused"
  /\ UNCHANGED <<app, proxy, dl, mem, kt, pLoaded, platformWithProxy, site>>

\* Kotlin makes a grant for the check (opening the shared port if needed) and calls it once more with it.
KotlinGrantsCheck ==
  /\ On /\ pst = "wanted" /\ kGrant[Q] = "none"
  /\ kGrant' = [kGrant EXCEPT ![Q] = "live"] /\ portOpen' = TRUE
  /\ pst' = "second"
  /\ UNCHANGED <<app, proxy, dl, mem, seen, proxyFresh, onPlatform, up, hold, pLoaded, pResult, platformWithProxy, site>>

\* The second call goes straight to the relay; it can't ask again. Kotlin picks the stack for this request.
ProbeSecondCall ==
  /\ On /\ pst = "second"
  /\ pst' = "returned"
  /\ pResult' = IF relayOk THEN "relay" ELSE "refused"
  /\ UNCHANGED <<app, proxy, dl, mem, kt, pLoaded, platformWithProxy, site>>

\* The call returned: Kotlin revokes the check's grant, and closes the port only when no other grant is left.
KotlinRevokesCheck ==
  /\ On /\ pst = "returned"
  /\ kGrant' = [kGrant EXCEPT ![Q] = "none"]
  /\ portOpen' = IF DESIGN = "closeWhileShared" THEN FALSE ELSE OthersHold(Q)
  /\ pst' = "done"
  /\ UNCHANGED <<app, proxy, dl, mem, seen, proxyFresh, onPlatform, up, hold, pLoaded, pResult, platformWithProxy, site>>

\* ---- Downloads ----

\* You tap Start. A check that needed the relay hands that over, so the download starts on the relay.
YouAddFromBrowser(d) ==
  /\ On /\ st[d] = "new"
  /\ st' = [st EXCEPT ![d] = "running"]
  /\ IF pst = "done" /\ pResult = "relay"
       THEN loaded' = [loaded EXCEPT ![d] = TRUE] /\ route' = [route EXCEPT ![d] = "wantRelay"]
       ELSE (\E l \in BOOLEAN : loaded' = [loaded EXCEPT ![d] = l]) /\ UNCHANGED route
  /\ UNCHANGED <<app, proxy, youPaused, left, why, asks, want, rGrant, kt, probe, platformWithProxy, site>>

Refuse(d, reason) ==
  /\ st' = [st EXCEPT ![d] = "refused"] /\ why' = [why EXCEPT ![d] = reason]
  /\ want' = [want EXCEPT ![d] = FALSE]

\* Rust sends one request itself (HTTP/1.1, then HTTP/2 once: one step). The first refusal switches the host.
RustFetchesDirect(d) ==
  /\ On /\ st[d] = "running" /\ left[d] > 0 /\ route[d] = "direct"
  /\ IF directOk
       THEN left' = [left EXCEPT ![d] = @ - 1] /\ UNCHANGED <<st, why, want, route>>
       ELSE IF DESIGN = "today" \/ (~loaded[d] /\ DESIGN # "anyHost")
         THEN Refuse(d, "direct") /\ UNCHANGED <<left, route>>
         ELSE route' = [route EXCEPT ![d] = "wantRelay"] /\ UNCHANGED <<st, left, why, want>>
  /\ UNCHANGED <<app, proxy, youPaused, loaded, asks, rGrant, kt, probe, platformWithProxy, site>>

RustAsksForRelay(d) ==
  /\ On /\ st[d] = "running" /\ ~rGrant[d] /\ ~want[d] /\ left[d] > 0
  /\ route[d] \in {"wantRelay", "relay"}
  /\ want' = [want EXCEPT ![d] = TRUE]
  /\ UNCHANGED <<app, proxy, dl, route, asks, rGrant, kt, probe, platformWithProxy, site>>

\* Kotlin's poll: it copies what each download is doing. Kotlin acts on this copy later.
KotlinPolls ==
  /\ On
  /\ seen' = [d \in Downloads |-> st[d] = "running"]
  /\ UNCHANGED <<app, proxy, dl, mem, kGrant, proxyFresh, onPlatform, up, hold, portOpen, probe, platformWithProxy, site>>

KotlinOpensRelay(d) ==
  /\ On /\ want[d] /\ kGrant[d] = "none"
  /\ kGrant' = [kGrant EXCEPT ![d] = "giving"] /\ portOpen' = TRUE
  /\ onPlatform' = [onPlatform EXCEPT ![d] = (DESIGN = "stackKept" /\ ~proxy)]
  /\ UNCHANGED <<app, proxy, dl, mem, seen, proxyFresh, up, hold, probe, platformWithProxy, site>>

KotlinGivesAgain(d) ==
  /\ On /\ want[d] /\ kGrant[d] = "live"
  /\ kGrant' = [kGrant EXCEPT ![d] = "giving"]
  /\ UNCHANGED <<app, proxy, dl, mem, seen, proxyFresh, onPlatform, up, hold, portOpen, probe, platformWithProxy, site>>

KotlinCantOpenRelay(d) ==
  /\ On /\ want[d] /\ kGrant[d] = "none"
  /\ IF st[d] = "running" /\ route[d] = "wantRelay"
       THEN Refuse(d, "noRelay")
       ELSE want' = [want EXCEPT ![d] = FALSE] /\ UNCHANGED <<st, why>>
  /\ UNCHANGED <<app, proxy, youPaused, loaded, left, route, asks, rGrant, kt, probe, platformWithProxy, site>>

\* nativeRelayGrant: Rust keeps the grant only while it wants one, and never changes the download's state.
RustTakesGrant(d) ==
  /\ On /\ kGrant[d] = "giving"
  /\ kGrant' = [kGrant EXCEPT ![d] = "live"]
  /\ rGrant' = [rGrant EXCEPT ![d] = @ \/ want[d]]
  /\ want' = [want EXCEPT ![d] = FALSE]
  /\ IF DESIGN = "grantStarts" /\ want[d] /\ st[d] = "paused"
       THEN st' = [st EXCEPT ![d] = "running"] ELSE UNCHANGED st
  /\ UNCHANGED <<app, proxy, youPaused, loaded, left, why, route, asks, seen, proxyFresh, onPlatform, up, hold, portOpen, probe, platformWithProxy, site>>

RustStopsWaiting(d) ==
  /\ On /\ st[d] = "running" /\ want[d] /\ ~rGrant[d] /\ route[d] = "wantRelay"
  /\ Refuse(d, "noRelay")
  /\ UNCHANGED <<app, proxy, youPaused, loaded, left, route, asks, rGrant, kt, probe, platformWithProxy, site>>

\* Rust sends one request through the relay; Kotlin picks the stack for it from the proxy setting as it is now
\* (HttpEngine only with no proxy set; the rejected StackKept keeps the stack picked at the grant). While Kotlin holds
\* for a proxy change it answers busy, and Rust waits (no step).
RustStartsViaRelay(d) ==
  /\ On /\ st[d] = "running" /\ rGrant[d] /\ left[d] > 0 /\ up[d] = "none" /\ ~hold
  /\ route[d] \in {"wantRelay", "relay"} /\ asks[d] < 2
  /\ LET stack == IF DESIGN = "stackKept" THEN (IF onPlatform[d] THEN "platform" ELSE "okhttp")
                   ELSE IF proxy THEN "okhttp" ELSE "platform"
     IN /\ up' = [up EXCEPT ![d] = stack]
        /\ platformWithProxy' = (platformWithProxy \/ (proxy /\ stack = "platform"))
  /\ UNCHANGED <<app, proxy, dl, mem, kGrant, seen, proxyFresh, onPlatform, portOpen, hold, probe, site>>

\* The answer comes back and Rust judges it. A relay try counts once it is answered: a request cut off (pause, a
\* proxy change) is not a try.
RustFinishesViaRelay(d) ==
  /\ On /\ st[d] = "running" /\ up[d] # "none"
  /\ up' = [up EXCEPT ![d] = "none"]
  /\ asks' = IF route[d] = "wantRelay" THEN [asks EXCEPT ![d] = @ + 1] ELSE asks
  /\ IF relayOk
       THEN /\ left' = [left EXCEPT ![d] = @ - 1]
            /\ route' = [route EXCEPT ![d] = IF DESIGN = "noMemory" THEN "direct" ELSE "relay"]
            /\ UNCHANGED <<st, why, want>>
       ELSE IF DESIGN = "retryForever"
         THEN UNCHANGED <<st, left, why, want, route>>
         ELSE route' = [route EXCEPT ![d] = "refused"] /\ Refuse(d, "relay") /\ UNCHANGED left
  /\ UNCHANGED <<app, proxy, youPaused, loaded, rGrant, kGrant, seen, proxyFresh, onPlatform, portOpen, hold, probe, platformWithProxy, site>>

\* The relay's workers are all busy: it answers 503 "Maglev-Relay: busy". The design waits and sends again (nothing
\* changes, so it is no step here); the rejected design takes it for the site's refusal.
RelayBusy(d) ==
  /\ DESIGN = "busyIsRefusal"
  /\ On /\ st[d] = "running" /\ rGrant[d] /\ left[d] > 0 /\ route[d] \in {"wantRelay", "relay"} /\ up[d] = "none"
  /\ route' = [route EXCEPT ![d] = "refused"] /\ Refuse(d, "relay")
  /\ UNCHANGED <<app, proxy, youPaused, loaded, left, asks, rGrant, kt, probe, platformWithProxy, site>>

DownloadFinishes(d) ==
  /\ On /\ st[d] = "running" /\ left[d] = 0
  /\ st' = [st EXCEPT ![d] = "done"]
  /\ UNCHANGED <<app, proxy, youPaused, loaded, left, why, mem, kt, probe, platformWithProxy, site>>

\* Rust drops its relay connection at once, and Kotlin cancels the upstream request as it sees the socket close.
YouPause(d) ==
  /\ On /\ st[d] = "running"
  /\ st' = [st EXCEPT ![d] = "paused"] /\ youPaused' = [youPaused EXCEPT ![d] = TRUE]
  /\ up' = [up EXCEPT ![d] = "none"]
  /\ UNCHANGED <<app, proxy, loaded, left, why, mem, kGrant, seen, proxyFresh, onPlatform, portOpen, hold, probe, platformWithProxy, site>>

YouResume(d) ==
  /\ On /\ st[d] = "paused"
  /\ st' = [st EXCEPT ![d] = "running"] /\ youPaused' = [youPaused EXCEPT ![d] = FALSE]
  /\ UNCHANGED <<app, proxy, loaded, left, why, mem, kt, probe, platformWithProxy, site>>

YouRetry(d) ==
  /\ On /\ st[d] = "refused"
  /\ st' = [st EXCEPT ![d] = "running"] /\ why' = [why EXCEPT ![d] = "none"]
  /\ route' = [route EXCEPT ![d] = "direct"] /\ asks' = [asks EXCEPT ![d] = 0]
  /\ UNCHANGED <<app, proxy, youPaused, loaded, left, want, rGrant, kt, probe, platformWithProxy, site>>

\* Kotlin, from its last poll, asks Rust to revoke (nativeRelayRevoke). Rust answers from what the download is
\* doing now: revoked:false when it runs again. CloseFirst closes the port before asking.
KotlinAsksRevoke(d) ==
  /\ On /\ kGrant[d] = "live" /\ ~seen[d]
  /\ IF DESIGN = "closeFirst"
       THEN kGrant' = [kGrant EXCEPT ![d] = "revoked"] /\ portOpen' = OthersHold(d) /\ UNCHANGED <<rGrant, want>>
       ELSE IF st[d] = "running"
         THEN UNCHANGED <<kGrant, rGrant, want, portOpen>>  \* revoked:false; Kotlin keeps the secret
         ELSE /\ kGrant' = [kGrant EXCEPT ![d] = "revoked"]
              /\ rGrant' = [rGrant EXCEPT ![d] = FALSE] /\ want' = [want EXCEPT ![d] = FALSE]
              /\ UNCHANGED portOpen
  /\ seen' = [seen EXCEPT ![d] = TRUE]   \* Kotlin asks once per poll
  /\ UNCHANGED <<app, proxy, dl, route, asks, proxyFresh, onPlatform, up, hold, probe, platformWithProxy, site>>

\* Revoked: Kotlin drops the secret, and closes the port when no other grant is left.
KotlinCloses(d) ==
  /\ On /\ kGrant[d] = "revoked"
  /\ kGrant' = [kGrant EXCEPT ![d] = "none"]
  /\ IF DESIGN = "closeFirst"
       THEN rGrant' = [rGrant EXCEPT ![d] = FALSE] /\ want' = [want EXCEPT ![d] = FALSE] /\ UNCHANGED portOpen
       ELSE /\ portOpen' = (IF DESIGN = "closeWhileShared" THEN FALSE ELSE OthersHold(d))
            /\ UNCHANGED <<rGrant, want>>
  /\ UNCHANGED <<app, proxy, dl, route, asks, seen, proxyFresh, onPlatform, up, hold, probe, platformWithProxy, site>>

\* You turn a proxy on (once is enough: turning it on is the change that can leak). The setting reaches Kotlin first
\* (EngineHost passes it on to nativeApplyConfig): under its relay lock Kotlin cancels every relayed request in flight
\* and answers busy until the revoke below, and only then hands the setting to Rust.
KotlinHoldsForProxy ==
  /\ On /\ ~proxy /\ ~hold /\ DESIGN # "upstreamKept"
  /\ hold' = TRUE /\ up' = [d \in Downloads |-> "none"]
  /\ UNCHANGED <<app, proxy, dl, mem, kGrant, seen, proxyFresh, onPlatform, portOpen, probe, platformWithProxy, site>>

\* Rust applies the setting under its lock: it drops every relay connection (as a pause does) and forgets every grant
\* and every route (a new round for each download). A request HttpEngine is still carrying now goes on outside the
\* proxy, in every design. UpstreamKept forgets grants and routes, but nobody cancelled Kotlin's requests in flight.
\* StackKept cancels them but keeps grants and routes, and the stack each grant picked (so Kotlin stops holding at once).
YouChangeProxy ==
  /\ On /\ ~proxy /\ (hold \/ DESIGN = "upstreamKept")
  /\ proxy' = TRUE
  /\ platformWithProxy' = (platformWithProxy \/ \E d \in Downloads : up[d] = "platform")
  /\ IF DESIGN = "stackKept"
       THEN hold' = FALSE /\ UNCHANGED <<route, asks, want, rGrant, proxyFresh, up>>
       ELSE /\ route' = [d \in Downloads |-> IF route[d] = "refused" THEN "refused" ELSE "direct"]
            /\ asks' = [d \in Downloads |-> 0] /\ want' = [d \in Downloads |-> FALSE]
            /\ rGrant' = [d \in Downloads |-> FALSE] /\ proxyFresh' = TRUE
            /\ UNCHANGED <<up, hold>>   \* Rust's side is gone; only Kotlin can stop the upstream request
  /\ UNCHANGED <<app, dl, kGrant, seen, onPlatform, portOpen, probe, site>>

\* Kotlin then revokes every download's grant through Rust (nativeRelayRevokeAll): Rust forgets them all under its
\* lock, including one it took after the change; Kotlin cancels every upstream request still running, stops holding,
\* and only then may close the port.
KotlinRevokesAll ==
  /\ On /\ proxyFresh
  /\ kGrant' = [g \in Grants |-> IF g # Q /\ kGrant[g] # "none" THEN "revoked" ELSE kGrant[g]]
  /\ rGrant' = [d \in Downloads |-> FALSE] /\ want' = [d \in Downloads |-> FALSE]
  /\ up' = [d \in Downloads |-> "none"] /\ hold' = FALSE
  /\ proxyFresh' = FALSE
  /\ UNCHANGED <<app, proxy, dl, route, asks, seen, onPlatform, portOpen, probe, platformWithProxy, site>>

Forget ==
  /\ route' = [d \in Downloads |-> IF route[d] = "refused" THEN "refused" ELSE "direct"]
  /\ asks' = [d \in Downloads |-> 0] /\ want' = [d \in Downloads |-> FALSE]
  /\ rGrant' = IF DESIGN = "savedGrant" THEN rGrant ELSE [d \in Downloads |-> FALSE]
  /\ kGrant' = [g \in Grants |-> "none"] /\ seen' = [d \in Downloads |-> FALSE]
  /\ proxyFresh' = FALSE /\ onPlatform' = [d \in Downloads |-> FALSE] /\ portOpen' = FALSE
  /\ up' = [d \in Downloads |-> "none"] /\ hold' = FALSE
  \* A quality check in flight dies with the process; the sheet starts again.
  /\ pst' = IF pst \in {"idle", "done"} THEN pst ELSE "idle"
  /\ UNCHANGED <<pLoaded, pResult>>

AndroidKillsMaglev ==
  /\ On /\ app' = "off" /\ Forget
  /\ UNCHANGED <<proxy, dl, platformWithProxy, site>>

YouStopMaglev ==
  /\ On /\ app' = "off" /\ Forget
  /\ st' = [d \in Downloads |-> IF st[d] = "running" THEN "paused" ELSE st[d]]
  /\ youPaused' = [d \in Downloads |-> youPaused[d] \/ st[d] = "running"]
  /\ UNCHANGED <<proxy, loaded, left, why, platformWithProxy, site>>

MaglevStarts ==
  /\ app = "off" /\ app' = "on"
  /\ UNCHANGED <<proxy, dl, mem, kt, probe, platformWithProxy, site>>

Next ==
  \/ YouOpenStreamSheet \/ ProbeFirstCall \/ KotlinGrantsCheck \/ ProbeSecondCall \/ KotlinRevokesCheck
  \/ \E d \in Downloads :
       \/ YouAddFromBrowser(d) \/ RustFetchesDirect(d) \/ RustAsksForRelay(d) \/ KotlinOpensRelay(d)
       \/ KotlinGivesAgain(d) \/ KotlinCantOpenRelay(d) \/ RustTakesGrant(d) \/ RustStopsWaiting(d)
       \/ RustStartsViaRelay(d) \/ RustFinishesViaRelay(d) \/ RelayBusy(d) \/ DownloadFinishes(d) \/ YouPause(d) \/ YouResume(d)
       \/ YouRetry(d) \/ KotlinAsksRevoke(d) \/ KotlinCloses(d)
  \/ KotlinPolls \/ KotlinHoldsForProxy \/ YouChangeProxy \/ KotlinRevokesAll
  \/ AndroidKillsMaglev \/ YouStopMaglev \/ MaglevStarts

Spec == Init /\ [][Next]_vars

\* Rules.

\* The relay is asked only for a host the browser loaded for this download.
OnlyBrowserHosts == \A d \in Downloads : route[d] \in {"wantRelay", "relay"} => loaded[d]

\* At most one relay try per host per round; a host that worked through the relay keeps using it.
OneRelayTryPerHost == \A d \in Downloads : asks[d] <= 1

\* Rust, and a quality check's second call, send relay requests only to a port this run of Maglev holds open.
RelayPortIsOurs == /\ \A d \in Downloads : rGrant[d] => portOpen
                   /\ pst = "second" => portOpen

\* The port is open only while Kotlin holds a grant.
PortOnlyWhileGranted == portOpen => \E g \in Grants : kGrant[g] # "none"

\* A download you paused never runs until you resume it, whatever the relay does.
PausedStaysPaused == \A d \in Downloads : youPaused[d] => st[d] # "running"

\* "The site refused this link" for a host the browser loaded comes only after the relay was tried or couldn't start.
RelayTriedFirst == \A d \in Downloads : (st[d] = "refused" /\ why[d] = "direct") => ~loaded[d]

\* A refusal blamed on the relay is the site's: a busy relay is never a refusal.
RefusedOnlyBySite == \A d \in Downloads : (st[d] = "refused" /\ why[d] = "relay") => ~relayOk

\* HttpEngine (which has no proxy option) never sends a request, or carries one already sent, while a proxy is set.
NoPlatformWithProxy == ~platformWithProxy /\ ~(proxy /\ \E d \in Downloads : up[d] = "platform")
=============================================================================

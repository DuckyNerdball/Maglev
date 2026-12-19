# Network relay

Some video hosts refuse Maglev's own downloader but serve the same files to Maglev's browser. When that happens to a download started from the browser, Maglev asks Android's own network stack to fetch the refused requests for it, through one port on this phone that only Maglev holds and that every download and quality check shares. The model checks that this happens only for hosts the browser loaded, at most once per host per round; that it never wakes a download you paused; that Maglev never sends a request to a port it no longer holds, even when two downloads and a quality check share it, after a proxy change, or after Android closes Maglev; that a busy relay is never taken for a refusal; and that Android's built-in Chromium stack never sends a request, or goes on carrying one, while a proxy is set.

Design: [handbook/designs/network-relay.md](../../handbook/designs/network-relay.md). Approved for 1.7; nothing is built yet.

Check it:

```bash
node scripts/check-models.js specs/network-relay
```

## States

One download and its host. "Round" means from the add (or Retry, or a proxy change) until the download ends or Maglev closes.

```mermaid
stateDiagram-v2
  state "Checking qualities" as Check
  state "Downloading" as Direct
  state "Waiting for the relay" as Waiting
  state "Downloading through the relay" as Relay
  state "Site refused" as Refused
  [*] --> Check: you tap a found stream
  Check --> Direct: the host answers Maglev, you tap Start
  Check --> Waiting: the check needed the relay, you tap Start
  [*] --> Direct: you tap Start on a found file
  Direct --> Refused: refused on both HTTP versions, host not loaded by the browser
  Direct --> Waiting: refused on both HTTP versions, host loaded by the browser
  Waiting --> Relay: Kotlin gives the port and secret
  Waiting --> Refused: no port, or no answer in 10 s
  Relay --> Relay: the relay answers, or is busy and Maglev waits
  Relay --> Refused: the site refuses the relay too
  Relay --> Direct: you change the proxy (a new round)
  Refused --> Direct: you tap Retry (a new round)
  Relay --> Paused: you pause
  Paused --> Direct: you resume
  Relay --> Direct: Android closes Maglev, Maglev starts again
  Relay --> Finished: the last byte is in
```

## Rules

| Rule | In plain words |
|---|---|
| `OnlyBrowserHosts` | The relay is asked only for hosts the browser loaded for this download. |
| `OneRelayTryPerHost` | At most one relay try per host per round. A host that worked through the relay keeps using it until the round ends, without being asked directly again. |
| `RelayPortIsOurs` | Rust, and a quality check's second call, send relay requests only to a port this run of Maglev holds open, so no other app can be listening there. |
| `PortOnlyWhileGranted` | The port is open only while Kotlin holds a grant for some download or quality check. |
| `PausedStaysPaused` | A download you paused never runs until you resume it, whatever the relay does. |
| `RelayTriedFirst` | "The site refused this link" for a host the browser loaded comes only after the relay was tried or couldn't start. |
| `RefusedOnlyBySite` | A refusal blamed on the relay is the site's: a busy relay is never a refusal. |
| `NoPlatformWithProxy` | HttpEngine, which has no proxy option, never sends a request while a proxy is set, and no request it was already carrying goes on after a proxy is turned on. |
| `TypeOK` | Every variable holds the kind of value its comment promises. |

## Designs tried

Every `.cfg` has one host and lets TLC pick whether it answers Maglev, whether it answers the relay, and whether the browser loaded it. One step is one lock: Kotlin's poll and its revoke call are separate steps, so Kotlin can act on an old poll, and Rust answers the revoke from what the download is doing now (`revoked: false`).

| Design | What it did | Result |
|---|---|---|
| `NetworkRelay.cfg` | Two downloads (one request each) and a quality check share the port. One relay try per host the browser loaded; the check's result goes into the add; Rust forgets a grant before Kotlin closes the port, and the port closes only when no grant is left; on a proxy change Kotlin first cancels every relayed request in flight and answers busy, Rust then forgets every grant and route, and Kotlin revokes all through Rust. | All rules hold in all 976,822 reachable states. |
| `TwoRequests.cfg` | The same design with one download that makes two requests, so the second request uses what the first learned. | All rules hold in all 17,544 reachable states. |
| `Today.cfg` | Maglev 1.6: a host refused on both HTTP versions ends the download at once. | `RelayTriedFirst` breaks in 2 steps: you start a download from the browser, its host refuses Maglev, and you see "The site refused this link" though the browser loaded that host. |
| `AnyHost.cfg` | The relay is asked for any refused host. | `OnlyBrowserHosts` breaks in 2 steps: a link the browser never loaded is refused, and Maglev asks the relay for it anyway. |
| `RetryForever.cfg` | A host the relay refuses is asked through the relay again. | `OneRelayTryPerHost` breaks in 9 steps: the host refuses Maglev, Maglev asks for the relay, Kotlin opens the port, Rust takes the grant, the relay is refused, and Rust asks the relay again. |
| `NoMemory.cfg` | Each request starts direct again, even after the relay worked for its host. | `OneRelayTryPerHost` breaks in 10 steps: the first request comes through the relay, the second is sent direct, refused, and sent through the relay again: every request pays a refusal. |
| `CloseFirst.cfg` | Kotlin closes the port first and tells Rust after. | `RelayPortIsOurs` breaks in 6 steps: the host refuses Maglev, Maglev asks for the relay, Kotlin opens the port and Rust takes the grant, then Kotlin, acting on a poll from before the download ran, closes the port while Rust still holds its number. Another app could listen there before Rust forgets it. |
| `CloseWhileShared.cfg` | Revoking one grant closes the port, whatever else holds it. | `RelayPortIsOurs` breaks in 10 steps: a quality check gets a grant and returns, you start the download, its host refuses Maglev, Kotlin gives the download a grant on the same port, then revokes the check's grant and closes the port under the download. |
| `SavedGrant.cfg` | The grant is saved with the download. | `RelayPortIsOurs` breaks in 6 steps: the download gets a grant, Android closes Maglev, and Rust still holds a port that no longer belongs to Maglev. |
| `GrantStarts.cfg` | A grant that arrives for a download that was waiting for it starts the download. | `PausedStaysPaused` breaks in 6 steps: the host refuses Maglev, Maglev asks for the relay, you pause, Kotlin answers, and the grant starts the paused download. |
| `StackKept.cfg` | The stack is picked once, at the grant, and a proxy change keeps grants and routes (it does cancel the requests in flight). | `NoPlatformWithProxy` breaks in 8 steps: the download gets a grant on HttpEngine, you turn Tor on, and the next request still goes through HttpEngine, outside the proxy. |
| `UpstreamKept.cfg` | A proxy change forgets every grant and route in Rust, but nothing cancels the requests Kotlin is already carrying. | `NoPlatformWithProxy` breaks in 7 steps: the download gets a grant, a request goes out through HttpEngine, you turn Tor on, and HttpEngine goes on carrying that request outside the proxy. |
| `BusyIsRefusal.cfg` | A busy relay (503 `Maglev-Relay: busy`) counts as the site refusing. | `RefusedOnlyBySite` breaks in 6 steps: the download gets a grant, the relay's workers are all busy, and you see "The site refused this link" for a host the relay would have served. |

## Actions and the code they stand for

Planned code: the files marked "new" don't exist yet. The build PR fills in function names and adds `code-paths.txt`.

| Action | Code |
|---|---|
| `YouOpenStreamSheet`, `ProbeFirstCall`, `ProbeSecondCall` | `components/browser/StreamSheet.tsx` calls `probeStream`; Rust answers `RELAY_WANTED` from `native/maglev-core/src/http_dl/relay.rs` (new). |
| `KotlinGrantsCheck`, `KotlinRevokesCheck` | `EngineHost.kt`'s probe call: a grant for the check, the second call, the revoke when it returns. |
| `YouAddFromBrowser` | `components/browser/FoundDownload.tsx` and `StreamSheet.tsx`: the add, with `browserHosts` (media first, from `MaglevBrowserView.kt` and `FoundClassifier.kt`) and `relayHosts` from the check. |
| `RustFetchesDirect` | `relay.rs` (new), around #935's `client::Client::execute` (HTTP/1.1, then the other version once). |
| `RustAsksForRelay`, `RustStopsWaiting` | `relay.rs` (new): `relay.wanted` in the download's snapshot, and the 10-second wait. |
| `KotlinPolls` | `EngineHost.kt`'s poll loop: Kotlin's copy of what each download is doing. |
| `KotlinOpensRelay`, `KotlinGivesAgain`, `KotlinCantOpenRelay` | `relay/NetworkRelay.kt` (new) and `EngineHost.kt`'s poll, calling `nativeRelayGrant`. |
| `RustTakesGrant` | `jni.rs` `nativeRelayGrant` (new): stores the grant under the engine's lock, never changes the download's state. |
| `RustStartsViaRelay`, `RustFinishesViaRelay` | `relay.rs` (new): one request to 127.0.0.1, judged by #935's refusal test when its answer comes. Kotlin picks HttpEngine or OkHttp as the request starts, from the proxy setting as it is then; the model records the stack while the request is in flight. |
| `RelayBusy` | `NetworkRelay.kt` (new) answers 503 `Maglev-Relay: busy`; `relay.rs` waits and sends again. In the design it changes nothing, so it is only a step in the rejected one. |
| `KotlinAsksRevoke`, `KotlinCloses` | `EngineHost.kt`'s poll: `nativeRelayRevoke` (new) first, then `NetworkRelay.kt` drops the secret and closes the port when no grant is left. |
| `KotlinHoldsForProxy`, `YouChangeProxy`, `KotlinRevokesAll` | A live setting change goes `MaglevNativeBridge.applySettings` → `MaglevEngineModule.kt`'s `applyConfig`; the build sends it, and `EngineHost.initLocked`'s, through one locked `EngineHost.applyConfig` (today the module calls `nativeApplyConfig` directly). There `NetworkRelay.kt` (new) cancels every relayed request, waits for HttpEngine's `onCanceled` (2 s at most) and answers busy; then `nativeApplyConfig` (`config.rs` and the engine's apply step) drops every relay connection and forgets every grant and route; then, in a `finally`, `nativeRelayRevokeAll` (new), after which Kotlin shuts the revoked engines down and stops holding. |
| `DownloadFinishes`, `YouPause`, `YouResume`, `YouRetry` | `native/maglev-core/src/http_dl/driver.rs`, as for any link download. |
| `YouStopMaglev` | Stop Maglev in the notification: the engine stops and the relay closes with it. |
| `AndroidKillsMaglev`, `MaglevStarts` | Android does these. No Maglev code runs; memory (grants, the port, what each host answered, a quality check in flight) is lost. |

## What the model leaves out

- **The two HTTP versions** of the direct try are one step (`RustFetchesDirect`). #935 has its own tests for them.
- **The relay's two stacks** (HttpEngine, then OkHttp) are one request (`RustStartsViaRelay` to `RustFinishesViaRelay`): Kotlin tries the second once when the first is refused, and answers once.
- **Several hosts per download.** One host shows every rule; a second host follows the same rules on its own.
- **Redirect hosts and their cap.** A host a relayed redirect names, and the limit of 8 such hosts per round, are not modelled: the model has one host and no redirects.
- **The cap on busy waits.** A busy relay is a wait here with no end; the design ends it after 60 seconds on a network error, which is no refusal.
- **The quality check's stack.** Its second call is one step, with no stack recorded: a proxy change during a quality check is not modelled.
- **Lanes and parts.** A download's lanes share its route memory, and the first request to a new host goes alone, so the model's one request at a time is what the lanes see. The cap of 4 relayed requests per download and the pool of 16 only make Kotlin answer busy sooner, which the design treats as a wait.
- **Turning a proxy off**, or changing it more than once. Turning it on is the change that can leak; every change takes the same path.
- **Kotlin's upstream request after a pause.** The pause step ends the request on both sides at once; in the code Kotlin cancels its upstream request as soon as it sees Rust's socket close. No byte reaches the file after the pause either way, because only Rust writes. A proxy change is modelled in its separate steps, because there the gap matters.
- **Time.** The 10-second wait is `RustStopsWaiting`, which can happen at any moment while Rust waits.

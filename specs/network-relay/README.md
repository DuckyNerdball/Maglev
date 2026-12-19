# Network relay

Some video hosts refuse Maglev's own downloader but serve the same files to Maglev's browser. When that happens to a download started from the browser, Maglev asks Android's own network stack to fetch the refused requests for it, through a port on this phone that only Maglev holds. The model checks that this happens only for hosts the browser loaded, at most once per host per round, that it never wakes a download you paused, and that Maglev never sends a request to a port it no longer holds, including after Android closes Maglev.

Design: [handbook/designs/network-relay.md](../../handbook/designs/network-relay.md). Planned for 1.7; nothing is built yet.

Check it:

```bash
node scripts/check-models.js specs/network-relay
```

## States

The download as you see it, for one host. "Round" means from the add (or Retry) until the download ends or Maglev closes.

```mermaid
stateDiagram-v2
  state "Downloading" as Direct
  state "Waiting for the relay" as Waiting
  state "Downloading through the relay" as Relay
  state "Site refused" as Refused
  [*] --> Direct: you tap Start in the browser
  Direct --> Direct: the host answers Maglev
  Direct --> Refused: refused on both HTTP versions, host not loaded by the browser
  Direct --> Waiting: refused on both HTTP versions, host loaded by the browser
  Waiting --> Relay: Kotlin gives the port and secret
  Waiting --> Refused: no port, or no answer in 10 s
  Relay --> Relay: the relay answers (remembered for the round)
  Relay --> Refused: the relay is refused too
  Refused --> Direct: you tap Retry (a new round)
  Relay --> Paused: you pause
  Waiting --> Paused: you pause
  Paused --> Direct: you resume (the grant is asked for again)
  Relay --> Direct: Android closes Maglev, Maglev starts again
  Direct --> Finished: the last byte is in
  Relay --> Finished: the last byte is in
```

## Rules

| Rule | In plain words |
|---|---|
| `OnlyBrowserHosts` | The relay is asked only for hosts the browser loaded for this download. |
| `OneRelayTryPerHost` | At most one relay try per host per round. A host that worked through the relay keeps using it until the round ends, without being asked directly again. |
| `RelayPortIsOurs` | Rust sends a relay request only to a port this run of Maglev holds open, so no other app can be listening there. |
| `PortOnlyWhileGranted` | The port is open only while Kotlin holds a grant. |
| `PausedStaysPaused` | A download you paused never runs until you resume it, whatever the relay does. |
| `RelayTriedFirst` | "The site refused this link" for a host the browser loaded comes only after the relay was tried or couldn't start. |
| `TypeOK` | Every variable holds the kind of value its comment promises. |

## Designs tried

Each `.cfg` uses two hosts (the playlist's and the segments'), two requests per host, and lets TLC pick which hosts answer Maglev, which answer the relay, and which the browser loaded.

| Design | What it did | Result |
|---|---|---|
| `NetworkRelay.cfg` | Direct first, then one relay try per host the browser loaded, remembered for the round. Kotlin revokes through Rust before it closes the port. Grants live in memory only. | All rules hold in all 6,317 reachable states. |
| `Today.cfg` | Maglev 1.6: a host refused on both HTTP versions ends the download at once. | `RelayTriedFirst` breaks in 2 steps: you start a download from the browser, its host refuses Maglev, and you see "The site refused this link" though the browser loaded that host. |
| `AnyHost.cfg` | The relay is asked for any refused host. | `OnlyBrowserHosts` breaks in 2 steps: a pasted link (the browser loaded nothing) is refused, and Maglev asks the relay for it anyway. |
| `RetryForever.cfg` | A host the relay refuses is asked through the relay again. | `OneRelayTryPerHost` breaks in 7 steps: the host refuses Maglev, Maglev asks for the relay, Kotlin opens the port, Rust takes the grant, the relay is refused, and Rust asks the relay again. |
| `NoMemory.cfg` | Each request starts direct again, even after the relay worked for its host. | `OneRelayTryPerHost` breaks in 8 steps: the first segment comes through the relay, the second is sent direct, refused, and sent through the relay again: every request pays a refusal. |
| `CloseFirst.cfg` | Kotlin closes the port first and tells Rust after. | `RelayPortIsOurs` breaks in 7 steps: the host refuses Maglev, Maglev asks for the relay, you pause, Kotlin opens the port and Rust takes the grant, then Kotlin sees the pause and closes the port while Rust still holds its number. Another app could listen there before Rust forgets it. |
| `SavedGrant.cfg` | The grant is saved with the download. | `RelayPortIsOurs` breaks in 6 steps: the download gets a grant, Android closes Maglev, and Rust still holds a port that no longer belongs to Maglev. |
| `GrantStarts.cfg` | A grant that arrives for a download that was waiting for it starts the download. | `PausedStaysPaused` breaks in 6 steps: the host refuses Maglev, Maglev asks for the relay, you pause, Kotlin answers, and the grant starts the paused download. |

## Actions and the code they stand for

Planned code: the files marked "new" don't exist yet. The build PR fills in function names and adds `code-paths.txt`.

| Action | Code |
|---|---|
| `YouAddFromBrowser` | `components/browser/FoundDownload.tsx` and `components/browser/StreamSheet.tsx`: the add from the browser, with `browserHosts` from `MaglevBrowserView.kt`. |
| `RustFetchesDirect` | `native/maglev-core/src/http_dl/relay.rs` (new), around #935's `client::Client::execute` (HTTP/1.1, then the other version once). |
| `RustAsksForRelay`, `RustStopsWaiting` | `relay.rs` (new): `relay.wanted` in the download's snapshot, and the 10-second wait. |
| `KotlinOpensRelay`, `KotlinGivesAgain`, `KotlinCantOpenRelay` | `relay/NetworkRelay.kt` (new) and `EngineHost.kt`'s poll, calling `nativeRelayGrant`. |
| `RustTakesGrant` | `jni.rs` `nativeRelayGrant` (new): stores the grant under the engine's lock, never changes the download's state. |
| `RustFetchesViaRelay` | `relay.rs` (new): one request to 127.0.0.1, judged by #935's refusal test. |
| `KotlinRevokes`, `KotlinCloses` | `EngineHost.kt`'s poll: `nativeRelayRevoke` (new) first, then `NetworkRelay.kt` drops the secret and closes the port when idle. |
| `DownloadFinishes`, `YouPause`, `YouResume`, `YouRetry` | `native/maglev-core/src/http_dl/driver.rs`, as for any link download. |
| `YouStopMaglev` | Stop Maglev in the notification: the engine stops and the relay closes with it. |
| `AndroidKillsMaglev`, `MaglevStarts` | Android does these. No Maglev code runs; memory (grants, the port, what each host answered) is lost. |
| `Done` | Nothing left to do. |

## What the model leaves out

- **The two HTTP versions** of the direct try are one step (`RustFetchesDirect`). #935 has its own tests for them.
- **The relay's two stacks** (HttpEngine, then OkHttp) are one step (`RustFetchesViaRelay`): Kotlin tries the second once when the first is refused, and answers once.
- **Probes.** A probe asks for a grant by returning `RELAY_WANTED`, and Kotlin calls it once more with a grant. That second call can't ask again, so it is bounded by construction.
- **Several downloads.** Each grant names one download and its hosts; Rust uses only its own. One download is enough to find the order bugs above; two would only multiply the states.
- **Redirects.** Rust follows them as it does today; a new host is one more host in the same rules.
- **Kotlin's upstream request after a pause.** Rust drops its connection in the pause step; Kotlin cancels its upstream request when its next write fails. No byte reaches the file after the pause either way, because only Rust writes.
- **Time.** The 10-second wait is `RustStopsWaiting`, which can happen at any moment while Rust waits.

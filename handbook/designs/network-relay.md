# Network relay: fetching through Android's own network stack

Status: approved for 1.7, with the review's changes folded in. Nothing on this page is built yet. Issue: #733. Where it says "must", a pull request that breaks it will not be merged.

The model is in [specs/network-relay/](../../specs/network-relay/README.md). The boundary change is in [engine-boundary.md](../engine-boundary.md#network-relay-planned-for-17). Read this page first, then the model's README.

## Contents

1. [The problem](#the-problem)
2. [Goals and non-goals](#goals-and-non-goals)
3. [Options compared](#options-compared)
4. [Recommendation](#recommendation)
5. [The design](#the-design)
6. [Lifecycle, process death and the service](#lifecycle-process-death-and-the-service)
7. [Cookies](#cookies)
8. [Loopback security](#loopback-security)
9. [Ranges, speed limits, pause and stop](#ranges-speed-limits-pause-and-stop)
10. [Network rules, proxy and Boost](#network-rules-proxy-and-boost)
11. [Errors and what you see](#errors-and-what-you-see)
12. [Diagnostics without telemetry](#diagnostics-without-telemetry)
13. [Where the code goes](#where-the-code-goes)
14. [Acceptance rules](#acceptance-rules)
15. [Test plan for the owner](#test-plan-for-the-owner)
16. [Open questions](#open-questions)

## The problem

Some video hosts sit behind Cloudflare and answer Maglev's downloader with 403, while Maglev's browser gets 200 for the same playlist and the same segments. The request is not the difference: Maglev sends the same Referer, Origin and User-Agent the browser sent.

What the investigation for #733 found, on one such host:

- The master playlist, the media playlists and the video segments (MPEG-TS files named `.jpeg`) all come from one CDN host.
- Android's WebView gets 200 for all of them, over HTTP/2 and HTTP/3.
- Clients that are not browsers get 403 over HTTP/2 (curl, Node's `http2`), even with Chrome's full set of headers.
- Over HTTP/1.1, clients built on OpenSSL or LibreSSL get 200 with only Referer and User-Agent (`curl --http1.1`, Node's `https`, Python's `urllib`).
- Maglev's own HTTP/1.1 request (reqwest on rustls) gets 403.

So the host judges the connection, not the request. Before any header is read, the TLS handshake already says which kind of program is connecting: the ciphers it offers, their order, its extensions. Cloudflare documents that it tells TLS clients apart this way (its JA3 and JA4 fingerprints, [Cloudflare docs](https://developers.cloudflare.com/bots/additional-configurations/ja3-ja4-fingerprint/)), and its bot score matches requests against known fingerprints ([bot score](https://developers.cloudflare.com/bots/concepts/bot-score/)). A rustls handshake matches neither a browser nor the common TLS libraries, and others report Cloudflare refusing a rustls build of a program whose native-TLS build passes ([openai/codex#17860](https://github.com/openai/codex/issues/17860)). That last part is one report, not proof, which is why the test plan below checks each stack on the real host.

Maglev already reads this stream correctly: `hls.rs` skips `#EXT-X-TOKEN` and `strip_ts_prefix` handles segments with an image header in front. Only the connection is refused.

The HTTP/2 work (#935, branch `fix/downloader-http2`) asks a refusing host once more over the other HTTP version. It helps hosts that only want one of the two, but not this one: rustls sends the same handshake on both. This design sits on top of #935 and changes none of its files.

## Goals and non-goals

Goals:

- A stream or file found in Maglev's browser downloads when the browser itself could load it, on these hosts too.
- It just works. No setting, no switch, no prompt.
- Every other download behaves exactly as before. The relay is the last thing tried, only after Maglev's own request was refused on both HTTP versions.
- Rust keeps every transfer decision: which request, which range, parts, retries, redirects, which cookie goes where, speed limits, errors. Kotlin only carries bytes, because Android's network stacks live there ([three layers](../architecture.md#the-three-layers)).
- Bounded: at most one relay try per host per round, and a clear "The site refused this link" when that fails too.

Non-goals:

- **No CAPTCHA or challenge solving.** A host that shows the browser a challenge page ("Checking your browser", a Turnstile box) is not solved by Maglev. A challenge page that reaches the relay counts as refused.
- **Only what your browser session already loaded.** The relay is used only for hosts Maglev's browser requested for that page while you had it open. Not for pasted links, video-site reads, debrid or cloud share links in 1.7.
- **No site-specific code.** No host names, no per-site headers, no per-site rules.
- **No pretending to be Chrome.** Maglev does not forge a browser's handshake in Rust. It uses Android's own network stacks as they are.
- **No paid service, no outside server.** Nothing leaves the phone that the browser wouldn't send to the same host.
- **No Google Play Services.** Maglev ships on GitHub and F-Droid-like stores; nothing here may need GMS.
- **No telemetry.** Diagnostics go to the debug log you export yourself, nowhere else.

## Options compared

All four options put Kotlin between Rust and the site. They differ in which network stack Kotlin uses.

| | (a) OkHttp | (b) HttpEngine | (c) Embedded Cronet | (d) Fetch inside the browser tab |
|---|---|---|---|---|
| What the site sees | Android's TLS (Conscrypt on BoringSSL), the handshake most Android apps send. HTTP/1.1 only, set on purpose. | Chromium's network stack built into Android: the same TLS, HTTP/2 and HTTP/3 as WebView, which gets 200. | Chromium's stack, shipped inside the APK. | The browser itself: same handshake, same cookies, same everything. |
| Android versions | All (Maglev's minSdk is 24). | Android 14 and later, and Android 12 and 13 with the module update that adds "S Extensions 7". | All. | Only while the tab is open and alive. |
| APK size | 0 bytes: React Native already ships OkHttp 4.9.2 (`node_modules/react-native/gradle/libs.versions.toml`, `api(libs.okhttp3)` in `ReactAndroid/build.gradle.kts`). | 0 bytes: part of Android. | +3.3 MB arm64-v8a, +2.7 MB armeabi-v7a, +3.5 MB x86_64, about +9.5 MB universal (compressed; the `.so` files are 6.5, 4.2 and 7.2 MB unpacked). 1.6's universal APK is 114.5 MB against the 150 MB cap. | 0 bytes. |
| Proxy (Tor, Orbot) | Yes: SOCKS with the host name resolved by the proxy. | No proxy option before Android 17, and SOCKS support there is not documented. Skipped while a proxy is set. | Proxy settings exist; not checked here. | The browser's own. |
| Fit | Simple blocking API in Kotlin; custom DNS, socket factory, no cookie jar by default. | Asynchronous callbacks (more code); manual redirects; reports the protocol it used. | A prebuilt Google binary in the APK; F-Droid-like channels build from source, so they may refuse it. | JavaScript inside a page Maglev doesn't control; every byte crosses the page and JNI. |
| Main risk | Cloudflare may refuse Android's handshake too. The evidence (OpenSSL clients pass on HTTP/1.1) suggests a common library passes; it is not proven for Conscrypt. | Cloudflare may tell Chromium-in-Android from Chrome. Still the closest match to the browser that passes. | Size, a large native blob to keep patched, and a store problem. | Fragile: dies with the tab, throttled in the background, the page can see and change what it fetches. |

Sources: OkHttp 4.9.x source, [`OkHttpClient.kt`](https://github.com/square/okhttp/blob/parent-4.9.3/okhttp/src/main/kotlin/okhttp3/OkHttpClient.kt) (defaults: `followRedirects` on, `CookieJar.NO_COOKIES`, `protocols`, `dns`, `proxy`, `socketFactory`), [`RouteSelector.kt`](https://github.com/square/okhttp/blob/parent-4.9.3/okhttp/src/main/kotlin/okhttp3/internal/connection/RouteSelector.kt) (a SOCKS proxy gets `InetSocketAddress.createUnresolved`, so the proxy resolves the name), [`AndroidPlatform.kt`](https://github.com/square/okhttp/blob/parent-4.9.3/okhttp/src/main/kotlin/okhttp3/internal/platform/AndroidPlatform.kt) (Conscrypt socket adapter); React Native's [`libs.versions.toml`](https://github.com/facebook/react-native/blob/main/packages/react-native/gradle/libs.versions.toml) (`okhttp = "4.9.2"`). HttpEngine: [`HttpEngine`](https://developer.android.com/reference/android/net/http/HttpEngine) (added in API 34, also in S Extensions 7; `bindToNetwork`), [`HttpEngine.Builder`](https://developer.android.com/reference/android/net/http/HttpEngine.Builder) (`setEnableHttp2`, `setEnableQuic`, `setUserAgent`, `setStoragePath` "for HTTP Cache and Cookie Storage", `setProxyOptions` from API 37), [`UrlRequest.Callback`](https://developer.android.com/reference/android/net/http/UrlRequest.Callback) (a redirect is not followed until `followRedirect` is called), [`UrlResponseInfo`](https://developer.android.com/reference/android/net/http/UrlResponseInfo) (`getNegotiatedProtocol`), [`ProxyOptions`](https://developer.android.com/reference/android/net/http/ProxyOptions), [`SdkExtensions`](https://developer.android.com/reference/android/os/ext/SdkExtensions). Embedded Cronet: [Google Maven metadata](https://dl.google.com/android/maven2/org/chromium/net/cronet-embedded/maven-metadata.xml) (143.7445.0 is the newest real build; the "500.1.0" marked latest is a 790-byte stub), sizes read from the [143.7445.0 AAR](https://dl.google.com/android/maven2/org/chromium/net/cronet-embedded/143.7445.0/cronet-embedded-143.7445.0.aar). Play Services Cronet loads from Google Play services ([Cronet docs](https://developer.android.com/develop/connectivity/cronet/start)), so it is out. WebView messages: [`WebViewFeature.WEB_MESSAGE_ARRAY_BUFFER`](https://developer.android.com/reference/androidx/webkit/WebViewFeature) and [`WebMessageCompat`](https://developer.android.com/reference/androidx/webkit/WebMessageCompat) (androidx.webkit 1.8 and later).

Also rejected: forging Chrome's handshake from Rust with a BoringSSL build that copies a browser's fingerprint. It is an arms race with each Chrome release, adds a large native library, and is exactly the kind of site-beating hack the non-goals rule out.

## Recommendation

The try order, per host, per round of one download:

1. Rust, HTTP/1.1, as today.
2. Rust, the other HTTP version, once (#935).
3. Only for a host the browser loaded for this download: the relay.
   - HttpEngine first, with HTTP/2 and HTTP/3 on, when the phone has it (Android 14 and later, or Android 12 and 13 with S Extensions 7) and no proxy is set.
   - OkHttp over HTTP/1.1 only, when HttpEngine is missing or a proxy is set, and once as HttpEngine's fallback when HttpEngine is refused.
4. "The site refused this link" (`LINK_REFUSED`).

Whatever worked is remembered for that host for the rest of the round: the download's later requests to it go straight to the relay, with the stack that worked. A refusal through the relay is remembered too, and that host isn't asked again until you tap Retry.

Why this order:

- HttpEngine is the same Chromium stack WebView uses, so it is the closest match to the client the site already serves, at no size cost.
- OkHttp over HTTP/1.1 matches what passed in the investigation (a common TLS library on HTTP/1.1) and covers older phones and proxies, also at no size cost. HTTP/2 is off for it because non-browser HTTP/2 clients were refused.
- Embedded Cronet buys the Chromium stack on Android 7 to 11 for about 9.5 MB and a store problem. Not in 1.7.
- The fetch inside the tab is the most faithful copy of the browser, and the most fragile. Not in 1.7.

This keeps the order suggested in #733 and adds three things: the relay only serves hosts the browser loaded, the relay gets one fallback between its two stacks, and a set proxy skips HttpEngine.

**Decided by the owner for 1.7:** HttpEngine first where the phone has it; OkHttp below that and whenever a proxy is set; downloads from the browser only; when the relay is refused too, today's "The site refused this link" with Paste new link; no embedded Cronet; no fetch inside the tab. If OkHttp turns out to be refused on the real host, the relay still ships and helps the phones that have HttpEngine.

## The design

### Who does what

| Layer | Does |
|---|---|
| Rust | Decides when to use the relay, for which host and which request. Builds every request (ranges, validators, headers, the cookie for that host). Follows redirects itself, with its own rules. Applies speed limits, parts, retries and errors. Remembers what worked per host. |
| Kotlin | Holds the port on 127.0.0.1 and the secrets. Sends each request it is given through HttpEngine or OkHttp and copies the answer back, byte for byte. Makes no decision about the download. |
| TypeScript | Sends the hosts the browser loaded, and what the quality check learned, with the add from the browser. Shows the same error words as today. Nothing on screen says how a download was fetched. |

### How Rust asks for the relay

1. An add from Maglev's browser (the Found tray's file and stream adds, and the stream sheet's Start) carries `browserHosts`, host names only, at most 32: first the media hosts (the found item's own host and the hosts of every request the browser classed as a playlist, a segment or a video or audio file, in `FoundClassifier`), then the tab's other hosts until the list is full. Media hosts go first so that an ad-heavy page can't push the video's host off the end. Only the media hosts are saved with the download; the others live in memory.
2. A request to a host is refused on both HTTP versions (the same test as #935's `refused`: any 403, or a Cloudflare error page). If the host is not in `browserHosts`, the download ends on `LINK_REFUSED` as today. The first refusal switches the host for the whole download: every part and stream lane of it uses the same memory. The first request to a host that hasn't answered yet is sent alone, and the other lanes for that host wait for its answer, so a refusal isn't paid once per lane.
3. If it is, and Rust holds no grant for this download, the request waits and the download's snapshot says `relay.wanted: true`.
4. Kotlin's poll sees it, opens the port if it is closed, makes a secret for this download, and calls `nativeRelayGrant(id, {port, secret, hosts})`. Rust keeps the grant only if it still wants one. A grant never changes the download's state: a paused download stays paused.
5. Rust sends the request to the relay. Its answer is judged like any other answer.
6. If no grant comes within 10 seconds (or Kotlin says it couldn't open a port), the download ends on `LINK_REFUSED`.

A probe (the stream sheet's quality read, or the save sheet's size check) is one blocking call, so it can't wait for a poll. When a probe from the browser is refused on both versions for a browser host, Rust answers the Kotlin-only code `RELAY_WANTED`. Kotlin makes a grant for the probe, calls the same probe once more with it, and revokes the grant when the probe returns. The second call goes straight to the relay for that host and can't ask again, so a probe uses the relay at most once. A busy relay makes the second call wait inside the probe's own time limit, not the downloads' 60-second cap; if the limit runs out first, the probe answers `NETWORK` with `details.relay: "busy"` and the sheet shows the busy words below with Try again. A probe cut off by a proxy change (Kotlin cancelled its upstream request) is no refusal: Kotlin revokes the check's grant and calls the probe once more from the start, as a new round under the new proxy (direct first, then `RELAY_WANTED` and one second call if needed); that restart happens at most once per proxy change. Its answer names the hosts it reached through the relay (`relayHosts`), and the sheet's Start passes them into the add: the download starts those hosts on the relay and asks for a grant at once, without trying them directly again.

So a host that refuses Maglev costs at most about three refused requests per round: HTTP/1.1 and HTTP/2 in the quality check (or in the download, for an add with no check before it), and at most one more from a request that was already on its way.

**Redirects the browser never saw.** Android's WebView doesn't show a page's server redirects to `shouldInterceptRequest` (`MaglevBrowserView.kt` notes this for the main frame), so a host the video reaches only through a redirect is missing from `browserHosts`. Rust decides, Kotlin only carries. When a request through the relay answers with a redirect, the site itself sent Maglev there through the relay. Rust reads the `Location` with its usual redirect rules and decides: the new host joins the download's relay hosts for the round, and Rust sends the next request through the relay. Rust owns the cap: at most 8 such hosts per round, in memory only, never saved; a redirect past the cap is asked directly. Kotlin's target check admits a host outside the grant only when a redirect it carried for that grant named it in `Location`; it records those hosts and nothing else, keeps no count of its own, and never adds a host on its own judgement.

### How much the relay carries

- One pool serves every download and quality check: 16 workers (12 stream lanes plus the playlist and key requests) and a queue of 8.
- When both are full, the relay answers `503` with `Maglev-Relay: busy` at once. Rust waits a second or two and sends the request again. A busy answer is never a refusal and doesn't count as the round's relay try (`BusyIsRefusal.cfg` shows what goes wrong when it is).
- The waiting has an end: after 60 seconds of busy answers for one download, it stops on `NETWORK` with `details.relay: "busy"`. The app gives that case its own words instead of the connection error's ("Can't reach this site", "You're offline"), which would be untrue: "Too many downloads are going through Android's connection at once. Maglev tries again shortly." with Retry. Auto-retry takes it again later, so it never sits silent and never reads as refused.
- A download sends at most 4 requests through the relay at once (its parts or stream lanes for relayed hosts), so a few downloads share the pool without starving each other.
- A relayed host never uses Boost's extra mobile lanes.

### What crosses the port

Rust sends plain HTTP/1.1 to `127.0.0.1:<port>`, one request per connection:

```
GET /<secret>/fetch HTTP/1.1
Host: 127.0.0.1:<port>
Maglev-Target: https://cdn.example/path/seg-12.jpeg
Range: bytes=0-
Referer: …   Origin: …   User-Agent: …   Cookie: …   (exactly what Rust would send to that host)
Accept-Encoding: identity
Connection: close
```

Kotlin checks, in this order, and answers with Maglev's own status when one fails:

- the secret matches a live grant (compared in constant time), else 404;
- the method is GET or HEAD, else 405;
- the target is https, has no user name or password, and its host is in the grant's hosts (exact, lower case), else 403 with `Maglev-Relay: refused-target`;
- the proxy setting, read now, doesn't need a password, else 403 with `Maglev-Relay: refused-proxy`;
- a worker or a queue place is free, else 503 with `Maglev-Relay: busy`.

Rust reads Maglev's own answers before the site's: an answer carrying `Maglev-Relay: refused-target` or `refused-proxy` is the relay saying no, never the site refusing. It ends the relay for that host as unavailable (`details.relay: "unavailable"`), is not the round's relay try, and is never remembered as "the relay was refused". `Maglev-Relay: busy` is a wait, as above.

Then it sends the request upstream with the request headers on a short list (`Range`, `If-Range`, `Referer`, `Origin`, `User-Agent`, `Cookie`, `Accept`, `Accept-Language`, `Accept-Encoding`) and nothing else. It picks the stack for each request from the proxy setting as it is now. It never follows a redirect; Rust decides whether to follow it, as above. It answers with the site's status line, the response headers on a short list (`Content-Type`, `Content-Length`, `Content-Range`, `Accept-Ranges`, `ETag`, `Last-Modified`, `Content-Disposition`, `Location`, `Retry-After`, `Set-Cookie`, `Server`, `CF-Ray`), two of its own (`Maglev-Relay-Via: platform` or `okhttp`, `Maglev-Relay-Protocol: h1`, `h2` or `h3`), and the body as it arrives.

On Rust's side, the answer goes through the same code as a direct one: the refusal test, the range and validator checks, the redirect rules (a `Location` Rust takes through the relay is a host Kotlin's check admits, as above; past the cap of 8 it is asked directly, under the usual local-network rules), and the cookies a `Set-Cookie` carries. Rust reaches the relay with a client of its own: no proxy, HTTP/1.1, no redirects, and allowed to connect only to 127.0.0.1 on the granted port. The local-network rule is applied to the target host instead, before the request leaves Rust.

## Lifecycle, process death and the service

- **The port** is closed until the first grant, open while any grant is live, and closed when the last one is revoked, like `HandOver`'s `closeIfIdle`.
- **Revoking.** Kotlin's poll revokes a grant when its download isn't downloading (paused, error, needs a link, finished or removed). It calls `nativeRelayRevoke(id)` first: Rust forgets the port and secret under its lock (or keeps them, and says so, when the download is downloading again). Only then does Kotlin drop the secret and close the port if nothing else holds a grant. Rust forgets a port before it closes, so Rust never sends a request, with its cookies, to a port number that another app could take next (`RelayPortIsOurs` in the model; `CloseFirst.cfg` shows the other order failing).
- **Stop Maglev** stops the engine, closes the port and cancels every upstream request. The download stays paused, as today.
- **A proxy change** revokes every grant and forgets every route: see [Network rules, proxy and Boost](#network-rules-proxy-and-boost).
- **One port, many grants.** Every download and every quality check shares the one port. Revoking one grant closes the port only when no other grant is left (`CloseWhileShared.cfg` shows a quality check's revoke closing the port under a download that still holds it).
- **Process death.** The port, the secrets, the grants and what each host answered live in memory only and are never written to disk. A saved grant would name a port that, after a restart, may belong to another app (`SavedGrant.cfg`). On disk there is only `browser_hosts`, the media hosts' names; the tab's other hosts and the hosts a redirect added are memory only. After a restart a download starts over at step 1 for each host: one direct try, one relay try. A browser stream whose cookies lived in memory goes to "needs a link" exactly as it does today, and Update or Paste new link work as before.
- **The foreground service.** Nothing changes in when it runs. The relay only serves downloads that are downloading, and those already keep the service, its wake lock and its Wi-Fi lock. The relay's threads live in the same process and go with it. No new permission and no new service type.

## Cookies

- The relay keeps no cookie jar of its own. OkHttp's default is `CookieJar.NO_COOKIES`. HttpEngine gets no storage path, and one engine is made per grant and shut down when the grant is revoked. Its docs mention cookie storage without saying more, so it may send back a cookie the site set earlier in this same download; it never has the browser's cookies or another download's, and they go with the grant. The build PR checks on a phone, against a local test server, which `Cookie` headers HttpEngine sends.
- Kotlin never reads the browser's cookie store for the relay.
- Rust picks the cookie for each request exactly as it does for a direct one (`pick_cookie` in `stream/fetch.rs`): a cookie goes only to the host it belongs to.
- `Set-Cookie` from the site goes back to Rust, which treats it as it treats one on a direct answer.

## Loopback security

The pattern is `HandOver.kt`'s, which already serves files to the engine on this phone's loopback.

- **127.0.0.1 only**, on a port Android picks (`ServerSocket(0, backlog, InetAddress.getByName("127.0.0.1"))`). Never `0.0.0.0` or `::`, so nothing on the Wi-Fi or mobile network can reach it.
- **A secret per download**: 128 random bits from `SecureRandom`, in the path as `HandOver` does with its token, compared in constant time, never logged. A request without a live secret gets 404 and the connection closes.
- **Scoped**: a grant names its hosts, and the relay refuses any other target, any http target and any method but GET and HEAD.
- **Bounded**: the shared pool above, the request head read with one 5-second deadline and at most 16 KiB. A connection is cut when no byte has moved for 60 seconds. Unlike `HandOver`, there is no 15-minute cap: one part of a large file can take longer.
- **Other apps on the phone** can connect to the port but get nothing without the secret. They can't listen on it while Maglev holds it, and Rust forgets the port before Maglev lets it go.
- **No way into the local network**: Rust applies its local-network rules to the target before it asks the relay. OkHttp gets a `Dns` that drops local addresses, the same rule as `keep_resolved` in `http_dl/rules.rs`. HttpEngine has no DNS hook, so a name that changes to a local address between the two lookups is not caught there; the host is one the browser itself just loaded, which the browser doesn't check either (the open question at the end).

## Ranges, speed limits, pause and stop

- **Ranges and resume.** Rust sends `Range` and `If-Range`; the relay passes them on and returns the site's 206 and `Content-Range` as they came. Every check Rust makes on a resume (validators, the slice comparison, `FILE_CHANGED`) works unchanged. Every relayed request carries `Accept-Encoding: identity`, so no stack unpacks a compressed body behind Rust's back and byte offsets stay true. An answer that still carries `Content-Encoding` is not passed on: the relay answers 502 with `Maglev-Relay: encoded`, which Rust counts as the relay refusing. The build PR checks HttpEngine's behaviour here on a phone.
- **Speed limits.** Rust's limits apply to what it reads from the socket. Kotlin reads the next 64 KiB from the site only after the last block was written to the socket, so the site slows to Rust's pace through ordinary TCP flow control. There is no second limiter.
- **Pause.** Rust drops its connections to the relay at once. Kotlin watches each loopback socket while it waits on the site, so it sees the close straight away and cancels the upstream request then, not after the 60-second idle cut. The next poll revokes the grant. A grant that arrives after you paused is kept, but it never starts the download (`GrantStarts.cfg` shows the bug this rule prevents).
- **Resume.** The download asks for a grant again the first time it needs the relay; that costs one poll, about a second.
- **Stop Maglev.** The engine stops, the port closes, upstream requests are cancelled.

## Network rules, proxy and Boost

- **Wi-Fi only, VPN only and the other rules** pause Rust's download, so the relay has nothing to do. Relayed requests use the phone's default network like Rust's do, and go through a VPN the same way.
- **Proxy** (SOCKS5, Tor or Orbot). HttpEngine is never used while a proxy is set: it has no proxy option before Android 17. OkHttp goes through the same proxy, and the proxy resolves the host name, as Rust's `socks5h` does.
- **A proxy turned on, off or changed mid-download.** A route remembered before the change could keep sending a host through HttpEngine, outside Tor, and a request HttpEngine is already carrying would go on outside it too. Today a setting reaches Rust by two Kotlin paths: a live change goes `MaglevNativeBridge.applySettings` → the module's `applyConfig` (`MaglevEngineModule.kt`) → `NativeCore.nativeApplyConfig` directly, and a second `init` from JS goes through `EngineHost.initLocked`. The build routes both through one `EngineHost.applyConfig(configJson)`, under one lock, and nothing else calls `nativeApplyConfig`. There, a change of the proxy setting (`proxy_url`, which `restart_required` in `config.rs` already treats as a change that needs a restart) goes in three steps:
  1. Kotlin, under its relay lock, cancels every upstream request it is carrying (HttpEngine and OkHttp) and answers every new relay request `503 busy` until step 3. It waits for each cancelled HttpEngine request's `onCanceled` or `onFailed` (at most 2 seconds; one still running then is logged, and its engine is shut down) before it goes on, so no request is still on the wire when Rust gets the new setting.
  2. Rust applies the setting under its lock: it drops every connection to the relay, as a pause does, and forgets every grant and every route. A request cut off this way is not a refusal and not the round's try.
  3. Kotlin calls `nativeRelayRevokeAll` (Rust forgets again, including a grant it took in between), cancels anything still running, calls `shutdown()` on each revoked grant's HttpEngine, stops answering busy, and only then may close the port.

  Step 3 runs in a `finally`: if `nativeApplyConfig` fails or throws, Kotlin still revokes every grant and stops holding, so a failed apply never leaves the relay answering busy forever. Revoking a single grant (the poll's `nativeRelayRevoke`) shuts down that grant's HttpEngine the same way.

  Kotlin also reads the proxy setting on every request it relays, so no remembered stack outlives the change (`StackKept.cfg` shows that bug, and `UpstreamKept.cfg` the request left running).
- **A proxy with a user name and password.** OkHttp can't send SOCKS credentials per client (Java takes them only from a process-wide `Authenticator`). With such a proxy the relay refuses every request (`403`, `Maglev-Relay: refused-proxy`) and Rust treats the relay as unavailable. Nothing leaves outside the proxy.
- **Boost.** A relayed host never uses Boost's extra mobile lanes; it uses the default network only.

## Errors and what you see

No new error code reaches the app. `LINK_REFUSED` keeps its code, its words and its buttons. What changes is when it appears: for a host the browser loaded, only after the relay was tried or couldn't start. The download's `error.details.relay` says which, for the debug log only: `refused` (the relay asked and the site refused), `unavailable` (no port, or no grant in 10 seconds), `not_from_browser` (the browser never loaded this host for this download). Automatic retry still never retries `LINK_REFUSED`, and the video-site refresh still starts on it as before.

`RELAY_WANTED` is Kotlin's: Rust returns it from a probe, Kotlin answers it, and it never reaches TypeScript.

| What happens | What you see |
|---|---|
| A stream in the browser on a host that refuses Maglev but not Android's stack | The stream sheet shows the qualities as on any site. The download runs like any other. Nothing on screen says how it was fetched; the debug log does. |
| The relay is refused too, or it is unavailable (no port, a proxy with a password) | "The site refused this download. Play the video for a moment, then try again, or paste a fresh link." in the browser sheet, and "Site refused · Paste new link" on the card, as today. |
| The same link pasted in Add a link | Unchanged: the relay is for the browser only. |
| A normal site | Nothing changes. The relay is never asked. |

No new notification. The summary notice counts a relayed download like any other, and the Needs-you notice for a refused link is unchanged.

## Diagnostics without telemetry

Everything below goes to Maglev's log, which you export yourself (Settings → About → Export debug log). Rust's lines reach logcat through `android_log.rs`, and `DebugLogRedactor` runs over the export as it does today. Nothing is sent anywhere. No line holds a path, a query, a header value, a cookie, a cookie name or a secret.

**A stream probe refused (wanted for #733 now, small enough to ship before the relay).** When a stream probe gets a refusal (403, or a Cloudflare 400 or 503 page), Rust logs one line:

```
probe refused status=403 proto=h1 via=direct host=cdn.example server=cloudflare cf_ray=yes referer=yes origin=yes user_agent=yes cookie=no
```

- `proto`: `h1`, `h2` or `h3`, the protocol of that answer. `via`: `direct`, `platform` (HttpEngine) or `okhttp`.
- `referer`, `origin`, `user_agent`, `cookie`: `yes` or `no`, whether the request carried that header. Never its value.
- `server`: the `Server` header, lower case, at most 32 characters, or `none`. `cf_ray`: `yes` or `no`, never its value.
- `host`: the host name only.

One line per answer, so a probe refused on HTTP/1.1 and HTTP/2 logs two lines.

**The relay** logs `relay wanted host=… why=refused_both`, `relay granted` (no port, no secret), `relay answered host=… via=platform proto=h2 status=206`, `relay refused host=… via=okhttp status=403`, `relay unavailable why=no_port|timeout|proxy_password`, `relay busy`, `relay busy_gave_up`, `relay redirect_host host=…`, `relay not_from_browser host=…` and `relay revoked why=paused|done|proxy`. The debug log's header gets one line: which stacks this phone has ("HttpEngine and OkHttp" or "OkHttp only") and whether a proxy is set.

## Where the code goes

Planned files. The build PR adds each to the model's `code-paths.txt`.

| File | What |
|---|---|
| `native/maglev-core/src/http_dl/relay.rs` (new) | The per-download route memory, the wait for a grant, the loopback client, `browser_hosts`. Wraps #935's `client::Client`. |
| `native/maglev-core/src/http_dl/driver.rs`, `http_dl/stream/fetch.rs` | Pass requests through `relay.rs`; `error.details.relay`; the probe's `RELAY_WANTED`; the probe refusal log line. |
| `native/maglev-core/src/jni.rs` | `nativeRelayGrant`, `nativeRelayRevoke`, `nativeRelayRevokeAll`. |
| `modules/maglev-engine/android/src/main/java/com/maglev/engine/relay/NetworkRelay.kt` (new) | The port, the secrets, HttpEngine and OkHttp, the copy loop. |
| `modules/maglev-engine/android/src/main/java/com/maglev/engine/EngineHost.kt` | Grants and revokes from the poll; the probe's second call and its restart after a proxy change; the one locked `applyConfig` with the proxy-change steps. |
| `modules/maglev-engine/android/src/main/java/com/maglev/engine/MaglevEngineModule.kt` | Its `applyConfig` calls `EngineHost.applyConfig` instead of `NativeCore.nativeApplyConfig`. |
| `utils/downloadCopy.ts` | The busy stop's own words for `NETWORK` with `details.relay: "busy"`. |
| `modules/maglev-engine/android/src/main/java/com/maglev/engine/DebugLog.kt` | The header line. |
| `modules/maglev-engine/android/build.gradle` | `implementation "com.squareup.okhttp3:okhttp:4.9.2"`, the version React Native already ships, so Gradle keeps one copy. |
| `components/browser/FoundDownload.tsx`, `components/browser/StreamSheet.tsx` | `browserHosts` on the add and the probe. |
| `modules/maglev-engine/android/src/main/java/com/maglev/engine/browser/MaglevBrowserView.kt`, `browser/FoundClassifier.kt` | The tab's loaded hosts, media hosts first. |
| `native/maglev-core/src/config.rs` | A proxy change drops every relay connection and forgets every grant and route. |

Checks extend the existing ones: `cargo test` in `http_dl` (the route memory, the refusal test through the relay, the bounds), `scripts/test-link-refused.js` (the copy is unchanged, `RELAY_WANTED` never reaches TS), and the JVM unit tests next to `HandOver` for the relay's request checks. No new test scripts.

## Acceptance rules

- The relay is asked only for hosts the browser loaded for this download, or that a relayed answer redirected to (`OnlyBrowserHosts`).
- At most one relay try per host per round, and a host that worked through the relay keeps using it until the round ends (`OneRelayTryPerHost`).
- Rust sends a relay request only to a port this run of Maglev holds open (`RelayPortIsOurs`). The port is open only while a grant is live (`PortOnlyWhileGranted`).
- A download you paused never runs until you resume it, whatever the relay does (`PausedStaysPaused`).
- "The site refused this link" for a host the browser loaded comes only after the relay was tried or couldn't start (`RelayTriedFirst`), and a busy relay is never taken for a refusal (`RefusedOnlyBySite`).
- HttpEngine never sends a request while a proxy is set, no request it carries goes on after a proxy is turned on, and a proxy change forgets every grant and route (`NoPlatformWithProxy`).
- At most about three refused requests per host per round; the quality check's result goes into the add.
- At most 4 relayed requests at once per download; a full pool answers busy, never refused.
- The port listens on 127.0.0.1 only. Every request needs this download's secret. No secret, path, query or header value is logged.
- The relay never reads the browser's cookies, and keeps none beyond the grant it serves.
- Every other download sends exactly the requests it sent before.
- The APK grows by no more than the relay's own code.

## Test plan for the owner

Agents will not open the site. These steps are for the owner, on the PR's APK (`com.maglev.pr`), with Copy debug log after each numbered group. "The site" is the host from #733.

On a phone with Android 14 or later:

1. Open the site's video page in Maglev's browser and play the video for a few seconds. Open Found and tap the stream. The sheet shows qualities. (On `dev` it says the site refused.) The log shows two `probe refused … via=direct` lines (`proto=h1`, `proto=h2`), then `relay answered … via=platform`.
2. Pick a quality and tap Start. The download completes and plays in Maglev and in another player. The log shows no new `probe refused` lines for the download: the quality check's result went into the add.
3. Start another one. At about 30 %, pause it, wait 30 seconds, resume it. It goes on from where it was, not from 0. The log shows `relay revoked`, then `relay granted` again.
4. Set a download speed limit of 500 KB/s and start a third one. The speed stays near 500 KB/s.
5. During a download, go home and run `adb shell am kill com.maglev.pr`. Open Maglev. The download either goes on through the relay or waits for a new link; Update or Paste new link brings it back.
6. During a download, tap Stop Maglev in the notification. The download stays paused. Resume works.
7. During a download, turn on airplane mode for 20 seconds, then off. It retries like any network drop.
8. While a relayed download runs, run `adb shell ss -ltn` (or `netstat -ltn`). The relay's port shows as `127.0.0.1:<port>` only. A few seconds after the last relayed download finishes, it is gone.
9. Open any stream that worked in 1.6. Its log has no `relay` lines.
10. Paste the site's playlist link into Add a link. It still says the site refused, and the log says `relay not_from_browser`.
11. Start three downloads from the site at once. All three move; none ends on "refused". If the log shows `relay busy`, the downloads waited and went on.
12. During a relayed download, turn a proxy on in Settings → Network (Orbot running). The log shows the requests in flight cancelled, then `relay revoked why=proxy` for every download, and later requests show `via=okhttp`, never `via=platform`.

On a phone or emulator with Android 13 or earlier without the S Extensions 7 update (or with HttpEngine turned off in a debug build):

13. Repeat 1 and 2. The log shows `via=okhttp proto=h1`. If it shows `relay refused … via=okhttp` instead, OkHttp doesn't pass this host; the relay still ships for phones with HttpEngine.

With a proxy set (Settings → Network, Orbot running):

14. Repeat 1 and 2. The log shows `via=okhttp` and never `via=platform`.

What each step proves: 1 and 2 the fix and the hand-over from the quality check; 3 to 7 the model's pause, stop and process-death rules on a real phone; 8 the loopback rule; 9 and 10 that nothing else changed; 11 the shared pool; 12 and 14 the proxy rules; 13 the fallback stack.

Before any of this is built, the deciding test is the debug-only "Test this download's connection" action in PR builds: it sends one request for a found item with Maglev's downloader (HTTP/1.1 and HTTP/2), OkHttp and HttpEngine, and shows each answer.

## Open questions

Decided by the owner: HttpEngine first on Android 14 and later; OkHttp below that and with a proxy; downloads from the browser only (no pasted links); no line on screen about how a download was fetched; relayed hosts never use Boost lanes; no embedded Cronet even if OkHttp is refused on the real host; only the media hosts are saved with a download.

Still open:

1. **HttpEngine and local addresses.** HttpEngine can't recheck where a name resolves. Is "only hosts the browser just loaded" enough, or should HttpEngine be skipped whenever Rust's own lookup saw a local address for that name?

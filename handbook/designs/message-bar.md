# Message bar and notifications

Status: decided, being built on `feature/transfers-message-bar`. The owner picked direction B from the notice mockups, with A's one line for the few things that are not a download, and Opus decided the details below.

## The problem

One event could show up three times: a box above the Transfers list, a toast, and a phone notification. Up to six boxes stacked above the list (adding progress, two "Added" results, low space, a rule holding work, Boost, the clipboard offer) and pushed the transfers below the fold. In the shade, every "Added …" result stayed until swiped, next to one notice per download, on channels that could not be muted apart.

## What shows where

| Thing | Transfers screen | Phone, Transfers on screen | Phone, Maglev not showing Transfers |
|---|---|---|---|
| Links or videos being added | A message bar item per batch or playlist with **Stop adding**, **Undo** while the batch can be undone, and **Show details**; the bar's rail | Nothing | The quiet "Adding 3 of 8…" notice on Downloading, with Stop adding |
| A batch or playlist where everything went in | One toast ("Added all 8 links."), with **Undo** while the batch can be undone; the train docks on the bar | Nothing | "Added all 8 links." on Finished, silent, gone after 10 s, one shared id |
| Some links or videos couldn't be added | A row with the reason, **Show details** (or **Try with my account**) and **Remove** | Needs you, with **Show details**, until handled | Needs you, with **Show details**, until handled |
| A shared video that couldn't be added | A row with the reason, its one fix and **Remove** | Needs you, with the fix as its button | Needs you, with the fix as its button |
| A shared video still being read | A row with an indeterminate bar and **Cancel** | Nothing | Nothing new |
| Downloads running | Rows | Downloading (the foreground service's notice, always) | Downloading: one notice for everything |
| Downloads finished | Rows turn Done | Nothing | "N saved", one sound per batch |
| Storage full, SD card removed | Message bar item, and the held rows say why | Needs you, cleared when fixed | Needs you, cleared when fixed |
| A rule or the schedule holds work | Message bar item | Nothing | Nothing (the settings explain it) |
| Boost | Message bar item | Nothing | The Downloading notice's sub text and Stop boost |
| A copied magnet or link | Message bar item with **Download** and **Not now** | Nothing | Nothing |
| A torrent stopped with an error | The row | Nothing (Maglev is in front) | Needs you |
| Copy into the folder failed, a debrid job stopped | The row | Needs you | Needs you |
| Paused after 6 hours, couldn't continue after a restart | — | Cleared when Maglev opens | Needs you, cleared when Maglev opens |
| Scheduled downloads ready, new feed matches | — | Kept | Needs you, cleared when the work starts (feed matches: once every match is added; one kept for retry keeps its notice) |
| A file opening from the empty Transfers screen failed | A toast | — | — |

"Transfers on screen" means Maglev's activity is in front, the Transfers tab is focused, the **All** filter is on, there is no name filter and the list is scrolled no more than 48 dp from its top. Under another filter, a name filter or a scrolled list the rows and the toast may be out of sight, so it does not count. The screen tells Kotlin with `setTransfersOnScreen` (see [engine-boundary.md](../engine-boundary.md)); Kotlin also checks that its process is in front, so a flag left on by a crash never hides a notice.

Only confirmations are skipped while Transfers is on screen: the adding progress, "Added …" and "N saved". A skipped one is never posted later, since the bar, the toast and the rows already said it. "N saved" is skipped only when nothing in the batch stopped or paused: those counts are posted, since the rows don't sum them up. A batch that went in whole between two of the screen's reads was never seen adding, so the screen gives it the "Added …" toast anyway (with no train). Everything on Needs you is always posted, on screen or not, because a row can be filtered out or scrolled away; storage full and a removed SD card stop every download, so they always reach the person.

## Rows for work that is a transfer-to-be

`components/transfers/WorkRows.tsx` draws one row per playlist queue or link batch that ended with something to fix, and per shared video job that has something to show (from `videoWorkList`, polled every 4 s while Transfers is focused, and every second while a batch or playlist is adding or being undone; `components/transfers/useVideoWork.ts`). They sit at the top of the list, above the transfers, and follow the filter pills:

| Filter | Rows shown |
|---|---|
| All | every row |
| Downloading | shared videos still being read or added |
| Errors | rows that ended with something to fix |
| Seeding, Paused, Done | none (a finished batch is a toast, not a row) |

Only the newest ended batch and the newest ended playlist keep a row, so results never stack, and a row already shown in an earlier app run is cleared on the next one. A row is never cleared while its Needs you notice is still in the shade (its Show details opens that queue), and one that ended before anyone saw it keeps its row.

The name filter matches a row's title. A row has the transfer card's shape (surface, hairline, `radius.lg`), a name, one status line, a bar and at most three buttons.

| Row | Line | Bar | Buttons |
|---|---|---|---|
| Ended with problems | "Added 5 of 6. 1 couldn't be added." in warning, reasons under it | — | Try with my account (when it applies) or Show details, Remove, Undo while the window is open |
| Shared video being read or added | "Reading the page" | Indeterminate | Cancel |
| Shared video failed | The reason in danger | — | Its fix (Open in browser, Try again, Free up space…) and Remove |

Remove is `videoWorkDismiss`, which also clears the queue's or job's notification. A tap on a queue row opens its details (Choose videos).

A queue that ended with everything in never becomes a row: it gives one toast, then its record is forgotten after the Undo window, the same wait as before. The toast is raised once per queue per app run (a module-level set of ids), so tab switches and polls never repeat it, and only when Transfers saw it adding or its Undo is still open: one that ended out of sight with nothing to undo was already told by its notification. An undone batch is forgotten with no "Added" toast. Undo, from the bar, a row or the "Added" toast, always ends with a toast: "Removed the links you added.", or "Couldn't remove the links you added. Try again." with **Try again** when the call failed, since the downloads then keep running; that toast stays at least 5 s. Once the batch's window has ended (or the list can't be undone) the request is not retried: "Undo has ended. The links you added stay.", with no Try again. The "Added" toast offers Undo for exactly what is left of the window, and none when less than a second is left.

While a kept notice runs (the swipe's Undo), every other notice waits in line instead of replacing it, and none is dropped: errors show first, a notice with a deadline (`expiresAt`, the "Added" toast's Undo) keeps only what is left of it or shows without its action once it has passed, and another kept or removal notice going at once leaves the line as it is. An error a swipe's notice pushes off the screen goes back in line for the rest of its time.

The "Queued 8 links." toast on Add multiple is gone: the bar's adding item appears instead. A batch or playlist still adding has no row: the owner wants one container for it, and the bar already says it, so its buttons live on the bar's item (below).

## The message bar

`components/transfers/MessageBar.tsx` is one bar above the list for things that are not one download. It is drawn only while at least one item holds that a swipe hasn't hidden, or while the train plays.

Items, in order (the order is also who leads):

1. **Storage** — low space or storage full (`lowSpace.ts` and the `storage_full` block), with Free up space. A free space read that fails works on with the last good reading (the warning is still worked out again from it and the downloads now, so one that finished clears it); that reading is dropped after 3 failed reads in a row or once it is a minute old.
2. **Adding** — one per batch or playlist that is adding. Line "Adding 3 of 8 links" ("videos" for a playlist; "Adding 1 link" when there is one), with "Waiting for Wi-Fi" or "Waiting for the list before it" under it when that holds. Buttons: **Stop adding**, **Stop using my account** when the playlist uses one, **Undo** while the batch can be undone, **Show details**. A swipe never hides it: it has no row, so these are its only controls while it runs. After Undo it reads "Removing the links you added" with no buttons until that ends. Their progress together drives the rail. The count is what the last poll read: it moves once per poll, with no counting up in between, in tabular figures so the line never shifts.
3. **Held by** — each rule or schedule block (`utils/blocks/reasons.ts`), with its setting button. No internet and Wi-Fi only are one item (`mergeNetworkBlocks`, one key `block:network`): with no network at all it says "No internet connection", with a network and the Wi-Fi only rule holding it says "Waiting for Wi-Fi".
4. **Copied link** — the clipboard offer, with Download and Not now. It is an offer with a button and Boost only reports, so it comes before Boost.
5. **Boost** — `boostStripModel`, with Stop boost, Change limit or Open settings.

The folded bar is one line and names one item, the lead: its icon, its short words (ellipsized), then a muted "+2" when more items hold, then a chevron that says it opens. While a copied link leads, its **Download** button sits before the chevron, so adding it is one tap with the bar folded (the icon alone when the screen is too narrow for the font size, so the words still fit); it opens what Download in the open bar opens. The colour and the icon follow the lead only (`danger` text for storage). Items are never joined into one "A · B" line. The whole bar is the button, apart from that Download (44 dp tall at least); a screen reader hears "Message bar, 3 items. Low space. Shows details." and gets an action to dismiss the lead while a swipe can hide it. A live region, read by the screen reader only, holds the lead's title with no running counts in it ("Adding 8 links", not "Adding 3 of 8 links"; Boost always says "Boost"), so it speaks only when the lead changes or the bar comes back: polite, and assertive only when storage full or low space appears (it leads at once, also over the arrival's line while the train plays).

Tap opens it in place: the items fade in together, each with its title, one line and its buttons. Tap the header again to fold it. An open bar stays open through a hide shorter than the linger; it folds once it has really been gone 3 s (`OPEN_FORGET_MS`) or when Transfers loses focus.

### Settling

The bar reads its items through a settle layer (`settleItems` in `messageBarModel.ts`, keyed by item key), so a thing that flips for a moment never makes it jump. Each kind waits before it shows and stays after it goes:

| Kind | Waits before it shows | Stays after it goes |
|---|---|---|
| Storage full, low space | 0 | 3 s |
| Links being added | 0 | 0 (the arrival's line stands in for a batch that ended) |
| Copied link | 0 | 0 |
| A network or rule hold (no internet, internet, VPN, Wi-Fi only, charger, battery, schedule, seeding) | 2 s | 3 s |
| Boost | 2 s | 5 s |

A thing that goes before its wait ends never shows; one that comes back while it stays never left. The times live in one table, `SETTLE`.

The lead is the first item in the order above, but a new first item takes over only once it has held 1 s (`LEAD_HOLD_MS`), so two things trading places never make the line flicker. Storage takes over at once, and so does anything when the lead itself has gone.

### Dismissing

One swipe hides one message, left or right. Folded, the bar's swipe takes the lead: past a third of its width the card flies off, comes back in place at once, and the next message's words fade in as the new lead, with "+N" one lower; with nothing left the bar folds away. Open, each message's row swipes on its own the same way and the rows below it glide up into its place (a layout transition in `motion.duration.base`, none with Remove animations); a vertical drag fails the swipe and scrolls the open list. Short of a third the card or row goes back. While the train plays, the folded bar's swipe takes the arrival's line ("All 8 links added"): the train ends there and the bar shows what else holds, or folds. That swipe has no Undo of its own: the batch's "Added all 8 links." toast already says it, and its Undo (of the batch) keeps its place.

Each swipe gives a toast, "Message hidden.", with Undo for 5 s (`UNDO_BASE_MS`) that brings back only that message. No other notice replaces it in that time: one raised meanwhile (a batch ending right after the swipe) waits until it ends (`keep` in `showNotice`); the next swipe's toast takes its place, and its Undo is for that next message. A notice with an action that the toast replaces (the batch's "Added all 8 links." with its Undo) comes back after it with what is left of its time. The folded swipe goes by the words on screen, and can't start while the line cross-fades to a new lead. The key is read when the finger lifts, so a lead that took over during the fly-off is never the one hidden (and its words show at once); if the swipe hid nothing for good (something reviving came at that moment), the card goes back. A swipe that hides nothing new gives no toast, so Undo never does nothing. Whatever was hidden before, or came and went since, stays as it is now. A danger item (storage full, low space) and links being added are never hidden by a swipe: the first stops every download, the second holds the only Stop adding. When one of them leads, the folded bar can't be swiped; open it to swipe the others.

The Transfers menu (⋮) shows **Show hidden messages (N)** while N messages on the bar are hidden; it brings every one back. A screen reader gets "Hide this message" on each open message's words, after which its focus goes to the bar's head, and "Hide the message on the bar" on the folded bar, which hides the lead; while the train plays it is "Hide "All 8 links added"", which ends the arrival.

Dismissing remembers the keys of every item the bar held at the swipe, the ones a swipe leaves (storage, links being added) too. Only news brings back what it hid: storage running out, a new batch or a new copied link, whose key was not held at the swipe. Then the bar shows everything it holds, so the set empties: what you see is on the bar again until it leaves or you swipe again (a copied link shown again beside a new batch stays when that batch ends). A network or rule hold or Boost that comes after the swipe shows on its own, and what you hid stays hidden: they follow the phone's state, so they are not news. An item that has been gone from the bar for 10 s (`ABSENCE_GRACE_MS`) is forgotten from that set, so the same thing coming back later counts as new; one back sooner (a failed read, Boost idle between two files) is the same thing and stays hidden. A failed queue read keeps the last good lists instead of emptying them. Keys:

| Item | Key |
|---|---|
| Adding | `adding:` + the queue's id (a new batch is new) |
| Storage | `storage` |
| Held by | `block:` + the block's tag; no internet and Wi-Fi only share `block:network` |
| Boost | `boost` (one key for every Boost state, so a flip between boosting and waiting does not bring back what a swipe hid) |
| Copied link | `clip:` + the link |

The set lives in memory for the app run (module state), so switching tabs does not bring a dismissed bar back.

### The rail and the train

A 2 dp rail runs along the bar's bottom edge while something is being added, filled in `download` with the adding progress.

When a batch or playlist that the bar was showing as adding ends with everything in, the bar plays the arrival (about 1.6 s): the line becomes "All 8 links added" in `accentText` with a check, the rail fills with the accent, a small pixel maglev train (the brand's body, window band, nose, speed lines and rails from `components/brand/markPaths.ts`, drawn as 1 dp pixels, 19 dp tall) rides on the rail in the free lane right of the line's text: it comes in at the lane's left edge, clipped by a straight edge (not the card's round corner), glides right once and stops just left of the chevron, with no overshoot. The check, the words and the chevron are never covered; a lane too short for the train shows none. The adding item goes at once (an open bar never keeps "Adding 23 of 24" under the train); when the train ends, if nothing else holds, the bar folds away. A new batch that starts during the train shows on the bar as usual. The toast "Added all 8 links." comes at the same time. A batch that ended with problems has no train: its row stays.

The arrival plays only while the bar is on screen and not dismissed, only on Transfers in front, and only when no other batch or playlist is still adding: "All 8 links added" and a full rail would stand over the other one's count. The toast still says it.

## Motion

Every move is one ease-out timing from the theme's tokens: no springs, no bounce, no slides and no stagger (DESIGN.md's rules hold here as everywhere).
| What | How |
|---|---|
| Show | Height from 0 to the content in 220 ms; the words fade in over 150 ms. The card fills the animated height, so its edge and the list move together, with no blank strip between them |
| Hide | The words fade out in 120 ms, then the height goes to 0 in 220 ms. The arrival ending and the last open message swiped away hide this way too |
| A new lead | Cross-fade in place: out 120 ms, in 150 ms. The height doesn't change and nothing slides |
| "+N" | Changes with no animation |
| Open, fold | Open: the height grows in 220 ms and the items fade in together over 150 ms, landing with it; the card clips them while it grows. Fold: the items fade out in 120 ms, then the height goes to the folded line in 220 ms, and only then do they leave. The chevron turns in 180 ms |
| Open bar | A new set moves the height once, to the size it settles at. Its height changes only when its set of items changes, never for words changing inside an item (Boost's live speed, a count). Words that wrap onto a new line would be cut off, so then it grows |
| Swipe | Follows the finger (Reanimated, gesture handler pan) and fades to 30% at full width, with no tilt. Folded, the card moves; open, the one row. Off on the folded bar when its lead can't be hidden, and on rows that can't be |
| Fly off | 220 ms ease-out to 1.3 × width. Folded: the card is back in place at once and the next lead fades in (150 ms), or the hide above when nothing is left. Open: the row leaves and the height follows the new set (220 ms) |
| Go back | 220 ms ease-out to 0 |
| Rail | Fades in or out in 150 ms; its width moves in 220 ms, at most once per poll |
| Train | The arrival lasts 1.6 s. One plain 760 ms ease-out glide to the dock, where it stops; moves land on whole device pixels. The 760 ms is past `motion.duration.max` on purpose and says `// design-exception:` |

With Android's **Remove animations** on (`useReduceMotion`, which also counts an animator duration scale of 0) none of it runs: the bar, a new lead, opening and folding all jump; a swipe past the third hides the message at once; the arrival still shows, standing still: the line with its check and the full rail, with no train, for the same 1.6 s, then the bar folds. The swipe itself still follows the finger, because that is direct manipulation, not animation.

## Notifications

### Channels

| Channel id (unchanged) | New name | Importance | What goes there |
|---|---|---|---|
| `transfers` | Downloading | Low (silent) | The foreground service's one notice, One per download's notices when chosen, adding progress |
| `maglev_reminders` | Needs you | Default | Every notice that needs the person to act, with the fix as its button |
| `completed` | Finished | Default | "N saved" (one sound per batch), the quiet notes about a finished file, the silent "Added …" |
| `maglev_updates` | Updates | Unchanged | Unchanged |
| `maglev_watches` | Watches | Unchanged | Unchanged |

Migration: Android keeps a channel's sound, importance and block per id and lets an app change only its name and description, so the three channels keep their ids and get new names. Nobody's mute choice is lost, and nothing is re-created. Two choices change meaning, and that is on purpose:

- **Problems** (`maglev_problems`) folds into Needs you. On the first start after the update Maglev reads its importance once, then deletes the channel. A block on it is not carried over: nothing would be left to undo it, and the share card would keep opening for good. If the person had blocked it, Transfers says once "Videos and links that couldn't be added now show in your Needs you notifications." with **Open settings**, which opens Needs you. Settings → Video sites → **Turn on notifications** opens Maglev's own notification page while its notifications are off as a whole, and Needs you otherwise; coming back re-reads both, so the caption and the share card follow at once.
- Error notices (a torrent stopped, a copy failed, a debrid job stopped, paused after 6 hours) move from Completed to Needs you, so muting Finished silences finishes and nothing that needs you.

### Downloading stays one notice

The service's notice is the one for all running work, as today. **One per download** stays as a choice in Settings → Notifications (off by default): it is a saved setting people picked, and dropping it would remove a choice the code still honours. The adding progress stays a quiet notice of its own on the same channel, posted only while Transfers is not on screen. Folding it into the service's notice needs the notice model to read queue state; that is left for later.

### Ids

Fixed ids stay where they are (4100–4109, 4201–4203 for Updates, 4998, 4999). Every hashed id gets its own band of 0x10000 above them, so no two kinds can collide:

| Band | Kind |
|---|---|
| `0x0100_0000` + hash | Debrid job stopped (unchanged) |
| `0x0200_0000` + hash | One per download's notices (unchanged) |
| `0x0300_0000` + hash | Copy into folder failed (unchanged) |
| `0x0400_0000` + hash | Note about a finished file (was 5000 + hash) |
| `0x0500_0000` + hash | New feed matches (was 6000 + hash, overlapping notes) |
| `0x0600_0000` + hash | Torrent stopped with an error (was 7000 + hash) |
| `0x0700_0000` + hash | Watch (was 7000 + hash, the same as torrent errors) |
| `0x0800_0000` + hash | Queue progress and results, shared video jobs (was 8000 + 14-bit hash, inside the torrent error range) |
| 4100 | "Added …", shared by every queue |

The hash is `String.hashCode() and 0xFFFF` everywhere; the watch id is computed the same way in `utils/watch/logic.ts`. On the first start after the update, Maglev cancels any notice it still shows in the old range, 5000 to 7000 + 0xFFFF (the old video range, 8000 to 8000 + 0x3FFF, is inside it), since nothing would ever clear them under their new ids. A stopped torrent's notice (group `maglev_errors`) stays: its row still shows the error and the notice still opens it.

## What is deleted

- `components/transfers/VideoWorkBanners.tsx` (its helpers move to `useVideoWork.ts`), `BlockBanner.tsx`, `BoostStrip.tsx`, `ClipboardChip.tsx` and the file error banner on Transfers.
- The "Queued N links." toast after Add multiple.
- The Problems channel.

## The model

[specs/message-bar](../../specs/message-bar/) checks the bar's rules with the poll, the settle waits, the swipe, Undo and the arrival interleaving: a new item shows within its settle time, a message you swiped stays away until news comes (a thing that flickers out for a moment is not new, and a rule or Boost shows only itself), a swipe never takes another message with it, Undo brings back exactly that message, the menu brings back all, a swipe on the arrival ends the train, storage full and links being added are never hidden and never wait, and the bar is never drawn with nothing in it.

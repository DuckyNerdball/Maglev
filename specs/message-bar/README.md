# Message bar

One bar above Transfers holds the things that are not one download: links being added, storage, a rule or the schedule holding work, a copied link, Boost. Between the poll and the bar sits a settle layer: a rule or Boost reaches the bar only after it has held for 2 s, and anything that goes stays on the bar for its linger time (3 s for storage and a rule, 5 s for Boost), so a flip for a moment never makes the bar jump; storage, links being added and a copied link reach it at once. You swipe away one message at a time: the folded bar's lead, or one row of the open bar. Undo brings back that message only, and Show hidden messages in the Transfers menu brings back every one. A batch that ends with everything in plays a small train on the bar before its line goes; a swipe on that line ends the train. Storage full and links being added are never hidden by a swipe: storage full stops every download, and the adding item holds the only Stop adding while the batch runs. Only news brings back what you hid: storage running out, a new batch or a new copied link, and then everything the bar holds is on it again. A rule or Boost that comes after your swipe shows on its own, and what you hid stays hidden. Something that leaves the bar for a moment (a failed read, Boost idle between two files) stays hidden when it comes back; it is forgotten only once it has been gone for 10 s. The polls, the settle waits, your swipes, Undo, the menu and the train can land in any order; the model checks that none of those orders shows a message you hid, hides one you didn't swipe, keeps storage full off the bar, or draws an empty bar.

Design: [handbook/designs/message-bar.md](../../handbook/designs/message-bar.md).

Check it:

```bash
node scripts/check-models.js specs/message-bar
```

## States

Each message moves on its own:

```mermaid
stateDiagram-v2
  state "Off the bar" as Off
  state "On the bar" as On
  state "Hidden by you" as Hidden
  state "Gone, may be back" as Gone
  [*] --> Off
  Off --> On: it holds (at once, or once it has settled)
  On --> Hidden: you swipe it away
  Hidden --> On: Undo, Show hidden messages, or news
  On --> Gone: it stops holding and its linger ends
  Hidden --> Gone: it stops holding and its linger ends (still hidden)
  Gone --> On: it holds again within 10 s (still hidden if it was)
  Gone --> Off: 10 s gone, forgotten
```

The arrival: a batch the bar showed as adding ends with everything in, and its line plays the train; the train docks, or your swipe on its line ends it.

## Rules

| Rule | In plain words |
|---|---|
| `NewThingShows` | Something new since you last hid it is drawn as soon as it has settled (at once for storage, a batch or a copied link, after its wait for a rule or Boost). |
| `StaysAway` | A message you hid is not drawn until news, Undo or Show hidden messages brings it back, or it has been gone for good and comes back new. The arrival's line you swiped is gone at once: the train doesn't play on under a card that flew off. |
| `PinnedShows` | The moment storage full or links being added hold, they are drawn: they never wait, and a swipe never hides them. |
| `FlickerStaysHidden` | A message you hid that leaves the bar for a moment is still hidden when it comes back: one failed read never brings it back. |
| `NeverEmpty` | The bar is drawn only while something is on it, or while the train plays. |
| `StaysWhileHeld` | A message on the bar that you didn't hide is drawn: a swipe on one message never takes another with it, and a copied link you can see doesn't go with the batch that ended. |
| `TypeOK` | Every variable holds the kind of value its comment promises. |

## Designs tried

| Design | What it did | Expected result |
|---|---|---|
| `MessageBar.cfg` | A rule waits before it reaches the bar and everything lingers after it goes; a swipe hides one message (the lead, a row, or the arrival's line, which ends the train); Undo brings back that message, the menu brings back all; a key gone from the bar for good is forgotten, one back sooner stays hidden; storage, a new batch or a new copied link brings back every message (the set empties), a new rule shows on its own; storage full and links being added are never hidden and never wait. | All rules hold. |
| `HidesAll.cfg` | The first shipped bar: one swipe hides every message on it that a swipe can hide, not just the one under the finger. | `StaysWhileHeld` breaks (listed first, so the report doesn't depend on rule order; `NewThingShows` breaks in the same state): a copied link is on the bar, a rule settles beside it, you swipe the copied link away and the rule goes with it. The owner asked for one swipe per message. |
| `DelaysDanger.cfg` | Storage full waits before it reaches the bar, like a rule. | `PinnedShows` breaks: storage fills, every download stops, and for a moment nothing on screen says why. |
| `HidesAdding.cfg` | A swipe can hide links being added. | `PinnedShows` breaks: a batch of 24 links is adding, you swipe it, and Stop adding, Stop using my account and Show details are gone until the batch ends. A review found it. |
| `ForgetsAtOnce.cfg` | A key is forgotten the moment it leaves the bar. | `FlickerStaysHidden` breaks: you hide a message, one read fails (or Boost goes idle between two files) past the linger, and the next read brings it back as new. The first build did this; a review found it. |
| `KeepsHidden.cfg` | Anything new brings the bar back, storage and a new batch too, but the keys you hid before stay hidden behind it. | `StaysWhileHeld` breaks: you hide a batch (here hideable), storage runs low, and the batch stays off the bar although storage brought everything back. Found on the emulator with a copied link and a batch. |
| `Remembers.cfg` | The dismissed set keeps a key after it leaves. | `NewThingShows` breaks: you hide a batch (here hideable), it ends and is gone for good, the same batch starts again, and it stays hidden. |
| `HidesDanger.cfg` | A swipe can hide storage full. | `PinnedShows` breaks: storage fills, you swipe it, and nothing on screen says why every download stopped. A review found it. |
| `TrainIgnoresSwipe.cfg` | A swipe on the arrival's line is taken, and the train plays on. | `StaysAway` breaks: you swipe the line and the bar is still drawn, with its card off the side. The first build did this; a review found it. |
| `RestoresBefore.cfg` | On top of `KeepsHidden`, Undo puts back the whole dismissed set from before the swipe (less what has left since). Checked against the rules it was rejected for, without `StaysWhileHeld`, since its base already breaks that one. | `NewThingShows` breaks: you hide a rule, it leaves the bar, a copied link comes, you hide that, the rule is forgotten and comes back as new, and Undo puts the rule back into the set, so the new rule is hidden. CI's run of the model found it. |

`dismissed` stays a subset of `onBar` and `gone` (what may still come back) in every step, which is why a thing that reaches the bar new is never already dismissed in the shipped design. `known` holds every key the bar held at your swipes, the pinned ones too, so storage that was already there when you swiped doesn't count as news, while storage that runs out after it does. Undo takes away only `swiped`, the key that swipe hid, so it can only show more, never hide a thing that came after the swipe. The ghost `hid` is what you meant to hide and nothing has given back; in the shipped design it equals `dismissed`. The model's time is abstract: the 2 s wait is `ThingSettles`, the linger is `ThingFades`, and the 10 s grace is `ThingForgotten`, each of which may happen at any point after the thing it follows. Which message a swipe takes (the folded bar's lead or a row) is the screen's choice; the model lets you swipe any message a swipe can hide.

## Actions and the code they stand for

| Action | Code |
|---|---|
| `ThingAppears`, `ThingLeaves` | `components/transfers/useMessageBar.ts` builds the items on each render (queue poll, free space read, block change, Boost poll, clipboard). A failed queue read keeps the last good lists (`useVideoWork`'s `load`), and a failed free space read keeps the last warning (`app/(tabs)/index.tsx`) |
| `ThingSettles`, `ThingFades` | `useMessageBar`'s `useSettledItems` runs `settleItems` (`messageBarModel.ts`): an item waits its kind's `SETTLE.show` before it reaches the bar (`Waits` is the kinds with a wait: a rule, Boost) and stays its `SETTLE.linger` after it goes; links being added stay while their arrival plays. A timer renders again when the next wait ends |
| `ReachesBar`, `ThingForgotten` | `useMessageBar`'s effect calls `nextDismissed` on the settled items, which empties the set when a reviving item (`revives`: danger, adding, copied link) holds that is not in `known` (`News`), notes when a known key left the bar (`goneAt`), forgets it once it has been gone `ABSENCE_GRACE_MS` (10 s; a timer reads again then), and keeps it when it is back sooner |
| `BatchArrives`, `TrainDocks` | `app/(tabs)/index.tsx` `onAllAdded`: a queue this screen saw adding, while the adding item was on screen, ends with everything in; the arrival ends after `ARRIVAL_HOLD_MS` |
| `YouSwipe(t)` | `components/transfers/MessageBar.tsx`: folded, the card's pan past a third of the width reads the lead's key when the finger lifts (`swipeKey`, only when `hideable`) and after the fly-off calls `onDismiss` with it; open, each `MessageRow` of a hideable item does the same with its own key; the screen reader's actions do it at once. `onDismiss` is `useMessageBar`'s `dismiss`: it hides that one key (`dismissAll(before, [key], held)`: `Hideable`, and every key on the bar is `known`); one already hidden or not hideable does nothing |
| `YouSwipeArrival` | `MessageBar.tsx`: while the arrival has the line, `swipeKey` is the arrival's, and the swipe calls `onDismissArrival`, which is `index.tsx`'s `dismissArrival`: the arrival ends at once |
| `YouUndo`, `UndoTimesOut` | `useMessageBar`'s `dismiss`: the "Message hidden." notice's Undo calls `undoDismiss` (`messageBarModel.ts`) with the one key that swipe hid, and its 5 s timeout (`UNDO_BASE_MS`) in `showNotice`; a later swipe's notice takes its place |
| `ShowHidden` | `components/transfers/TransfersMenuSheet.tsx`'s Show hidden messages row, shown while `useMessageBar`'s `hiddenCount` (messages on the bar a swipe hid) is above 0, calls `showHidden`: `setDismissed(NOTHING_HIDDEN)` |

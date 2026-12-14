# Message bar

One bar above Transfers holds the things that are not one download: links being added, storage, a rule or the schedule holding work, Boost, a copied link. Between the poll and the bar sits a settle layer: a rule or Boost reaches the bar only after it has held for 2 s, and anything that goes stays on the bar for its linger time (3 s for storage and a rule, 5 s for Boost), so a flip for a moment never makes the bar jump; storage, links being added and a copied link reach it at once. You can swipe it away and take that back with Undo. A batch that ends with everything in plays a small train on the bar before its line goes. Storage full and links being added are never hidden by a swipe: storage full stops every download, and the adding item holds the only Stop adding while the batch runs. Only news brings back what you hid: storage running out, a new batch or a new copied link, and then everything the bar holds is on it again. A rule or Boost that comes after your swipe shows on its own, and what you hid stays hidden. Something that leaves the bar for a moment (a failed read, Boost idle between two files) stays hidden when it comes back; it is forgotten only once it has been gone for 10 s. The polls, the settle waits, your swipe, Undo and the train can land in any order; the model checks that none of those orders shows a bar you hid, hides something new, drops something you can see, keeps storage full off the bar, or draws an empty bar.

Design: [handbook/designs/message-bar.md](../../handbook/designs/message-bar.md).

Check it:

```bash
node scripts/check-models.js specs/message-bar
```

## States

```mermaid
stateDiagram-v2
  state "No bar" as None
  state "Bar" as Bar
  state "Hidden by you" as Hidden
  state "Train playing" as Train
  [*] --> None
  None --> Bar: something holds
  Bar --> None: nothing holds and every linger ended
  Bar --> Hidden: you swipe it away
  Hidden --> Bar: you tap Undo, or something new holds
  Hidden --> None: nothing holds
  Bar --> Train: the batch it showed ends with everything in
  Train --> Bar: the train docks, something else holds
  Train --> None: the train docks, nothing else holds
```

## Rules

| Rule | In plain words |
|---|---|
| `NewThingShows` | Something new since your swipe shows the bar as soon as it has settled (at once for storage, a batch or a copied link, after its wait for a rule or Boost). |
| `StaysAway` | After you swipe the bar away, what it draws is storage full, links being added, or something that came since; never what you hid, until something reviving comes or you tap Undo. A swipe is never taken while the train plays. |
| `PinnedShows` | The moment storage full or links being added hold, the bar is drawn: they never wait, and a swipe never hides them. |
| `FlickerStaysHidden` | Something you hid that leaves the bar for a moment is still hidden when it comes back: one failed read never brings back the bar you swiped away. |
| `NeverEmpty` | The bar is drawn only while something is on it, or while the train plays. |
| `StaysWhileHeld` | While something is on the bar and you haven't swiped it away since (or something reviving came), it is drawn: the copied link you can see doesn't go with the batch that ended. |
| `TypeOK` | Every variable holds the kind of value its comment promises. |

## Designs tried

| Design | What it did | Expected result |
|---|---|---|
| `MessageBar.cfg` | A rule waits before it reaches the bar and everything lingers after it goes; a key that has been gone from the bar for good is forgotten from the dismissed set, one back sooner stays in it; storage, a new batch or a new copied link brings the bar back with every item on it (the set empties), a new rule shows on its own; storage full and links being added are never hidden and never wait; the bar can't be swiped while the train plays. | All rules hold. |
| `DelaysDanger.cfg` | Storage full waits before it reaches the bar, like a rule. | `PinnedShows` breaks: storage fills, every download stops, and for a moment nothing on screen says why. |
| `HidesAdding.cfg` | A swipe hides links being added with the rest. | `PinnedShows` breaks: a batch of 24 links is adding, you swipe, and Stop adding, Stop using my account and Show details are gone until the batch ends. A review found it. |
| `ForgetsAtOnce.cfg` | A key is forgotten the moment it leaves the bar. | `FlickerStaysHidden` breaks: you hide the bar, one read fails (or Boost goes idle between two files) past the linger, and the next read brings everything back as new. The first build did this; a review found it. |
| `KeepsHidden.cfg` | The first shipped rule: anything new brings the bar back, storage and a new batch too, but the keys you hid before stay hidden behind it. | `StaysWhileHeld` breaks: a batch is on the bar (here hideable), you swipe, storage runs low and the bar is back, storage clears, and the bar goes although the batch still holds. Found on the emulator with a copied link and a batch. |
| `Remembers.cfg` | The dismissed set keeps a key after it leaves. | `NewThingShows` breaks: a batch is on the bar (here hideable), you swipe, it ends and is gone for good, the same batch starts again, and the bar stays hidden. |
| `HidesDanger.cfg` | A swipe hides storage full with everything else. | `PinnedShows` breaks: storage fills, you swipe, and nothing on screen says why every download stopped. A review found it. |
| `TrainIgnoresSwipe.cfg` | A swipe is taken while the train plays, and the train finishes on the bar you swiped away. | `StaysAway` breaks: you swipe during the train and the bar is still drawn, with its card off the side. The first build did this; a review found it. |
| `RestoresBefore.cfg` | On top of `KeepsHidden`, Undo puts back the whole dismissed set from before the swipe (less what has left since). Checked against the rules it was rejected for, without `StaysWhileHeld`, since its base already breaks that one. | `NewThingShows` breaks: you swipe a batch away, it leaves the bar, a copied link comes, you swipe again, the batch is forgotten and starts again as new, and Undo puts the batch back into the set, so the new batch is hidden. This was the first shipped rule; CI's run of the model found it. |

`dismissed` stays a subset of `onBar` and `gone` (what may still come back) in every step, which is why a thing that reaches the bar new is never already dismissed in the shipped design. `known` holds every key the bar held at your swipes, the pinned ones too, so storage that was already there when you swiped doesn't count as news, while storage that runs out after it does. Undo takes away only `swiped`, the keys that swipe hid, so it can only show more, never hide a thing that came after the swipe. The model's time is abstract: the 2 s wait is `ThingSettles`, the linger is `ThingFades`, and the 10 s grace is `ThingForgotten`, each of which may happen at any point after the thing it follows.

## Actions and the code they stand for

| Action | Code |
|---|---|
| `ThingAppears`, `ThingLeaves` | `components/transfers/useMessageBar.ts` builds the items on each render (queue poll, free space read, block change, Boost poll, clipboard). A failed queue read keeps the last good lists (`useVideoWork`'s `load`), and a failed free space read keeps the last warning (`app/(tabs)/index.tsx`) |
| `ThingSettles`, `ThingFades` | `useMessageBar`'s `useSettledItems` runs `settleItems` (`messageBarModel.ts`): an item waits its kind's `SETTLE.show` before it reaches the bar (`Waits` is the kinds with a wait: a rule, Boost) and stays its `SETTLE.linger` after it goes; links being added stay while their arrival plays. A timer renders again when the next wait ends |
| `ReachesBar`, `ThingForgotten` | `useMessageBar`'s effect calls `nextDismissed` on the settled items, which empties the set when a reviving item (`revives`: danger, adding, copied link) holds that is not in `known` (`News`), notes when a known key left the bar (`goneAt`), forgets it once it has been gone `ABSENCE_GRACE_MS` (10 s; a timer reads again then), and keeps it when it is back sooner |
| `BatchArrives`, `TrainDocks` | `app/(tabs)/index.tsx` `onAllAdded`: a queue this screen saw adding, while the adding item was on screen, ends with everything in; the arrival ends after `ARRIVAL_HOLD_MS` |
| `YouSwipe` | `components/transfers/MessageBar.tsx` the pan's successful end past a third of the width reads the keys on the bar then (`swiped`), and after the fly-off calls `onDismiss` with them, which is `useMessageBar`'s `dismiss`: it hides the hideable ones (`hideable` leaves danger and adding items out: `Hideable`; nothing new to hide does nothing: `swiped' # {}`) and notes every key as known (`dismissAll`'s `held`: `known`). The pan and the screen reader's hide action are off while an arrival plays (`~arriving`) and when nothing on the bar is hideable |
| `YouUndo`, `UndoTimesOut` | `useMessageBar`'s `dismiss`: the "Message bar hidden." notice's Undo calls `undoDismiss` (`messageBarModel.ts`) with the keys that swipe hid, and its 5 s timeout (`UNDO_BASE_MS`) in `showNotice` |

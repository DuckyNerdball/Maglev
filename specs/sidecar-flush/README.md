# Resume file writes

A link download keeps a small resume file (`<name>.maglev-dl.json`, the sidecar) next to its part file, so it can go on from where it was after a restart. A running transfer writes it every 2 s. Writing it means a flush to the disk, which can take a long while on a busy phone, so the write runs with the download list unlocked and only its last step, the rename that puts it in place, takes the lock. Meanwhile you may pause the download, give it a new link, remove it, or Shut down Maglev, and each of those writes or deletes the sidecar itself. The model checks that the older periodic write never lands on top of what they did, and that a temp file left by Android closing Maglev mid-write doesn't stay in your download folder.

Check it:

```bash
node scripts/check-models.js specs/sidecar-flush
```

## States

The periodic write of one running download. Every write or deletion of the sidecar under the lock bumps the download's count; the rename happens only when the count is still the one the write read.

```mermaid
stateDiagram-v2
  state "Waiting 2 s" as Idle
  state "Count read" as Ticketed
  state "Temp file written and flushed" as Staged
  state "Temp file left in the folder" as Left
  [*] --> Idle
  Idle --> Ticketed: the transfer reads the count
  Ticketed --> Staged: it writes the positions to a temp file
  Staged --> Idle: same count, still listed: the temp file is renamed into place
  Staged --> Idle: you paused, gave a new link, removed it or shut down: the temp file is deleted
  Staged --> Left: Android closes Maglev
  Left --> [*]: the next start deletes it once it is 5 minutes old
```

## Rules

| Rule | In plain words |
|---|---|
| `NoStaleSidecar` | The resume file in place is never older than the newest one a pause, a new link, a resume or Shut down wrote. |
| `RemovedStaysGone` | A removed download's resume file never comes back. |
| `NoTempSurvivesSweep` | Right after a start, no temp file old enough to sweep is left in the download folder. |
| `TypeOK` | Every variable holds the kind of value its comment promises. |

## Designs tried

| Design | What it did | Result |
|---|---|---|
| `SidecarFlush.cfg` | Every write or deletion of the sidecar under the lock bumps the count, Shut down included. The start sweeps `*.maglev-dl.json.<process>.<count>.tmp` files older than 5 minutes in every download folder. | All rules hold in all 4,019 reachable states. |
| `ShutdownNoBump.cfg` | Shut down writes the sidecar through a plain update and leaves the count alone. | `NoStaleSidecar` breaks in 4 steps: the transfer reads the count, writes and flushes its temp file, you shut down (a newer sidecar is written), and the rename puts the older positions over it. |
| `NoStartSweep.cfg` | The start sweeps only Maglev's own data folder. | `NoTempSurvivesSweep` breaks in 5 steps: the transfer reads the count, writes its temp file, Android closes Maglev, minutes pass, and Maglev starts with the temp file still in your folder. |

## Actions and the code they stand for

One action is one stretch of code under the download list's lock (`Downloads::inner`), or one stretch with no lock held.

| Action | Code |
|---|---|
| `TransferTakesTicket` | `native/maglev-core/src/http_dl/driver/dispatch.rs` `side_ticket`, called by `flush_side` (`transfer.rs`), `flush_parts` and `fall_back_as` (`segments.rs`), and `flush_stream_side` (`stream_run.rs`) |
| `TransferStagesWrite` | the same flushers inside `block_in_place`: the positions' snapshot, `sync_data`, then `Sidecar::stage` (`sidecar.rs`) over `stage_atomic` (`meta.rs`) |
| `TransferCommitsWrite` | `dispatch.rs` `save_side`: the check and `Staged::commit` under the lock; a dropped `Staged` deletes its temp file (`meta.rs`) |
| `YouPause`, `YouRemove`, `YouGiveNewLink` | `dispatch.rs` `dispatch_if` (bumps the count with `Live::sidecar_changed`, `driver.rs`); the sidecar is written by `write_record_sidecar` (`Effect::FlushSidecar`) or deleted by `delete_files` (`files.rs`); the new link's sidecar is written in `actions.rs` inside `dispatch_if` |
| `YouResume` | `dispatch_if` for the event, then the transfer's first sidecar in `transfer.rs` through `update_side` |
| `YouShutDown` | `actions.rs` `Downloads::shutdown`, through `update_side` |
| `MaglevStarts` | `manager.rs` `Downloads::build`: `restore`, then `sweep_sidecar_temps` over `sweep_stale_sidecar_tmp` (`sidecar.rs`) |
| `AndroidKillsMaglev`, `MinutesPass` | Android and time. No Maglev code runs. |

The other steps that write or delete the sidecar under the lock outside the machine also bump the count (`update_side` or `Live::sidecar_changed`): Retry after the file changed and Download again (`actions.rs`), Start over on a held part (`existing_run.rs`), a stream whose playlist changed (`stream_run.rs`), a page instead of a file (`transfer.rs`), and the extension a nameless file takes (`transfer.rs` `name_from_content`, through `stage_name`). The model folds them into `YouGiveNewLink`: an event write under the lock.

## What the model leaves out

- More than one download. Each download's sidecar is its own file and its own count, so two downloads never meet in this model's rules.
- What the positions are. A stamp stands for them: a bigger stamp means a later snapshot, which is all the rules compare.
- The engine starting again in the same process after Shut down. The old flush then checks the old download list, whose count Shut down bumped, which is the `shutDown` state here.
- A failed write or rename. Either leaves the sidecar in place as it was, and the temp file is deleted (`Staged`'s drop), so no rule can break through it.

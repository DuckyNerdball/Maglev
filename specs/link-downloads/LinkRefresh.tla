----------------------------- MODULE LinkRefresh -----------------------------
(* Giving a link download a new link: pasted on its page, or found again in the
   browser from the page it came from ("Get a new link from the page").

   A download that waits for a new link (needs_link) has always taken one. This
   model adds the same for a paused download, so you can swap a slow mirror or a
   link about to expire. Tapping Update link on a running download pauses it
   first. Maglev then checks the new link:

   - The same file (the saved size is known and equal, and either the ETag or date
     agree or slices of the new link equal the same bytes on disk): the download
     keeps its progress and takes the new link. It goes back to what it was doing:
     paused stays paused, and one that Update link paused runs again. The slices
     are the overlap check: a few small ranges read from the new link, inside bytes
     already written, compared byte for byte. It is part of the probe, so it reads
     the network outside the lock; the decision, the swap and the state change
     stay one step under one lock. A mirror on another host rarely repeats the
     ETag, which is why bytes can vouch for the file where the ETag can't. The
     new link may have no ETag or date at all: equal bytes still vouch for it, and
     the download keeps its progress. With no ETag there is no If-Range to ask
     "still the same file?" on a later resume, so each resume or reconnect of such
     a record asks the link itself (ResumeWrite): the 206 total must equal the
     saved size and slices of the bytes on disk must equal them, else
     FILE_CHANGED before a byte is written.
   - A link with no ETag or date of its own that answers the first range probe
     with a 206 and its total size resumes the same way from the start: the
     record has no validator, resumes with a plain Range, and every resume asks
     the link itself (ResumeWrite). Only a link with no range answer or no size
     starts over from byte 0 when its connection breaks.
   - Another file, a server that can't continue, or a download whose size was
     never known while it holds bytes: nothing changes, and you choose
     "Keep the old link" or "Start over with this link".

   Start over drops the bytes and the file's name, size and ETag, binds the link,
   and moves on in the same step under one lock: to a probe, or to a pause when a
   rule (Wi-Fi only, battery, schedule) holds the download. A transfer that finds
   no name probes before it writes.

   A link from a video-site read (`from_read`) is signed, often for cookies the read
   set, and both live in memory only. When Android closes Maglev it waits for a new
   link as an expired one (LINK_EXPIRED), never as a sign-in (AUTH_REQUIRED): nobody
   signed in, and the app reads the page again for an expired or refused link only.
   A download already waiting as an expired link keeps that reason across a restart: the
   link is what failed, not a sign-in the restart lost.

   A download you paused (by hand, or with Stop Maglev, which pauses everything the same
   way) that a restart sends to wait for its link keeps the pause as a saved mark
   (`pausedBefore`, `resume_paused`): the app reads a video-site page again as soon as it
   opens, and the fresh link must not start it. The link is taken with its bytes and the
   download is paused again under the same lock, and any other way out of the wait ends
   the mark. Pause all and Stop Maglev give a download already waiting for its link the
   same mark, and Resume (Resume all, Start all) takes it away. A Stop Maglev that
   couldn't pause (no engine, or a pause refused) leaves its pause owed to the next start
   (`stopOwed`, stop_pending), which runs before anything can start: it pauses what runs
   and marks what the restart sent to wait for its link.

   A resume answered with the file sent whole and nothing to prove it is the same file
   (a 200 with no length, ETag or date) waits as an expired link with its bytes, marked
   `unproven`. (A record with no ETag or date that is held to its total instead starts
   over from byte 0 by itself on such a 200, as it did before it could resume: one server
   node may ignore ranges. Its bytes are then one answer's own; the model leaves this out.) The same link would answer the same way every time, so two ways out drop
   the bytes: pasting that same link again starts over on it, and Start over on the card
   (Retry from needs_link) starts over on the link the download has. The card offers it
   only for such a wait and only when the link is saved whole: a browser link's cookies
   and a video-site read's signed link may be gone or expired, and a probe of them after
   the bytes are gone would fail. Both move on in one step, to a probe or to a pause
   while a rule holds the download.

   What can go wrong: two transfers writing one file, progress lost to a link you
   didn't pick, a transfer writing a started-over file it never probed, a Start
   over that answers OK and did nothing, Start over taking a link other than the
   one on screen, bytes of one file continued from another, and anything left
   waiting after Android closes Maglev. *)

EXTENDS Naturals

CONSTANTS
  DESIGN  \* "lean" (LinkRefresh.cfg) or one of the rejected designs, see README.md

\* "old" is the link the download started with, "same" another link to that file,
\* "other" a link to a different file.
Links == {"old", "same", "other"}
FileOf(l) == IF l = "other" THEN "B" ELSE "A"

VARIABLES
  app,          \* "front" or "closed" (Android closed Maglev)
  state,        \* saved: "running", "paused", "needsLink", "changed" (the FILE_CHANGED or CHANGED_WHILE_DOWNLOADING error, both start over from 0), or "done"
  heldBy,       \* saved: who holds a paused download, "user" or "rule"
  rule,         \* a rule (Wi-Fi only, battery, schedule) holds downloads now
  link,         \* saved: the link the download uses
  secret,       \* saved flag: the link needs a cookie that lives in memory only (browser links)
  progress,     \* saved: bytes in the part file, 0 or 1
  part,         \* saved: which file those bytes belong to, "none", "A" or "B"
  named,        \* saved: the record has a file name (a transfer probes first when it has none)
  probed,       \* saved: the file's facts come from a probe of the current link
  known,        \* saved: the record has a size (it may or may not have an ETag or date)
  bare,         \* saved: the record resumes with a plain Range and no If-Range (its link has no ETag or date), so only the link's own bytes vouch for it
  facts,        \* saved: what the link's own probe said about continuing: "tag" (a range answer, a size and an ETag or date), "ranged" (a 206 with its total and no ETag or date), "none" (no range answer or no size, or not probed)
  tasks,        \* memory: transfers writing the part file
  check,        \* memory: the link Maglev is checking, or "none"
  probe,        \* memory: what the probe of that link found: "none", "validator" (ETag or date agree), "bytes" (overlap slices equal, the link has its own ETag or date), "bytesBare" (slices equal, the link has no ETag or date), "differ"
  checkSecret,  \* memory: that link came from the browser, with its cookies
  restart,      \* memory: that check is "Start over with this link"
  half,         \* memory: the rejected "twoLocks" Start over did its first half
  ask,          \* memory: the link the choice is asking about, or "none"
  askSecret,    \* memory: that link came from the browser
  field,        \* memory: the link shown on screen, or "none"
  resumeAfter,  \* memory: Update link paused this download, so it runs again after
  browser,      \* memory: the browser was opened to find a new link for this download
  lost,         \* ghost: progress dropped to 0 without you asking
  okNoOp,       \* ghost: Start over answered OK but changed nothing
  legacy,       \* ghost: needs_link took another file's link on a record with no size or ETag (as before)
  lastNeeds,    \* ghost: what the last check of a needs_link download did
  fromRead,     \* saved: the link came from a video-site read, so the app can read its page again for a fresh one
  code,         \* saved: why a needs_link download waits: "expired", "refused", "auth" (a sign-in), or "none"
  why,          \* ghost: what sent it to needs_link: "transfer" (the server's answer), "restart" (the secrets were lost), or "none"
  unproven,     \* saved: a needs_link wait whose resume got the file sent whole with nothing to prove it (`unproven_whole`)
  deadDrop,     \* ghost: Start over on the card dropped bytes for a link that can't be shown to answer
  restarted,    \* ghost: a broken connection started over from byte 0 though the link answers ranges with its size
  pausedBefore, \* saved: a pause kept while it waits for its link (`resume_paused`): you had paused it when a restart
                \* sent it there, or Pause all or Stop Maglev paused it there
  keptPause,    \* ghost: you had paused the download when Maglev opened again, or paused it with Pause all or Stop
                \* Maglev, and haven't started it since
  stopOwed,     \* saved: Stop Maglev couldn't pause, so the next start pauses everything first (stop_pending)
  fresh,        \* memory: every byte on disk came from the one answer the running transfer reads (not stitched)
  wrongChanged  \* ghost: the end check called a file changed when the link only refused it or sent a page

vars == <<app, state, heldBy, rule, link, secret, progress, part, named, probed, known, bare, facts, tasks,
          check, probe, checkSecret, restart, half, ask, askSecret, field, resumeAfter, browser,
          lost, okNoOp, legacy, lastNeeds, fromRead, code, why, unproven, deadDrop, restarted, pausedBefore, keptPause, stopOwed, fresh, wrongChanged>>

NoNeeds == [matched |-> FALSE, to |-> "none", kept |-> TRUE, sameUnproven |-> FALSE, held |-> FALSE]

TypeOK ==
  /\ app \in {"front", "closed"}
  /\ state \in {"running", "paused", "needsLink", "changed", "done"}
  /\ heldBy \in {"user", "rule"}
  /\ rule \in BOOLEAN
  /\ link \in Links
  /\ secret \in BOOLEAN
  /\ progress \in 0..1
  /\ part \in {"none", "A", "B", "mixed"}
  /\ named \in BOOLEAN /\ probed \in BOOLEAN /\ known \in BOOLEAN /\ bare \in BOOLEAN
  /\ tasks \in 0..2
  /\ check \in Links \cup {"none"}
  /\ probe \in {"none", "validator", "bytes", "bytesBare", "differ"}
  /\ checkSecret \in BOOLEAN /\ restart \in BOOLEAN /\ half \in BOOLEAN
  /\ ask \in Links \cup {"none"}
  /\ askSecret \in BOOLEAN
  /\ field \in Links \cup {"none"}
  /\ resumeAfter \in BOOLEAN /\ browser \in BOOLEAN
  /\ lost \in BOOLEAN /\ okNoOp \in BOOLEAN /\ legacy \in BOOLEAN
  /\ lastNeeds \in [matched : BOOLEAN, to : {"none", "running", "paused", "changed"}, kept : BOOLEAN, sameUnproven : BOOLEAN, held : BOOLEAN]
  /\ fromRead \in BOOLEAN
  /\ code \in {"none", "expired", "refused", "auth"}
  /\ why \in {"none", "transfer", "restart"}
  /\ unproven \in BOOLEAN /\ deadDrop \in BOOLEAN
  /\ facts \in {"tag", "ranged", "none"} /\ restarted \in BOOLEAN
  /\ pausedBefore \in BOOLEAN /\ keptPause \in BOOLEAN /\ stopOwed \in BOOLEAN
  /\ fresh \in BOOLEAN /\ wrongChanged \in BOOLEAN

\* What a probe can find. A link with a size may answer ranges with an ETag or date, without one, or not at all; a link
\* with no size can't continue. A 206 with its total and no ETag or date resumes with a plain Range (`bare`), except in
\* the rejected "rangesNeedTag", the old rule, where only an ETag or date made a link resumable.
FactsFor(k) == IF k THEN {"tag", "ranged", "none"} ELSE {"none"}
BareFor(f) == f = "ranged" /\ DESIGN # "rangesNeedTag"

\* A server may or may not send a size and an ETag or date, so `known` starts either way.
Init ==
  /\ app = "front" /\ state = "running" /\ heldBy = "user" /\ rule = FALSE
  /\ link = "old" /\ secret = FALSE /\ progress = 0 /\ part = "none"
  /\ named = TRUE /\ probed = TRUE /\ known \in BOOLEAN /\ facts \in FactsFor(known) /\ bare = BareFor(facts)
  /\ tasks = 1
  /\ check = "none" /\ probe = "none" /\ checkSecret = FALSE /\ restart = FALSE /\ half = FALSE
  /\ ask = "none" /\ askSecret = FALSE /\ field = "none"
  /\ resumeAfter = FALSE /\ browser = FALSE
  /\ lost = FALSE /\ okNoOp = FALSE /\ legacy = FALSE /\ lastNeeds = NoNeeds
  /\ fromRead \in BOOLEAN /\ code = "none" /\ why = "none" /\ unproven = FALSE /\ deadDrop = FALSE /\ restarted = FALSE
  /\ pausedBefore = FALSE /\ keptPause = FALSE /\ stopOwed = FALSE
  /\ fresh = FALSE /\ wrongChanged = FALSE

Ui == <<check, probe, checkSecret, restart, half, ask, askSecret, field, resumeAfter, browser>>
Rec == <<state, heldBy, link, secret, progress, part, named, probed, known, bare, facts>>
Ghosts == <<lost, okNoOp, legacy, lastNeeds, deadDrop, restarted, keptPause>>
\* The ghosts but `keptPause`, for the actions that are you starting the download, and for opening Maglev.
NotYou == <<lost, okNoOp, legacy, lastNeeds, deadDrop, restarted>>
\* Why a download waits for a link. Only the actions that move it into or out of needs_link touch these.
Wait == <<fromRead, code, why, unproven, pausedBefore>>

\* A rule that holds keeps the download paused for it; otherwise it runs.
RunOrHold == /\ state' = IF rule THEN "paused" ELSE "running"
             /\ heldBy' = IF rule THEN "rule" ELSE heldBy
             /\ tasks' = IF rule THEN 0 ELSE 1

\* ---- the transfer and the network ----

\* A transfer with no file name probes first: name, size, ETag or date, resume support.
Probe ==
  /\ state = "running" /\ tasks >= 1 /\ ~named
  /\ named' = TRUE /\ probed' = TRUE /\ known' \in BOOLEAN /\ facts' \in FactsFor(known') /\ bare' = BareFor(facts')
  /\ UNCHANGED <<app, state, heldBy, rule, link, secret, progress, part, tasks>> /\ UNCHANGED Ui /\ UNCHANGED Ghosts

\* The transfer writes bytes of the current link's file.
Write ==
  /\ state = "running" /\ tasks >= 1 /\ named /\ progress < 1
  /\ progress' = 1 /\ part' = FileOf(link)
  /\ UNCHANGED <<app, state, heldBy, rule, link, secret, named, probed, known, bare, facts, tasks>> /\ UNCHANGED Ui /\ UNCHANGED Ghosts

\* A record that keeps bytes under a link with no ETag or date has no If-Range to ask "still the same file?", so
\* every resume or reconnect asks the link itself: the 206 total must equal the saved size and one slice just
\* before the resume offset must equal the bytes on disk. What the link serves now may be the same file or not.
\* Lean: a difference ends in FILE_CHANGED before a byte is written (KeepPart). The rejected "bareNoRecheck" resumes
\* with a plain Range and writes whatever the link serves after the old bytes.
ResumeWrite ==
  /\ state = "running" /\ tasks >= 1 /\ named /\ progress = 1 /\ bare
  /\ \E now \in {"A", "B"} :
       IF now = part
         THEN UNCHANGED <<state, tasks, part>>
         ELSE IF DESIGN = "bareNoRecheck"
                THEN part' = "mixed" /\ UNCHANGED <<state, tasks>>
                ELSE state' = "changed" /\ tasks' = 0 /\ UNCHANGED part
  /\ UNCHANGED <<app, heldBy, rule, link, secret, progress, named, probed, known, bare, facts>> /\ UNCHANGED Ui /\ UNCHANGED Ghosts

\* A record that can't continue (no ETag or date for If-Range, and not `bare`) starts over from byte 0 when its
\* connection breaks ("This server can't resume"). Lean: only a link with no range answer or no size does. The rejected
\* "rangesNeedTag" also does it for a link that answered the range probe with its size but sent no ETag or date.
\* Every byte is in (`finish_checked`). A record with no ETag or date was only ever vouched for by slices of its
\* link, so when its bytes were stitched from more than one answer (~fresh: a resume, a reconnect, a kept split) the
\* same spread is read again over the whole file: what the link serves now (`now`) is the same file, and it is done,
\* or another, and it ends in CHANGED_WHILE_DOWNLOADING with the part kept. A file sent whole by one answer from byte
\* 0 (fresh) is that answer's own file and needs no look, nor does a record with an ETag or date (If-Range vouched).
\* A look that can't be answered now (the network, 408, 429, 5xx, a 200) is retried: no step. One refused (401,
\* 404, 410) or answered with a page is the link no longer serving the file: it waits for a new link with every byte,
\* which is LinkExpires. A 403 is asked again after a back-off and is that wait only at the third in a row, counted
\* from the last byte that arrived (`denied`, reset when all bytes are in); the model leaves the retries out. The rejected "refusedIsChanged" (the first version) called that "changed" too ("none").
Finish ==
  /\ state = "running" /\ tasks >= 1 /\ named /\ progress = 1
  /\ tasks' = 0 /\ fresh' = FALSE
  /\ IF bare /\ ~fresh
       THEN \E now \in (IF DESIGN = "refusedIsChanged" THEN {"A", "B", "none"} ELSE {"A", "B"}) :
              /\ state' = IF now = part THEN "done" ELSE "changed"
              /\ wrongChanged' = (wrongChanged \/ now = "none")
       ELSE state' = "done" /\ UNCHANGED wrongChanged
  /\ UNCHANGED <<app, heldBy, rule, link, secret, progress, part, named, probed, known, bare, facts>> /\ UNCHANGED Ui
  /\ UNCHANGED <<lost, okNoOp, legacy, lastNeeds, deadDrop, restarted, keptPause>>

ResumeFromZero ==
  /\ state = "running" /\ tasks >= 1 /\ named /\ progress = 1 /\ ~bare /\ facts # "tag"
  /\ progress' = 0 /\ part' = "none"
  /\ restarted' = (restarted \/ facts = "ranged")
  /\ UNCHANGED <<app, state, heldBy, rule, link, secret, named, probed, known, bare, facts, tasks>> /\ UNCHANGED Ui
  /\ UNCHANGED <<lost, okNoOp, legacy, lastNeeds, deadDrop, keptPause>>

\* The server's answer says why: 401 a sign-in, 403 a refusal, 404 or 410 an expired link, for any link. A resume
\* answered with a page, or with the file sent whole and nothing to prove it (`unproven`), is an expired link too.
LinkExpires ==
  /\ state = "running" /\ tasks >= 1
  /\ state' = "needsLink" /\ tasks' = 0
  /\ code' \in {"expired", "refused", "auth"} /\ why' = "transfer" /\ UNCHANGED <<fromRead, pausedBefore>>
  /\ unproven' \in (IF code' = "expired" /\ progress = 1 THEN BOOLEAN ELSE {FALSE})
  /\ UNCHANGED <<app, heldBy, rule, link, secret, progress, part, named, probed, known, bare, facts>> /\ UNCHANGED Ui /\ UNCHANGED Ghosts

\* A rule starts to hold downloads: a running one pauses for it.
RuleHolds ==
  /\ ~rule /\ rule' = TRUE
  /\ IF state = "running"
       THEN state' = "paused" /\ heldBy' = "rule" /\ tasks' = 0
       ELSE UNCHANGED <<state, heldBy, tasks>>
  /\ UNCHANGED <<app, link, secret, progress, part, named, probed, known, bare, facts>> /\ UNCHANGED Ui /\ UNCHANGED Ghosts

\* The rule clears: what it held runs again, with no new probe unless it has no name.
\* The choice belongs to a paused download, so it closes.
RuleClears ==
  /\ rule /\ rule' = FALSE
  /\ IF state = "paused" /\ heldBy = "rule"
       THEN state' = "running" /\ tasks' = 1 /\ ask' = "none" /\ UNCHANGED heldBy
       ELSE UNCHANGED <<state, heldBy, tasks, ask>>
  /\ UNCHANGED <<app, link, secret, progress, part, named, probed, known, bare, facts>>
  /\ UNCHANGED <<check, probe, checkSecret, restart, half, askSecret, field, resumeAfter, browser>> /\ UNCHANGED Ghosts

\* ---- you ----

\* Pause on the card. Pause all and Stop Maglev pause a running download the same way (YouPauseAll).
YouPause ==
  /\ app = "front" /\ state = "running"
  /\ state' = "paused" /\ heldBy' = "user" /\ tasks' = 0
  /\ UNCHANGED <<app, rule, link, secret, progress, part, named, probed, known, bare, facts>> /\ UNCHANGED Ui /\ UNCHANGED Ghosts

\* Resume can come at any time, from the card or the notification, even while a link is checked.
\* The choice belongs to a paused download, so it closes.
YouResume ==
  /\ app = "front" /\ state = "paused" /\ heldBy = "user"
  /\ RunOrHold
  /\ ask' = "none" /\ resumeAfter' = FALSE
  /\ keptPause' = FALSE
  /\ UNCHANGED <<app, rule, link, secret, progress, part, named, probed, known, bare, facts>>
  /\ UNCHANGED <<check, probe, checkSecret, restart, half, askSecret, field, browser>> /\ UNCHANGED NotYou

\* Update link on a running download pauses it first and remembers to run it again.
YouTapUpdateOnRunning ==
  /\ app = "front" /\ state = "running" /\ check = "none" /\ ask = "none"
  /\ DESIGN # "noPauseFirst"
  /\ state' = "paused" /\ heldBy' = "user" /\ tasks' = 0 /\ resumeAfter' = TRUE
  /\ UNCHANGED <<app, rule, link, secret, progress, part, named, probed, known, bare, facts>>
  /\ UNCHANGED <<check, probe, checkSecret, restart, half, ask, askSecret, field, browser>> /\ UNCHANGED Ghosts

CanTakeLink == IF DESIGN = "noPauseFirst" THEN {"running", "paused", "needsLink"} ELSE {"paused", "needsLink"}

\* What probing a link finds, reading the network outside the lock while nothing writes: for a link to the same
\* file the ETag or date may agree, or may not (another host's mirror), and the overlap slices then equal the bytes
\* on disk; or the check fails (no range answer, a short read). A link to another file never passes either test.
ProbeOf(l) == IF FileOf(l) = FileOf(link) THEN {"validator", "bytes", "bytesBare", "differ"} ELSE {"differ"}

\* You paste a link on the download's page. Maglev starts checking it.
YouGiveLink(l) ==
  /\ app = "front" /\ state \in CanTakeLink /\ check = "none" /\ ask = "none" /\ ~half
  /\ check' = l /\ probe' \in ProbeOf(l) /\ checkSecret' = FALSE /\ restart' = FALSE /\ field' = l
  /\ UNCHANGED Rec /\ UNCHANGED <<app, rule, tasks, half, ask, askSecret, resumeAfter, browser>> /\ UNCHANGED Ghosts

\* You change the link on screen while the choice is open. The choice closes, so Start over can only
\* take the link you see. The rejected "staleChoice" keeps the choice for the old link.
YouEditField(l) ==
  /\ app = "front" /\ ask # "none" /\ l # field
  /\ field' = l
  /\ ask' = IF DESIGN = "staleChoice" THEN ask ELSE "none"
  /\ UNCHANGED Rec /\ UNCHANGED <<app, rule, tasks, check, probe, checkSecret, restart, half, askSecret, resumeAfter, browser>> /\ UNCHANGED Ghosts

\* "Get a new link from the page" opens the browser for this download.
YouOpenPage ==
  /\ app = "front" /\ state \in {"paused", "needsLink"} /\ ~browser
  /\ browser' = TRUE
  /\ UNCHANGED Rec /\ UNCHANGED <<app, rule, tasks, check, probe, checkSecret, restart, half, ask, askSecret, field, resumeAfter>> /\ UNCHANGED Ghosts

\* In the browser you start a file that looks like this download and tap "Use this link for ...".
\* It carries the page's cookies, which live in memory only.
YouUseFoundLink(l) ==
  /\ app = "front" /\ browser /\ state \in CanTakeLink /\ check = "none" /\ ask = "none" /\ ~half
  /\ check' = l /\ probe' \in ProbeOf(l) /\ checkSecret' = TRUE /\ restart' = FALSE /\ field' = l /\ browser' = FALSE
  /\ UNCHANGED Rec /\ UNCHANGED <<app, rule, tasks, half, ask, askSecret, resumeAfter>> /\ UNCHANGED Ghosts

\* You leave the page or the browser, or cancel. Nothing changed, so a download that Update link paused
\* runs again; one you paused yourself stays paused.
YouLeave ==
  /\ app = "front" /\ (resumeAfter \/ browser \/ ask # "none") /\ check = "none"
  /\ IF resumeAfter /\ state = "paused" /\ heldBy = "user" THEN RunOrHold ELSE UNCHANGED <<state, heldBy, tasks>>
  /\ resumeAfter' = FALSE /\ browser' = FALSE /\ ask' = "none" /\ field' = "none"
  /\ UNCHANGED <<app, rule, link, secret, progress, part, named, probed, known, bare, facts>>
  /\ UNCHANGED <<check, probe, checkSecret, restart, half, askSecret>> /\ UNCHANGED Ghosts

\* The app reads the page of a video-site download again for a fresh link to the same file, when the link expired or
\* the site refused it (never for a sign-in). The read's link carries the read's cookies, memory only.
AppReadsPage ==
  /\ app = "front" /\ state = "needsLink" /\ fromRead /\ code \in {"expired", "refused"}
  /\ check = "none" /\ ask = "none" /\ ~half
  /\ check' = "same" /\ probe' \in ProbeOf("same") /\ checkSecret' = TRUE /\ restart' = FALSE
  /\ UNCHANGED Rec /\ UNCHANGED <<app, rule, tasks, half, ask, askSecret, field, resumeAfter, browser>> /\ UNCHANGED Ghosts
  /\ UNCHANGED Wait

\* ---- the engine answers ----

Same == FileOf(check) = FileOf(link)

\* Keep the bytes only when the record knew its size and the probe vouched for the file (ETag or date agree, or
\* the overlap slices equal the bytes on disk, whether or not the new link has an ETag or date), or when there are none. It reads what the probe found, in the
\* same step as the swap. The rejected "trustsUnknown" lets a record that knew no size take any link
\* (link_matches(None, None)); the rejected "sizeOnly" keeps the bytes for any link of that size.
KeepsProgress ==
  IF known
    THEN (IF DESIGN = "sizeOnly" THEN TRUE ELSE probe # "differ")
    ELSE (progress = 0 \/ DESIGN = "trustsUnknown")

\* needs_link, unchanged: the old comparison, which trusts a record that knew neither.
NeedsLinkMatches == IF known THEN Same ELSE TRUE

\* The same link pasted again on a wait whose link sent the file whole with nothing to prove it.
SameUnproven == unproven /\ check = link

\* Start over: drop the bytes and the file's facts and bind the link. The name goes too, so a transfer
\* started later (a rule clearing) probes first. The rejected "keepsName" keeps it when a rule holds the
\* download, so the transfer the rule's clearing starts never probes; the unheld path probes anyway.
WipeAndBind(held) ==
  /\ link' = check /\ secret' = checkSecret
  /\ progress' = 0 /\ part' = "none"
  /\ named' = (DESIGN = "keepsName" /\ held) /\ probed' = FALSE /\ known' = FALSE /\ bare' = FALSE /\ facts' = "none"

CheckEnds ==
  /\ check # "none" /\ ~half
  /\ check' = "none" /\ probe' = "none" /\ checkSecret' = FALSE /\ restart' = FALSE
  /\ CASE restart /\ DESIGN = "twoLocks" /\ state = "paused" ->
            \* Rejected: wipe and bind under one lock, move on under the next.
            /\ WipeAndBind(FALSE) /\ half' = TRUE
            /\ UNCHANGED <<app, state, heldBy, rule, tasks, ask, askSecret, field, resumeAfter, browser>> /\ UNCHANGED Ghosts
       [] restart /\ (state = "paused" \/ DESIGN = "noRecheck" \/ (DESIGN = "noPauseFirst" /\ state = "running")) ->
            \* Start over, one step: wipe, bind, then probe, or stay paused for the rule.
            /\ WipeAndBind(rule)
            /\ state' = IF rule THEN "paused" ELSE "running"
            /\ heldBy' = IF rule THEN "rule" ELSE heldBy
            /\ tasks' = IF rule THEN tasks ELSE tasks + (IF state = "running" THEN 1 ELSE 1 - tasks)
            /\ resumeAfter' = FALSE
            /\ UNCHANGED <<app, rule, half, ask, askSecret, field, browser>> /\ UNCHANGED Ghosts
       [] ~restart /\ state = "needsLink" /\ SameUnproven ->
            \* Resuming would only meet the same answer and wait again: it starts over on that link, one step. One you
            \* paused before the restart (`pausedBefore`) starts over paused by you, in the same step.
            /\ WipeAndBind(rule \/ pausedBefore)
            /\ state' = IF rule \/ pausedBefore THEN "paused" ELSE "running"
            /\ heldBy' = IF pausedBefore THEN "user" ELSE IF rule THEN "rule" ELSE heldBy
            /\ tasks' = IF rule \/ pausedBefore THEN 0 ELSE 1
            /\ lastNeeds' = [matched |-> TRUE, to |-> state', kept |-> FALSE, sameUnproven |-> TRUE, held |-> pausedBefore]
            /\ UNCHANGED <<app, rule, half, ask, askSecret, field, resumeAfter, browser, lost, okNoOp, legacy, deadDrop, restarted, keptPause>>
       [] ~restart /\ state = "needsLink" /\ ~SameUnproven /\ NeedsLinkMatches ->
            \* The same file queues with its bytes. One you paused before the restart (`pausedBefore`) is paused
            \* again in the same lock (`start_lock`), so the queue never starts it. The rejected "forgetsPause" runs it.
            /\ link' = check /\ secret' = checkSecret
            /\ state' = IF pausedBefore THEN "paused" ELSE "running"
            /\ heldBy' = IF pausedBefore THEN "user" ELSE heldBy
            /\ tasks' = IF pausedBefore THEN 0 ELSE 1
            /\ legacy' = (legacy \/ (~Same /\ progress > 0))
            /\ lastNeeds' = [matched |-> TRUE, to |-> state', kept |-> TRUE, sameUnproven |-> FALSE, held |-> pausedBefore]
            /\ UNCHANGED <<app, rule, progress, part, named, probed, known, bare, facts, half, ask, askSecret, field, resumeAfter, browser, lost, okNoOp, deadDrop, restarted, keptPause>>
       [] ~restart /\ state = "needsLink" /\ ~NeedsLinkMatches ->
            /\ state' = "changed"
            /\ lastNeeds' = [matched |-> FALSE, to |-> "changed", kept |-> TRUE, sameUnproven |-> FALSE, held |-> pausedBefore]
            /\ UNCHANGED <<app, heldBy, rule, link, secret, progress, part, named, probed, known, bare, facts, tasks, half, ask, askSecret, field, resumeAfter, browser, lost, okNoOp, legacy, deadDrop, restarted, keptPause>>
       [] ~restart /\ (state = "paused" \/ (DESIGN = "noPauseFirst" /\ state = "running")) /\ KeepsProgress ->
            \* The same file: new link, same bytes, back to what it was doing.
            /\ link' = check /\ secret' = checkSecret
            /\ IF (resumeAfter /\ heldBy = "user") \/ state = "running" THEN RunOrHold ELSE UNCHANGED <<state, heldBy, tasks>>
            /\ resumeAfter' = FALSE
            \* The link's own facts: a 206 with the same size and no ETag or date resumes with a plain Range, also with
            \* no bytes yet; the rejected "rangesNeedTag" (the old rule) keeps it plain only when equal bytes vouched.
            /\ facts' = CASE probe = "bytesBare" -> "ranged" [] probe \in {"validator", "bytes"} -> "tag" [] OTHER -> "none"
            /\ bare' = IF DESIGN = "rangesNeedTag" THEN (progress > 0 /\ probe = "bytesBare") ELSE probe = "bytesBare"
            /\ UNCHANGED <<app, rule, progress, part, named, probed, known, half, ask, askSecret, field, browser>> /\ UNCHANGED Ghosts
       [] ~restart /\ state = "paused" /\ ~KeepsProgress /\ DESIGN = "wipesOnMismatch" ->
            \* Rejected: drop the bytes before asking, as FILE_CHANGED does.
            /\ progress' = 0 /\ part' = "none" /\ lost' = (progress > 0)
            /\ ask' = check /\ askSecret' = checkSecret
            /\ UNCHANGED <<app, state, heldBy, rule, link, secret, named, probed, known, bare, facts, tasks, half, field, resumeAfter, browser, okNoOp, legacy, lastNeeds, deadDrop, restarted, keptPause>>
       [] ~restart /\ (state = "paused" \/ (DESIGN = "noPauseFirst" /\ state = "running")) /\ ~KeepsProgress ->
            \* Another file, or one that can't continue: nothing changes; you choose.
            /\ ask' = check /\ askSecret' = checkSecret
            /\ UNCHANGED Rec /\ UNCHANGED <<app, rule, tasks, half, field, resumeAfter, browser>> /\ UNCHANGED Ghosts
       [] OTHER ->
            \* The download changed while the link was checked (resumed, removed): refused, nothing changes.
            UNCHANGED Rec /\ UNCHANGED <<app, rule, tasks, half, ask, askSecret, field, resumeAfter, browser>> /\ UNCHANGED Ghosts
  \* Out of needs_link, the reason goes with it.
  /\ UNCHANGED fromRead
  /\ code' = IF state' = "needsLink" THEN code ELSE "none"
  /\ why' = IF state' = "needsLink" THEN why ELSE "none"
  /\ unproven' = IF state' = "needsLink" THEN unproven ELSE FALSE
  /\ pausedBefore' = IF state' = "needsLink" THEN pausedBefore ELSE FALSE

\* The rejected "twoLocks" second half: the transition, a no-op when you resumed in between.
StartOverMovesOn ==
  /\ half
  /\ half' = FALSE
  /\ IF state = "paused"
       THEN /\ state' = IF rule THEN "paused" ELSE "running"
            /\ heldBy' = IF rule THEN "rule" ELSE heldBy
            /\ tasks' = IF rule THEN 0 ELSE 1
            /\ UNCHANGED okNoOp
       ELSE /\ okNoOp' = TRUE
            /\ UNCHANGED <<state, heldBy, tasks>>
  /\ UNCHANGED <<app, rule, link, secret, progress, part, named, probed, known, bare, facts>>
  /\ UNCHANGED <<check, probe, checkSecret, restart, ask, askSecret, field, resumeAfter, browser, lost, legacy, lastNeeds, deadDrop, restarted, keptPause>>

YouKeepOld ==
  /\ app = "front" /\ ask # "none"
  /\ ask' = "none"
  /\ IF resumeAfter /\ state = "paused" /\ heldBy = "user" THEN RunOrHold ELSE UNCHANGED <<state, heldBy, tasks>>
  /\ resumeAfter' = FALSE
  /\ UNCHANGED <<app, rule, link, secret, progress, part, named, probed, known, bare, facts>>
  /\ UNCHANGED <<check, probe, checkSecret, restart, half, askSecret, field, browser>> /\ UNCHANGED Ghosts

\* "Start over with this link": the link the choice names.
YouStartOver ==
  /\ app = "front" /\ ask # "none" /\ check = "none" /\ ~half
  /\ check' = ask /\ probe' = "none" /\ checkSecret' = askSecret /\ restart' = TRUE /\ ask' = "none"
  /\ keptPause' = FALSE
  /\ UNCHANGED Rec /\ UNCHANGED <<app, rule, tasks, half, askSecret, field, resumeAfter, browser>> /\ UNCHANGED NotYou

\* Start over on the card of a download waiting for a new link (Retry from needs_link): the bytes go and the link it
\* has is probed from 0, in one step, or it pauses while a rule holds it. Lean: only for a wait whose link sent the
\* file whole with nothing to prove it (`unproven`), whose link is saved whole (not a browser link with cookies, not a
\* video-site read's), so the probe can work. The rejected "startOverAnyWait" offers it on any wait with bytes, so a
\* link that ran out or lost its secret is probed after the bytes are gone.
YouStartOverWaiting ==
  /\ app = "front" /\ state = "needsLink" /\ progress = 1
  /\ DESIGN = "startOverAnyWait" \/ (unproven /\ ~secret /\ ~fromRead)
  /\ progress' = 0 /\ part' = "none" /\ named' = FALSE /\ probed' = FALSE /\ known' = FALSE /\ bare' = FALSE /\ facts' = "none"
  /\ RunOrHold
  /\ deadDrop' = (deadDrop \/ ~unproven \/ secret \/ fromRead)
  /\ unproven' = FALSE /\ code' = "none" /\ why' = "none" /\ pausedBefore' = FALSE /\ UNCHANGED fromRead
  /\ keptPause' = FALSE
  /\ UNCHANGED <<app, rule, link, secret>> /\ UNCHANGED Ui /\ UNCHANGED <<lost, okNoOp, legacy, lastNeeds, restarted>>

\* Restart on the FILE_CHANGED error, as before: from 0, and the link is probed again, so it resumes as its probe says.
YouRestart ==
  /\ app = "front" /\ state = "changed"
  /\ state' = "running" /\ tasks' = 1 /\ progress' = 0 /\ part' = "none"
  /\ bare' = BareFor(facts)
  /\ keptPause' = FALSE
  /\ UNCHANGED <<app, heldBy, rule, link, secret, named, probed, known, facts>> /\ UNCHANGED Ui /\ UNCHANGED NotYou

\* Pause all, and Stop Maglev's own pause before Maglev stops (EngineHost.pauseAll, specs/service-restart), one step under
\* Rust's lock for this download: a running one, or one a rule holds, is paused by you; one waiting for its link gets the
\* saved mark (Rust's pause of a `needs_link` download), so the link the app reads again from its page leaves it paused.
\* Stop Maglev is this step and then Maglev closing (AndroidKillsMaglev); the stop holds its lock from one to the other,
\* so the model, which lets other steps fall between them, only allows more. The rejected "pauseAllSkipsWaiting" pauses
\* only what runs or a rule holds, as the code did before: the wait keeps no mark. The ghost `keptPause` follows the wait
\* only: a running download paused here is paused as by YouPause, and a Start over you tapped before may still land.
YouPauseAll ==
  /\ app = "front"
  /\ \/ /\ (state = "running" \/ (state = "paused" /\ heldBy = "rule"))
        /\ state' = "paused" /\ heldBy' = "user" /\ tasks' = 0
        /\ UNCHANGED <<pausedBefore, keptPause>>
     \/ /\ state = "needsLink"
        /\ pausedBefore' = (pausedBefore \/ DESIGN # "pauseAllSkipsWaiting")
        /\ UNCHANGED <<state, heldBy, tasks>>
        /\ keptPause' = TRUE
  /\ UNCHANGED <<app, rule, link, secret, progress, part, named, probed, known, bare, facts>>
  /\ UNCHANGED <<fromRead, code, why, unproven>> /\ UNCHANGED Ui /\ UNCHANGED NotYou

\* Resume, Resume all or Start all on a download waiting for its link with a pause kept for it: the mark goes, saved
\* (Rust's resume of a `needs_link` download, under the lock the link is taken in), and the link it takes next runs it.
\* Nothing runs before that link.
YouResumeWaiting ==
  /\ app = "front" /\ state = "needsLink" /\ pausedBefore
  /\ pausedBefore' = FALSE /\ keptPause' = FALSE
  /\ UNCHANGED Rec /\ UNCHANGED <<app, rule, tasks>>
  /\ UNCHANGED <<fromRead, code, why, unproven>> /\ UNCHANGED Ui /\ UNCHANGED NotYou

\* ---- Android ----

\* Android closes Maglev: every transfer and everything in memory is gone.
\* The rejected "savesPending" keeps the browser hand-off and the resume-after on disk.
MemoryGoes ==
  /\ app = "front"
  /\ app' = "closed" /\ tasks' = 0
  /\ check' = "none" /\ probe' = "none" /\ checkSecret' = FALSE /\ restart' = FALSE /\ half' = FALSE
  /\ ask' = "none" /\ askSecret' = FALSE /\ field' = "none"
  /\ IF DESIGN = "savesPending" THEN UNCHANGED <<resumeAfter, browser>> ELSE resumeAfter' = FALSE /\ browser' = FALSE
  /\ UNCHANGED <<state, heldBy, rule, link, secret, progress, part, named, probed, known, bare, facts>> /\ UNCHANGED Ghosts

AndroidKillsMaglev == MemoryGoes

\* Stop Maglev found no engine, or the engine refused a pause: what ran is saved running, the pause is owed to the next
\* start (stop_pending), and Maglev stops (specs/service-restart).
YouStopUnpaused ==
  /\ MemoryGoes
  /\ stopOwed' = TRUE
  /\ UNCHANGED Wait

\* You open Maglev again. A link that needed a browser cookie lost it with the process (SecretsLost):
\* the download waits for a new link with its bytes. Otherwise what ran runs and what was paused stays paused.
\* The reason is a sign-in, except for a link from a video-site read, which has expired: the app reads its page
\* again. One already waiting gets the same reason again, except one waiting as an expired link, which keeps it (and
\* its `unproven` mark): the link failed, not a sign-in. The rejected "readLostAsSignIn" calls both a sign-in.
\* One you paused keeps the pause as a saved mark while it waits (`pausedBefore`, `resume_paused` in restore). The
\* rejected "forgetsPause" keeps it only for a debrid link (none here), as the code did before.
\* A pause a stop owes (`stopOwed`) runs in the same start, before anything can start (runPendingStop under Rust's
\* startup hold; a pause that fails keeps that hold, specs/service-restart): what runs, or a rule holds, is paused by
\* you, and a download the restart sent to wait for its link gets the mark (Rust's pause of a `needs_link` download).
\* The rejected "stopSkipsWaiting" pauses only what runs, as Pause all does, so the wait keeps no mark.
YouOpenMaglev ==
  /\ app = "closed"
  /\ app' = "front"
  /\ UNCHANGED unproven
  /\ LET lostLink == secret /\ state \in {"running", "paused", "needsLink"} /\ ~(state = "needsLink" /\ code = "expired")
         restored == IF lostLink THEN "needsLink" ELSE state
         pausesIt == stopOwed /\ (restored = "running" \/ (restored = "paused" /\ heldBy = "rule"))
     IN /\ state' = IF pausesIt THEN "paused" ELSE restored
        /\ heldBy' = IF pausesIt THEN "user" ELSE heldBy
        /\ tasks' = IF state' = "running" THEN 1 ELSE 0
        /\ code' = IF ~lostLink THEN code ELSE IF fromRead /\ DESIGN # "readLostAsSignIn" THEN "expired" ELSE "auth"
        /\ why' = IF lostLink THEN "restart" ELSE why
        /\ pausedBefore' = \/ pausedBefore
                           \/ (lostLink /\ state = "paused" /\ heldBy = "user" /\ DESIGN # "forgetsPause")
                           \/ (stopOwed /\ restored = "needsLink" /\ DESIGN # "stopSkipsWaiting")
  /\ keptPause' = (keptPause \/ stopOwed \/ (state = "paused" /\ heldBy = "user"))
  /\ stopOwed' = FALSE
  /\ UNCHANGED fromRead
  /\ UNCHANGED <<rule, link, secret, progress, part, named, probed, known, bare, facts>> /\ UNCHANGED Ui /\ UNCHANGED NotYou

\* The actions that never move a download into or out of needs_link leave its reason alone.
KeepsWait ==
  \/ Probe \/ ResumeFromZero \/ RuleHolds \/ RuleClears
  \/ YouPause \/ YouResume \/ YouTapUpdateOnRunning
  \/ \E l \in Links : YouGiveLink(l) \/ YouUseFoundLink(l) \/ YouEditField(l)
  \/ YouOpenPage \/ YouLeave \/ StartOverMovesOn
  \/ YouKeepOld \/ YouStartOver \/ YouRestart
  \/ AndroidKillsMaglev

\* The bytes stay one answer's own only while that transfer runs on: a step that stops it or drops the bytes ends it.
KeepsFresh == fresh' = (fresh /\ tasks >= 1 /\ tasks' >= 1 /\ progress' = 1)

Next ==
  \/ /\ \/ KeepsWait /\ UNCHANGED Wait /\ UNCHANGED stopOwed
        \/ (LinkExpires \/ CheckEnds \/ AppReadsPage \/ YouStartOverWaiting) /\ UNCHANGED stopOwed
        \/ (YouPauseAll \/ YouResumeWaiting) /\ UNCHANGED stopOwed
        \/ YouOpenMaglev \/ YouStopUnpaused
     /\ KeepsFresh /\ UNCHANGED wrongChanged
  \* Write is the answer that wrote the bytes; ResumeWrite is a reconnect, so what follows is stitched.
  \/ ((Write /\ fresh' = TRUE) \/ (ResumeWrite /\ fresh' = FALSE)) /\ UNCHANGED Wait /\ UNCHANGED <<stopOwed, wrongChanged>>
  \/ Finish /\ UNCHANGED Wait /\ UNCHANGED stopOwed

Spec == Init /\ [][Next]_vars

\* ---- Rules ----

\* At most one transfer writes the part file.
OneWriter == tasks <= 1

\* Only a running download has a transfer.
WriterOnlyWhenRunning == tasks > 0 => state = "running"

\* The bytes on disk belong to the file the link points at (needs_link's old comparison excepted, see README).
PartMatchesLink == legacy \/ part \in {"none", FileOf(link)}

\* Progress is never lost to a link you didn't choose: only Start over (with a link, or on the card of a wait whose
\* link can't prove its bytes), Restart, and pasting again the same link that sent the file whole drop it. None of
\* those sets `lost`; only the rejected "wipesOnMismatch" does.
ProgressKeptOnMismatch == ~lost

\* The choice is only open on a paused download, never on needs_link.
ChoiceOnlyForPaused == ask # "none" => state = "paused"

\* The choice names the link on screen, so Start over binds the link you see.
ChoiceMatchesField == ask # "none" => ask = field

\* A transfer that can write has probed its link: never a started-over record downloading unprobed.
WriteNeedsProbe == (state = "running" /\ tasks >= 1 /\ named) => probed

\* Start over never answers OK without moving the download on.
StartOverTookEffect == ~okNoOp

\* When Android closes Maglev, nothing is left waiting: no check, choice, hand-off or resume-after.
NothingPendingWhenClosed ==
  app = "closed" => check = "none" /\ ask = "none" /\ ~browser /\ ~resumeAfter /\ ~half

\* A video-site download that lost its link to a restart waits as an expired link, never a sign-in, and an expired
\* one is always read again: the read can start whenever nothing else is being checked or asked.
ExpiredReadLinkIsRead ==
  /\ (state = "needsLink" /\ fromRead /\ why = "restart") => code = "expired"
  /\ (app = "front" /\ state = "needsLink" /\ fromRead /\ code = "expired" /\ check = "none" /\ ask = "none" /\ ~half)
       => ENABLED AppReadsPage

\* needs_link behaves as it did: the same file queues with its bytes, another file is FILE_CHANGED with its bytes.
\* The one exception: the same link pasted again on a wait whose link sent the file whole with nothing to prove it
\* starts over (to a probe, or a pause for a rule) and drops the bytes. A download you paused before the restart
\* takes the same file's link with its bytes and stays paused.
NeedsLinkUnchanged ==
  /\ (lastNeeds.matched /\ lastNeeds.kept) => lastNeeds.to = IF lastNeeds.held THEN "paused" ELSE "running"
  /\ (lastNeeds.to # "none" /\ ~lastNeeds.matched) => lastNeeds.to = "changed"
  /\ ~lastNeeds.kept => lastNeeds.sameUnproven

\* Only a wait for a new link with bytes carries the mark, and it reads as an expired link, also after a restart.
UnprovenWaitsWithBytes == unproven => (state = "needsLink" /\ code = "expired" /\ progress = 1)

\* Start over on the card never drops bytes for a link that can't be shown to answer: a wait that is not `unproven`
\* (a page, a 404, a sign-in), a browser link with cookies, a video-site read's link.
StartOverNeedsAWorkingLink == ~deadDrop

\* A link that answers a range request with its total size never starts over from byte 0 for lack of an ETag or date.
RangedLinkResumes == ~restarted

\* A download you had paused (Stop Maglev pauses the same way) when Maglev opens again, or paused with Pause all or Stop
\* Maglev, runs only when you start it: not when the app reads its page again for the link it waits for.
PausedByYouStaysPaused == keptPause => state # "running"

\* The mark that keeps your pause lives only while the download waits for its link.
PauseMarkOnlyWhileWaiting == pausedBefore => state = "needsLink"

\* A finished file is called changed only for other bytes: a link that refuses the end check or sends a page waits for a
\* new link with every byte instead.
ChangedMeansOtherBytes == ~wrongChanged
=============================================================================

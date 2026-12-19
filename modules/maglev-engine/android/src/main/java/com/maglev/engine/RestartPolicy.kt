package com.maglev.engine

/**
 * Pure decision for a sticky (headless) service restart. No android.* imports.
 *
 * The persisted intent always wins: a user shutdown, a user "pause all" and a schedule pause keep the service
 * stopped. [RestartInput.activeTorrents] is the count of transfers that are busy or paused by a rule. A transfer
 * is a torrent or a link download, and a link download paused as "offline" counts too.
 * [UNKNOWN_COUNT] means the engine has not been started yet, so the count cannot veto a restart.
 */
data class RestartInput(
    val userShutdown: Boolean,
    val userPausedAll: Boolean,
    val scheduleHeld: Boolean,
    val activeTorrents: Int,
)

sealed class RestartDecision {
    object Resume : RestartDecision() {
        override fun toString() = "Resume"
    }

    object StayStopped : RestartDecision() {
        override fun toString() = "StayStopped"
    }
}

/** What a Stop Maglev tap does. The notification's button and the Settings row take the same path. */
enum class StopAction {
    /** The engine runs: pause everything, then stop. */
    PauseNow,

    /**
     * No engine (the process was dead): starting one just to pause would first resume what was saved as running, maybe
     * over mobile data. Save the stop instead; the next engine start pauses before anything runs.
     */
    PauseOnNextStart,

    /** Maglev is already stopped by you and not started since: a second tap must not bring the service back. */
    Ignore,
}

/** Pure decisions for Stop Maglev and what it holds back afterwards. No android.* imports. */
object StopPolicy {
    /**
     * Decided under the lifecycle lock, after the tap was let through (a tap while another stop runs never gets here).
     * [userShutdown] is cleared by everything that starts Maglev again (opening it, Resume all, a feed match's notice),
     * so a tap on a Maglev that is starting is never taken for one on a stopped Maglev.
     */
    fun onStopTap(engineRunning: Boolean, userShutdown: Boolean): StopAction = when {
        engineRunning -> StopAction.PauseNow
        userShutdown -> StopAction.Ignore
        else -> StopAction.PauseOnNextStart
    }

    /**
     * Whether a feed drain leaves its matches queued (with their "Tap to download" notice) instead of adding them. Only
     * Stop Maglev holds them: while it runs, even with the engine still up (a match added between its pause and its
     * shutdown would be saved as running and start on the next open), and after it while no engine runs. Pause all, the
     * schedule and the rules hold transfers, not new matches. A tap on the notice is the user starting Maglev again.
     */
    fun holdsFeedMatches(engineRunning: Boolean, stopping: Boolean, userShutdown: Boolean, byUser: Boolean): Boolean =
        !byUser && (stopping || (!engineRunning && userShutdown))
}

object RestartPolicy {
    const val UNKNOWN_COUNT = -1

    fun decide(input: RestartInput): RestartDecision = when {
        input.userShutdown || input.userPausedAll || input.scheduleHeld -> RestartDecision.StayStopped
        input.activeTorrents == 0 -> RestartDecision.StayStopped
        else -> RestartDecision.Resume
    }
}

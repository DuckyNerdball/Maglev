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

    /** A stop is already running, or Maglev is already stopped: a second tap must not bring the service back. */
    Ignore,
}

/** Pure decisions for Stop Maglev and what it holds back afterwards. No android.* imports. */
object StopPolicy {
    fun onStopTap(engineRunning: Boolean, stopping: Boolean, userShutdown: Boolean): StopAction = when {
        stopping -> StopAction.Ignore
        engineRunning -> StopAction.PauseNow
        userShutdown -> StopAction.Ignore
        else -> StopAction.PauseOnNextStart
    }

    /**
     * Whether a feed drain leaves its matches queued (with their "Tap to download" notice) instead of starting the engine.
     * Only Stop Maglev holds them, and only while no engine runs: Pause all, the schedule and the rules hold transfers,
     * not new matches, and a running engine simply takes the add. A tap on the notice is the user starting Maglev again.
     */
    fun holdsFeedMatches(engineRunning: Boolean, stopping: Boolean, userShutdown: Boolean, byUser: Boolean): Boolean =
        !byUser && !engineRunning && (stopping || userShutdown)
}

object RestartPolicy {
    const val UNKNOWN_COUNT = -1

    fun decide(input: RestartInput): RestartDecision = when {
        input.userShutdown || input.userPausedAll || input.scheduleHeld -> RestartDecision.StayStopped
        input.activeTorrents == 0 -> RestartDecision.StayStopped
        else -> RestartDecision.Resume
    }
}

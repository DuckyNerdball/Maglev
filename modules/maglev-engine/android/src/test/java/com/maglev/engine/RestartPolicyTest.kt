package com.maglev.engine

import org.junit.Assert.assertEquals
import org.junit.Test

class RestartPolicyTest {
    private fun d(shutdown: Boolean = false, pausedAll: Boolean = false, held: Boolean = false, active: Int = 1) =
        RestartPolicy.decide(RestartInput(shutdown, pausedAll, held, active))

    @Test fun resumesWithActiveTorrents() = assertEquals(RestartDecision.Resume, d())
    @Test fun resumesWhenCountUnknown() = assertEquals(RestartDecision.Resume, d(active = RestartPolicy.UNKNOWN_COUNT))
    @Test fun userShutdownStaysStopped() = assertEquals(RestartDecision.StayStopped, d(shutdown = true))
    @Test fun userPausedAllStaysStopped() = assertEquals(RestartDecision.StayStopped, d(pausedAll = true))
    @Test fun scheduleHeldStaysStopped() = assertEquals(RestartDecision.StayStopped, d(held = true))
    @Test fun nothingActiveStaysStopped() = assertEquals(RestartDecision.StayStopped, d(active = 0))
    @Test fun intentBeatsActiveCount() = assertEquals(RestartDecision.StayStopped, d(shutdown = true, pausedAll = true, held = true, active = 9))

    @Test fun stopWithTheEngineUpPausesNow() {
        assertEquals(StopAction.PauseNow, StopPolicy.onStopTap(engineRunning = true, userShutdown = false))
        // The engine runs, whatever the saved flag says: something started it again, and this tap pauses that.
        assertEquals(StopAction.PauseNow, StopPolicy.onStopTap(engineRunning = true, userShutdown = true))
    }

    @Test fun stopWithNoEngineNeverStartsOneAndPausesOnTheNextStart() =
        assertEquals(StopAction.PauseOnNextStart, StopPolicy.onStopTap(engineRunning = false, userShutdown = false))

    @Test fun aTapOnceMaglevIsStoppedDoesNothing() =
        assertEquals(StopAction.Ignore, StopPolicy.onStopTap(engineRunning = false, userShutdown = true))

    @Test fun onlyStopMaglevHoldsFeedMatches() {
        // A feed check after Stop Maglev, with no engine: the matches wait for the user.
        assertEquals(true, StopPolicy.holdsFeedMatches(engineRunning = false, stopping = false, userShutdown = true, byUser = false))
        assertEquals(true, StopPolicy.holdsFeedMatches(engineRunning = false, stopping = true, userShutdown = false, byUser = false))
        // Pause all or the schedule (no user_shutdown) never hold a match back.
        assertEquals(false, StopPolicy.holdsFeedMatches(engineRunning = false, stopping = false, userShutdown = false, byUser = false))
        // A running engine takes the add, even with the flag still set.
        assertEquals(false, StopPolicy.holdsFeedMatches(engineRunning = true, stopping = false, userShutdown = true, byUser = false))
        // While a stop runs the engine is still up between its pause and its shutdown: a match added then would be
        // saved as running and start on the next open, so it waits.
        assertEquals(true, StopPolicy.holdsFeedMatches(engineRunning = true, stopping = true, userShutdown = false, byUser = false))
        assertEquals(false, StopPolicy.holdsFeedMatches(engineRunning = true, stopping = true, userShutdown = false, byUser = true))
        // Tapping "Tap to download" is the user starting Maglev again.
        assertEquals(false, StopPolicy.holdsFeedMatches(engineRunning = false, stopping = false, userShutdown = true, byUser = true))
    }
}

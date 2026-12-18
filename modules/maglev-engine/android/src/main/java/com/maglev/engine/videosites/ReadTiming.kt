package com.maglev.engine.videosites

import android.os.SystemClock
import android.util.Log

/**
 * One grep-friendly line per stage of a video-site read, under the log tag the peek and read totals already use, so
 * `adb logcat -s MaglevVideo` shows where the seconds go. Host only: a link can name a private video, and nothing here
 * ever holds a cookie. Each line costs one clock read and one log call.
 */
internal object ReadTiming {
    fun now(): Long = SystemClock.elapsedRealtime()

    /** `read#<n> host=<host> stage=<stage> ms=<ms>`, with [extra] (already `key=value` words) after it. */
    fun mark(id: String, host: String?, stage: String, began: Long, extra: String = "") {
        Log.i(YouTubePeek.TIMING_TAG, "read#$id host=${host ?: "?"} stage=$stage ms=${now() - began}${if (extra.isEmpty()) "" else " $extra"}")
    }
}

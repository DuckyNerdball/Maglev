package com.maglev.engine

import android.app.Activity
import android.content.Context
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.view.ViewTreeObserver
import android.window.SplashScreenView
import androidx.annotation.RequiresApi
import expo.modules.core.interfaces.ReactActivityLifecycleListener
import org.json.JSONArray
import org.json.JSONObject

/**
 * Makes sure the launch splash can never stay up for good, whatever happens in JavaScript.
 *
 * The app keeps the splash up (preventAutoHideAsync) until app/_layout.tsx hides it, which it does within 15 s even when
 * the engine never answers. A render error that a boundary catches above that code, a blocked JS thread, or a JS start
 * that never finishes would leave the splash there forever, over an app that is otherwise alive.
 *
 * How expo-splash-screen holds it (SDK 58, node_modules/expo-splash-screen/android/src/main/java/expo/modules/splashscreen/
 * SplashScreenManager.kt): a pre-draw listener on the content view cancels every draw of the window while its flag is
 * set, and SplashScreenManager.hide() clears the flag. On Android 12 and later the system then hands its splash over as a
 * SplashScreenView in the decor view, which the exit listener fades out and removes.
 *
 * So once the activity has been in front for [STALL_MS] without drawing once, this clears the flag itself. expo-splash-screen
 * comes to the app as a prebuilt library that this module can't compile against, so hide() is reached by name (kept by
 * consumer-rules.pro). And if a
 * SplashScreenView is still in the window then (a hand-off nobody removed), it removes it. Each case is written to
 * [SplashNotes], which JS moves into the crash log (utils/crashLog.ts), so the crash report shows it.
 *
 * One instance per activity, made by MaglevEnginePackage. Every callback runs on the main thread.
 */
class SplashWatchdog : ReactActivityLifecycleListener {
    private val main = Handler(Looper.getMainLooper())
    private var drawn = false
    private var watched: View? = null
    private var listening = false
    private var pending: Runnable? = null

    private val onDraw = ViewTreeObserver.OnDrawListener {
        if (!drawn) {
            drawn = true
            // Android refuses to remove a draw listener from inside onDraw.
            main.post { stopWatching() }
        }
    }

    override fun onCreate(activity: Activity, savedInstanceState: Bundle?) {
        val decor = activity.window?.decorView ?: return
        watched = decor
        // Listen on the window's own observer, which exists from attach on, rather than on the stand-in observer a view
        // has before attach: no draw can come before attach, and nothing depends on how the stand-in is carried over.
        if (decor.isAttachedToWindow) {
            startWatching(decor)
        } else {
            decor.addOnAttachStateChangeListener(object : View.OnAttachStateChangeListener {
                override fun onViewAttachedToWindow(v: View) {
                    v.removeOnAttachStateChangeListener(this)
                    if (watched === v && !drawn) startWatching(v)
                }

                override fun onViewDetachedFromWindow(v: View) = Unit
            })
        }
    }

    // Counted from each return to the front: a splash behind another app is nobody's problem yet.
    override fun onResume(activity: Activity) {
        cancel()
        val check = Runnable { check(activity) }
        pending = check
        main.postDelayed(check, STALL_MS)
    }

    override fun onPause(activity: Activity) = cancel()

    override fun onDestroy(activity: Activity) {
        cancel()
        stopWatching()
    }

    private fun check(activity: Activity) {
        pending = null
        if (activity.isFinishing || activity.isDestroyed) return
        var note: String? = null
        // A splash that could not be hidden is a stuck app, which About counts as a crash. The other notes are slow starts.
        var stuck = false
        if (!drawn) {
            val hidden = hideSplash()
            activity.window?.decorView?.invalidate()
            stuck = !hidden
            note = if (hidden) "Splash still up after ${STALL_MS / 1000} s" else "Splash still up after ${STALL_MS / 1000} s, and it couldn't be hidden"
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && removeLeftSplash(activity)) {
            note = note ?: "Splash left over the app after ${STALL_MS / 1000} s"
        }
        note?.let { SplashNotes.add(activity.applicationContext, it, stuck) }
    }

    /** expo.modules.splashscreen.SplashScreenManager.hide(): clears the flag that holds the splash. False when it can't be reached. */
    private fun hideSplash(): Boolean = try {
        val manager = Class.forName("expo.modules.splashscreen.SplashScreenManager")
        manager.getMethod("hide").invoke(manager.getField("INSTANCE").get(null))
        true
    } catch (e: Exception) {
        false
    }

    @RequiresApi(Build.VERSION_CODES.S)
    private fun removeLeftSplash(activity: Activity): Boolean {
        val decor = activity.window?.decorView as? ViewGroup ?: return false
        var removed = false
        for (i in decor.childCount - 1 downTo 0) {
            val child = decor.getChildAt(i)
            if (child is SplashScreenView) {
                child.remove()
                removed = true
            }
        }
        return removed
    }

    private fun cancel() {
        pending?.let { main.removeCallbacks(it) }
        pending = null
    }

    private fun startWatching(v: View) {
        try {
            v.viewTreeObserver.addOnDrawListener(onDraw)
            listening = true
        } catch (e: IllegalStateException) {
            // No live observer: the window is going away.
        }
    }

    private fun stopWatching() {
        val v = watched ?: return
        watched = null
        if (!listening) return
        listening = false
        try {
            v.viewTreeObserver.removeOnDrawListener(onDraw)
        } catch (e: IllegalStateException) {
            // The window is already gone, and its listeners with it.
        }
    }

    companion object {
        /**
         * The app's own 15 s engine wait (app/_layout.tsx) starts only once its navigation has mounted, which on a slow
         * phone's first start after an update comes well after the activity resumes. This counts from the resume, so it
         * leaves 15 s more for that late start and never cuts the app's own wait short.
         */
        const val STALL_MS = 30_000L
    }
}

/**
 * What the splash check saw, kept until JS takes it (MaglevDebug.takeStartupNotes). JS may not be running when the note
 * is made, so it waits here, across restarts, and reaches the crash log on the next start.
 */
object SplashNotes {
    private const val PREFS = "maglev_startup_notes"
    private const val KEY = "notes"
    private const val MAX = 5

    @Synchronized
    fun add(c: Context, message: String, stuck: Boolean = false) {
        try {
            val prefs = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            val old = JSONArray(prefs.getString(KEY, null) ?: "[]")
            val next = JSONArray()
            for (i in maxOf(0, old.length() - (MAX - 1)) until old.length()) next.put(old.get(i))
            next.put(JSONObject().put("time", System.currentTimeMillis()).put("version", versionName(c)).put("message", message).put("stuck", stuck))
            // commit, not apply: the app may be killed soon after, when the user gives up on it.
            prefs.edit().putString(KEY, next.toString()).commit()
        } catch (e: Exception) {
            // A note that can't be kept must not break the start it reports on.
        }
    }

    /** The waiting notes as a JSON array, then none. "[]" when there are none or they can't be read. */
    @Synchronized
    fun take(c: Context): String = try {
        val prefs = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY, null)
        if (raw == null) {
            "[]"
        } else {
            prefs.edit().remove(KEY).commit()
            raw
        }
    } catch (e: Exception) {
        "[]"
    }

    private fun versionName(c: Context): String = try {
        c.packageManager.getPackageInfo(c.packageName, 0).versionName ?: ""
    } catch (e: Exception) {
        ""
    }
}

package com.maglev.engine.debug

import android.content.Context
import com.maglev.engine.util.Json
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * The calls the debug hooks and the start-up notes need, in a module of their own: MaglevEngineModule's definition is already at the JVM's
 * method size limit. Register it in modules/maglev-engine/expo-module.config.json.
 */
class MaglevDebugModule : Module() {
    private val context: Context?
        get() = appContext.reactContext?.applicationContext

    override fun definition() = ModuleDefinition {
        Name("MaglevDebug")

        // A debug action for the app (see DebugActions). JS listens only in pull request builds.
        // debugUiRefresh: a dump asks JS for the screen state as it is now.
        Events("debugAction", "debugUiRefresh")
        OnCreate {
            DebugActions.toApp = { body -> sendEvent("debugAction", body) }
            DebugActions.refreshApp = { sendEvent("debugUiRefresh", emptyMap<String, Any?>()) }
        }
        OnDestroy {
            DebugActions.toApp = null
            DebugActions.refreshApp = null
            DebugActions.appReady = false
        }

        // How much debugging this build carries (see PrDebugHooks.level): 0 in the released app. JS reads it once.
        Function("debugLevel") { context?.let { PrDebugHooks.level(it) } ?: 0 }

        // JS sends the screen state (on every change at level 2, when a dump asks at level 1); PrDebugHooks drops it at level 0.
        Function("setUiTrace") { json: String ->
            context?.let { PrDebugHooks.setUi(it, json) }
        }

        // JS sends its settings after a dump asked for the state; this also lets the waiting dump go on.
        Function("setAppSettings") { json: String ->
            context?.let { PrDebugHooks.setAppSettings(it, json) }
        }

        // JS says its action handler is listening, so a debug action is not sent into nothing.
        Function("debugActionsReady") { ready: Boolean ->
            DebugActions.appReady = ready && (context?.let { PrDebugHooks.enabled(it) } ?: false)
        }

        // "Test this download's connection" on a found file (ConnectionTest), pull request builds only. On a thread of its
        // own: four requests can take a minute and must not hold the module's queue.
        AsyncFunction("testConnection") { url: String, optionsJson: String, promise: Promise ->
            val c = context
            if (c == null) {
                promise.resolve(Json.failure("ENGINE_UNAVAILABLE", "The app isn't ready"))
            } else {
                Thread({
                    val out = try {
                        ConnectionTest.run(c, url, optionsJson)
                    } catch (t: Throwable) {
                        Json.failure("INTERNAL", t.message ?: "The test failed")
                    }
                    promise.resolve(out)
                }, "maglev-connection-test").start()
            }
        }

        // Notes the splash check (SplashWatchdog.kt) wrote, as a JSON array, once: JS puts them in the crash log. Every build.
        Function("takeStartupNotes") { context?.let { com.maglev.engine.SplashNotes.take(it) } ?: "[]" }

        // JS's answer to an action: ok, an error text, and a JSON object as text. Ignored outside pull request builds.
        Function("debugActionDone") { id: String, ok: Boolean, error: String?, resultJson: String? ->
            context?.let { if (PrDebugHooks.enabled(it)) DebugActions.finishFromApp(it, id, ok, error, resultJson) }
        }
    }
}

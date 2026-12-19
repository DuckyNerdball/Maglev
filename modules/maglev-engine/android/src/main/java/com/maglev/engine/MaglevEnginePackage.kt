package com.maglev.engine

import android.content.Context
import expo.modules.core.interfaces.Package
import expo.modules.core.interfaces.ReactActivityLifecycleListener

/**
 * Hooks into the main activity's lifecycle. Expo autolinking finds it by its file name (ending in Package.kt) and the
 * import of expo.modules.core.interfaces.Package (node_modules/expo-modules-autolinking/build/platforms/android/android.js),
 * so it needs no entry in expo-module.config.json.
 */
class MaglevEnginePackage : Package {
    override fun createReactActivityLifecycleListeners(activityContext: Context?): List<ReactActivityLifecycleListener> =
        listOf(SplashWatchdog())
}

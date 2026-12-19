package com.maglev.engine.service

enum class TileUiState { ACTIVE, INACTIVE }

enum class TileTap { PAUSE_ALL, RESUME_ALL, OPEN_APP }

/** What the Quick Settings tile shows and does for a [TransferSummary]. Pure, no Android types. */
data class TileModel(val state: TileUiState, val subtitle: String, val tapAction: TileTap) {
    companion object {
        /** A null summary means the engine is not running. */
        fun from(s: TransferSummary?): TileModel {
            if (s == null) return TileModel(TileUiState.INACTIVE, "No transfers", TileTap.OPEN_APP)
            if (s.busy > 0) {
                val subtitle = when {
                    s.downloading > 0 -> "${s.downloading} downloading · ${Notifications.speed(s.downBps)}"
                    s.seeding > 0 -> "Seeding ${s.seeding}"
                    s.streaming && s.initializing == 0 && s.checking == 0 && s.queued == 0 -> "Streaming"
                    s.lookingForInfo -> "Looking for info"
                    s.checking > 0 -> "Checking files"
                    else -> "Waiting for a free slot"
                }
                return TileModel(TileUiState.ACTIVE, subtitle, TileTap.PAUSE_ALL)
            }
            val paused = s.pausedByUser + s.pausedByRules + s.pausedBySchedule
            // Rows added with Add to queue start in the app only, so the tile opens it instead of offering Resume all.
            if (paused == 0 && s.notStarted > 0) return TileModel(TileUiState.INACTIVE, "${s.notStarted} not started", TileTap.OPEN_APP)
            if (paused == 0) return TileModel(TileUiState.INACTIVE, "No transfers", TileTap.OPEN_APP)
            val subtitle = when {
                s.pausedByUser == 0 && s.pausedByRules > 0 -> when (s.ruleReason) {
                    "battery" -> "Battery low"
                    "charging_only" -> "Waiting for charger"
                    "network_unvalidated" -> "Waiting for internet"
                    "vpn_required" -> "Waiting for VPN"
                    "seed_metered" -> "Seeding waits for Wi-Fi"
                    else -> "Waiting for Wi-Fi"
                }
                s.pausedByUser == 0 && s.pausedBySchedule > 0 -> "Scheduled pause"
                else -> "Paused"
            }
            return TileModel(TileUiState.INACTIVE, subtitle, TileTap.RESUME_ALL)
        }
    }
}

package com.maglev.engine.service

import android.content.Context
import com.maglev.engine.EngineHost
import com.maglev.engine.util.Json

/**
 * Which transfers were added with Add to queue and have not been started since. The engine only knows "paused by you",
 * which a Pause all on a row still waiting its turn looks exactly like, so the mark is kept here: the keys (`t:<id>`,
 * `d:<id>`) in SharedPreferences, put on the list rows as `not_started`.
 *
 * It is set after an add that asked for it, and cleared when the item is started by hand or removed. Maglev dying
 * between the add and the save leaves an ordinary paused row, which is safe: nothing starts by itself.
 *
 * Adds, taps and the poll run on different threads, so every read and write of the set holds [lock].
 *
 * An add is two writes in two places: Rust saves the item paused, then this set marks it. [held] gives the add, a start
 * by hand, a removal and Resume all one lock over both, so Resume all never reads the list between the two writes and
 * finds an unmarked paused item to start.
 */
object NotStarted {
    private const val KEY = "not_started"

    /**
     * How many polls in a row a marked id may be missing before its mark goes. Removing an item clears the mark at
     * once; this only sweeps what was lost another way. It is long because the list is short of torrents while the
     * engine loads them at start, and while it opens its session again after a network rule.
     */
    private const val MISSED_POLLS = 120

    private val lock = Any()
    private var keys: Set<String>? = null
    private val missed = HashMap<String, Int>()

    /** Goes up with every add. A poll compares it, so a list read before an add can't judge the item the add made. */
    private var adds = 0L

    private fun prefs(c: Context) = c.applicationContext.getSharedPreferences(EngineHost.PREFS, Context.MODE_PRIVATE)

    private fun load(c: Context): Set<String> =
        keys ?: (prefs(c).getStringSet(KEY, null)?.toSet() ?: emptySet()).also { keys = it }

    private fun save(c: Context, next: Set<String>, durable: Boolean = false) {
        keys = next
        val edit = prefs(c).edit().putStringSet(KEY, HashSet(next))
        // `apply()` writes a moment later, and Android may close Maglev first.
        if (durable) edit.commit() else edit.apply()
    }

    /**
     * Runs [block] under the lock every read and write of the marks takes, so a caller can do Rust's part and the
     * mark as one step. It may call the engine, but never anything that waits on the network or on another thread.
     */
    fun <T> held(block: () -> T): T = synchronized(lock) { block() }

    /** The marked keys now. */
    fun marks(c: Context): Set<String> = synchronized(lock) { load(c) }

    fun addsSoFar(): Long = synchronized(lock) { adds }

    /**
     * An add under [key] went through. Without [queued] it drops a mark left under the same key: a torrent's id is its
     * info hash, so one that was lost and is added again comes back under it.
     */
    fun onAdded(c: Context, key: String, queued: Boolean) {
        synchronized(lock) {
            adds++
            missed.remove(key)
            val now = load(c)
            val next = if (queued) now + key else now - key
            if (next != now) save(c, next)
        }
    }

    /**
     * [key] is about to be started by hand or removed: the clear is on disk before this returns, so the engine is
     * asked only after the mark is gone for good. Cleared with `apply()` after Rust's start, Android closing Maglev
     * in between brought the mark back, and a paused item that had run showed under Not started again. True when it
     * was marked.
     */
    fun clearNow(c: Context, key: String): Boolean = synchronized(lock) {
        val now = load(c)
        missed.remove(key)
        val had = key in now
        if (had) save(c, now - key, durable = true)
        had
    }

    /** Puts back a mark [clearNow] took when the start or removal that followed failed: the item is still waiting. */
    fun restore(c: Context, key: String) {
        synchronized(lock) {
            val now = load(c)
            if (key !in now) save(c, now + key)
        }
    }

    /** [key] was started by hand or removed. True when it was marked. */
    fun clear(c: Context, key: String): Boolean = synchronized(lock) {
        val now = load(c)
        missed.remove(key)
        val had = key in now
        if (had) save(c, now - key)
        had
    }

    /**
     * True when [row] has moved bytes or is in a state only a started item reaches. The states an add goes through by
     * itself (`resolving` and `queued` for a link download, `INITIALIZING` and `CHECKING` for a torrent) say nothing, and
     * neither do bytes held: adding something again finds what an earlier download left in the folder.
     */
    private fun hasRun(row: Map<String, Any?>): Boolean {
        if (row["finished"] == true) return true
        if (Json.long(row["session_bytes"]) > 0) return true
        return (row["state"] as? String) in RUN_STATES
    }

    private val RUN_STATES = setOf("DOWNLOADING", "SEEDING", "QUEUED", "COMPLETED", "downloading", "verifying", "finished")

    /** True while the item under [key] still waits for its first start: Resume all and Pause all leave it alone. */
    fun waits(marks: Set<String>, key: String, row: Map<String, Any?>): Boolean = key in marks && !hasRun(row)

    /** What the list shows as Not started: a waiting row paused by you, with no question about files to answer first. */
    private fun shows(marks: Set<String>, key: String, row: Map<String, Any?>): Boolean {
        if (!waits(marks, key, row)) return false
        if (row["state"] != "PAUSED" && row["state"] != "paused") return false
        val by = row["paused_by"]
        return (by == null || by == "user") && row["all_skipped"] != true && row["existing"] == null && row["health"] == null
    }

    /** The engine's list answer with `not_started: true` on the rows that show it. The same map when there are none. */
    fun flagged(c: Context, res: Map<String, Any?>): Map<String, Any?> {
        val marks = marks(c)
        if (marks.isEmpty()) return res
        var changed = false
        fun flag(list: Any?, keyOf: (String) -> String): List<Map<String, Any?>> = Json.list(list).map { row ->
            val id = row["id"] as? String
            if (id != null && shows(marks, keyOf(id), row)) {
                changed = true
                LinkedHashMap(row).apply { put("not_started", true) }
            } else {
                row
            }
        }
        val torrents = flag(res["torrents"], DownloadNoticeModel::keyOfTorrent)
        val downloads = flag(res["downloads"], DownloadNoticeModel::keyOfDownload)
        if (!changed) return res
        return LinkedHashMap(res).apply {
            // A list the answer left out stays out: "no such key" means the engine said nothing about it.
            if (res["torrents"] != null) put("torrents", torrents)
            if (res["downloads"] != null) put("downloads", downloads)
        }
    }

    /**
     * One good poll: drops the marks of items that have run or are long gone. [addsBefore] is [addsSoFar] from before
     * the list was read; with an add since, this list may still show an earlier item under the new one's id, so the
     * next poll decides.
     */
    fun settle(c: Context, addsBefore: Long, torrents: List<Map<String, Any?>>, downloads: List<Map<String, Any?>>) {
        synchronized(lock) {
            if (addsBefore != adds) return
            val now = load(c)
            if (now.isEmpty()) return
            val rows = HashMap<String, Map<String, Any?>>()
            for (t in torrents) (t["id"] as? String)?.let { rows[DownloadNoticeModel.keyOfTorrent(it)] = t }
            for (d in downloads) (d["id"] as? String)?.let { rows[DownloadNoticeModel.keyOfDownload(it)] = d }
            val drop = now.filter { key ->
                val row = rows[key]
                if (row != null) {
                    missed.remove(key)
                    hasRun(row)
                } else {
                    // An empty list is an engine that isn't ready as often as a list with nothing in it.
                    val listed = if (key.startsWith("t:")) torrents.isNotEmpty() else downloads.isNotEmpty()
                    val n = (missed[key] ?: 0) + if (listed) 1 else 0
                    missed[key] = n
                    n >= MISSED_POLLS
                }
            }
            if (drop.isEmpty()) return
            missed.keys.removeAll(drop.toSet())
            save(c, now - drop.toSet())
        }
    }
}

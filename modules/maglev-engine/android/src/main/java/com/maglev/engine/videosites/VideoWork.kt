package com.maglev.engine.videosites

import android.content.Context
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import com.maglev.engine.service.DownloadNoticeModel

/**
 * Video work that outlives a screen, kept on disk: the playlist queues ([PlaylistQueue]) and the Quick card's background
 * jobs ([VideoJobs]). One JSON file per item in `files/video-work/`, written to a temporary name and renamed, so Android
 * closing Maglev mid-write leaves the old file or the new one, never half of one. Only lifecycle boundaries and
 * checkpoints are synced to the disk; each synced write also leaves `<id>.json.bak`, the copy read when a power cut
 * left `<id>.json` empty or broken. The foreground service runs while any item still has work ([busy]), and restarts it after
 * Android closed Maglev.
 *
 * Lock ordering (outer -> inner): `PlaylistQueue.retryLock` -> [lock] (`addLock`) -> `WorkStore.initLock` -> [stateLock].
 * [stateLock] guards only in-memory cache reads, writes, and copies; it is never held across disk I/O or JNI calls.
 */
object VideoWork {
    private const val TAG = "MaglevWork"
    private const val DIR = "video-work"

    /**
     * Outer lock serializing engine add calls against stop, undo, takeBack, startAll, VideoJobs writes, and EngineHost
     * Stop Maglev holds. Never acquired by UI polls ([list], [PlaylistQueue.get]).
     */
    val lock = Any()

    /** Inner short-held lock for in-memory cache reads, cache writes, and snapshot copies. Never held across I/O or JNI. */
    val stateLock = Any()

    internal val store = WorkStore(
        stateLock = stateLock,
        onUnreadable = { name, t -> Log.w(TAG, "unreadable $name: ${t.javaClass.simpleName}") },
    )

    /** Returns the `video-work` directory path without creating it (no disk I/O on read paths). */
    internal fun dirOf(c: Context): File = File(c.filesDir, DIR)

    /** Returns the `video-work` directory, creating it if missing (write/sweep paths only). */
    private fun dir(c: Context): File = dirOf(c).also { it.mkdirs() }

    /** Engine start: a kill mid-save leaves `<id>.json.tmp` (or `<id>.json.bak.tmp`); delete those a day old. */
    fun sweepTmp(c: Context) {
        com.maglev.engine.util.StaleTmp.sweep(dir(c), listOf(".json.tmp", ".json.bak.tmp"))
    }

    fun newId(prefix: String): String = "$prefix-${System.currentTimeMillis().toString(36)}-${(Math.random() * 1e6).toLong().toString(36)}"

    /**
     * Writes [item] under its `id` via atomic `tmp -> rename`, updating the in-memory cache after the rename succeeds.
     * With `sync = false` the write survives Android killing Maglev but not a power cut, which can leave the older file or
     * an empty one. `sync = true` (lifecycle boundaries and checkpoints) syncs it and refreshes `<id>.json.bak`, which
     * is read instead of an empty or broken `<id>.json`: a power cut loses at most what came after the last synced write.
     */
    fun save(c: Context, item: JSONObject, sync: Boolean = true) = store.save(dirOf(c), item, sync)

    /** Updates [item] in the in-memory cache only (no disk write). For transient states like `reading` and `title`. */
    internal fun putMemory(c: Context, item: JSONObject) = store.putMemory(dirOf(c), item)

    /** Ids are made by [newId]; anything with a path character in it is not one of ours. */
    fun safeId(id: String): Boolean = id.isNotEmpty() && id.all { it.isLetterOrDigit() || it == '-' || it == '_' }

    /** Returns an independent copy of item [id] from the in-memory cache (loading from disk once lazily). */
    fun load(c: Context, id: String): JSONObject? = store.load(dirOf(c), id)

    /** True when item [id] exists in the cache (loading from disk once lazily). */
    fun exists(c: Context, id: String): Boolean = store.exists(dirOf(c), id)

    /** Every saved item from the in-memory cache as independent copies, oldest first. */
    fun all(c: Context): List<JSONObject> = store.all(dirOf(c))

    /**
     * Forgets item [id]. Call under [lock]. Its id leaves the set Stop Maglev holds (a held job cancelled or taken back,
     * a held queue undone): an id left there would name nothing, and [busy] reads every item while the set isn't empty.
     */
    fun delete(c: Context, id: String) {
        if (!safeId(id)) return
        store.delete(dirOf(c), id)
        com.maglev.engine.EngineHost.unholdVideo(c, id)
    }

    /** A queue that runs or a job that waits: the foreground service keeps running and a restart picks it up. */
    internal fun isBusy(it: JSONObject): Boolean =
        // `undoing` is live: the runner finishes an Undo's removes after a restart.
        (it.optString("kind") == "queue" && it.optString("state") in setOf("running", "undoing")) ||
            (it.optString("kind") == "job" && it.optString("state") in setOf("waiting", "reading", "adding"))

    /**
     * True while a queue runs or a job waits, leaving out the ids in [held] (what Stop Maglev holds): the foreground
     * service keeps running and a restart picks them up. Served from memory under [stateLock] only.
     */
    fun busy(c: Context, held: Set<String> = emptySet()): Boolean = store.busy(dirOf(c), held)

    /**
     * The ids Stop Maglev holds: every queue and job with work left, also a queue waiting for Wi-Fi (Wi-Fi coming back
     * must not start it). Call under [lock].
     */
    fun liveIds(c: Context): Set<String> = store.liveIds(dirOf(c))

    /**
     * The video jobs still being read (`waiting` or `reading`), for the download notification's count and rows. A job
     * in `adding` is left out: it is about to appear as a download, and counting both would count it twice.
     */
    fun readingJobs(c: Context): List<DownloadNoticeModel.Reading> = store.readingJobs(dirOf(c))

    /** "youtube.com" from a page link; the whole link, cut, when it has no host. */
    internal fun hostOf(url: String): String = try {
        java.net.URI(url).host?.removePrefix("www.")?.takeIf { it.isNotEmpty() } ?: url.take(40)
    } catch (t: Throwable) {
        url.take(40)
    }

    /**
     * Starts the runners for whatever is on disk. What Stop Maglev holds (EngineHost.videoHeld) is skipped by them and
     * waits until you resume it. Safe to call any number of times.
     */
    fun resume(c: Context) {
        PlaylistQueue.kick(c.applicationContext)
        VideoJobs.resume(c.applicationContext)
    }

    /**
     * `videoWorkResume(id)`: Resume on a queue or job Stop Maglev left paused carries on that one only; the others stay
     * held. With no id, every held item carries on, as Resume all does.
     */
    fun resumeHeld(c: Context, id: String?): Map<String, Any?> {
        com.maglev.engine.EngineHost.releaseVideoHold(c, id?.takeIf { it.isNotEmpty() })
        return mapOf("ok" to true)
    }

    /** `videoWorkList()`: the queues and jobs that still have something to show, for Transfers. Reads memory under [stateLock] only. */
    fun list(c: Context): Map<String, Any?> {
        val items = store.all(dirOf(c))
        val showing = VideoNotices.showingIds(c)
        // What Stop Maglev holds doesn't run, so Transfers must not say it does. Held items are reported as `paused` (the
        // saved state stays as it is on disk, for the Resume that carries them on).
        val heldIds = com.maglev.engine.EngineHost.videoHeldIds(c)
        val heldQueue = setOf("running", "waitingNetwork", "undoing")
        val heldJob = setOf("waiting", "reading", "adding")
        // `usesAccount`: the queue has a grant to use your account, so its card on Transfers offers Stop using my account.
        val queues = items.filter { it.optString("kind") == "queue" }.map {
            val row = LinkedHashMap(PlaylistQueue.toMap(it))
            val held = it.optString("id") in heldIds
            if (held && it.optString("state") in heldQueue) row["state"] = "paused"
            // Its result notice is still in the shade (unknown counts as showing): Transfers keeps its row, so the
            // notice's Show details still finds the queue.
            row["noticeShowing"] = showing?.contains(VideoNotices.idFor(it.optString("id"))) ?: true
            row["usesAccount"] = it.optString("state") == "running" && !held && try {
                com.maglev.engine.videosites.signin.SignInGrants.sitesOf(c, it.optString("id")).isNotEmpty()
            } catch (_: Throwable) {
                false
            }
            row
        }
        val jobs = items.filter { it.optString("kind") == "job" }.map {
            val row = LinkedHashMap(VideoJobs.toMap(it))
            if (it.optString("id") in heldIds && it.optString("state") in heldJob) row["state"] = "paused"
            row
        }
        return mapOf("ok" to true, "queues" to queues, "jobs" to jobs, "held" to heldIds.isNotEmpty())
    }

    /**
     * True when [saved], a download's `page_url`, is the page link [url]. The engine saves a page link with a
     * secret-looking query (or a user name and password) without the secret keys, the fragment and the login, so a plain
     * comparison would miss it after a restart and the entry would be added twice. Builds before kept no query at all
     * then, so a saved link with no query matches too. Mirrors the engine's `is_secret_key` and `persisted_page_url`.
     */
    fun pageLinkMatches(saved: String?, url: String): Boolean = PageLink(url).matches(saved)

    /**
     * One page link, parsed once, to compare against many saved ones ([pageLinkMatches]). Besides the engine's own
     * rewrite it also matches two spellings of one page ([pageKey]): youtu.be and youtube.com, a share's ?si=, a
     * SoundCloud track opened from a set (?in=), a trailing slash. Only for matching: the saved link is never changed.
     */
    class PageLink(val url: String) {
        private val uri: java.net.URI? = try { java.net.URI(url) } catch (t: Throwable) { null }
        private val key: String? = pageKey(url)

        fun matches(saved: String?): Boolean {
            if (saved.isNullOrEmpty()) return false
            if (saved == url) return true
            if (key != null && key == pageKey(saved)) return true
            val u = uri ?: return false
            val s = try { java.net.URI(saved) } catch (t: Throwable) { return false }
            val host = u.host ?: return false
            val login = !u.rawUserInfo.isNullOrEmpty()
            if (!login && !hasSecretQuery(u.rawQuery)) return false
            if (s.scheme != u.scheme || s.host != host || s.port != u.port || (s.rawPath ?: "") != (u.rawPath ?: "")) return false
            val kept = pairsOf(u.rawQuery).filter { !isSecretKey(it.first) }
            val savedPairs = pairsOf(s.rawQuery)
            return savedPairs.isEmpty() || savedPairs == kept
        }
    }

    /** Query keys that only say where a link was shared from, never which page it is (as the app's `linkKey`). */
    private val TRACKING = Regex("^(utm_.*|si|s|t|feature|ref|ref_src|ref_url|fbclid|igsh|igshid|pp)$", RegexOption.IGNORE_CASE)

    /**
     * One key per page, for matching only: host without www, m or mobile (music.youtube.com and youtu.be are
     * youtube.com, twitter.com is x.com), no trailing slash, no scheme, no tracking or secret-looking keys, the rest sorted.
     * A YouTube watch or Shorts page is its `v`; a SoundCloud page is its path (`?in=` only names the set it was opened
     * from). Null when the link has no host.
     */
    internal fun pageKey(url: String?): String? {
        if (url.isNullOrBlank()) return null
        val u = try { java.net.URI(url.trim()) } catch (t: Throwable) { return null }
        var host = u.host?.lowercase()?.replace(Regex("^(www|m|mobile)\\."), "") ?: return null
        var path = (u.rawPath ?: "").trimEnd('/')
        var pairs = pairsOf(u.rawQuery)
        if (host == "music.youtube.com") host = "youtube.com"
        if (host == "twitter.com") host = "x.com"
        if (host == "youtu.be" && path.length > 1) {
            pairs = listOf("v" to path.removePrefix("/")) + pairs
            host = "youtube.com"
            path = "/watch"
        }
        if (host == "youtube.com" && path.startsWith("/shorts/")) {
            pairs = listOf("v" to path.removePrefix("/shorts/"))
            path = "/watch"
        }
        pairs = when {
            host == "youtube.com" && path == "/watch" -> pairs.filter { it.first == "v" }.take(1)
            host == "soundcloud.com" -> emptyList()
            else -> pairs.filter { !TRACKING.matches(it.first) && !isSecretKey(it.first) }.sortedBy { "${it.first}=${it.second}" }
        }
        return host + path + if (pairs.isEmpty()) "" else "?" + pairs.joinToString("&") { "${it.first}=${it.second}" }
    }

    /** A query's pairs, decoded the way the engine's URL parser encodes them (`+` is a space). */
    private fun pairsOf(rawQuery: String?): List<Pair<String, String>> =
        rawQuery.orEmpty().split('&').filter { it.isNotEmpty() }.map { decode(it.substringBefore('=')) to decode(it.substringAfter('=', "")) }

    private fun decode(s: String): String = try { java.net.URLDecoder.decode(s, "UTF-8") } catch (t: Throwable) { s }

    private val SECRET_WORDS = setOf(
        "token", "secret", "password", "passwd", "pwd", "signature", "sig", "credential", "credentials", "session",
        "sessionid", "apikey", "key", "auth", "authorization", "jwt", "sas", "expires", "expire", "sign", "hm", "rlkey",
    )
    private val SECRET_PARTS = listOf("token", "apikey", "signature", "secret", "password")

    private fun hasSecretQuery(rawQuery: String?): Boolean = pairsOf(rawQuery).any { isSecretKey(it.first) }

    private fun isSecretKey(key: String): Boolean {
        val k = key.lowercase()
        return k.startsWith("x-amz-") || k.startsWith("x-goog-") || SECRET_PARTS.any { k.contains(it) } ||
            k.split(Regex("[^a-z0-9]")).any { it in SECRET_WORDS }
    }

    /** Forgets a finished queue or a failed job. A running queue or a waiting job is refused. */
    fun dismiss(c: Context, id: String): Map<String, Any?> = synchronized(lock) {
        val item = load(c, id) ?: return@synchronized mapOf("ok" to true)
        // A batch that waits for Wi-Fi or is being undone is still work: Undo is never left half done by a dismiss.
        val live = (item.optString("kind") == "queue" && item.optString("state") in setOf("running", "waitingNetwork", "undoing")) ||
            (item.optString("kind") == "job" && item.optString("state") != "failed")
        if (live) return@synchronized mapOf("ok" to false, "code" to "INVALID_STATE", "message" to "It's still running.")
        delete(c, id)
        VideoNotices.cancel(c, id)
        mapOf("ok" to true)
    }
}

/**
 * Pure JVM backing store for [VideoWork] (no Android types): lazily loads `.json` files in `video-work` once per directory,
 * serves independent deep copies under [stateLock], and keeps [stateLock] unheld across all disk I/O and `fsync` calls.
 *
 * Lock ordering: `initLock` -> [stateLock]. [save], [putMemory], and [delete] never acquire `initLock`.
 */
internal class WorkStore(
    val stateLock: Any = Any(),
    private val syncFd: (FileOutputStream) -> Unit = { it.fd.sync() },
    private val onUnreadable: ((String, Throwable) -> Unit)? = null,
    /** Syncs the `.bak` copy; separate so tests can count the main file's syncs alone. */
    private val syncBakFd: (FileOutputStream) -> Unit = { it.fd.sync() },
) {
    private val initLock = Any()
    private val cache = LinkedHashMap<String, JSONObject>()
    private val deletedDuringLoad = HashSet<String>()

    @Volatile private var cacheLoaded = false
    @Volatile private var loadedDir: String? = null
    @Volatile private var busyCache: Boolean? = null
    @Volatile private var readingCache: List<DownloadNoticeModel.Reading>? = null

    /** Optional observers used by unit tests and benchmarks (null in production). */
    @Volatile var onSync: ((id: String) -> Unit)? = null
    @Volatile var onWrite: ((id: String, bytes: Int, sync: Boolean) -> Unit)? = null
    @Volatile var onDiskRead: ((files: Int, bytes: Int) -> Unit)? = null

    private fun ensureLoaded(d: File) {
        val path = d.absolutePath
        if (cacheLoaded && loadedDir == path) return
        synchronized(initLock) {
            if (cacheLoaded && loadedDir == path) return
            val loaded = LinkedHashMap<String, JSONObject>()
            var filesRead = 0
            var bytesRead = 0
            if (d.isDirectory) {
                val files = d.listFiles() ?: emptyArray()
                for (f in files) {
                    if (!f.isFile || !f.name.endsWith(".json")) continue
                    val stem = f.name.removeSuffix(".json")
                    fun read(file: File): JSONObject? = try {
                        val raw = file.readBytes()
                        filesRead++
                        bytesRead += raw.size
                        if (raw.isEmpty()) throw IOException("empty file")
                        val obj = JSONObject(String(raw, Charsets.UTF_8))
                        val id = obj.optString("id")
                        if (!VideoWork.safeId(id) || id != stem) throw IllegalArgumentException("id mismatch")
                        obj
                    } catch (t: Throwable) {
                        onUnreadable?.invoke(file.name, t)
                        null
                    }
                    // A power cut after an unsynced write can leave the file empty or cut: the last synced copy is used.
                    val obj = read(f) ?: File(d, "$stem.json.bak").takeIf { it.isFile }?.let { read(it) } ?: continue
                    loaded[stem] = obj
                }
            }
            onDiskRead?.invoke(filesRead, bytesRead)
            synchronized(stateLock) {
                val switchingDir = loadedDir != null && loadedDir != path
                if (switchingDir) {
                    cache.clear()
                    deletedDuringLoad.clear()
                }
                for ((k, v) in loaded) {
                    if (k !in cache && k !in deletedDuringLoad) cache[k] = v
                }
                deletedDuringLoad.clear()
                loadedDir = path
                cacheLoaded = true
                busyCache = null
                readingCache = null
            }
        }
    }

    /** Clears the in-memory cache so the next read reloads from disk (simulates a process restart in tests). */
    fun reset() {
        synchronized(initLock) {
            synchronized(stateLock) {
                cache.clear()
                deletedDuringLoad.clear()
                cacheLoaded = false
                loadedDir = null
                busyCache = null
                readingCache = null
            }
        }
    }

    /**
     * Writes [item] via atomic `tmp -> rename`, then updates the cache under [stateLock]. With `sync = false` the write
     * survives a process kill but not a power cut; `sync = true` syncs it and refreshes the `.bak` copy [ensureLoaded]
     * falls back to.
     */
    fun save(d: File, item: JSONObject, sync: Boolean = true) {
        val id = item.getString("id")
        if (!VideoWork.safeId(id)) throw IOException("Couldn't save $id")
        d.mkdirs()
        val dirPath = d.absolutePath
        val f = File(d, "$id.json")
        val tmp = File(d, "$id.json.tmp")
        val bytes = item.toString().toByteArray(Charsets.UTF_8)
        val copy = copyJson(item)
        FileOutputStream(tmp).use { out ->
            out.write(bytes)
            if (sync) {
                syncFd(out)
                onSync?.invoke(id)
            }
        }
        if (!tmp.renameTo(f)) {
            tmp.delete()
            throw IOException("Couldn't save $id")
        }
        if (sync) writeBak(d, id, bytes)
        onWrite?.invoke(id, bytes.size, sync)
        synchronized(stateLock) {
            switchDirIfNeededLocked(dirPath)
            cache[id] = copy
            deletedDuringLoad.remove(id)
            busyCache = null
            readingCache = null
        }
    }

    /** The synced copy read when `<id>.json` is empty or broken. Best effort: the main file is already saved. */
    private fun writeBak(d: File, id: String, bytes: ByteArray) {
        val tmp = File(d, "$id.json.bak.tmp")
        try {
            FileOutputStream(tmp).use { out ->
                out.write(bytes)
                syncBakFd(out)
            }
            if (!tmp.renameTo(File(d, "$id.json.bak"))) tmp.delete()
        } catch (t: Throwable) {
            tmp.delete()
            onUnreadable?.invoke("$id.json.bak", t)
        }
    }

    /** Updates [item] in the in-memory cache only, without writing to disk. */
    fun putMemory(d: File, item: JSONObject) {
        val id = item.getString("id")
        if (!VideoWork.safeId(id)) return
        val dirPath = d.absolutePath
        val copy = copyJson(item)
        synchronized(stateLock) {
            switchDirIfNeededLocked(dirPath)
            cache[id] = copy
            deletedDuringLoad.remove(id)
            busyCache = null
            readingCache = null
        }
    }

    fun load(d: File, id: String): JSONObject? {
        if (!VideoWork.safeId(id)) return null
        ensureLoaded(d)
        return synchronized(stateLock) { cache[id]?.let { copyJson(it) } }
    }

    fun exists(d: File, id: String): Boolean {
        if (!VideoWork.safeId(id)) return false
        ensureLoaded(d)
        return synchronized(stateLock) { id in cache }
    }

    fun all(d: File): List<JSONObject> {
        ensureLoaded(d)
        return synchronized(stateLock) {
            cache.values.map { copyJson(it) }.sortedBy { it.optLong("createdAt") }
        }
    }

    fun delete(d: File, id: String) {
        if (!VideoWork.safeId(id)) return
        val dirPath = d.absolutePath
        // The copy first: a kill in between leaves the item as it was, never a lone `.bak` standing for a deleted one.
        File(d, "$id.json.bak").delete()
        File(d, "$id.json").delete()
        synchronized(stateLock) {
            switchDirIfNeededLocked(dirPath)
            cache.remove(id)
            if (!cacheLoaded) deletedDuringLoad.add(id)
            busyCache = null
            readingCache = null
        }
    }

    fun busy(d: File, held: Set<String> = emptySet()): Boolean {
        ensureLoaded(d)
        return synchronized(stateLock) {
            if (held.isNotEmpty()) {
                cache.values.any { VideoWork.isBusy(it) && it.optString("id") !in held }
            } else {
                busyCache ?: cache.values.any { VideoWork.isBusy(it) }.also { busyCache = it }
            }
        }
    }

    fun liveIds(d: File): Set<String> {
        ensureLoaded(d)
        return synchronized(stateLock) {
            cache.values
                .filter { VideoWork.isBusy(it) || (it.optString("kind") == "queue" && it.optString("state") == "waitingNetwork") }
                .map { it.optString("id") }
                .toSet()
        }
    }

    fun readingJobs(d: File): List<DownloadNoticeModel.Reading> {
        ensureLoaded(d)
        return synchronized(stateLock) {
            readingCache ?: cache.values
                .filter { it.optString("kind") == "job" && it.optString("state") in READING_STATES }
                .map { DownloadNoticeModel.Reading(it.optString("id"), VideoWork.hostOf(it.optString("url")), it.optLong("createdAt")) }
                .also { readingCache = it }
        }
    }

    private fun switchDirIfNeededLocked(dirPath: String) {
        if (loadedDir != null && loadedDir != dirPath) {
            cache.clear()
            deletedDuringLoad.clear()
            cacheLoaded = false
            loadedDir = null
        }
    }

    companion object {
        private val READING_STATES = setOf("waiting", "reading")

        /** Fast deep copy using only API-1 `org.json` methods (avoids string serialization/re-parsing). */
        fun copyJson(src: JSONObject): JSONObject {
            val dst = JSONObject()
            val it = src.keys()
            while (it.hasNext()) {
                val k = it.next()
                val v = src.opt(k)
                if (v != null) dst.put(k, copyValue(v))
            }
            return dst
        }

        private fun copyArray(src: JSONArray): JSONArray {
            val dst = JSONArray()
            for (i in 0 until src.length()) {
                dst.put(copyValue(src.opt(i) ?: JSONObject.NULL))
            }
            return dst
        }

        private fun copyValue(v: Any?): Any? = when (v) {
            is JSONObject -> copyJson(v)
            is JSONArray -> copyArray(v)
            else -> v
        }
    }
}

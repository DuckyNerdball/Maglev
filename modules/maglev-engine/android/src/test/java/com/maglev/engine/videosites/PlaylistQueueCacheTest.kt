package com.maglev.engine.videosites

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong

/**
 * Pure JVM tests for [WorkStore], [SyncCheckpoint], split lock ordering, coalesced disk syncs,
 * redundant engine poll elimination, crash recovery after unsynced `adding`, and a deterministic
 * 500-entry queue benchmark.
 */
class PlaylistQueueCacheTest {
    @get:Rule val tmp = TemporaryFolder()

    private fun workDir(): File = File(tmp.root, "video-work")

    private fun makeQueue(
        id: String = "queue-1",
        batch: Boolean = true,
        entryCount: Int = 3,
        kind: String = "file",
        state: String = "running",
    ): JSONObject {
        val entries = JSONArray()
        for (i in 0 until entryCount) {
            val url = when (kind) {
                "torrent" -> "magnet:?xt=urn:btih:${"%040x".format(i + 1)}"
                "video" -> "https://example.com/watch?v=vid$i"
                else -> "https://example.com/files/item-$i.zip"
            }
            val e = JSONObject()
                .put("id", "e$i")
                .put("title", if (kind == "video") "" else "Item $i")
                .put("url", url)
                .put("result", "waiting")
            if (batch) e.put("kind", kind)
            entries.put(e)
        }
        return JSONObject()
            .put("id", id)
            .put("kind", "queue")
            .put("batch", batch)
            .put("title", "Test queue")
            .put("pageUrl", "")
            .put("quality", "720p")
            .put("signIn", VideoSites.SIGN_IN_AUTO)
            .put("state", state)
            .put("createdAt", 1_000L)
            .put("entries", entries)
    }

    private fun existingTransfers(count: Int = 200): Map<String, Any?> {
        val downloads = (0 until count).map { i ->
            mapOf<String, Any?>(
                "id" to "existing-$i",
                "page_url" to "https://other.example/watch?v=old$i",
                "origin" to "other-queue:e$i",
            )
        }
        val torrents = (0 until count / 2).map { i ->
            mapOf<String, Any?>(
                "id" to "%040x".format(10_000 + i),
            )
        }
        return mapOf("ok" to true, "downloads" to downloads, "torrents" to torrents)
    }

    @Test fun lazyLoadPopulatesCacheOnceAndReturnsIndependentCopies() {
        val dir = workDir()
        val syncs = AtomicInteger(0)
        val diskReads = AtomicInteger(0)
        val writer = WorkStore(syncFd = { syncs.incrementAndGet() })
        writer.save(dir, makeQueue("queue-a", entryCount = 2), sync = true)
        writer.save(
            dir,
            JSONObject()
                .put("id", "job-1")
                .put("kind", "job")
                .put("url", "https://www.youtube.com/watch?v=abc")
                .put("state", "reading")
                .put("createdAt", 2_000L),
            sync = true,
        )
        assertEquals(2, syncs.get())

        val reader = WorkStore(syncFd = { syncs.incrementAndGet() })
        reader.onDiskRead = { _, _ -> diskReads.incrementAndGet() }

        val first = reader.load(dir, "queue-a")!!
        assertEquals(1, diskReads.get())
        // Mutating the returned copy must not affect the cached object.
        first.put("state", "stopped")
        first.getJSONArray("entries").getJSONObject(0).put("result", "failed")

        assertEquals("running", reader.load(dir, "queue-a")!!.getString("state"))
        assertEquals("waiting", reader.load(dir, "queue-a")!!.getJSONArray("entries").getJSONObject(0).getString("result"))
        assertEquals(2, reader.all(dir).size)
        assertTrue(reader.exists(dir, "queue-a"))
        assertTrue(reader.busy(dir))
        assertEquals(setOf("queue-a", "job-1"), reader.liveIds(dir))
        assertEquals(1, reader.readingJobs(dir).size)
        assertEquals("youtube.com", reader.readingJobs(dir)[0].host)
        assertEquals(1, diskReads.get())
    }

    @Test fun unsyncedSaveRenamesAtomicallyAndSyncedSaveCallsSync() {
        val dir = workDir()
        val syncs = AtomicInteger(0)
        val store = WorkStore(syncFd = { syncs.incrementAndGet() })

        val q = makeQueue("queue-sync", entryCount = 2)
        store.save(dir, q, sync = true)
        assertEquals(1, syncs.get())

        q.getJSONArray("entries").getJSONObject(0).put("result", "adding")
        store.save(dir, q, sync = false)
        assertEquals(1, syncs.get())
        assertTrue(File(dir, "queue-sync.json").isFile)
        assertFalse(File(dir, "queue-sync.json.tmp").exists())

        // Reloading from disk after simulated restart sees the unsynced atomic rename.
        store.reset()
        val reloaded = store.load(dir, "queue-sync")!!
        assertEquals("adding", reloaded.getJSONArray("entries").getJSONObject(0).getString("result"))

        // Lifecycle checkpoint syncs explicitly.
        reloaded.put("state", "done")
        store.save(dir, reloaded, sync = true)
        assertEquals(2, syncs.get())
    }

    @Test fun putMemoryDoesNotWriteToDiskAndRevertsOnRestart() {
        val dir = workDir()
        val syncs = AtomicInteger(0)
        val writes = AtomicInteger(0)
        val store = WorkStore(syncFd = { syncs.incrementAndGet() })
        store.onWrite = { _, _, _ -> writes.incrementAndGet() }

        val q = makeQueue("queue-mem", batch = false, entryCount = 2, kind = "video")
        store.save(dir, q, sync = true)
        assertEquals(1, syncs.get())
        assertEquals(1, writes.get())

        val transient = store.load(dir, "queue-mem")!!
        transient.getJSONArray("entries").getJSONObject(0).put("result", "reading").put("title", "Temp title")
        store.putMemory(dir, transient)

        assertEquals(1, syncs.get())
        assertEquals(1, writes.get())
        assertEquals("reading", store.load(dir, "queue-mem")!!.getJSONArray("entries").getJSONObject(0).getString("result"))
        assertEquals("Temp title", store.load(dir, "queue-mem")!!.getJSONArray("entries").getJSONObject(0).getString("title"))

        // Process death clears memory: reading/intermediate title reset to waiting (PlaylistQueue.tla:L585).
        store.reset()
        val afterRestart = store.load(dir, "queue-mem")!!.getJSONArray("entries").getJSONObject(0)
        assertEquals("waiting", afterRestart.getString("result"))
        assertEquals("", afterRestart.getString("title"))
    }

    @Test fun syncCheckpointFiresByEntryCountAndElapsedTime() {
        val now = AtomicLong(0L)
        val cp = SyncCheckpoint(everyEntries = 25, everyMs = 5_000L, clockMs = { now.get() })
        assertFalse(cp.shouldSync())
        repeat(24) { cp.noteEntrySettled() }
        assertFalse(cp.shouldSync())
        cp.noteEntrySettled()
        assertTrue(cp.shouldSync())
        cp.markSynced()
        assertFalse(cp.shouldSync())

        now.set(4_999L)
        assertFalse(cp.shouldSync())
        now.set(5_000L)
        assertTrue(cp.shouldSync())
        cp.markSynced()
        assertFalse(cp.shouldSync())
    }

    @Test fun claimLinkPerformsZeroSnapshotsAndTorrentSkipsRefreshedOther() {
        val dir = workDir()
        val store = WorkStore(syncFd = { })
        val addLock = Any()
        val cp = SyncCheckpoint()
        val snapshots = AtomicInteger(0)
        val q = makeQueue("queue-poll", batch = true, entryCount = 2, kind = "file")
        store.save(dir, q, sync = true)

        val claimed = PlaylistQueue.claimWithStore(
            store = store,
            dir = dir,
            lock = addLock,
            cp = cp,
            qid = "queue-poll",
            eid = "e0",
            there = null, // claimLink() passes null
            snapProvider = { snapshots.incrementAndGet(); emptyMap() },
        )
        assertTrue(claimed)
        assertEquals(0, snapshots.get())

        // Torrent entries skip refreshedOther() even when the same id appears in downloads().
        val torrentEntry = JSONObject().put("id", "t0").put("kind", "torrent").put("result", "adding")
        val snapWithMatchingDownload = mapOf(
            "ok" to true,
            "downloads" to listOf(mapOf<String, Any?>("id" to "abc", "origin" to "other")),
        )
        assertFalse(
            PlaylistQueue.settle(
                torrentEntry,
                mapOf("ok" to true, "id" to "abc"),
                batch = true,
                mark = "queue-poll:t0",
                recovering = false,
                knownId = "abc",
                isTorrent = true,
                snap = snapWithMatchingDownload,
            ),
        )
        assertEquals("added", torrentEntry.getString("result"))
        assertFalse(torrentEntry.optBoolean("preexisting"))

        // File entries still catch preexisting downloads via refreshedOther() using the passed snapshot.
        val fileEntry = JSONObject().put("id", "f0").put("kind", "file").put("result", "adding")
        assertFalse(
            PlaylistQueue.settle(
                fileEntry,
                mapOf("ok" to true, "id" to "abc"),
                batch = true,
                mark = "queue-poll:f0",
                recovering = false,
                isTorrent = false,
                snap = snapWithMatchingDownload,
            ),
        )
        assertEquals("duplicate", fileEntry.getString("result"))
        assertTrue(fileEntry.getBoolean("preexisting"))
    }

    @Test fun claimAndCommitDoNotHoldStateLockDuringSnapshotOrAdd() {
        val dir = workDir()
        val stateLock = Any()
        val store = WorkStore(stateLock = stateLock, syncFd = { })
        val addLock = Any()
        val cp = SyncCheckpoint()
        store.save(dir, makeQueue("queue-locks", batch = true, entryCount = 1, kind = "file"), sync = true)

        var stateLockHeldInSnap = true
        var stateLockHeldInAdd = true
        assertTrue(
            PlaylistQueue.claimWithStore(
                store = store,
                dir = dir,
                lock = addLock,
                cp = cp,
                qid = "queue-locks",
                eid = "e0",
                there = { false },
                snapProvider = {
                    stateLockHeldInSnap = Thread.holdsLock(stateLock)
                    emptyMap()
                },
            ),
        )
        assertFalse(stateLockHeldInSnap)

        val full = PlaylistQueue.commitWithStore(
            store = store,
            dir = dir,
            lock = addLock,
            cp = cp,
            qid = "queue-locks",
            eid = "e0",
            isHeld = { false },
            add = {
                stateLockHeldInAdd = Thread.holdsLock(stateLock)
                mapOf("ok" to true, "id" to "dl-0")
            },
        )
        assertEquals(false, full)
        assertFalse(stateLockHeldInAdd)
    }

    @Test fun concurrentReadsCompleteImmediatelyWhileAddBlocksUnderAddLock() {
        val dir = workDir()
        val store = WorkStore(syncFd = { })
        val addLock = Any()
        val cp = SyncCheckpoint()
        store.save(dir, makeQueue("queue-conc", batch = true, entryCount = 20, kind = "file"), sync = true)
        assertTrue(PlaylistQueue.claimWithStore(store, dir, addLock, cp, "queue-conc", "e0", there = null))

        val insideAdd = CountDownLatch(1)
        val releaseAdd = CountDownLatch(1)
        val exec = Executors.newSingleThreadExecutor()
        try {
            val future = exec.submit {
                PlaylistQueue.commitWithStore(
                    store = store,
                    dir = dir,
                    lock = addLock,
                    cp = cp,
                    qid = "queue-conc",
                    eid = "e0",
                    isHeld = { false },
                    add = {
                        insideAdd.countDown()
                        releaseAdd.await(2, TimeUnit.SECONDS)
                        mapOf("ok" to true, "id" to "dl-0")
                    },
                )
            }
            assertTrue(insideAdd.await(2, TimeUnit.SECONDS))

            val t0 = System.nanoTime()
            val all = store.all(dir)
            val one = store.load(dir, "queue-conc")
            val elapsedMs = (System.nanoTime() - t0) / 1_000_000L

            assertEquals(1, all.size)
            assertNotNull(one)
            assertTrue("Expected cache reads to bypass blocked addLock (< 50 ms), took ${elapsedMs} ms", elapsedMs < 50L)

            releaseAdd.countDown()
            future.get(2, TimeUnit.SECONDS)
        } finally {
            releaseAdd.countDown()
            exec.shutdownNow()
        }
    }

    @Test fun restartAfterUnsyncedAddingAdoptsDownloadWithoutDuplicating() {
        val dir = workDir()
        val syncs = AtomicInteger(0)
        val store = WorkStore(syncFd = { syncs.incrementAndGet() })
        val addLock = Any()
        val cp = SyncCheckpoint()
        val q = makeQueue("queue-crash", batch = true, entryCount = 2, kind = "file")
        store.save(dir, q, sync = true)
        assertEquals(1, syncs.get())

        // Unsynced `adding` write before addDownload.
        assertTrue(PlaylistQueue.claimWithStore(store, dir, addLock, cp, "queue-crash", "e0", there = null))
        assertEquals(1, syncs.get())

        // Engine received the download, then process died before commit wrote `added`.
        val snapAfterRestart = mapOf(
            "ok" to true,
            "downloads" to listOf(
                mapOf<String, Any?>("id" to "dl-created", "origin" to BatchRules.mark("queue-crash", "e0")),
            ),
            "torrents" to emptyList<Map<String, Any?>>(),
        )
        store.reset()

        val reloaded = store.load(dir, "queue-crash")!!
        val e0 = reloaded.getJSONArray("entries").getJSONObject(0)
        assertEquals("adding", e0.getString("result"))
        assertEquals("dl-created", PlaylistQueue.findAdd(reloaded, e0, snapAfterRestart))

        // Verify playlist video recovery by pageLinkMatches too.
        val pq = makeQueue("queue-pl", batch = false, entryCount = 1, kind = "video")
        val pe = pq.getJSONArray("entries").getJSONObject(0)
        val plSnap = mapOf(
            "ok" to true,
            "downloads" to listOf(
                mapOf<String, Any?>("id" to "vid-created", "page_url" to pe.getString("url")),
            ),
        )
        assertEquals("vid-created", PlaylistQueue.findAdd(pq, pe, plSnap))
        assertNull(PlaylistQueue.findAdd(pq, pe, mapOf("ok" to true, "downloads" to emptyList<Map<String, Any?>>())))
    }

    @Test fun benchmark500EntryBatchAndPlaylistQueues() {
        run500Benchmark(batch = true, kind = "file")
        run500Benchmark(batch = false, kind = "video")
    }

    private fun run500Benchmark(batch: Boolean, kind: String) {
        val dir = File(tmp.root, "bench-${if (batch) "batch" else "playlist"}-$kind")
        val syncs = AtomicInteger(0)
        val writes = AtomicInteger(0)
        val bytesWritten = AtomicLong(0)
        val bytesRead = AtomicLong(0)
        val diskReads = AtomicInteger(0)
        val snapshots = AtomicInteger(0)

        val store = WorkStore(syncFd = { syncs.incrementAndGet() })
        store.onWrite = { _, bytes, _ ->
            writes.incrementAndGet()
            bytesWritten.addAndGet(bytes.toLong())
        }
        store.onDiskRead = { _, bytes ->
            diskReads.incrementAndGet()
            bytesRead.addAndGet(bytes.toLong())
        }

        val addLock = Any()
        val cp = SyncCheckpoint(clockMs = { 0L }) // deterministic entry-count checkpointing
        val qid = if (batch) "queue-bench-batch" else "queue-bench-playlist"
        val q = makeQueue(qid, batch = batch, entryCount = PlaylistQueue.MAX_ENTRIES, kind = kind)
        store.save(dir, q, sync = true)
        cp.markSynced()

        val baseSnap = existingTransfers(200)
        val pollLatenciesNs = mutableListOf<Long>()
        val stopPolling = java.util.concurrent.atomic.AtomicBoolean(false)
        val poller = Executors.newSingleThreadExecutor()
        val pollFuture = poller.submit {
            while (!stopPolling.get()) {
                val t0 = System.nanoTime()
                store.all(dir)
                synchronized(pollLatenciesNs) { pollLatenciesNs.add(System.nanoTime() - t0) }
                Thread.sleep(10)
            }
        }

        val startNs = System.nanoTime()
        try {
            for (i in 0 until PlaylistQueue.MAX_ENTRIES) {
                val eid = "e$i"
                val iterSnap = run { snapshots.incrementAndGet(); baseSnap }
                assertFalse(PlaylistQueue.diskFull(iterSnap))

                if (!batch) {
                    // Transient reading + intermediate title stay in memory only.
                    val reading = store.load(dir, qid)!!
                    reading.getJSONArray("entries").getJSONObject(i).put("result", "reading").put("title", "Video $i")
                    store.putMemory(dir, reading)
                }

                val claimed = PlaylistQueue.claimWithStore(
                    store = store,
                    dir = dir,
                    lock = addLock,
                    cp = cp,
                    qid = qid,
                    eid = eid,
                    there = null, // claimLink for batch file; playlist updates adding directly
                    snap = iterSnap,
                )
                assertTrue(claimed)

                PlaylistQueue.commitWithStore(
                    store = store,
                    dir = dir,
                    lock = addLock,
                    cp = cp,
                    qid = qid,
                    eid = eid,
                    isTorrent = false,
                    snap = iterSnap,
                    isHeld = { false },
                    add = { mapOf("ok" to true, "id" to "new-$i") },
                )
            }

            // Lifecycle done write.
            synchronized(addLock) {
                val doneQ = store.load(dir, qid)!!
                doneQ.put("state", "done")
                store.save(dir, doneQ, sync = true)
                cp.markSynced()
            }
        } finally {
            stopPolling.set(true)
            pollFuture.get(2, TimeUnit.SECONDS)
            poller.shutdownNow()
        }
        val wallMs = (System.nanoTime() - startNs) / 1_000_000L

        val p95Ms = synchronized(pollLatenciesNs) {
            if (pollLatenciesNs.isEmpty()) 0.0 else {
                val sorted = pollLatenciesNs.sorted()
                val idx = ((sorted.size - 1) * 0.95).toInt()
                sorted[idx] / 1_000_000.0
            }
        }

        // Verify all 500 entries persisted as added after simulated restart.
        store.reset()
        val finalQ = store.load(dir, qid)!!
        assertEquals("done", finalQ.getString("state"))
        val arr = finalQ.getJSONArray("entries")
        assertEquals(PlaylistQueue.MAX_ENTRIES, arr.length())
        for (i in 0 until arr.length()) {
            assertEquals("added", arr.getJSONObject(i).getString("result"))
        }

        println(
            "bench(${if (batch) "batch" else "playlist"}): " +
                "syncs=${syncs.get()}, writes=${writes.get()}, snapshots=${snapshots.get()}, " +
                "diskReads=${diskReads.get()}, bytesWritten=${bytesWritten.get()}, bytesRead=${bytesRead.get()}, " +
                "wallMs=$wallMs, pollP95Ms=%.3f".format(p95Ms),
        )
        assertTrue("Expected <= 22 syncs, got ${syncs.get()}", syncs.get() <= 22)
        assertTrue("Expected <= 500 snapshots, got ${snapshots.get()}", snapshots.get() <= 500)
        assertTrue("Expected p95 poll latency < 5 ms, got $p95Ms ms", p95Ms < 5.0)
    }
}

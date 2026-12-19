package com.maglev.engine.storage

import org.junit.Assert.assertEquals
import org.junit.Test

class DownloadFileCheckTest {
    @Test
    fun `caches tree accessibility once per unique tree URI per pass`() {
        val cache = DownloadFileCheck.TreeCheckCache()
        val treeChecks = HashMap<String, Int>()
        val docChecks = HashMap<String, Int>()

        fun checkTree(key: String, accessible: Boolean): () -> Boolean = {
            treeChecks[key] = (treeChecks[key] ?: 0) + 1
            accessible
        }

        fun checkDoc(id: String, exists: Boolean?): () -> Boolean? = {
            docChecks[id] = (docChecks[id] ?: 0) + 1
            exists
        }

        assertEquals(
            DownloadFileCheck.Seen.PRESENT,
            DownloadFileCheck.checkDocumentWithCache("tree://a", cache, checkTree("tree://a", true), checkDoc("1", true)),
        )
        assertEquals(
            DownloadFileCheck.Seen.ABSENT,
            DownloadFileCheck.checkDocumentWithCache("tree://a", cache, checkTree("tree://a", true), checkDoc("2", false)),
        )
        assertEquals(
            DownloadFileCheck.Seen.UNKNOWN,
            DownloadFileCheck.checkDocumentWithCache("tree://a", cache, checkTree("tree://a", true), checkDoc("3", null)),
        )
        assertEquals(
            DownloadFileCheck.Seen.PRESENT,
            DownloadFileCheck.checkDocumentWithCache("tree://b", cache, checkTree("tree://b", true), checkDoc("4", true)),
        )

        assertEquals(1, treeChecks["tree://a"])
        assertEquals(1, treeChecks["tree://b"])
        assertEquals(1, docChecks["1"])
        assertEquals(1, docChecks["2"])
        assertEquals(1, docChecks["3"])
        assertEquals(1, docChecks["4"])
    }

    @Test
    fun `inaccessible tree caches false and skips document queries`() {
        val cache = DownloadFileCheck.TreeCheckCache()
        var treeChecks = 0
        var docChecks = 0

        val first = DownloadFileCheck.checkDocumentWithCache(
            treeKey = "tree://revoked",
            treeCache = cache,
            checkTreeAccessible = { treeChecks++; false },
            checkDocExists = { docChecks++; true },
        )
        val second = DownloadFileCheck.checkDocumentWithCache(
            treeKey = "tree://revoked",
            treeCache = cache,
            checkTreeAccessible = { treeChecks++; true },
            checkDocExists = { docChecks++; true },
        )

        assertEquals(DownloadFileCheck.Seen.UNKNOWN, first)
        assertEquals(DownloadFileCheck.Seen.UNKNOWN, second)
        assertEquals(1, treeChecks)
        assertEquals(0, docChecks)
    }

    @Test
    fun `null cache checks tree accessibility on every call`() {
        var treeChecks = 0
        repeat(2) {
            assertEquals(
                DownloadFileCheck.Seen.PRESENT,
                DownloadFileCheck.checkDocumentWithCache(
                    treeKey = "tree://a",
                    treeCache = null,
                    checkTreeAccessible = { treeChecks++; true },
                    checkDocExists = { true },
                ),
            )
        }
        assertEquals(2, treeChecks)
    }
}

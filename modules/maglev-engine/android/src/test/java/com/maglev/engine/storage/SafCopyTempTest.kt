package com.maglev.engine.storage

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

class SafCopyTempTest {
    @Test
    fun `temp names carry the marker and a tag, and a provider extension after it is still recognised`() {
        val tagged = SafCopyTemp.tempName("movie.mp4", "ab12cd34")
        assertEquals("movie.mp4.ab12cd34.maglev.tmp", tagged)
        assertNotEquals(tagged, SafCopyTemp.tempName("movie.mp4", "ffffffff"))
        assertTrue(SafCopyTemp.isTempName(tagged))
        assertTrue(SafCopyTemp.isTempName("$tagged.mp4"))
        assertFalse(SafCopyTemp.isTempName("movie.mp4"))
        assertFalse(SafCopyTemp.isTempName(null))
    }

    @Test
    fun `a leftover temp file never causes FreeName to number the real file`() {
        val taken = setOf(SafCopyTemp.tempName("movie.mp4", "ab12cd34"))
        assertEquals("movie.mp4", FreeName.pick("movie.mp4") { it in taken })
    }

    private class FakeNode(
        var name: String,
        val isDir: Boolean = false,
        val writable: Boolean = true,
    ) {
        val children = ArrayList<FakeNode>()
        var listCalls = 0
        var deleteCalls = 0
        var deleteResult = true

        fun add(child: FakeNode): FakeNode {
            children.add(child)
            return child
        }
    }

    @Test
    fun `resolves shared parent once and lists directory once across multi-file copy`() {
        val root = FakeNode("root", isDir = true)
        val videos = root.add(FakeNode("Videos", isDir = true))
        val show = videos.add(FakeNode("Show", isDir = true))
        show.add(FakeNode("ep1.mkv"))
        show.add(FakeNode("ep2.mkv"))
        show.add(FakeNode("ep3.mkv"))

        val cache = SafTreeCache<FakeNode>()
        var rootLoads = 0
        var findFallbacks = 0

        fun resolve(path: String): FakeNode? {
            val loadedRoot = cache.getOrLoadRoot { rootLoads++; root } ?: return null
            val parts = path.split('/').filter { it.isNotEmpty() }
            var cur = loadedRoot
            var curKey = ""
            for (seg in parts.dropLast(1)) {
                val cached = cache.getDir(curKey, seg)
                if (cached != null) {
                    cur = cached.node
                    curKey = cached.canonicalKey
                    continue
                }
                val found = cache.findChildIgnoreCase(
                    dirKey = curKey,
                    name = seg,
                    listChildren = { cur.listCalls++; cur.children.toTypedArray() },
                    nameOf = { it.name },
                    fallback = { findFallbacks++; null },
                ) ?: return null
                val dir = cache.putDir(curKey, seg, found.node, found.name)
                cur = dir.node
                curKey = dir.canonicalKey
            }
            val leaf = parts.last()
            return cache.findChildIgnoreCase(
                dirKey = curKey,
                name = leaf,
                listChildren = { cur.listCalls++; cur.children.toTypedArray() },
                nameOf = { it.name },
                fallback = { findFallbacks++; null },
            )?.node
        }

        assertEquals("ep1.mkv", resolve("Videos/Show/ep1.mkv")?.name)
        assertEquals("ep2.mkv", resolve("videos/show/ep2.mkv")?.name)
        assertEquals("ep3.mkv", resolve("VIDEOS/SHOW/ep3.mkv")?.name)

        assertEquals(1, rootLoads)
        assertEquals(1, root.listCalls)
        assertEquals(1, videos.listCalls)
        assertEquals(1, show.listCalls)
        assertEquals(0, findFallbacks)
    }

    @Test
    fun `FreeName pick uses cached children and tracks creates renames and deletes`() {
        val dir = FakeNode("Videos", isDir = true)
        dir.add(FakeNode("movie.mkv"))

        val cache = SafTreeCache<FakeNode>()
        var findFallbacks = 0

        fun pickName(desired: String): String = FreeName.pick(desired) { candidate ->
            cache.hasChildIgnoreCase(
                dirKey = "videos",
                name = candidate,
                listChildren = { dir.listCalls++; dir.children.toTypedArray() },
                nameOf = { it.name },
                fallback = { findFallbacks++; false },
            )
        }

        // First pick lists once and avoids the existing file.
        val first = pickName("movie.mkv")
        assertEquals("movie (1).mkv", first)
        assertEquals(1, dir.listCalls)
        assertEquals(0, findFallbacks)

        // Placing a temp file then renaming it to `first` updates the cache without re-listing.
        val tmpName = SafCopyTemp.tempName(first, "abcd1234")
        val tmp = FakeNode(tmpName)
        cache.putChild("videos", tmpName, tmp)
        val placed = FakeNode(first)
        cache.removeChild("videos", tmpName)
        cache.putChild("videos", first, placed)

        // Case-insensitive collision is detected from the cache with zero extra list calls.
        val second = pickName("Movie.mkv")
        assertEquals("Movie (2).mkv", second)
        assertEquals(1, dir.listCalls)
        assertEquals(0, findFallbacks)

        // Deleting `first` frees that name again without re-listing.
        cache.removeChild("videos", first)
        assertEquals("Movie (1).mkv", pickName("Movie.mkv"))
        assertEquals(1, dir.listCalls)
    }

    @Test
    fun `exact match wins over case-insensitive match and survives sibling removal`() {
        val dir = FakeNode("root", isDir = true)
        val lower = dir.add(FakeNode("note.txt"))
        val upper = dir.add(FakeNode("Note.txt"))
        val cache = SafTreeCache<FakeNode>()

        val exactUpper = cache.findChildIgnoreCase(
            dirKey = "",
            name = "Note.txt",
            listChildren = { dir.listCalls++; dir.children.toTypedArray() },
            nameOf = { it.name },
            fallback = { null },
        )
        assertSame(upper, exactUpper?.node)

        val exactLower = cache.findChildExact(
            dirKey = "",
            name = "note.txt",
            listChildren = { dir.listCalls++; dir.children.toTypedArray() },
            nameOf = { it.name },
            fallback = { null },
        )
        assertSame(lower, exactLower?.node)

        // Removing `note.txt` promotes `Note.txt` for case-insensitive lookup.
        cache.removeChild("", "note.txt")
        val afterRemove = cache.findChildIgnoreCase(
            dirKey = "",
            name = "note.txt",
            listChildren = { dir.listCalls++; dir.children.toTypedArray() },
            nameOf = { it.name },
            fallback = { null },
        )
        assertSame(upper, afterRemove?.node)
        assertEquals(1, dir.listCalls)
    }

    @Test
    fun `failed listing is not cached and falls back`() {
        val cache = SafTreeCache<FakeNode>()
        val fallbackNode = FakeNode("a.txt")
        var listAttempts = 0
        var fallbackCalls = 0

        val first = cache.findChildIgnoreCase(
            dirKey = "dir",
            name = "a.txt",
            listChildren = { listAttempts++; null },
            nameOf = { it.name },
            fallback = { fallbackCalls++; SafTreeCache.Entry(fallbackNode, fallbackNode.name) },
        )
        assertSame(fallbackNode, first?.node)

        val second = cache.findChildIgnoreCase(
            dirKey = "dir",
            name = "a.txt",
            listChildren = { listAttempts++; arrayOf(fallbackNode) },
            nameOf = { it.name },
            fallback = { fallbackCalls++; null },
        )
        assertSame(fallbackNode, second?.node)
        assertEquals(2, listAttempts)
        assertEquals(1, fallbackCalls)
    }

    @Test
    fun `provider-renamed directory caches both requested and actual keys and invalidates together`() {
        val cache = SafTreeCache<FakeNode>()
        val dir = FakeNode("My_Show", isDir = true)

        val stored = cache.putDir("videos", "My:Show", dir, "My_Show")
        assertEquals("videos/my_show", stored.canonicalKey)
        assertSame(dir, cache.getDir("videos", "My:Show")?.node)
        assertSame(dir, cache.getDir("videos", "My_Show")?.node)

        cache.invalidateDir("videos/my_show")
        assertNull(cache.getDir("videos", "My:Show"))
        assertNull(cache.getDir("videos", "My_Show"))
    }

    @Test
    fun `removeChild by alias key invalidates canonical directory and nested entries`() {
        val cache = SafTreeCache<FakeNode>()
        val show = FakeNode("My_Show", isDir = true)
        val season = FakeNode("Season 1", isDir = true)

        cache.putDir("videos", "My:Show", show, "My_Show")
        cache.putDir("videos/my_show", "Season 1", season, "Season 1")
        cache.findChildIgnoreCase(
            dirKey = "videos/my_show",
            name = "ep1.mkv",
            listChildren = { arrayOf(season) },
            nameOf = { it.name },
            fallback = { null },
        )
        assertTrue(cache.hasListing("videos/my_show"))

        cache.removeChild("videos", "My:Show")
        assertNull(cache.getDir("videos", "My:Show"))
        assertNull(cache.getDir("videos", "My_Show"))
        assertNull(cache.getDir("videos/my_show", "Season 1"))
        assertFalse(cache.hasListing("videos/my_show"))
    }

    @Test
    fun `invalidateChildren refreshes listing once so concurrent writer files are seen`() {
        val dir = FakeNode("Videos", isDir = true)
        dir.add(FakeNode("movie.mkv"))

        val cache = SafTreeCache<FakeNode>()
        fun pickName(desired: String): String = FreeName.pick(desired) { candidate ->
            cache.hasChildIgnoreCase(
                dirKey = "videos",
                name = candidate,
                listChildren = { dir.listCalls++; dir.children.toTypedArray() },
                nameOf = { it.name },
                fallback = { false },
            )
        }

        assertEquals("Movie (1).mkv", pickName("Movie.mkv"))
        assertEquals(1, dir.listCalls)

        // Simulate another job creating "Movie (1).mkv" behind this cache's back.
        dir.add(FakeNode("Movie (1).mkv"))
        cache.invalidateChildren("videos")
        assertFalse(cache.hasListing("videos"))

        assertEquals("Movie (2).mkv", pickName("Movie.mkv"))
        assertEquals(2, dir.listCalls)
    }

    @Test
    fun `evaluateTypeFoldersUsable calls listFiles once for all seven type folders`() {
        val root = FakeNode("root", isDir = true)
        root.add(FakeNode("videos", isDir = true, writable = true))
        root.add(FakeNode("Music", isDir = true, writable = false))
        root.add(FakeNode("Documents", isDir = false, writable = true)) // file blocking folder
        root.add(FakeNode("archives", isDir = true, writable = false))
        root.add(FakeNode("Archives", isDir = true, writable = true)) // exact match wins

        val names = listOf("Videos", "Music", "Documents", "Archives", "Apps", "Images", "Other")
        var fallbackCalls = 0
        val result = evaluateTypeFoldersUsable(
            names = names,
            listChildren = { root.listCalls++; root.children.toTypedArray() },
            nameOf = { it.name },
            isWritableDir = { it.isDir && it.writable },
            findFallback = { fallbackCalls++; null },
        )

        assertEquals(1, root.listCalls)
        assertEquals(0, fallbackCalls)
        assertEquals(true, result["Videos"]) // matched `videos`
        assertEquals(false, result["Music"]) // read-only directory
        assertEquals(false, result["Documents"]) // regular file in the way
        assertEquals(true, result["Archives"]) // exact writable match wins over `archives`
        assertEquals(true, result["Apps"]) // absent
        assertEquals(true, result["Images"]) // absent
        assertEquals(true, result["Other"]) // absent
    }

    @Test
    fun `evaluateTypeFoldersUsable falls back when listFiles returns null`() {
        val music = FakeNode("Music", isDir = false)
        val result = evaluateTypeFoldersUsable(
            names = listOf("Videos", "Music"),
            listChildren = { null },
            nameOf = { it.name },
            isWritableDir = { it.isDir && it.writable },
            findFallback = { if (it == "Music") music else null },
        )
        assertEquals(true, result["Videos"])
        assertEquals(false, result["Music"])
    }

    @Test
    fun `deletePathInTree walks upward on retained ancestors without re-walking from root`() {
        val root = FakeNode("root", isDir = true)
        val a = root.add(FakeNode("a", isDir = true))
        val b = a.add(FakeNode("b", isDir = true))
        val c = b.add(FakeNode("c", isDir = true))
        val file = c.add(FakeNode("ep1.mkv"))

        var findChildCalls = 0
        val deletedKeys = ArrayList<String>()

        val ok = deletePathInTree(
            root = root,
            relativePath = "a/b/c/ep1.mkv",
            findChild = { dir, _, seg ->
                findChildCalls++
                dir.children.firstOrNull { it.name.equals(seg, ignoreCase = true) }
                    ?.let { SafTreeCache.Entry(it, it.name) }
            },
            deleteNode = { node ->
                node.deleteCalls++
                if (node.deleteResult) {
                    listOf(root, a, b, c).forEach { it.children.remove(node) }
                }
                node.deleteResult
            },
            isEmptyDir = { it.isDir && it.children.isEmpty() },
            onDeleted = { deletedKeys.add(it.relKey) },
        )

        assertTrue(ok)
        // Exactly 4 downward lookups (a, b, c, ep1.mkv) — zero re-walks from root!
        assertEquals(4, findChildCalls)
        assertEquals(listOf("a/b/c/ep1.mkv", "a/b/c", "a/b", "a"), deletedKeys)
        assertEquals(1, file.deleteCalls)
        assertEquals(1, c.deleteCalls)
        assertEquals(1, b.deleteCalls)
        assertEquals(1, a.deleteCalls)
        assertEquals(0, root.deleteCalls)
    }

    @Test
    fun `deletePathInTree stops ascending at a non-empty parent and handles missing or empty path`() {
        val root = FakeNode("root", isDir = true)
        val a = root.add(FakeNode("a", isDir = true))
        val b = a.add(FakeNode("b", isDir = true))
        val ep1 = b.add(FakeNode("ep1.mkv"))
        val ep2 = b.add(FakeNode("ep2.mkv"))

        val deleted = ArrayList<String>()
        val ok = deletePathInTree(
            root = root,
            relativePath = "a/b/ep1.mkv",
            findChild = { dir, _, seg ->
                dir.children.firstOrNull { it.name.equals(seg, ignoreCase = true) }
                    ?.let { SafTreeCache.Entry(it, it.name) }
            },
            deleteNode = { node ->
                listOf(root, a, b).forEach { it.children.remove(node) }
                true
            },
            isEmptyDir = { it.isDir && it.children.isEmpty() },
            onDeleted = { deleted.add(it.relKey) },
        )
        assertTrue(ok)
        assertEquals(listOf("a/b/ep1.mkv"), deleted)
        assertTrue(b.children.contains(ep2))
        assertEquals(1, a.children.size)

        // Failed file delete returns false and leaves ancestors untouched.
        ep2.deleteResult = false
        val failed = deletePathInTree(
            root = root,
            relativePath = "a/b/ep2.mkv",
            findChild = { dir, _, seg ->
                dir.children.firstOrNull { it.name.equals(seg, ignoreCase = true) }
                    ?.let { SafTreeCache.Entry(it, it.name) }
            },
            deleteNode = { it.deleteResult },
            isEmptyDir = { it.isDir && it.children.isEmpty() },
        )
        assertFalse(failed)

        // Empty path never deletes root.
        assertTrue(
            deletePathInTree(
                root = root,
                relativePath = "",
                findChild = { _, _, _ -> null },
                deleteNode = { it.deleteCalls++; true },
                isEmptyDir = { true },
            ),
        )
        assertEquals(0, root.deleteCalls)
    }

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

        // Doc "2" returns false so cached tree accessibility is re-checked once to rule out mid-pass unmount.
        assertEquals(2, treeChecks["tree://a"])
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
    fun `mid-pass inaccessible tree re-checks on absent doc caches false and returns UNKNOWN`() {
        val cache = DownloadFileCheck.TreeCheckCache()
        var treeAccessible = true
        var treeChecks = 0
        var docChecks = 0

        val first = DownloadFileCheck.checkDocumentWithCache(
            treeKey = "tree://sd",
            treeCache = cache,
            checkTreeAccessible = { treeChecks++; treeAccessible },
            checkDocExists = { docChecks++; true },
        )
        assertEquals(DownloadFileCheck.Seen.PRESENT, first)
        assertEquals(1, treeChecks)

        // Simulate SD card unmounted mid-pass.
        treeAccessible = false
        val second = DownloadFileCheck.checkDocumentWithCache(
            treeKey = "tree://sd",
            treeCache = cache,
            checkTreeAccessible = { treeChecks++; treeAccessible },
            checkDocExists = { docChecks++; false },
        )
        assertEquals(DownloadFileCheck.Seen.UNKNOWN, second)
        assertEquals(2, treeChecks)
        assertEquals(2, docChecks)

        // Subsequent checks see cached false and skip document IPC completely.
        val third = DownloadFileCheck.checkDocumentWithCache(
            treeKey = "tree://sd",
            treeCache = cache,
            checkTreeAccessible = { treeChecks++; true },
            checkDocExists = { docChecks++; false },
        )
        assertEquals(DownloadFileCheck.Seen.UNKNOWN, third)
        assertEquals(2, treeChecks)
        assertEquals(2, docChecks)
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

    @Test
    fun `writes first entry when no record exists`() {
        val out = StorageManager.updateCopiedFilesJson(
            raw = null,
            recordedTree = null,
            tree = "tree://a",
            rel = "a.mkv",
            actualRel = "Videos/a.mkv",
            wasCopiedInTree = { false },
        )
        assertNotNull(out)
        assertEquals("Videos/a.mkv", JSONObject(out!!).getString("a.mkv"))
    }

    @Test
    fun `skips write when same tree already maps rel to actualRel`() {
        val out = StorageManager.updateCopiedFilesJson(
            raw = """{"a.mkv":"Videos/a.mkv"}""",
            recordedTree = "tree://a",
            tree = "tree://a",
            rel = "a.mkv",
            actualRel = "Videos/a.mkv",
            wasCopiedInTree = { error("should not be called when recordedTree is present") },
        )
        assertNull(out)
    }

    @Test
    fun `adds new mapping when same tree differs`() {
        val out = StorageManager.updateCopiedFilesJson(
            raw = """{"a.mkv":"Videos/a.mkv"}""",
            recordedTree = "tree://a",
            tree = "tree://a",
            rel = "b.mkv",
            actualRel = "Videos/b (1).mkv",
            wasCopiedInTree = { false },
        )
        assertNotNull(out)
        val obj = JSONObject(out!!)
        assertEquals("Videos/a.mkv", obj.getString("a.mkv"))
        assertEquals("Videos/b (1).mkv", obj.getString("b.mkv"))
    }

    @Test
    fun `drops old entries when recordedTree belongs to a different folder`() {
        val out = StorageManager.updateCopiedFilesJson(
            raw = """{"a.mkv":"Videos/a.mkv"}""",
            recordedTree = "tree://old",
            tree = "tree://new",
            rel = "b.mkv",
            actualRel = "b.mkv",
            wasCopiedInTree = { false },
        )
        assertNotNull(out)
        val obj = JSONObject(out!!)
        assertEquals(1, obj.length())
        assertEquals("b.mkv", obj.getString("b.mkv"))
    }

    @Test
    fun `replaces corrupt JSON cleanly`() {
        val out = StorageManager.updateCopiedFilesJson(
            raw = "{not-json",
            recordedTree = "tree://old",
            tree = "tree://new",
            rel = "a.mkv",
            actualRel = "a.mkv",
            wasCopiedInTree = { false },
        )
        assertNotNull(out)
        assertEquals("a.mkv", JSONObject(out!!).getString("a.mkv"))
    }

    @Test
    fun `consults wasCopiedInTree for legacy records with null recordedTree`() {
        var checked = 0
        val same = StorageManager.updateCopiedFilesJson(
            raw = """{"a.mkv":"a.mkv"}""",
            recordedTree = null,
            tree = "tree://a",
            rel = "b.mkv",
            actualRel = "b.mkv",
            wasCopiedInTree = { checked++; true },
        )
        assertNotNull(same)
        val sameObj = JSONObject(same!!)
        assertEquals(2, sameObj.length())
        assertEquals(1, checked)

        val diff = StorageManager.updateCopiedFilesJson(
            raw = """{"a.mkv":"a.mkv"}""",
            recordedTree = null,
            tree = "tree://b",
            rel = "b.mkv",
            actualRel = "b.mkv",
            wasCopiedInTree = { checked++; false },
        )
        assertNotNull(diff)
        val diffObj = JSONObject(diff!!)
        assertEquals(1, diffObj.length())
        assertTrue(diffObj.has("b.mkv"))
        assertEquals(2, checked)
    }

    @Test
    fun `an empty listing is used once and never kept`() {
        val cache = SafTreeCache<FakeNode>()
        var lists = 0
        repeat(2) {
            assertNull(
                cache.findChildIgnoreCase(
                    dirKey = "videos",
                    name = "movie.mkv",
                    listChildren = { lists++; emptyArray() },
                    nameOf = { it.name },
                    fallback = { error("an empty answer is not a failed one") },
                ),
            )
            assertFalse(cache.hasListing("videos"))
        }
        // The folder is listed again each time, so a file that shows up later is found.
        assertEquals(2, lists)
        val late = FakeNode("movie.mkv")
        assertSame(
            late,
            cache.findChildIgnoreCase("videos", "movie.mkv", { lists++; arrayOf(late) }, { it.name }, { null })?.node,
        )
        assertTrue(cache.hasListing("videos"))
    }
}

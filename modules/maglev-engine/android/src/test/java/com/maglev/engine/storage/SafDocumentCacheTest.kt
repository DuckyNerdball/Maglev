package com.maglev.engine.storage

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

class SafDocumentCacheTest {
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
        assertEquals("movie (2).mkv", second)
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
}

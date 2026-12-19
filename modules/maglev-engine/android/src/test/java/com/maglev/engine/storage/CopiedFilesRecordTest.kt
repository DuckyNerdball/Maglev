package com.maglev.engine.storage

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class CopiedFilesRecordTest {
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
}

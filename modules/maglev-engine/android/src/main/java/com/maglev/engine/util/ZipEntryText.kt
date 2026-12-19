package com.maglev.engine.util

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.InputStream
import java.util.zip.ZipEntry
import java.util.zip.ZipFile

/**
 * Reads one text entry out of a ZIP (Safari's bookmarks export is a ZIP that holds Bookmarks.html). Entry names are only
 * compared, never used as paths, so a hostile name can't write anywhere.
 *
 * The entry is found with [ZipFile], which reads the central directory and inflates only the chosen entry, so a big ZIP
 * (Safari's export also holds history) costs one entry's worth of work. A file:// address is opened in place. A content://
 * address is copied once into the cache folder "zip-import" (cleared before and after each read, capped at [MAX_ZIP_BYTES]): a plain stream can't
 * be used because [java.util.zip.ZipInputStream] fails on STORED entries that have a data descriptor, which some ZIP
 * tools write. At most [MAX_ENTRIES] entries are looked at, and the chosen one stops at [maxBytes] inflated.
 *
 * Macintosh resource-fork leftovers (__MACOSX/ and ._ files) never count. When no entry name contains the wanted text,
 * the only .html or .htm at the top level of the ZIP is read instead (Safari may localise the file name).
 */
object ZipEntryText {
    const val MAX_ENTRIES = 1000

    /** The biggest ZIP copied from a content:// address; Safari's export holds history, but not half a gigabyte of it. */
    const val MAX_ZIP_BYTES = 512L * 1024 * 1024

    /** Free space kept beyond the copy, so reading a ZIP never fills the phone. */
    private const val SPACE_MARGIN = 50L * 1024 * 1024

    private class TooBig : Exception()

    private fun isHtml(lower: String) = lower.endsWith(".html") || lower.endsWith(".htm")

    private fun isJunk(name: String): Boolean {
        val parts = name.replace('\\', '/').split('/')
        return parts.contains("__MACOSX") || parts.last().startsWith("._")
    }

    private fun isTopLevel(name: String) = !name.contains('/') && !name.contains('\\')

    /** Reads up to [limit] bytes into [out]; one more byte than that is [TooBig]. */
    private fun readBounded(zip: InputStream, limit: Long, buf: ByteArray, out: ByteArrayOutputStream) {
        var total = 0L
        while (true) {
            val n = zip.read(buf)
            if (n < 0) break
            total += n
            if (total > limit) throw TooBig()
            out.write(buf, 0, n)
        }
    }

    private fun found(name: String, out: ByteArrayOutputStream): Map<String, Any?> =
        linkedMapOf("ok" to true, "name" to name, "text" to out.toString(Charsets.UTF_8.name()))

    fun read(context: Context, uri: String, nameContains: String, maxBytes: Long): Map<String, Any?> {
        val needle = nameContains.trim().lowercase()
        if (needle.isEmpty() || maxBytes <= 0) return Json.failure("INVALID_ARGUMENT", "Missing entry name.")
        val limit = maxBytes.coerceAtMost(Int.MAX_VALUE.toLong() / 4)
        val parsed = try {
            Uri.parse(uri)
        } catch (_: Exception) {
            null
        } ?: return Json.failure("ZIP_UNREADABLE", "Couldn't open that file.")
        return try {
            if (parsed.scheme == "file") readFile(File(parsed.path ?: ""), needle, limit)
            else readContent(context, parsed, needle, limit)
        } catch (_: TooBig) {
            Json.failure("ZIP_ENTRY_TOO_BIG", "That file is too big.")
        } catch (_: Exception) {
            Json.failure("ZIP_UNREADABLE", "Couldn't read that ZIP.")
        }
    }

    /** The size the provider reports for a content:// address, or -1 when it doesn't say (some leave it out or answer 0). */
    private fun knownSize(context: Context, uri: Uri): Long {
        return try {
            context.contentResolver.query(uri, arrayOf(OpenableColumns.SIZE), null, null, null)?.use { c ->
                if (c.moveToFirst() && !c.isNull(0)) c.getLong(0).takeIf { it > 0 } ?: -1L else -1L
            } ?: -1L
        } catch (_: Exception) {
            -1L
        }
    }

    /**
     * Copies a content:// file into a fixed folder of the cache, reads the entry from it and always clears the folder.
     * The copy stops past [MAX_ZIP_BYTES] ([TooBig]) and needs free space for the whole file plus a margin when the size is
     * known; when it isn't, only the margin is required and a disk that fills mid-copy ends as an unreadable file.
     */
    private fun readContent(context: Context, uri: Uri, needle: String, limit: Long): Map<String, Any?> {
        val dir = File(context.cacheDir, "zip-import")
        // A crash or process death mid-copy leaves a file behind: each read starts from an empty folder.
        dir.deleteRecursively()
        if (!dir.mkdirs() && !dir.isDirectory) return Json.failure("ZIP_UNREADABLE", "Couldn't open that file.")
        try {
            val size = knownSize(context, uri)
            if (size > MAX_ZIP_BYTES) throw TooBig()
            val needed = (if (size > 0) size else 0L) + SPACE_MARGIN
            if (dir.usableSpace < needed) return Json.failure("ZIP_UNREADABLE", "Not enough free space to read that file.")
            val temp = File(dir, "bookmarks.zip")
            val src = context.contentResolver.openInputStream(uri) ?: return Json.failure("ZIP_UNREADABLE", "Couldn't open that file.")
            src.use { input ->
                temp.outputStream().use { out ->
                    val buf = ByteArray(16 * 1024)
                    var total = 0L
                    while (true) {
                        val n = input.read(buf)
                        if (n < 0) break
                        total += n
                        if (total > MAX_ZIP_BYTES) throw TooBig()
                        out.write(buf, 0, n)
                    }
                }
            }
            return readFile(temp, needle, limit)
        } finally {
            dir.deleteRecursively()
        }
    }

    private fun readFile(file: File, needle: String, limit: Long): Map<String, Any?> {
        return ZipFile(file).use { zf ->
            val html = ArrayList<ZipEntry>()
            val all = zf.entries()
            var seen = 0
            while (all.hasMoreElements() && seen < MAX_ENTRIES) {
                val e = all.nextElement()
                seen++
                if (!e.isDirectory && isHtml(e.name.lowercase()) && !isJunk(e.name)) html.add(e)
            }
            val pick = html.firstOrNull { it.name.lowercase().contains(needle) }
                ?: html.filter { isTopLevel(it.name) }.singleOrNull()
                ?: return Json.failure("ZIP_ENTRY_NOT_FOUND", "No bookmarks file in that ZIP.")
            val out = ByteArrayOutputStream()
            zf.getInputStream(pick).use { readBounded(it, limit, ByteArray(16 * 1024), out) }
            found(pick.name, out)
        }
    }
}

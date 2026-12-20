package com.maglev.engine.storage

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract
import androidx.documentfile.provider.DocumentFile
import java.io.File
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap

/**
 * Job-scoped cache for a single SAF tree operation (resolved directory handles and child listings).
 * Pure and generic over the node type [D] so it can be unit-tested on the JVM without Android IPC.
 */
internal class SafTreeCache<D : Any> {
    data class Entry<D : Any>(val node: D, val name: String)
    data class DirEntry<D : Any>(val node: D, val actualName: String, val canonicalKey: String)

    private class DirListing<D : Any> {
        val byExact = LinkedHashMap<String, Entry<D>>()
        val byLower = LinkedHashMap<String, Entry<D>>()

        fun put(name: String, node: D, replace: Boolean) {
            val entry = Entry(node, name)
            val lower = name.lowercase(Locale.ROOT)
            if (replace) {
                byExact[name] = entry
                byLower[lower] = entry
            } else {
                if (!byExact.containsKey(name)) byExact[name] = entry
                if (!byLower.containsKey(lower)) byLower[lower] = entry
            }
        }

        fun remove(name: String) {
            val removed = byExact.remove(name) ?: return
            val lower = name.lowercase(Locale.ROOT)
            if (byLower[lower] === removed) {
                val replacement = byExact.entries.firstOrNull { it.key.lowercase(Locale.ROOT) == lower }?.value
                if (replacement != null) byLower[lower] = replacement else byLower.remove(lower)
            }
        }

        fun findExact(name: String): Entry<D>? = byExact[name]

        fun findIgnoreCase(name: String): Entry<D>? =
            byExact[name] ?: byLower[name.lowercase(Locale.ROOT)]

        fun hasNameIgnoreCase(name: String): Boolean =
            byExact.containsKey(name) || byLower.containsKey(name.lowercase(Locale.ROOT))
    }

    private var cachedRoot: D? = null
    private val resolvedDirs = HashMap<String, DirEntry<D>>()
    private val listings = HashMap<String, DirListing<D>>()

    @Synchronized
    fun getOrLoadRoot(loader: () -> D?): D? {
        cachedRoot?.let { return it }
        return loader()?.also { cachedRoot = it }
    }

    @Synchronized
    fun getDir(parentKey: String, segment: String): DirEntry<D>? =
        resolvedDirs[childKey(parentKey, segment)]

    @Synchronized
    fun putDir(parentKey: String, requestedSegment: String, node: D, actualName: String): DirEntry<D> {
        val canonicalKey = childKey(parentKey, actualName)
        val entry = DirEntry(node, actualName, canonicalKey)
        resolvedDirs[canonicalKey] = entry
        val requestedKey = childKey(parentKey, requestedSegment)
        if (requestedKey != canonicalKey) resolvedDirs[requestedKey] = entry
        putChild(parentKey, actualName, node)
        return entry
    }

    @Synchronized
    fun invalidateDir(dirKey: String) {
        val norm = dirKey.lowercase(Locale.ROOT)
        if (norm.isEmpty()) {
            listings.clear()
            resolvedDirs.clear()
            return
        }
        val prefix = "$norm/"
        listings.keys.removeAll { it == norm || it.startsWith(prefix) }
        resolvedDirs.entries.removeAll {
            it.key == norm || it.key.startsWith(prefix) ||
                it.value.canonicalKey == norm || it.value.canonicalKey.startsWith(prefix)
        }
    }

    @Synchronized
    fun hasListing(dirKey: String): Boolean =
        listings.containsKey(dirKey.lowercase(Locale.ROOT))

    @Synchronized
    fun invalidateChildren(dirKey: String) {
        listings.remove(dirKey.lowercase(Locale.ROOT))
    }

    @Synchronized
    private fun ensureListing(
        dirKey: String,
        listChildren: () -> Array<D>?,
        nameOf: (D) -> String?,
    ): DirListing<D>? {
        val norm = dirKey.lowercase(Locale.ROOT)
        listings[norm]?.let { return it }
        val children = listChildren() ?: return null
        val listing = DirListing<D>()
        for (child in children) {
            val cname = nameOf(child) ?: continue
            listing.put(cname, child, replace = false)
        }
        // An empty answer is used once but never kept: a provider that failed quietly also answers empty, and a kept
        // empty listing would hide every file in that folder for the rest of the job.
        if (listing.byExact.isNotEmpty()) listings[norm] = listing
        return listing
    }

    @Synchronized
    fun findChildIgnoreCase(
        dirKey: String,
        name: String,
        listChildren: () -> Array<D>?,
        nameOf: (D) -> String?,
        fallback: () -> Entry<D>?,
    ): Entry<D>? {
        val listing = ensureListing(dirKey, listChildren, nameOf) ?: return fallback()
        return listing.findIgnoreCase(name)
    }

    @Synchronized
    fun findChildExact(
        dirKey: String,
        name: String,
        listChildren: () -> Array<D>?,
        nameOf: (D) -> String?,
        fallback: () -> Entry<D>?,
    ): Entry<D>? {
        val listing = ensureListing(dirKey, listChildren, nameOf) ?: return fallback()
        return listing.findExact(name)
    }

    @Synchronized
    fun hasChildIgnoreCase(
        dirKey: String,
        name: String,
        listChildren: () -> Array<D>?,
        nameOf: (D) -> String?,
        fallback: () -> Boolean,
    ): Boolean {
        val listing = ensureListing(dirKey, listChildren, nameOf) ?: return fallback()
        return listing.hasNameIgnoreCase(name)
    }

    @Synchronized
    fun putChild(dirKey: String, name: String, node: D) {
        val listing = listings[dirKey.lowercase(Locale.ROOT)] ?: return
        listing.put(name, node, replace = true)
    }

    @Synchronized
    fun removeChild(dirKey: String, name: String) {
        val norm = dirKey.lowercase(Locale.ROOT)
        listings[norm]?.remove(name)
        val childDirKey = childKey(norm, name)
        val targetKey = resolvedDirs[childDirKey]?.canonicalKey ?: childDirKey
        if (listings.containsKey(targetKey) || resolvedDirs.containsKey(targetKey) || resolvedDirs.containsKey(childDirKey)) {
            invalidateDir(targetKey)
        }
    }

    companion object {
        fun childKey(parentKey: String, name: String): String {
            val cleanParent = parentKey.trim('/').lowercase(Locale.ROOT)
            val cleanName = name.trim('/').lowercase(Locale.ROOT)
            return when {
                cleanParent.isEmpty() -> cleanName
                cleanName.isEmpty() -> cleanParent
                else -> "$cleanParent/$cleanName"
            }
        }
    }
}

/** One walked segment and its handle, retained by [deletePathInTree] so empty ancestors are deleted without re-walking. */
internal data class PathStep<D : Any>(
    val node: D,
    val relKey: String,
    val parentRelKey: String,
    val actualName: String,
)

/**
 * Walks [relativePath] from [root], returning `(target, ancestors)` where `ancestors` runs from the first segment below
 * [root] down to the target's direct parent ([root] itself is never included).
 */
internal fun <D : Any> findPathWithAncestors(
    root: D,
    relativePath: String,
    findChild: (dir: D, dirKey: String, segment: String) -> SafTreeCache.Entry<D>?,
): Pair<PathStep<D>, List<PathStep<D>>>? {
    val segs = relativePath.split('/').filter { it.isNotEmpty() }
    if (segs.isEmpty()) return null
    var cur = root
    var curKey = ""
    val ancestors = ArrayList<PathStep<D>>(segs.size - 1)
    for (i in segs.indices) {
        val seg = segs[i]
        val found = findChild(cur, curKey, seg) ?: return null
        val stepKey = SafTreeCache.childKey(curKey, found.name)
        val step = PathStep(found.node, stepKey, curKey, found.name)
        if (i < segs.lastIndex) {
            ancestors.add(step)
            cur = found.node
            curKey = stepKey
        } else {
            return step to ancestors
        }
    }
    return null
}

/** Deletes the node at [relativePath] and then walks upward over retained ancestor handles, removing empty folders. */
internal fun <D : Any> deletePathInTree(
    root: D,
    relativePath: String,
    findChild: (dir: D, dirKey: String, segment: String) -> SafTreeCache.Entry<D>?,
    deleteNode: (D) -> Boolean,
    isEmptyDir: (D) -> Boolean,
    onDeleted: (PathStep<D>) -> Unit = {},
): Boolean {
    val (target, ancestors) = findPathWithAncestors(root, relativePath, findChild) ?: return true
    if (!deleteNode(target.node)) return false
    onDeleted(target)
    for (i in ancestors.lastIndex downTo 0) {
        val dir = ancestors[i]
        if (!isEmptyDir(dir.node) || !deleteNode(dir.node)) break
        onDeleted(dir)
    }
    return true
}

/** Evaluates whether each folder name in [names] is absent or a writable directory, calling [listChildren] once. */
internal fun <D : Any> evaluateTypeFoldersUsable(
    names: List<String>,
    listChildren: () -> Array<D>?,
    nameOf: (D) -> String?,
    isWritableDir: (D) -> Boolean,
    findFallback: (String) -> D?,
): Map<String, Boolean> {
    val children = listChildren()
    val out = LinkedHashMap<String, Boolean>(names.size)
    if (children == null) {
        for (name in names) {
            val existing = findFallback(name)
            out[name] = existing == null || isWritableDir(existing)
        }
        return out
    }
    val byExact = HashMap<String, D>(children.size)
    val byLower = HashMap<String, D>(children.size)
    for (child in children) {
        val cname = nameOf(child) ?: continue
        if (!byExact.containsKey(cname)) byExact[cname] = child
        val lower = cname.lowercase(Locale.ROOT)
        if (!byLower.containsKey(lower)) byLower[lower] = child
    }
    for (name in names) {
        val existing = byExact[name] ?: byLower[name.lowercase(Locale.ROOT)]
        out[name] = existing == null || isWritableDir(existing)
    }
    return out
}

/** Storage Access Framework helpers: persisted permission, tree to path, copy into a tree. */
object SafStorageManager {
    private val treeLocks = ConcurrentHashMap<String, Any>()
    private fun lockFor(treeUri: Uri): Any = treeLocks.computeIfAbsent(treeUri.toString()) { Any() }

    /**
     * Job-scoped cache for a single batch SAF operation (multi-file copy, staging cleanup, read-in, or delete).
     * Create one for the batch and discard it when the batch finishes so stale handles never persist across user actions.
     */
    class SafDocumentCache {
        private val inner = SafTreeCache<DocumentFile>()

        internal fun root(context: Context, treeUri: Uri): DocumentFile? =
            inner.getOrLoadRoot { DocumentFile.fromTreeUri(context, treeUri) }

        internal fun getDir(parentKey: String, segment: String): SafTreeCache.DirEntry<DocumentFile>? =
            inner.getDir(parentKey, segment)

        internal fun putDir(
            parentKey: String,
            requestedSegment: String,
            dir: DocumentFile,
            actualName: String,
        ): SafTreeCache.DirEntry<DocumentFile> =
            inner.putDir(parentKey, requestedSegment, dir, actualName)

        internal fun findChildIgnoreCase(
            context: Context,
            dir: DocumentFile,
            dirKey: String,
            name: String,
        ): SafTreeCache.Entry<DocumentFile>? =
            inner.findChildIgnoreCase(
                dirKey = dirKey,
                name = name,
                listChildren = { listChildrenOrNull(context, dir) },
                nameOf = { it.name },
                fallback = { dir.findFile(name)?.let { SafTreeCache.Entry(it, it.name ?: name) } },
            )

        internal fun findChildExact(
            context: Context,
            dir: DocumentFile,
            dirKey: String,
            name: String,
        ): SafTreeCache.Entry<DocumentFile>? =
            inner.findChildExact(
                dirKey = dirKey,
                name = name,
                listChildren = { listChildrenOrNull(context, dir) },
                nameOf = { it.name },
                fallback = { dir.findFile(name)?.let { SafTreeCache.Entry(it, it.name ?: name) } },
            )

        internal fun hasChild(context: Context, dir: DocumentFile, dirKey: String, name: String): Boolean =
            inner.hasChildIgnoreCase(
                dirKey = dirKey,
                name = name,
                listChildren = { listChildrenOrNull(context, dir) },
                nameOf = { it.name },
                fallback = { dir.findFile(name) != null },
            )

        internal fun hasListing(dirKey: String): Boolean = inner.hasListing(dirKey)
        internal fun putChild(dirKey: String, name: String, doc: DocumentFile) = inner.putChild(dirKey, name, doc)
        internal fun removeChild(dirKey: String, name: String) = inner.removeChild(dirKey, name)
        internal fun invalidateDir(dirKey: String) = inner.invalidateDir(dirKey)
        internal fun invalidateChildren(dirKey: String) = inner.invalidateChildren(dirKey)
    }

    /**
     * Lists direct children of [dir], guarding against `androidx.documentfile:1.0.1` `TreeDocumentFile.listFiles()`
     * swallowing provider exceptions into `emptyArray()`. Returns null when the provider query fails so callers
     * fall back to `findFile` instead of caching or acting on a bogus empty listing.
     */
    private fun listChildrenOrNull(context: Context, dir: DocumentFile): Array<DocumentFile>? {
        val children = try {
            dir.listFiles()
        } catch (_: Exception) {
            return null
        }
        if (children.isNotEmpty()) return children
        return try {
            val childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(
                dir.uri,
                DocumentsContract.getDocumentId(dir.uri),
            )
            val cursor = context.contentResolver.query(
                childrenUri,
                arrayOf(DocumentsContract.Document.COLUMN_DOCUMENT_ID),
                null,
                null,
                null,
            ) ?: return null
            cursor.use {
                // Non-empty cursor means listFiles() swallowed an exception and returned a bogus empty array.
                if (it.moveToFirst()) null else emptyArray()
            }
        } catch (_: Exception) {
            null
        }
    }

    /** Looks up a child ignoring ASCII/Unicode case so existing `videos` matches `Videos`. */
    private fun findChildIgnoreCase(context: Context, dir: DocumentFile, name: String): DocumentFile? {
        val children = listChildrenOrNull(context, dir) ?: return dir.findFile(name)
        var fallback: DocumentFile? = null
        for (child in children) {
            val cname = child.name ?: continue
            if (cname == name) return child
            if (fallback == null && cname.equals(name, ignoreCase = true)) fallback = child
        }
        return fallback
    }

    /** Finds or creates a direct child directory under [treeUri], serialized per tree. */
    private fun findOrCreateSubdir(
        context: Context,
        treeUri: Uri,
        parent: DocumentFile,
        name: String,
        cache: SafDocumentCache? = null,
        parentKey: String = "",
    ): SafTreeCache.DirEntry<DocumentFile>? {
        cache?.getDir(parentKey, name)?.let { return it }
        return synchronized(lockFor(treeUri)) {
            cache?.getDir(parentKey, name)?.let { return@synchronized it }
            val hadCachedListing = cache?.hasListing(parentKey) == true
            var existing = if (cache != null) {
                cache.findChildIgnoreCase(context, parent, parentKey, name)
            } else {
                findChildIgnoreCase(context, parent, name)?.let { SafTreeCache.Entry(it, it.name ?: name) }
            }
            if (existing == null && hadCachedListing && cache != null) {
                cache.invalidateChildren(parentKey)
                existing = cache.findChildIgnoreCase(context, parent, parentKey, name)
            }
            when {
                existing != null && existing.node.isDirectory && existing.node.canWrite() ->
                    cache?.putDir(parentKey, name, existing.node, existing.name)
                        ?: SafTreeCache.DirEntry(existing.node, existing.name, SafTreeCache.childKey(parentKey, existing.name))
                existing == null -> {
                    val created = parent.createDirectory(name)?.takeIf { it.isDirectory && it.canWrite() }
                        ?: return@synchronized null
                    val actualName = created.name ?: name
                    cache?.putDir(parentKey, name, created, actualName)
                        ?: SafTreeCache.DirEntry(created, actualName, SafTreeCache.childKey(parentKey, actualName))
                }
                else -> null
            }
        }
    }

    /**
     * Opens the folder at [path] below [root], making each level that is missing. The levels are split on `/`, so a playlist's
     * folder inside a type folder (`Videos/Mix`) works like a single level. Gives the folder and its path as the provider
     * names the levels (a provider may rename a level it creates), or null when a level can't be used.
     */
    private fun findOrCreatePath(
        context: Context,
        treeUri: Uri,
        root: DocumentFile,
        path: String,
        cache: SafDocumentCache? = null,
    ): Pair<DocumentFile, String>? {
        var dir = root
        var dirKey = ""
        val names = ArrayList<String>()
        for (part in path.split('/')) {
            val level = part.trim()
            if (level.isEmpty()) continue
            val next = findOrCreateSubdir(context, treeUri, dir, level, cache, dirKey) ?: return null
            names.add(next.actualName)
            dir = next.node
            dirKey = next.canonicalKey
        }
        return if (names.isEmpty()) null else dir to names.joinToString("/")
    }

    fun takePersistablePermission(context: Context, treeUri: Uri): Boolean {
        return try {
            val flags = Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
            context.contentResolver.takePersistableUriPermission(treeUri, flags)
            true
        } catch (_: Exception) {
            false
        }
    }

    /** True while the app still holds read and write on [treeUri]. */
    fun hasPersistedPermission(context: Context, treeUri: Uri): Boolean =
        context.contentResolver.persistedUriPermissions.any {
            it.uri == treeUri && it.isReadPermission && it.isWritePermission
        }

    /** `primary:Movies/X` becomes `/storage/emulated/0/Movies/X`. Other volumes map to `/storage/<id>/...`. */
    fun treeToPosixPath(treeUri: Uri): String? {
        return try {
            val docId = DocumentsContract.getTreeDocumentId(treeUri)
            val idx = docId.indexOf(':')
            if (idx < 0) return null
            val volume = docId.substring(0, idx)
            val rel = docId.substring(idx + 1)
            val root = if (volume == "primary") "/storage/emulated/0" else "/storage/$volume"
            if (rel.isEmpty()) root else "$root/$rel"
        } catch (_: Exception) {
            null
        }
    }

    /**
     * The external-storage document for a POSIX path, the reverse of [treeToPosixPath]: `/storage/emulated/0/Download/X`
     * becomes `primary:Download/X`, and `/storage/1234-ABCD/X` (an SD card) becomes `1234-ABCD:X`. Null for a path on no
     * shared volume (app-private folders), which the picker can't open at.
     */
    fun documentUriForPath(path: String): Uri? {
        val clean = path.trimEnd('/')
        val primary = "/storage/emulated/0"
        val docId = when {
            clean == primary -> "primary:"
            clean.startsWith("$primary/") -> "primary:" + clean.removePrefix("$primary/")
            clean.startsWith("/storage/") -> {
                val rest = clean.removePrefix("/storage/")
                val volume = rest.substringBefore('/')
                if (volume.isEmpty() || volume == "emulated" || volume == "self") return null
                "$volume:" + rest.substringAfter('/', "")
            }
            else -> return null
        }
        return try {
            DocumentsContract.buildDocumentUri("com.android.externalstorage.documents", docId)
        } catch (_: Exception) {
            null
        }
    }

    fun displayName(context: Context, treeUri: Uri): String =
        DocumentFile.fromTreeUri(context, treeUri)?.name ?: treeUri.lastPathSegment ?: "Selected folder"

    /** Shown when the picked folder can't be opened at all. The export maps this one to "pick the folder again". */
    const val FOLDER_GONE = "Folder is no longer available"

    /** True when the tree root itself can be read/created under [treeUri]. */
    fun isRootWritable(context: Context, treeUri: Uri): Boolean {
        val root = DocumentFile.fromTreeUri(context, treeUri) ?: return false
        return root.exists() && root.isDirectory && root.canWrite()
    }

    /**
     * Checks root writability once, calls `root.listFiles()` once, and reports for each name in [names] whether it is
     * absent (can be created on demand) or is a writable directory. Returns null when the tree root itself is missing
     * or not writable.
     */
    fun probeTypeFoldersUsable(context: Context, treeUri: Uri, names: List<String>): Map<String, Boolean>? {
        val root = DocumentFile.fromTreeUri(context, treeUri) ?: return null
        if (!root.exists() || !root.isDirectory || !root.canWrite()) return null
        return evaluateTypeFoldersUsable(
            names = names,
            listChildren = { listChildrenOrNull(context, root) },
            nameOf = { it.name },
            isWritableDir = { it.isDirectory && it.canWrite() },
            findFallback = { root.findFile(it) },
        )
    }

    /** True when [name] is absent (can be created on demand) or is a writable directory under [treeUri]. */
    fun isTypeFolderUsable(context: Context, treeUri: Uri, name: String): Boolean =
        probeTypeFoldersUsable(context, treeUri, listOf(name))?.get(name) ?: true

    /**
     * Copies [source] into the tree at [relativePath] (segments separated by `/`).
     * Skips files that already exist with the same size unless [replace] is set. Blocking, call from IO.
     * Returns null on success (or when the target exists with the source size) and a plain-English error otherwise.
     * A missing source is a failure.
     */
    fun copyFileIntoTree(context: Context, treeUri: Uri, relativePath: String, source: File, replace: Boolean = false): String? {
        if (!source.exists()) return "Missing file: $relativePath"
        val root = DocumentFile.fromTreeUri(context, treeUri) ?: return FOLDER_GONE
        val parts = relativePath.split('/').filter { it.isNotEmpty() }
        if (parts.isEmpty()) return null
        var dir: DocumentFile = root
        for (seg in parts.dropLast(1)) {
            dir = findOrCreateSubdir(context, treeUri, dir, seg)?.node ?: return "Could not create folder $seg"
        }
        val name = parts.last()
        val existing = findChildIgnoreCase(context, dir, name)
        if (!replace && existing != null && sameBytes(context, existing, source)) return null
        return placeCopy(context, dir, name, source, replaceExisting = true, pendingKey = null).error
    }

    /** What [copyTorrentFileIntoTree] did. [writtenRel] is the path in the tree the file now has. */
    data class FileCopy(val error: String?, val writtenRel: String?, val notWhole: Boolean = false)

    /**
     * Copies one torrent file into the tree at [relativePath] and never replaces a file Maglev didn't write. [earlier]
     * is the tree path an earlier run of this same copy recorded for this file: only that file may be skipped (same
     * size) or replaced (a copy that was cut short). Anything else at the target, a file of the user's or a folder,
     * stays untouched and the copy gets a free name (`Movie (1).mkv`). [record] is told the path about to be written,
     * before the rename, so a copy killed right after it is still recognised as Maglev's own. Blocking, call from IO.
     */
    fun copyTorrentFileIntoTree(
        context: Context,
        treeUri: Uri,
        relativePath: String,
        source: File,
        earlier: String?,
        record: (String) -> Unit,
        cache: SafDocumentCache? = null,
    ): FileCopy {
        val (first, createFailed) = copyTorrentFileOnce(context, treeUri, relativePath, source, earlier, record, cache)
        if (!createFailed || cache == null) return first
        // A folder renamed or deleted in a file manager during the copy leaves the cached handle pointing at nothing,
        // so every later file in it would fail to be created. Forget what the cache knows and walk the path once more.
        cache.invalidateDir("")
        return copyTorrentFileOnce(context, treeUri, relativePath, source, earlier, record, cache).first
    }

    /** One walk and copy for [copyTorrentFileIntoTree]; the flag is true when the file couldn't be created in its folder. */
    private fun copyTorrentFileOnce(
        context: Context,
        treeUri: Uri,
        relativePath: String,
        source: File,
        earlier: String?,
        record: (String) -> Unit,
        cache: SafDocumentCache?,
    ): Pair<FileCopy, Boolean> {
        fun done(c: FileCopy) = c to false
        if (!source.exists()) return done(FileCopy("Missing file: $relativePath", null))
        val root = cache?.root(context, treeUri) ?: DocumentFile.fromTreeUri(context, treeUri) ?: return done(FileCopy(FOLDER_GONE, null))
        val parts = relativePath.split('/').filter { it.isNotEmpty() }
        if (parts.isEmpty()) return done(FileCopy(null, null))
        var dir: DocumentFile = root
        var dirKey = ""
        val dirNames = ArrayList<String>()
        for (seg in parts.dropLast(1)) {
            val next = findOrCreateSubdir(context, treeUri, dir, seg, cache, dirKey)
                // A cached parent folder that is gone fails here too, so it gets the same second walk.
                ?: return FileCopy("Could not create folder $seg", null) to true
            dir = next.node
            dirKey = next.canonicalKey
            dirNames.add(next.actualName)
        }
        val dirRel = dirNames.joinToString("/")
        fun relOf(n: String) = if (dirRel.isEmpty()) n else "$dirRel/$n"
        val ownName = earlier
            ?.takeIf { it.substringBeforeLast('/', "").equals(dirRel, ignoreCase = true) }
            ?.substringAfterLast('/')
        val ownEntry = ownName?.let {
            if (cache != null) cache.findChildIgnoreCase(context, dir, dirKey, it)
            else findChildIgnoreCase(context, dir, it)?.let { doc -> SafTreeCache.Entry(doc, doc.name ?: it) }
        }?.takeIf { it.node.isFile }
        if (ownEntry != null && sameBytes(context, ownEntry.node, source)) {
            return done(FileCopy(null, relOf(ownEntry.name)))
        }
        // A file already there with the very same bytes (read in before the download, or put there by the user) needs
        // no second copy. Equal size alone proves nothing, so a different file keeps its name and this one gets a free name.
        val targetLeaf = parts.last()
        val sameEntry = (if (cache != null) {
            cache.findChildIgnoreCase(context, dir, dirKey, targetLeaf)
        } else {
            findChildIgnoreCase(context, dir, targetLeaf)?.let { doc -> SafTreeCache.Entry(doc, doc.name ?: targetLeaf) }
        })?.takeIf { it.node.isFile && it.name != ownEntry?.name }
        if (sameEntry != null && sameBytes(context, sameEntry.node, source)) {
            return done(FileCopy(null, relOf(sameEntry.name)))
        }
        val out = placeCopy(
            context, dir, targetLeaf, source, replaceExisting = false, pendingKey = null,
            ownName = ownEntry?.name,
            onTarget = { record(relOf(it)) },
            cache = cache,
            dirKey = dirKey,
        )
        return if (out.error != null) (FileCopy(out.error, null, out.notWhole) to out.createFailed) else done(FileCopy(null, relOf(out.name ?: targetLeaf)))
    }

    /** What [copyNewFileIntoTree] did. [error] is null on success; [uri] and [name] name the document it created. */
    data class CopyOutcome(
        val error: String?,
        val uri: Uri?,
        val name: String?,
        val fellBackToRoot: Boolean = false,
        val resolvedSubfolder: String? = null,
        /** The document couldn't be created at all: the folder handle may be gone. */
        val createFailed: Boolean = false,
        /** The copy was cut off: the folder held less than the whole file (a FAT32 card stops at 4 GB). */
        val notWhole: Boolean = false,
    )

    /** Resolves `<tree>/<subfolder>` when writable, or returns `"" to true` (fall back to tree root) if blocked. */
    fun prepareSubfolderInTree(
        context: Context,
        treeUri: Uri,
        subfolder: String?,
        cache: SafDocumentCache? = null,
    ): Pair<String, Boolean> {
        val clean = subfolder?.trim() ?: ""
        if (clean.isEmpty()) return "" to false
        val root = cache?.root(context, treeUri) ?: DocumentFile.fromTreeUri(context, treeUri) ?: return "" to false
        if (!root.exists() || !root.isDirectory || !root.canWrite()) return "" to false
        val made = findOrCreatePath(context, treeUri, root, clean, cache)
        return if (made != null) (made.second to false) else ("" to true)
    }

    /**
     * Copies [source] into `<tree>/<subfolder>` when usable, or the root of the tree otherwise if that subfolder is
     * missing/blocked. Never falls back on write errors inside a usable subfolder so storage-full and transient errors
     * surface directly.
     */
    fun copyNewFileIntoTree(
        context: Context,
        treeUri: Uri,
        name: String,
        source: File,
        pendingKey: String? = null,
        subfolder: String? = null,
    ): CopyOutcome {
        if (!source.exists()) return CopyOutcome("Missing file: $name", null, null)
        val root = DocumentFile.fromTreeUri(context, treeUri) ?: return CopyOutcome(FOLDER_GONE, null, null)
        val cleanSub = subfolder?.trim().orEmpty()
        var fellBack = false
        var actualSub: String? = null
        var dir: DocumentFile = root
        if (cleanSub.isNotEmpty()) {
            val resolvedSub = findOrCreatePath(context, treeUri, root, cleanSub)
            if (resolvedSub != null) {
                dir = resolvedSub.first
                actualSub = resolvedSub.second
            } else {
                fellBack = true
            }
        }
        if (pendingKey != null) {
            // An earlier run made this copy and died before it was marked copied. Only the exact document it made, in the
            // folder it made it in, is looked at. A mark from another folder (the download folder changed since), one
            // whose document is gone or renamed, or a mark from an older build that holds only a name is cleared and
            // nothing is touched, so a file of the user's that only shares the name is never adopted or deleted.
            val pending = StorageManager.pendingFinal(context, pendingKey)
            if (pending != null) {
                val inRoot = dir != root && pending.folder == root.uri.toString()
                val sameFolder = inRoot || pending.folder == dir.uri.toString()
                val done = pending.doc?.takeIf { sameFolder }
                    ?.let { try { DocumentFile.fromSingleUri(context, Uri.parse(it)) } catch (_: Exception) { null } }
                    ?.takeIf { try { it.isFile && it.name == pending.name } catch (_: Exception) { false } }
                if (done != null) {
                    when (landed(context, done.uri, source.length())) {
                        Landed.WHOLE -> return CopyOutcome(null, done.uri, pending.name, fellBack || inRoot, if (inRoot) null else actualSub)
                        // It may well be whole, so it stays with its mark and the phone copy stays; the next run checks it again.
                        Landed.UNREADABLE -> return CopyOutcome(unreadable(pending.name), null, null)
                        // Proven cut off, and Maglev made it, so it goes. When it can't, the mark stays for the next run.
                        Landed.SHORT -> if (!deleteDocument(context, done.uri)) {
                            return CopyOutcome(notWhole(pending.name), null, null, notWhole = true)
                        }
                    }
                }
                StorageManager.clearPendingFinal(context, pendingKey)
            }
        }
        val first = placeCopy(context, dir, name, source, replaceExisting = false, pendingKey = pendingKey)
        return first.copy(fellBackToRoot = fellBack, resolvedSubfolder = actualSub)
    }

    /** True when the provider lets Maglev rename the document at [uri] (some SD cards and cloud providers don't). */
    private fun renameSupported(context: Context, uri: Uri): Boolean = try {
        context.contentResolver.query(uri, arrayOf(DocumentsContract.Document.COLUMN_FLAGS), null, null, null)?.use { c ->
            c.moveToFirst() && (c.getInt(0) and DocumentsContract.Document.FLAG_SUPPORTS_RENAME) != 0
        } ?: false
    } catch (_: Exception) {
        false
    }

    /**
     * What [writeVerified] found: [error] is null when the copy is all there; [short] when it was proven cut off;
     * [unreadable] when it was written in full but couldn't be read back, so it may well be whole.
     */
    private data class Written(val error: String?, val short: Boolean = false, val unreadable: Boolean = false)

    /** Streams [source] into the document at [doc] and checks that the copy is really all there ([landed]). */
    private fun writeVerified(context: Context, doc: DocumentFile, source: File, label: String): Written {
        return try {
            context.contentResolver.openOutputStream(doc.uri, "wt")?.use { out ->
                source.inputStream().use { it.copyTo(out, 256 * 1024) }
                out.flush()
                syncOut(out)
            } ?: return Written("Couldn't write $label in your folder.")
            val found = landed(context, doc.uri, source.length())
            if (found != Landed.WHOLE) android.util.Log.w(LOG_TAG, "copy check after the write: $found")
            when (found) {
                Landed.WHOLE -> Written(null)
                Landed.SHORT -> Written(notWhole(label), short = true)
                Landed.UNREADABLE -> Written(unreadable(label), unreadable = true)
            }
        } catch (e: Exception) {
            // A write or sync that stopped part way (a FAT32 card at 4 GB answers EFBIG or EIO) leaves a copy that is
            // cut off: said so, so the caller doesn't write the whole file to that folder again every minute.
            val after = landed(context, doc.uri, source.length())
            android.util.Log.w(LOG_TAG, "copy into the folder failed: ${e.javaClass.simpleName} errno=${errnoOf(e)} copy=$after")
            Written(e.message ?: "Copy failed for $label", short = after == Landed.SHORT)
        }
    }

    private const val LOG_TAG = "MaglevSaf"

    /** The errno of the first ErrnoException in [e]'s causes, or null. */
    private fun errnoOf(e: Throwable): Int? {
        var t: Throwable? = e
        var depth = 0
        while (t != null && depth++ < 8) {
            if (t is android.system.ErrnoException) return t.errno
            t = t.cause
        }
        return null
    }

    /**
     * Pushes what was written to the storage before the check, so an error writing it back fails the copy. A stream that
     * is not a file the system can sync (a pipe from a provider) answers EINVAL or EROFS and is left as it is.
     */
    private fun syncOut(out: java.io.OutputStream) {
        val fd = (out as? java.io.FileOutputStream)?.fd ?: return
        try {
            android.system.Os.fsync(fd)
        } catch (e: android.system.ErrnoException) {
            if (e.errno != android.system.OsConstants.EINVAL && e.errno != android.system.OsConstants.EROFS) throw e
        }
    }

    /** A copy that is cut off: the folder (a FAT32 card stops at 4 GB) couldn't hold it, and the phone copy stays. */
    private fun notWhole(label: String) = "Your folder couldn't hold all of $label, so it stays on the phone."

    /** A copy that can't be read back: nothing says why, so the words don't blame the folder's space. */
    private fun unreadable(label: String) = "Couldn't save $label to your folder."

    /** What [landed] found. */
    enum class Landed { WHOLE, SHORT, UNREADABLE }

    /**
     * Whether the document at [uri] really holds [expected] bytes. For a regular file, WHOLE only when a fresh read
     * handle reports that size and the last byte reads back; SHORT when the size differs or the last byte is past the
     * end. Android's file layer can cut a write off at a FAT32 card's 4 GB limit with no error while the document's own
     * size (DocumentFile.length(), the provider's size column) still says the full size, so those are not trusted.
     * Some folder providers hand out a pipe instead, whose size says nothing and which can't read at an offset: those
     * are read to the end and counted ([countedLength]). UNREADABLE when it can't be opened or read, which proves
     * nothing either way, so a copy is never deleted for it. Only WHOLE lets the phone copy go.
     */
    fun landed(context: Context, uri: Uri, expected: Long): Landed {
        val byHandle: Landed? = try {
            val pfd = context.contentResolver.openFileDescriptor(uri, "r") ?: return Landed.UNREADABLE
            pfd.use { regularFileCheck(it.fileDescriptor, expected) }
        } catch (e: Exception) {
            android.util.Log.w(LOG_TAG, "copy check could not read: ${e.javaClass.simpleName} errno=${errnoOf(e)}")
            return Landed.UNREADABLE
        }
        return byHandle ?: countedLength(context, uri, expected)
    }

    /**
     * The size and last byte of a regular file meant to be [expected] long, or null when the handle is not a regular
     * file (a pipe or a socket) or can't read at an offset, so its bytes are counted instead.
     */
    private fun regularFileCheck(fd: java.io.FileDescriptor, expected: Long): Landed? {
        val st = android.system.Os.fstat(fd)
        if (!android.system.OsConstants.S_ISREG(st.st_mode)) return null
        return when {
            st.st_size != expected -> Landed.SHORT
            expected == 0L -> Landed.WHOLE
            else -> lastByte(fd, expected)
        }
    }

    /**
     * Reads the last byte of a file meant to be [expected] long. Past the end (0 bytes), or an offset the drive can't
     * hold (EINVAL, EFBIG, EOVERFLOW, ENXIO: a FAT32 card asked for a byte past 4 GB), it is cut off. A handle that
     * can't read at an offset (ESPIPE) answers null, so the bytes are counted instead.
     */
    private fun lastByte(fd: java.io.FileDescriptor, expected: Long): Landed? = try {
        if (android.system.Os.pread(fd, ByteArray(1), 0, 1, expected - 1) == 1) Landed.WHOLE else Landed.SHORT
    } catch (e: android.system.ErrnoException) {
        val pastEnd = e.errno == android.system.OsConstants.EINVAL || e.errno == android.system.OsConstants.EFBIG ||
            e.errno == android.system.OsConstants.EOVERFLOW || e.errno == android.system.OsConstants.ENXIO
        android.util.Log.w(LOG_TAG, "copy check: last byte errno=${e.errno}")
        when {
            e.errno == android.system.OsConstants.ESPIPE -> null
            pastEnd -> Landed.SHORT
            else -> Landed.UNREADABLE
        }
    }

    /**
     * Reads the document at [uri] to its end through a fresh handle and counts the bytes: [expected] is WHOLE, fewer is
     * SHORT. A read that fails, a provider that closed its end of the pipe with an error, or more bytes than were sent
     * prove nothing about a cut, so those are UNREADABLE.
     */
    private fun countedLength(context: Context, uri: Uri, expected: Long): Landed = try {
        val pfd = context.contentResolver.openFileDescriptor(uri, "r")
        if (pfd == null) {
            Landed.UNREADABLE
        } else {
            android.os.ParcelFileDescriptor.AutoCloseInputStream(pfd).use { input ->
                val buf = ByteArray(256 * 1024)
                var total = 0L
                while (total <= expected) {
                    val n = input.read(buf)
                    if (n < 0) break
                    total += n
                }
                // A provider that failed part way closes its end with the error, which a plain end of stream hides.
                pfd.checkError()
                when {
                    total == expected -> Landed.WHOLE
                    total < expected -> Landed.SHORT
                    else -> Landed.UNREADABLE
                }
            }
        }
    } catch (e: Exception) {
        android.util.Log.w(LOG_TAG, "copy check could not count: ${e.javaClass.simpleName} errno=${errnoOf(e)}")
        Landed.UNREADABLE
    }

    /** The old direct write: create [name] and fill it. Used when the provider can't rename. Deletes only what it made. */
    private fun writeDirect(
        context: Context,
        dir: DocumentFile,
        name: String,
        source: File,
        cache: SafDocumentCache? = null,
        dirKey: String = "",
        pendingKey: String? = null,
    ): CopyOutcome {
        val target = dir.createFile(mimeFor(name), name) ?: return CopyOutcome("Couldn't create $name in your folder.", null, null, createFailed = true)
        val actualName = target.name ?: name
        cache?.putChild(dirKey, actualName, target)
        // Marked as Maglev's own before any byte goes in, so a run after process death checks this exact document.
        if (pendingKey != null) StorageManager.markPendingFinal(context, pendingKey, actualName, dir.uri.toString(), target.uri.toString())
        val written = writeVerified(context, target, source, name)
        if (written.error != null) {
            // A copy written in full that can't be read back may well be whole, so it stays, with its mark when it has
            // one, so the next run checks this same document and makes no second copy. Any other failure goes.
            if (!written.unreadable) {
                val deleted = try { target.delete() } catch (_: Exception) { false }
                if (deleted) {
                    cache?.removeChild(dirKey, actualName)
                    pendingKey?.let { StorageManager.clearPendingFinal(context, it) }
                }
            }
            return CopyOutcome(written.error, null, null, notWhole = written.short)
        }
        return CopyOutcome(null, target.uri, actualName)
    }

    /**
     * Shared copy: temp document, verify, rename. [replaceExisting] replaces a file of the same name right before
     * the rename; otherwise a free name is chosen. An existing folder with the target name is never touched.
     * A temp that held a verified full copy is deleted only after the final name holds the same bytes.
     */
    private fun placeCopy(
        context: Context,
        dir: DocumentFile,
        name: String,
        source: File,
        replaceExisting: Boolean,
        pendingKey: String?,
        ownName: String? = null,
        onTarget: ((String) -> Unit)? = null,
        cache: SafDocumentCache? = null,
        dirKey: String = "",
    ): CopyOutcome {
        // [ownName] is Maglev's own earlier copy of this file: the one existing file that may be replaced.
        fun targetName(): String = when {
            replaceExisting -> name
            ownName != null -> ownName
            cache != null -> FreeName.pick(name) { cache.hasChild(context, dir, dirKey, it) }
            else -> FreeName.pick(name) { dir.findFile(it) != null }
        }
        // Removes the old file of the same name, never a folder.
        fun clearTarget(target: String): String? {
            if (!replaceExisting && ownName == null) return null
            val oldEntry = if (cache != null) {
                cache.findChildExact(context, dir, dirKey, target)
            } else {
                dir.findFile(target)?.let { SafTreeCache.Entry(it, it.name ?: target) }
            } ?: return null
            if (!oldEntry.node.isFile) return "A folder named $target is in the way. Rename or remove it, then Maglev will try again."
            return if (try { oldEntry.node.delete() } catch (_: Exception) { false }) {
                cache?.removeChild(dirKey, oldEntry.name)
                null
            } else {
                "Couldn't replace $target in your folder."
            }
        }

        val first = targetName()
        if (replaceExisting) {
            val blocker = if (cache != null) cache.findChildExact(context, dir, dirKey, first)?.node else dir.findFile(first)
            if (blocker != null && !blocker.isFile) return CopyOutcome(
                "A folder named $first is in the way. Rename or remove it, then Maglev will try again.", null, null,
            )
        }
        val tag = java.util.UUID.randomUUID().toString().take(8)
        val tmpName = SafCopyTemp.tempName(first, tag)
        val tmp = dir.createFile(mimeFor(first), tmpName)
            ?: return CopyOutcome("Couldn't create $first in your folder.", null, null, createFailed = true)
        val actualTmpName = tmp.name ?: tmpName
        cache?.putChild(dirKey, actualTmpName, tmp)
        val tmpKey = tmp.uri.toString()
        StorageManager.recordTemp(context, tmpKey)

        if (!renameSupported(context, tmp.uri)) {
            if (removeTemp(context, tmpKey)) cache?.removeChild(dirKey, actualTmpName)
            return synchronized(lockFor(dir.uri)) {
                // Refresh this directory's listing under the lock so concurrent jobs can't leave stale entries.
                cache?.invalidateChildren(dirKey)
                val target = targetName()
                onTarget?.invoke(target)
                clearTarget(target)?.let { return CopyOutcome(it, null, null) }
                writeDirect(context, dir, target, source, cache, dirKey, pendingKey)
            }
        }

        val written = writeVerified(context, tmp, source, first)
        if (written.error != null) {
            // Even a temp that can't be read back goes: it holds nothing the phone copy doesn't, and keeping one per
            // try would fill the folder with copies that never get a real name.
            if (removeTemp(context, tmpKey)) cache?.removeChild(dirKey, actualTmpName)
            return CopyOutcome(written.error, null, null, notWhole = written.short)
        }

        // Name choice, clearing the old file and the rename run under one lock per folder, so two copies that finish
        // with the same name cannot pick the same free name or delete the file the other just placed. The byte copy
        // above stays outside it.
        val placed = synchronized(lockFor(dir.uri)) {
            // Refresh this directory's listing under the lock so concurrent jobs (or uncached writers) can't cause
            // a stale name collision or deletion. FreeName.pick still probes the single refreshed listing.
            cache?.invalidateChildren(dirKey)
            // The temp now holds every byte. From here it is deleted only once the final name holds them too.
            val target = targetName()
            // The folder and the document go with the name, so a later run only ever looks at this exact file.
            if (pendingKey != null) StorageManager.markPendingFinal(context, pendingKey, target, dir.uri.toString(), tmp.uri.toString())
            onTarget?.invoke(target)
            clearTarget(target)?.let {
                // The old file is still there, so nothing was lost; the source also stays until a copy succeeds.
                if (removeTemp(context, tmpKey)) cache?.removeChild(dirKey, actualTmpName)
                return@synchronized CopyOutcome(it, null, null)
            }
            val renamed = try { DocumentsContract.renameDocument(context.contentResolver, tmp.uri, target) } catch (_: Exception) { null }
            if (renamed != null) {
                StorageManager.forgetTemp(context, tmpKey)
                val finalDoc = DocumentFile.fromSingleUri(context, renamed)
                val finalName = finalDoc?.name ?: target
                cache?.removeChild(dirKey, actualTmpName)
                if (finalDoc != null) cache?.putChild(dirKey, finalName, finalDoc) else cache?.invalidateChildren(dirKey)
                return@synchronized CopyOutcome(null, renamed, finalName)
            }
            // A provider can fail the call after doing the rename: the temp then already has its final name.
            val now = DocumentFile.fromSingleUri(context, tmp.uri)
            val nowName = now?.name
            if (now != null && nowName != null && !SafCopyTemp.isTempName(nowName)) {
                StorageManager.forgetTemp(context, tmpKey)
                cache?.removeChild(dirKey, actualTmpName)
                cache?.putChild(dirKey, nowName, now)
                return@synchronized CopyOutcome(null, now.uri, nowName)
            }
            val direct = writeDirect(context, dir, target, source, cache, dirKey, pendingKey)
            if (direct.error == null) {
                if (removeTemp(context, tmpKey)) cache?.removeChild(dirKey, actualTmpName)
                return@synchronized direct
            }
            // Neither the rename nor a direct write worked. The verified temp stays so the bytes are not lost, and it is
            // taken off the startup cleanup record so nothing deletes it behind the user's back.
            StorageManager.forgetTemp(context, tmpKey)
            return@synchronized CopyOutcome("Couldn't finish saving $target in your folder. The copy is kept as $actualTmpName.", null, null)
        }
        // Checked again under its final name before the caller frees the phone copy or marks it copied, outside the
        // folder lock, since reading a card can be slow.
        val placedUri = placed.uri
        if (placed.error != null || placedUri == null) return placed
        // The document under its final name (a rename can give it a new address), for a run after process death.
        if (pendingKey != null) StorageManager.markPendingFinal(context, pendingKey, placed.name ?: first, dir.uri.toString(), placedUri.toString())
        val found = landed(context, placedUri, source.length())
        if (found == Landed.WHOLE) return placed
        val label = placed.name ?: first
        // Proven cut off, and Maglev just made it, so it goes; when it can't be deleted, the mark stays and the next run
        // checks it again. One that can't be read back may well be whole, so it stays with its mark for the next run.
        if (found == Landed.SHORT && deleteDocument(context, placedUri)) {
            pendingKey?.let { StorageManager.clearPendingFinal(context, it) }
            cache?.invalidateChildren(dirKey)
        }
        return CopyOutcome(if (found == Landed.SHORT) notWhole(label) else unreadable(label), null, null, notWhole = found == Landed.SHORT)
    }

    /**
     * Deletes the temp document Maglev recorded at [uriStr], but only while it still carries the temp marker, so a
     * provider that keeps the same URI across a rename can't lose a finished file. True when nothing is left to do.
     */
    private fun removeTemp(context: Context, uriStr: String): Boolean {
        val uri = Uri.parse(uriStr)
        val doc = try { DocumentFile.fromSingleUri(context, uri) } catch (_: Exception) { null }
        val name = try { doc?.name } catch (_: Exception) { null }
        val gone = when {
            doc == null || name == null -> true // no such document any more
            !SafCopyTemp.isTempName(name) -> true // renamed into a real file: leave it
            else -> deleteDocument(context, uri)
        }
        if (gone) StorageManager.forgetTemp(context, uriStr)
        return gone
    }

    /**
     * Removes temp documents an earlier run recorded and never finished. [recorded] is a snapshot taken before any
     * copy of this run started, so a copy in progress is never in it. Only recorded URIs are touched, never a name
     * match. Blocking, call from IO. Returns how many leftovers were removed.
     */
    fun sweepRecordedTemps(context: Context, recorded: Set<String>): Int {
        var removed = 0
        for (uriStr in recorded) {
            val before = DocumentFile.fromSingleUri(context, Uri.parse(uriStr))?.name
            if (removeTemp(context, uriStr) && SafCopyTemp.isTempName(before)) removed++
        }
        return removed
    }

    /** Deletes one document by its URI. True when it is gone (a missing document counts). */
    fun deleteDocument(context: Context, uri: Uri): Boolean = try {
        DocumentsContract.deleteDocument(context.contentResolver, uri)
    } catch (_: java.io.FileNotFoundException) {
        true
    } catch (_: Exception) {
        false
    }

    /** True when the tree holds a file at [relativePath] with the same bytes as [source]. Blocking, call from IO. */
    fun copyMatches(
        context: Context,
        treeUri: Uri,
        relativePath: String,
        source: File,
        cache: SafDocumentCache? = null,
    ): Boolean {
        val doc = try { findInTree(context, treeUri, relativePath, cache) } catch (_: Exception) { null } ?: return false
        return sameBytes(context, doc, source)
    }

    /**
     * True when [doc] and [source] are the same size and hash the same (SHA-256 of each, read through the provider).
     * An empty file or one that can't be read is never "the same": the caller then copies or keeps both.
     */
    fun sameBytes(context: Context, doc: DocumentFile, source: File): Boolean {
        if (!doc.isFile || !source.isFile) return false
        val len = source.length()
        if (len <= 0L || doc.length() != len) return false
        return try {
            val theirs = context.contentResolver.openInputStream(doc.uri)?.use { sha256(it) } ?: return false
            val ours = source.inputStream().use { sha256(it) }
            theirs.contentEquals(ours)
        } catch (_: Exception) {
            false
        }
    }

    private fun sha256(input: java.io.InputStream): ByteArray {
        val md = java.security.MessageDigest.getInstance("SHA-256")
        val buf = ByteArray(256 * 1024)
        while (true) {
            val n = input.read(buf)
            if (n < 0) break
            md.update(buf, 0, n)
        }
        return md.digest()
    }

    /**
     * Reads the file at [relativePath] in the tree into [dest] through the provider, so the engine's own check can use
     * it. Writes a temp name and renames, so a cut-off read never leaves a half file under the real name. Never
     * overwrites: an existing [dest] or a tree file longer than [maxLength] is left alone. True when [dest] now holds it.
     */
    fun readIntoStaging(
        context: Context,
        treeUri: Uri,
        relativePath: String,
        dest: File,
        maxLength: Long,
        cache: SafDocumentCache? = null,
    ): Boolean {
        if (dest.exists()) return false
        val doc = try { findInTree(context, treeUri, relativePath, cache) } catch (_: Exception) { null } ?: return false
        if (!doc.isFile || doc.length() <= 0L || doc.length() > maxLength) return false
        val tmp = File(dest.parentFile, dest.name + ".maglev-read")
        return try {
            dest.parentFile?.mkdirs()
            context.contentResolver.openInputStream(doc.uri)?.use { input ->
                tmp.outputStream().use { input.copyTo(it, 256 * 1024) }
            } ?: return false
            if (tmp.length() == doc.length() && tmp.renameTo(dest)) true else { tmp.delete(); false }
        } catch (_: Exception) {
            tmp.delete()
            false
        }
    }

    /** Finds a document in the tree by relative path (case-insensitively on folder/file names), or null. */
    fun findInTree(
        context: Context,
        treeUri: Uri,
        relativePath: String,
        cache: SafDocumentCache? = null,
    ): DocumentFile? {
        val root = cache?.root(context, treeUri) ?: DocumentFile.fromTreeUri(context, treeUri) ?: return null
        val segs = relativePath.split('/').filter { it.isNotEmpty() }
        if (segs.isEmpty()) return root
        var cur: DocumentFile = root
        var curKey = ""
        for (i in segs.indices) {
            val seg = segs[i]
            val cachedDir = if (i < segs.lastIndex) cache?.getDir(curKey, seg) else null
            if (cachedDir != null) {
                cur = cachedDir.node
                curKey = cachedDir.canonicalKey
                continue
            }
            val entry = if (cache != null) {
                cache.findChildIgnoreCase(context, cur, curKey, seg)
            } else {
                findChildIgnoreCase(context, cur, seg)?.let { SafTreeCache.Entry(it, it.name ?: seg) }
            } ?: return null
            if (i < segs.lastIndex && cache != null) {
                curKey = cache.putDir(curKey, seg, entry.node, entry.name).canonicalKey
            } else {
                curKey = SafTreeCache.childKey(curKey, entry.name)
            }
            cur = entry.node
        }
        return cur
    }

    /**
     * Deletes the document at [relativePath] in the tree, then each parent folder it leaves empty using the handles
     * captured during the initial walk. True when nothing is left at that path (a missing document counts). Blocking, call from IO.
     */
    fun deleteFromTree(
        context: Context,
        treeUri: Uri,
        relativePath: String,
        cache: SafDocumentCache? = null,
    ): Boolean {
        val root = cache?.root(context, treeUri) ?: DocumentFile.fromTreeUri(context, treeUri) ?: return true
        return deletePathInTree(
            root = root,
            relativePath = relativePath,
            findChild = { dir, dirKey, seg ->
                if (cache != null) cache.findChildIgnoreCase(context, dir, dirKey, seg)
                else findChildIgnoreCase(context, dir, seg)?.let { SafTreeCache.Entry(it, it.name ?: seg) }
            },
            deleteNode = { node -> try { node.delete() } catch (_: Exception) { false } },
            isEmptyDir = { dir -> try { dir.isDirectory && listChildrenOrNull(context, dir)?.isEmpty() == true } catch (_: Exception) { false } },
            onDeleted = { step ->
                cache?.removeChild(step.parentRelKey, step.actualName)
                cache?.invalidateDir(step.relKey)
            },
        )
    }

    /** The type a file is created with in the user's folder: Android's own table only, as the provider may rename to match it. */
    fun mimeFor(name: String): String {
        val ext = name.substringAfterLast('.', "").lowercase()
        return android.webkit.MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext) ?: "application/octet-stream"
    }

    /**
     * The type Open and Share hand to the system, so it can pick a fitting app. Android's own table is tried first;
     * older versions (Android 7 to 9) miss several common extensions, so a short fallback covers them. Never used to
     * create a file: a provider may rename a new file to the extension of the type it was given (song.opus.ogg).
     */
    fun intentMimeFor(name: String): String {
        val ext = name.substringAfterLast('.', "").lowercase()
        return android.webkit.MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext)
            ?: FALLBACK_MIME[ext]
            ?: "application/octet-stream"
    }

    private val FALLBACK_MIME = mapOf(
        "apk" to "application/vnd.android.package-archive",
        "epub" to "application/epub+zip",
        "opus" to "audio/ogg",
        "flac" to "audio/flac",
        "m4a" to "audio/mp4",
        "mka" to "audio/x-matroska",
        "mkv" to "video/x-matroska",
        "webp" to "image/webp",
        "heic" to "image/heic",
        "avif" to "image/avif",
        "7z" to "application/x-7z-compressed",
        "rar" to "application/vnd.rar",
        "cbz" to "application/vnd.comicbook+zip",
        "cbr" to "application/vnd.comicbook-rar",
    )
}

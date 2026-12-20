package com.maglev.engine.links

import com.maglev.engine.KeystoreKey
import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import android.os.SystemClock
import android.util.Log
import com.maglev.engine.NativeCore
import org.json.JSONObject
import java.security.InvalidKeyException
import java.security.KeyStore
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * The whole links of link downloads whose only secret is their query (a TorBox direct link with `?token=`, a signed CDN
 * link), so a restart resumes them instead of asking for the link again. Rust saves such a download without its query
 * and marks it `keep_link`; this store holds the rest.
 *
 * The same pattern as `DebridTokenStore`: each link is encrypted with an AES-GCM key that never leaves the Android
 * Keystore (alias [ALIAS]), and the ciphertext sits in the private SharedPreferences file [PREFS], which
 * `plugins/withBackupRules.js` keeps out of Android backup. No user authentication and no unlocked-device requirement:
 * a headless start reads it while the phone is locked. A restore onto another phone brings no Keystore key, so nothing
 * opens: those downloads wait for their link with their bytes, as they did before this store existed.
 *
 * Rust owns which links are kept. [sync] copies its set here on every poll that finds it changed, and makes the store
 * exactly that set, so a link goes when its download finishes or is removed, and one left over from a restart (Maglev
 * closed between the list's save and this copy) goes at the first poll after the start ([specs/link-downloads],
 * KeptLink). [handToEngine] gives every link back to Rust before `nativeInit` reads the list. A link the Keystore
 * failed to open for a moment then is not lost: its download waits, the store keeps the link while it does, and [sync]
 * gives it back once it opens.
 *
 * Links are never logged, and never leave this store except to Rust.
 */
object KeptLinkStore {
    private const val TAG = "MaglevKeptLinks"
    private const val ALIAS = "maglev_links"
    private const val PREFS = "maglev_links"
    private const val ANDROID_KEYSTORE = "AndroidKeyStore"
    private const val TRANSFORM = "AES/GCM/NoPadding"
    private const val GCM_TAG_BITS = 128
    private const val IV_BYTES = 12
    private const val LINK_PREFIX = "link_"

    private val lock = Any()

    /** A failed copy was logged; cleared by the next copy that works. */
    private var warned = false

    /** The links last written, so a poll rewrites only what changed. Null until the first read or write. */
    private var written: Map<String, String>? = null

    private fun prefs(c: Context) = c.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    private fun secretKey(c: Context): SecretKey =
        KeystoreKey.obtain(ALIAS, prefs(c).all.keys.any { it.startsWith(LINK_PREFIX) }) {
            val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE)
            gen.init(
                KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .setKeySize(256)
                    .build(),
            )
            gen.generateKey()
        }

    /** iv (12 bytes) followed by the ciphertext, base64 without wrapping. */
    private fun encrypt(key: SecretKey, plain: String): String {
        val cipher = Cipher.getInstance(TRANSFORM)
        cipher.init(Cipher.ENCRYPT_MODE, key)
        return Base64.encodeToString(cipher.iv + cipher.doFinal(plain.toByteArray(Charsets.UTF_8)), Base64.NO_WRAP)
    }

    private sealed class Open {
        data class Link(val plain: String) : Open()

        /** Nothing can open it any more: the Keystore key is gone or changed, or the bytes are damaged. */
        object Dead : Open()

        /** The Keystore failed for now (after boot, an OEM hiccup). */
        object Later : Open()
    }

    private fun decrypt(key: SecretKey, packed: String): Open {
        val raw = try { Base64.decode(packed, Base64.NO_WRAP) } catch (_: IllegalArgumentException) { return Open.Dead }
        if (raw.size <= IV_BYTES) return Open.Dead
        return try {
            val cipher = Cipher.getInstance(TRANSFORM)
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(GCM_TAG_BITS, raw, 0, IV_BYTES))
            Open.Link(String(cipher.doFinal(raw, IV_BYTES, raw.size - IV_BYTES), Charsets.UTF_8))
        } catch (_: AEADBadTagException) {
            Open.Dead
        } catch (_: InvalidKeyException) {
            // Includes KeyPermanentlyInvalidatedException.
            Open.Dead
        } catch (_: Exception) {
            Open.Later
        }
    }

    /**
     * Every link that opens, by download id. A Keystore that fails for a moment gets a second try 300 ms later, like the
     * debrid keys; a link that still doesn't open is left out, and its download waits for the link again.
     */
    private fun readAllLocked(c: Context): Map<String, String> {
        val saved = prefs(c).all.filterKeys { it.startsWith(LINK_PREFIX) }
        if (saved.isEmpty()) return emptyMap()
        val out = linkedMapOf<String, String>()
        for (attempt in 0..1) {
            val key = try { secretKey(c) } catch (_: Exception) { null }
            var later = false
            if (key != null) {
                for ((k, v) in saved) {
                    val id = k.removePrefix(LINK_PREFIX)
                    if (out.containsKey(id) || v !is String) continue
                    when (val o = decrypt(key, v)) {
                        is Open.Link -> out[id] = o.plain
                        Open.Later -> later = true
                        Open.Dead -> {}
                    }
                }
            } else {
                later = true
            }
            if (!later || attempt == 1) break
            Thread.sleep(300)
        }
        return out
    }

    /** Hands every link that opens to Rust for the start that follows (`nativeSetKeptLinks`). Call right before nativeInit. */
    fun handToEngine(c: Context, sessionDir: String) {
        if (!NativeCore.loaded) return
        val links = try { synchronized(lock) { readAllLocked(c) } } catch (_: Throwable) { Log.w(TAG, "could not read the kept links"); emptyMap() }
        try {
            NativeCore.nativeSetKeptLinks(sessionDir, JSONObject(links).toString())
        } catch (_: Throwable) {
            Log.w(TAG, "could not hand the kept links to the engine")
        }
    }

    /** Downloads a restart left waiting for their kept link, as Rust last said (`waiting` in `nativeKeptLinks`). */
    private var waiting: Set<String> = emptySet()

    /** Waiting downloads whose stored link was given back in this process, and not to be given again. */
    private val givenBack = mutableSetOf<String>()

    /** A wait that doubles from 5 s up to 5 minutes with each failure in a row, and clears on a success. */
    private class Backoff {
        private var failures = 0
        private var nextAt = 0L
        fun due(now: Long) = now >= nextAt
        fun failed(now: Long) {
            failures = (failures + 1).coerceAtMost(16)
            nextAt = now + (FIRST_WAIT_MS shl (failures - 1)).coerceAtMost(LONGEST_WAIT_MS)
        }
    }

    private const val FIRST_WAIT_MS = 5_000L
    private const val LONGEST_WAIT_MS = 5 * 60_000L

    /** The Keystore failed while opening stored links: one failure per pass, however many links it held. */
    private var keystore = Backoff()

    /** A give-back that failed for now, per download: one link that keeps failing never holds up another. */
    private val retry = mutableMapOf<String, Backoff>()

    /** A failed copy into the store waits about 5 s before the next one, instead of retrying on every poll. */
    private var copyNextAt = 0L
    private const val COPY_WAIT_MS = 5_000L

    /**
     * Copies Rust's set of whole links into the store when it changed since [since] (`nativeKeptLinks`), then gives a
     * waiting download its stored link once it opens ([giveBack] runs `refreshDownloadUrl` with `kept_link` off this
     * thread and reports with [afterGiveBack]). Returns the mark to pass next time: [since] again when the copy failed
     * or waits, so a later poll copies the set again.
     */
    fun sync(c: Context, since: Long, giveBack: (id: String, link: String) -> Unit): Long = synchronized(lock) {
        if (!NativeCore.loaded) return since
        val reply = try { JSONObject(NativeCore.nativeKeptLinks(since)) } catch (_: Throwable) { return since }
        if (!reply.optBoolean("ok")) return since
        var mark = reply.optLong("gen", since)
        val now = SystemClock.elapsedRealtime()
        val links = reply.optJSONObject("links")
        if (links != null) {
            val want = linkedMapOf<String, String>()
            for (id in links.keys()) links.optString(id).takeIf { it.isNotEmpty() }?.let { want[id] = it }
            val wait = reply.optJSONArray("waiting")
            waiting = (0 until (wait?.length() ?: 0)).mapNotNull { wait?.optString(it)?.takeIf { s -> s.isNotEmpty() } }.toSet()
            givenBack.retainAll(waiting)
            retry.keys.retainAll(waiting)
            if (now < copyNextAt) {
                mark = since
            } else if (!replaceAll(c, want, waiting)) {
                copyNextAt = now + COPY_WAIT_MS
                mark = since
            }
        }
        if (keystore.due(now)) giveBackWaiting(c, now, giveBack)
        mark
    }

    /**
     * How a give-back ended ([code]: the engine's error code, null when it went through; [httpStatus] with
     * `HTTP_STATUS`). Only a failure that may pass is given again, after this download's backoff: no network yet,
     * Wi-Fi only on mobile data, a busy server. Any other answer settles it, so a link that ran out or was refused is
     * never sent again: the download waits for a link you paste, and the store drops the link once it stops waiting.
     */
    fun afterGiveBack(id: String, code: String?, httpStatus: Int?) {
        synchronized(lock) {
            if (code != null && retryable(code, httpStatus)) {
                givenBack -= id
                retry.getOrPut(id) { Backoff() }.failed(SystemClock.elapsedRealtime())
            } else {
                retry -= id
            }
        }
    }

    /** The failures of a give-back that may pass. Everything else is settled. */
    internal val RETRYABLE = setOf("NETWORK", "BLOCKED", "TIMEOUT", "INTERNAL", "ENGINE_UNAVAILABLE", "NOT_INITIALIZED")
    internal val RETRYABLE_HTTP = setOf(429, 503)

    private fun retryable(code: String, httpStatus: Int?) =
        code in RETRYABLE || (code == "HTTP_STATUS" && httpStatus in RETRYABLE_HTTP)

    /**
     * A download the restart left waiting whose link is still stored: the Keystore failed for a moment at the start, so
     * Rust never got it. Gives it once it opens and its own backoff is over; a link that can never open is deleted. A
     * Keystore that fails again counts once for the pass.
     */
    private fun giveBackWaiting(c: Context, now: Long, giveBack: (id: String, link: String) -> Unit) {
        val p = prefs(c)
        val due = waiting.filter { it !in givenBack && p.contains(LINK_PREFIX + it) && retry[it]?.due(now) != false }
        if (due.isEmpty()) return
        val key = try { secretKey(c) } catch (_: Exception) { return keystore.failed(now) }
        var later = false
        for (id in due) {
            val packed = p.getString(LINK_PREFIX + id, null) ?: continue
            when (val o = decrypt(key, packed)) {
                is Open.Link -> {
                    givenBack += id
                    giveBack(id, o.plain)
                }
                Open.Dead -> p.edit().remove(LINK_PREFIX + id).commit()
                Open.Later -> later = true
            }
        }
        if (later) keystore.failed(now) else keystore = Backoff()
    }

    /**
     * Makes the store [links], plus what it holds for [keep] (downloads waiting for a link that may only have failed to
     * open): new and changed links are written, every other one deleted. False when it failed.
     */
    private fun replaceAll(c: Context, links: Map<String, String>, keep: Set<String>): Boolean {
        try {
            val p = prefs(c)
            // Stale links go first, committed on their own: they must leave even when the key can't be read, and a store
            // with nothing left sealed may make a new key.
            val stale = p.all.keys.filter { it.startsWith(LINK_PREFIX) && !links.containsKey(it.removePrefix(LINK_PREFIX)) && it.removePrefix(LINK_PREFIX) !in keep }
            if (stale.isNotEmpty()) {
                val clean = p.edit()
                stale.forEach { clean.remove(it) }
                if (!clean.commit()) {
                    written = emptyMap()
                    return false
                }
            }
            val had = written ?: readAllLocked(c)
            val edit = p.edit()
            var key: SecretKey? = null
            for ((id, link) in links) {
                if (had[id] == link && p.contains(LINK_PREFIX + id)) continue
                val k = key ?: secretKey(c).also { key = it }
                edit.putString(LINK_PREFIX + id, encrypt(k, link))
            }
            // commit, not apply: the poll runs off the main thread, and a link written late is a download that waits.
            if (!edit.commit()) {
                written = emptyMap()
                return false
            }
            written = links.toMap()
            warned = false
            return true
        } catch (_: Throwable) {
            // Known as nothing written, so the next try encrypts again instead of reading the store (and its 300 ms
            // second try) while the Keystore keeps failing. Said once until a copy works.
            written = emptyMap()
            if (!warned) Log.w(TAG, "could not save the kept links")
            warned = true
            return false
        }
    }
}

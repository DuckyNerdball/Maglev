package com.maglev.engine.links

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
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
 * KeptLink). [handToEngine] gives every link back to Rust before `nativeInit` reads the list.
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

    /** The links last written, so a poll rewrites only what changed. Null until the first read or write. */
    private var written: Map<String, String>? = null

    private fun prefs(c: Context) = c.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    private fun secretKey(): SecretKey {
        val ks = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
        (ks.getKey(ALIAS, null) as? SecretKey)?.let { return it }
        val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE)
        gen.init(
            KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build(),
        )
        return gen.generateKey()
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
            val key = try { secretKey() } catch (_: Exception) { null }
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

    /**
     * Copies Rust's set of whole links into the store when it changed since [since] (`nativeKeptLinks`). Returns the
     * mark to pass next time: [since] again when nothing could be read or written, so the next poll tries again.
     */
    fun sync(c: Context, since: Long): Long {
        if (!NativeCore.loaded) return since
        val reply = try { JSONObject(NativeCore.nativeKeptLinks(since)) } catch (_: Throwable) { return since }
        if (!reply.optBoolean("ok")) return since
        val gen = reply.optLong("gen", since)
        val links = reply.optJSONObject("links") ?: return gen
        val want = linkedMapOf<String, String>()
        for (id in links.keys()) links.optString(id).takeIf { it.isNotEmpty() }?.let { want[id] = it }
        return if (replaceAll(c, want)) gen else since
    }

    /** Makes the store exactly [links]: new and changed links are written, every other one deleted. False when it failed. */
    private fun replaceAll(c: Context, links: Map<String, String>): Boolean = synchronized(lock) {
        try {
            val p = prefs(c)
            val had = written ?: readAllLocked(c)
            val edit = p.edit()
            var key: SecretKey? = null
            for ((id, link) in links) {
                if (had[id] == link && p.contains(LINK_PREFIX + id)) continue
                val k = key ?: secretKey().also { key = it }
                edit.putString(LINK_PREFIX + id, encrypt(k, link))
            }
            for (name in p.all.keys) {
                if (name.startsWith(LINK_PREFIX) && !links.containsKey(name.removePrefix(LINK_PREFIX))) edit.remove(name)
            }
            // commit, not apply: the poll runs off the main thread, and a link written late is a download that waits.
            if (!edit.commit()) return false
            written = links.toMap()
            true
        } catch (_: Throwable) {
            Log.w(TAG, "could not save the kept links")
            false
        }
    }
}

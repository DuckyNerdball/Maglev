package com.maglev.engine

import java.security.KeyStore
import java.security.KeyStoreException
import java.security.UnrecoverableKeyException
import javax.crypto.SecretKey

/**
 * One way for every store to get its Keystore key without ever replacing a key it could not read yet.
 * A new key replaces the old one and every value sealed with the old key can never be opened again, so:
 * - An alias that exists but gives no usable key throws ([KeyStoreException]): the same "try later" as other Keystore errors.
 * - A missing alias makes a new key only when the store holds no sealed data. On Android 12 and later
 *   `containsAlias` also says false when the Keystore errs for a moment, so "missing" with data still stored is
 *   "try later" too.
 * - Making a key runs under one lock, so two first saves cannot each make a key.
 */
internal object KeystoreKey {
    private const val ANDROID_KEYSTORE = "AndroidKeyStore"
    private const val SECOND_TRY_MS = 300L
    private val lock = Any()

    private fun keyStore(): KeyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }

    /** The key for [alias]. [make] runs only when there is no key and [sealedDataExists] is false. */
    fun obtain(alias: String, sealedDataExists: Boolean, make: () -> SecretKey): SecretKey = synchronized(lock) {
        val ks = keyStore()
        if (ks.containsAlias(alias)) {
            return ks.getKey(alias, null) as? SecretKey
                ?: throw KeyStoreException("The Keystore key exists but could not be read yet")
        }
        if (sealedDataExists) throw KeyStoreException("The Keystore key is missing but sealed data is still stored")
        make()
    }

    /**
     * The key for a save the user asked for. If the key stays unreadable across a second try, the key and the stale
     * data sealed with it ([onReset]) are dropped and a new key is made, so a save is never stuck for good. Never call
     * this from the background.
     */
    fun obtainForSave(alias: String, sealedDataExists: Boolean, make: () -> SecretKey, onReset: () -> Unit): SecretKey {
        try {
            return obtain(alias, sealedDataExists, make)
        } catch (_: KeyStoreException) {
        } catch (_: UnrecoverableKeyException) {
        }
        try { Thread.sleep(SECOND_TRY_MS) } catch (_: InterruptedException) { }
        try {
            return obtain(alias, sealedDataExists, make)
        } catch (_: KeyStoreException) {
        } catch (_: UnrecoverableKeyException) {
        }
        synchronized(lock) {
            try { keyStore().deleteEntry(alias) } catch (_: Exception) { }
            onReset()
        }
        return obtain(alias, false, make)
    }
}

package com.maglev.engine

import java.security.KeyStore
import java.security.KeyStoreException
import javax.crypto.SecretKey

/**
 * The saved key for [alias], or null only when the alias is really missing, so the caller may make
 * a new one. An alias that exists but gives no usable key is a Keystore that is not ready yet (just
 * after boot, or a device that answers late). That throws, so callers treat it as "try later": a
 * new key would replace the old one and every value sealed with it could never be opened again.
 */
internal fun existingSecretKey(ks: KeyStore, alias: String): SecretKey? {
    if (!ks.containsAlias(alias)) return null
    return ks.getKey(alias, null) as? SecretKey
        ?: throw KeyStoreException("The Keystore key exists but could not be read yet")
}

package com.trippleaisystems.heimdal

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.nio.charset.StandardCharsets
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Hardware/Keystore-backed encrypted SharedPreferences vault for persisting Supabase auth
 * sessions across Android WebView renderer kills, cache eviction, and background sweeps.
 *
 * Uses synchronous `.commit()` so newly rotated refresh tokens are flushed to disk
 * immediately before Android can terminate the process.
 */
object AuthVaultStore {
    private const val PREFS_NAME = "heimdal_auth_vault_v1"
    private const val KEYSTORE_PROVIDER = "AndroidKeyStore"
    private const val KEY_ALIAS = "heimdal_auth_vault_aes256_v1"
    private const val TRANSFORMATION = "AES/GCM/NoPadding"
    private const val GCM_TAG_BITS = 128
    private const val GCM_IV_BYTES = 12
    private const val MAX_KEY_LENGTH = 160
    private const val MAX_VALUE_LENGTH = 32_768
    private const val CIPHER_PREFIX = "v1:"

    private val lock = Any()

    private fun isAllowedAuthKey(key: String): Boolean {
        if (key.isEmpty() || key.length > MAX_KEY_LENGTH) return false
        return key.startsWith("sb-") ||
            key.startsWith("heimdal-main-auth") ||
            key.startsWith("heimdal-calendar-oauth")
    }

    private fun getOrCreateSecretKey(): SecretKey? {
        return try {
            val keyStore = KeyStore.getInstance(KEYSTORE_PROVIDER).apply { load(null) }
            val existing = keyStore.getKey(KEY_ALIAS, null)
            if (existing is SecretKey) return existing

            val keyGen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE_PROVIDER)
            val spec = KeyGenParameterSpec.Builder(
                KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .setRandomizedEncryptionRequired(true)
                .build()
            keyGen.init(spec)
            keyGen.generateKey()
        } catch (_: Exception) {
            null
        }
    }

    private fun encrypt(plainText: String): String? {
        return try {
            val secretKey = getOrCreateSecretKey() ?: return null
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.ENCRYPT_MODE, secretKey)
            val iv = cipher.iv
            if (iv == null || iv.size != GCM_IV_BYTES) return null
            val cipherBytes = cipher.doFinal(plainText.toByteArray(StandardCharsets.UTF_8))
            val combined = ByteArray(iv.size + cipherBytes.size)
            System.arraycopy(iv, 0, combined, 0, iv.size)
            System.arraycopy(cipherBytes, 0, combined, iv.size, cipherBytes.size)
            CIPHER_PREFIX + Base64.encodeToString(combined, Base64.NO_WRAP)
        } catch (_: Exception) {
            null
        }
    }

    private fun decrypt(encoded: String): String? {
        if (!encoded.startsWith(CIPHER_PREFIX)) return null
        return try {
            val secretKey = getOrCreateSecretKey() ?: return null
            val combined = Base64.decode(encoded.removePrefix(CIPHER_PREFIX), Base64.NO_WRAP)
            if (combined.size <= GCM_IV_BYTES) return null
            val iv = combined.copyOfRange(0, GCM_IV_BYTES)
            val cipherBytes = combined.copyOfRange(GCM_IV_BYTES, combined.size)
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.DECRYPT_MODE, secretKey, GCMParameterSpec(GCM_TAG_BITS, iv))
            String(cipher.doFinal(cipherBytes), StandardCharsets.UTF_8)
        } catch (_: Exception) {
            null
        }
    }

    fun getItem(context: Context, key: String): String? {
        if (!isAllowedAuthKey(key)) return null
        synchronized(lock) {
            return try {
                val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                val encoded = prefs.getString(key, null) ?: return null
                decrypt(encoded) ?: run {
                    // Remove unreadable/corrupted entry (e.g., after Keystore reset)
                    prefs.edit().remove(key).commit()
                    null
                }
            } catch (_: Exception) {
                null
            }
        }
    }

    fun setItem(context: Context, key: String, value: String): Boolean {
        if (!isAllowedAuthKey(key) || value.length > MAX_VALUE_LENGTH) return false
        synchronized(lock) {
            return try {
                val encrypted = encrypt(value) ?: return false
                val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                prefs.edit().putString(key, encrypted).commit()
            } catch (_: Exception) {
                false
            }
        }
    }

    fun removeItem(context: Context, key: String): Boolean {
        if (!isAllowedAuthKey(key)) return false
        synchronized(lock) {
            return try {
                val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                prefs.edit().remove(key).commit()
            } catch (_: Exception) {
                false
            }
        }
    }
}

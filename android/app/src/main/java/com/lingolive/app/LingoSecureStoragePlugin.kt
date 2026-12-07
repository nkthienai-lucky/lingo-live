package com.lingolive.app

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.nio.charset.StandardCharsets
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

@CapacitorPlugin(name = "LingoSecureStorage")
class LingoSecureStoragePlugin : Plugin() {
    companion object {
        private const val KEYSTORE_PROVIDER = "AndroidKeyStore"
        private const val KEY_ALIAS = "lingo_live_secure_vault_v1"
        private const val PREFS_NAME = "lingo_live_secure_vault_prefs"
        private const val AES_GCM_TRANSFORMATION = "AES/GCM/NoPadding"
        private const val IV_LENGTH_BYTES = 12
        private const val TAG_LENGTH_BITS = 128
    }

    private fun getOrCreateSecretKey(): SecretKey {
        val keyStore = KeyStore.getInstance(KEYSTORE_PROVIDER).apply { load(null) }
        val existing = keyStore.getKey(KEY_ALIAS, null)
        if (existing is SecretKey) {
            return existing
        }

        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE_PROVIDER)
        val spec = KeyGenParameterSpec.Builder(
            KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .setRandomizedEncryptionRequired(true)
            .build()
        generator.init(spec)
        return generator.generateKey()
    }

    private fun encryptValue(plaintext: String): String {
        val cipher = Cipher.getInstance(AES_GCM_TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateSecretKey())
        val iv = cipher.iv
        val ciphertext = cipher.doFinal(plaintext.toByteArray(StandardCharsets.UTF_8))
        val combined = ByteArray(IV_LENGTH_BYTES + ciphertext.size)
        System.arraycopy(iv, 0, combined, 0, IV_LENGTH_BYTES)
        System.arraycopy(ciphertext, 0, combined, IV_LENGTH_BYTES, ciphertext.size)
        return Base64.encodeToString(combined, Base64.NO_WRAP)
    }

    private fun decryptValue(encoded: String): String {
        val combined = Base64.decode(encoded, Base64.NO_WRAP)
        require(combined.size > IV_LENGTH_BYTES) { "Corrupted secure storage envelope" }
        val iv = combined.copyOfRange(0, IV_LENGTH_BYTES)
        val ciphertext = combined.copyOfRange(IV_LENGTH_BYTES, combined.size)
        val cipher = Cipher.getInstance(AES_GCM_TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, getOrCreateSecretKey(), GCMParameterSpec(TAG_LENGTH_BITS, iv))
        val plaintextBytes = cipher.doFinal(ciphertext)
        return String(plaintextBytes, StandardCharsets.UTF_8)
    }

    private fun prefs(ctx: Context = context) =
        ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    internal fun setForContext(ctx: Context, key: String, value: String) {
        val encrypted = encryptValue(value)
        prefs(ctx).edit().putString(key, encrypted).commit()
    }

    internal fun getForContext(ctx: Context, key: String): String? {
        val encoded = prefs(ctx).getString(key, null) ?: return null
        return decryptValue(encoded)
    }

    internal fun removeForContext(ctx: Context, key: String) {
        prefs(ctx).edit().remove(key).commit()
    }

    internal fun keysForContext(ctx: Context): List<String> =
        prefs(ctx).all.keys.sorted()

    @PluginMethod
    fun set(call: PluginCall) {
        val key = call.getString("key")?.takeIf { it.isNotEmpty() }
            ?: return call.reject("Missing key", "LL-AUTH-104")
        val value = call.getString("value")
            ?: return call.reject("Missing value", "LL-AUTH-104")

        try {
            setForContext(context, key, value)
            call.resolve()
        } catch (err: Exception) {
            call.reject("Keystore encrypt failed: ${err.message}", "LL-AUTH-104", err)
        }
    }

    @PluginMethod
    fun get(call: PluginCall) {
        val key = call.getString("key")?.takeIf { it.isNotEmpty() }
            ?: return call.reject("Missing key", "LL-AUTH-104")

        try {
            val plaintext = getForContext(context, key)
            val result = JSObject()
            if (plaintext == null) {
                result.put("value", JSObject.NULL)
            } else {
                result.put("value", plaintext)
            }
            call.resolve(result)
        } catch (err: Exception) {
            call.reject("Keystore decrypt failed: ${err.message}", "LL-AUTH-104", err)
        }
    }

    @PluginMethod
    fun remove(call: PluginCall) {
        val key = call.getString("key")?.takeIf { it.isNotEmpty() }
            ?: return call.reject("Missing key", "LL-AUTH-104")

        try {
            removeForContext(context, key)
            call.resolve()
        } catch (err: Exception) {
            call.reject("Keystore remove failed: ${err.message}", "LL-AUTH-104", err)
        }
    }

    @PluginMethod
    fun keys(call: PluginCall) {
        try {
            val arr = JSArray()
            for (k in keysForContext(context)) {
                arr.put(k)
            }
            call.resolve(JSObject().put("keys", arr))
        } catch (err: Exception) {
            call.reject("Keystore keys failed: ${err.message}", "LL-AUTH-104", err)
        }
    }
}

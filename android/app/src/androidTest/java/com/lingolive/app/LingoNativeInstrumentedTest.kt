package com.lingolive.app

import android.content.Context
import android.content.pm.ApplicationInfo
import android.media.AudioManager
import android.media.AudioTrack
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class LingoNativeInstrumentedTest {
    @Test
    fun appManifestDisablesCloudBackupAndUsesExpectedPackage() {
        val ctx = InstrumentationRegistry.getInstrumentation().targetContext
        assertEquals("com.lingolive.app", ctx.packageName)
        val flags = ctx.applicationInfo.flags
        assertEquals(
            "android:allowBackup must be false to protect AES-GCM KeyStore blobs",
            0,
            flags and ApplicationInfo.FLAG_ALLOW_BACKUP,
        )
    }

    @Test
    fun mainActivityRegistersPluginsAndExecutesKeystoreAudioAndMediaCodecOnEmulator() {
        val targetContext = InstrumentationRegistry.getInstrumentation().targetContext

        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            scenario.onActivity { activity ->
                val bridge = activity.bridge
                assertNotNull("Capacitor Bridge must be initialized", bridge)
                assertNotNull("WebView must be mounted", bridge.webView)

                val audioHandle = bridge.getPlugin("LingoAudio")
                val storageHandle = bridge.getPlugin("LingoSecureStorage")
                assertNotNull("LingoAudio plugin must be registered", audioHandle)
                assertNotNull("LingoSecureStorage plugin must be registered", storageHandle)

                val securePlugin = storageHandle.instance as LingoSecureStoragePlugin
                val secretKey = "emu_test_secret_key"
                val mockSecret = "AIzaSyTEST_MOCK_KEY_ANDROID_EMULATOR_9999"

                securePlugin.setForContext(targetContext, secretKey, mockSecret)
                assertEquals(mockSecret, securePlugin.getForContext(targetContext, secretKey))
                assertTrue(securePlugin.keysForContext(targetContext).contains(secretKey))

                val prefs = targetContext.getSharedPreferences(
                    "lingo_live_secure_vault_prefs",
                    Context.MODE_PRIVATE,
                )
                val storedCipher = prefs.getString(secretKey, null)
                assertNotNull(storedCipher)
                assertFalse(
                    "Ciphertext stored in SharedPreferences must not contain plaintext API key",
                    storedCipher!!.contains("AIzaSyTEST_MOCK_KEY"),
                )

                securePlugin.removeForContext(targetContext, secretKey)
                assertNull(securePlugin.getForContext(targetContext, secretKey))

                val audioPlugin = audioHandle.instance as LingoAudioPlugin
                val decoded = audioPlugin.decodeCompressedAssetToPcm("public/packs/audio/hskk-basic-q1.m4a")
                assertTrue("Decoded M4A PCM payload should be > 8KB", decoded.first.size > 8_000)
                assertTrue("Sample rate must be >= 8000", decoded.second >= 8_000)

                val track = audioPlugin.createStreamingAudioTrack(decoded.second)
                try {
                    track.play()
                    audioPlugin.applyPlaybackSpeed(track, 0.85f)
                    val sliceLen = minOf(4_096, decoded.first.size)
                    val written = track.write(decoded.first, 0, sliceLen)
                    assertTrue("AudioTrack must accept PCM bytes cleanly", written > 0)
                    audioPlugin.applyPlaybackSpeed(track, 1.0f)
                    assertEquals(AudioTrack.PLAYSTATE_PLAYING, track.playState)
                    track.pause()
                    track.flush()
                } finally {
                    track.release()
                }

                val audioManager = targetContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager
                audioManager.mode = AudioManager.MODE_NORMAL
                assertEquals(AudioManager.MODE_NORMAL, audioManager.mode)
            }
        }
    }
}

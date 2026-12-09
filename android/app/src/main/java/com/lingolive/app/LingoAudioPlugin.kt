package com.lingolive.app

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.AudioDeviceCallback
import android.media.AudioDeviceInfo
import android.media.AudioFocusRequest
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.AudioTrack
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaRecorder
import android.media.PlaybackParams
import android.media.audiofx.AcousticEchoCanceler
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Base64
import androidx.core.content.ContextCompat
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import kotlin.concurrent.thread
import kotlin.math.min
import kotlin.math.sqrt

@CapacitorPlugin(
    name = "LingoAudio",
    permissions = [
        Permission(strings = [Manifest.permission.RECORD_AUDIO], alias = "microphone"),
        Permission(strings = [Manifest.permission.BLUETOOTH_CONNECT], alias = "bluetooth"),
    ],
)
class LingoAudioPlugin : Plugin() {
    companion object {
        private const val CAPTURE_SAMPLE_RATE = 16_000
        private const val CHUNK_SAMPLES = 320 // 20ms @ 16kHz
        private const val JITTER_PREROLL_MS = 45
        private const val STREAM_IDLE_GAP_MS = 120L
    }

    private data class PlaybackTask(
        val pcmBytes: ByteArray,
        val sampleRate: Int,
        val generation: Int,
    )

    private val micGateOpen = AtomicBoolean(false)
    private val capturing = AtomicBoolean(false)
    private val sessionActive = AtomicBoolean(false)
    private val activeGeneration = AtomicInteger(0)

    @Volatile
    private var btPermissionPrompted = false

    @Volatile
    private var playbackRate: Float = 1.0f

    private var audioManager: AudioManager? = null
    private var focusRequest: AudioFocusRequest? = null
    private var audioRecord: AudioRecord? = null
    private var aec: AcousticEchoCanceler? = null
    private var captureThread: Thread? = null
    private var deviceCallback: AudioDeviceCallback? = null

    private val playbackQueue = LinkedBlockingQueue<PlaybackTask>()
    private var playbackThread: Thread? = null
    private val playbackWorkerRunning = AtomicBoolean(false)

    @Volatile
    private var currentTrack: AudioTrack? = null

    private val focusChangeListener = AudioManager.OnAudioFocusChangeListener { change ->
        when (change) {
            AudioManager.AUDIOFOCUS_LOSS,
            AudioManager.AUDIOFOCUS_LOSS_TRANSIENT -> {
                flushPlaybackInternal(activeGeneration.incrementAndGet())
                notifyListeners(
                    "onAudioInterruption",
                    JSObject().put("type", "began"),
                )
            }
            AudioManager.AUDIOFOCUS_GAIN -> {
                notifyListeners(
                    "onAudioInterruption",
                    JSObject().put("type", "ended"),
                )
            }
        }
    }

    private fun hasRecordAudioPermission(): Boolean =
        ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) ==
            PackageManager.PERMISSION_GRANTED

    private fun hasBluetoothConnectPermission(): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            return true
        }
        return ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_CONNECT) ==
            PackageManager.PERMISSION_GRANTED
    }

    @PluginMethod
    fun requestAudioPermissions(call: PluginCall) {
        val micGranted = hasRecordAudioPermission()
        val btGranted = hasBluetoothConnectPermission()
        if (micGranted && (btGranted || btPermissionPrompted || Build.VERSION.SDK_INT < Build.VERSION_CODES.S)) {
            val result = JSObject()
                .put("micGranted", true)
                .put("bluetoothGranted", btGranted)
            call.resolve(result)
            return
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            when {
                !micGranted && !btGranted && !btPermissionPrompted -> {
                    btPermissionPrompted = true
                    requestPermissionForAliases(
                        arrayOf("microphone", "bluetooth"),
                        call,
                        "permissionsCallback",
                    )
                }
                !micGranted -> requestPermissionForAlias("microphone", call, "permissionsCallback")
                else -> {
                    btPermissionPrompted = true
                    requestPermissionForAlias("bluetooth", call, "permissionsCallback")
                }
            }
        } else {
            requestPermissionForAlias("microphone", call, "permissionsCallback")
        }
    }

    @PermissionCallback
    private fun permissionsCallback(call: PluginCall) {
        // Record audio alone is sufficient: if Bluetooth permission is denied, fall back to built-in/wired mic.
        val result = JSObject()
            .put("micGranted", hasRecordAudioPermission())
            .put("bluetoothGranted", hasBluetoothConnectPermission())
        call.resolve(result)
    }

    @PluginMethod
    fun initAudioSession(call: PluginCall) {
        if (!hasRecordAudioPermission()) {
            call.reject("Microphone permission denied", "LL-AUD-302")
            return
        }

        try {
            val manager = getAudioManager()
            sessionActive.set(true)
            registerDeviceCallbackIfNeeded(manager)
            configureVoiceCommunicationRouting(manager)
            requestAudioFocus(manager)
            ensurePlaybackWorkerStarted()
            call.resolve(JSObject().put("sampleRate", CAPTURE_SAMPLE_RATE))
        } catch (err: Exception) {
            call.reject("Failed to initialize native audio session", "LL-AUD-304", err)
        }
    }

    @SuppressLint("MissingPermission")
    @PluginMethod
    fun startCapture(call: PluginCall) {
        if (!hasRecordAudioPermission()) {
            call.reject("Microphone permission denied", "LL-AUD-302")
            return
        }
        if (capturing.get()) {
            call.resolve(JSObject().put("sampleRate", CAPTURE_SAMPLE_RATE))
            return
        }

        try {
            val manager = getAudioManager()
            sessionActive.set(true)
            registerDeviceCallbackIfNeeded(manager)
            configureVoiceCommunicationRouting(manager)
            requestAudioFocus(manager)

            val minBufBytes = AudioRecord.getMinBufferSize(
                CAPTURE_SAMPLE_RATE,
                AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT,
            ).coerceAtLeast(CHUNK_SAMPLES * 2 * 4)

            val record = AudioRecord(
                MediaRecorder.AudioSource.VOICE_COMMUNICATION,
                CAPTURE_SAMPLE_RATE,
                AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT,
                minBufBytes,
            )
            if (record.state != AudioRecord.STATE_INITIALIZED) {
                record.release()
                call.reject("AudioRecord initialization failed", "LL-AUD-303")
                return
            }

            if (AcousticEchoCanceler.isAvailable()) {
                aec = AcousticEchoCanceler.create(record.audioSessionId)?.apply {
                    enabled = true
                }
            }

            audioRecord = record
            capturing.set(true)
            record.startRecording()

            captureThread = thread(start = true, name = "LingoAudioCapture") {
                val sampleBuf = ShortArray(CHUNK_SAMPLES)
                val byteBuf = ByteArray(CHUNK_SAMPLES * 2)
                while (capturing.get()) {
                    val read = record.read(sampleBuf, 0, sampleBuf.size)
                    if (read < 0) {
                        capturing.set(false)
                        notifyListeners(
                            "onAudioError",
                            JSObject()
                                .put("code", "LL-AUD-303")
                                .put("reason", "audio_record_read_error_$read"),
                        )
                        break
                    }
                    if (read == 0 || !micGateOpen.get()) {
                        continue
                    }

                    var sumSq = 0.0
                    for (i in 0 until read) {
                        val norm = sampleBuf[i] / 32768.0
                        sumSq += norm * norm
                        byteBuf[i * 2] = (sampleBuf[i].toInt() and 0xff).toByte()
                        byteBuf[i * 2 + 1] = ((sampleBuf[i].toInt() shr 8) and 0xff).toByte()
                    }
                    val rms = sqrt(sumSq / read)
                    val encoded = Base64.encodeToString(byteBuf, 0, read * 2, Base64.NO_WRAP)
                    notifyListeners(
                        "onPcmChunk",
                        JSObject()
                            .put("pcm16kBase64", encoded)
                            .put("rmsEnergy", rms),
                    )
                }
            }

            call.resolve(JSObject().put("sampleRate", CAPTURE_SAMPLE_RATE))
        } catch (err: Exception) {
            stopCaptureInternal()
            call.reject("Failed to start capture", "LL-AUD-304", err)
        }
    }

    @PluginMethod
    fun stopCapture(call: PluginCall) {
        stopCaptureInternal()
        call.resolve()
    }

    @PluginMethod
    fun setMicGate(call: PluginCall) {
        val open = call.getBoolean("open", false) ?: false
        micGateOpen.set(open)
        call.resolve()
    }

    @PluginMethod
    fun setPlaybackRate(call: PluginCall) {
        val rate = (call.getDouble("rate") ?: 1.0).toFloat()
        playbackRate = if (rate < 0.95f) 0.85f else 1.0f
        currentTrack?.let { applyPlaybackSpeed(it, playbackRate) }
        call.resolve()
    }

    @PluginMethod
    fun enqueuePlaybackPcm(call: PluginCall) {
        val base64Pcm = call.getString("base64Pcm") ?: ""
        val sampleRate = (call.getInt("sampleRate") ?: 24_000).coerceIn(8_000, 96_000)
        val generation = call.getInt("generation") ?: activeGeneration.get()
        val rate = (call.getDouble("rate") ?: playbackRate.toDouble()).toFloat()
        playbackRate = if (rate < 0.95f) 0.85f else 1.0f

        if (base64Pcm.isEmpty() || generation < activeGeneration.get()) {
            call.resolve()
            return
        }

        val bytes = try {
            Base64.decode(base64Pcm, Base64.DEFAULT)
        } catch (err: IllegalArgumentException) {
            call.reject("Invalid Base64 PCM payload", "LL-AUD-304", err)
            return
        }

        ensurePlaybackWorkerStarted()
        if (bytes.isNotEmpty()) {
            playbackQueue.offer(PlaybackTask(bytes, sampleRate, generation))
        }
        call.resolve()
    }

    @PluginMethod
    fun playAudioAsset(call: PluginCall) {
        val rawUrl = call.getString("url")
            ?: return call.reject("Missing asset url", "LL-CNT-703")
        val generation = call.getInt("generation") ?: activeGeneration.get()
        val rate = (call.getDouble("rate") ?: playbackRate.toDouble()).toFloat()
        playbackRate = if (rate < 0.95f) 0.85f else 1.0f

        if (generation < activeGeneration.get()) {
            call.resolve()
            return
        }

        val cleanedPath = rawUrl.substringBefore('?').substringBefore('#').trimStart('/')
        val assetPath = if (cleanedPath.startsWith("public/")) cleanedPath else "public/$cleanedPath"

        ensurePlaybackWorkerStarted()
        thread(start = true, name = "LingoAssetDecode") {
            try {
                val decoded = decodeCompressedAssetToPcm(assetPath)
                if (generation >= activeGeneration.get() && decoded.first.isNotEmpty()) {
                    playbackQueue.offer(PlaybackTask(decoded.first, decoded.second, generation))
                } else {
                    notifyListeners("onPlaybackDrained", JSObject().put("generation", generation))
                }
                call.resolve()
            } catch (err: Exception) {
                call.reject("Failed to play audio asset", "LL-CNT-703", err)
            }
        }
    }

    @PluginMethod
    fun flushPlayback(call: PluginCall) {
        val generation = call.getInt("generation") ?: (activeGeneration.get() + 1)
        flushPlaybackInternal(generation)
        call.resolve()
    }

    override fun handleOnDestroy() {
        cleanupAll()
        super.handleOnDestroy()
    }

    @PluginMethod
    fun openAppSettings(call: PluginCall) {
        try {
            val intent = Intent(
                Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.fromParts("package", context.packageName, null),
            ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(intent)
            call.resolve()
        } catch (e: Exception) {
            call.reject("open_settings_failed")
        }
    }

    @PluginMethod
    fun dispose(call: PluginCall) {
        cleanupAll()
        call.resolve()
    }

    private fun cleanupAll() {
        sessionActive.set(false)
        flushPlaybackInternal(activeGeneration.incrementAndGet())
        stopCaptureInternal()
        unregisterDeviceCallback()
        playbackWorkerRunning.set(false)
        playbackThread?.interrupt()
        playbackThread = null
    }

    private fun getAudioManager(): AudioManager {
        val existing = audioManager
        if (existing != null) return existing
        val created = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        audioManager = created
        return created
    }

    private fun registerDeviceCallbackIfNeeded(manager: AudioManager) {
        if (deviceCallback != null) return
        val callback = object : AudioDeviceCallback() {
            override fun onAudioDevicesAdded(addedDevices: Array<out AudioDeviceInfo>?) {
                if (sessionActive.get() || capturing.get()) {
                    configureVoiceCommunicationRouting(manager)
                }
            }

            override fun onAudioDevicesRemoved(removedDevices: Array<out AudioDeviceInfo>?) {
                if (sessionActive.get() || capturing.get()) {
                    configureVoiceCommunicationRouting(manager)
                }
            }
        }
        deviceCallback = callback
        manager.registerAudioDeviceCallback(callback, Handler(Looper.getMainLooper()))
    }

    private fun unregisterDeviceCallback() {
        val cb = deviceCallback ?: return
        deviceCallback = null
        try {
            audioManager?.unregisterAudioDeviceCallback(cb)
        } catch (_: Exception) {
            // Ignore cleanup errors.
        }
    }

    private fun isBluetoothOutputType(type: Int): Boolean {
        if (type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO) return true
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && type == AudioDeviceInfo.TYPE_BLE_HEADSET
    }

    private fun isWiredOutputType(type: Int): Boolean {
        if (type == AudioDeviceInfo.TYPE_WIRED_HEADSET || type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES) {
            return true
        }
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && type == AudioDeviceInfo.TYPE_USB_HEADSET
    }

    private fun configureVoiceCommunicationRouting(manager: AudioManager) {
        manager.mode = AudioManager.MODE_IN_COMMUNICATION
        val outputs = manager.getDevices(AudioManager.GET_DEVICES_OUTPUTS)
        val hasConnectedBt = outputs.any { isBluetoothOutputType(it.type) }
        val hasConnectedWired = outputs.any { isWiredOutputType(it.type) }
        var activeRoute = "speaker"

        if (hasConnectedBt && hasBluetoothConnectPermission()) {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    val btDevice = manager.availableCommunicationDevices.firstOrNull {
                        isBluetoothOutputType(it.type)
                    }
                    if (btDevice != null && manager.setCommunicationDevice(btDevice)) {
                        activeRoute = "bluetooth"
                    }
                } else {
                    @Suppress("DEPRECATION")
                    if (manager.isBluetoothScoAvailableOffCall) {
                        @Suppress("DEPRECATION")
                        manager.isSpeakerphoneOn = false
                        @Suppress("DEPRECATION")
                        manager.startBluetoothSco()
                        @Suppress("DEPRECATION")
                        manager.isBluetoothScoOn = true
                        activeRoute = "bluetooth"
                    }
                }
            } catch (_: SecurityException) {
                activeRoute = "speaker"
            }
        } else if (hasConnectedWired) {
            activeRoute = "wired"
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val wired = manager.availableCommunicationDevices.firstOrNull {
                    isWiredOutputType(it.type)
                }
                if (wired != null) {
                    manager.setCommunicationDevice(wired)
                }
            } else {
                @Suppress("DEPRECATION")
                manager.stopBluetoothSco()
                @Suppress("DEPRECATION")
                manager.isBluetoothScoOn = false
                @Suppress("DEPRECATION")
                manager.isSpeakerphoneOn = false
            }
        }

        if (activeRoute == "speaker") {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val speaker = manager.availableCommunicationDevices.firstOrNull {
                    it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER
                }
                if (speaker != null) {
                    manager.setCommunicationDevice(speaker)
                }
            } else {
                @Suppress("DEPRECATION")
                manager.stopBluetoothSco()
                @Suppress("DEPRECATION")
                manager.isBluetoothScoOn = false
                @Suppress("DEPRECATION")
                manager.isSpeakerphoneOn = true
            }
        }

        notifyListeners("onAudioRouteChanged", JSObject().put("route", activeRoute))
    }

    private fun restoreNormalRouting(manager: AudioManager) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                manager.clearCommunicationDevice()
            } else {
                @Suppress("DEPRECATION")
                manager.stopBluetoothSco()
                @Suppress("DEPRECATION")
                manager.isBluetoothScoOn = false
                @Suppress("DEPRECATION")
                manager.isSpeakerphoneOn = false
            }
        } catch (_: Exception) {
            // Ignore cleanup errors.
        }
        manager.mode = AudioManager.MODE_NORMAL
    }

    private fun requestAudioFocus(manager: AudioManager) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val attrs = AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                .build()
            val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE)
                .setAudioAttributes(attrs)
                .setOnAudioFocusChangeListener(focusChangeListener)
                .build()
            focusRequest = req
            manager.requestAudioFocus(req)
        } else {
            @Suppress("DEPRECATION")
            manager.requestAudioFocus(
                focusChangeListener,
                AudioManager.STREAM_VOICE_CALL,
                AudioManager.AUDIOFOCUS_GAIN_TRANSIENT,
            )
        }
    }

    private fun abandonAudioFocus(manager: AudioManager) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            focusRequest?.let { manager.abandonAudioFocusRequest(it) }
            focusRequest = null
        } else {
            @Suppress("DEPRECATION")
            manager.abandonAudioFocus(focusChangeListener)
        }
    }

    private fun stopCaptureInternal() {
        capturing.set(false)
        captureThread?.interrupt()
        captureThread = null

        try {
            audioRecord?.stop()
        } catch (_: Exception) {
            // Ignore stop state races.
        }
        audioRecord?.release()
        audioRecord = null

        aec?.release()
        aec = null

        audioManager?.let {
            restoreNormalRouting(it)
            abandonAudioFocus(it)
        }
    }

    private fun flushPlaybackInternal(newGeneration: Int) {
        if (newGeneration > activeGeneration.get()) {
            activeGeneration.set(newGeneration)
        }
        playbackQueue.clear()
        currentTrack?.let { track ->
            try {
                track.pause()
                track.flush()
            } catch (_: Exception) {
                // Ignore track flush errors.
            }
        }
    }

    private fun ensurePlaybackWorkerStarted() {
        if (playbackWorkerRunning.getAndSet(true)) {
            return
        }
        playbackThread = thread(start = true, name = "LingoAudioPlayback") {
            var track: AudioTrack? = null
            var trackSampleRate = 0

            while (playbackWorkerRunning.get()) {
                val firstTask = try {
                    playbackQueue.poll(150, TimeUnit.MILLISECONDS)
                } catch (_: InterruptedException) {
                    null
                } ?: continue

                if (firstTask.generation < activeGeneration.get()) {
                    continue
                }

                val burstGen = firstTask.generation
                val desiredRate = firstTask.sampleRate.coerceIn(8_000, 96_000)

                if (track == null || trackSampleRate != desiredRate) {
                    track?.release()
                    track = createStreamingAudioTrack(desiredRate)
                    trackSampleRate = desiredRate
                    currentTrack = track
                }

                val activeTrack = track

                // Accumulate >= 45ms jitter pre-roll in Kotlin RAM BEFORE calling play() + write(),
                // so MODE_STREAM AudioTrack never blocks deadlocked inside a stopped track.
                val prerollTargetBytes = (desiredRate * 2 * JITTER_PREROLL_MS) / 1000
                val prerollChunks = mutableListOf(firstTask.pcmBytes)
                var bufferedBytes = firstTask.pcmBytes.size

                while (bufferedBytes < prerollTargetBytes) {
                    val more = playbackQueue.poll(15, TimeUnit.MILLISECONDS) ?: break
                    if (more.generation < activeGeneration.get()) {
                        prerollChunks.clear()
                        break
                    }
                    if (more.sampleRate != desiredRate || more.generation != burstGen) {
                        playbackQueue.offer(more)
                        break
                    }
                    prerollChunks.add(more.pcmBytes)
                    bufferedBytes += more.pcmBytes.size
                }

                if (prerollChunks.isEmpty() || burstGen < activeGeneration.get()) {
                    continue
                }

                val headBeforeBurst = activeTrack.playbackHeadPosition.toLong() and 0xFFFFFFFFL
                var framesWritten = 0L

                // Start playout BEFORE blocking writes so clips > AudioTrack buffer size stream cleanly.
                activeTrack.play()
                applyPlaybackSpeed(activeTrack, playbackRate)

                val sliceMaxBytes = ((desiredRate * 2) / 20).coerceAtLeast(1024) // ~50ms slice

                fun writePcmSliced(pcm: ByteArray): Boolean {
                    var offset = 0
                    while (offset < pcm.size) {
                        if (!playbackWorkerRunning.get() || burstGen < activeGeneration.get()) {
                            return false
                        }
                        val len = min(sliceMaxBytes, pcm.size - offset)
                        val written = activeTrack.write(pcm, offset, len)
                        if (written <= 0) {
                            return false
                        }
                        offset += written
                        framesWritten += (written / 2).toLong()
                    }
                    return true
                }

                var aborted = false
                for (chunk in prerollChunks) {
                    if (!writePcmSliced(chunk)) {
                        aborted = true
                        break
                    }
                }

                while (!aborted) {
                    val nextTask = try {
                        playbackQueue.poll(STREAM_IDLE_GAP_MS, TimeUnit.MILLISECONDS)
                    } catch (_: InterruptedException) {
                        aborted = true
                        null
                    } ?: break

                    if (nextTask.generation < activeGeneration.get()) {
                        aborted = true
                        break
                    }
                    if (nextTask.sampleRate != desiredRate || nextTask.generation != burstGen) {
                        playbackQueue.offer(nextTask)
                        break
                    }
                    applyPlaybackSpeed(activeTrack, playbackRate)
                    if (!writePcmSliced(nextTask.pcmBytes)) {
                        aborted = true
                        break
                    }
                }

                if (!aborted && framesWritten > 0L) {
                    val targetHead = headBeforeBurst + framesWritten
                    val speedFactor = playbackRate.coerceAtLeast(0.5f)
                    val maxWaitMs = ((framesWritten * 1000L) / desiredRate / speedFactor).toLong() + 300L
                    val deadline = System.currentTimeMillis() + maxWaitMs
                    while (playbackWorkerRunning.get() && burstGen >= activeGeneration.get()) {
                        val curHead = activeTrack.playbackHeadPosition.toLong() and 0xFFFFFFFFL
                        if (curHead >= targetHead || System.currentTimeMillis() >= deadline) {
                            break
                        }
                        try {
                            Thread.sleep(15)
                        } catch (_: InterruptedException) {
                            break
                        }
                    }
                }

                try {
                    activeTrack.pause()
                    activeTrack.flush()
                } catch (_: Exception) {
                    // Ignore track cleanup errors.
                }

                if (!aborted && burstGen >= activeGeneration.get() && playbackQueue.isEmpty()) {
                    notifyListeners("onPlaybackDrained", JSObject().put("generation", burstGen))
                }
            }

            currentTrack = null
            track?.release()
        }
    }

    internal fun createStreamingAudioTrack(sampleRate: Int): AudioTrack {
        val minBuf = AudioTrack.getMinBufferSize(
            sampleRate,
            AudioFormat.CHANNEL_OUT_MONO,
            AudioFormat.ENCODING_PCM_16BIT,
        ).coerceAtLeast(sampleRate / 5)

        return AudioTrack.Builder()
            .setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build(),
            )
            .setAudioFormat(
                AudioFormat.Builder()
                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                    .setSampleRate(sampleRate)
                    .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                    .build(),
            )
            .setBufferSizeInBytes(minBuf)
            .setTransferMode(AudioTrack.MODE_STREAM)
            .build()
    }

    internal fun applyPlaybackSpeed(track: AudioTrack, speed: Float) {
        try {
            val params = PlaybackParams().apply {
                setSpeed(speed)
                setPitch(1.0f)
            }
            track.playbackParams = params
        } catch (_: Exception) {
            // Some legacy devices reject pitch/speed changes when uninitialized.
        }
    }

    internal fun decodeCompressedAssetToPcm(assetPath: String): Pair<ByteArray, Int> {
        val afd = context.assets.openFd(assetPath)
        val extractor = MediaExtractor()
        var codec: MediaCodec? = null
        try {
            extractor.setDataSource(afd.fileDescriptor, afd.startOffset, afd.length)
            var audioTrackIndex = -1
            var inputFormat: MediaFormat? = null
            for (i in 0 until extractor.trackCount) {
                val fmt = extractor.getTrackFormat(i)
                val mime = fmt.getString(MediaFormat.KEY_MIME) ?: ""
                if (mime.startsWith("audio/")) {
                    audioTrackIndex = i
                    inputFormat = fmt
                    break
                }
            }
            require(audioTrackIndex >= 0 && inputFormat != null) { "No audio track in $assetPath" }
            extractor.selectTrack(audioTrackIndex)

            val mime = inputFormat.getString(MediaFormat.KEY_MIME)!!
            var sampleRate = inputFormat.getInteger(MediaFormat.KEY_SAMPLE_RATE)
            var channelCount = inputFormat.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
            codec = MediaCodec.createDecoderByType(mime)
            codec.configure(inputFormat, null, null, 0)
            codec.start()

            val outStream = ByteArrayOutputStream()
            val info = MediaCodec.BufferInfo()
            var inputDone = false
            var outputDone = false

            while (!outputDone) {
                if (!inputDone) {
                    val inIdx = codec.dequeueInputBuffer(5_000)
                    if (inIdx >= 0) {
                        val inBuf = codec.getInputBuffer(inIdx)!!
                        val sampleSize = extractor.readSampleData(inBuf, 0)
                        if (sampleSize < 0) {
                            codec.queueInputBuffer(
                                inIdx,
                                0,
                                0,
                                0,
                                MediaCodec.BUFFER_FLAG_END_OF_STREAM,
                            )
                            inputDone = true
                        } else {
                            codec.queueInputBuffer(inIdx, 0, sampleSize, extractor.sampleTime, 0)
                            extractor.advance()
                        }
                    }
                }

                val outIdx = codec.dequeueOutputBuffer(info, 5_000)
                if (outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                    val outFmt = codec.outputFormat
                    if (outFmt.containsKey(MediaFormat.KEY_CHANNEL_COUNT)) {
                        channelCount = outFmt.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
                    }
                    if (outFmt.containsKey(MediaFormat.KEY_SAMPLE_RATE)) {
                        sampleRate = outFmt.getInteger(MediaFormat.KEY_SAMPLE_RATE)
                    }
                } else if (outIdx >= 0) {
                    val outBuf: ByteBuffer? = codec.getOutputBuffer(outIdx)
                    if (outBuf != null && info.size > 0) {
                        val chunk = ByteArray(info.size)
                        outBuf.position(info.offset)
                        outBuf.get(chunk)
                        if (channelCount <= 1) {
                            outStream.write(chunk)
                        } else {
                            val shortBuf = ByteBuffer.wrap(chunk).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer()
                            val monoBytes = ByteArray(chunk.size / channelCount)
                            var outPos = 0
                            while (shortBuf.remaining() >= channelCount) {
                                var sum = 0
                                for (c in 0 until channelCount) {
                                    sum += shortBuf.get().toInt()
                                }
                                val avg = (sum / channelCount).toShort()
                                monoBytes[outPos++] = (avg.toInt() and 0xff).toByte()
                                monoBytes[outPos++] = ((avg.toInt() shr 8) and 0xff).toByte()
                            }
                            outStream.write(monoBytes, 0, outPos)
                        }
                    }
                    codec.releaseOutputBuffer(outIdx, false)
                    if ((info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) {
                        outputDone = true
                    }
                }
            }
            return Pair(outStream.toByteArray(), sampleRate)
        } finally {
            try {
                codec?.stop()
            } catch (_: Exception) {
                // Ignore decoder stop error if configure/start failed.
            }
            try {
                codec?.release()
            } catch (_: Exception) {
                // Ignore decoder release error.
            }
            try {
                extractor.release()
            } catch (_: Exception) {
                // Ignore extractor release error.
            }
            try {
                afd.close()
            } catch (_: Exception) {
                // Ignore descriptor close error.
            }
        }
    }
}

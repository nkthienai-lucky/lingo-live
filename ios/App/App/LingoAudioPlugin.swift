import AVFoundation
import Capacitor
import Foundation
import UIKit

@objc(LingoAudioPlugin)
public class LingoAudioPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "LingoAudioPlugin"
    public let jsName = "LingoAudio"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "requestAudioPermissions", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "initAudioSession", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startCapture", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopCapture", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setMicGate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setPlaybackRate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "enqueuePlaybackPcm", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "playAudioAsset", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "flushPlayback", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openAppSettings", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "dispose", returnType: CAPPluginReturnPromise),
    ]

    private let audioQueue = DispatchQueue(label: "com.lingolive.app.audio", qos: .userInteractive)
    private let captureQueue = DispatchQueue(label: "com.lingolive.app.capture", qos: .userInteractive)
    private let gateLock = NSLock()
    private let targetSampleRate: Double = 16_000
    private let playbackSampleRate: Double = 24_000

    private var engine = AVAudioEngine()
    private var playerNode = AVAudioPlayerNode()
    private var timePitch = AVAudioUnitTimePitch()
    private var engineConfigured = false
    private var isCapturing = false
    private var micGateOpen = false
    private var playbackRate: Float = 1.0
    private var activeGeneration: Int = 0
    private var pendingBuffersByGeneration: [Int: Int] = [:]
    private var observersRegistered = false
    private var prerollBufferCount: Int = 0
    private var pendingPrerollBuffers: [(buffer: AVAudioPCMBuffer, generation: Int)] = []

    deinit {
        NotificationCenter.default.removeObserver(self)
    }

    private func isGateOpenThreadSafe() -> Bool {
        gateLock.lock()
        defer { gateLock.unlock() }
        return micGateOpen
    }

    private func setGateOpenThreadSafe(_ open: Bool) {
        gateLock.lock()
        micGateOpen = open
        gateLock.unlock()
    }

    @objc func requestAudioPermissions(_ call: CAPPluginCall) {
        if #available(iOS 17.0, *) {
            AVAudioApplication.requestRecordPermission { granted in
                call.resolve([
                    "micGranted": granted,
                    "bluetoothGranted": true,
                ])
            }
        } else {
            AVAudioSession.sharedInstance().requestRecordPermission { granted in
                call.resolve([
                    "micGranted": granted,
                    "bluetoothGranted": true,
                ])
            }
        }
    }

    @objc func initAudioSession(_ call: CAPPluginCall) {
        audioQueue.async { [weak self] in
            guard let self = self else { return }
            do {
                try self.configureSessionAndEngine()
                call.resolve(["sampleRate": Int(self.targetSampleRate)])
            } catch {
                call.reject("Failed to initialize iOS audio session", "LL-AUD-304", error)
            }
        }
    }

    @objc func startCapture(_ call: CAPPluginCall) {
        audioQueue.async { [weak self] in
            guard let self = self else { return }
            do {
                try self.configureSessionAndEngine()
                if !self.isCapturing {
                    self.installCaptureTap()
                    if !self.engine.isRunning {
                        try self.engine.start()
                    }
                    self.isCapturing = true
                }
                call.resolve(["sampleRate": Int(self.targetSampleRate)])
            } catch {
                call.reject("Failed to start iOS audio capture", "LL-AUD-304", error)
            }
        }
    }

    @objc func stopCapture(_ call: CAPPluginCall) {
        audioQueue.async { [weak self] in
            guard let self = self else { return }
            self.removeCaptureTap()
            self.isCapturing = false
            call.resolve()
        }
    }

    @objc func setMicGate(_ call: CAPPluginCall) {
        let open = call.getBool("open") ?? false
        setGateOpenThreadSafe(open)
        call.resolve()
    }

    @objc func setPlaybackRate(_ call: CAPPluginCall) {
        let requested = Float(call.getDouble("rate") ?? 1.0)
        let normalized: Float = requested < 0.95 ? 0.85 : 1.0
        audioQueue.async { [weak self] in
            guard let self = self else { return }
            self.playbackRate = normalized
            self.timePitch.rate = normalized
            call.resolve()
        }
    }

    @objc func enqueuePlaybackPcm(_ call: CAPPluginCall) {
        let base64Pcm = call.getString("base64Pcm") ?? ""
        let sourceRate = Double(max(8_000, call.getInt("sampleRate") ?? 24_000))
        let generation = call.getInt("generation") ?? activeGeneration
        let requestedRate = Float(call.getDouble("rate") ?? Double(playbackRate))
        let normalizedRate: Float = requestedRate < 0.95 ? 0.85 : 1.0

        guard !base64Pcm.isEmpty, let pcmData = Data(base64Encoded: base64Pcm) else {
            call.resolve()
            return
        }

        audioQueue.async { [weak self] in
            guard let self = self else { return }
            if generation < self.activeGeneration {
                call.resolve()
                return
            }
            do {
                try self.configureSessionAndEngine()
                if !self.engine.isRunning {
                    try self.engine.start()
                }
                self.playbackRate = normalizedRate
                self.timePitch.rate = normalizedRate
                if let buffer = self.makePlaybackBuffer(fromPcm16Data: pcmData, sourceSampleRate: sourceRate) {
                    self.scheduleOrPreroll(buffer: buffer, generation: generation)
                }
                call.resolve()
            } catch {
                call.reject("Failed to enqueue iOS PCM playback", "LL-AUD-304", error)
            }
        }
    }

    @objc func playAudioAsset(_ call: CAPPluginCall) {
        guard let rawUrl = call.getString("url"), !rawUrl.isEmpty else {
            call.reject("Missing asset url", "LL-CNT-703")
            return
        }
        let generation = call.getInt("generation") ?? activeGeneration
        let requestedRate = Float(call.getDouble("rate") ?? Double(playbackRate))
        let normalizedRate: Float = requestedRate < 0.95 ? 0.85 : 1.0

        let cleaned = rawUrl
            .components(separatedBy: "?").first?
            .components(separatedBy: "#").first?
            .trimmingCharacters(in: CharacterSet(charactersIn: "/")) ?? ""
        let relPath = cleaned.hasPrefix("public/") ? cleaned : "public/\(cleaned)"

        audioQueue.async { [weak self] in
            guard let self = self else { return }
            if generation < self.activeGeneration {
                call.resolve()
                return
            }
            guard let resourceUrl = Bundle.main.resourceURL?.appendingPathComponent(relPath),
                  FileManager.default.fileExists(atPath: resourceUrl.path) else {
                call.reject("Audio asset not found: \(relPath)", "LL-CNT-703")
                return
            }
            do {
                try self.configureSessionAndEngine()
                if !self.engine.isRunning {
                    try self.engine.start()
                }
                self.playbackRate = normalizedRate
                self.timePitch.rate = normalizedRate

                let audioFile = try AVAudioFile(forReading: resourceUrl)
                let frameCount = AVAudioFrameCount(audioFile.length)
                guard frameCount > 0,
                      let fileBuf = AVAudioPCMBuffer(pcmFormat: audioFile.processingFormat, frameCapacity: frameCount) else {
                    self.notifyListeners("onPlaybackDrained", data: ["generation": generation])
                    call.resolve()
                    return
                }
                try audioFile.read(into: fileBuf)
                if let converted = self.convertBufferToPlaybackFormat(fileBuf) {
                    self.schedulePlaybackBufferNow(converted, generation: generation)
                } else {
                    self.notifyListeners("onPlaybackDrained", data: ["generation": generation])
                }
                call.resolve()
            } catch {
                call.reject("Failed to play audio asset", "LL-CNT-703", error)
            }
        }
    }

    @objc func flushPlayback(_ call: CAPPluginCall) {
        let generation = call.getInt("generation") ?? (activeGeneration + 1)
        audioQueue.async { [weak self] in
            self?.flushPlaybackInternal(generation: generation)
            call.resolve()
        }
    }

    @objc func openAppSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let url = URL(string: UIApplication.openSettingsURLString) else {
                call.reject("open_settings_failed")
                return
            }
            UIApplication.shared.open(url, options: [:]) { _ in call.resolve() }
        }
    }

    @objc func dispose(_ call: CAPPluginCall) {
        setGateOpenThreadSafe(false)
        audioQueue.async { [weak self] in
            guard let self = self else { return }
            self.flushPlaybackInternal(generation: self.activeGeneration + 1)
            self.removeCaptureTap()
            self.isCapturing = false
            self.engine.stop()
            try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
            call.resolve()
        }
    }

    private func playbackFormat() -> AVAudioFormat {
        AVAudioFormat(standardFormatWithSampleRate: playbackSampleRate, channels: 1)!
    }

    private func targetCaptureFormat() -> AVAudioFormat {
        AVAudioFormat(
            commonFormat: .pcmFormatInt16,
            sampleRate: targetSampleRate,
            channels: 1,
            interleaved: false
        )!
    }

    private func configureSessionAndEngine() throws {
        let session = AVAudioSession.sharedInstance()
        try session.setCategory(
            .playAndRecord,
            mode: .voiceChat,
            options: [.allowBluetooth, .defaultToSpeaker]
        )
        try session.setActive(true)
        registerObserversIfNeeded()

        if !engineConfigured {
            engine.attach(playerNode)
            engine.attach(timePitch)
            let fmt = playbackFormat()
            engine.connect(playerNode, to: timePitch, format: fmt)
            engine.connect(timePitch, to: engine.mainMixerNode, format: nil)
            do {
                try engine.inputNode.setVoiceProcessingEnabled(true)
            } catch {
                // Simulator or virtual devices without VPIO fall back cleanly.
            }
            engine.prepare()
            engineConfigured = true
        }
    }

    private func copyPcmBuffer(_ src: AVAudioPCMBuffer) -> AVAudioPCMBuffer? {
        guard let copy = AVAudioPCMBuffer(pcmFormat: src.format, frameCapacity: src.frameLength) else {
            return nil
        }
        copy.frameLength = src.frameLength
        let frames = Int(src.frameLength)
        let channels = Int(src.format.channelCount)
        if let srcFloat = src.floatChannelData, let dstFloat = copy.floatChannelData {
            for ch in 0..<channels {
                memcpy(dstFloat[ch], srcFloat[ch], frames * MemoryLayout<Float>.size)
            }
            return copy
        }
        if let srcInt16 = src.int16ChannelData, let dstInt16 = copy.int16ChannelData {
            for ch in 0..<channels {
                memcpy(dstInt16[ch], srcInt16[ch], frames * MemoryLayout<Int16>.size)
            }
            return copy
        }
        return nil
    }

    private func installCaptureTap() {
        let inputNode = engine.inputNode
        inputNode.removeTap(onBus: 0)

        let hwFormat = inputNode.outputFormat(forBus: 0)
        guard hwFormat.sampleRate > 0, hwFormat.channelCount > 0 else { return }
        let outFormat = targetCaptureFormat()

        inputNode.installTap(onBus: 0, bufferSize: 1024, format: hwFormat) { [weak self] buffer, _ in
            guard let self = self, self.isGateOpenThreadSafe(),
                  let cloned = self.copyPcmBuffer(buffer) else {
                return
            }

            // Offload AVAudioConverter + Base64 + Capacitor bridge dispatch off CoreAudio real-time thread.
            self.captureQueue.async { [weak self] in
                guard let self = self, self.isGateOpenThreadSafe(),
                      let converter = AVAudioConverter(from: cloned.format, to: outFormat) else {
                    return
                }
                let ratio = outFormat.sampleRate / cloned.format.sampleRate
                let outCapacity = AVAudioFrameCount(max(1, ceil(Double(cloned.frameLength) * ratio)))
                guard let outBuf = AVAudioPCMBuffer(pcmFormat: outFormat, frameCapacity: outCapacity) else {
                    return
                }

                var fedInput = false
                var convError: NSError?
                let status = converter.convert(to: outBuf, error: &convError) { _, outStatus in
                    if fedInput {
                        outStatus.pointee = .noDataNow
                        return nil
                    }
                    fedInput = true
                    outStatus.pointee = .haveData
                    return cloned
                }

                guard convError == nil,
                      status != .error,
                      outBuf.frameLength > 0,
                      let int16Ptr = outBuf.int16ChannelData?[0] else {
                    return
                }

                let count = Int(outBuf.frameLength)
                var sumSq: Double = 0
                for i in 0..<count {
                    let norm = Double(int16Ptr[i]) / 32_768.0
                    sumSq += norm * norm
                }
                let rms = sqrt(sumSq / Double(count))
                let data = Data(bytes: int16Ptr, count: count * MemoryLayout<Int16>.size)
                self.notifyListeners("onPcmChunk", data: [
                    "pcm16kBase64": data.base64EncodedString(),
                    "rmsEnergy": rms,
                ])
            }
        }
    }

    private func removeCaptureTap() {
        if engineConfigured {
            engine.inputNode.removeTap(onBus: 0)
        }
    }

    private func makePlaybackBuffer(fromPcm16Data data: Data, sourceSampleRate: Double) -> AVAudioPCMBuffer? {
        let sampleCount = data.count / MemoryLayout<Int16>.size
        guard sampleCount > 0,
              let srcFormat = AVAudioFormat(standardFormatWithSampleRate: sourceSampleRate, channels: 1),
              let srcBuffer = AVAudioPCMBuffer(pcmFormat: srcFormat, frameCapacity: AVAudioFrameCount(sampleCount)),
              let dst = srcBuffer.floatChannelData?[0] else {
            return nil
        }

        srcBuffer.frameLength = AVAudioFrameCount(sampleCount)
        data.withUnsafeBytes { rawBuf in
            for i in 0..<sampleCount {
                let lo = UInt16(rawBuf[i * 2])
                let hi = UInt16(rawBuf[i * 2 + 1]) << 8
                let sample = Int16(bitPattern: lo | hi)
                dst[i] = Float(sample) / 32_768.0
            }
        }
        return convertBufferToPlaybackFormat(srcBuffer)
    }

    private func convertBufferToPlaybackFormat(_ srcBuffer: AVAudioPCMBuffer) -> AVAudioPCMBuffer? {
        let dstFormat = playbackFormat()
        if srcBuffer.format.sampleRate == dstFormat.sampleRate,
           srcBuffer.format.channelCount == dstFormat.channelCount,
           srcBuffer.format.commonFormat == dstFormat.commonFormat {
            return srcBuffer
        }
        guard let converter = AVAudioConverter(from: srcBuffer.format, to: dstFormat) else {
            return nil
        }
        let ratio = dstFormat.sampleRate / srcBuffer.format.sampleRate
        let capacity = AVAudioFrameCount(max(1, ceil(Double(srcBuffer.frameLength) * ratio)))
        guard let outBuf = AVAudioPCMBuffer(pcmFormat: dstFormat, frameCapacity: capacity) else {
            return nil
        }
        var fed = false
        var err: NSError?
        converter.convert(to: outBuf, error: &err) { _, outStatus in
            if fed {
                outStatus.pointee = .noDataNow
                return nil
            }
            fed = true
            outStatus.pointee = .haveData
            return srcBuffer
        }
        return err == nil && outBuf.frameLength > 0 ? outBuf : nil
    }

    private func scheduleOrPreroll(buffer: AVAudioPCMBuffer, generation: Int) {
        let currentGenActive = (pendingBuffersByGeneration[generation] ?? 0) > 0
        if !currentGenActive && !playerNode.isPlaying {
            pendingPrerollBuffers.append((buffer: buffer, generation: generation))
            prerollBufferCount += Int(buffer.frameLength)
            // >= 45ms jitter pre-roll (~1,080 frames @ 24kHz) before starting hardware playout.
            let thresholdFrames = Int((playbackSampleRate * 45.0) / 1000.0)
            if prerollBufferCount >= thresholdFrames {
                let queued = pendingPrerollBuffers
                pendingPrerollBuffers.removeAll()
                prerollBufferCount = 0
                for item in queued {
                    schedulePlaybackBufferNow(item.buffer, generation: item.generation)
                }
            } else {
                audioQueue.asyncAfter(deadline: .now() + .milliseconds(45)) { [weak self] in
                    guard let self = self,
                          !self.pendingPrerollBuffers.isEmpty,
                          generation >= self.activeGeneration else {
                        return
                    }
                    let queued = self.pendingPrerollBuffers
                    self.pendingPrerollBuffers.removeAll()
                    self.prerollBufferCount = 0
                    for item in queued {
                        self.schedulePlaybackBufferNow(item.buffer, generation: item.generation)
                    }
                }
            }
        } else {
            schedulePlaybackBufferNow(buffer, generation: generation)
        }
    }

    private func schedulePlaybackBufferNow(_ buffer: AVAudioPCMBuffer, generation: Int) {
        if generation < activeGeneration {
            return
        }
        pendingBuffersByGeneration[generation, default: 0] += 1
        if !playerNode.isPlaying {
            playerNode.play()
        }
        playerNode.scheduleBuffer(buffer, completionCallbackType: .dataPlayedBack) { [weak self] _ in
            guard let self = self else { return }
            self.audioQueue.async {
                let remaining = max(0, (self.pendingBuffersByGeneration[generation] ?? 1) - 1)
                if remaining == 0 {
                    self.pendingBuffersByGeneration.removeValue(forKey: generation)
                } else {
                    self.pendingBuffersByGeneration[generation] = remaining
                }
                if remaining == 0 &&
                    self.pendingPrerollBuffers.isEmpty &&
                    generation >= self.activeGeneration {
                    self.notifyListeners("onPlaybackDrained", data: ["generation": generation])
                }
            }
        }
    }

    private func flushPlaybackInternal(generation: Int) {
        if generation > activeGeneration {
            activeGeneration = generation
        }
        pendingPrerollBuffers.removeAll { $0.generation < activeGeneration }
        if pendingPrerollBuffers.isEmpty {
            prerollBufferCount = 0
        }
        pendingBuffersByGeneration = pendingBuffersByGeneration.filter { $0.key >= activeGeneration }
        if engineConfigured {
            playerNode.stop()
        }
    }

    private func registerObserversIfNeeded() {
        guard !observersRegistered else { return }
        observersRegistered = true

        let nc = NotificationCenter.default
        nc.addObserver(
            self,
            selector: #selector(handleInterruption(_:)),
            name: AVAudioSession.interruptionNotification,
            object: nil
        )
        nc.addObserver(
            self,
            selector: #selector(handleRouteChange(_:)),
            name: AVAudioSession.routeChangeNotification,
            object: nil
        )
        nc.addObserver(
            self,
            selector: #selector(handleEngineConfigurationChange(_:)),
            name: .AVAudioEngineConfigurationChange,
            object: nil
        )
    }

    @objc private func handleInterruption(_ notification: Notification) {
        guard let info = notification.userInfo,
              let rawType = info[AVAudioSessionInterruptionTypeKey] as? UInt,
              let type = AVAudioSession.InterruptionType(rawValue: rawType) else {
            return
        }
        switch type {
        case .began:
            audioQueue.async { [weak self] in
                guard let self = self else { return }
                self.flushPlaybackInternal(generation: self.activeGeneration + 1)
                self.notifyListeners("onAudioInterruption", data: ["type": "began"])
            }
        case .ended:
            audioQueue.async { [weak self] in
                try? AVAudioSession.sharedInstance().setActive(true)
                self?.notifyListeners("onAudioInterruption", data: ["type": "ended"])
            }
        @unknown default:
            break
        }
    }

    @objc private func handleRouteChange(_ notification: Notification) {
        let outputs = AVAudioSession.sharedInstance().currentRoute.outputs
        var route = "speaker"
        if let port = outputs.first {
            switch port.portType {
            case .bluetoothA2DP, .bluetoothHFP, .bluetoothLE:
                route = "bluetooth"
            case .headphones, .headsetMic:
                route = "wired"
            case .builtInReceiver:
                route = "earpiece"
            default:
                route = "speaker"
            }
        }
        notifyListeners("onAudioRouteChanged", data: ["route": route])
    }

    @objc private func handleEngineConfigurationChange(_ notification: Notification) {
        audioQueue.async { [weak self] in
            guard let self = self else { return }
            let hasActivePlayback = !self.pendingBuffersByGeneration.isEmpty || !self.pendingPrerollBuffers.isEmpty
            guard self.isCapturing || hasActivePlayback else {
                return
            }
            if self.isCapturing {
                self.removeCaptureTap()
                self.installCaptureTap()
            }
            do {
                self.engine.prepare()
                if !self.engine.isRunning {
                    try self.engine.start()
                }
                if hasActivePlayback && !self.playerNode.isPlaying {
                    self.playerNode.play()
                }
            } catch {
                self.notifyListeners("onAudioError", data: [
                    "code": "LL-AUD-304",
                    "reason": "engine_reconfigure_failed",
                ])
            }
        }
    }
}

import AVFoundation
import Foundation
import UIKit
import WebRTC

/// مستوى الصوت عند الطرفين، لتتحرك موجة شاشة المكالمة مع الكلام. أرقام فقط، ولا يُسجَّل أي صوت.
/// تُقرأ وتُعدَّل على الخيط الرئيسي. شاشة المكالمة تستدعي step مع كل إطار، فلا حاجة لإعادة بناء الواجهة.
final class VoiceMeter {
    private var targetLocal = 0.0, targetRemote = 0.0
    private var local = 0.0, remote = 0.0

    func set(local: Double, remote: Double) {
        targetLocal = Self.shape(local)
        targetRemote = Self.shape(remote)
    }

    /// يقرّب القيمة المعروضة من الحقيقية: صعود سريع مع الكلام وهبوط هادئ بعده
    func step() -> (local: Double, remote: Double) {
        local += (targetLocal - local) * (targetLocal > local ? 0.45 : 0.10)
        remote += (targetRemote - remote) * (targetRemote > remote ? 0.45 : 0.10)
        return (local, remote)
    }

    /// مستوى WebRTC (0 إلى 1) صغير في الكلام العادي، فنكبّره ليظهر
    private static func shape(_ level: Double) -> Double {
        min(1, max(0, level).squareRoot() * 1.6)
    }
}

/// مكالمة واحدة: تنسيق عبر غرفة في الخادم، ثم صوت مباشر بين الجهازين (STUN فقط).
/// نفس بروتوكول صفحة الويب (PROTOCOL.md)، فيمكن اختبار التطبيق مقابل المتصفح.
/// كل الحالة تُعدَّل على الخيط الرئيسي؛ استدعاءات WebRTC تُحوَّل إليه.
final class CallSession: NSObject, ObservableObject, RTCPeerConnectionDelegate {
    enum Role: String { case host, guest }

    enum Phase: Equatable {
        case ringing                 // المتصل ينتظر رد الطرف الآخر
        case connecting(round: Int)  // جاري البحث عن مسار مباشر
        case connected
        case ended(String)
    }

    @Published private(set) var phase: Phase
    @Published private(set) var isMuted = false
    @Published private(set) var isSpeakerOn = false
    @Published private(set) var detail = ""   // نوع المسار المستخدم، للتشخيص
    @Published private(set) var isUnstable = false
    @Published private(set) var connectedAt: Date?   // بداية الصوت، لعدّاد المدة وسجل المكالمات
    private(set) var endedAt: Date?

    let role: Role
    let room: String
    let peerName: String
    let meter = VoiceMeter()

    private static let factory: RTCPeerConnectionFactory = {
        RTCInitializeSSL()
        return RTCPeerConnectionFactory()
    }()

    private let socket = JSONSocket()
    private var pc: RTCPeerConnection?
    private var audioTrack: RTCAudioTrack?
    private var attempt = 0
    private var accepted = false
    private var connectedOnce = false
    private var ended = false
    private var descriptionSent = false
    private var remoteDescriptionSet = false
    private var localCandidates: [RTCIceCandidate] = []    // وُلدت قبل إرسال الوصف
    private var remoteCandidates: [RTCIceCandidate] = []   // وصلت قبل ضبط الوصف البعيد
    private var attemptTimer: Timer?
    private var statsTimer: Timer?
    private var levelTimer: Timer?

    init(role: Role, room: String, peerName: String) {
        self.role = role
        self.room = room
        self.peerName = peerName
        self.phase = role == .host ? .ringing : .connecting(round: 1)
        super.init()
    }

    // MARK: التحكم

    func start() {
        UIApplication.shared.isIdleTimerDisabled = true
        socket.onMessage = { [weak self] message in self?.handle(message) }
        socket.onClose = { [weak self] in self?.signalingClosed() }
        socket.connect(to: Config.roomURL(room: room, role: role.rawValue))
    }

    func hangUp() {
        finish(tr("انتهت المكالمة.", "Call ended."), notify: true)
    }

    func toggleMute() {
        setMuted(!isMuted)
    }

    /// يُستدعى أيضًا من زر الكتم في شاشة مكالمات النظام
    func setMuted(_ muted: Bool) {
        isMuted = muted
        audioTrack?.isEnabled = !muted
    }

    func toggleSpeaker() {
        isSpeakerOn.toggle()
        let session = RTCAudioSession.sharedInstance()
        session.lockForConfiguration()
        try? session.overrideOutputAudioPort(isSpeakerOn ? .speaker : .none)
        session.unlockForConfiguration()
        UIDevice.current.isProximityMonitoringEnabled = !isSpeakerOn
    }

    // MARK: رسائل التنسيق

    private func handle(_ message: [String: Any]) {
        guard !ended, let type = message["type"] as? String else { return }
        let round = message["round"] as? Int ?? 0

        switch type {
        case "joined":
            if role == .guest {
                prepareAudio()
                socket.send(["type": "accept"])
            }
        case "rejected":
            finish(tr("تعذّر الانضمام إلى المكالمة. اطلب من الطرف الآخر الاتصال مرة أخرى.", "Could not join the call. Ask them to call again."))
        case "accept":
            guard role == .host, !accepted else { return }
            accepted = true
            prepareAudio()
            startAttempt(1)
        case "mic-denied":
            finish(tr("تعذّر بدء المكالمة لأن الميكروفون غير مفعّل لدى الطرف الآخر.", "The call could not start because the microphone is not enabled on their device."))
        case "offer":
            guard role == .guest, round > attempt, let sdp = message["sdp"] as? String else { return }
            answerOffer(sdp: sdp, round: round)
        case "answer":
            guard role == .host, round == attempt, let sdp = message["sdp"] as? String, let pc else { return }
            pc.setRemoteDescription(RTCSessionDescription(type: .answer, sdp: sdp)) { [weak self] error in
                DispatchQueue.main.async { self?.remoteDescriptionApplied(on: pc, error: error) }
            }
        case "ice-candidate":
            guard round == attempt, let pc, let dict = message["candidate"] as? [String: Any],
                  let sdp = dict["candidate"] as? String, !sdp.isEmpty else { return }
            let candidate = RTCIceCandidate(sdp: sdp,
                                            sdpMLineIndex: Int32(dict["sdpMLineIndex"] as? Int ?? 0),
                                            sdpMid: dict["sdpMid"] as? String)
            if remoteDescriptionSet { pc.add(candidate) { _ in } } else { remoteCandidates.append(candidate) }
        case "failed":
            if role == .host { attemptFailed(round) }
        case "no-path":
            noPath(notify: false)
        case "end":
            finish(tr("أنهى الطرف الآخر المكالمة.", "They ended the call."))
        case "peer-left":
            finish(tr("انقطع اتصال الطرف الآخر بالشبكة.", "They lost their network connection."))
        default:
            break // peer-joined و stats لا يحتاجان إجراء
        }
    }

    private func signalingClosed() {
        guard !ended else { return }
        // بعد الاتصال، الصوت مباشر ولا يعتمد على الخادم، فتستمر المكالمة
        if connectedOnce { return }
        finish(tr("انقطع الاتصال بالخدمة قبل اكتمال إعداد المكالمة. يُرجى المحاولة مرة أخرى.", "The connection to the service was lost before the call was set up. Please try again."))
    }

    // MARK: WebRTC

    private func prepareAudio() {
        let configuration = RTCAudioSessionConfiguration.webRTC()
        configuration.category = AVAudioSession.Category.playAndRecord.rawValue
        configuration.mode = AVAudioSession.Mode.voiceChat.rawValue   // إلغاء الصدى من النظام، والصوت من سماعة الأذن
        configuration.categoryOptions = [.allowBluetooth]
        RTCAudioSessionConfiguration.setWebRTC(configuration)
        UIDevice.current.isProximityMonitoringEnabled = true          // إطفاء الشاشة عند الأذن

        if audioTrack == nil {
            let constraints = RTCMediaConstraints(mandatoryConstraints: nil, optionalConstraints: nil)
            let source = Self.factory.audioSource(with: constraints)
            audioTrack = Self.factory.audioTrack(with: source, trackId: "audio0")
        }
    }

    private func newPeer(round: Int) -> RTCPeerConnection? {
        closePeer()
        attempt = round
        descriptionSent = false
        remoteDescriptionSet = false
        localCandidates = []
        remoteCandidates = []

        let configuration = RTCConfiguration()
        // القائمة من الخادم (STUN فقط حاليًا)، فتغييرها لا يحتاج رفع التطبيق
        configuration.iceServers = Config.iceServers.map {
            RTCIceServer(urlStrings: $0.urls, username: $0.username, credential: $0.credential)
        }
        configuration.sdpSemantics = .unifiedPlan
        configuration.iceTransportPolicy = .all
        configuration.continualGatheringPolicy = .gatherContinually
        let constraints = RTCMediaConstraints(mandatoryConstraints: nil, optionalConstraints: nil)
        let created: RTCPeerConnection? = Self.factory.peerConnection(with: configuration, constraints: constraints, delegate: self)
        guard let connection = created else { return nil }
        if let audioTrack { connection.add(audioTrack, streamIds: ["stream0"]) }
        pc = connection

        phase = .connecting(round: round)
        if role == .host {
            attemptTimer = Timer.scheduledTimer(withTimeInterval: Config.attemptTimeout, repeats: false) { [weak self] _ in
                self?.attemptFailed(round)
            }
        }
        return connection
    }

    private func startAttempt(_ round: Int) {
        guard let connection = newPeer(round: round) else { return noPath(notify: true) }
        let constraints = RTCMediaConstraints(mandatoryConstraints: ["OfferToReceiveAudio": "true"], optionalConstraints: nil)
        connection.offer(for: constraints) { [weak self] sdp, _ in
            guard let sdp else {
                DispatchQueue.main.async { self?.attemptFailed(round) }
                return
            }
            connection.setLocalDescription(sdp) { error in
                DispatchQueue.main.async { self?.localDescriptionApplied(on: connection, sdp: sdp, type: "offer", round: round, error: error) }
            }
        }
    }

    private func answerOffer(sdp: String, round: Int) {
        guard let connection = newPeer(round: round) else { return socket.send(["type": "failed", "round": round]) }
        connection.setRemoteDescription(RTCSessionDescription(type: .offer, sdp: sdp)) { [weak self] error in
            DispatchQueue.main.async {
                guard let self, self.pc === connection else { return }
                self.remoteDescriptionApplied(on: connection, error: error)
                guard error == nil else { return }
                let constraints = RTCMediaConstraints(mandatoryConstraints: nil, optionalConstraints: nil)
                connection.answer(for: constraints) { answer, _ in
                    guard let answer else {
                        DispatchQueue.main.async { self.socket.send(["type": "failed", "round": round]) }
                        return
                    }
                    connection.setLocalDescription(answer) { error in
                        DispatchQueue.main.async { self.localDescriptionApplied(on: connection, sdp: answer, type: "answer", round: round, error: error) }
                    }
                }
            }
        }
    }

    /// نرسل الوصف أولًا ثم المرشحات واحدًا واحدًا (trickle)، حتى لا يسبق مرشّحٌ الوصفَ عند الطرف الآخر
    private func localDescriptionApplied(on connection: RTCPeerConnection, sdp: RTCSessionDescription, type: String, round: Int, error: Error?) {
        guard pc === connection, !ended else { return }
        if error != nil {
            if role == .host { attemptFailed(round) } else { socket.send(["type": "failed", "round": round]) }
            return
        }
        socket.send(["type": type, "round": round, "sdp": sdp.sdp])
        descriptionSent = true
        localCandidates.forEach { send(candidate: $0, round: round) }
        localCandidates = []
    }

    private func remoteDescriptionApplied(on connection: RTCPeerConnection, error: Error?) {
        guard pc === connection, !ended else { return }
        if error != nil {
            if role == .host { attemptFailed(attempt) } else { socket.send(["type": "failed", "round": attempt]) }
            return
        }
        remoteDescriptionSet = true
        remoteCandidates.forEach { connection.add($0) { _ in } }
        remoteCandidates = []
    }

    private func send(candidate: RTCIceCandidate, round: Int) {
        socket.send(["type": "ice-candidate", "round": round, "candidate": [
            "candidate": candidate.sdp,
            "sdpMid": candidate.sdpMid ?? "0",
            "sdpMLineIndex": Int(candidate.sdpMLineIndex),
        ] as [String: Any]])
    }

    /// صاحب الاتصال (host) وحده يقرر إعادة المحاولة، حتى لا تتعارض محاولتان
    private func attemptFailed(_ round: Int) {
        guard !ended, !connectedOnce, role == .host, round == attempt else { return }
        attemptTimer?.invalidate()
        if attempt < Config.maxAttempts { startAttempt(attempt + 1) } else { noPath(notify: true) }
    }

    private func noPath(notify: Bool) {
        guard !ended else { return }
        if notify { socket.send(["type": "no-path"]) }
        finish(tr("تعذّر الاتصال المباشر لأن شبكة أحد الطرفين تمنعه. ليبدّل أحدكما شبكته (من بيانات الجوال إلى Wi‑Fi أو العكس)، ثم أعد الاتصال.", "A direct connection could not be made because one of the two networks blocks it. One of you should switch networks (mobile data to Wi‑Fi or the reverse), then call again."))
    }

    private func iceStateChanged(_ state: RTCIceConnectionState, on connection: RTCPeerConnection) {
        guard pc === connection, !ended else { return }
        switch state {
        case .connected, .completed:
            attemptTimer?.invalidate()
            connectedOnce = true
            if connectedAt == nil { connectedAt = Date() }
            isUnstable = false
            phase = .connected
            startStats()
        case .disconnected:
            if connectedOnce { isUnstable = true }
        case .failed:
            if connectedOnce {
                finish(tr("انقطعت المكالمة، والسبب غالبًا تغيّر في الشبكة.", "The call was disconnected, most likely because the network changed."), notify: true)
            } else if role == .guest {
                socket.send(["type": "failed", "round": attempt])
            } else {
                attemptFailed(attempt)
            }
        default:
            break
        }
    }

    private func closePeer() {
        attemptTimer?.invalidate()
        attemptTimer = nil
        statsTimer?.invalidate()
        statsTimer = nil
        levelTimer?.invalidate()
        levelTimer = nil
        meter.set(local: 0, remote: 0)
        pc?.delegate = nil
        pc?.close()
        pc = nil
    }

    private func finish(_ message: String, notify: Bool = false) {
        guard !ended else { return }
        ended = true
        endedAt = Date()
        if notify { socket.send(["type": "end"]) }
        closePeer()
        audioTrack?.isEnabled = false
        audioTrack = nil
        UIDevice.current.isProximityMonitoringEnabled = false
        UIApplication.shared.isIdleTimerDisabled = false
        // مهلة قصيرة ليخرج "end" قبل إغلاق الاتصال
        let socket = self.socket
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { socket.close() }
        phase = .ended(message)
    }

    // MARK: التشخيص: نوع المسار المستخدم (بدون عناوين)

    private func startStats() {
        statsTimer?.invalidate()
        statsTimer = Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { [weak self] _ in self?.readStats() }
        readStats()
        levelTimer?.invalidate()
        levelTimer = Timer.scheduledTimer(withTimeInterval: 0.12, repeats: true) { [weak self] _ in self?.readLevels() }
    }

    /// مستوى صوت الميكروفون وصوت الطرف الآخر من إحصاءات WebRTC، لموجة شاشة المكالمة
    private func readLevels() {
        guard let connection = pc else { return }
        connection.statistics { [weak self] report in
            var local = 0.0, remote = 0.0
            for entry in report.statistics.values {
                guard entry.values["kind"] as? String == "audio",
                      let level = (entry.values["audioLevel"] as? NSNumber)?.doubleValue else { continue }
                if entry.type == "media-source" { local = max(local, level) }
                if entry.type == "inbound-rtp" { remote = max(remote, level) }
            }
            DispatchQueue.main.async {
                guard let self, self.pc === connection else { return }
                self.meter.set(local: self.isMuted ? 0 : local, remote: remote)
            }
        }
    }

    private func readStats() {
        guard let connection = pc else { return }
        connection.statistics { [weak self] report in
            let stats = report.statistics
            var pairID: String?
            for entry in stats.values where entry.type == "transport" {
                pairID = entry.values["selectedCandidatePairId"] as? String ?? pairID
            }
            guard let pairID, let pair = stats[pairID],
                  let localID = pair.values["localCandidateId"] as? String,
                  let remoteID = pair.values["remoteCandidateId"] as? String else { return }
            let local = stats[localID]?.values["candidateType"] as? String ?? "?"
            let remote = stats[remoteID]?.values["candidateType"] as? String ?? "?"
            DispatchQueue.main.async {
                guard let self, self.pc === connection else { return }
                self.detail = local == "relay" || remote == "relay"
                    ? "تحذير: المسار عبر ترحيل"
                    : "مسار مباشر · \(local) ↔ \(remote)"
            }
        }
    }

    // MARK: RTCPeerConnectionDelegate (تُستدعى على خيوط WebRTC)

    func peerConnection(_ peerConnection: RTCPeerConnection, didChange newState: RTCIceConnectionState) {
        DispatchQueue.main.async { self.iceStateChanged(newState, on: peerConnection) }
    }

    func peerConnection(_ peerConnection: RTCPeerConnection, didGenerate candidate: RTCIceCandidate) {
        DispatchQueue.main.async {
            guard self.pc === peerConnection, !self.ended else { return }
            if self.descriptionSent { self.send(candidate: candidate, round: self.attempt) } else { self.localCandidates.append(candidate) }
        }
    }

    func peerConnection(_ peerConnection: RTCPeerConnection, didChange stateChanged: RTCSignalingState) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didAdd stream: RTCMediaStream) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didRemove stream: RTCMediaStream) {}
    func peerConnectionShouldNegotiate(_ peerConnection: RTCPeerConnection) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didChange newState: RTCIceGatheringState) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didRemove candidates: [RTCIceCandidate]) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didOpen dataChannel: RTCDataChannel) {}
}

import AVFoundation
import Foundation
import Network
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

/// نوع الشبكة الحالي (Wi‑Fi أو بيانات الجوال) للإحصاءات المجمّعة. لا يقرأ أي عنوان.
enum NetworkKind {
    private static let monitor: NWPathMonitor = {
        let monitor = NWPathMonitor()
        monitor.start(queue: DispatchQueue.global(qos: .utility))
        return monitor
    }()

    /// يبدأ المراقبة مبكرًا حتى تكون القراءة جاهزة عند أول مكالمة
    static func warmUp() { _ = monitor }

    static var current: String {
        let path = monitor.currentPath
        if path.usesInterfaceType(.wifi) { return "wifi" }
        if path.usesInterfaceType(.cellular) { return "cell" }
        return "other"
    }
}

/// مكالمة واحدة: تنسيق عبر غرفة في الخادم، ثم صوت (وفيديو إن شُغّل) مباشرة بين الجهازين.
/// المسار المباشر هو الأصل. إن تعذّر وكان الترحيل مفعّلًا في الخادم يختار WebRTC مسار الترحيل ببيانات مؤقتة لهذه المكالمة.
/// نفس بروتوكول صفحة الويب (PROTOCOL.md). كل الحالة تُعدَّل على الخيط الرئيسي؛ استدعاءات WebRTC تُحوَّل إليه.
final class CallSession: NSObject, ObservableObject, RTCPeerConnectionDelegate {
    enum Role: String { case host, guest }

    enum Phase: Equatable {
        case ringing                 // المتصل ينتظر رد الطرف الآخر
        case connecting(round: Int)  // جاري البحث عن مسار
        case connected
        case ended(String)
    }

    @Published private(set) var phase: Phase
    @Published private(set) var isMuted = false
    @Published private(set) var isSpeakerOn = false
    @Published private(set) var detail = ""   // نوع المسار المستخدم، للتشخيص
    @Published private(set) var isUnstable = false
    @Published private(set) var connectedAt: Date?   // بداية الصوت، لعدّاد المدة وسجل المكالمات
    @Published private(set) var isRelayed = false         // المسار المختار فعلًا يمر بخادم الترحيل (من getStats)
    @Published private(set) var videoAvailable = false    // الطرفان يدعمان الفيديو والخادم يسمح به
    @Published private(set) var isCameraOn = false
    @Published private(set) var isFrontCamera = true      // صورتك تُعرض معكوسة كالمرآة مع الأمامية فقط
    @Published private(set) var isRemoteVideoOn = false
    /// أسباب توقف الفيديو مؤقتًا والمستخدم يريده: يعود وحده حين تزول كلها، ولا يُطفأ إلا بزره.
    private enum VideoPause { case system, relay, weak }
    private var videoPauses: Set<VideoPause> = []
    private var videoUsed = false         // شُغّلت الكاميرا في هذه المكالمة، فحالتها تُعاد بعد كل عودة إلى الغرفة
    private var weakRetry: Timer?
    private var weakDelay: TimeInterval = 10
    private var goodSamples = 0
    private var cameraObservers: [NSObjectProtocol] = []
    @Published private(set) var videoNotice = ""          // سبب تعذّر الفيديو أو توقفه
    private(set) var localVideoTrack: RTCVideoTrack?
    private(set) var remoteVideoTrack: RTCVideoTrack?
    private(set) var endedAt: Date?

    let role: Role
    let room: String
    let peerName: String
    let meter = VoiceMeter()

    /// المرمّزات (بتسريع العتاد عبر VideoToolbox) موجودة دائمًا، ليسري تفعيل الفيديو من الخادم على المكالمة التالية مباشرة.
    /// لا يُستعمل منها شيء في مكالمة لم يُتَح فيها الفيديو.
    private static let factory: RTCPeerConnectionFactory = {
        RTCInitializeSSL()
        return RTCPeerConnectionFactory(encoderFactory: RTCDefaultVideoEncoderFactory(), decoderFactory: RTCDefaultVideoDecoderFactory())
    }()

    private let identity: Identity
    private var socket = JSONSocket()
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

    // خوادم ICE لهذه المكالمة (في الذاكرة فقط)
    private var servers: CallServers?
    private var fetching = false
    private var serverWaiters: [() -> Void] = []
    private var expiryTimer: Timer?

    // النسخ الجديدة (v=2): عودة إلى الغرفة، وإعادة بناء المسار، وتقرير المسار
    private var peerVersion = 1
    private var token: String?
    private var rejoinAttempts = 0
    private var reconnecting = false     // عودة مجدولة إلى الغرفة: واحدة فقط في كل وقت
    private var setupRetries = 0         // محاولات العودة قبل تأسيس الاتصال
    private var rejections = 0
    private var peerAway = false         // انقطع تنسيق الطرف الآخر لحظيًا والخادم ينتظر عودته
    private var failures = 0             // محاولات لم تجد مسارًا (لا تشمل ما أُعيد بسبب انقطاع التنسيق)
    private var pendingRestart = false
    private var restarting = false
    private var restartDeadline: Timer?
    private var disconnectTimer: Timer?
    private var pathReported = false

    // الفيديو
    private var peerVideo = false
    private var videoTransceiver: RTCRtpTransceiver?
    private var videoSource: RTCVideoSource?
    private var capturer: RTCCameraVideoCapturer?
    private var usingFrontCamera = true
    private var weakSamples = 0

    init(role: Role, room: String, peerName: String, identity: Identity) {
        self.role = role
        self.room = room
        self.peerName = peerName
        self.identity = identity
        self.phase = role == .host ? .ringing : .connecting(round: 1)
        super.init()
    }

    // MARK: التحكم

    func start() {
        UIApplication.shared.isIdleTimerDisabled = true
        fetchServers() // يبدأ مع المكالمة ولا ينتظره شيء أكثر من لحظات
        connectSocket()
    }

    private func connectSocket() {
        self.socket.close()
        let socket = JSONSocket()
        self.socket = socket
        socket.onMessage = { [weak self] message in self?.handle(message) }
        socket.onClose = { [weak self, weak socket] in
            guard let self, self.socket === socket else { return }
            self.signalingClosed()
        }
        socket.connect(to: Config.roomURL(room: room, role: role.rawValue, net: NetworkKind.current, token: token))
        // شبكة عالقة: لا ننتظر مهلة النظام الطويلة (60 ثانية) والمكالمة لم تبدأ بعد
        DispatchQueue.main.asyncAfter(deadline: .now() + 8) { [weak self, weak socket] in
            guard let self, let socket, self.socket === socket, !socket.isOpen, !self.ended, !self.connectedOnce, !self.reconnecting else { return }
            self.signalingClosed()
        }
    }

    /// يعود إلى الغرفة بعد لحظات باتصال جديد (بالرمز إن وُجد)
    private func reconnect(after delay: TimeInterval) {
        guard !ended, !reconnecting else { return }
        reconnecting = true
        socket.close() // بلا onClose: لا محاولتان معًا
        DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in
            guard let self else { return }
            self.reconnecting = false
            if !self.ended { self.connectSocket() }
        }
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
        UIDevice.current.isProximityMonitoringEnabled = !isSpeakerOn && !isCameraOn
    }

    // MARK: خوادم ICE (STUN دائمًا، والترحيل ببيانات مؤقتة إن سمح الخادم)

    private func fetchServers() {
        guard !fetching, !ended else { return }
        fetching = true
        CallServers.fetch(identity: identity, room: room) { [weak self] result in
            guard let self else { return }
            self.fetching = false
            if let result {
                self.servers = result
                self.scheduleExpiry()
            }
            self.flushServerWaiters()
        }
    }

    /// ينفّذ العمل فورًا إن لم يكن هناك طلب جارٍ، وإلا عند وصول الرد أو بعد ثانية ونصف أيهما أسبق.
    /// المكالمة لا تتوقف على هذا الطلب: إن تأخر أو فشل تبدأ بالمسار المباشر (STUN).
    private func withServers(_ action: @escaping () -> Void) {
        guard fetching else { return action() }
        serverWaiters.append(action)
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in self?.flushServerWaiters() }
    }

    private func flushServerWaiters() {
        let waiters = serverWaiters
        serverWaiters = []
        waiters.forEach { $0() }
    }

    /// قبل محاولة جديدة أو إعادة بناء المسار: نطلب بيانات جديدة إن لم يكن معنا ترحيل أو قاربت صلاحيته على الانتهاء
    private func refreshServersIfNeeded() {
        if servers?.needsRefresh(within: 900) ?? true { fetchServers() }
    }

    /// المكالمة الطويلة عبر الترحيل: قبل انتهاء الصلاحية بخمس دقائق نعيد بناء المسار ببيانات جديدة
    private func scheduleExpiry() {
        expiryTimer?.invalidate()
        guard let expiresAt = servers?.expiresAt else { return }
        expiryTimer = Timer.scheduledTimer(withTimeInterval: max(60, expiresAt.timeIntervalSinceNow - 300), repeats: false) { [weak self] _ in
            guard let self, !self.ended, self.connectedOnce, self.isRelayed else { return }
            self.requestRestart()
        }
    }

    private func rtcConfiguration() -> RTCConfiguration {
        let configuration = RTCConfiguration()
        configuration.iceServers = (servers?.servers ?? Config.iceServers).map {
            RTCIceServer(urlStrings: $0.urls, username: $0.username, credential: $0.credential)
        }
        configuration.sdpSemantics = .unifiedPlan
        configuration.iceTransportPolicy = .all // المباشر أولًا، و WebRTC يختار الترحيل عند الحاجة فقط
        configuration.continualGatheringPolicy = .gatherContinually
        #if DEBUG
        // للاختبار فقط: إجبار الترحيل للتأكد من عمله. لا يوجد في نسخة المتجر.
        if UserDefaults.standard.bool(forKey: "debugForceRelay") { configuration.iceTransportPolicy = .relay }
        #endif
        return configuration
    }

    // MARK: رسائل التنسيق

    private func handle(_ message: [String: Any]) {
        guard !ended, let type = message["type"] as? String else { return }
        let round = message["round"] as? Int ?? 0

        switch type {
        case "joined":
            if let value = message["token"] as? String { token = value }
            if message["resumed"] as? Bool == true { // عدنا إلى الغرفة بعد انقطاع التنسيق والمكالمة قائمة
                rejoinAttempts = 0
                sendVideoState()
                if pendingRestart { pendingRestart = false; requestRestart() }
                resumeSetup()
                return
            }
            if role == .guest {
                prepareAudio()
                sendAccept()
            }
        case "rejected":
            if connectedOnce { return } // تعذّرت العودة إلى الغرفة: الصوت مباشر فتستمر المكالمة
            // رد المدعو قبل أن يدخل المتصل الغرفة، أو بقي للخادم اتصال قديم لم يُغلق: نعيد المحاولة قليلًا
            if rejections < 4 { rejections += 1; return reconnect(after: 1) }
            finish(tr("تعذّر الانضمام إلى المكالمة. اطلب من الطرف الآخر الاتصال مرة أخرى.", "Could not join the call. Ask them to call again."))
        case "accept":
            guard role == .host, !accepted else { return }
            accepted = true
            peerVersion = message["v"] as? Int ?? 1
            peerVideo = message["video"] as? Bool ?? false
            prepareAudio()
            if servers == nil { fetchServers() } // فشل الطلب الأول: محاولة أخيرة قبل البدء
            withServers { [weak self] in
                guard let self, self.attempt == 0 else { return }
                self.startAttempt(1)
            }
        case "mic-denied":
            finish(tr("تعذّر بدء المكالمة لأن الميكروفون غير مفعّل لدى الطرف الآخر.", "The call could not start because the microphone is not enabled on their device."))
        case "offer":
            guard role == .guest, let sdp = message["sdp"] as? String else { return }
            peerVersion = message["v"] as? Int ?? 1
            if message["restart"] as? Bool == true {
                guard round == attempt, connectedOnce else { return }
                answerRestart(sdp: sdp)
                return
            }
            guard round > attempt else { return }
            let video = message["video"] as? Bool ?? false
            if round > 1 { refreshServersIfNeeded() }
            withServers { [weak self] in
                guard let self, !self.ended, round > self.attempt else { return }
                self.answerOffer(sdp: sdp, round: round, video: video)
            }
        case "answer":
            guard role == .host, round == attempt, let sdp = message["sdp"] as? String, let pc else { return }
            pc.setRemoteDescription(RTCSessionDescription(type: .answer, sdp: sdp)) { [weak self] error in
                DispatchQueue.main.async {
                    self?.restarting = false
                    self?.remoteDescriptionApplied(on: pc, error: error)
                }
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
        case "restart":
            if role == .host, connectedOnce { restartIce() } // الطرف الآخر يطلب إعادة بناء المسار
        case "video":
            guard videoTransceiver != nil else { return }
            isRemoteVideoOn = message["on"] as? Bool ?? false
        case "peer-away":
            peerAway = true
        case "peer-back":
            peerAway = false
            sendVideoState()
            resumeSetup()
            // عاد الطرف الآخر إلى الغرفة: إن كان المسار منقطعًا نعيد بناءه الآن
            if role == .host, connectedOnce, phase == .connected, isUnstable { restartIce() }
        case "no-path":
            noPath(notify: false)
        case "end":
            finish(tr("أنهى الطرف الآخر المكالمة.", "They ended the call."))
        case "peer-left":
            finish(tr("انقطع اتصال الطرف الآخر بالشبكة.", "They lost their network connection."))
        default:
            break // peer-joined و stats لا تحتاج إجراء
        }
    }

    private func signalingClosed() {
        guard !ended else { return }
        // بعد الاتصال، الصوت لا يعتمد على الخادم فتستمر المكالمة. مع النسخ الجديدة نعود إلى الغرفة لنبقى قادرين على إعادة بناء المسار.
        if connectedOnce {
            guard peerVersion >= 2, token != nil, rejoinAttempts < 8 else { return }
            rejoinAttempts += 1
            return reconnect(after: 2)
        }
        // قبل الاتصال: انقطاع لحظي لا ينهي المكالمة. نعود إلى الغرفة ونكمل من حيث توقفنا.
        if setupRetries < 6 {
            setupRetries += 1
            return reconnect(after: setupRetries == 1 ? 0.4 : 1.5)
        }
        finish(tr("انقطع الاتصال بالخدمة قبل اكتمال إعداد المكالمة. يُرجى المحاولة مرة أخرى.", "The connection to the service was lost before the call was set up. Please try again."))
    }

    /// النسخة تدعم الفيديو دائمًا. المتصل هو من يقرر إتاحته حسب إعداد الخادم لحظة المكالمة.
    private func sendAccept() {
        socket.send(["type": "accept", "v": 2, "video": true])
    }

    /// عاد أحد الطرفين إلى الغرفة قبل تأسيس الاتصال: ما أُرسل أثناء الغياب ضاع، فنعيده.
    private func resumeSetup() {
        guard !ended, !connectedOnce else { return }
        if role == .guest {
            if attempt == 0 { sendAccept() } // المتصل يتجاهل القبول المكرر
        } else if accepted, attempt > 0 {
            let next = attempt + 1
            withServers { [weak self] in
                guard let self, self.attempt == next - 1 else { return }
                self.startAttempt(next)
            }
        }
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

        let constraints = RTCMediaConstraints(mandatoryConstraints: nil, optionalConstraints: nil)
        let created: RTCPeerConnection? = Self.factory.peerConnection(with: rtcConfiguration(), constraints: constraints, delegate: self)
        guard let connection = created else { return nil }
        if let audioTrack { connection.add(audioTrack, streamIds: ["stream0"]) }
        // مسار فيديو جاهز بلا كاميرا: تشغيل الكاميرا لاحقًا لا يحتاج إعادة تفاوض ولا يمس الصوت.
        // يُضاف فقط إن كان الفيديو مفعّلًا من الخادم والطرف الآخر يدعمه.
        if role == .host, Config.video.enabled, peerVideo {
            let options = RTCRtpTransceiverInit()
            options.direction = .sendRecv
            options.streamIds = ["stream0"]
            videoTransceiver = connection.addTransceiver(of: .video, init: options)
        }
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
        guard !ended, !connectedOnce else { return }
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

    private func answerOffer(sdp: String, round: Int, video: Bool) {
        guard let connection = newPeer(round: round) else { return socket.send(["type": "failed", "round": round]) }
        connection.setRemoteDescription(RTCSessionDescription(type: .offer, sdp: sdp)) { [weak self] error in
            DispatchQueue.main.async {
                guard let self, self.pc === connection else { return }
                self.remoteDescriptionApplied(on: connection, error: error)
                guard error == nil else { return }
                if video, let transceiver = connection.transceivers.first(where: { $0.mediaType == .video }) {
                    var failure: NSError?
                    transceiver.setDirection(.sendRecv, error: &failure)
                    if failure == nil { self.videoTransceiver = transceiver }
                }
                self.createAnswer(on: connection, round: round)
            }
        }
    }

    private func createAnswer(on connection: RTCPeerConnection, round: Int, restart: Bool = false) {
        let constraints = RTCMediaConstraints(mandatoryConstraints: nil, optionalConstraints: nil)
        connection.answer(for: constraints) { [weak self] answer, _ in
            guard let answer else {
                DispatchQueue.main.async { self?.socket.send(["type": "failed", "round": round]) }
                return
            }
            connection.setLocalDescription(answer) { error in
                DispatchQueue.main.async { self?.localDescriptionApplied(on: connection, sdp: answer, type: "answer", round: round, error: error, restart: restart) }
            }
        }
    }

    /// نرسل الوصف أولًا ثم المرشحات واحدًا واحدًا (trickle)، حتى لا يسبق مرشّحٌ الوصفَ عند الطرف الآخر
    private func localDescriptionApplied(on connection: RTCPeerConnection, sdp: RTCSessionDescription, type: String, round: Int, error: Error?, restart: Bool = false) {
        guard pc === connection, !ended else { return }
        if error != nil {
            if role == .host { attemptFailed(round) } else { socket.send(["type": "failed", "round": round]) }
            return
        }
        var message: [String: Any] = ["type": type, "round": round, "sdp": sdp.sdp, "v": 2]
        if type == "offer" { message["video"] = videoTransceiver != nil }
        if restart { message["restart"] = true }
        socket.send(message)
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
        // التنسيق منقطع عند أحدنا: ليست مشكلة مسار. عند العودة تبدأ محاولة جديدة (resumeSetup).
        guard socket.isOpen, !peerAway else { return }
        failures += 1
        guard failures < Config.maxAttempts else { return noPath(notify: true) }
        // المحاولة الثانية: إن لم تصل بيانات الترحيل في الأولى نطلبها الآن
        refreshServersIfNeeded()
        let next = attempt + 1
        withServers { [weak self] in
            guard let self, self.attempt == next - 1 else { return }
            self.startAttempt(next)
        }
    }

    private func noPath(notify: Bool) {
        guard !ended else { return }
        if notify { socket.send(["type": "no-path"]) }
        finish(tr("تعذّر الاتصال لأن شبكة أحد الطرفين تمنعه. ليبدّل أحدكما شبكته (من بيانات الجوال إلى Wi‑Fi أو العكس)، ثم أعد الاتصال.", "The call could not connect because one of the two networks blocks it. One of you should switch networks (mobile data to Wi‑Fi or the reverse), then call again."))
    }

    private func iceStateChanged(_ state: RTCIceConnectionState, on connection: RTCPeerConnection) {
        guard pc === connection, !ended else { return }
        switch state {
        case .connected, .completed:
            attemptTimer?.invalidate()
            restartDeadline?.invalidate()
            disconnectTimer?.invalidate()
            restarting = false
            connectedOnce = true
            if connectedAt == nil { connectedAt = Date() }
            isUnstable = false
            phase = .connected
            videoAvailable = videoTransceiver != nil
            remoteVideoTrack = videoTransceiver?.receiver.track as? RTCVideoTrack
            startStats()
        case .disconnected:
            guard connectedOnce else { return }
            isUnstable = true
            // تغيّر الشبكة غالبًا: إن لم يعد المسار خلال 4 ثوانٍ نعيد بناءه
            disconnectTimer?.invalidate()
            disconnectTimer = Timer.scheduledTimer(withTimeInterval: 4, repeats: false) { [weak self] _ in
                guard let self, !self.ended, self.isUnstable else { return }
                self.requestRestart()
            }
        case .failed:
            if connectedOnce {
                guard peerVersion >= 2 else { return drop() }
                isUnstable = true
                requestRestart()
                if restartDeadline?.isValid != true {
                    restartDeadline = Timer.scheduledTimer(withTimeInterval: 20, repeats: false) { [weak self] _ in self?.drop() }
                }
            } else if role == .guest {
                socket.send(["type": "failed", "round": attempt])
            } else {
                attemptFailed(attempt)
            }
        default:
            break
        }
    }

    /// انقطعت المكالمة بعد نجاحها ولم يعد المسار
    private func drop() {
        guard !ended else { return }
        socket.send(["type": "report", "event": "dropped"])
        finish(tr("انقطعت المكالمة، والسبب غالبًا تغيّر في الشبكة.", "The call was disconnected, most likely because the network changed."), notify: true)
    }

    // MARK: إعادة بناء المسار (ICE restart) بين النسخ الجديدة

    /// المتصل (host) هو من يعيد بناء المسار. المدعو يطلبه منه. إن كان التنسيق منقطعًا يُنفَّذ عند العودة إلى الغرفة.
    private func requestRestart() {
        guard connectedOnce, !ended, peerVersion >= 2 else { return }
        guard socket.isOpen else { pendingRestart = true; return }
        if role == .host { restartIce() } else { socket.send(["type": "restart"]) }
    }

    private func restartIce() {
        guard let connection = pc, !ended, !restarting else { return }
        guard socket.isOpen else { pendingRestart = true; return }
        restarting = true
        DispatchQueue.main.asyncAfter(deadline: .now() + 8) { [weak self] in self?.restarting = false } // يسمح بمحاولة تالية إن لم يصل الرد
        refreshServersIfNeeded()
        withServers { [weak self] in
            guard let self, self.pc === connection, !self.ended else { return }
            connection.setConfiguration(self.rtcConfiguration())
            self.descriptionSent = false
            self.localCandidates = []
            let round = self.attempt
            let constraints = RTCMediaConstraints(mandatoryConstraints: ["IceRestart": "true"], optionalConstraints: nil)
            connection.offer(for: constraints) { [weak self] sdp, _ in
                guard let sdp else { return }
                connection.setLocalDescription(sdp) { error in
                    DispatchQueue.main.async { self?.localDescriptionApplied(on: connection, sdp: sdp, type: "offer", round: round, error: error, restart: true) }
                }
            }
        }
    }

    private func answerRestart(sdp: String) {
        guard let connection = pc else { return }
        // مرشحات المسار الجديد تنتظر حتى يُضبط الوصف الجديد
        descriptionSent = false
        remoteDescriptionSet = false
        localCandidates = []
        refreshServersIfNeeded()
        withServers { [weak self] in
            guard let self, self.pc === connection, !self.ended else { return }
            connection.setConfiguration(self.rtcConfiguration())
            let round = self.attempt
            connection.setRemoteDescription(RTCSessionDescription(type: .offer, sdp: sdp)) { [weak self] error in
                DispatchQueue.main.async {
                    guard let self, self.pc === connection else { return }
                    self.remoteDescriptionApplied(on: connection, error: error)
                    guard error == nil else { return }
                    self.createAnswer(on: connection, round: round, restart: true)
                }
            }
        }
    }

    // MARK: الفيديو (كاميرا اختيارية أثناء المكالمة، مباشرة بين الجوالين)

    static var relayVideoText: String {
        tr("الفيديو غير متاح الآن لأن الاتصال يمر عبر خادم ترحيل. المكالمة الصوتية مستمرة.", "Video is not available right now because the call is going through a relay server. The voice call continues.")
    }

    /// كاميرا تستمر خارج التطبيق ما دامت النافذة العائمة ظاهرة (iOS 18 فأحدث لتطبيقات المكالمات).
    /// وإن أوقفها النظام نخبر الطرف الآخر ليختفي الفيديو عنده بدل صورة مجمّدة، ونعيده حين تعود.
    private func prepare(_ session: AVCaptureSession) {
        if session.isMultitaskingCameraAccessSupported { session.isMultitaskingCameraAccessEnabled = true }
        let watch = { [weak self] (name: Notification.Name, paused: Bool) in
            NotificationCenter.default.addObserver(forName: name, object: session, queue: .main) { _ in self?.cameraInterrupted(paused) }
        }
        cameraObservers = [watch(.AVCaptureSessionWasInterrupted, true), watch(.AVCaptureSessionInterruptionEnded, false)]
    }

    private func cameraInterrupted(_ paused: Bool) {
        weakSamples = 0
        setPause(.system, paused)
    }

    private func setPause(_ reason: VideoPause, _ on: Bool) {
        guard isCameraOn, !ended, videoPauses.contains(reason) != on else { return }
        let wasSending = videoPauses.isEmpty
        if on { videoPauses.insert(reason) } else { videoPauses.remove(reason) }
        videoNotice = videoPauses.contains(.relay) ? Self.relayVideoText : videoPauses.contains(.weak) ? Self.weakVideoText : ""
        guard wasSending != videoPauses.isEmpty else { return }
        videoTransceiver?.sender.track = videoPauses.isEmpty ? localVideoTrack : nil
        if videoPauses.isEmpty { applyVideoLimits() }
        sendVideoState()
    }

    /// تُرسل عند كل تغيّر، وبعد عودة أي طرف إلى الغرفة: ما أُرسل أثناء انقطاع الشبكة ضاع
    private func sendVideoState() {
        guard videoUsed else { return }
        socket.send(["type": "video", "on": isCameraOn && videoPauses.isEmpty])
    }

    private func clearPauses() {
        videoPauses = []
        weakRetry?.invalidate()
        weakRetry = nil
        weakDelay = 10
        weakSamples = 0
        goodSamples = 0
    }

    private static var weakVideoText: String {
        tr("الشبكة ضعيفة، فتوقف الفيديو مؤقتًا حفاظًا على الصوت. سيعود وحده عند تحسّنها.", "The network is weak, so video is paused to protect the audio. It will come back on its own when the network improves.")
    }

    /// زر الفيديو في شاشة اتصال النظام: يشغّل الكاميرا ولا يطفئها، ويوضّح السبب إن تعذّر
    func turnOnCamera() {
        guard !isCameraOn, !ended, phase == .connected else { return }
        guard videoAvailable else {
            videoNotice = tr("الفيديو غير متاح في هذه المكالمة. قد يحتاج الطرف الآخر إلى تحديث موجة.", "Video is not available in this call. The other person may need to update Mawja.")
            return
        }
        startCamera()
    }

    func toggleCamera() {
        if isCameraOn { stopCamera(notify: true) } else { startCamera() }
    }

    private func startCamera() {
        guard videoAvailable, !isCameraOn, !ended, phase == .connected else { return }
        if isRelayed, !Config.video.relay { videoNotice = Self.relayVideoText; return }
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized:
            beginCapture()
        case .notDetermined:
            AVCaptureDevice.requestAccess(for: .video) { [weak self] granted in
                DispatchQueue.main.async {
                    guard let self else { return }
                    if granted { self.beginCapture() } else { self.videoNotice = Self.cameraDeniedText }
                }
            }
        default:
            videoNotice = Self.cameraDeniedText
        }
    }

    private static var cameraDeniedText: String {
        tr("الكاميرا غير مفعّلة لتطبيق موجة. فعّلها من إعدادات الجوال لتشغيل الفيديو.", "The camera is not enabled for Mawja. Enable it in Settings to turn on video.")
    }

    private func beginCapture() {
        guard let transceiver = videoTransceiver, !ended, phase == .connected, !isCameraOn else { return }
        if videoSource == nil {
            let source = Self.factory.videoSource()
            videoSource = source
            capturer = RTCCameraVideoCapturer(delegate: source)
            localVideoTrack = Self.factory.videoTrack(with: source, trackId: "video0")
            if let session = capturer?.captureSession { prepare(session) }
        }
        guard startCapturer() else {
            videoNotice = tr("تعذّر تشغيل الكاميرا.", "The camera could not be started.")
            return
        }
        transceiver.sender.track = localVideoTrack
        applyVideoLimits()
        clearPauses()
        isFrontCamera = usingFrontCamera
        videoNotice = ""
        isCameraOn = true
        videoUsed = true
        sendVideoState()
        // الفيديو يُشاهَد والجوال بعيد عن الأذن: مكبّر الصوت إن كان الصوت يخرج من سماعة الأذن
        UIDevice.current.isProximityMonitoringEnabled = false
        let output = AVAudioSession.sharedInstance().currentRoute.outputs.first?.portType
        if !isSpeakerOn, output == .builtInReceiver { toggleSpeaker() }
    }

    /// يبدأ الالتقاط بأكبر دقة لا تتجاوز حد الخادم. WebRTC يخفض الدقة والمعدل تلقائيًا حسب سرعة الشبكة.
    private func startCapturer() -> Bool {
        let devices = RTCCameraVideoCapturer.captureDevices()
        let position: AVCaptureDevice.Position = usingFrontCamera ? .front : .back
        guard let capturer, let device = devices.first(where: { $0.position == position }) ?? devices.first else { return false }
        let limit = Int32(Config.video.maxHeight)
        let size = { (format: AVCaptureDevice.Format) in CMVideoFormatDescriptionGetDimensions(format.formatDescription) }
        let formats = RTCCameraVideoCapturer.supportedFormats(for: device)
        let fitting = formats.filter { size($0).height <= limit && size($0).width <= limit * 16 / 9 + 1 }
        guard let format = fitting.max(by: { size($0).width * size($0).height < size($1).width * size($1).height }) ?? formats.first else { return false }
        let deviceMax = format.videoSupportedFrameRateRanges.map(\.maxFrameRate).max() ?? 30
        capturer.startCapture(with: device, format: format, fps: Int(min(Double(Config.video.maxFps), deviceMax)))
        return true
    }

    func switchCamera() {
        guard isCameraOn, let capturer else { return }
        usingFrontCamera.toggle()
        capturer.stopCapture { [weak self] in
            DispatchQueue.main.async {
                guard let self, self.isCameraOn else { return }
                _ = self.startCapturer()
                self.isFrontCamera = self.usingFrontCamera
            }
        }
    }

    private func stopCamera(notify: Bool) {
        guard isCameraOn else { return }
        isCameraOn = false
        clearPauses()
        videoNotice = ""
        videoTransceiver?.sender.track = nil
        capturer?.stopCapture()
        if notify { sendVideoState() }
        UIDevice.current.isProximityMonitoringEnabled = !isSpeakerOn
    }

    /// سقف الفيديو من إعدادات الخادم، والصوت أولًا: أولوية أعلى لحزم الصوت، والفيديو يتنازل عن دقته ومعدله عند ضيق الشبكة
    private func applyVideoLimits() {
        if let sender = videoTransceiver?.sender {
            let parameters = sender.parameters
            parameters.degradationPreference = NSNumber(value: RTCDegradationPreference.balanced.rawValue)
            let height = Config.video.maxHeight
            let bitrate = height >= 1080 ? 2_500_000 : height >= 720 ? 1_500_000 : height >= 480 ? 800_000 : 500_000
            for encoding in parameters.encodings {
                encoding.maxBitrateBps = NSNumber(value: bitrate)
                encoding.maxFramerate = NSNumber(value: Config.video.maxFps)
            }
            sender.parameters = parameters
        }
        if let audio = pc?.senders.first(where: { $0.track?.kind == "audio" }) {
            let parameters = audio.parameters
            for encoding in parameters.encodings {
                encoding.networkPriority = .high
                encoding.bitratePriority = 4
            }
            audio.parameters = parameters
        }
    }

    /// يُستدعى مع كل قراءة للمسار (كل ثانيتين): يوقف الفيديو مؤقتًا إن تحوّل المسار إلى ترحيل غير مسموح للفيديو، أو ضاقت الشبكة
    /// عن الصوت والفيديو معًا (التنقل بالسيارة مثلًا)، ويعيده وحده. قبل ذلك يخفض WebRTC الدقة والمعدل من نفسه.
    /// السعة المقدَّرة وحدها لا تكفي: تبقى منخفضة طويلًا بعد عودة الشبكة والفيديو يصل سليمًا، فلا يتوقف إلا إن تضرر الصوت فعلًا.
    /// loss نسبة ما ضاع من صوتي عند الطرف الآخر (0 إلى 1)، وdelay زمن الذهاب والعودة بالثواني.
    private func enforceVideoPolicy(available: Double?, loss: Double, delay: Double) {
        guard isCameraOn else { return }
        setPause(.relay, isRelayed && !Config.video.relay)
        guard let available, videoPauses.isEmpty else { return }
        if available < 80_000, loss > 0.05 || delay > 0.8 {
            goodSamples = 0
            weakSamples += 1
        } else {
            weakSamples = min(weakSamples, 0) // السالب مهلة بعد العودة، فلا تُمدَّد
            goodSamples += 1
            if goodSamples >= 15 { weakDelay = 10 }
        }
        guard weakSamples >= 4 else { return }
        setPause(.weak, true)
        // بلا فيديو لا يعرف WebRTC سعة الشبكة الجديدة، فنجرّب بعد 10 ثوانٍ ثم 20 ثم كل 30
        weakRetry = Timer.scheduledTimer(withTimeInterval: weakDelay, repeats: false) { [weak self] _ in
            self?.weakSamples = -4
            self?.goodSamples = 0
            self?.setPause(.weak, false)
        }
        weakDelay = min(30, weakDelay + 10)
    }

    private func closePeer() {
        attemptTimer?.invalidate()
        attemptTimer = nil
        statsTimer?.invalidate()
        statsTimer = nil
        levelTimer?.invalidate()
        levelTimer = nil
        restartDeadline?.invalidate()
        restartDeadline = nil
        disconnectTimer?.invalidate()
        disconnectTimer = nil
        meter.set(local: 0, remote: 0)
        clearPauses()
        if isCameraOn {
            isCameraOn = false
            capturer?.stopCapture()
        }
        isRemoteVideoOn = false
        videoAvailable = false
        remoteVideoTrack = nil
        videoTransceiver = nil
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
        expiryTimer?.invalidate()
        expiryTimer = nil
        serverWaiters = []
        servers = nil // بيانات الترحيل المؤقتة لا تبقى بعد المكالمة
        audioTrack?.isEnabled = false
        audioTrack = nil
        localVideoTrack = nil
        cameraObservers.forEach(NotificationCenter.default.removeObserver)
        cameraObservers = []
        capturer = nil
        videoSource = nil
        UIDevice.current.isProximityMonitoringEnabled = false
        UIApplication.shared.isIdleTimerDisabled = false
        // مهلة قصيرة ليخرج "end" قبل إغلاق الاتصال
        let socket = self.socket
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { socket.close() }
        phase = .ended(message)
    }

    // MARK: المسار المختار فعلًا (بدون عناوين): للواجهة، ولتقرير مجمّع يُرسل للخادم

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

    /// يقرأ زوج المرشحات المختار فعلًا. توفّر الترحيل لا يعني استخدامه: الحكم لنوع المرشّح عند أحد الطرفين.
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
            let available = (pair.values["availableOutgoingBitrate"] as? NSNumber)?.doubleValue
            let heard = stats.values.first { $0.type == "remote-inbound-rtp" && $0.values["kind"] as? String == "audio" }
            let loss = (heard?.values["fractionLost"] as? NSNumber)?.doubleValue ?? 0
            let delay = (pair.values["currentRoundTripTime"] as? NSNumber)?.doubleValue ?? 0
            DispatchQueue.main.async {
                guard let self, self.pc === connection, !self.ended else { return }
                let relayed = local == "relay" || remote == "relay"
                // المكالمة تُبلَّغ مرة واحدة عند تأسيسها، ثم عند تغيّر المسار فقط. الخادم لا يعدّها مرتين.
                if !self.pathReported {
                    self.pathReported = self.socket.isOpen // التنسيق منقطع الآن: يُرسل عند العودة
                    self.socket.send(["type": "report", "event": "connected", "path": relayed ? "relay" : "direct"])
                } else if relayed != self.isRelayed {
                    self.socket.send(["type": "report", "event": "path", "path": relayed ? "relay" : "direct"])
                }
                if relayed != self.isRelayed { self.isRelayed = relayed }
                let text = relayed ? "مسار عبر الترحيل" : "مسار مباشر · \(local) ↔ \(remote)"
                if text != self.detail { self.detail = text }
                self.enforceVideoPolicy(available: available, loss: loss, delay: delay)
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

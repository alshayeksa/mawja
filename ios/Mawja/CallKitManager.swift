import AVFoundation
import CallKit
import PushKit
import WebRTC

/// ربط المكالمات بنظام iOS: شاشة المكالمات الأصلية (على شاشة القفل أيضًا)، الرنين، وسجل الهاتف.
/// CallKit هو من يفعّل جلسة الصوت، فنضع WebRTC في الوضع اليدوي ونشغّل صوته عند التفعيل.
final class CallKitManager: NSObject, CXProviderDelegate {
    var onAnswer: ((UUID) -> Void)?
    var onEnd: ((UUID) -> Void)?
    var onMute: ((Bool) -> Void)?
    var onAudioActive: ((Bool) -> Void)?

    private let provider: CXProvider
    private let controller = CXCallController()

    override init() {
        let configuration = CXProviderConfiguration()
        configuration.supportsVideo = Config.video.enabled // يفعّل زر الفيديو في شاشة اتصال النظام. المكالمة نفسها تبدأ صوتية (hasVideo = false)
        configuration.maximumCallGroups = 1
        configuration.maximumCallsPerCallGroup = 1
        configuration.supportedHandleTypes = [.generic]
        configuration.includesCallsInRecents = true
        configuration.ringtoneSound = Ringtone.saved.file // النغمة التي اختارها المستخدم (الافتراضية رنّة موجة)
        provider = CXProvider(configuration: configuration)
        super.init()
        provider.setDelegate(self, queue: nil) // الخيط الرئيسي

        let audio = RTCAudioSession.sharedInstance()
        audio.useManualAudio = true
        audio.isAudioEnabled = false
    }

    /// يغيّر نغمة المكالمات الواردة. يسري من المكالمة التالية.
    func setRingtone(_ file: String) {
        let configuration = provider.configuration
        configuration.ringtoneSound = file
        provider.configuration = configuration
    }

    func setVideo(_ enabled: Bool) {
        let configuration = provider.configuration
        guard configuration.supportsVideo != enabled else { return }
        configuration.supportsVideo = enabled
        provider.configuration = configuration
    }

    // MARK: إبلاغ النظام

    func reportIncoming(uuid: UUID, handle: String, name: String, completion: @escaping (Error?) -> Void) {
        let update = CXCallUpdate()
        update.remoteHandle = CXHandle(type: .generic, value: handle)
        update.localizedCallerName = name
        update.hasVideo = false
        update.supportsHolding = false
        update.supportsGrouping = false
        update.supportsUngrouping = false
        update.supportsDTMF = false
        provider.reportNewIncomingCall(with: uuid, update: update) { error in
            DispatchQueue.main.async { completion(error) }
        }
    }

    func startOutgoing(uuid: UUID, handle: String, name: String) {
        let action = CXStartCallAction(call: uuid, handle: CXHandle(type: .generic, value: handle))
        action.isVideo = false
        action.contactIdentifier = name // نستعيده في perform لعرض الاسم
        controller.request(CXTransaction(action: action)) { _ in }
    }

    func reportOutgoingConnecting(_ uuid: UUID) {
        provider.reportOutgoingCall(with: uuid, startedConnectingAt: nil)
    }

    func reportOutgoingConnected(_ uuid: UUID) {
        provider.reportOutgoingCall(with: uuid, connectedAt: nil)
    }

    /// إنهاء بطلب من واجهتنا. النتيجة تأتي عبر onEnd، والخطأ يعني أن النظام لا يعرف المكالمة.
    func requestEnd(_ uuid: UUID, completion: @escaping (Error?) -> Void) {
        controller.request(CXTransaction(action: CXEndCallAction(call: uuid))) { error in
            DispatchQueue.main.async { completion(error) }
        }
    }

    /// المكالمة انتهت من الطرف الآخر أو فشلت
    func reportEnded(_ uuid: UUID, reason: CXCallEndedReason) {
        provider.reportCall(with: uuid, endedAt: nil, reason: reason)
    }

    // MARK: CXProviderDelegate

    func providerDidReset(_ provider: CXProvider) {}

    func provider(_ provider: CXProvider, perform action: CXStartCallAction) {
        configureAudio()
        let update = CXCallUpdate()
        update.remoteHandle = action.handle
        update.localizedCallerName = action.contactIdentifier
        update.hasVideo = false
        provider.reportCall(with: action.callUUID, updated: update)
        action.fulfill()
    }

    func provider(_ provider: CXProvider, perform action: CXAnswerCallAction) {
        configureAudio()
        onAnswer?(action.callUUID)
        action.fulfill()
    }

    func provider(_ provider: CXProvider, perform action: CXEndCallAction) {
        onEnd?(action.callUUID)
        action.fulfill()
    }

    func provider(_ provider: CXProvider, perform action: CXSetMutedCallAction) {
        onMute?(action.isMuted)
        action.fulfill()
    }

    func provider(_ provider: CXProvider, didActivate audioSession: AVAudioSession) {
        let audio = RTCAudioSession.sharedInstance()
        audio.audioSessionDidActivate(audioSession)
        audio.isAudioEnabled = true
        onAudioActive?(true)
    }

    func provider(_ provider: CXProvider, didDeactivate audioSession: AVAudioSession) {
        let audio = RTCAudioSession.sharedInstance()
        audio.audioSessionDidDeactivate(audioSession)
        audio.isAudioEnabled = false
        onAudioActive?(false)
    }

    private func configureAudio() {
        let audio = RTCAudioSession.sharedInstance()
        let configuration = RTCAudioSessionConfiguration.webRTC()
        configuration.category = AVAudioSession.Category.playAndRecord.rawValue
        configuration.mode = AVAudioSession.Mode.voiceChat.rawValue
        configuration.categoryOptions = [.allowBluetooth]
        audio.lockForConfiguration()
        try? audio.setConfiguration(configuration)
        audio.unlockForConfiguration()
    }
}

/// إشعارات VoIP: توقظ التطبيق عند ورود اتصال حتى لو كان مغلقًا.
/// iOS يشترط عرض مكالمة عبر CallKit عند كل إشعار، وإلا يوقف تسليم الإشعارات للتطبيق.
final class PushManager: NSObject, PKPushRegistryDelegate {
    var onToken: ((String?) -> Void)?
    var onIncoming: (([AnyHashable: Any], @escaping () -> Void) -> Void)?

    private var registry: PKPushRegistry?

    func start() {
        let registry = PKPushRegistry(queue: .main)
        registry.delegate = self
        registry.desiredPushTypes = [.voIP]
        self.registry = registry
    }

    func pushRegistry(_ registry: PKPushRegistry, didUpdate pushCredentials: PKPushCredentials, for type: PKPushType) {
        guard type == .voIP else { return }
        onToken?(pushCredentials.token.map { String(format: "%02x", $0) }.joined())
    }

    func pushRegistry(_ registry: PKPushRegistry, didInvalidatePushTokenFor type: PKPushType) {
        guard type == .voIP else { return }
        onToken?(nil)
    }

    func pushRegistry(_ registry: PKPushRegistry, didReceiveIncomingPushWith payload: PKPushPayload,
                      for type: PKPushType, completion: @escaping () -> Void) {
        guard type == .voIP, let onIncoming else { completion(); return }
        onIncoming(payload.dictionaryPayload, completion)
    }
}

import AVFoundation
import CallKit
import Combine
import Foundation
import UIKit
import UserNotifications

/// دعوة واردة معروضة في شاشة مكالمات النظام، تنتظر القبول أو الرفض
struct IncomingInvite: Identifiable, Equatable {
    let uuid: UUID
    let from: String
    let name: String
    let room: String
    var id: String { room }
}

/// رابط شخصي فُتح في التطبيق وينتظر تأكيد الإضافة
struct PendingContact: Identifiable, Equatable {
    let id: String
    let name: String
}

/// حالة التطبيق: الهوية، جهات الاتصال، سجل المكالمات، قناة الدعوات مع الخادم، والمكالمة الحالية.
/// المكالمات تمر عبر CallKit: الواردة تصل بإشعار VoIP وتظهر بشاشة النظام حتى والتطبيق مغلق.
@MainActor
final class AppModel: ObservableObject {
    enum ChannelState { case connecting, online, offline }

    /// نسخة واحدة تُنشأ عند تشغيل التطبيق (حتى في الخلفية) لتستقبل إشعارات المكالمات
    static let shared = AppModel()

    @Published private(set) var channelState: ChannelState = .connecting
    @Published var contacts: [Contact] = LocalStore.loadContacts() {
        didSet {
            LocalStore.save(contacts)
            WidgetBridge.sync(contacts: contacts, language: language)
            // جهة اتصال جديدة: نطلب مفتاح تشفيرها للمحادثات
            let added = contacts.map(\.id).filter { id in !oldValue.contains { $0.id == id } }
            if !added.isEmpty { chat.requestKeys(added) }
        }
    }
    /// المحادثات النصية المشفّرة
    let chat = ChatCenter()
    /// محادثة طُلب فتحها بالضغط على إشعارها
    @Published var chatToOpen: String?
    /// إظهار نص الرسالة في الإشعار (يقرؤه امتداد الإشعارات)
    @Published var chatPreview: Bool = UserDefaults.standard.object(forKey: "chat.preview") as? Bool ?? true {
        didSet {
            UserDefaults.standard.set(chatPreview, forKey: "chat.preview")
            WidgetBridge.sync(contacts: contacts, language: language)
        }
    }
    @Published private(set) var calls: [CallRecord] = LocalStore.loadCalls() { didSet { LocalStore.save(calls) } }
    @Published private(set) var blocked: [BlockedContact] = LocalStore.loadBlocked() { didSet { LocalStore.save(blocked) } }
    @Published var displayName: String = UserDefaults.standard.string(forKey: "displayName") ?? "" {
        didSet { UserDefaults.standard.set(displayName, forKey: "displayName") }
    }
    @Published var language: Lang = Lang.saved ?? Lang.deviceDefault {
        didSet {
            Lang.current = language
            UserDefaults.standard.set(language.rawValue, forKey: Lang.storageKey)
            WidgetBridge.sync(contacts: contacts, language: language)
        }
    }
    /// نغمة رنين المكالمات الواردة
    @Published var ringtone: Ringtone = Ringtone.saved {
        didSet {
            UserDefaults.standard.set(ringtone.rawValue, forKey: Ringtone.storageKey)
            callKit.setRingtone(ringtone.file)
        }
    }
    /// نافذة «الجديد» لم تُعرض بعد لهذا التحديث
    @Published private(set) var whatsNewPending = false
    /// يُزاد مع كل تحديث فيه ما يستحق أن يعرفه المستخدم (ومعه نص WhatsNewView)
    private static let whatsNewVersion = 1
    @Published private(set) var incoming: IncomingInvite?
    @Published private(set) var call: CallSession?
    @Published var notice: String?              // رسالة قصيرة للمستخدم (فشل دعوة، رفض...)
    @Published var pendingContact: PendingContact?
    @Published private(set) var requiredUpdate: URL? // تحديث إلزامي: يغطي التطبيق حتى يُحدَّث
    @Published private(set) var servicePaused = false // أوقف صاحب التطبيق الخدمة من صفحة التحكم
    /// «متاح للحديث»: وقت انتهاء حالتي (nil = مطفأ). يُحفظ ليبقى ظاهرًا بعد إعادة فتح التطبيق.
    @Published private(set) var availableUntil: Date? = AppModel.savedAvailableUntil() {
        didSet { UserDefaults.standard.set(availableUntil?.timeIntervalSince1970 ?? 0, forKey: "availableUntil") }
    }
    /// المتاحون الآن من جهات اتصالي: المعرّف ووقت انتهاء حالته
    @Published private(set) var availableFriends: [String: Date] = [:]
    /// نافذة جهات الاتصال مفتوحة: نسأل عن الجميع، لا عن المفضّلين فقط
    var watchingAllContacts = false { didSet { if watchingAllContacts { refreshPresence() } } }

    private(set) var identity = Identity.loadOrCreate()
    var personalLink: String { Config.personalLink(id: identity.id, name: displayName) }
    /// الاسم مطلوب عند إرسال دعوة أو إضافة صديق (لا عند فتح التطبيق)، وأقله ثلاثة أحرف
    var needsName: Bool { !Self.isValidName(displayName) }
    static func isValidName(_ name: String) -> Bool { Config.cleanName(name).count >= 3 }

    private let callKit = CallKitManager()
    private var wantsCamera = false
    private let push = PushManager()
    private let ringer = Ringer()

    private var channel: JSONSocket?
    private var pendingMessages: [[String: Any]] = []   // تنتظر اتصال القناة (مثل رفض مكالمة أيقظت التطبيق)
    private var pushToken: String?
    private var alertToken: String?   // رمز الإشعارات العادية، لإشعار رسائل المحادثة
    private var isActive = false
    private var statusPolling = false

    /// اتصال طلبه المستخدم: مهلة التراجع، ثم الدعوة، ثم المكالمة. شاشة الاتصال تظهر منذ الضغطة.
    @Published private(set) var outgoing: (to: String, name: String, uuid: UUID)?
    private var inviteTimer: Task<Void, Never>?
    private var inviteSent = false        // انتهت المهلة وأُرسلت الدعوة
    private static let undoSeconds: UInt64 = 2 // الإنهاء خلالها لا يصل الطرف الآخر منه شيء
    /// شاشة الاتصال أو المكالمة ظاهرة
    var isCalling: Bool { call != nil || outgoing != nil }
    private var outgoingRoom: String?
    private var callUUID: UUID?
    private var currentPeer: (id: String, name: String, startedAt: Date)?
    private var callObserver: AnyCancellable?
    private var chatObserver: AnyCancellable?
    private var endReported = false       // أُبلغ النظام بانتهاء المكالمة
    private var connectedReported = false
    private var audioActive = false
    private var ringTimeout: Task<Void, Never>?
    private var widgetCall: Task<Void, Never>?   // اتصال طلبه الودجت وينتظر جاهزية القناة
    private var presenceLoop: Task<Void, Never>? // يسأل عن المتاحين كل 15 ثانية والتطبيق في الواجهة
    private var availableExpiry: Task<Void, Never>?
    private var availableReply: Task<Void, Never>? // مهلة انتظار رد الخادم على «متاح للحديث»
    private var presenceQueue: [[String]] = []     // دفعات تنتظر دورها في السؤال عن المتاحين
    private var presencePending: [String]?         // الدفعة التي ننتظر ردها (الرد لا يذكر المعرّفات المسؤول عنها)
    private var presenceTimeout: Task<Void, Never>?
    private static let presenceChunk = 40          // حد الخادم لسؤال واحد

    private static let ringSeconds: UInt64 = 45

    private init() {
        Lang.current = language
        callKit.onAnswer = { [weak self] uuid in self?.answer(uuid) }
        callKit.onEnd = { [weak self] uuid in self?.endedByCallKit(uuid) }
        callKit.onMute = { [weak self] muted in self?.call?.setMuted(muted) }
        callKit.onAudioActive = { [weak self] active in self?.audioChanged(active) }
        push.onToken = { [weak self] token in
            self?.pushToken = token
            self?.sendPushToken()
        }
        push.onIncoming = { [weak self] payload, completion in
            guard let self else { completion(); return }
            self.incomingPush(payload, completion: completion)
        }
        push.start()
        NetworkKind.warmUp()
        // المحادثات ترسل عبر قناة المستخدم نفسها. تغيّرها يحدّث الواجهات التي تراقب AppModel (شارة غير المقروء).
        chat.myID = { [weak self] in self?.identity.id ?? "" }
        chat.transmit = { [weak self] message in
            guard let self, self.channelState == .online, let channel = self.channel else { return false }
            channel.send(message)
            return true
        }
        chatObserver = chat.objectWillChange.sink { [weak self] _ in self?.objectWillChange.send() }
        ChatCrypto.publishOwner(identity.id)
        WidgetBridge.sync(contacts: contacts, language: language)
        scheduleAvailableExpiry()
        prepareWhatsNew()
    }

    /// تظهر مرة واحدة لمن حدّث التطبيق. من ثبّته لأول مرة لا يحتاجها.
    private func prepareWhatsNew() {
        let defaults = UserDefaults.standard
        guard defaults.integer(forKey: "whatsNew") < Self.whatsNewVersion else { return }
        let updated = !contacts.isEmpty || !calls.isEmpty || !displayName.isEmpty
            || ["whatsNew", "iceServers", "videoSettings"].contains { defaults.object(forKey: $0) != nil }
        if updated { whatsNewPending = true } else { whatsNewShown() }
    }

    func whatsNewShown() {
        whatsNewPending = false
        UserDefaults.standard.set(Self.whatsNewVersion, forKey: "whatsNew")
    }

    func toggleLanguage() {
        language = language.other
    }

    // MARK: قناة المستخدم

    /// القناة مطلوبة والتطبيق في الواجهة، وأثناء أي مكالمة أو رنين (حتى في الخلفية)
    private var needsChannel: Bool {
        isActive || incoming != nil || call != nil || outgoing != nil
    }

    /// زر الفيديو في شاشة اتصال النظام يفتح التطبيق بنيّة مكالمة فيديو. الكاميرا تعمل بعد ظهور التطبيق فقط.
    /// والنيّة نفسها تصل من سجل الهاتف، فلا نفعل شيئًا بلا مكالمة جارية.
    func openedForVideo() {
        guard call != nil else { return }
        if isActive { call?.turnOnCamera() } else { wantsCamera = true }
    }

    func activate() {
        isActive = true
        if wantsCamera {
            wantsCamera = false
            call?.turnOnCamera()
        }
        checkStatus()
        requestMicrophoneIfUndetermined()
        updateChannel()
        startPresenceLoop()
        prepareNotifications(prompt: false)
        // الرسائل تصل الآن عبر القناة، فلا حاجة لإشعاراتها المعروضة
        UNUserNotificationCenter.current().removeAllDeliveredNotifications()
        UNUserNotificationCenter.current().setBadgeCount(chat.totalUnread)
    }

    func deactivate() {
        UNUserNotificationCenter.current().setBadgeCount(chat.totalUnread)
        isActive = false
        presenceLoop?.cancel()
        presenceLoop = nil
        updateChannel()
    }

    private func updateChannel() {
        if needsChannel {
            if channel == nil { connectChannel() }
        } else {
            channel?.close()
            channel = nil
            channelState = .offline
        }
    }

    private func connectChannel() {
        guard !servicePaused else { channelState = .offline; return }
        channelState = .connecting
        let socket = JSONSocket()
        channel = socket
        socket.onOpen = { [weak self, weak socket] in
            guard let self else { return }
            // الخادم قد يرفض النسخ الأقدم من المطلوب، فنعرّفه برقم بنائنا ونظامنا
            let build = Int(Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "") ?? 0
            socket?.send(["type": "register", "key": self.identity.key, "build": build, "platform": "ios"])
        }
        socket.onMessage = { [weak self] message in self?.handleChannel(message) }
        socket.onClose = { [weak self, weak socket] in
            guard let self, self.channel === socket else { return }
            self.channel = nil
            self.channelState = .offline
            guard self.needsChannel else { return }
            self.checkStatus() // قد يكون الانقطاع بسبب إيقاف الخدمة
            Task { @MainActor [weak self] in
                try? await Task.sleep(nanoseconds: 3_000_000_000) // إعادة الاتصال بعد 3 ثوانٍ
                guard let self, self.needsChannel, self.channel == nil else { return }
                self.connectChannel()
            }
        }
        socket.connect(to: Config.userChannelURL(id: identity.id))
    }

    /// يرسل الآن إن كانت القناة جاهزة، وإلا عند جاهزيتها
    private func send(_ message: [String: Any]) {
        if channelState == .online, let channel {
            channel.send(message)
        } else {
            pendingMessages.append(message)
            if pendingMessages.count > 8 { pendingMessages.removeFirst() }
            updateChannel()
        }
    }

    private func sendPushToken() {
        guard channelState == .online, let channel else { return }
        #if DEBUG
        let sandbox = true
        #else
        let sandbox = false
        #endif
        channel.send(["type": "push-token", "token": pushToken ?? "", "sandbox": sandbox])
    }

    /// رمز الإشعارات العادية من النظام
    func setAlertToken(_ token: String) {
        alertToken = token
        sendAlertToken()
    }

    private func sendAlertToken() {
        guard channelState == .online, let channel, let alertToken else { return }
        #if DEBUG
        let sandbox = true
        #else
        let sandbox = false
        #endif
        channel.send(["type": "alert-token", "token": alertToken, "sandbox": sandbox])
    }

    /// إشعارات رسائل المحادثة. بلا prompt: إذن «هادئ» لا يسأل المستخدم، فتصل الإشعارات إلى مركز الإشعارات.
    /// مع prompt (عند فتح أول محادثة): يسأل النظام المستخدم ليسمح بالتنبيه والصوت.
    func prepareNotifications(prompt: Bool) {
        let options: UNAuthorizationOptions = prompt ? [.alert, .sound, .badge] : [.alert, .sound, .badge, .provisional]
        UNUserNotificationCenter.current().requestAuthorization(options: options) { granted, _ in
            guard granted else { return }
            DispatchQueue.main.async { UIApplication.shared.registerForRemoteNotifications() }
        }
    }

    private func handleChannel(_ message: [String: Any]) {
        guard let type = message["type"] as? String else { return }
        if chat.handle(message) { return } // رسائل المحادثات
        switch type {
        case "registered":
            channelState = .online
            sendPushToken()
            sendAlertToken()
            sendBlockedList()
            presencePending = nil // اتصال جديد: لا رد منتظر من الاتصال السابق
            presenceQueue = []
            refreshPresence()
            chat.channelRegistered(contactIDs: contacts.map(\.id))
            let queued = pendingMessages
            pendingMessages = []
            queued.forEach { channel?.send($0) }
        case "rejected" where message["reason"] as? String == "update-required":
            // الخادم رفض هذه النسخة لأنها أقدم من المطلوب: نعرض شاشة التحديث ولا نعيد المحاولة
            isActive = false
            if requiredUpdate == nil { requiredUpdate = Config.updateURL }
            checkStatus() // يجلب رابط المتجر الصحيح
        case "rejected" where message["reason"] as? String == "banned":
            // أوقف صاحب التطبيق هذا الحساب بعد بلاغات
            isActive = false
            notice = tr("أُوقف هذا الحساب لمخالفته شروط الاستخدام. للاستفسار راسل الدعم من صفحة «عن التطبيق».",
                        "This account has been suspended for violating the terms of use. To ask about it, contact support from the About page.")
        case "rejected", "replaced":
            // هوية مستخدمة من جهاز آخر: لا نعيد المحاولة تلقائيًا
            isActive = false
            notice = type == "replaced" ? tr("تم فتح حسابك على جهاز آخر، فتوقّف استقبال المكالمات على هذا الجهاز.", "Your account was opened on another device, so this device has stopped receiving calls.")
                : tr("تعذّر تسجيل هذا الجهاز في الخدمة. يُرجى المحاولة لاحقًا.", "This device could not be registered with the service. Please try again later.")
        case "invite":
            // دعوة عبر القناة (عندما لا يتوفر إشعار): تُعرض بشاشة النظام مثل الإشعار
            guard let from = message["from"] as? String, let room = message["room"] as? String,
                  Config.isValidID(from), Config.isValidID(room), !isBlocked(from) else { return }
            if isBusy {
                send(["type": "decline", "to": from, "room": room, "reason": "busy"])
            } else {
                presentIncoming(from: from, sentName: message["name"] as? String, room: room, completion: nil)
            }
        case "hello":
            // من أضافك عبر رابطك يُحفظ عندك تلقائيًا (إضافة متبادلة)
            guard let from = message["from"] as? String, Config.isValidID(from), from != identity.id, !isBlocked(from),
                  !contacts.contains(where: { $0.id == from }) else { return }
            let name = Config.cleanName(message["name"] as? String ?? "")
            let contact = Contact(id: from, name: name.isEmpty ? tr("صديق جديد", "New friend") : name, viaLink: true)
            contacts.append(contact)
            notice = tr("أضافك \(contact.name) عبر رابط دعوتك، وأُضيف إلى جهات اتصالك.", "\(contact.name) added you through your invite link and is now in your contacts.")
        case "cancelled":
            if let invite = incoming, invite.room == message["room"] as? String {
                callKit.reportEnded(invite.uuid, reason: .remoteEnded)
                missed(invite)
            }
        case "account-deleted":
            finishDeletingData()
        case "available":
            // رد الخادم: وقت انتهاء حالتي بالميلي ثانية، أو 0 إذا أُطفئت
            availableReply?.cancel()
            let until = (message["until"] as? NSNumber)?.doubleValue ?? 0
            availableUntil = until > 0 ? Date(timeIntervalSince1970: until / 1000) : nil
            scheduleAvailableExpiry()
        case "presence":
            // الرد يذكر المتاحين فقط: من سألنا عنه في هذه الدفعة ولم يُذكر فهو غير متاح
            presenceTimeout?.cancel()
            var friends = availableFriends
            for id in presencePending ?? [] { friends[id] = nil }
            for entry in message["available"] as? [[String: Any]] ?? [] {
                guard let id = entry["id"] as? String, let until = (entry["until"] as? NSNumber)?.doubleValue else { continue }
                friends[id] = Date(timeIntervalSince1970: until / 1000)
            }
            presencePending = nil
            if friends != availableFriends { availableFriends = friends }
            sendNextPresence()
        case "invite-sent":
            guard let room = message["room"] as? String, let to = message["to"] as? String else { return }
            guard let outgoing, inviteSent, call == nil, outgoing.to == to else {
                // أنهى المستخدم الاتصال قبل وصول الرد: نلغي الرنين عند الطرف الآخر
                send(["type": "cancel", "to": to, "room": room])
                return
            }
            outgoingRoom = room
            callUUID = outgoing.uuid
            startCall(role: .host, room: room, peerID: outgoing.to, peerName: outgoing.name)
            startRingTimeout(for: outgoing.uuid)
        case "invite-failed":
            guard let failed = outgoing, inviteSent, call == nil else { return }
            outgoing = nil
            inviteSent = false
            callKit.reportEnded(failed.uuid, reason: .failed)
            let reasons = [
                "offline": tr("الطرف الآخر غير متاح حاليًا. يُرجى المحاولة لاحقًا.", "They are not available right now. Please try again later."),
                "not-found": tr("هذا الحساب لم يعد موجودًا. اطلب من صديقك رابط دعوة جديدًا.", "This account no longer exists. Ask your friend for a new invite link."),
                "rate-limited": tr("محاولات اتصال كثيرة خلال وقت قصير. يُرجى الانتظار قليلًا ثم المحاولة.", "Too many call attempts in a short time. Please wait a moment and try again."),
            ]
            let text = reasons[message["reason"] as? String ?? ""] ?? tr("تعذّر إجراء المكالمة. يُرجى المحاولة مرة أخرى.", "The call could not be placed. Please try again.")
            updateChannel()
            // بعد اكتمال إغلاق شاشة الاتصال، وإلا قد لا يعرض النظام الرسالة
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.7) { [weak self] in self?.notice = text }
        case "declined":
            guard let room = message["room"] as? String, room == outgoingRoom, let uuid = callUUID else { return }
            let reason = message["reason"] as? String
            callKit.reportEnded(uuid, reason: .remoteEnded)
            endReported = true
            outgoingRoom = nil // رُفضت، فلا نرسل إلغاء
            teardown()
            notice = reason == "busy" ? tr("الطرف الآخر في مكالمة أخرى حاليًا.", "They are on another call right now.")
                : reason == "mic" ? tr("تعذّر بدء المكالمة لأن الميكروفون غير مفعّل لدى الطرف الآخر.", "The call could not start because the microphone is not enabled on their device.")
                : tr("لم يقبل الطرف الآخر المكالمة.", "They did not accept the call.")
        default:
            break
        }
    }

    // MARK: المكالمات الواردة

    private var isBusy: Bool { call != nil || incoming != nil || outgoing != nil }

    /// إشعار VoIP: يجب عرض مكالمة عبر CallKit في كل مرة قبل استدعاء completion
    private func incomingPush(_ payload: [AnyHashable: Any], completion: @escaping () -> Void) {
        guard let from = payload["from"] as? String, let room = payload["room"] as? String,
              Config.isValidID(from), Config.isValidID(room), !isBusy, !isBlocked(from) else {
            // حمولة غير صالحة، خط مشغول، أو متصل محظور لم تصل قائمته للخادم بعد:
            // نعرض مكالمة وننهيها فورًا كما يشترط النظام
            let uuid = UUID()
            callKit.reportIncoming(uuid: uuid, handle: "mawja", name: AppText.appName) { [weak self] _ in
                self?.callKit.reportEnded(uuid, reason: .unanswered)
                completion()
            }
            if let from = payload["from"] as? String, let room = payload["room"] as? String, Config.isValidID(from), Config.isValidID(room) {
                send(["type": "decline", "to": from, "room": room, "reason": "busy"])
            }
            return
        }
        presentIncoming(from: from, sentName: payload["name"] as? String, room: room, completion: completion)
    }

    private func presentIncoming(from: String, sentName: String?, room: String, completion: (() -> Void)?) {
        let invite = IncomingInvite(uuid: UUID(), from: from, name: resolvedName(for: from, sent: sentName), room: room)
        incoming = invite
        updateChannel() // لاستقبال الإلغاء وإرسال الرفض
        callKit.reportIncoming(uuid: invite.uuid, handle: from, name: invite.name) { [weak self] error in
            completion?()
            guard let self, error != nil, self.incoming == invite else { return }
            // النظام رفض عرض المكالمة (مثل وضع عدم الإزعاج)
            self.send(["type": "decline", "to": from, "room": room, "reason": "busy"])
            self.missed(invite)
        }
        startRingTimeout(for: invite.uuid)
    }

    /// الاسم المحفوظ عندنا أوثق من الاسم الذي يرسله المتصل
    private func resolvedName(for id: String, sent: String?) -> String {
        if let saved = contacts.first(where: { $0.id == id })?.name { return saved }
        let name = Config.cleanName(sent ?? "")
        return name.isEmpty ? tr("متصل غير محفوظ", "Unknown caller") : name
    }

    private func missed(_ invite: IncomingInvite) {
        guard incoming == invite else { return }
        incoming = nil
        ringTimeout?.cancel()
        log(CallRecord(contactID: invite.from, name: invite.name, date: Date(), outgoing: false, answered: false, duration: 0))
        updateChannel()
    }

    /// قبول من شاشة النظام
    private func answer(_ uuid: UUID) {
        guard let invite = incoming, invite.uuid == uuid else { return }
        guard AVAudioSession.sharedInstance().recordPermission == .granted else {
            send(["type": "decline", "to": invite.from, "room": invite.room, "reason": "mic"])
            callKit.reportEnded(uuid, reason: .failed)
            missed(invite)
            notice = Self.micDeniedText
            return
        }
        incoming = nil
        ringTimeout?.cancel()
        // من يتصل بك يُحفظ تلقائيًا لتتمكن من معاودة الاتصال به
        if !contacts.contains(where: { $0.id == invite.from }) {
            contacts.append(Contact(id: invite.from, name: invite.name))
        }
        callUUID = uuid
        startCall(role: .guest, room: invite.room, peerID: invite.from, peerName: invite.name)
    }

    // MARK: المكالمات الصادرة

    func call(_ contact: Contact) {
        guard !isBusy, !servicePaused else { return }
        guard !isBlocked(contact.id) else {
            notice = tr("هذا الشخص محظور. ألغِ الحظر من «الإعدادات» ← «المحظورون» لتتمكن من الاتصال به.",
                        "This person is blocked. Unblock them from Settings > Blocked to call them.")
            return
        }
        guard channelState == .online else { notice = tr("لا يوجد اتصال بالخدمة حاليًا. تحقق من اتصالك بالإنترنت ثم حاول مرة أخرى.", "Not connected to the service right now. Check your internet connection and try again."); return }
        requestMicrophone { [weak self] granted in
            guard let self, !self.isBusy else { return }
            guard granted else { self.notice = Self.micDeniedText; return }
            let uuid = UUID()
            self.outgoing = (contact.id, contact.name, uuid)
            self.callKit.startOutgoing(uuid: uuid, handle: contact.id, name: contact.name)
            // مهلة للتراجع عن ضغطة بالخطأ: الدعوة لا تخرج من الجوال قبل انتهائها
            self.inviteSent = false
            self.inviteTimer?.cancel()
            self.inviteTimer = Task { @MainActor [weak self] in
                try? await Task.sleep(nanoseconds: Self.undoSeconds * 1_000_000_000)
                guard let self, !Task.isCancelled, self.outgoing?.uuid == uuid else { return }
                self.inviteSent = true
                self.send(["type": "invite", "to": contact.id, "name": Config.cleanName(self.displayName)])
            }
        }
    }

    /// رابط فُتح به التطبيق: طلب اتصال من ودجت الشاشة الرئيسية، أو رابط شخصي للإضافة
    func open(_ url: URL) {
        if url.scheme == "mawja", url.host == "call" {
            callFromWidget(url)
        } else {
            openLink(url.absoluteString)
        }
    }

    /// ضغطة على الودجت: يتصل بجهة الاتصال مباشرة. الرمز يثبت أن الرابط من ودجت هذا الجوال، والاتصال لجهة محفوظة فقط.
    private func callFromWidget(_ url: URL) {
        let key = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == "k" }?.value
        guard key == WidgetBridge.token, requiredUpdate == nil,
              let contact = contacts.first(where: { $0.id == url.lastPathComponent }) else { return }
        widgetCall?.cancel()
        if channelState == .online { call(contact); return }
        // التطبيق فُتح للتو: ننتظر اتصال القناة حتى 10 ثوانٍ، ثم نحاول فتظهر رسالة انقطاع الاتصال إن لم تتصل
        widgetCall = Task { @MainActor [weak self] in
            for _ in 0..<40 {
                try? await Task.sleep(nanoseconds: 250_000_000)
                guard let self, !Task.isCancelled else { return }
                if self.channelState == .online { break }
            }
            guard let self, !Task.isCancelled else { return }
            self.call(contact)
        }
    }

    /// اتصال من سجل المكالمات، حتى لو حُذفت جهة الاتصال
    func call(_ record: CallRecord) {
        call(contacts.first { $0.id == record.contactID } ?? Contact(id: record.contactID, name: record.name))
    }

    // MARK: سير المكالمة

    private func startCall(role: CallSession.Role, room: String, peerID: String, peerName: String) {
        let session = CallSession(role: role, room: room, peerName: peerName, identity: identity)
        call = session
        currentPeer = (peerID, peerName, Date())
        endReported = false
        connectedReported = false
        // تغيّر حالة المكالمة يحدّث الواجهات ويُبلَّغ به النظام
        callObserver = session.objectWillChange.sink { [weak self] _ in
            self?.objectWillChange.send()
            Task { @MainActor [weak self] in self?.callChanged() } // بعد أن تتغير الحالة فعلًا
        }
        if role == .host {
            if let uuid = callUUID { callKit.reportOutgoingConnecting(uuid) }
            if audioActive { ringer.startRingback() } // نغمة الانتظار إلى أن يرد الطرف الآخر
        }
        session.start()
    }

    private func callChanged() {
        guard let session = call, let uuid = callUUID else { return }
        if session.phase != .ringing { ringer.stop() }
        if session.phase == .connected, !connectedReported {
            connectedReported = true
            ringTimeout?.cancel()
            if session.role == .host { callKit.reportOutgoingConnected(uuid) }
        }
        if case .ended = session.phase {
            if !endReported {
                endReported = true
                callKit.reportEnded(uuid, reason: session.connectedAt != nil ? .remoteEnded : .failed)
            }
            // في الخلفية لا توجد شاشة تعرض سبب الانتهاء، فننظف مباشرة
            if !isActive { teardown() }
        }
    }

    private func audioChanged(_ active: Bool) {
        audioActive = active
        if active, let session = call, session.role == .host, session.phase == .ringing { ringer.startRingback() }
        if !active { ringer.stop() }
    }

    /// لا رد خلال 45 ثانية: ينتهي الرنين عند الطرفين
    private func startRingTimeout(for uuid: UUID) {
        ringTimeout?.cancel()
        ringTimeout = Task { @MainActor [weak self] in
            try? await Task.sleep(nanoseconds: Self.ringSeconds * 1_000_000_000)
            guard let self, !Task.isCancelled else { return }
            if let invite = self.incoming, invite.uuid == uuid {
                self.callKit.reportEnded(uuid, reason: .unanswered)
                self.missed(invite)
            } else if self.callUUID == uuid, self.call?.phase == .ringing {
                self.callKit.reportEnded(uuid, reason: .unanswered)
                self.endReported = true
                self.teardown()
                self.notice = tr("لم يرد الطرف الآخر على المكالمة.", "They did not answer the call.")
            }
        }
    }

    /// زر الإنهاء أو الإغلاق في واجهتنا. الإنهاء يمر عبر النظام ليبقى متوافقًا مع شاشته.
    func hangUp() {
        guard let uuid = callUUID ?? outgoing?.uuid, !endReported else { teardown(); return }
        callKit.requestEnd(uuid) { [weak self] error in
            if error != nil { self?.teardown() } // النظام لا يعرف المكالمة، فننظف مباشرة
        }
    }

    /// إنهاء أو رفض من شاشة النظام (أو بطلب hangUp)
    private func endedByCallKit(_ uuid: UUID) {
        if let invite = incoming, invite.uuid == uuid {
            send(["type": "decline", "to": invite.from, "room": invite.room])
            incoming = nil
            ringTimeout?.cancel()
            updateChannel()
        } else if uuid == callUUID || uuid == outgoing?.uuid {
            endReported = true
            teardown()
        }
    }

    private func teardown() {
        ringTimeout?.cancel()
        inviteTimer?.cancel()
        inviteSent = false
        ringer.stop()
        callObserver = nil
        if let session = call {
            if session.phase == .ringing, let outgoing, let room = outgoingRoom {
                send(["type": "cancel", "to": outgoing.to, "room": room])
            }
            session.hangUp()
            if let peer = currentPeer {
                let duration = session.connectedAt.map { Int((session.endedAt ?? Date()).timeIntervalSince($0)) } ?? 0
                log(CallRecord(contactID: peer.id, name: peer.name, date: peer.startedAt, outgoing: session.role == .host,
                               answered: session.connectedAt != nil, duration: max(0, duration)))
            }
        }
        call = nil
        currentPeer = nil
        outgoing = nil
        outgoingRoom = nil
        callUUID = nil
        endReported = false
        connectedReported = false
        updateChannel()
    }

    // MARK: سجل المكالمات

    private func log(_ record: CallRecord) {
        calls.insert(record, at: 0)
        if calls.count > LocalStore.maxRecords { calls.removeLast(calls.count - LocalStore.maxRecords) }
    }

    func lastCall(with contactID: String) -> CallRecord? {
        calls.first { $0.contactID == contactID }
    }

    func clearCalls() { calls = [] }

    // MARK: جهات الاتصال

    /// يفتح بطاقة الإضافة لرابط شخصي. يعيد false إذا كان النص غير صالح.
    @discardableResult
    func openLink(_ text: String) -> Bool {
        guard let parsed = Config.parseLink(text), parsed.id != identity.id else { return false }
        pendingContact = PendingContact(id: parsed.id, name: parsed.name)
        return true
    }

    /// يحفظ جهة الاتصال، ويعرّف صاحب الرابط بنا ليحفظنا عنده (إضافة متبادلة)
    func confirmAdd(_ pending: PendingContact, name: String) {
        let clean = Config.cleanName(name)
        let finalName = clean.isEmpty ? tr("جهة اتصال", "Contact") : clean
        if let index = contacts.firstIndex(where: { $0.id == pending.id }) {
            contacts[index].name = finalName
            contacts[index].viaLink = nil
        } else {
            contacts.append(Contact(id: pending.id, name: finalName))
        }
        send(["type": "hello", "to": pending.id, "name": Config.cleanName(displayName)])
        pendingContact = nil
    }

    /// تعديل اسم جهة اتصال محفوظة
    func rename(_ contact: Contact, to name: String) {
        let clean = Config.cleanName(name)
        guard !clean.isEmpty, let index = contacts.firstIndex(where: { $0.id == contact.id }) else { return }
        contacts[index].name = clean
    }

    // MARK: متاح للحديث

    var isAvailable: Bool { (availableUntil ?? .distantPast) > Date() }

    func isAvailable(_ contact: Contact) -> Bool { (availableFriends[contact.id] ?? .distantPast) > Date() }

    private nonisolated static func savedAvailableUntil() -> Date? {
        let saved = UserDefaults.standard.double(forKey: "availableUntil")
        let date = Date(timeIntervalSince1970: saved)
        return saved > 0 && date > Date() ? date : nil
    }

    /// يشغّل «متاح للحديث» نصف ساعة أو يطفئه. الحالة تتغير عند رد الخادم.
    func toggleAvailable() {
        guard channelState == .online, let channel else {
            notice = tr("لا يوجد اتصال بالخدمة حاليًا. تحقق من اتصالك بالإنترنت ثم حاول مرة أخرى.", "Not connected to the service right now. Check your internet connection and try again.")
            return
        }
        channel.send(["type": "available", "on": !isAvailable])
        availableReply?.cancel()
        availableReply = Task { @MainActor [weak self] in
            try? await Task.sleep(nanoseconds: 6_000_000_000)
            guard let self, !Task.isCancelled else { return }
            self.notice = tr("تعذّر تغيير حالة «متاح للحديث» الآن. يُرجى المحاولة لاحقًا.", "Could not change “Available to talk” right now. Please try again later.")
        }
    }

    /// عند انتهاء نصف الساعة تنطفئ الحالة في الواجهة (الخادم يتجاهلها من نفسه)
    private func scheduleAvailableExpiry() {
        availableExpiry?.cancel()
        guard let until = availableUntil else { return }
        availableExpiry = Task { @MainActor [weak self] in
            let wait = max(0, until.timeIntervalSinceNow)
            try? await Task.sleep(nanoseconds: UInt64(wait * 1_000_000_000))
            guard let self, !Task.isCancelled else { return }
            self.availableUntil = nil
        }
    }

    /// يسأل الخادم عن المتاحين: المفضّلون في الشاشة الرئيسية، وكل جهات الاتصال ما دامت نافذتها مفتوحة.
    /// الأسئلة على دفعات، واحدة بعد رد الأخرى، ليُعرف أي دفعة يخصها كل رد.
    func refreshPresence() {
        let ids = (watchingAllContacts ? contacts : favorites).map(\.id)
        guard !ids.isEmpty else {
            if !availableFriends.isEmpty { availableFriends = [:] }
            return
        }
        guard channelState == .online, presencePending == nil else { return } // جولة سابقة لم تنتهِ
        presenceQueue = stride(from: 0, to: ids.count, by: Self.presenceChunk).map { Array(ids[$0..<min($0 + Self.presenceChunk, ids.count)]) }
        sendNextPresence()
    }

    private func sendNextPresence() {
        guard presencePending == nil, !presenceQueue.isEmpty, channelState == .online, let channel else { return }
        let ids = presenceQueue.removeFirst()
        presencePending = ids
        channel.send(["type": "presence", "ids": ids])
        // إن لم يصل رد (انقطاع أو تجاوز حد الأسئلة) تُلغى الجولة لتبدأ التالية من جديد
        presenceTimeout?.cancel()
        presenceTimeout = Task { @MainActor [weak self] in
            try? await Task.sleep(nanoseconds: 5_000_000_000)
            guard let self, !Task.isCancelled else { return }
            self.presencePending = nil
            self.presenceQueue = []
        }
    }

    private func startPresenceLoop() {
        guard presenceLoop == nil else { return }
        presenceLoop = Task { @MainActor [weak self] in
            while !Task.isCancelled {
                self?.refreshPresence()
                try? await Task.sleep(nanoseconds: 15_000_000_000)
            }
        }
    }

    // MARK: المحادثات

    /// اسم طرف المحادثة: المحفوظ في جهات الاتصال، وإلا «غير محفوظ»
    func chatName(for id: String) -> String {
        contacts.first { $0.id == id }?.name ?? tr("غير محفوظ", "Not in contacts")
    }

    // MARK: المفضّلة

    static let maxFavorites = 4
    var favorites: [Contact] { Array(contacts.filter { $0.favorite == true }.prefix(Self.maxFavorites)) }

    /// يضيف إلى المفضّلة أو يزيل منها. يعيد false إذا كانت المفضّلة ممتلئة.
    @discardableResult
    func toggleFavorite(_ contact: Contact) -> Bool {
        guard let index = contacts.firstIndex(where: { $0.id == contact.id }) else { return true }
        if contacts[index].favorite == true {
            contacts[index].favorite = nil
            return true
        }
        guard favorites.count < Self.maxFavorites else { return false }
        contacts[index].favorite = true
        refreshPresence()
        return true
    }

    /// السطر الصغير تحت الاسم: آخر مكالمة، أو كيف أُضيف
    func subtitle(for contact: Contact) -> String {
        if let record = lastCall(with: contact.id) { return CallText.summary(record) }
        return contact.viaLink == true ? tr("أضافك عبر رابطك", "Added you via your link") : ""
    }

    // MARK: الحظر

    func isBlocked(_ id: String) -> Bool { blocked.contains { $0.id == id } }

    /// يحظر شخصًا: يُحذف من جهات الاتصال، ويمنع الخادم وصول مكالماته وإضافاته
    func block(id: String, name: String) {
        guard id != identity.id, !isBlocked(id) else { return }
        guard blocked.count < 100 else {
            notice = tr("بلغت الحد الأقصى لقائمة الحظر (100). ألغِ حظر أحدهم أولًا.", "The block list is full (100). Unblock someone first.")
            return
        }
        let wasContact = contacts.contains { $0.id == id }
        contacts.removeAll { $0.id == id }
        blocked.append(BlockedContact(id: id, name: name, wasContact: wasContact))
        sendBlockedList()
    }

    func unblock(_ person: BlockedContact) {
        blocked.removeAll { $0.id == person.id }
        if person.wasContact, !contacts.contains(where: { $0.id == person.id }) {
            contacts.append(Contact(id: person.id, name: person.name))
        }
        sendBlockedList()
    }

    /// الجوال هو المرجع: تُرسل القائمة كاملة بعد كل تسجيل وكل تغيير. إن لم تكن القناة متصلة تُرسل عند اتصالها.
    private func sendBlockedList() {
        guard channelState == .online, let channel else { updateChannel(); return }
        channel.send(["type": "blocked", "ids": blocked.map(\.id)])
    }

    // MARK: حذف بياناتي

    /// يطلب من الخادم حذف المعرّف وبصمة المفتاح ورمز الإشعارات. القناة مسجّلة بالمفتاح، فالملكية مثبتة.
    func deleteMyData() {
        guard !isBusy else { return }
        guard channelState == .online, let channel else {
            notice = tr("يتطلب حذف بياناتك اتصالًا بالخدمة. تحقق من اتصالك بالإنترنت ثم حاول مرة أخرى.", "Deleting your data requires a connection to the service. Check your internet connection and try again.")
            return
        }
        channel.send(["type": "delete-account"])
    }

    /// بعد تأكيد الخادم: نمحو كل شيء من الجوال ونبدأ بهوية جديدة
    private func finishDeletingData() {
        channel?.close()
        channel = nil
        channelState = .offline
        pendingMessages = []
        contacts = []
        calls = []
        blocked = []
        chat.deleteEverything()
        availableUntil = nil
        availableFriends = [:]
        scheduleAvailableExpiry()
        displayName = ""
        identity = Identity.reset()
        ChatCrypto.publishOwner(identity.id)
        updateChannel() // تسجيل الهوية الجديدة ورمز الإشعارات
        notice = tr("تم حذف بياناتك من هذا الجوال ومن الخادم، وبدأ التطبيق بمعرّف جديد.", "Your data has been deleted from this phone and from the server, and the app has started with a new identifier.")
    }

    // MARK: حالة الخدمة والتحديث الإلزامي

    /// يسأل الخادم عن حالة الخدمة وأقل رقم بناء مسموح. إذا تعذّر الوصول للخادم لا يُحجب التطبيق.
    func checkStatus() {
        var request = URLRequest(url: Config.updateURL, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 10)
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        URLSession.shared.dataTask(with: request) { data, _, _ in
            guard let data, let info = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let minBuild = info["minBuild"] as? Int else { return }
            Config.saveIceServers(info["iceServers"])
            Config.saveVideo(info["video"])
            let current = Int(Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "") ?? 0
            let link = URL(string: info["url"] as? String ?? "") ?? Config.updateURL
            let serviceOn = info["serviceOn"] as? Bool ?? true
            Task { @MainActor [weak self] in
                self?.requiredUpdate = current < minBuild ? link : nil
                self?.applyService(paused: !serviceOn)
                self?.callKit.setVideo(Config.video.enabled)
            }
        }.resume()
    }

    private func applyService(paused: Bool) {
        let wasPaused = servicePaused
        servicePaused = paused
        if paused {
            // لا اتصال بالخادم أثناء التوقف، ونسأل كل 20 ثانية حتى تعود الخدمة
            channel?.close()
            channel = nil
            channelState = .offline
            startStatusPolling()
        } else if wasPaused {
            updateChannel()
        }
    }

    private func startStatusPolling() {
        guard !statusPolling else { return }
        statusPolling = true
        Task { @MainActor [weak self] in
            while let self, self.servicePaused {
                try? await Task.sleep(nanoseconds: 20_000_000_000)
                if self.isActive { self.checkStatus() }
            }
            self?.statusPolling = false
        }
    }

    // MARK: الميكروفون

    private static var micDeniedText: String {
        tr("يحتاج موجة إلى الميكروفون لإجراء المكالمات. فعّله من الإعدادات ← موجة ← الميكروفون.", "Mawja needs the microphone to make calls. Enable it in Settings > Mawja > Microphone.")
    }

    private func requestMicrophone(_ completion: @escaping (Bool) -> Void) {
        AVAudioSession.sharedInstance().requestRecordPermission { granted in
            Task { @MainActor in completion(granted) }
        }
    }

    /// نطلب الإذن عند أول فتح، لأن قبول مكالمة من شاشة القفل لا يستطيع عرض طلب الإذن
    private func requestMicrophoneIfUndetermined() {
        guard AVAudioSession.sharedInstance().recordPermission == .undetermined else { return }
        AVAudioSession.sharedInstance().requestRecordPermission { _ in }
    }
}

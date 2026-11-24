import AVFoundation
import Combine
import Foundation

/// دعوة واردة تنتظر القبول أو الرفض
struct IncomingInvite: Identifiable, Equatable {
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
@MainActor
final class AppModel: ObservableObject {
    enum ChannelState { case connecting, online, offline }

    @Published private(set) var channelState: ChannelState = .connecting
    @Published var contacts: [Contact] = LocalStore.loadContacts() { didSet { LocalStore.save(contacts) } }
    @Published private(set) var calls: [CallRecord] = LocalStore.loadCalls() { didSet { LocalStore.save(calls) } }
    @Published var displayName: String = UserDefaults.standard.string(forKey: "displayName") ?? "" {
        didSet { UserDefaults.standard.set(displayName, forKey: "displayName") }
    }
    @Published var language: Lang = Lang.saved ?? Lang.deviceDefault {
        didSet {
            Lang.current = language
            UserDefaults.standard.set(language.rawValue, forKey: Lang.storageKey)
        }
    }
    @Published var incoming: IncomingInvite? {
        didSet {
            // الرنين يبدأ مع ظهور الدعوة ويتوقف عند القبول أو الرفض أو الإلغاء
            if incoming != nil { ringer.startIncoming() } else if oldValue != nil { ringer.stop() }
        }
    }
    @Published var call: CallSession?
    @Published var notice: String?              // رسالة قصيرة للمستخدم (فشل دعوة، رفض...)
    @Published var pendingContact: PendingContact?
    @Published private(set) var requiredUpdate: URL? // تحديث إلزامي: يغطي التطبيق حتى يُحدَّث
    @Published private(set) var servicePaused = false // أوقف صاحب التطبيق الخدمة من صفحة التحكم

    let identity = Identity.loadOrCreate()
    var personalLink: String { Config.personalLink(id: identity.id, name: displayName) }

    private var channel: JSONSocket?
    private var wantsChannel = false
    private var outgoing: (to: String, name: String)?   // دعوة أُرسلت وننتظر invite-sent
    private var outgoingRoom: String?
    private var currentPeer: (id: String, name: String, startedAt: Date)?
    private var callObserver: AnyCancellable?
    private var isActive = false
    private var statusPolling = false
    private let ringer = Ringer()

    init() {
        Lang.current = language
    }

    func toggleLanguage() {
        language = language.other
    }

    // MARK: قناة المستخدم

    /// تُفتح عند دخول التطبيق للواجهة وتُغلق عند خروجه (الرنين في الخلفية مرحلة لاحقة)
    func activate() {
        isActive = true
        checkStatus()
        wantsChannel = true
        if channel == nil { connectChannel() }
    }

    func deactivate() {
        guard call == nil else { return } // أثناء المكالمة نبقي كل شيء
        isActive = false
        wantsChannel = false
        channel?.close()
        channel = nil
        channelState = .offline
    }

    private func connectChannel() {
        guard !servicePaused else { channelState = .offline; return }
        channelState = .connecting
        let socket = JSONSocket()
        channel = socket
        socket.onOpen = { [weak self, weak socket] in
            guard let self else { return }
            socket?.send(["type": "register", "key": self.identity.key])
        }
        socket.onMessage = { [weak self] message in self?.handleChannel(message) }
        socket.onClose = { [weak self, weak socket] in
            guard let self, self.channel === socket else { return }
            self.channel = nil
            self.channelState = .offline
            guard self.wantsChannel else { return }
            self.checkStatus() // قد يكون الانقطاع بسبب إيقاف الخدمة
            Task { @MainActor [weak self] in
                try? await Task.sleep(nanoseconds: 3_000_000_000) // إعادة الاتصال بعد 3 ثوانٍ
                guard let self, self.wantsChannel, self.channel == nil else { return }
                self.connectChannel()
            }
        }
        socket.connect(to: Config.userChannelURL(id: identity.id))
    }

    private func handleChannel(_ message: [String: Any]) {
        guard let type = message["type"] as? String else { return }
        switch type {
        case "registered":
            channelState = .online
        case "rejected", "replaced":
            // هوية مستخدمة من جهاز آخر: لا نعيد المحاولة تلقائيًا
            wantsChannel = false
            notice = type == "replaced" ? tr("فُتح حسابك من جهاز آخر.", "Your account was opened on another device.")
                : tr("تعذّر تسجيل هذا الجهاز لدى الخادم.", "This device could not be registered with the server.")
        case "invite":
            guard let from = message["from"] as? String, let room = message["room"] as? String,
                  Config.isValidID(from), Config.isValidID(room) else { return }
            if call != nil || incoming != nil {
                channel?.send(["type": "decline", "to": from, "room": room, "reason": "busy"])
                return
            }
            incoming = IncomingInvite(from: from, name: resolvedName(for: from, sent: message["name"] as? String), room: room)
        case "hello":
            // من أضافك عبر رابطك يُحفظ عندك تلقائيًا (إضافة متبادلة)
            guard let from = message["from"] as? String, Config.isValidID(from), from != identity.id,
                  !contacts.contains(where: { $0.id == from }) else { return }
            let name = Config.cleanName(message["name"] as? String ?? "")
            let contact = Contact(id: from, name: name.isEmpty ? tr("صديق جديد", "New friend") : name, viaLink: true)
            contacts.append(contact)
            notice = tr("أضافك \(contact.name) عبر رابطك، وصار في جهات اتصالك.", "\(contact.name) added you through your link and is now in your contacts.")
        case "cancelled":
            if let invite = incoming, invite.room == message["room"] as? String {
                incoming = nil
                log(CallRecord(contactID: invite.from, name: invite.name, date: Date(), outgoing: false, answered: false, duration: 0))
            }
        case "invite-sent":
            guard let outgoing, outgoing.to == message["to"] as? String, let room = message["room"] as? String else { return }
            outgoingRoom = room
            startCall(role: .host, room: room, peerID: outgoing.to, peerName: outgoing.name)
        case "invite-failed":
            guard outgoing != nil else { return }
            outgoing = nil
            let reasons = [
                "offline": tr("الطرف الآخر غير متصل الآن. يجب أن يكون التطبيق مفتوحًا عنده.", "They are not available right now. The app must be open on their phone."),
                "not-found": tr("هذا الرابط غير مسجّل. تأكد من الرابط.", "This link is not registered. Check the link."),
                "rate-limited": tr("دعوات كثيرة خلال دقيقة. انتظر قليلًا.", "Too many calls in one minute. Wait a moment."),
            ]
            notice = reasons[message["reason"] as? String ?? ""] ?? tr("تعذّر إرسال الدعوة.", "The call could not be sent.")
        case "declined":
            guard let room = message["room"] as? String, room == outgoingRoom else { return }
            let reason = message["reason"] as? String
            outgoingRoom = nil // رُفضت، فلا نرسل إلغاء
            endCall()
            notice = reason == "busy" ? tr("الطرف الآخر في مكالمة أخرى.", "They are on another call.")
                : reason == "mic" ? tr("لم يسمح الطرف الآخر بالميكروفون.", "They did not allow microphone access.")
                : tr("رفض الطرف الآخر المكالمة.", "They declined the call.")
        default:
            break
        }
    }

    /// الاسم المحفوظ عندنا أوثق من الاسم الذي يرسله المتصل
    private func resolvedName(for id: String, sent: String?) -> String {
        if let saved = contacts.first(where: { $0.id == id })?.name { return saved }
        let name = Config.cleanName(sent ?? "")
        return name.isEmpty ? tr("متصل غير محفوظ", "Unknown caller") : name
    }

    // MARK: المكالمات

    func call(_ contact: Contact) {
        guard call == nil, outgoing == nil else { return }
        guard !servicePaused else { return }
        guard channelState == .online else { notice = tr("لا يوجد اتصال بالخادم الآن.", "Not connected to the server right now."); return }
        requestMicrophone { [weak self] granted in
            guard let self else { return }
            guard granted else { self.notice = Self.micDeniedText; return }
            self.outgoing = (contact.id, contact.name)
            self.channel?.send(["type": "invite", "to": contact.id, "name": Config.cleanName(self.displayName)])
        }
    }

    /// اتصال من سجل المكالمات، حتى لو حُذفت جهة الاتصال
    func call(_ record: CallRecord) {
        call(contacts.first { $0.id == record.contactID } ?? Contact(id: record.contactID, name: record.name))
    }

    func acceptIncoming() {
        guard let invite = incoming else { return }
        requestMicrophone { [weak self] granted in
            guard let self, self.incoming == invite else { return }
            self.incoming = nil
            guard granted else {
                self.channel?.send(["type": "decline", "to": invite.from, "room": invite.room, "reason": "mic"])
                self.notice = Self.micDeniedText
                return
            }
            // من يتصل بك يُحفظ تلقائيًا لتتمكن من معاودة الاتصال به
            if !self.contacts.contains(where: { $0.id == invite.from }) {
                self.contacts.append(Contact(id: invite.from, name: invite.name))
            }
            self.startCall(role: .guest, room: invite.room, peerID: invite.from, peerName: invite.name)
        }
    }

    func declineIncoming() {
        guard let invite = incoming else { return }
        channel?.send(["type": "decline", "to": invite.from, "room": invite.room])
        incoming = nil
    }

    /// إنهاء من المستخدم أو إغلاق شاشة مكالمة منتهية
    func endCall() {
        guard let session = call else { return }
        if session.phase == .ringing, let outgoing, let room = outgoingRoom {
            channel?.send(["type": "cancel", "to": outgoing.to, "room": room])
        }
        session.hangUp()
        if incoming == nil { ringer.stop() }
        if let peer = currentPeer {
            let duration = session.connectedAt.map { Int((session.endedAt ?? Date()).timeIntervalSince($0)) } ?? 0
            log(CallRecord(contactID: peer.id, name: peer.name, date: peer.startedAt, outgoing: session.role == .host,
                           answered: session.connectedAt != nil, duration: max(0, duration)))
        }
        callObserver = nil
        call = nil
        currentPeer = nil
        outgoing = nil
        outgoingRoom = nil
        if !wantsChannel { deactivate() }
    }

    private func startCall(role: CallSession.Role, room: String, peerID: String, peerName: String) {
        let session = CallSession(role: role, room: room, peerName: peerName)
        call = session
        currentPeer = (peerID, peerName, Date())
        // تغيّر حالة المكالمة يحدّث الواجهات التي تراقب AppModel
        callObserver = session.objectWillChange.sink { [weak self] _ in
            self?.objectWillChange.send()
            Task { @MainActor [weak self] in self?.syncRingback() } // بعد أن تتغير الحالة فعلًا
        }
        if role == .host { ringer.startRingback() } // نغمة الانتظار إلى أن يرد الطرف الآخر
        session.start()
    }

    /// نغمة الانتظار تعمل فقط والمكالمة الصادرة في حالة الرنين
    private func syncRingback() {
        guard incoming == nil else { return }
        if call?.phase != .ringing { ringer.stop() }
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
        channel?.send(["type": "hello", "to": pending.id, "name": Config.cleanName(displayName)])
        pendingContact = nil
    }

    // MARK: حالة الخدمة والتحديث الإلزامي

    /// يسأل الخادم عن حالة الخدمة وأقل رقم بناء مسموح. إذا تعذّر الوصول للخادم لا يُحجب التطبيق.
    func checkStatus() {
        var request = URLRequest(url: Config.updateURL, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 10)
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        URLSession.shared.dataTask(with: request) { data, _, _ in
            guard let data, let info = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let minBuild = info["minBuild"] as? Int else { return }
            let current = Int(Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "") ?? 0
            let link = URL(string: info["url"] as? String ?? "") ?? Config.updateURL
            let serviceOn = info["serviceOn"] as? Bool ?? true
            Task { @MainActor [weak self] in
                self?.requiredUpdate = current < minBuild ? link : nil
                self?.applyService(paused: !serviceOn)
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
            incoming = nil
            startStatusPolling()
        } else if wasPaused, wantsChannel, channel == nil {
            connectChannel()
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
        tr("رُفض إذن الميكروفون. فعّله من الإعدادات ← موجة ← الميكروفون.", "Microphone access was denied. Enable it in Settings > Mawja > Microphone.")
    }

    private func requestMicrophone(_ completion: @escaping (Bool) -> Void) {
        AVAudioSession.sharedInstance().requestRecordPermission { granted in
            Task { @MainActor in completion(granted) }
        }
    }
}

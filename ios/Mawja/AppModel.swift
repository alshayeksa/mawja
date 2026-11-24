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
    @Published var incoming: IncomingInvite?
    @Published var call: CallSession?
    @Published var notice: String?              // رسالة قصيرة للمستخدم (فشل دعوة، رفض...)
    @Published var pendingContact: PendingContact?
    @Published private(set) var requiredUpdate: URL? // تحديث إلزامي: يغطي التطبيق حتى يُحدَّث

    let identity = Identity.loadOrCreate()
    var personalLink: String { Config.personalLink(id: identity.id, name: displayName) }

    private var channel: JSONSocket?
    private var wantsChannel = false
    private var outgoing: (to: String, name: String)?   // دعوة أُرسلت وننتظر invite-sent
    private var outgoingRoom: String?
    private var currentPeer: (id: String, name: String, startedAt: Date)?
    private var callObserver: AnyCancellable?

    // MARK: قناة المستخدم

    /// تُفتح عند دخول التطبيق للواجهة وتُغلق عند خروجه (الرنين في الخلفية مرحلة لاحقة)
    func activate() {
        checkForUpdate()
        wantsChannel = true
        if channel == nil { connectChannel() }
    }

    func deactivate() {
        guard call == nil else { return } // أثناء المكالمة نبقي كل شيء
        wantsChannel = false
        channel?.close()
        channel = nil
        channelState = .offline
    }

    private func connectChannel() {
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
            notice = type == "replaced" ? "فُتح حسابك من جهاز آخر." : "تعذّر تسجيل هذا الجهاز لدى الخادم."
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
            let contact = Contact(id: from, name: name.isEmpty ? "صديق جديد" : name, viaLink: true)
            contacts.append(contact)
            notice = "أضافك \(contact.name) عبر رابطك، وصار في جهات اتصالك."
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
                "offline": "الطرف الآخر غير متصل الآن. يجب أن يكون التطبيق مفتوحًا عنده.",
                "not-found": "هذا الرابط غير مسجّل. تأكد من الرابط.",
                "rate-limited": "دعوات كثيرة خلال دقيقة. انتظر قليلًا.",
            ]
            notice = reasons[message["reason"] as? String ?? ""] ?? "تعذّر إرسال الدعوة."
        case "declined":
            guard let room = message["room"] as? String, room == outgoingRoom else { return }
            let reason = message["reason"] as? String
            outgoingRoom = nil // رُفضت، فلا نرسل إلغاء
            endCall()
            notice = reason == "busy" ? "الطرف الآخر في مكالمة أخرى."
                : reason == "mic" ? "لم يسمح الطرف الآخر بالميكروفون."
                : "رفض الطرف الآخر المكالمة."
        default:
            break
        }
    }

    /// الاسم المحفوظ عندنا أوثق من الاسم الذي يرسله المتصل
    private func resolvedName(for id: String, sent: String?) -> String {
        if let saved = contacts.first(where: { $0.id == id })?.name { return saved }
        let name = Config.cleanName(sent ?? "")
        return name.isEmpty ? "متصل غير محفوظ" : name
    }

    // MARK: المكالمات

    func call(_ contact: Contact) {
        guard call == nil, outgoing == nil else { return }
        guard channelState == .online else { notice = "لا يوجد اتصال بالخادم الآن."; return }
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
        callObserver = session.objectWillChange.sink { [weak self] _ in self?.objectWillChange.send() }
        session.start()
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
        let finalName = clean.isEmpty ? "جهة اتصال" : clean
        if let index = contacts.firstIndex(where: { $0.id == pending.id }) {
            contacts[index].name = finalName
            contacts[index].viaLink = nil
        } else {
            contacts.append(Contact(id: pending.id, name: finalName))
        }
        channel?.send(["type": "hello", "to": pending.id, "name": Config.cleanName(displayName)])
        pendingContact = nil
    }

    // MARK: التحديث الإلزامي

    /// يسأل الخادم عن أقل رقم بناء مسموح. إذا تعذّر الوصول للخادم لا يُحجب التطبيق.
    private func checkForUpdate() {
        var request = URLRequest(url: Config.updateURL, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 10)
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        URLSession.shared.dataTask(with: request) { data, _, _ in
            guard let data, let info = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let minBuild = info["minBuild"] as? Int else { return }
            let current = Int(Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "") ?? 0
            let link = URL(string: info["url"] as? String ?? "") ?? Config.updateURL
            Task { @MainActor [weak self] in
                self?.requiredUpdate = current < minBuild ? link : nil
            }
        }.resume()
    }

    // MARK: الميكروفون

    private static let micDeniedText = "رُفض إذن الميكروفون. فعّله من الإعدادات ← موجة ← الميكروفون."

    private func requestMicrophone(_ completion: @escaping (Bool) -> Void) {
        AVAudioSession.sharedInstance().requestRecordPermission { granted in
            Task { @MainActor in completion(granted) }
        }
    }
}

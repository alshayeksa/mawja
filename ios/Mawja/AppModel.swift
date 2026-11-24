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

/// حالة التطبيق: الهوية، جهات الاتصال، قناة الدعوات مع الخادم، والمكالمة الحالية.
@MainActor
final class AppModel: ObservableObject {
    enum ChannelState { case connecting, online, offline }

    @Published private(set) var channelState: ChannelState = .connecting
    @Published var contacts: [Contact] = ContactStore.load() { didSet { ContactStore.save(contacts) } }
    @Published var displayName: String = UserDefaults.standard.string(forKey: "displayName") ?? "" {
        didSet { UserDefaults.standard.set(displayName, forKey: "displayName") }
    }
    @Published var incoming: IncomingInvite?
    @Published var call: CallSession?
    @Published var notice: String?            // رسالة قصيرة للمستخدم (فشل دعوة، رفض...)
    @Published var pendingContactID: String?  // رابط شخصي فُتح في التطبيق وينتظر الحفظ

    let identity = Identity.loadOrCreate()
    var personalLink: String { Config.personalLink(id: identity.id) }

    private var channel: JSONSocket?
    private var wantsChannel = false
    private var outgoing: (to: String, name: String)?   // دعوة أُرسلت وننتظر invite-sent
    private var outgoingRoom: String?
    private var callObserver: AnyCancellable?

    // MARK: قناة المستخدم

    /// تُفتح عند دخول التطبيق للواجهة وتُغلق عند خروجه (الرنين في الخلفية مرحلة لاحقة)
    func activate() {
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
            // الاسم المحفوظ عندنا أوثق من الاسم الذي يرسله المتصل
            let sentName = String((message["name"] as? String ?? "").prefix(Config.maxNameLength))
            let name = contacts.first { $0.id == from }?.name ?? (sentName.isEmpty ? "متصل غير محفوظ" : sentName)
            incoming = IncomingInvite(from: from, name: name, room: room)
        case "cancelled":
            if incoming?.room == message["room"] as? String {
                incoming = nil
                notice = "ألغى المتصل الدعوة."
            }
        case "invite-sent":
            guard let outgoing, outgoing.to == message["to"] as? String, let room = message["room"] as? String else { return }
            outgoingRoom = room
            startCall(role: .host, room: room, peerName: outgoing.name)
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
            endCall()
            notice = reason == "busy" ? "الطرف الآخر في مكالمة أخرى."
                : reason == "mic" ? "لم يسمح الطرف الآخر بالميكروفون."
                : "رفض الطرف الآخر المكالمة."
        default:
            break
        }
    }

    // MARK: المكالمات

    func call(_ contact: Contact) {
        guard call == nil, outgoing == nil else { return }
        guard channelState == .online else { notice = "لا يوجد اتصال بالخادم الآن."; return }
        requestMicrophone { [weak self] granted in
            guard let self else { return }
            guard granted else { self.notice = Self.micDeniedText; return }
            self.outgoing = (contact.id, contact.name)
            self.channel?.send(["type": "invite", "to": contact.id, "name": String(self.displayName.prefix(Config.maxNameLength))])
        }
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
            self.startCall(role: .guest, room: invite.room, peerName: invite.name)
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
        callObserver = nil
        call = nil
        outgoing = nil
        outgoingRoom = nil
        if !wantsChannel { deactivate() }
    }

    private func startCall(role: CallSession.Role, room: String, peerName: String) {
        let session = CallSession(role: role, room: room, peerName: peerName)
        call = session
        // تغيّر حالة المكالمة يحدّث الواجهات التي تراقب AppModel
        callObserver = session.objectWillChange.sink { [weak self] _ in self?.objectWillChange.send() }
        session.start()
    }

    // MARK: جهات الاتصال

    /// يضيف جهة اتصال من رابط شخصي أو معرّف. يعيد false إذا كان النص غير صالح.
    @discardableResult
    func addContact(linkOrID: String, name: String) -> Bool {
        guard let id = Config.extractID(from: linkOrID), id != identity.id else { return false }
        let cleanName = name.trimmingCharacters(in: .whitespacesAndNewlines)
        let finalName = cleanName.isEmpty ? "جهة اتصال" : String(cleanName.prefix(Config.maxNameLength))
        if let index = contacts.firstIndex(where: { $0.id == id }) { contacts[index].name = finalName }
        else { contacts.append(Contact(id: id, name: finalName)) }
        return true
    }

    func handleOpenURL(_ url: URL) {
        guard let id = Config.extractID(from: url.absoluteString), id != identity.id else { return }
        pendingContactID = id
    }

    // MARK: الميكروفون

    private static let micDeniedText = "رُفض إذن الميكروفون. فعّله من الإعدادات ← موجة ← الميكروفون."

    private func requestMicrophone(_ completion: @escaping (Bool) -> Void) {
        AVAudioSession.sharedInstance().requestRecordPermission { granted in
            Task { @MainActor in completion(granted) }
        }
    }
}

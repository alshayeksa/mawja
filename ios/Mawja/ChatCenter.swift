import Foundation

/// رسالة في محادثة، محفوظة في الجوال فقط
struct ChatMessage: Codable, Identifiable, Equatable {
    enum State: String, Codable {
        case pending    // في الجوال، لم يقبلها الخادم بعد (لا اتصال، أو لا مفتاح للطرف الآخر، أو الخادم لم يخزّنها)
        case sent       // قبلها الخادم (مُرّرت أو تنتظر عنده)
        case delivered  // وصلت جوال الطرف الآخر. للواردة: وصلتني ولم أفتحها
        case read       // قُرئت
        case failed     // لا تُرسل (الحساب لم يعد موجودًا)
    }

    let id: String
    let mine: Bool
    var text: String
    let date: Date
    var state: State
    var replyTo: String?
    /// وصلت ولم يستطع هذا الجوال فكّها (مفتاح تغيّر)
    var unreadable: Bool?
    /// تفاعلي وتفاعل الطرف الآخر برمز على هذه الرسالة
    var reactionMine: String?
    var reactionTheirs: String?
    /// حذفها مرسلها عند الطرفين
    var deleted: Bool?
    /// سطر تنبيه من التطبيق لا رسالة (مثل تغيّر مفتاح تشفير الطرف الآخر)
    var note: String?
}

/// رسالة تحكم لم يقبلها الخادم بعد (تفاعل أو حذف عند الطرفين). تُحفظ ليُعاد إرسالها.
private struct PendingControl: Codable, Equatable {
    let id: String
    let peer: String
    let json: String
    let silent: Bool
}

/// المحادثات النصية: التخزين في الجوال، التشفير، والإرسال والاستقبال عبر قناة المستخدم.
/// AppModel يملكها ويمرّر لها رسائل القناة. البروتوكول في PROTOCOL.md (القسم 6).
@MainActor
final class ChatCenter: ObservableObject {
    /// المحادثات بمعرّف الطرف الآخر، والرسائل مرتبة زمنيًا
    @Published private(set) var conversations: [String: [ChatMessage]] = [:]
    /// من يكتب الآن
    @Published private(set) var typing: Set<String> = []
    /// المحادثة المفتوحة أمام المستخدم، لتُعلَّم رسائلها مقروءة فور وصولها
    var openPeer: String? { didSet { if let openPeer { markRead(openPeer) } } }

    /// إشعارات القراءة: إن أُطفئت لا يعرف الطرف الآخر أنني قرأت رسالته (يرى «وصلت» فقط)
    @Published var readReceipts: Bool = UserDefaults.standard.object(forKey: "chat.readReceipts") as? Bool ?? true {
        didSet { UserDefaults.standard.set(readReceipts, forKey: "chat.readReceipts") }
    }

    /// هل تشفير هذا الجهاز يطابق المواصفة. إن لم يطابق تُعطَّل المحادثات بدل إرسال ما لا يُفك.
    let available = ChatCrypto.selfTest()

    // يربطها AppModel
    var transmit: (([String: Any]) -> Bool)?   // يرسل على القناة إن كانت متصلة، ويعيد false إن لم تكن
    var myID: () -> String = { "" }

    private var keys: [String: String] = UserDefaults.standard.dictionary(forKey: "chat.keys") as? [String: String] ?? [:] {
        didSet { UserDefaults.standard.set(keys, forKey: "chat.keys") }
    }
    private var controls: [PendingControl] = (UserDefaults.standard.data(forKey: "chat.controls")).flatMap { try? JSONDecoder().decode([PendingControl].self, from: $0) } ?? [] {
        didSet { UserDefaults.standard.set(try? JSONEncoder().encode(controls), forKey: "chat.controls") }
    }
    private var relayed: [String: Date] = [:]          // مُرّرت لتطبيق متصل وننتظر تأكيد استلامها
    private var typingExpiry: [String: Task<Void, Never>] = [:]
    private var lastTypingSent = Date.distantPast
    private var retryLoop: Task<Void, Never>?

    private static let folder: URL = {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("chats", isDirectory: true)
        try? FileManager.default.createDirectory(at: base, withIntermediateDirectories: true)
        return base
    }()

    init() {
        let files = (try? FileManager.default.contentsOfDirectory(at: Self.folder, includingPropertiesForKeys: nil)) ?? []
        for file in files where file.pathExtension == "json" {
            if let data = try? Data(contentsOf: file), let messages = try? JSONDecoder().decode([ChatMessage].self, from: data), !messages.isEmpty {
                conversations[file.deletingPathExtension().lastPathComponent] = messages
            }
        }
    }

    // MARK: القراءة للواجهة

    func messages(with peer: String) -> [ChatMessage] { conversations[peer] ?? [] }

    func unread(_ peer: String) -> Int { messages(with: peer).filter { !$0.mine && $0.state != .read && $0.note == nil }.count }

    /// آخر رسالة حقيقية (لا سطر تنبيه) لعرضها في قائمة المحادثات
    func lastMessage(with peer: String) -> ChatMessage? { messages(with: peer).last { $0.note == nil } ?? messages(with: peer).last }

    var totalUnread: Int { conversations.keys.reduce(0) { $0 + unread($1) } }

    /// المحادثات مرتبة بآخر رسالة
    var peers: [String] {
        conversations.filter { !$0.value.isEmpty }.sorted { ($0.value.last?.date ?? .distantPast) > ($1.value.last?.date ?? .distantPast) }.map(\.key)
    }

    /// هل يملك الطرف الآخر نسخة تدعم المحادثات (نشر مفتاحًا)
    func canMessage(_ peer: String) -> Bool { keys[peer] != nil }

    // MARK: القناة

    /// بعد كل تسجيل في القناة: ننشر مفتاحنا، نسأل عن مفاتيح جهات الاتصال، ونعيد إرسال ما تعلّق
    func channelRegistered(contactIDs: [String]) {
        guard available else { return }
        _ = transmit?(["type": "chat-key", "key": ChatCrypto.publicKey])
        requestKeys(Array(Set(contactIDs + conversations.keys)))
        retryPending()
        if retryLoop == nil {
            retryLoop = Task { @MainActor [weak self] in
                while !Task.isCancelled {
                    try? await Task.sleep(nanoseconds: 20_000_000_000)
                    self?.retryPending()
                }
            }
        }
    }

    func requestKeys(_ ids: [String]) {
        guard available else { return }
        for start in stride(from: 0, to: ids.count, by: 40) {
            _ = transmit?(["type": "chat-keys", "ids": Array(ids[start..<min(start + 40, ids.count)])])
        }
    }

    /// يعالج رسالة من القناة إن كانت من رسائل المحادثات. يعيد true إن عالجها.
    func handle(_ message: [String: Any]) -> Bool {
        guard let type = message["type"] as? String else { return false }
        switch type {
        case "chat-key-saved", "report-saved":
            return true
        case "chat-keys":
            var updated = keys
            for entry in message["keys"] as? [[String: Any]] ?? [] {
                if let id = entry["id"] as? String, let key = entry["key"] as? String { updated[id] = key }
            }
            if updated != keys {
                keys = updated
                objectWillChange.send()
                retryPending()
            }
            return true
        case "chat":
            receive(message)
            return true
        case "chat-sent":
            guard let peer = message["to"] as? String, let id = message["id"] as? String else { return true }
            // رسالة تحكم: قبلها الخادم (أو لا مستلم لها) فتخرج من قائمة الانتظار
            if controls.contains(where: { $0.id == id }) {
                let status = message["status"] as? String
                if status == "relayed" || status == "stored" || status == "not-found" { controls.removeAll { $0.id == id } }
                return true
            }
            switch message["status"] as? String {
            case "relayed":
                relayed[id] = Date()
                update(peer, id) { if $0.state == .pending { $0.state = .sent } }
            case "stored":
                relayed[id] = nil
                update(peer, id) { if $0.state == .pending { $0.state = .sent } }
            case "not-found":
                update(peer, id) { $0.state = .failed }
            default:
                break // unavailable أو rate-limited: تبقى في الجوال ويُعاد إرسالها
            }
            return true
        case "chat-ack":
            guard let peer = message["from"] as? String, let ids = message["ids"] as? [String] else { return true }
            let read = message["state"] as? String == "read"
            for id in ids {
                relayed[id] = nil
                update(peer, id) { item in
                    guard item.mine, item.state != .read else { return }
                    item.state = read ? .read : .delivered
                }
            }
            _ = transmit?(["type": "chat-ack-got", "from": peer, "ids": ids])
            return true
        case "typing":
            guard let peer = message["from"] as? String else { return true }
            setTyping(peer, message["on"] as? Bool == true)
            return true
        default:
            return false
        }
    }

    // MARK: الإرسال

    func send(_ text: String, to peer: String, replyTo: String? = nil) {
        let clean = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard available, !clean.isEmpty else { return }
        let message = ChatMessage(id: Identity.randomBase64URL(bytes: 16), mine: true, text: String(clean.prefix(2000)),
                                  date: Date(), state: .pending, replyTo: replyTo)
        conversations[peer, default: []].append(message)
        save(peer)
        deliver(message, to: peer, store: false)
        lastTypingSent = .distantPast
    }

    private func deliver(_ message: ChatMessage, to peer: String, store: Bool) {
        guard let key = keys[peer] else { requestKeys([peer]); return } // تبقى pending حتى يصل المفتاح
        var content: [String: Any] = ["t": "text", "b": message.text, "ts": Int(message.date.timeIntervalSince1970 * 1000)]
        if let replyTo = message.replyTo { content["r"] = replyTo }
        guard let payload = try? ChatCrypto.seal(content, fromID: myID(), toID: peer, messageID: message.id, recipientPublic: key) else { return }
        var wire: [String: Any] = ["type": "chat", "to": peer, "id": message.id, "payload": payload]
        if store { wire["store"] = true }
        _ = transmit?(wire)
    }

    // MARK: التفاعل والحذف والإبلاغ

    static let defaultReactions = ["👍", "❤️", "😂", "😮", "😢", "🙏"]
    private static let recentKey = "chat.recentReactions"

    /// التفاعلات السريعة في قائمة الضغط المطوّل: آخر ما استعملته أولًا ثم الأساسية، ستة فقط
    static var reactions: [String] {
        var seen = Set<String>()
        return (recentReactions + defaultReactions).filter { seen.insert($0).inserted }.prefix(6).map { $0 }
    }

    /// آخر الرموز المستعملة، الأحدث أولًا
    static var recentReactions: [String] { UserDefaults.standard.stringArray(forKey: recentKey) ?? [] }

    private static func noteRecent(_ emoji: String) {
        let list = [emoji] + recentReactions.filter { $0 != emoji }
        UserDefaults.standard.set(Array(list.prefix(24)), forKey: recentKey)
    }

    /// يتفاعل برمز على رسالة. الرمز نفسه مرة ثانية، أو nil، يزيل التفاعل.
    func react(_ emoji: String?, to messageID: String, with peer: String) {
        guard available, let current = messages(with: peer).first(where: { $0.id == messageID }), current.note == nil else { return }
        let next = emoji == current.reactionMine ? nil : emoji
        if let next { Self.noteRecent(next) }
        update(peer, messageID) { $0.reactionMine = next }
        sendControl(["t": "react", "m": messageID, "e": next ?? ""], to: peer, silent: next == nil) // إزالة التفاعل بلا إشعار
    }

    /// يحذف رسالتي عند الطرفين: تبقى مكانها بعبارة «حُذفت هذه الرسالة»
    func deleteForBoth(_ messageID: String, with peer: String) {
        guard available, let current = messages(with: peer).first(where: { $0.id == messageID }), current.mine else { return }
        update(peer, messageID) { item in
            item.text = ""
            item.deleted = true
            item.reactionMine = nil
            item.reactionTheirs = nil
        }
        sendControl(["t": "delete", "m": messageID], to: peer, silent: true)
    }

    /// يحذف الرسالة من هذا الجوال فقط
    func deleteLocally(_ messageID: String, with peer: String) {
        guard var list = conversations[peer] else { return }
        list.removeAll { $0.id == messageID }
        conversations[peer] = list
        save(peer)
    }

    private func sendControl(_ content: [String: Any], to peer: String, silent: Bool) {
        guard let data = try? JSONSerialization.data(withJSONObject: content), let json = String(data: data, encoding: .utf8) else { return }
        let control = PendingControl(id: Identity.randomBase64URL(bytes: 16), peer: peer, json: json, silent: silent)
        controls.append(control)
        if controls.count > 200 { controls.removeFirst(controls.count - 200) }
        deliver(control)
    }

    private func deliver(_ control: PendingControl) {
        guard let key = keys[control.peer],
              let content = try? JSONSerialization.jsonObject(with: Data(control.json.utf8)) as? [String: Any],
              let payload = try? ChatCrypto.seal(content, fromID: myID(), toID: control.peer, messageID: control.id, recipientPublic: key) else { return }
        var wire: [String: Any] = ["type": "chat", "to": control.peer, "id": control.id, "payload": payload]
        if control.silent { wire["silent"] = true }
        _ = transmit?(wire)
    }

    /// يبلّغ صاحب التطبيق عن هذا الشخص. المحتوى مشفّر فلا يراه الخادم، فنرفق آخر ثلاث رسائل وصلت منه إن وافق المستخدم.
    /// يعيد false إن لم يكن هناك اتصال.
    func report(_ peer: String, reason: String, includeMessages: Bool) -> Bool {
        var wire: [String: Any] = ["type": "report", "id": peer, "reason": reason]
        if includeMessages {
            let recent = messages(with: peer).filter { !$0.mine && $0.note == nil && !$0.text.isEmpty }.suffix(3).map { String($0.text.prefix(400)) }
            wire["text"] = recent.joined(separator: "\n---\n")
        }
        return transmit?(wire) ?? false
    }

    /// يعيد إرسال ما لم يقبله الخادم، وما مُرّر لتطبيق متصل ولم يُؤكَّد استلامه خلال 8 ثوانٍ (يطلب تخزينه)
    private func retryPending() {
        guard available else { return }
        for control in controls { deliver(control) }
        for (peer, messages) in conversations {
            for message in messages where message.mine {
                if message.state == .pending {
                    deliver(message, to: peer, store: false)
                } else if message.state == .sent, let at = relayed[message.id], Date().timeIntervalSince(at) > 8 {
                    relayed[message.id] = nil
                    deliver(message, to: peer, store: true)
                }
            }
        }
    }

    /// يخبر الطرف الآخر أنني أكتب، مرة كل 3 ثوانٍ على الأكثر
    func typingChanged(_ text: String, to peer: String) {
        guard available, keys[peer] != nil else { return }
        if text.isEmpty {
            if lastTypingSent != .distantPast { _ = transmit?(["type": "typing", "to": peer, "on": false]) }
            lastTypingSent = .distantPast
        } else if Date().timeIntervalSince(lastTypingSent) > 3 {
            lastTypingSent = Date()
            _ = transmit?(["type": "typing", "to": peer, "on": true])
        }
    }

    // MARK: الاستقبال

    private func receive(_ wire: [String: Any]) {
        guard let peer = wire["from"] as? String, let id = wire["id"] as? String, let payload = wire["payload"] as? String else { return }
        setTyping(peer, false)
        // مكرر (إعادة إرسال، أو لم يصل تأكيدنا): نؤكد من جديد ولا نضيف
        if messages(with: peer).contains(where: { $0.id == id && !$0.mine }) {
            _ = transmit?(["type": "chat-ack", "to": peer, "ids": [id], "state": "delivered"])
            return
        }
        var incoming: ChatMessage
        let opened = try? ChatCrypto.open(payload, fromID: peer, toID: myID(), messageID: id)
        if let opened {
            // مفتاح مختلف عن المحفوظ: الطرف الآخر بدّل جواله أو أعاد التثبيت (أو منتحل). نحفظ الجديد وننبّه المستخدم.
            if let known = keys[peer], known != opened.senderPublic, !messages(with: peer).isEmpty {
                conversations[peer, default: []].append(ChatMessage(id: Identity.randomBase64URL(bytes: 16), mine: false, text: "", date: Date(), state: .read, note: "key"))
            }
            if keys[peer] != opened.senderPublic { keys[peer] = opened.senderPublic }
            // رسائل التحكم تُطبَّق على رسالة سابقة ولا تُعرض
            let kind = opened.content["t"] as? String
            if kind == "react" || kind == "delete" {
                if let target = opened.content["m"] as? String {
                    if kind == "react" {
                        let emoji = (opened.content["e"] as? String).flatMap { $0.isEmpty ? nil : String($0.prefix(8)) }
                        update(peer, target) { $0.reactionTheirs = emoji }
                    } else {
                        update(peer, target) { item in
                            guard !item.mine else { return } // لا يحذف إلا رسائله هو
                            item.text = ""
                            item.deleted = true
                            item.reactionMine = nil
                            item.reactionTheirs = nil
                        }
                    }
                }
                save(peer)
                _ = transmit?(["type": "chat-ack", "to": peer, "ids": [id], "state": "delivered"])
                return
            }
        }
        if let opened, let text = opened.content["b"] as? String {
            let sentAt = (opened.content["ts"] as? NSNumber).map { Date(timeIntervalSince1970: $0.doubleValue / 1000) } ?? Date()
            incoming = ChatMessage(id: id, mine: false, text: String(text.prefix(4000)), date: min(sentAt, Date()), state: .delivered,
                                   replyTo: opened.content["r"] as? String)
        } else {
            incoming = ChatMessage(id: id, mine: false, text: "", date: Date(), state: .delivered, unreadable: true)
        }
        if openPeer == peer { incoming.state = .read }
        conversations[peer, default: []].append(incoming)
        save(peer)
        _ = transmit?(["type": "chat-ack", "to": peer, "ids": [id], "state": incoming.state == .read && readReceipts ? "read" : "delivered"])
    }

    /// يعلّم رسائل هذا الطرف مقروءة ويبلّغه
    func markRead(_ peer: String) {
        let ids = messages(with: peer).filter { !$0.mine && $0.state != .read }.map(\.id)
        guard !ids.isEmpty else { return }
        for id in ids { update(peer, id, save: false) { $0.state = .read } }
        save(peer)
        if readReceipts { _ = transmit?(["type": "chat-ack", "to": peer, "ids": ids, "state": "read"]) }
    }

    private func setTyping(_ peer: String, _ on: Bool) {
        typingExpiry[peer]?.cancel()
        typingExpiry[peer] = nil
        if on {
            typing.insert(peer)
            // إن انقطع الطرف الآخر قبل أن يرسل «توقف» تختفي بعد 6 ثوانٍ
            typingExpiry[peer] = Task { @MainActor [weak self] in
                try? await Task.sleep(nanoseconds: 6_000_000_000)
                guard !Task.isCancelled else { return }
                self?.typing.remove(peer)
            }
        } else {
            typing.remove(peer)
        }
    }

    // MARK: التخزين

    private func update(_ peer: String, _ id: String, save shouldSave: Bool = true, _ change: (inout ChatMessage) -> Void) {
        guard var list = conversations[peer], let index = list.firstIndex(where: { $0.id == id }) else { return }
        let before = list[index]
        change(&list[index])
        guard list[index] != before else { return }
        conversations[peer] = list
        if shouldSave { save(peer) }
    }

    private func save(_ peer: String) {
        let file = Self.folder.appendingPathComponent(peer).appendingPathExtension("json")
        guard let messages = conversations[peer], !messages.isEmpty else {
            try? FileManager.default.removeItem(at: file)
            return
        }
        if let data = try? JSONEncoder().encode(messages) {
            try? data.write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        }
    }

    func deleteConversation(_ peer: String) {
        conversations[peer] = nil
        save(peer)
    }

    /// «حذف بياناتي»: كل المحادثات والمفاتيح المحفوظة
    func deleteEverything() {
        for peer in Array(conversations.keys) { deleteConversation(peer) }
        keys = [:]
        controls = []
        relayed = [:]
        typing = []
    }
}

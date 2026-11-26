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

    func unread(_ peer: String) -> Int { messages(with: peer).filter { !$0.mine && $0.state != .read }.count }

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
        case "chat-key-saved":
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

    /// يعيد إرسال ما لم يقبله الخادم، وما مُرّر لتطبيق متصل ولم يُؤكَّد استلامه خلال 8 ثوانٍ (يطلب تخزينه)
    private func retryPending() {
        guard available else { return }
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
        if let opened = try? ChatCrypto.open(payload, fromID: peer, toID: myID(), messageID: id), let text = opened.content["b"] as? String {
            // أول مفتاح نراه لهذا الطرف يُحفظ. الرسالة لا تُفك أصلًا إلا بالمفتاح الذي تحمله.
            if keys[peer] == nil { keys[peer] = opened.senderPublic }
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
        relayed = [:]
        typing = []
    }
}

import Foundation
import Security

/// هوية الجهاز: معرّف علني ومفتاح سري يُنشآن تلقائيًا عند أول فتح ويُحفظان في Keychain.
struct Identity {
    let id: String
    let key: String

    static func loadOrCreate() -> Identity {
        if let id = Keychain.read("identity.id"), let key = Keychain.read("identity.key"), Config.isValidID(id) {
            return Identity(id: id, key: key)
        }
        let identity = Identity(id: randomBase64URL(bytes: 16), key: randomBase64URL(bytes: 32))
        Keychain.write("identity.id", identity.id)
        Keychain.write("identity.key", identity.key)
        return identity
    }

    /// يمحو الهوية من الجوال وينشئ هوية جديدة (بعد «حذف بياناتي»)
    static func reset() -> Identity {
        Keychain.delete("identity.id")
        Keychain.delete("identity.key")
        ChatCrypto.resetKey()
        return loadOrCreate()
    }

    static func randomBase64URL(bytes count: Int) -> String {
        var bytes = [UInt8](repeating: 0, count: count)
        _ = SecRandomCopyBytes(kSecRandomDefault, count, &bytes)
        return Data(bytes).base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }
}

enum Keychain {
    private static let service = "ai.alshaye.mawja"

    static func read(_ account: String) -> String? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]
        var item: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess, let data = item as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    static func delete(_ account: String) {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
        SecItemDelete(query as CFDictionary)
    }

    static func write(_ account: String, _ value: String) {
        let base: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
        SecItemDelete(base as CFDictionary)
        var attributes = base
        attributes[kSecValueData as String] = Data(value.utf8)
        attributes[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
        SecItemAdd(attributes as CFDictionary, nil)
    }
}

/// جهة اتصال محفوظة في الجهاز فقط. الخادم لا يعرف جهات اتصالك.
struct Contact: Codable, Identifiable, Equatable {
    let id: String
    var name: String
    /// أضافك هو عبر رابطك (إضافة متبادلة)، ولم تضفه أنت يدويًا
    var viaLink: Bool?
    /// في المفضّلة: يظهر دائرة كبيرة في الشاشة الرئيسية، ويُقدَّم في الودجت
    var favorite: Bool?
}

/// شخص محظور. الاسم في الجهاز فقط؛ الخادم يحفظ المعرّف وحده ليمنع وصول مكالماته.
struct BlockedContact: Codable, Identifiable, Equatable {
    let id: String
    var name: String
    /// كان في جهات الاتصال عند حظره، فيعود إليها عند إلغاء الحظر
    var wasContact: Bool
}

/// سجل مكالمة واحدة، محفوظ في الجهاز فقط.
struct CallRecord: Codable, Identifiable, Equatable {
    var id = UUID()
    let contactID: String
    let name: String
    let date: Date
    let outgoing: Bool
    let answered: Bool
    let duration: Int // بالثواني
}

enum LocalStore {
    private static let contactsKey = "contacts.v1"
    private static let callsKey = "calls.v1"
    static let maxRecords = 100

    static func loadContacts() -> [Contact] { load(contactsKey) }
    static func save(_ contacts: [Contact]) { store(contacts, contactsKey) }
    static func loadCalls() -> [CallRecord] { load(callsKey) }
    static func save(_ calls: [CallRecord]) { store(calls, callsKey) }
    static func loadBlocked() -> [BlockedContact] { load("blocked.v1") }
    static func save(_ blocked: [BlockedContact]) { store(blocked, "blocked.v1") }

    private static func load<T: Decodable>(_ key: String) -> [T] {
        guard let data = UserDefaults.standard.data(forKey: key),
              let list = try? JSONDecoder().decode([T].self, from: data) else { return [] }
        return list
    }

    private static func store<T: Encodable>(_ list: [T], _ key: String) {
        if let data = try? JSONEncoder().encode(list) { UserDefaults.standard.set(data, forKey: key) }
    }
}

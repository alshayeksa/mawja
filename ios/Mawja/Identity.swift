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
}

enum ContactStore {
    private static let storageKey = "contacts.v1"

    static func load() -> [Contact] {
        guard let data = UserDefaults.standard.data(forKey: storageKey),
              let list = try? JSONDecoder().decode([Contact].self, from: data) else { return [] }
        return list
    }

    static func save(_ contacts: [Contact]) {
        if let data = try? JSONEncoder().encode(contacts) { UserDefaults.standard.set(data, forKey: storageKey) }
    }
}

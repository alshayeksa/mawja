import Foundation
import Security
import WidgetKit

/// يكتب بيانات الودجت في مجموعة Keychain المشتركة ويطلب من النظام إعادة رسمه. في التطبيق فقط.
enum WidgetBridge {
    /// رمز عشوائي يبقى في الجوال. الودجت يضعه في رابط الاتصال، فلا يستطيع رابط من خارج التطبيق بدء مكالمة.
    static let token: String = WidgetShare.read()?.token ?? Identity.randomBase64URL(bytes: 16)

    private static var lastWritten: WidgetShare.Payload?

    static func sync(contacts: [Contact], language: Lang) {
        // المفضّلون أولًا، فهم ما يعرضه الودجت قبل أن يختار المستخدم
        let ordered = contacts.filter { $0.favorite == true } + contacts.filter { $0.favorite != true }
        let payload = WidgetShare.Payload(lang: language.rawValue, token: token,
                                          contacts: ordered.map { WidgetShare.Item(id: $0.id, name: $0.name) })
        guard payload != lastWritten else { return }
        lastWritten = payload
        write(payload)
        WidgetCenter.shared.reloadAllTimelines()
    }

    /// المجموعة المشتركة تبدأ ببادئة الفريق، ونعرفها من مجموعة عنصر الهوية المحفوظ (‎<TeamID>.ai.alshaye.mawja).
    /// في نسخة غير موقّعة بتوقيع الفريق لا توجد المجموعة، فلا يُكتب شيء ويبقى الودجت فارغًا.
    private static let accessGroup: String? = {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: "ai.alshaye.mawja",
            kSecAttrAccount as String: "identity.id",
            kSecReturnAttributes as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]
        var item: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess,
              let attributes = item as? [String: Any],
              let group = attributes[kSecAttrAccessGroup as String] as? String,
              let dot = group.firstIndex(of: ".") else { return nil }
        return String(group[...dot]) + WidgetShare.groupSuffix
    }()

    private static func write(_ payload: WidgetShare.Payload) {
        guard let accessGroup, let data = try? JSONEncoder().encode(payload) else { return }
        let base: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: WidgetShare.service,
            kSecAttrAccount as String: WidgetShare.account,
            kSecAttrAccessGroup as String: accessGroup,
        ]
        SecItemDelete(base as CFDictionary)
        var attributes = base
        attributes[kSecValueData as String] = data
        attributes[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
        SecItemAdd(attributes as CFDictionary, nil)
    }
}

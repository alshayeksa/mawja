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
        // preview: هل يُظهر امتداد الإشعارات نص الرسالة (خيار في الإعدادات، مفعّل مبدئيًا)
        let preview = UserDefaults.standard.object(forKey: "chat.preview") as? Bool ?? true
        let payload = WidgetShare.Payload(lang: language.rawValue, token: token,
                                          contacts: ordered.map { WidgetShare.Item(id: $0.id, name: $0.name) }, preview: preview)
        guard payload != lastWritten else { return }
        lastWritten = payload
        write(payload)
        WidgetCenter.shared.reloadAllTimelines()
    }

    /// في نسخة غير موقّعة بتوقيع الفريق لا توجد المجموعة المشتركة، فلا يُكتب شيء ويبقى الودجت فارغًا.
    private static func write(_ payload: WidgetShare.Payload) {
        guard let prefix = Keychain.teamPrefix, let data = try? JSONEncoder().encode(payload) else { return }
        let accessGroup = prefix + WidgetShare.groupSuffix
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

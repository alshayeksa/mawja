import Foundation
import Security

/// ما يقرؤه ودجت الشاشة الرئيسية وامتداد الإشعارات من التطبيق: جهات الاتصال (المعرّف والاسم)، ولغة الواجهة،
/// ورمز يثبت أن طلب الاتصال من الودجت، وخيار إظهار نص الرسالة في الإشعار.
/// يُحفظ في مجموعة Keychain مشتركة بين التطبيق والودجت فقط. هوية الجهاز ومفتاحه في مجموعة أخرى لا يصلها الودجت.
/// هذا الملف يُبنى في التطبيق والودجت وامتداد الإشعارات.
enum WidgetShare {
    struct Item: Codable, Hashable {
        let id: String
        let name: String
    }

    struct Payload: Codable, Equatable {
        var lang: String
        var token: String
        var contacts: [Item]
        /// إظهار نص الرسالة في الإشعار. غائب في بيانات نسخة أقدم، ويُعامل كمفعّل.
        var preview: Bool?
    }

    static let service = "ai.alshaye.mawja.widget"
    static let account = "payload"
    /// يُسبق ببادئة الفريق: ‎<TeamID>.ai.alshaye.mawja.shared
    static let groupSuffix = "ai.alshaye.mawja.shared"

    /// البحث بلا تحديد مجموعة يشمل كل المجموعات المتاحة للهدف، فيجد العنصر المشترك
    static func read() -> Payload? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]
        var item: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess, let data = item as? Data else { return nil }
        return try? JSONDecoder().decode(Payload.self, from: data)
    }

    /// رابط الاتصال الذي يفتحه الودجت: mawja://call/<id>?k=<token>
    static func callURL(id: String, token: String) -> URL? {
        var components = URLComponents()
        components.scheme = "mawja"
        components.host = "call"
        components.path = "/\(id)"
        components.queryItems = [URLQueryItem(name: "k", value: token)]
        return components.url
    }
}

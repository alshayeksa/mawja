import Foundation

/// خادم مساعدة اتصال بصيغة WebRTC
struct IceServer: Codable, Equatable {
    let urls: [String]
    var username: String?
    var credential: String?
}

/// إعدادات ثابتة. قرار المشروع الحالي: STUN فقط، بلا TURN أو SFU، فالصوت لا يمر بأي خادم.
enum Config {
    static let host = "mawja.alshaye.ai"
    /// احتياط فقط: القائمة الفعلية يرسلها الخادم في /update (انظر iceServers)
    static let stunServers = ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"]
    private static let iceServersKey = "iceServers"

    /// خوادم مساعدة الاتصال: آخر قائمة أرسلها الخادم، وإلا فالقائمة المكتوبة هنا.
    /// بهذا يتغير مسار المكالمات (مثل إضافة ترحيل) من الخادم وحده بلا رفع للتطبيق.
    static var iceServers: [IceServer] {
        guard let data = UserDefaults.standard.data(forKey: iceServersKey),
              let saved = try? JSONDecoder().decode([IceServer].self, from: data), !saved.isEmpty
        else { return [IceServer(urls: stunServers)] }
        return saved
    }

    /// يحفظ القائمة من رد /update. الرد الخالي أو غير الصالح يُتجاهل وتبقى القائمة السابقة.
    static func saveIceServers(_ value: Any?) {
        guard let array = value as? [[String: Any]] else { return }
        let list: [IceServer] = array.compactMap { item in
            let raw = (item["urls"] as? [String]) ?? (item["urls"] as? String).map { [$0] } ?? []
            let urls = raw.filter { $0.hasPrefix("stun:") || $0.hasPrefix("turn:") || $0.hasPrefix("turns:") }
            guard !urls.isEmpty else { return nil }
            return IceServer(urls: urls, username: item["username"] as? String, credential: item["credential"] as? String)
        }
        guard !list.isEmpty, let data = try? JSONEncoder().encode(list) else { return }
        UserDefaults.standard.set(data, forKey: iceServersKey)
    }
    static let maxAttempts = 2              // محاولة أولى + إعادة محاولة تلقائية واحدة
    static let attemptTimeout: TimeInterval = 12   // المسار المباشر إن وُجد يتصل خلال ثوانٍ
    static let pingInterval: TimeInterval = 25
    static let maxNameLength = 40
    static let developerSite = URL(string: "https://alshaye.ai")!

    static func userChannelURL(id: String) -> URL { URL(string: "wss://\(host)/user/\(id)")! }
    static func roomURL(room: String, role: String) -> URL { URL(string: "wss://\(host)/room/\(room)?role=\(role)")! }
    static var updateURL: URL { URL(string: "https://\(host)/update")! }
    /// صفحتا الخصوصية والدعم على الموقع بلغة الواجهة
    static var privacyURL: URL { URL(string: "https://\(host)/\(Lang.current == .ar ? "" : "en/")privacy/")! }
    static var termsURL: URL { URL(string: "https://\(host)/\(Lang.current == .ar ? "" : "en/")terms/")! }
    static var supportURL: URL { URL(string: "https://\(host)/\(Lang.current == .ar ? "" : "en/")support/")! }

    /// الرابط الشخصي، ومعه اسم العرض حتى لا يكتب الطرف الآخر شيئًا
    static func personalLink(id: String, name: String) -> String {
        var components = URLComponents()
        components.scheme = "https"
        components.host = host
        components.path = "/u/\(id)"
        let clean = cleanName(name)
        if !clean.isEmpty { components.queryItems = [URLQueryItem(name: "n", value: clean)] }
        return components.string ?? "https://\(host)/u/\(id)"
    }

    static func cleanName(_ name: String) -> String {
        String(name.trimmingCharacters(in: .whitespacesAndNewlines).prefix(maxNameLength))
    }

    /// معرّف صالح: 22 حرفًا base64url (128 بت)
    static func isValidID(_ s: String) -> Bool {
        s.count == 22 && s.allSatisfy { $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "-" || $0 == "_") }
    }

    /// يقرأ رابطًا شخصيًا (https://mawja.alshaye.ai/u/<id>?n=الاسم أو mawja://u/<id>) أو معرّفًا مجردًا
    static func parseLink(_ text: String) -> (id: String, name: String)? {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if isValidID(trimmed) { return (trimmed, "") }
        let encoded = trimmed.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? trimmed
        guard let components = URLComponents(string: trimmed) ?? URLComponents(string: encoded) else { return nil }
        guard let last = components.path.split(separator: "/").last.map(String.init), isValidID(last) else { return nil }
        let name = components.queryItems?.first { $0.name == "n" }?.value ?? ""
        return (last, cleanName(name))
    }
}

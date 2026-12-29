import Foundation

/// خادم مساعدة اتصال بصيغة WebRTC
struct IceServer: Codable, Equatable {
    let urls: [String]
    var username: String?
    var credential: String?
}

/// إعدادات الفيديو كما يحددها الخادم (في /update وفي رد /turn). أعلام عامة تُحفظ ليُعرف وجود الفيديو قبل المكالمة.
struct VideoSettings: Codable, Equatable {
    var enabled = false
    var maxHeight = 720
    var maxFps = 24
    var relay = false   // هل يُسمح بإرسال الفيديو حين تمر المكالمة عبر الترحيل
}

/// خوادم ICE لمكالمة واحدة من POST /turn. بيانات الترحيل المؤقتة تبقى في الذاكرة حتى تنتهي المكالمة، ولا تُحفظ أبدًا.
struct CallServers {
    let servers: [IceServer]
    let hasRelay: Bool
    let expiresAt: Date?

    /// صلاحية بيانات الترحيل تنتهي خلال هذه المدة (أو لا ترحيل أصلًا)
    func needsRefresh(within seconds: TimeInterval) -> Bool {
        guard hasRelay, let expiresAt else { return true }
        return expiresAt.timeIntervalSinceNow < seconds
    }

    /// يطلبها بهوية الجهاز. أي عطل يعيد nil، فتُستعمل قائمة STUN وتستمر محاولة المسار المباشر.
    static func fetch(identity: Identity, room: String, completion: @escaping (CallServers?) -> Void) {
        var request = URLRequest(url: Config.turnURL, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 6)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try? JSONSerialization.data(withJSONObject: ["id": identity.id, "key": identity.key, "room": room])
        let session = URLSession(configuration: .ephemeral) // بلا تخزين للرد على القرص
        session.dataTask(with: request) { data, response, _ in
            var result: CallServers?
            if (response as? HTTPURLResponse)?.statusCode == 200, let data,
               let info = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
                let list = Config.parseIceServers(info["iceServers"], allowRelay: true)
                let relay = info["turn"] as? Bool == true && list.contains { $0.credential != nil }
                if !list.isEmpty {
                    let ttl = (info["ttl"] as? NSNumber)?.doubleValue ?? 7200
                    result = CallServers(servers: list, hasRelay: relay, expiresAt: relay ? Date().addingTimeInterval(ttl) : nil)
                }
                Config.saveVideo(info["video"])
            }
            DispatchQueue.main.async { completion(result) }
        }.resume()
        session.finishTasksAndInvalidate()
    }
}

/// إعدادات ثابتة. المسار المباشر هو الأصل (STUN)، والترحيل احتياط ببيانات مؤقتة من الخادم لكل مكالمة. لا SFU.
enum Config {
    static let host = "mawja.alshaye.ai"
    static var turnURL: URL { URL(string: "https://\(host)/turn")! }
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

    /// يحفظ قائمة STUN من رد /update. الرد الخالي أو غير الصالح يُتجاهل وتبقى القائمة السابقة.
    /// لا يُحفظ هنا عنوان ترحيل ولا بيانات دخول: تلك تأتي لكل مكالمة من /turn وتبقى في الذاكرة.
    static func saveIceServers(_ value: Any?) {
        let list = parseIceServers(value, allowRelay: false)
        guard !list.isEmpty, let data = try? JSONEncoder().encode(list) else { return }
        UserDefaults.standard.set(data, forKey: iceServersKey)
    }

    static func parseIceServers(_ value: Any?, allowRelay: Bool) -> [IceServer] {
        guard let array = value as? [[String: Any]] else { return [] }
        return array.compactMap { item in
            let raw = (item["urls"] as? [String]) ?? (item["urls"] as? String).map { [$0] } ?? []
            let urls = raw.filter { $0.hasPrefix("stun:") || (allowRelay && ($0.hasPrefix("turn:") || $0.hasPrefix("turns:"))) }
            guard !urls.isEmpty else { return nil }
            return IceServer(urls: urls, username: allowRelay ? item["username"] as? String : nil,
                             credential: allowRelay ? item["credential"] as? String : nil)
        }
    }

    // MARK: الفيديو

    private static let videoKey = "videoSettings"
    static var video: VideoSettings {
        guard let data = UserDefaults.standard.data(forKey: videoKey),
              let saved = try? JSONDecoder().decode(VideoSettings.self, from: data) else { return VideoSettings() }
        return saved
    }

    static func saveVideo(_ value: Any?) {
        guard let info = value as? [String: Any] else { return }
        var settings = VideoSettings()
        settings.enabled = info["enabled"] as? Bool ?? false
        settings.relay = info["relay"] as? Bool ?? false
        if let height = info["maxHeight"] as? Int, (240...1080).contains(height) { settings.maxHeight = height }
        if let fps = info["maxFps"] as? Int, (10...30).contains(fps) { settings.maxFps = fps }
        if let data = try? JSONEncoder().encode(settings) { UserDefaults.standard.set(data, forKey: videoKey) }
    }
    static let maxAttempts = 2              // محاولة أولى + إعادة محاولة تلقائية واحدة
    static let attemptTimeout: TimeInterval = 12   // المسار المباشر إن وُجد يتصل خلال ثوانٍ
    static let pingInterval: TimeInterval = 25
    static let maxNameLength = 40
    static let developerSite = URL(string: "https://alshaye.ai")!

    static func userChannelURL(id: String) -> URL { URL(string: "wss://\(host)/user/\(id)")! }
    /// v=2: النسخة ترسل تقرير المسار وتعود إلى الغرفة برمزها إن انقطع التنسيق. setup=1: تعود حتى قبل تأسيس الاتصال. النظام ونوع الشبكة للإحصاءات المجمّعة.
    static func roomURL(room: String, role: String, net: String, token: String? = nil) -> URL {
        URL(string: "wss://\(host)/room/\(room)?role=\(role)&v=2&setup=1&platform=ios&net=\(net)" + (token.map { "&token=\($0)" } ?? ""))!
    }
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

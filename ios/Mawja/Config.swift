import Foundation

/// إعدادات ثابتة. شرط المشروع: STUN فقط، بلا TURN أو SFU، فالصوت لا يمر بأي خادم.
enum Config {
    static let host = "call.alshaye.ai"
    static let stunServers = ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"]
    static let maxAttempts = 2              // محاولة أولى + إعادة محاولة تلقائية واحدة
    static let attemptTimeout: TimeInterval = 30
    static let pingInterval: TimeInterval = 25
    static let maxNameLength = 40

    static func userChannelURL(id: String) -> URL { URL(string: "wss://\(host)/user/\(id)")! }
    static func roomURL(room: String, role: String) -> URL { URL(string: "wss://\(host)/room/\(room)?role=\(role)")! }
    static func personalLink(id: String) -> String { "https://\(host)/u/\(id)" }

    /// معرّف صالح: 22 حرفًا base64url (128 بت)
    static func isValidID(_ s: String) -> Bool {
        s.count == 22 && s.allSatisfy { $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "-" || $0 == "_") }
    }

    /// يستخرج المعرّف من رابط شخصي (https://call.alshaye.ai/u/<id> أو mawja://u/<id>) أو من المعرّف نفسه
    static func extractID(from text: String) -> String? {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if isValidID(trimmed) { return trimmed }
        guard let last = trimmed.split(separator: "/").last else { return nil }
        let candidate = String(last.prefix { $0 != "?" && $0 != "#" })
        return isValidID(candidate) ? candidate : nil
    }
}

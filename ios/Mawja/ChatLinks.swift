import SwiftUI

/// الروابط داخل نص الرسالة: مواقع وعناوين بريد، تحتها خط وتُفتح بالضغط.
/// الكشف على الجهاز فقط، ولا تُجلب أي معاينة من الموقع.
enum ChatLinks {
    private static let detector = try? NSDataDetector(types: NSTextCheckingResult.CheckingType.link.rawValue)
    /// علامات تلي الرابط في الجملة وليست منه
    private static let trailing = CharacterSet(charactersIn: ".,;:!?،؛؟…»«\"'")

    static func styled(_ text: String) -> AttributedString {
        var result = AttributedString(text)
        guard text.contains(where: { $0 == "." || $0 == ":" }), let detector else { return result }
        for match in detector.matches(in: text, range: NSRange(text.startIndex..., in: text)) {
            guard let found = Range(match.range, in: text), let (range, url) = link(in: text, found),
                  let start = AttributedString.Index(range.lowerBound, within: result),
                  let end = AttributedString.Index(range.upperBound, within: result) else { continue }
            result[start..<end].link = url
            result[start..<end].underlineStyle = .single
        }
        return result
    }

    private static func link(in text: String, _ found: Range<String.Index>) -> (Range<String.Index>, URL)? {
        var end = found.upperBound
        while end > found.lowerBound, let last = text[text.index(before: end)].unicodeScalars.first, trailing.contains(last) {
            end = text.index(before: end)
        }
        let range = found.lowerBound..<end
        let shown = String(text[range])
        let lower = shown.lowercased()
        let address: String
        if lower.hasPrefix("http://") || lower.hasPrefix("https://") || lower.hasPrefix("mailto:") {
            address = shown
        } else if lower.contains("://") {
            return nil // لا تُفتح إلا روابط الويب والبريد
        } else if shown.contains("@"), !shown.contains("/") {
            address = "mailto:" + shown
        } else {
            address = "https://" + shown
        }
        guard let url = URL(string: address) else { return nil }
        return (range, url)
    }
}

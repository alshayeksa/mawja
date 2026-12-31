import SwiftUI

// فحص كشف الروابط في الرسائل. يعمل على macOS في GitHub: swiftc ios/Mawja/ChatLinks.swift ios/Checks/main.swift
let cases: [(String, [String])] = [
    ("شوف https://mawja.alshaye.ai/ar/ الآن", ["https://mawja.alshaye.ai/ar/"]),
    ("الموقع www.google.com، جرّبه", ["https://www.google.com"]),
    ("mawja.alshaye.ai", ["https://mawja.alshaye.ai"]),
    ("Http://example.com/a?b=1&c=2.", ["Http://example.com/a?b=1&c=2"]),
    ("أول https://a.com وثاني https://b.com/x", ["https://a.com", "https://b.com/x"]),
    ("راسلني name@example.com", ["mailto:name@example.com"]),
    ("السلام عليكم. كيف الحال؟", []),
    ("الساعة 10:30 والسعر 3.5", []),
    ("ftp://example.com/file", []),
]
var failed = 0
for (text, expected) in cases {
    let styled = ChatLinks.styled(text)
    let found = styled.runs.compactMap { $0.link?.absoluteString }
    let intact = String(styled.characters) == text
    if found != expected || !intact { failed += 1 }
    print(found == expected && intact ? "ok  " : "FAIL", text, found)
}
exit(failed == 0 ? 0 : 1)

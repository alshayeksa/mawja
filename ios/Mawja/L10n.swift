import SwiftUI

/// لغة الواجهة: يختارها المستخدم من زر 🌐 وتُحفظ.
/// أول تشغيل: عربية إذا كانت لغة الآيفون عربية، وإنجليزية لأي لغة أخرى.
enum Lang: String {
    case ar, en

    static let storageKey = "language"
    /// اللغة الحالية، يحدّثها AppModel. تُقرأ من الخيط الرئيسي.
    static var current: Lang = .ar

    static var saved: Lang? {
        UserDefaults.standard.string(forKey: storageKey).flatMap(Lang.init(rawValue:))
    }

    static var deviceDefault: Lang {
        (Locale.preferredLanguages.first ?? "en").lowercased().hasPrefix("ar") ? .ar : .en
    }

    var other: Lang { self == .ar ? .en : .ar }
    var direction: LayoutDirection { self == .ar ? .rightToLeft : .leftToRight }
    var locale: Locale { Locale(identifier: rawValue) }
}

/// نص بلغة الواجهة الحالية
func tr(_ ar: String, _ en: String) -> String {
    Lang.current == .ar ? ar : en
}

/// نصوص ثابتة تتكرر
enum AppText {
    static var appName: String { tr("موجة", "Mawja") }
    static var developer: String { tr("شايع الشايع", "Shaye Alshaye") }
    static var developerRole: String { tr("مطوّر وخبير ذكاء اصطناعي", "Developer & AI Expert") }
    static var tagline: String { tr("صوتك يصل مباشرة", "Your voice, delivered directly") }
}

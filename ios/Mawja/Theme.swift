import SwiftUI
import UIKit

/// خط العلامة: تجوال (Tajawal، ترخيص OFL). الملفات في مجلد Fonts ومسجّلة في Info.plist تحت UIAppFonts.
/// الخفيف للعناوين الكبيرة فقط؛ النصوص الصغيرة بالوزن العادي لتبقى مقروءة.
enum Tajawal {
    static let light = "Tajawal-Light"
    static let regular = "Tajawal-Regular"
    static let medium = "Tajawal-Medium"
    static let bold = "Tajawal-Bold"

    static func name(for weight: Font.Weight) -> String {
        switch weight {
        case .ultraLight, .thin, .light: return light
        case .medium, .semibold: return medium
        case .bold, .heavy, .black: return bold
        default: return regular
        }
    }

    /// عناوين شريط التنقل تأتي من UIKit، فتُضبط مرة واحدة عند التشغيل
    static func applyNavigationBarFonts() {
        let bar = UINavigationBar.appearance()
        if let large = UIFont(name: light, size: 34) { bar.largeTitleTextAttributes = [.font: large] }
        if let title = UIFont(name: medium, size: 17) { bar.titleTextAttributes = [.font: title] }
    }
}

extension Font {
    /// خط تجوال بحجم نمط النص القياسي، ويتبع إعداد حجم الخط في النظام (Dynamic Type)
    static func tajawal(_ style: Font.TextStyle, weight: Font.Weight = .regular) -> Font {
        let size: CGFloat
        switch style {
        case .largeTitle: size = 34
        case .title: size = 28
        case .title2: size = 22
        case .title3: size = 20
        case .headline: size = 17
        case .subheadline: size = 15
        case .callout: size = 16
        case .footnote: size = 13
        case .caption: size = 12
        case .caption2: size = 11
        default: size = 17
        }
        return .custom(Tajawal.name(for: weight), size: size, relativeTo: style)
    }
}

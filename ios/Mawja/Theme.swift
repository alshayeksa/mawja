import SwiftUI
import UIKit

/// ألوان العلامة
enum Brand {
    static let green = Color(red: 0.075, green: 0.408, blue: 0.310)       // #13684F
    static let mint = Color(red: 0.133, green: 0.690, blue: 0.522)        // #22B085
    static let softGreen = Color(red: 0.910, green: 0.957, blue: 0.937)   // خلفية زر الاتصال
    static let accept = Color(red: 0.184, green: 0.749, blue: 0.443)
    static let decline = Color(red: 0.898, green: 0.282, blue: 0.302)
    static let callGlow = Color(red: 0.498, green: 0.878, blue: 0.737)    // نصوص وإشارات شاشة المكالمة

    /// خلفية شاشات المكالمة: أخضر داكن يتدرج إلى أسود مخضر
    static let callBackground = LinearGradient(
        colors: [Color(red: 0.039, green: 0.231, blue: 0.180), Color(red: 0.047, green: 0.122, blue: 0.102)],
        startPoint: .top, endPoint: .bottom)

    /// لون ثابت لكل جهة اتصال حسب معرّفها
    static func avatarColor(for id: String) -> Color {
        let palette: [Color] = [
            Color(red: 0.118, green: 0.557, blue: 0.424), Color(red: 0.761, green: 0.533, blue: 0.290),
            Color(red: 0.302, green: 0.498, blue: 0.710), Color(red: 0.545, green: 0.420, blue: 0.690),
            Color(red: 0.741, green: 0.380, blue: 0.431), Color(red: 0.247, green: 0.580, blue: 0.627),
        ]
        let sum = id.unicodeScalars.reduce(0) { $0 + Int($1.value) }
        return palette[sum % palette.count]
    }
}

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

    /// عناوين شريط التنقل وشريط التبويب تأتي من UIKit، فتُضبط مرة واحدة عند التشغيل
    static func applyUIKitFonts() {
        let bar = UINavigationBar.appearance()
        if let large = UIFont(name: light, size: 34) { bar.largeTitleTextAttributes = [.font: large] }
        if let title = UIFont(name: medium, size: 17) { bar.titleTextAttributes = [.font: title] }
        if let tab = UIFont(name: medium, size: 11) {
            UITabBarItem.appearance().setTitleTextAttributes([.font: tab], for: .normal)
        }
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

    /// حجم محدد لعناوين العرض الكبيرة (اسم التطبيق، اسم المتصل)
    static func tajawal(size: CGFloat, weight: Font.Weight = .regular) -> Font {
        .custom(Tajawal.name(for: weight), size: size)
    }
}

/// شعار موجة بزوايا أيقونة iOS
struct LogoView: View {
    let size: CGFloat

    var body: some View {
        Image("Logo")
            .resizable()
            .frame(width: size, height: size)
            .clipShape(RoundedRectangle(cornerRadius: size * 0.2237, style: .continuous))
            .accessibilityLabel("شعار موجة")
    }
}

/// صورة جهة الاتصال: دائرة ملونة فيها الحرف الأول
struct AvatarView: View {
    let name: String
    let id: String
    var size: CGFloat = 44
    var color: Color?

    var body: some View {
        Text(String(name.trimmingCharacters(in: .whitespaces).prefix(1)))
            .font(.tajawal(size: size * 0.42, weight: .medium))
            .foregroundStyle(.white)
            .frame(width: size, height: size)
            .background(color ?? Brand.avatarColor(for: id), in: Circle())
            .accessibilityHidden(true)
    }
}

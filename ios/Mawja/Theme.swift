import SwiftUI
import UIKit

/// ألوان العلامة. كل لون يُحسب من سمة المستخدم (اللون والوضع الفاتح أو الداكن)، والأصل هو الزمرّدي الداكن.
enum Brand {
    static var green: Color { tone(0.075, 0.408, 0.310) }       // #13684F
    static var deepGreen: Color { tone(0.043, 0.310, 0.239) }   // #0B4F3D
    static var mint: Color { tone(0.133, 0.690, 0.522) }        // #22B085
    static var glow: Color { tone(0.310, 0.941, 0.690) }        // #4FF0B0 النص والأيقونات المضيئة
    static var ink: Color { tone(0.016, 0.141, 0.102) }         // نص فوق الأزرار المضيئة: داكن في الداكن وفاتح في الفاتح
    static var text: Color { tone(1, 1, 1) }                    // النص الأساسي: أبيض في الداكن وداكن في الفاتح
    static var secondaryText: Color { text.opacity(0.55) }
    static let accept = Color(red: 0.184, green: 0.749, blue: 0.443)
    static let decline = Color(red: 0.898, green: 0.282, blue: 0.302)

    /// لون من ألوان الزمرّدي الداكن بعد تحويله إلى سمة المستخدم. يتبدل تلقائيًا بين الفاتح والداكن.
    static func tone(_ r: Double, _ g: Double, _ b: Double) -> Color {
        let accent = Appearance.accent
        let dark = Palette(accent: accent, light: false).ui(r, g, b)
        let light = Palette(accent: accent, light: true).ui(r, g, b)
        return Color(uiColor: UIColor { $0.userInterfaceStyle == .light ? light : dark })
    }

    /// لون ثابت لكل جهة اتصال حسب معرّفها
    static func avatarColor(for id: String) -> Color {
        let palette: [Color] = [
            Color(red: 0.118, green: 0.557, blue: 0.424), Color(red: 0.690, green: 0.478, blue: 0.247),
            Color(red: 0.302, green: 0.498, blue: 0.710), Color(red: 0.357, green: 0.294, blue: 0.541),
            Color(red: 0.741, green: 0.380, blue: 0.431), Color(red: 0.247, green: 0.580, blue: 0.627),
        ]
        let sum = id.unicodeScalars.reduce(0) { $0 + Int($1.value) }
        return palette[sum % palette.count]
    }
}

/// خلفية التطبيق: أسود بلون السمة (أو لؤلؤي في الفاتح) مع إضاءة خفيفة من الأعلى
struct AppBackground: View {
    var body: some View {
        ZStack {
            Brand.tone(0.008, 0.020, 0.016)
            RadialGradient(colors: [Brand.tone(0.024, 0.086, 0.063), .clear],
                           center: .top, startRadius: 0, endRadius: 520)
        }
        .ignoresSafeArea()
    }
}

extension View {
    /// سطح زجاجي: تعبئة شفافة وحد أخضر خافت
    func glass<S: InsettableShape>(_ shape: S) -> some View {
        background(Brand.text.opacity(0.055), in: shape)
            .overlay(shape.strokeBorder(Brand.glow.opacity(0.22), lineWidth: 1))
    }
}

/// الزر الرئيسي: أخضر مضيء بنص داكن
struct PrimaryButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.tajawal(.headline, weight: .bold))
            .foregroundStyle(Brand.ink)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 15)
            .background(
                LinearGradient(colors: [Brand.glow, Brand.mint], startPoint: .top, endPoint: .bottom),
                in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            .shadow(color: Brand.glow.opacity(0.35), radius: 12, y: 2)
            .opacity(configuration.isPressed ? 0.75 : 1)
    }
}

/// موجة العلامة: خطوط رفيعة مضيئة تلتف حول بعضها وتتحرك بهدوء
struct WaveRibbon: View {
    var mirrored = false
    var animated = true

    var body: some View {
        TimelineView(.animation(minimumInterval: 1.0 / 24, paused: !animated)) { timeline in
            Canvas { context, size in
                let phase = animated ? timeline.date.timeIntervalSinceReferenceDate * 0.22 : 0
                Self.draw(in: &context, size: size, phase: phase, mirrored: mirrored)
            }
        }
        .accessibilityHidden(true)
    }

    /// ألوان موجة العلامة بلون السمة
    static var green: [Gradient.Stop] { stops(Palette(accent: Appearance.accent, light: nil)) }

    static func stops(_ palette: Palette) -> [Gradient.Stop] {
        [(0.122, 0.827, 0.557, 0.0), (0.482, 1.0, 0.788, 0.42), (0.949, 1.0, 0.976, 0.55),
         (0.357, 0.941, 0.706, 0.68), (0.090, 0.710, 0.478, 1.0)]
            .map { .init(color: palette.color($0.0, $0.1, $0.2), location: $0.3) }
    }

    /// يرسم شريط الموجة. gain يكبّر تموّجه (1 هو شكل العلامة)، و strength يقوّي ظهوره.
    static func draw(in context: inout GraphicsContext, size: CGSize, phase: Double, mirrored: Bool,
                     gain: Double = 1, strength: Double = 1, stops: [Gradient.Stop] = green) {
        let lines = paths(in: size, phase: phase, mirrored: mirrored, gain: gain)
        let shading = GraphicsContext.Shading.linearGradient(
            Gradient(stops: stops),
            startPoint: CGPoint(x: mirrored ? size.width : 0, y: 0),
            endPoint: CGPoint(x: mirrored ? 0 : size.width, y: 0))
        // التوهج: نفس الخطوط أعرض ومموّهة
        context.drawLayer { layer in
            layer.addFilter(.blur(radius: 7))
            layer.opacity = 0.16 * strength
            for path in lines { layer.stroke(path, with: shading, lineWidth: 1.8) }
        }
        context.drawLayer { layer in
            layer.opacity = 0.6 * strength
            for path in lines { layer.stroke(path, with: shading, lineWidth: 0.6) }
        }
    }

    private static func paths(in size: CGSize, phase: Double, mirrored: Bool, gain: Double = 1) -> [Path] {
        let count = 30
        let width = Double(size.width), height = Double(size.height)
        return (0..<count).map { index in
            let k = Double(index) / Double(count - 1) - 0.5
            var path = Path()
            var x = -10.0
            var first = true
            while x <= width + 10 {
                let t = (mirrored ? width - x : x) / width
                let center = height * 0.50 + height * 0.26 * (0.6 + 0.4 * gain) * sin(t * 2 * .pi * 0.95 + 0.4 + phase) - height * 0.06 * t
                let spread = height * 0.30 * gain * sin(t * 2 * .pi * 0.72 + 1.15 + phase * 0.6) * (0.75 + 0.25 * cos(t * 5))
                let point = CGPoint(x: x, y: center + k * spread + k * k * 14)
                if first { path.move(to: point); first = false } else { path.addLine(to: point) }
                x += 6
            }
            return path
        }
    }
}

/// خط العلامة: تجوال (Tajawal، ترخيص OFL) للعربية والإنجليزية. الملفات في مجلد Fonts.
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

    /// عناوين شريط التنقل في النوافذ تأتي من UIKit، فتُضبط مرة واحدة عند التشغيل
    static func applyUIKitFonts() {
        let bar = UINavigationBar.appearance()
        if let large = UIFont(name: bold, size: 34) { bar.largeTitleTextAttributes = [.font: large] }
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
            .accessibilityLabel(tr("شعار موجة", "Mawja logo"))
    }
}

/// صورة جهة الاتصال: دائرة ملونة فيها الحرف الأول
struct AvatarView: View {
    let name: String
    let id: String
    var size: CGFloat = 44
    var color: Color?

    var body: some View {
        Text(String(name.trimmingCharacters(in: .whitespaces).prefix(1)).uppercased())
            .font(.tajawal(size: size * 0.42, weight: .medium))
            .foregroundStyle(.white) // فوق لون الشخص الثابت في كل السمات
            .frame(width: size, height: size)
            .background(color ?? Brand.avatarColor(for: id), in: Circle())
            .accessibilityHidden(true)
    }
}

/// علامة المطوّر: كبسولة زجاجية فيها شعار SA والاسم بلغة الواجهة، تفتح alshaye.ai
struct DeveloperMark: View {
    var body: some View {
        Link(destination: Config.developerSite) {
            HStack(spacing: 7) {
                Text("SA")
                    .font(.tajawal(size: 10, weight: .bold))
                    .foregroundStyle(.white)
                    .frame(width: 26, height: 26)
                    .background(LinearGradient(colors: [Brand.deepGreen, Brand.mint], startPoint: .topLeading, endPoint: .bottomTrailing), in: Circle())
                Rectangle().fill(Brand.text.opacity(0.25)).frame(width: 1, height: 16)
                Text(AppText.developer)
                    .font(.tajawal(size: 13, weight: .medium))
                    .foregroundStyle(Brand.text)
                    .lineLimit(1)
            }
            .padding(.leading, 5)
            .padding(.trailing, 12)
            .padding(.vertical, 4)
            .glass(Capsule())
        }
        .environment(\.layoutDirection, .leftToRight) // الشعار يسار والاسم يمين في اللغتين
        .accessibilityLabel(tr("موقع المطوّر شايع الشايع", "Developer website, Shaye Alshaye"))
    }
}

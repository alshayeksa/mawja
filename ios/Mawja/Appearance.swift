import SwiftUI
import UIKit

/// لون التطبيق. الزمرّدي هو هوية موجة، والبقية تُشتق منه بتدوير درجة اللون.
enum ThemeAccent: String, CaseIterable, Identifiable {
    case emerald, gold, ocean, violet, coral, platinum

    var id: String { rawValue }

    var name: String {
        switch self {
        case .emerald: return tr("الزمرّدي", "Emerald")
        case .gold: return tr("الذهبي الملكي", "Royal Gold")
        case .ocean: return tr("الأزرق المحيطي", "Ocean Blue")
        case .violet: return tr("البنفسجي الليلي", "Night Violet")
        case .coral: return tr("المرجاني", "Coral Rose")
        case .platinum: return tr("البلاتيني", "Platinum")
        }
    }

    /// درجة اللون الجديدة، ومضاعف التشبّع، وزيادة إضاءة الألوان الفاتحة. الزمرّدي بلا تحويل.
    var shift: (hue: Double, sat: Double, light: Double)? {
        switch self {
        case .emerald: return nil
        case .gold: return (43, 0.95, 0)
        case .ocean: return (200, 1, 0)
        case .violet: return (268, 0.9, 0)
        case .coral: return (352, 0.95, 0)
        case .platinum: return (210, 0.12, 0.05)
        }
    }
}

/// وضع المظهر: داكن (الأصل)، فاتح، أو يتبع إعداد الآيفون
enum ThemeMode: String, CaseIterable, Identifiable {
    case dark, light, system

    var id: String { rawValue }

    var name: String {
        switch self {
        case .dark: return tr("داكن", "Dark")
        case .light: return tr("فاتح", "Light")
        case .system: return tr("تلقائي", "Automatic")
        }
    }

    var symbol: String {
        switch self {
        case .dark: return "moon.fill"
        case .light: return "sun.max.fill"
        case .system: return "circle.lefthalf.filled"
        }
    }

    var uiStyle: UIUserInterfaceStyle {
        switch self {
        case .dark: return .dark
        case .light: return .light
        case .system: return .unspecified
        }
    }
}

/// المظهر المحفوظ في الجوال
enum Appearance {
    static let accentKey = "appearance.accent"
    static let modeKey = "appearance.mode"

    private(set) static var accent = ThemeAccent(rawValue: UserDefaults.standard.string(forKey: accentKey) ?? "") ?? .emerald
    private(set) static var mode = ThemeMode(rawValue: UserDefaults.standard.string(forKey: modeKey) ?? "") ?? .dark

    /// الوضع يتغير فورًا في كل النوافذ. تغيير اللون يعيد بناء الواجهة من MawjaApp لأنه يراقب مفتاح اللون.
    @MainActor
    static func apply(accent: ThemeAccent, mode: ThemeMode) {
        self.mode = mode
        UserDefaults.standard.set(mode.rawValue, forKey: modeKey)
        applyWindowStyle()
        guard accent != self.accent else { return }
        self.accent = accent
        UserDefaults.standard.set(accent.rawValue, forKey: accentKey)
    }

    /// الوضع يُضبط على النوافذ مباشرة: preferredColorScheme لا يعود إلى «تلقائي» بعد تثبيته
    @MainActor
    static func applyWindowStyle() {
        for scene in UIApplication.shared.connectedScenes {
            (scene as? UIWindowScene)?.windows.forEach { $0.overrideUserInterfaceStyle = mode.uiStyle }
        }
    }
}

/// يحوّل ألوان الزمرّدي الداكن إلى سمة: يدوّر الألوان الخضراء إلى لون السمة، وفي الفاتح يقلب الخلفيات الداكنة
/// إلى لؤلؤي بلون السمة، ويجعل الأبيض داكنًا، ويغمّق الألوان المضيئة لتُقرأ على الخلفية الفاتحة.
struct Palette {
    let accent: ThemeAccent
    /// nil: يتبع وضع الجهاز
    let light: Bool?

    func color(_ r: Double, _ g: Double, _ b: Double) -> Color {
        guard let light else {
            let dark = Palette(accent: accent, light: false).ui(r, g, b)
            let bright = Palette(accent: accent, light: true).ui(r, g, b)
            return Color(uiColor: UIColor { $0.userInterfaceStyle == .light ? bright : dark })
        }
        return Color(uiColor: Palette(accent: accent, light: light).ui(r, g, b))
    }

    func ui(_ r: Double, _ g: Double, _ b: Double) -> UIColor {
        var (h, s, l) = Self.hsl(r, g, b)
        if let shift = accent.shift, s >= 0.08, h >= 110, h <= 185 {
            h = shift.hue + (h - 155) * 0.4
            s = min(1, s * shift.sat)
            l = min(0.97, l + (l > 0.5 ? shift.light : 0))
        }
        if light == true {
            let hue = accent.shift?.hue ?? 155, sat = accent.shift?.sat ?? 1
            let platinum = accent == .platinum
            if s < 0.05 && l > 0.95 {
                (h, s, l) = (hue, 0.35 * sat, 0.13)
            } else if l < 0.2 {
                if s < 0.01 { h = hue }
                s = min(s, 0.4) * sat
                l = 0.965 - l * 0.7
            } else if l > 0.55 && s > (platinum ? 0.03 : 0.3) {
                l *= platinum ? 0.5 : 0.66
            }
        }
        let (red, green, blue) = Self.rgb(h, s, l)
        return UIColor(red: red, green: green, blue: blue, alpha: 1)
    }

    // ألوان المعاينة
    var background: Color { color(0.008, 0.020, 0.016) }
    var glowTop: Color { color(0.024, 0.086, 0.063) }
    var glow: Color { color(0.310, 0.941, 0.690) }
    var mint: Color { color(0.133, 0.690, 0.522) }
    var bright: Color { color(0.482, 1.0, 0.788) }
    var deep: Color { color(0.043, 0.420, 0.306) }
    var ink: Color { color(0.016, 0.141, 0.102) }
    var text: Color { color(1, 1, 1) }

    private static func hsl(_ r: Double, _ g: Double, _ b: Double) -> (Double, Double, Double) {
        let maxV = max(r, g, b), minV = min(r, g, b), l = (maxV + minV) / 2
        guard maxV != minV else { return (0, 0, l) }
        let d = maxV - minV
        let s = l > 0.5 ? d / (2 - maxV - minV) : d / (maxV + minV)
        var h: Double
        if maxV == r { h = (g - b) / d + (g < b ? 6 : 0) } else if maxV == g { h = (b - r) / d + 2 } else { h = (r - g) / d + 4 }
        h *= 60
        return (h, s, l)
    }

    private static func rgb(_ h: Double, _ s: Double, _ l: Double) -> (Double, Double, Double) {
        guard s > 0 else { return (l, l, l) }
        let hue = (h.truncatingRemainder(dividingBy: 360) + 360).truncatingRemainder(dividingBy: 360) / 360
        let q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q
        func f(_ t0: Double) -> Double {
            var t = t0
            if t < 0 { t += 1 }
            if t > 1 { t -= 1 }
            if t < 1.0 / 6 { return p + (q - p) * 6 * t }
            if t < 1.0 / 2 { return q }
            if t < 2.0 / 3 { return p + (q - p) * (2.0 / 3 - t) * 6 }
            return p
        }
        return (f(hue + 1.0 / 3), f(hue), f(hue - 1.0 / 3))
    }
}

/// صفحة المظهر: معاينة حية، ثم الوضع، ثم اللون، وزر التطبيق
struct AppearanceView: View {
    @Environment(\.colorScheme) private var scheme
    @State private var accent = Appearance.accent
    @State private var mode = Appearance.mode

    private var previewLight: Bool { mode == .light || (mode == .system && scheme == .light) }
    private var changed: Bool { accent != Appearance.accent || mode != Appearance.mode }

    var body: some View {
        SheetScaffold(title: tr("المظهر", "Appearance")) {
            VStack(alignment: .leading, spacing: 10) {
                AppearancePreview(palette: Palette(accent: accent, light: previewLight))
                    .padding(.bottom, 8)

                label(tr("الوضع", "Mode"))
                HStack(spacing: 8) {
                    ForEach(ThemeMode.allCases) { item in
                        Button { withAnimation(.easeInOut(duration: 0.2)) { mode = item } } label: {
                            VStack(spacing: 5) {
                                Image(systemName: item.symbol).font(.system(size: 17))
                                Text(item.name).font(.tajawal(.subheadline, weight: .medium))
                            }
                            .foregroundStyle(mode == item ? Brand.ink : Brand.text)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 12)
                            .background {
                                if mode == item {
                                    RoundedRectangle(cornerRadius: 18, style: .continuous)
                                        .fill(LinearGradient(colors: [Brand.glow, Brand.mint], startPoint: .top, endPoint: .bottom))
                                }
                            }
                            .glass(RoundedRectangle(cornerRadius: 18, style: .continuous))
                        }
                        .accessibilityAddTraits(mode == item ? .isSelected : [])
                    }
                }

                label(tr("اللون", "Color")).padding(.top, 12)
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 3), spacing: 8) {
                    ForEach(ThemeAccent.allCases) { item in
                        let palette = Palette(accent: item, light: previewLight)
                        Button { withAnimation(.easeInOut(duration: 0.2)) { accent = item } } label: {
                            VStack(spacing: 8) {
                                Circle()
                                    .fill(RadialGradient(colors: [palette.bright, palette.glow, palette.deep],
                                                         center: UnitPoint(x: 0.35, y: 0.3), startRadius: 0, endRadius: 30))
                                    .frame(width: 44, height: 44)
                                    .overlay(Circle().strokeBorder(.white.opacity(0.5), lineWidth: 1))
                                    .shadow(color: palette.glow.opacity(0.45), radius: accent == item ? 10 : 0)
                                    .overlay {
                                        if accent == item {
                                            Image(systemName: "checkmark").font(.system(size: 16, weight: .bold)).foregroundStyle(palette.ink)
                                        }
                                    }
                                Text(item.name)
                                    .font(.tajawal(.footnote, weight: accent == item ? .bold : .medium))
                                    .foregroundStyle(accent == item ? Brand.text : Brand.secondaryText)
                                    .lineLimit(1)
                                    .minimumScaleFactor(0.8)
                            }
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 14)
                            .glass(RoundedRectangle(cornerRadius: 20, style: .continuous))
                            .overlay {
                                if accent == item {
                                    RoundedRectangle(cornerRadius: 20, style: .continuous).strokeBorder(palette.glow, lineWidth: 1.5)
                                }
                            }
                        }
                        .accessibilityAddTraits(accent == item ? .isSelected : [])
                    }
                }

                Button(tr("تطبيق", "Apply")) { Appearance.apply(accent: accent, mode: mode) }
                    .buttonStyle(PrimaryButtonStyle())
                    .disabled(!changed)
                    .opacity(changed ? 1 : 0.45)
                    .padding(.top, 14)
                Text(tr("الزمرّدي الداكن هو مظهر موجة الأصلي. «تلقائي» يتبع الوضع الفاتح أو الداكن في الآيفون.",
                        "Dark Emerald is Mawja's original look. Automatic follows your iPhone's light or dark setting."))
                    .font(.tajawal(.footnote))
                    .foregroundStyle(Brand.secondaryText)
                    .padding(.horizontal, 4)
            }
        }
    }

    private func label(_ text: String) -> some View {
        Text(text).font(.tajawal(.footnote)).foregroundStyle(Brand.secondaryText).padding(.horizontal, 4)
    }
}

/// شاشة رئيسية مصغّرة بألوان السمة المختارة
private struct AppearancePreview: View {
    let palette: Palette

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 28, style: .continuous)
        ZStack(alignment: .topLeading) {
            ZStack {
                palette.background
                RadialGradient(colors: [palette.glowTop, .clear], center: .top, startRadius: 0, endRadius: 260)
            }
            Canvas { context, size in
                WaveRibbon.draw(in: &context, size: size, phase: 0, mirrored: Lang.current == .en, stops: WaveRibbon.stops(palette))
            }
            .frame(height: 90)
            .padding(.top, 78)
            VStack(alignment: .leading, spacing: 2) {
                Text(AppText.appName).font(.tajawal(size: 30, weight: .bold)).foregroundStyle(palette.text)
                HStack(spacing: 6) {
                    Circle().fill(palette.glow).frame(width: 7, height: 7)
                    Text(tr("جاهز لاستقبال المكالمات", "Ready to receive calls")).font(.tajawal(.caption)).foregroundStyle(palette.glow)
                }
                Spacer()
                HStack(spacing: 10) {
                    ForEach(Array(["خ", "ن", "ع"].enumerated()), id: \.offset) { index, letter in
                        Text(Lang.current == .ar ? letter : ["K", "N", "A"][index])
                            .font(.tajawal(size: 15, weight: .medium))
                            .foregroundStyle(.white)
                            .frame(width: 38, height: 38)
                            .background(Brand.avatarColor(for: ["a", "b", "c"][index]), in: Circle())
                            .overlay { if index == 1 { Circle().strokeBorder(palette.glow, lineWidth: 2).padding(-4) } }
                    }
                    Spacer()
                    Image(systemName: "plus")
                        .font(.system(size: 20, weight: .medium))
                        .foregroundStyle(palette.ink)
                        .frame(width: 44, height: 44)
                        .background(RadialGradient(colors: [palette.bright, palette.glow, palette.deep],
                                                   center: UnitPoint(x: 0.35, y: 0.3), startRadius: 0, endRadius: 36), in: Circle())
                        .shadow(color: palette.glow.opacity(0.5), radius: 10)
                }
                HStack {
                    Text(tr("جهات الاتصال", "Contacts")).font(.tajawal(.subheadline, weight: .bold)).foregroundStyle(palette.text)
                    Spacer()
                    Image(systemName: "chevron.forward").font(.system(size: 12, weight: .semibold)).foregroundStyle(palette.glow)
                }
                .padding(.horizontal, 14)
                .padding(.vertical, 10)
                .background(palette.text.opacity(0.055), in: Capsule())
                .overlay(Capsule().strokeBorder(palette.glow.opacity(0.22), lineWidth: 1))
                .padding(.top, 10)
            }
            .padding(18)
        }
        .frame(height: 270)
        .clipShape(shape)
        .overlay(shape.strokeBorder(palette.glow.opacity(0.3), lineWidth: 1))
        .accessibilityHidden(true)
    }
}

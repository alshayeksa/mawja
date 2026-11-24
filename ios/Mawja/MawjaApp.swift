import SwiftUI

@main
struct MawjaApp: App {
    @StateObject private var model = AppModel()
    @Environment(\.scenePhase) private var scenePhase

    init() {
        Tajawal.applyUIKitFonts()
    }

    var body: some Scene {
        WindowGroup {
            HomeView()
                .id(model.language) // تبديل اللغة يعيد بناء الواجهة كلها بالنصوص والاتجاه الجديدين
                .environmentObject(model)
                .environment(\.layoutDirection, model.language.direction)
                .environment(\.locale, model.language.locale)
                .environment(\.font, .tajawal(.body)) // الخط الافتراضي لكل النصوص
                .tint(Brand.glow)
                .preferredColorScheme(.dark)
                .onOpenURL { model.openLink($0.absoluteString) }
                .onChange(of: scenePhase) { phase in
                    // الدعوات تصل والتطبيق في الواجهة فقط (الرنين في الخلفية مرحلة لاحقة)
                    if phase == .active { model.activate() } else if phase == .background { model.deactivate() }
                }
                .onAppear { model.activate() }
        }
    }
}

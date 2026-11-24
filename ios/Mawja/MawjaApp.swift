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
                .environmentObject(model)
                .environment(\.layoutDirection, .rightToLeft)
                .environment(\.locale, Locale(identifier: "ar"))
                .environment(\.font, .tajawal(.body)) // الخط الافتراضي لكل النصوص
                .tint(Brand.green)
                .onOpenURL { model.openLink($0.absoluteString) }
                .onChange(of: scenePhase) { phase in
                    // الدعوات تصل والتطبيق في الواجهة فقط (الرنين في الخلفية مرحلة لاحقة)
                    if phase == .active { model.activate() } else if phase == .background { model.deactivate() }
                }
                .onAppear { model.activate() }
        }
    }
}

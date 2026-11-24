import SwiftUI

@main
struct MawjaApp: App {
    @StateObject private var model = AppModel()
    @Environment(\.scenePhase) private var scenePhase

    init() {
        Tajawal.applyNavigationBarFonts()
    }

    var body: some Scene {
        WindowGroup {
            HomeView()
                .environmentObject(model)
                .environment(\.layoutDirection, .rightToLeft)
                .environment(\.locale, Locale(identifier: "ar"))
                .environment(\.font, .tajawal(.body)) // الخط الافتراضي لكل النصوص
                .onOpenURL { model.handleOpenURL($0) }
                .onChange(of: scenePhase) { phase in
                    // الدعوات تصل والتطبيق في الواجهة فقط (الرنين في الخلفية مرحلة لاحقة)
                    if phase == .active { model.activate() } else if phase == .background { model.deactivate() }
                }
                .onAppear { model.activate() }
        }
    }
}

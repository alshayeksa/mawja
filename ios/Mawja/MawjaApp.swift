import SwiftUI
import UIKit

/// يُنشئ حالة التطبيق عند التشغيل مباشرة، حتى لو شغّله النظام في الخلفية بسبب إشعار مكالمة،
/// ليُسجَّل مستقبِل الإشعارات قبل وصول الإشعار.
final class AppDelegate: NSObject, UIApplicationDelegate {
    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        Tajawal.applyUIKitFonts()
        _ = AppModel.shared
        return true
    }
}

@main
struct MawjaApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    @StateObject private var model = AppModel.shared
    @Environment(\.scenePhase) private var scenePhase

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
                    if phase == .active { model.activate() } else if phase == .background { model.deactivate() }
                }
                .onAppear { model.activate() }
        }
    }
}

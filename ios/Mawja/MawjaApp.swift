import Intents
import SwiftUI
import UIKit
import UserNotifications

/// يُنشئ حالة التطبيق عند التشغيل مباشرة، حتى لو شغّله النظام في الخلفية بسبب إشعار مكالمة،
/// ليُسجَّل مستقبِل الإشعارات قبل وصول الإشعار.
final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        Tajawal.applyUIKitFonts()
        UNUserNotificationCenter.current().delegate = self
        _ = AppModel.shared
        return true
    }

    /// رمز الإشعارات العادية (لإشعار رسائل المحادثة)
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        let token = deviceToken.map { String(format: "%02x", $0) }.joined()
        Task { @MainActor in AppModel.shared.setAlertToken(token) }
    }

    /// التطبيق مفتوح: الرسالة تظهر داخله، فلا نعرض إشعارها فوقه
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([])
    }

    /// ضغط المستخدم على إشعار رسالة: نفتح محادثة مرسلها
    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                withCompletionHandler completionHandler: @escaping () -> Void) {
        if let from = response.notification.request.content.userInfo["from"] as? String {
            Task { @MainActor in AppModel.shared.chatToOpen = from }
        }
        completionHandler()
    }
}

@main
struct MawjaApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    @StateObject private var model = AppModel.shared
    @Environment(\.scenePhase) private var scenePhase
    @AppStorage(Appearance.accentKey) private var accent = ThemeAccent.emerald.rawValue

    var body: some Scene {
        WindowGroup {
            HomeView()
                .id("\(model.language)-\(accent)") // تبديل اللغة أو لون المظهر يعيد بناء الواجهة كلها
                .environmentObject(model)
                .environment(\.layoutDirection, model.language.direction)
                .environment(\.locale, model.language.locale)
                .environment(\.font, .tajawal(.body)) // الخط الافتراضي لكل النصوص
                .tint(Brand.glow)
                .onOpenURL { model.open($0) }
                // زر الفيديو في شاشة اتصال النظام
                .onContinueUserActivity("INStartVideoCallIntent") { _ in model.openedForVideo() }
                .onContinueUserActivity("INStartCallIntent") { activity in
                    if (activity.interaction?.intent as? INStartCallIntent)?.callCapability == .videoCall { model.openedForVideo() }
                }
                .onChange(of: scenePhase) { phase in
                    if phase == .active { Appearance.applyWindowStyle(); model.activate() } else if phase == .background { model.deactivate() }
                }
                .onAppear { Appearance.applyWindowStyle(); model.activate() } // الوضع الفاتح أو الداكن على النافذة
        }
    }
}

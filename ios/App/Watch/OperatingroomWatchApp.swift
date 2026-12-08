import SwiftUI
import UserNotifications
import WatchKit

/// Aplikace pro Apple Watch. Upozornění, která iPhone přeposílá na hodinky, ukazuje
/// ve vlastním vzhledu (RoomNotificationController) i bez spárování. Po spárování
/// kódem z aplikace (WatchStore) ukazuje fáze sálů a umí posunout sál na další fázi.
@main
struct OperatingroomWatchApp: App {
    @WKApplicationDelegateAdaptor(WatchAppDelegate.self) private var appDelegate

    var body: some Scene {
        WindowGroup {
            WatchRootView()
        }
        WKNotificationScene(controller: RoomNotificationController.self, category: RoomNotificationContent.category)
    }
}

final class WatchAppDelegate: NSObject, WKApplicationDelegate {
    private let notificationHandler = NotificationTapHandler()

    func applicationDidFinishLaunching() {
        UNUserNotificationCenter.current().delegate = notificationHandler
        #if DEBUG && targetEnvironment(simulator)
        // Jen pro zkoušku v simulátoru (xcrun simctl push). Na skutečných hodinkách
        // přeposílá upozornění iPhone podle svého oprávnění a hodinky se neptají.
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { _, _ in }
        #endif
    }
}

/// Poslední upozornění, na které uživatel klepnul. Drží se jen v paměti hodinek.
@MainActor
final class LastNotificationStore: ObservableObject {
    static let shared = LastNotificationStore()
    @Published var content: RoomNotificationContent?
}

final class NotificationTapHandler: NSObject, UNUserNotificationCenterDelegate {
    // Klepnutí na upozornění otevře aplikaci a ukáže v ní totéž upozornění.
    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse
    ) async {
        guard response.notification.request.content.categoryIdentifier == RoomNotificationContent.category else { return }
        let content = RoomNotificationContent(notification: response.notification)
        await MainActor.run { LastNotificationStore.shared.content = content }
    }

    // Upozornění, které přijde při otevřené aplikaci, se ukáže jako obvykle.
    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification
    ) async -> UNNotificationPresentationOptions {
        [.banner, .list, .sound]
    }
}

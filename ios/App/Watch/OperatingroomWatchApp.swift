import SwiftUI
import UserNotifications
import WatchKit

/// Aplikace pro Apple Watch. Nemá přihlášení ani vlastní data: zobrazuje upozornění,
/// která iPhone přeposílá na hodinky, ve vlastním vzhledu (RoomNotificationController).
@main
struct OperatingroomWatchApp: App {
    @WKApplicationDelegateAdaptor(WatchAppDelegate.self) private var appDelegate

    var body: some Scene {
        WindowGroup {
            HomeView()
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

struct HomeView: View {
    @ObservedObject private var store = LastNotificationStore.shared

    var body: some View {
        ScrollView {
            if let content = store.content {
                RoomNotificationCard(content: content)
            } else {
                VStack(alignment: .leading, spacing: 8) {
                    Image(systemName: "bell.badge.fill")
                        .font(.title2)
                        .foregroundStyle(.white)
                        .accessibilityHidden(true)
                    Text("Upozornění ze sálů")
                        .font(.headline)
                    Text("Sály a fáze si vyberete v aplikaci Operatingroom Manager na iPhonu, v části Upozornění. Hodinky je ukážou, když je iPhone zamčený.")
                        .font(.footnote)
                        .foregroundStyle(.white.opacity(0.75))
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
    }
}

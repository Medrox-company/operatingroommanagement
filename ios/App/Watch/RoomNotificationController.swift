import SwiftUI
import UserNotifications
import WatchKit

/// Vlastní vzhled upozornění ze sálu na hodinkách (podrobný pohled po zvednutí zápěstí).
/// Systém ho použije pro upozornění s kategorií `RoomNotificationContent.category`,
/// včetně upozornění, která na hodinky přeposílá zamčený iPhone.
final class RoomNotificationController: WKUserNotificationHostingController<RoomNotificationCard> {
    private var content = RoomNotificationContent(roomName: "", label: "", kind: "", phaseColor: nil, date: nil)

    override var body: RoomNotificationCard {
        RoomNotificationCard(content: content)
    }

    override func didReceive(_ notification: UNNotification) {
        content = RoomNotificationContent(notification: notification)
    }
}

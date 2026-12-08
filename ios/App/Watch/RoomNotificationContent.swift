import Foundation
import SwiftUI
import UserNotifications

/// Obsah upozornění ze sálu tak, jak ho posílá server (lib/apns.ts → apnsPayload).
/// Zpráva nikdy neobsahuje údaje o pacientovi: jen název sálu, název fáze nebo události,
/// druh události a barvu fáze z nastavení nemocnice.
struct RoomNotificationContent: Equatable, Sendable {
    /// Kategorie, podle které hodinky použijí vlastní vzhled.
    /// Musí se shodovat s `APNS_ROOM_EVENT_CATEGORY` v lib/apns.ts.
    static let category = "MEDROX_ROOM_EVENT"

    /// Neutrální barva, stejná jako `NEUTRAL_PHASE_COLOR` v lib/mobile-room-phase-visual.ts.
    static let neutralHex = "#7890A8"
    static let emergencyHex = "#FF3B30"
    static let limitHex = "#FF9F0A"

    enum Tone: Equatable, Sendable {
        case phase
        case emergency
        case limit
        case other
    }

    let roomName: String
    let label: String
    let kind: String
    let phaseColorHex: String?
    let date: Date?

    init(roomName: String, label: String, kind: String, phaseColor: String?, date: Date?) {
        self.roomName = roomName
        self.label = label
        self.kind = kind
        self.phaseColorHex = phaseColor.flatMap(RGBColor.init(hex:)) == nil ? nil : phaseColor
        self.date = date
    }

    init(notification: UNNotification) {
        let content = notification.request.content
        self.init(
            roomName: content.title,
            label: content.body,
            kind: content.userInfo["kind"] as? String ?? "",
            phaseColor: content.userInfo["phaseColor"] as? String,
            date: notification.date
        )
    }

    var tone: Tone {
        switch kind {
        case "phase": return .phase
        case "emergency_on": return .emergency
        case "time_limit", "phase_limit", "working_hours", "expected_overtime": return .limit
        default: return .other
        }
    }

    /// Barva fáze z nastavení nemocnice; u ostatních událostí barva podle závažnosti.
    var accent: RGBColor {
        let hex: String
        switch tone {
        case .phase: hex = phaseColorHex ?? Self.neutralHex
        case .emergency: hex = Self.emergencyHex
        case .limit: hex = Self.limitHex
        case .other: hex = Self.neutralHex
        }
        return RGBColor(hex: hex) ?? RGBColor(hex: Self.neutralHex)!
    }

    var symbolName: String {
        switch tone {
        case .phase: return "arrow.right.circle.fill"
        case .emergency: return "exclamationmark.triangle.fill"
        case .limit: return "clock.fill"
        case .other: return "bell.fill"
        }
    }
}

/// Barva zadaná jako #RRGGBB s výběrem čitelné barvy písma (kontrast alespoň 4,5:1).
struct RGBColor: Equatable, Sendable {
    let red: Double
    let green: Double
    let blue: Double

    init?(hex: String) {
        let trimmed = hex.trimmingCharacters(in: .whitespaces)
        guard trimmed.count == 7, trimmed.hasPrefix("#"),
              trimmed.dropFirst().allSatisfy(\.isHexDigit),
              let value = UInt32(trimmed.dropFirst(), radix: 16) else { return nil }
        red = Double((value >> 16) & 0xFF) / 255
        green = Double((value >> 8) & 0xFF) / 255
        blue = Double(value & 0xFF) / 255
    }

    var color: Color { Color(red: red, green: green, blue: blue) }

    /// Relativní jas podle WCAG 2.x.
    var luminance: Double {
        func channel(_ value: Double) -> Double {
            value <= 0.03928 ? value / 12.92 : pow((value + 0.055) / 1.055, 2.4)
        }
        return 0.2126 * channel(red) + 0.7152 * channel(green) + 0.0722 * channel(blue)
    }

    /// Bílé, nebo černé písmo podle toho, které má na této barvě vyšší kontrast.
    var prefersDarkText: Bool {
        let withWhite = 1.05 / (luminance + 0.05)
        let withBlack = (luminance + 0.05) / 0.05
        return withBlack > withWhite
    }

    var readableText: Color { prefersDarkText ? .black : .white }
}

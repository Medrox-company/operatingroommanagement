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
    /// Druh fáze podle jejího názvu (lib/mobile-room-phase-visual.ts), jen pro ikonu.
    let phaseKind: String?
    /// Ikona statusu z nastavení nemocnice (název ikony Lucide), záloha pro fáze, které název nepozná.
    let phaseIcon: String?
    let date: Date?

    init(roomName: String, label: String, kind: String, phaseColor: String?, phaseKind: String? = nil, phaseIcon: String? = nil, date: Date?) {
        self.roomName = roomName
        self.label = label
        self.kind = kind
        self.phaseColorHex = phaseColor.flatMap(RGBColor.init(hex:)) == nil ? nil : phaseColor
        self.phaseKind = phaseKind
        self.phaseIcon = phaseIcon
        self.date = date
    }

    init(notification: UNNotification) {
        let content = notification.request.content
        self.init(
            roomName: content.title,
            label: content.body,
            kind: content.userInfo["kind"] as? String ?? "",
            phaseColor: content.userInfo["phaseColor"] as? String,
            phaseKind: content.userInfo["phaseKind"] as? String,
            phaseIcon: content.userInfo["phaseIcon"] as? String,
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

    /// Tematická ikona statusu nebo události. U fáze rozhoduje její název stejně jako
    /// u ikony na kartě sálu v mobilní aplikaci (MobileRoomOrbit); fázi, kterou název
    /// nepozná, zastoupí ikona z nastavení nemocnice.
    var symbolName: String {
        guard tone == .phase else { return Self.eventSymbols[kind] ?? "bell.fill" }
        if let kind = phaseKind, let symbol = Self.phaseKindSymbols[kind] { return symbol }
        if let icon = phaseIcon, let symbol = Self.configuredIconSymbols[icon] { return symbol }
        return "arrow.right.circle.fill"
    }

    static let phaseKindSymbols: [String: String] = [
        "ready": "checkmark.circle.fill",
        "preparation": "cross.case.fill",
        "arrival": "bed.double.fill",
        "anesthesia": "syringe.fill",
        "anesthesia-end": "waveform.path.ecg",
        "surgery": "scissors",
        "surgery-end": "list.clipboard.fill",
        "departure": "bed.double.fill",
        "handover": "person.2.fill",
        "cleaning": "bubbles.and.sparkles.fill",
        "documentation": "doc.text.fill",
    ]

    /// Ikony Lucide z nastavení statusů převedené na SF Symbols.
    static let configuredIconSymbols: [String: String] = [
        "check-circle": "checkmark.circle.fill",
        "check-circle-2": "checkmark.circle.fill",
        "circle-check": "checkmark.circle.fill",
        "check": "checkmark.circle.fill",
        "truck": "bed.double.fill",
        "bed": "bed.double.fill",
        "bed-single": "bed.double.fill",
        "bed-double": "bed.double.fill",
        "heart-pulse": "waveform.path.ecg",
        "heart": "heart.fill",
        "scissors": "scissors",
        "syringe": "syringe.fill",
        "stethoscope": "stethoscope",
        "sparkles": "bubbles.and.sparkles.fill",
        "brush": "bubbles.and.sparkles.fill",
        "phone": "phone.fill",
        "phone-call": "phone.fill",
        "user-check": "person.fill.checkmark",
        "user": "person.fill",
        "users": "person.2.fill",
        "hand-helping": "person.2.fill",
        "pause": "pause.circle.fill",
        "pause-circle": "pause.circle.fill",
        "shield-alert": "exclamationmark.shield.fill",
        "shield-check": "checkmark.shield.fill",
        "clipboard-check": "list.clipboard.fill",
        "clipboard-list": "list.clipboard.fill",
        "clipboard": "list.clipboard.fill",
        "file-text": "doc.text.fill",
        "clock": "clock.fill",
        "timer": "timer",
        "door-open": "door.left.hand.open",
        "lock": "lock.fill",
        "bell": "bell.fill",
        "alert-triangle": "exclamationmark.triangle.fill",
        "triangle-alert": "exclamationmark.triangle.fill",
    ]

    /// Provozní události (PUSH_EVENTS v lib/push-preferences.ts).
    static let eventSymbols: [String: String] = [
        "hygiene_on": "exclamationmark.shield.fill",
        "hygiene_off": "checkmark.shield.fill",
        "patient_called": "phone.fill",
        "patient_arrived": "bed.double.fill",
        "pause_on": "pause.circle.fill",
        "pause_off": "play.circle.fill",
        "time_limit": "clock.fill",
        "phase_limit": "timer",
        "working_hours": "moon.fill",
        "expected_overtime": "hourglass",
        "late_surgeon": "person.badge.clock.fill",
        "late_anesthesiologist": "person.badge.clock.fill",
        "late_arrival": "clock.badge.exclamationmark.fill",
        "patient_not_ready": "person.fill.xmark",
        "emergency_on": "exclamationmark.triangle.fill",
        "emergency_off": "checkmark.circle.fill",
        "room_locked": "lock.fill",
        "room_unlocked": "lock.open.fill",
        "room_message": "message.fill",
        "other": "bell.fill",
    ]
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

    /// Tatáž barva zesvětlená tak, aby na černém pozadí měla kontrast alespoň 4,5:1.
    /// Světlé barvy zůstanou beze změny, tmavé (např. tmavě modrá) se přimíchají k bílé.
    var onBlack: RGBColor {
        var mixed = self
        var step = 0.0
        while (mixed.luminance + 0.05) / 0.05 < 4.5 && step < 1 {
            step += 0.05
            mixed = RGBColor(red: red + (1 - red) * step, green: green + (1 - green) * step, blue: blue + (1 - blue) * step)
        }
        return mixed
    }

    init(red: Double, green: Double, blue: Double) {
        self.red = red
        self.green = green
        self.blue = blue
    }
}

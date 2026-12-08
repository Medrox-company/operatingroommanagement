import Foundation
import WatchKit

/// Stav aplikace hodinek: párování, přehled sálů a přechod na další fázi.
/// Data o sálech se drží jen v paměti a vždy pocházejí ze serveru.
@MainActor
final class WatchStore: ObservableObject {
    static let shared = WatchStore()

    enum Mode: Equatable {
        case unpaired
        case pairing(code: String, expiresAt: Date?)
        case paired
    }

    @Published private(set) var mode: Mode
    @Published private(set) var rooms: [WatchAPI.Room] = []
    @Published private(set) var hospitalName: String?
    @Published private(set) var userName: String?
    @Published private(set) var lastUpdated: Date?
    @Published private(set) var isLoading = false
    @Published var message: String?

    private var pairingTask: Task<Void, Never>?
    private var refreshTask: Task<Void, Never>?

    init() {
        mode = WatchKeychain.read() == nil ? .unpaired : .paired
    }

    // MARK: Párování

    func beginPairing() {
        pairingTask?.cancel()
        message = nil
        pairingTask = Task { [weak self] in
            do {
                let start = try await WatchAPI.startPairing()
                guard let self, !Task.isCancelled else { return }
                let expiresAt = WatchAPI.date(start.expiresAt)
                self.mode = .pairing(code: start.code, expiresAt: expiresAt)
                await self.waitForConfirmation(pollSecret: start.pollSecret, expiresAt: expiresAt)
            } catch {
                self?.message = (error as? WatchAPI.Failure)?.text ?? "Kód nelze získat. Zkuste to znovu."
            }
        }
    }

    func cancelPairing() {
        pairingTask?.cancel()
        pairingTask = nil
        if case .pairing = mode { mode = .unpaired }
    }

    private func waitForConfirmation(pollSecret: String, expiresAt: Date?) async {
        while !Task.isCancelled {
            try? await Task.sleep(nanoseconds: 3_000_000_000)
            if Task.isCancelled { return }
            if let expiresAt, expiresAt <= Date() {
                mode = .unpaired
                message = "Kód vypršel. Zobrazte nový."
                return
            }
            do {
                guard let result = try await WatchAPI.pollPairing(pollSecret: pollSecret), let token = result.token else { continue }
                WatchKeychain.save(token)
                userName = result.userName
                hospitalName = result.hospitalName
                mode = .paired
                message = nil
                WKInterfaceDevice.current().play(.success)
                await refresh()
                return
            } catch WatchAPI.Failure.offline {
                continue
            } catch {
                mode = .unpaired
                message = (error as? WatchAPI.Failure)?.text ?? "Párování teď není dostupné."
                return
            }
        }
    }

    func unpair() async {
        refreshTask?.cancel()
        if let token = WatchKeychain.read() { await WatchAPI.unpair(token: token) }
        WatchKeychain.delete()
        rooms = []
        hospitalName = nil
        userName = nil
        lastUpdated = nil
        message = nil
        mode = .unpaired
    }

    // MARK: Sály

    /// Obnovuje přehled, dokud je aplikace na obrazovce.
    func startAutoRefresh() {
        refreshTask?.cancel()
        refreshTask = Task { [weak self] in
            while !Task.isCancelled {
                guard let self, self.mode == .paired else { return }
                await self.refresh()
                try? await Task.sleep(nanoseconds: 15_000_000_000)
            }
        }
    }

    func stopAutoRefresh() {
        refreshTask?.cancel()
        refreshTask = nil
    }

    func refresh() async {
        guard let token = WatchKeychain.read() else {
            mode = .unpaired
            return
        }
        isLoading = true
        defer { isLoading = false }
        do {
            let response = try await WatchAPI.rooms(token: token)
            rooms = response.rooms
            hospitalName = response.hospitalName
            userName = response.userName
            lastUpdated = Date()
            message = nil
        } catch let failure as WatchAPI.Failure {
            handle(failure)
        } catch {
            message = WatchAPI.Failure.offline.text
        }
    }

    func room(id: String) -> WatchAPI.Room? {
        rooms.first { $0.id == id }
    }

    /// Přechod na další fázi. Vrací chybu k zobrazení, nebo nil po úspěchu.
    func advance(_ room: WatchAPI.Room) async -> String? {
        guard let token = WatchKeychain.read() else {
            mode = .unpaired
            return "Spárujte hodinky znovu."
        }
        do {
            let updated = try await WatchAPI.advance(token: token, room: room)
            replace(updated)
            WKInterfaceDevice.current().play(.success)
            return nil
        } catch let failure as WatchAPI.Failure {
            if case .conflict(_, let fresh?) = failure { replace(fresh) }
            WKInterfaceDevice.current().play(.failure)
            if case .unpaired = failure { handle(failure) }
            return failure.text
        } catch {
            return WatchAPI.Failure.offline.text
        }
    }

    private func replace(_ room: WatchAPI.Room) {
        if let index = rooms.firstIndex(where: { $0.id == room.id }) { rooms[index] = room }
    }

    private func handle(_ failure: WatchAPI.Failure) {
        if case .unpaired(let text) = failure {
            WatchKeychain.delete()
            refreshTask?.cancel()
            rooms = []
            mode = .unpaired
            message = text
        } else {
            message = failure.text
        }
    }
}

extension WatchAPI.Room {
    /// Barva a ikona fáze stejně jako u upozornění (RoomNotificationContent).
    var visual: RoomNotificationContent {
        RoomNotificationContent(
            roomName: name,
            label: phase?.name ?? "",
            kind: "phase",
            phaseColor: phase?.color,
            phaseKind: phase?.kind,
            phaseIcon: phase?.icon,
            date: nil
        )
    }

    var phaseStart: Date? { WatchAPI.date(phaseStartedAt) }
}

extension WatchAPI.Phase {
    var visual: RoomNotificationContent {
        RoomNotificationContent(roomName: "", label: name, kind: "phase", phaseColor: color, phaseKind: kind, phaseIcon: icon, date: nil)
    }
}

import Foundation
import Security

/// Komunikace hodinek se serverem (app/api/watch). Hodinky nemají přihlašovací
/// údaje: spárují se kódem a dál posílají jen vlastní klíč z Klíčenky.
enum WatchAPI {
    static let productionBaseURL = URL(string: "https://www.operatingroom.eu")!

    static var baseURL: URL {
        #if DEBUG && targetEnvironment(simulator)
        // Jen pro zkoušku v simulátoru proti místnímu serveru se smyšlenými daty:
        // xcrun simctl spawn <hodinky> defaults write operatingroom.eu.watchkitapp WatchAPIBaseURL http://127.0.0.1:4010
        if let override = UserDefaults.standard.string(forKey: "WatchAPIBaseURL"), let url = URL(string: override) {
            return url
        }
        #endif
        return productionBaseURL
    }

    struct PairingStart: Decodable {
        let code: String
        let pollSecret: String
        let expiresAt: String
    }

    struct PairingPoll: Decodable {
        let status: String?
        let token: String?
        let userName: String?
        let hospitalName: String?
        let expiresAt: String?
        let error: String?
    }

    struct Phase: Decodable, Equatable {
        let name: String
        let color: String?
        let kind: String
        let icon: String?
    }

    struct Room: Decodable, Equatable, Identifiable {
        let id: String
        let name: String
        let stepIndex: Int
        let stepCount: Int
        let stateRevision: Int?
        let phase: Phase?
        let nextPhase: Phase?
        let phaseStartedAt: String?
        let isPaused: Bool
        let isLocked: Bool
        let isEmergency: Bool
        let canAdvance: Bool
        let blockedReason: String?
    }

    struct RoomsResponse: Decodable {
        let serverTime: String?
        let userName: String?
        let hospitalName: String?
        let rooms: [Room]
    }

    struct AdvanceResponse: Decodable {
        let room: Room?
        let error: String?
        let reason: String?
    }

    struct ErrorResponse: Decodable {
        let error: String?
        let reason: String?
    }

    enum Failure: Error, Equatable {
        /// Klíč neplatí (odpojené hodinky, změněný účet, konec platnosti): spárovat znovu.
        case unpaired(String)
        /// Sál se mezitím změnil nebo přechod nejde; server poslal aktuální stav.
        case conflict(String, Room?)
        case message(String)
        case offline

        var text: String {
            switch self {
            case .unpaired(let text), .message(let text): return text
            case .conflict(let text, _): return text
            case .offline: return "Server je nedostupný. Zkontrolujte připojení."
            }
        }
    }

    private static let session: URLSession = {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.timeoutIntervalForRequest = 15
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        configuration.httpCookieStorage = nil
        return URLSession(configuration: configuration)
    }()

    private static func request(_ path: String, method: String = "GET", token: String? = nil, body: [String: Any]? = nil) -> URLRequest {
        var request = URLRequest(url: baseURL.appendingPathComponent(path))
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let token { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        if let body {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try? JSONSerialization.data(withJSONObject: body)
        }
        return request
    }

    private static func send(_ request: URLRequest) async throws -> (Data, Int) {
        do {
            let (data, response) = try await session.data(for: request)
            return (data, (response as? HTTPURLResponse)?.statusCode ?? 0)
        } catch {
            throw Failure.offline
        }
    }

    private static func errorText(_ data: Data, fallback: String) -> String {
        (try? JSONDecoder().decode(ErrorResponse.self, from: data))?.error ?? fallback
    }

    static func startPairing() async throws -> PairingStart {
        let (data, status) = try await send(request("api/watch/pair/start", method: "POST", body: [:]))
        guard status == 201, let start = try? JSONDecoder().decode(PairingStart.self, from: data) else {
            throw Failure.message(errorText(data, fallback: "Kód nelze získat. Zkuste to znovu."))
        }
        return start
    }

    /// Stav párování: `nil` = uživatel kód ještě nepotvrdil.
    static func pollPairing(pollSecret: String) async throws -> PairingPoll? {
        let (data, status) = try await send(request("api/watch/pair/poll", method: "POST", body: ["pollSecret": pollSecret]))
        let poll = try? JSONDecoder().decode(PairingPoll.self, from: data)
        switch status {
        case 202: return nil
        case 200 where poll?.token != nil: return poll
        case 410: throw Failure.unpaired(poll?.error ?? "Kód vypršel. Zobrazte nový.")
        default: throw Failure.message(poll?.error ?? "Párování teď není dostupné.")
        }
    }

    static func rooms(token: String) async throws -> RoomsResponse {
        let (data, status) = try await send(request("api/watch/rooms", token: token))
        if status == 401 { throw Failure.unpaired(errorText(data, fallback: "Spárujte hodinky znovu.")) }
        guard status == 200, let rooms = try? JSONDecoder().decode(RoomsResponse.self, from: data) else {
            throw Failure.message(errorText(data, fallback: "Sály teď nelze načíst."))
        }
        return rooms
    }

    static func advance(token: String, room: Room) async throws -> Room {
        guard let revision = room.stateRevision else { throw Failure.message("Sál nelze z hodinek bezpečně změnit.") }
        let body: [String: Any] = ["roomId": room.id, "fromIndex": room.stepIndex, "stateRevision": revision]
        let (data, status) = try await send(request("api/watch/advance", method: "POST", token: token, body: body))
        let decoded = try? JSONDecoder().decode(AdvanceResponse.self, from: data)
        switch status {
        case 200:
            guard let updated = decoded?.room else { throw Failure.message("Server změnu nepotvrdil.") }
            return updated
        case 401: throw Failure.unpaired(decoded?.error ?? "Spárujte hodinky znovu.")
        case 409: throw Failure.conflict(decoded?.error ?? "Sál se mezitím změnil.", decoded?.room)
        default: throw Failure.message(decoded?.error ?? "Fázi teď nelze změnit. Zkuste to znovu.")
        }
    }

    /// Odpojení z hodinek: klíč přestane platit i na serveru.
    static func unpair(token: String) async {
        _ = try? await send(request("api/watch/device", method: "DELETE", token: token))
    }

    static func date(_ value: String?) -> Date? {
        guard let value else { return nil }
        let fractional = ISO8601DateFormatter()
        fractional.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return fractional.date(from: value) ?? ISO8601DateFormatter().date(from: value)
    }
}

/// Klíč hodinek v Klíčence. Přístupný jen po prvním odemčení hodinek a jen na nich.
enum WatchKeychain {
    private static let service = "eu.operatingroom.watch"
    private static let account = "device-token"

    static func read() -> String? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]
        var item: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess, let data = item as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    static func save(_ token: String) {
        delete()
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
            kSecValueData as String: Data(token.utf8),
        ]
        SecItemAdd(query as CFDictionary, nil)
    }

    static func delete() {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
        SecItemDelete(query as CFDictionary)
    }
}

import SwiftUI

/// Hlavní obrazovka hodinek: bez spárování nabídne kód, po spárování přehled sálů.
struct WatchRootView: View {
    @ObservedObject private var store = WatchStore.shared
    @ObservedObject private var notifications = LastNotificationStore.shared
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        Group {
            if store.mode == .paired {
                RoomsListView()
            } else {
                PairingView()
            }
        }
        .onAppear { if scenePhase == .active { store.startAutoRefresh() } }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { store.startAutoRefresh() } else { store.stopAutoRefresh() }
        }
        .onChange(of: store.mode) { _, mode in
            if mode == .paired, scenePhase == .active { store.startAutoRefresh() }
        }
        .sheet(isPresented: Binding(
            get: { notifications.content != nil },
            set: { if !$0 { notifications.content = nil } }
        )) {
            if let content = notifications.content {
                ScrollView { RoomNotificationCard(content: content) }
            }
        }
    }
}

// MARK: - Párování

struct PairingView: View {
    @ObservedObject private var store = WatchStore.shared

    var body: some View {
        ScrollView {
            VStack(spacing: 10) {
                Image(systemName: "applewatch.radiowaves.left.and.right")
                    .font(.system(size: 30, weight: .semibold))
                    .foregroundStyle(.white)
                    .accessibilityHidden(true)

                if case .pairing(let code, let expiresAt) = store.mode {
                    Text(Self.grouped(code))
                        .font(.system(size: 34, weight: .bold, design: .rounded).monospacedDigit())
                        .foregroundStyle(.white)
                        .lineLimit(1)
                        .minimumScaleFactor(0.6)
                        .accessibilityLabel("Kód \(code.map(String.init).joined(separator: " "))")
                    Text("Zadejte kód v aplikaci Operatingroom na iPhonu: Upozornění → Apple Watch.")
                        .font(.footnote)
                        .foregroundStyle(.white.opacity(0.8))
                        .multilineTextAlignment(.center)
                    HStack(spacing: 6) {
                        ProgressView().frame(width: 18, height: 18)
                        Text("Čekám na potvrzení")
                            .font(.footnote)
                            .foregroundStyle(.white.opacity(0.75))
                    }
                    if let expiresAt {
                        Text("Platí do \(expiresAt, style: .time)")
                            .font(.caption2)
                            .foregroundStyle(.white.opacity(0.7))
                    }
                    Button("Zrušit", role: .cancel) { store.cancelPairing() }
                } else {
                    Text("Ovládání sálů")
                        .font(.headline)
                    Text("Spárované hodinky ukážou fáze sálů a mohou posunout sál na další fázi.")
                        .font(.footnote)
                        .foregroundStyle(.white.opacity(0.8))
                        .multilineTextAlignment(.center)
                    Button {
                        store.beginPairing()
                    } label: {
                        Label("Zobrazit kód", systemImage: "number")
                    }
                    .tint(.blue)
                    Text("Upozornění ze sálů chodí i bez spárování, podle nastavení na iPhonu.")
                        .font(.caption2)
                        .foregroundStyle(.white.opacity(0.7))
                        .multilineTextAlignment(.center)
                }

                if let message = store.message {
                    Text(message)
                        .font(.footnote)
                        .foregroundStyle(Color(red: 1, green: 0.62, blue: 0.6))
                        .multilineTextAlignment(.center)
                        .accessibilityAddTraits(.updatesFrequently)
                }
            }
            .frame(maxWidth: .infinity)
            .padding(.horizontal, 4)
        }
    }

    static func grouped(_ code: String) -> String {
        guard code.count == 6 else { return code }
        return "\(code.prefix(3)) \(code.suffix(3))"
    }
}

// MARK: - Přehled sálů

struct RoomsListView: View {
    @ObservedObject private var store = WatchStore.shared
    @State private var confirmUnpair = false

    var body: some View {
        NavigationStack {
            List {
                if store.rooms.isEmpty {
                    if store.isLoading || store.lastUpdated == nil && store.message == nil {
                        ProgressView().frame(maxWidth: .infinity)
                    } else {
                        Text(store.message ?? "Nemocnice zatím nemá žádné sály.")
                            .font(.footnote)
                            .foregroundStyle(.white.opacity(0.8))
                    }
                } else {
                    if let message = store.message {
                        Text(message)
                            .font(.footnote)
                            .foregroundStyle(Color(red: 1, green: 0.62, blue: 0.6))
                    }
                    ForEach(store.rooms) { room in
                        NavigationLink(value: room.id) { RoomRow(room: room) }
                            .listRowBackground(
                                RoundedRectangle(cornerRadius: 14, style: .continuous)
                                    .fill(room.visual.accent.color.opacity(0.22))
                            )
                    }
                }

                Section {
                    VStack(alignment: .leading, spacing: 2) {
                        if let hospital = store.hospitalName { Text(hospital).font(.footnote) }
                        if let user = store.userName { Text(user).font(.caption2).foregroundStyle(.white.opacity(0.7)) }
                        if let updated = store.lastUpdated {
                            Text("Aktualizováno \(updated, style: .time)")
                                .font(.caption2)
                                .foregroundStyle(.white.opacity(0.7))
                        }
                    }
                    Button("Odpojit hodinky", role: .destructive) { confirmUnpair = true }
                }
            }
            .navigationTitle("Sály")
            .navigationDestination(for: String.self) { id in RoomDetailView(roomId: id) }
            .refreshable { await store.refresh() }
            .confirmationDialog("Odpojit hodinky?", isPresented: $confirmUnpair, titleVisibility: .visible) {
                Button("Odpojit", role: .destructive) { Task { await store.unpair() } }
                Button("Zrušit", role: .cancel) {}
            } message: {
                Text("Hodinky přestanou ukazovat sály. Upozornění z iPhonu chodí dál.")
            }
        }
    }
}

struct RoomRow: View {
    let room: WatchAPI.Room

    var body: some View {
        let visual = room.visual
        HStack(spacing: 8) {
            Image(systemName: visual.symbolName)
                .font(.system(size: 20, weight: .semibold))
                .foregroundStyle(visual.accent.onBlack.color)
                .frame(width: 26)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 1) {
                HStack(spacing: 4) {
                    // Název sálu vždy na jednom řádku: dlouhý se zmenší, nerozdělí.
                    Text(room.name)
                        .font(.system(size: 16, weight: .semibold, design: .rounded))
                        .lineLimit(1)
                        .minimumScaleFactor(0.45)
                        .allowsTightening(true)
                    RoomStateIcons(room: room)
                }
                Text(room.phase?.name ?? "Bez fáze")
                    .font(.footnote)
                    .foregroundStyle(.white.opacity(0.85))
                    .lineLimit(1)
                    .minimumScaleFactor(0.75)
                if let start = room.phaseStart {
                    Text(start, style: .timer)
                        .font(.caption2.monospacedDigit())
                        .foregroundStyle(.white.opacity(0.7))
                }
            }
        }
        .padding(.vertical, 2)
        .accessibilityElement(children: .combine)
    }
}

/// Akutní stav, pauza a zámek jako malé ikony vedle názvu sálu.
struct RoomStateIcons: View {
    let room: WatchAPI.Room

    var body: some View {
        HStack(spacing: 3) {
            if room.isEmergency {
                Image(systemName: "exclamationmark.triangle.fill")
                    .foregroundStyle(Color(red: 1, green: 0.27, blue: 0.23))
                    .accessibilityLabel("Akutní")
            }
            if room.isPaused {
                Image(systemName: "pause.circle.fill")
                    .foregroundStyle(Color(red: 0.4, green: 0.85, blue: 0.95))
                    .accessibilityLabel("Pozastaveno")
            }
            if room.isLocked {
                Image(systemName: "lock.fill")
                    .foregroundStyle(Color(red: 0.98, green: 0.75, blue: 0.14))
                    .accessibilityLabel("Zamčeno")
            }
        }
        .font(.system(size: 12, weight: .semibold))
    }
}

// MARK: - Detail sálu a další fáze

struct RoomDetailView: View {
    let roomId: String
    @ObservedObject private var store = WatchStore.shared
    @State private var confirming = false
    @State private var busy = false
    @State private var feedback: String?

    var body: some View {
        ScrollView {
            if let room = store.room(id: roomId) {
                VStack(spacing: 10) {
                    RoomPhaseCard(room: room)
                    if let next = room.nextPhase, room.canAdvance {
                        NextPhaseButton(next: next, busy: busy) {
                            feedback = nil
                            confirming = true
                        }
                            .disabled(busy)
                    } else if let reason = Self.blockedText(room.blockedReason) {
                        Text(reason)
                            .font(.footnote)
                            .foregroundStyle(.white.opacity(0.85))
                            .multilineTextAlignment(.center)
                    }
                    if let feedback {
                        Text(feedback)
                            .font(.footnote)
                            .foregroundStyle(Color(red: 1, green: 0.62, blue: 0.6))
                            .multilineTextAlignment(.center)
                    }
                }
                .confirmationDialog("Posunout sál?", isPresented: $confirming, titleVisibility: .visible) {
                    Button("Potvrdit") { Task { await advance(room) } }
                    Button("Zrušit", role: .cancel) {}
                } message: {
                    Text("\(room.name): \(room.phase?.name ?? "") → \(room.nextPhase?.name ?? "")")
                }
            } else {
                Text("Sál už není v přehledu.")
                    .font(.footnote)
            }
        }
        .navigationTitle("Sál")
    }

    private func advance(_ room: WatchAPI.Room) async {
        busy = true
        feedback = await store.advance(room)
        busy = false
    }

    static func blockedText(_ reason: String?) -> String? {
        switch reason {
        case "paused": return "Sál je pozastavený. Pokračujte v aplikaci."
        case "locked": return "Sál je zamčený na poslední fázi."
        case "no-phases": return "Nemocnice nemá nastavené fáze sálu."
        default: return nil
        }
    }
}

/// Fáze sálu ve stylu karty upozornění: ikona, název sálu na jednom řádku,
/// název fáze a doba trvání fáze.
struct RoomPhaseCard: View {
    let room: WatchAPI.Room

    var body: some View {
        let visual = room.visual
        let accent = visual.accent
        VStack(spacing: 5) {
            Image(systemName: visual.symbolName)
                .font(.system(size: 32, weight: .semibold))
                .foregroundStyle(accent.onBlack.color)
                .frame(height: 38)
                .accessibilityHidden(true)
            Text(room.name)
                .font(.system(size: 21, weight: .bold, design: .rounded))
                .foregroundStyle(.white)
                .lineLimit(1)
                .minimumScaleFactor(0.45)
                .allowsTightening(true)
            Text(room.phase?.name ?? "Bez fáze")
                .font(.system(size: 16, weight: .semibold, design: .rounded))
                .foregroundStyle(.white.opacity(0.9))
                .multilineTextAlignment(.center)
                .lineLimit(2)
                .minimumScaleFactor(0.7)
                .fixedSize(horizontal: false, vertical: true)
            if let start = room.phaseStart {
                Text(start, style: .timer)
                    .font(.system(size: 15, weight: .medium).monospacedDigit())
                    .foregroundStyle(.white.opacity(0.75))
            }
            RoomStateIcons(room: room)
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 14)
        .frame(maxWidth: .infinity)
        .background {
            ZStack {
                Color.black
                RadialGradient(
                    colors: [accent.color.opacity(0.42), accent.color.opacity(0.14), .clear],
                    center: UnitPoint(x: 0.5, y: 0.58),
                    startRadius: 2,
                    endRadius: 125
                )
            }
            .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
        }
        .accessibilityElement(children: .combine)
    }
}

/// Tlačítko „Další fáze“ v barvě následující fáze z nastavení nemocnice.
struct NextPhaseButton: View {
    let next: WatchAPI.Phase
    let busy: Bool
    let action: () -> Void

    var body: some View {
        let visual = next.visual
        let accent = visual.accent
        Button(action: action) {
            HStack(spacing: 8) {
                if busy {
                    ProgressView().frame(width: 20, height: 20)
                } else {
                    Image(systemName: visual.symbolName)
                        .font(.system(size: 18, weight: .semibold))
                        .accessibilityHidden(true)
                }
                VStack(alignment: .leading, spacing: 0) {
                    Text("Další fáze")
                        .font(.caption2)
                        .opacity(0.85)
                    Text(next.name)
                        .font(.system(size: 15, weight: .semibold, design: .rounded))
                        .lineLimit(2)
                        .minimumScaleFactor(0.7)
                }
                Spacer(minLength: 0)
            }
            .foregroundStyle(accent.readableText)
            .padding(.vertical, 6)
            .frame(minHeight: 44)
        }
        .buttonStyle(.borderedProminent)
        .tint(accent.color)
        .accessibilityLabel("Další fáze: \(next.name)")
    }
}

import SwiftUI

/// Karta upozornění ze sálu ve stylu aplikace Cvičení: černé pozadí se září
/// v barvě fáze z nastavení nemocnice, uprostřed ikona fáze, pod ní název sálu
/// na jednom řádku a název fáze nebo události. Stejnou kartu ukazuje
/// upozornění i aplikace po klepnutí na něj.
struct RoomNotificationCard: View {
    let content: RoomNotificationContent

    var body: some View {
        let accent = content.accent
        VStack(spacing: 6) {
            Image(systemName: content.symbolName)
                .font(.system(size: 34, weight: .semibold))
                .foregroundStyle(accent.onBlack.color)
                .frame(height: 42)
                .accessibilityHidden(true)

            // Název sálu vždy na jednom řádku: dlouhý název se zmenší, nerozdělí.
            Text(content.roomName)
                .font(.system(size: 21, weight: .bold, design: .rounded))
                .foregroundStyle(.white)
                .lineLimit(1)
                .minimumScaleFactor(0.45)
                .allowsTightening(true)

            Text(content.label)
                .font(.system(size: 16, weight: .semibold, design: .rounded))
                .foregroundStyle(.white.opacity(0.9))
                .multilineTextAlignment(.center)
                .lineLimit(2)
                .minimumScaleFactor(0.7)
                .fixedSize(horizontal: false, vertical: true)

            if let date = content.date {
                Text(date, style: .time)
                    .font(.system(size: 13, weight: .medium).monospacedDigit())
                    .foregroundStyle(.white.opacity(0.7))
                    .padding(.top, 2)
            }
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 18)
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

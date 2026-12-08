import SwiftUI

/// Karta upozornění ze sálu: velký název sálu a pod ním fáze nebo událost
/// v barvě fáze z nastavení nemocnice. Stejnou kartu ukazuje upozornění
/// i aplikace po klepnutí na něj.
struct RoomNotificationCard: View {
    let content: RoomNotificationContent

    var body: some View {
        let accent = content.accent
        VStack(alignment: .leading, spacing: 10) {
            Text(content.roomName)
                .font(.system(.title3, design: .rounded).weight(.bold))
                .foregroundStyle(.white)
                .lineLimit(3)
                .minimumScaleFactor(0.75)
                .fixedSize(horizontal: false, vertical: true)

            HStack(alignment: .firstTextBaseline, spacing: 6) {
                Image(systemName: content.symbolName)
                    .font(.body.weight(.semibold))
                    .accessibilityHidden(true)
                Text(content.label)
                    .font(.headline)
                    .lineLimit(4)
                    .minimumScaleFactor(0.8)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .foregroundStyle(accent.readableText)
            .padding(.horizontal, 10)
            .padding(.vertical, 9)
            .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
            .background(accent.color, in: RoundedRectangle(cornerRadius: 12, style: .continuous))

            if let date = content.date {
                Text(date, style: .time)
                    .font(.footnote.monospacedDigit())
                    .foregroundStyle(.white.opacity(0.75))
            }
        }
        .padding(10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            LinearGradient(
                colors: [accent.color.opacity(0.34), accent.color.opacity(0.06)],
                startPoint: .top,
                endPoint: .bottom
            ),
            in: RoundedRectangle(cornerRadius: 16, style: .continuous)
        )
        .accessibilityElement(children: .combine)
    }
}

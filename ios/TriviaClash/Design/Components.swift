import CoreImage.CIFilterBuiltins
import SwiftUI

// MARK: - Motion

extension Animation {
    /// The app's one spring for most movement.
    static let clash = Animation.spring(response: 0.42, dampingFraction: 0.82)
    /// Quick spring for presses and small state changes.
    static let clashQuick = Animation.spring(response: 0.28, dampingFraction: 0.7)
}

/// Fades and lifts a view in once, a little after the one before it.
private struct RiseIn: ViewModifier {
    let index: Int
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var shown = false

    func body(content: Content) -> some View {
        content
            .opacity(shown || reduceMotion ? 1 : 0)
            .offset(y: shown || reduceMotion ? 0 : 18)
            .scaleEffect(shown || reduceMotion ? 1 : 0.98)
            .onAppear {
                guard !shown, !reduceMotion else { return }
                withAnimation(.clash.delay(Double(index) * 0.06)) { shown = true }
            }
    }
}

/// Side-to-side shake, driven by an animatable count.
struct ShakeEffect: GeometryEffect {
    var shakes: CGFloat
    var animatableData: CGFloat {
        get { shakes }
        set { shakes = newValue }
    }

    func effectValue(size: CGSize) -> ProjectionTransform {
        ProjectionTransform(CGAffineTransform(translationX: 8 * sin(shakes * .pi * 4), y: 0))
    }
}

extension View {
    /// Staggered entrance (off with Reduce Motion).
    func riseIn(_ index: Int = 0) -> some View { modifier(RiseIn(index: index)) }
}

/// Shrinks a little while pressed. For cards and tiles that are buttons.
struct PressStyle: ButtonStyle {
    var scale: CGFloat = 0.97
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? scale : 1)
            .brightness(configuration.isPressed ? -0.03 : 0)
            .animation(.clashQuick, value: configuration.isPressed)
    }
}

extension ButtonStyle where Self == PressStyle {
    static var press: PressStyle { PressStyle() }
}

// MARK: - Buttons

struct PrimaryButtonStyle: ButtonStyle {
    var tint: Color?
    var text: Color?
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        let fill = tint ?? Theme.volt
        configuration.label
            .font(.display(.headline))
            .textCase(.uppercase)
            .tracking(0.5)
            .foregroundStyle(text ?? Theme.onVolt)
            .frame(maxWidth: .infinity, minHeight: 56)
            .padding(.horizontal, 16)
            .background(
                RoundedRectangle(cornerRadius: Theme.corner, style: .continuous)
                    .fill(fill)
                    .overlay(
                        // A soft highlight along the top edge gives the button some depth.
                        RoundedRectangle(cornerRadius: Theme.corner, style: .continuous)
                            .fill(LinearGradient(colors: [Color.white.opacity(0.22), .clear],
                                                 startPoint: .top, endPoint: .center))
                    )
                    .shadow(color: fill.opacity(isEnabled ? 0.35 : 0), radius: configuration.isPressed ? 4 : 14,
                            y: configuration.isPressed ? 2 : 6)
            )
            .opacity(isEnabled ? 1 : 0.35)
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .animation(.clashQuick, value: configuration.isPressed)
    }
}

struct SecondaryButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.label(.headline))
            .foregroundStyle(Theme.ink)
            .frame(maxWidth: .infinity, minHeight: 52)
            .padding(.horizontal, 16)
            .background(
                RoundedRectangle(cornerRadius: Theme.corner, style: .continuous)
                    .fill(Theme.surface)
                    .overlay(RoundedRectangle(cornerRadius: Theme.corner, style: .continuous)
                        .strokeBorder(Theme.stroke, lineWidth: 1))
            )
            .opacity(isEnabled ? 1 : 0.4)
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .animation(.clashQuick, value: configuration.isPressed)
    }
}

extension ButtonStyle where Self == PrimaryButtonStyle {
    static var primary: PrimaryButtonStyle { PrimaryButtonStyle() }
}

extension ButtonStyle where Self == SecondaryButtonStyle {
    static var secondary: SecondaryButtonStyle { SecondaryButtonStyle() }
}

// MARK: - Surfaces

struct Panel<Content: View>: View {
    var padding: CGFloat = 16
    @ViewBuilder var content: Content

    var body: some View {
        content
            .padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(CardBackground())
    }
}

/// Card fill with a hairline edge and, in light mode, a soft shadow.
struct CardBackground: View {
    var corner: CGFloat = Theme.corner
    var fill: Color?
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        RoundedRectangle(cornerRadius: corner, style: .continuous)
            .fill(fill ?? Theme.surface)
            .overlay(RoundedRectangle(cornerRadius: corner, style: .continuous)
                .strokeBorder(Theme.stroke.opacity(scheme == .dark ? 0.7 : 0.45), lineWidth: 1))
            .shadow(color: .black.opacity(scheme == .dark ? 0 : 0.06), radius: 12, y: 4)
    }
}

struct SectionLabel: View {
    let text: String
    var body: some View {
        Text(text)
            .font(.label(.caption))
            .textCase(.uppercase)
            .tracking(1.2)
            .foregroundStyle(Theme.inkMuted)
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityAddTraits(.isHeader)
    }
}

/// The wordmark: two heavy words split by a slanted accent bar that swings in.
struct Wordmark: View {
    var size: Font.TextStyle = .largeTitle
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var drawn = false

    var body: some View {
        HStack(spacing: 10) {
            Text("BEAT THE CLOCK").foregroundStyle(Theme.ink)
            Rectangle()
                .fill(Theme.volt)
                .frame(width: 6)
                .scaleEffect(y: drawn || reduceMotion ? 1 : 0.1, anchor: .bottom)
                .rotationEffect(.degrees(drawn || reduceMotion ? 14 : -20))
                .padding(.vertical, 2)
            Text("TRIVIA").foregroundStyle(Theme.voltInk)
        }
        .font(.display(size))
        .lineLimit(1)
        .minimumScaleFactor(0.5)
        .fixedSize(horizontal: false, vertical: true)
        .onAppear {
            guard !drawn, !reduceMotion else { return }
            withAnimation(.spring(response: 0.6, dampingFraction: 0.55).delay(0.15)) { drawn = true }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Beat the Clock Trivia")
    }
}

// MARK: - Segmented switch

/// A themed segmented control: grey track, an accent segment that glides to the choice.
struct SegmentedSwitch<Value: Hashable>: View {
    @Binding var selection: Value
    let options: [(value: Value, label: String)]
    @Namespace private var ns

    var body: some View {
        HStack(spacing: 4) {
            ForEach(options.indices, id: \.self) { i in
                segment(options[i].value, options[i].label)
            }
        }
        .padding(4)
        .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(Theme.surfaceRaised))
    }

    private func segment(_ value: Value, _ label: String) -> some View {
        let on = value == selection
        return Button {
            guard !on else { return }
            Haptics.tap()
            withAnimation(.clash) { selection = value }
        } label: {
            Text(label)
                .font(.label(.subheadline))
                .lineLimit(1)
                .minimumScaleFactor(0.7)
                .foregroundStyle(on ? Theme.onVolt : Theme.inkMuted)
                .frame(maxWidth: .infinity, minHeight: 40)
                .background {
                    if on {
                        RoundedRectangle(cornerRadius: 11, style: .continuous)
                            .fill(Theme.volt)
                            .shadow(color: Theme.volt.opacity(0.3), radius: 6, y: 2)
                            .matchedGeometryEffect(id: "seg", in: ns)
                    }
                }
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

// MARK: - Players

struct AvatarBadge: View {
    let avatar: Int
    var size: CGFloat = 36

    var body: some View {
        ZStack {
            Circle().fill(Theme.avatarColor(avatar))
            Circle().fill(LinearGradient(colors: [Color.white.opacity(0.28), .clear], startPoint: .top, endPoint: .bottom))
            Image(systemName: Theme.avatarGlyph(avatar))
                .font(.system(size: size * 0.45, weight: .bold))
                .foregroundStyle(Theme.onBright)
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}

struct TeamTag: View {
    let index: Int
    var body: some View {
        Text(TeamStyle.name(index))
            .font(.label(.caption2))
            .textCase(.uppercase)
            .foregroundStyle(Theme.onBright)
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(Capsule().fill(Theme.teamColor(index)))
    }
}

struct Chip: View {
    let text: String
    var symbol: String?
    var body: some View {
        HStack(spacing: 6) {
            if let symbol { Image(systemName: symbol) }
            Text(text).lineLimit(1)
        }
        .font(.label(.caption))
        .foregroundStyle(Theme.ink)
        .padding(.horizontal, 10)
        .padding(.vertical, 6)
        .background(Capsule().fill(Theme.surfaceRaised))
    }
}

// MARK: - Countdown

/// Ring + number. The number is whole seconds remaining (rounded up), which is
/// what the player can act on; the ring sweeps smoothly. In the last three
/// seconds the number gives a small beat each second.
struct CountdownRing: View {
    let remainingMs: Int64
    var totalMs: Int64 = 10_000
    var size: CGFloat = 84
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var beat = false

    private var fraction: Double { min(1, max(0, Double(remainingMs) / Double(totalMs))) }
    private var seconds: Int { Int((remainingMs + 999) / 1000) }
    private var tint: Color { seconds <= 3 ? Theme.wrong : (seconds <= 5 ? Theme.warning : Theme.voltInk) }

    var body: some View {
        ZStack {
            Circle().fill(Theme.surface)
            Circle().stroke(Theme.surfaceRaised, lineWidth: 8)
            Circle()
                .trim(from: 0, to: fraction)
                .stroke(tint, style: StrokeStyle(lineWidth: 8, lineCap: .round))
                .rotationEffect(.degrees(-90))
                .shadow(color: tint.opacity(0.45), radius: 6)
            Text("\(seconds)")
                .font(.numeric(.title))
                .foregroundStyle(seconds <= 3 ? Theme.wrong : Theme.ink)
                .contentTransition(.numericText(countsDown: true))
                .scaleEffect(beat ? 1.28 : 1)
        }
        .frame(width: size, height: size)
        .onChange(of: seconds) { _, s in
            guard s <= 3, s > 0, !reduceMotion else { return }
            withAnimation(.spring(response: 0.12, dampingFraction: 0.6)) { beat = true }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.13) {
                withAnimation(.spring(response: 0.35, dampingFraction: 0.5)) { beat = false }
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Time remaining")
        .accessibilityValue("\(seconds) seconds")
    }
}

// MARK: - Answers

enum AnswerState: Equatable {
    case idle, chosen, dimmed, correct, wrong, revealedOther
}

struct AnswerButton: View {
    let index: Int
    let text: String
    let state: AnswerState
    var count: Int?
    let action: () -> Void

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var shakes: CGFloat = 0
    @State private var pop = false

    private static let letters = ["A", "B", "C", "D"]

    private var fill: Color {
        switch state {
        case .idle, .dimmed, .revealedOther: return Theme.surface
        case .chosen: return Theme.volt
        case .correct: return Theme.correct
        case .wrong: return Theme.wrong
        }
    }

    private var textColor: Color {
        switch state {
        case .chosen: return Theme.onVolt
        case .correct, .wrong: return Theme.onStatus
        default: return Theme.ink
        }
    }

    private var plain: Bool { state == .idle || state == .dimmed || state == .revealedOther }

    var body: some View {
        Button(action: action) {
            HStack(spacing: 14) {
                letterTile
                Text(text)
                    .font(.label(.body))
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 4)
                if let count {
                    Text("\(count)")
                        .font(.numeric(.subheadline))
                        .accessibilityLabel("\(count) players chose this")
                }
                if let mark {
                    Image(systemName: mark).font(state == .chosen ? Font.subheadline : Font.title3)
                        .transition(.scale.combined(with: .opacity))
                }
            }
            .foregroundStyle(textColor)
            .padding(.horizontal, 14)
            .padding(.vertical, 12)
            .frame(maxWidth: .infinity, minHeight: 66, alignment: .leading)
            .background(CardBackground(fill: fill))
            .overlay {
                if state == .correct && !reduceMotion {
                    // A ring that swells out once from the right answer.
                    RoundedRectangle(cornerRadius: Theme.corner, style: .continuous)
                        .stroke(Theme.correct, lineWidth: 3)
                        .scaleEffect(pop ? 1.06 : 1)
                        .opacity(pop ? 0 : 0.9)
                        .allowsHitTesting(false)
                }
            }
            .scaleEffect(state == .dimmed ? 0.97 : (state == .chosen && pop ? 1.02 : 1))
            .opacity(state == .dimmed ? 0.45 : 1)
            .modifier(ShakeEffect(shakes: shakes))
        }
        .buttonStyle(PressStyle(scale: 0.97))
        .animation(reduceMotion ? nil : .clash, value: state)
        .onAppear { react(to: state) }
        .onChange(of: state) { _, new in react(to: new) }
        .accessibilityLabel("Answer \(Self.letters[index]): \(text)")
        .accessibilityValue(accessibilityState)
    }

    private var letterTile: some View {
        let tint = plain ? Theme.letterTint(index) : nil
        return Text(Self.letters[index])
            .font(.system(.headline, design: .rounded).weight(.heavy))
            .foregroundStyle(tint != nil ? Color.white : textColor)
            .frame(width: 36, height: 36)
            .background(RoundedRectangle(cornerRadius: 10, style: .continuous)
                .fill(tint ?? (plain ? Theme.surfaceRaised : Color.white.opacity(0.3))))
    }

    private var mark: String? {
        switch state {
        case .correct: return "checkmark.circle.fill"
        case .wrong: return "xmark.circle.fill"
        case .chosen: return "lock.fill"
        default: return nil
        }
    }

    private func react(to state: AnswerState) {
        guard !reduceMotion else { return }
        switch state {
        case .wrong:
            withAnimation(.easeInOut(duration: 0.45)) { shakes += 1 }
        case .correct:
            pop = false
            withAnimation(.easeOut(duration: 0.8).delay(0.1)) { pop = true }
        case .chosen:
            withAnimation(.clashQuick) { pop = true }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.18) { withAnimation(.clash) { pop = false } }
        default:
            break
        }
    }

    private var accessibilityState: String {
        switch state {
        case .chosen: return "Your answer"
        case .correct: return "Correct answer"
        case .wrong: return "Your answer, incorrect"
        default: return ""
        }
    }
}

// MARK: - Connection

struct ConnectionBanner: View {
    let state: ConnectionState

    var body: some View {
        switch state {
        case .connected:
            EmptyView()
        case .connecting:
            banner("Connecting…", symbol: "antenna.radiowaves.left.and.right", color: Theme.warning)
        case .reconnecting:
            banner("Reconnecting — the clock keeps running", symbol: "wifi.exclamationmark", color: Theme.warning)
        case .lost(let reason):
            banner(reason, symbol: "wifi.slash", color: Theme.wrong)
        }
    }

    private func banner(_ text: String, symbol: String, color: Color) -> some View {
        HStack(spacing: 8) {
            Image(systemName: symbol)
            Text(text).lineLimit(2)
        }
        .font(.label(.footnote))
        .foregroundStyle(Theme.onStatus)
        .padding(.horizontal, 14)
        .padding(.vertical, 8)
        .background(Capsule().fill(color))
        .transition(.move(edge: .top).combined(with: .opacity))
        .accessibilityElement(children: .combine)
    }
}

// MARK: - QR code

struct QRCodeView: View {
    let text: String

    var body: some View {
        if let image = Self.render(text) {
            Image(uiImage: image)
                .interpolation(.none)
                .resizable()
                .scaledToFit()
                .padding(10)
                .background(RoundedRectangle(cornerRadius: 12).fill(Color.white))
                .accessibilityLabel("QR code to join this room")
        }
    }

    static func render(_ text: String) -> UIImage? {
        let filter = CIFilter.qrCodeGenerator()
        filter.message = Data(text.utf8)
        filter.correctionLevel = "M"
        guard let output = filter.outputImage?.transformed(by: CGAffineTransform(scaleX: 10, y: 10)),
              let cg = CIContext().createCGImage(output, from: output.extent) else { return nil }
        return UIImage(cgImage: cg)
    }
}

// MARK: - Celebration

/// A short burst of geometric confetti. Disabled when Reduce Motion is on.
struct ConfettiBurst: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var start = Date()

    private struct Piece {
        let x: Double, speed: Double, drift: Double, spin: Double, size: Double, color: Color, square: Bool
    }

    // Kept in @State so the pieces don't re-randomise when the parent re-renders.
    @State private var pieces: [Piece] = ConfettiBurst.makePieces()

    private static func makePieces() -> [Piece] {
        let colors = Theme.teamColors + [Theme.volt, Theme.correct]
        return (0..<70).map { i in
            Piece(x: Double.random(in: 0...1), speed: Double.random(in: 180...420), drift: Double.random(in: -60...60),
                  spin: Double.random(in: -6...6), size: Double.random(in: 6...12),
                  color: colors[i % colors.count], square: i % 3 == 0)
        }
    }

    var body: some View {
        if reduceMotion {
            EmptyView()
        } else {
            TimelineView(.animation) { timeline in
                let t = timeline.date.timeIntervalSince(start)
                Canvas { context, size in
                    guard t < 3.2 else { return }
                    for p in pieces {
                        let y = -20 + p.speed * t + 90 * t * t
                        let x = p.x * size.width + p.drift * t
                        var ctx = context
                        ctx.translateBy(x: x, y: y)
                        ctx.rotate(by: .radians(p.spin * t))
                        let rect = CGRect(x: -p.size / 2, y: -p.size / 4, width: p.size, height: p.size / 2)
                        ctx.opacity = max(0, 1 - t / 3.2)
                        ctx.fill(p.square ? Path(rect) : Path(ellipseIn: rect), with: .color(p.color))
                    }
                }
            }
            .allowsHitTesting(false)
            .accessibilityHidden(true)
        }
    }
}

// MARK: - Formatting

enum Format {
    static func points(_ value: Int) -> String {
        value.formatted(.number.grouping(.automatic))
    }

    static func seconds(_ ms: Int?) -> String {
        guard let ms else { return "—" }
        return String(format: "%.1fs", Double(ms) / 1000)
    }

    static func percent(_ value: Double) -> String {
        "\(Int((value * 100).rounded()))%"
    }

    static func ordinal(_ n: Int) -> String {
        let suffix: String
        switch (n % 10, n % 100) {
        case (_, 11...13): suffix = "th"
        case (1, _): suffix = "st"
        case (2, _): suffix = "nd"
        case (3, _): suffix = "rd"
        default: suffix = "th"
        }
        return "\(n)\(suffix)"
    }
}

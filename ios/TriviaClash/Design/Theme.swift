import Observation
import SwiftUI
import UIKit

// MARK: - Looks (themes)

/// The app's themes. Each has a light and a dark version; Appearance (System /
/// Dark / Light) still picks which one shows. Kept per device in Preferences.
///
/// - classic:  deep navy, one electric "volt" accent (the original look)
/// - colorful: the same calm pages, but every mode, category and answer letter
///             gets its own bright colour
/// - midnight: navy everywhere, a cool cyan accent
/// - sand:     warm paper, terracotta accent, warm black at night
enum Look: String, Codable, CaseIterable, Identifiable {
    case classic, colorful, midnight, sand

    var id: String { rawValue }

    var title: String {
        switch self {
        case .classic: return "Classic"
        case .colorful: return "Colorful"
        case .midnight: return "Midnight"
        case .sand: return "Sand"
        }
    }

    var blurb: String {
        switch self {
        case .classic: return "Navy and electric lime"
        case .colorful: return "A colour for everything"
        case .midnight: return "Deep blue, cool cyan"
        case .sand: return "Warm paper, terracotta"
        }
    }

    var palette: Palette {
        switch self {
        case .classic: return .classic
        case .colorful: return .colorful
        case .midnight: return .midnight
        case .sand: return .sand
        }
    }

    /// True when modes, categories and answer letters get their own colours.
    var isColorful: Bool { self == .colorful }
}

/// Every colour the app draws with. Pairs are (dark, light).
struct Palette {
    var background: Color
    var surface: Color
    var surfaceRaised: Color
    var stroke: Color
    var ink: Color
    var inkMuted: Color
    /// Fill for primary buttons, chosen answers, selected tiles.
    var accent: Color
    /// Accent for text and icons on the page background.
    var accentInk: Color
    /// Text on top of `accent`.
    var onAccent: Color
    /// Two soft glows painted behind every page.
    var glowA: Color
    var glowB: Color
    var correct: Color
    var wrong: Color
    var warning: Color

    static func dynamic(_ dark: UInt32, _ light: UInt32) -> Color {
        Color(UIColor { traits in
            UIColor(hex: traits.userInterfaceStyle == .dark ? dark : light)
        })
    }

    static func dynamic(_ dark: UInt32, _ light: UInt32, alpha: (CGFloat, CGFloat)) -> Color {
        Color(UIColor { traits in
            traits.userInterfaceStyle == .dark
                ? UIColor(hex: dark).withAlphaComponent(alpha.0)
                : UIColor(hex: light).withAlphaComponent(alpha.1)
        })
    }

    static func fixed(_ hex: UInt32) -> Color { Color(UIColor(hex: hex)) }

    // Status colours are the same in every look so "right" and "wrong" never change meaning.
    private static let correct = dynamic(0x3DDC97, 0x0F8A55)
    private static let wrong = dynamic(0xFF5A5F, 0xC9262C)
    private static let warning = dynamic(0xFFB020, 0xA86800)

    static let classic = Palette(
        background: dynamic(0x0B1020, 0xF2F3F8),
        surface: dynamic(0x141B33, 0xFFFFFF),
        surfaceRaised: dynamic(0x1D2647, 0xE8EBF3),
        stroke: dynamic(0x2A3459, 0xD5D9E6),
        ink: dynamic(0xF2F4FF, 0x0E1430),
        inkMuted: dynamic(0x98A1C2, 0x535C7E),
        accent: fixed(0xC6FF3D),
        accentInk: dynamic(0xC6FF3D, 0x3D6A00),
        onAccent: fixed(0x0B1020),
        glowA: dynamic(0xC6FF3D, 0xC6FF3D, alpha: (0.10, 0.22)),
        glowB: dynamic(0x3D6BFF, 0x8FA8FF, alpha: (0.16, 0.20)),
        correct: correct, wrong: wrong, warning: warning)

    static let colorful = Palette(
        background: dynamic(0x0F0D1A, 0xF6F4FB),
        surface: dynamic(0x1A1729, 0xFFFFFF),
        surfaceRaised: dynamic(0x262238, 0xEEEBF6),
        stroke: dynamic(0x352F4D, 0xDCD7EA),
        ink: dynamic(0xF6F3FF, 0x17132B),
        inkMuted: dynamic(0xA59EC2, 0x5E577A),
        accent: dynamic(0x8B6CFF, 0x6C47FF),
        accentInk: dynamic(0xB39DFF, 0x5530E8),
        onAccent: fixed(0xFFFFFF),
        glowA: dynamic(0xFF5FA2, 0xFF7AB6, alpha: (0.16, 0.20)),
        glowB: dynamic(0x3DB8FF, 0x5CC8FF, alpha: (0.16, 0.20)),
        correct: correct, wrong: wrong, warning: warning)

    static let midnight = Palette(
        background: dynamic(0x070C1A, 0xEDF2FA),
        surface: dynamic(0x0F1830, 0xFFFFFF),
        surfaceRaised: dynamic(0x18233F, 0xE1E9F5),
        stroke: dynamic(0x243155, 0xCCD7EA),
        ink: dynamic(0xEAF1FF, 0x0A1430),
        inkMuted: dynamic(0x8C9BBF, 0x4D5B7E),
        accent: dynamic(0x4DD4FF, 0x1677E0),
        accentInk: dynamic(0x6FDDFF, 0x0F5FBF),
        onAccent: dynamic(0x061226, 0xFFFFFF),
        glowA: dynamic(0x2E6BFF, 0x7FB2FF, alpha: (0.22, 0.22)),
        glowB: dynamic(0x4DD4FF, 0x9CE6FF, alpha: (0.10, 0.20)),
        correct: correct, wrong: wrong, warning: warning)

    static let sand = Palette(
        background: dynamic(0x17130F, 0xF4EFE6),
        surface: dynamic(0x221C16, 0xFFFCF6),
        surfaceRaised: dynamic(0x2F271F, 0xEAE2D4),
        stroke: dynamic(0x3D3328, 0xDDD2C0),
        ink: dynamic(0xF6EEE2, 0x2A1F15),
        inkMuted: dynamic(0xB3A492, 0x6E604F),
        accent: dynamic(0xE8834F, 0xC85A2C),
        accentInk: dynamic(0xF09A6A, 0xA4471F),
        onAccent: dynamic(0x1A0F08, 0xFFFFFF),
        glowA: dynamic(0xE8834F, 0xF2B48A, alpha: (0.12, 0.26)),
        glowB: dynamic(0xC9A86A, 0xE8D3A6, alpha: (0.10, 0.30)),
        correct: correct, wrong: wrong, warning: warning)
}

/// Holds the current look. Any view that reads a Theme colour in its body
/// redraws when the look changes (Observation tracks the read), so there's no
/// need to rebuild the view tree with .id().
@Observable
final class LookWatch {
    static let shared = LookWatch()
    var look: Look = .classic
}

// MARK: - Theme

/// Beat the Clock Trivia visual identity. Colour is used where it carries meaning
/// (your answer, right/wrong, teams, the clock). Colours are computed from the
/// current look, so read them where they are drawn, never in a stored property.
enum Theme {
    static var look: Look { LookWatch.shared.look }
    static var palette: Palette { look.palette }

    static var background: Color { palette.background }
    static var surface: Color { palette.surface }
    static var surfaceRaised: Color { palette.surfaceRaised }
    static var stroke: Color { palette.stroke }
    static var ink: Color { palette.ink }
    static var inkMuted: Color { palette.inkMuted }
    /// Signature accent fill (named for the Classic look's volt green).
    static var volt: Color { palette.accent }
    /// Accent for text/icons that must stay readable on the current background.
    static var voltInk: Color { palette.accentInk }
    static var onVolt: Color { palette.onAccent }
    static var correct: Color { palette.correct }
    static var wrong: Color { palette.wrong }
    static var warning: Color { palette.warning }

    /// Dark text used on top of the bright team/avatar colours (same in every look).
    static let onBright = Color(UIColor(hex: 0x0B1020))
    /// Text on the correct / wrong / warning fills (dark on the bright night colours, white on the deeper day ones).
    static let onStatus = Palette.dynamic(0x0B1020, 0xFFFFFF)

    static let teamColors: [Color] = [
        Color(UIColor(hex: 0xC6FF3D)), Color(UIColor(hex: 0xFF7A45)),
        Color(UIColor(hex: 0x3DB8FF)), Color(UIColor(hex: 0xC48BFF)),
    ]

    static let avatarColors: [Color] = ([
        0xC6FF3D, 0xFF7A45, 0x3DB8FF, 0xC48BFF, 0xFF5FA2, 0x3DDC97,
        0xFFD23D, 0x6C8BFF, 0xFF9E3D, 0x2EE6D6, 0xE0E5FF, 0xFF4F4F,
    ] as [UInt32]).map { Color(UIColor(hex: $0)) }

    static let avatarGlyphs = ["bolt.fill", "flame.fill", "drop.fill", "star.fill", "heart.fill", "leaf.fill",
                               "sun.max.fill", "moon.fill", "sparkle", "hare.fill", "crown.fill", "atom"]

    static func teamColor(_ index: Int?) -> Color {
        guard let index else { return inkMuted }
        return teamColors[index % teamColors.count]
    }

    static func avatarColor(_ index: Int) -> Color { avatarColors[abs(index) % avatarColors.count] }
    static func avatarGlyph(_ index: Int) -> String { avatarGlyphs[abs(index) % avatarGlyphs.count] }

    // MARK: Colourful extras (fall back to the accent in the other looks)

    /// Bright tile colours for the Colorful look; text on them is white.
    private static let brights: [Color] = ([
        0x6C47FF, 0xFF4F8B, 0x00A3FF, 0xFF8A00, 0x00B47A, 0xE0399A, 0x2F6BFF, 0xD9480F,
        0x7A3FE0, 0x0E9F9A, 0xC2410C, 0x0891B2, 0x4F46E5, 0xB45309, 0xDB2777, 0x059669,
    ] as [UInt32]).map { Color(UIColor(hex: $0)) }

    /// Fill for a selected category tile.
    static func categoryFill(_ category: TriviaCategory) -> Color {
        guard look.isColorful, let i = TriviaCategory.allCases.firstIndex(of: category) else { return volt }
        return brights[i % brights.count]
    }

    /// Fill for a home-screen mode card's icon tile (0 solo, 1 host, 2 join).
    static func modeTint(_ index: Int) -> Color? {
        guard look.isColorful else { return nil }
        return [brights[0], brights[3], brights[2]][index % 3]
    }

    /// Letter tile colour for answers A–D in the Colorful look.
    static func letterTint(_ index: Int) -> Color? {
        guard look.isColorful else { return nil }
        return [brights[1], brights[2], brights[3], brights[4]][index % 4]
    }

    static let corner: CGFloat = 18
    static let gutter: CGFloat = 20
}

extension UIColor {
    convenience init(hex: UInt32) {
        self.init(red: CGFloat((hex >> 16) & 0xFF) / 255, green: CGFloat((hex >> 8) & 0xFF) / 255,
                  blue: CGFloat(hex & 0xFF) / 255, alpha: 1)
    }
}

extension Font {
    /// Display type: heavy, expanded, still scales with Dynamic Type.
    static func display(_ style: Font.TextStyle) -> Font {
        .system(style, design: .default).weight(.black).width(.expanded)
    }

    static func label(_ style: Font.TextStyle) -> Font {
        .system(style, design: .default).weight(.semibold)
    }

    static func numeric(_ style: Font.TextStyle) -> Font {
        .system(style, design: .rounded).weight(.heavy).monospacedDigit()
    }
}

// MARK: - Background

/// The page colour with two soft, still glows in the look's colours.
/// Nothing here animates on its own (a looping background keeps the screen at
/// its fastest refresh rate and drains the battery).
struct ClashBackdrop: View {
    var body: some View {
        GeometryReader { geo in
            let w = geo.size.width
            ZStack {
                Theme.background
                Circle()
                    .fill(Theme.palette.glowA)
                    .frame(width: w * 1.1, height: w * 1.1)
                    .blur(radius: 90)
                    .offset(x: w * 0.45, y: -w * 0.55)
                Circle()
                    .fill(Theme.palette.glowB)
                    .frame(width: w * 1.2, height: w * 1.2)
                    .blur(radius: 110)
                    .offset(x: -w * 0.55, y: geo.size.height * 0.45)
            }
            .frame(width: geo.size.width, height: geo.size.height)
        }
        .ignoresSafeArea()
        .accessibilityHidden(true)
    }
}

extension View {
    /// Full-screen app background.
    func clashBackground() -> some View {
        background(ClashBackdrop())
    }
}

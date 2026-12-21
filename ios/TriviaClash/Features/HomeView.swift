import SwiftUI

enum HomeRoute: Hashable {
    case solo, host, join, settings, profile
}

struct HomeView: View {
    @EnvironmentObject private var app: AppState
    @State private var path: [HomeRoute] = []

    var body: some View {
        NavigationStack(path: $path) {
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    header.riseIn(0)
                    soloCard.riseIn(1)
                    HStack(spacing: 12) {
                        modeCard(route: .host, tint: 1, symbol: "dot.radiowaves.left.and.right", title: "Host",
                                 subtitle: "Friends join with your code")
                        modeCard(route: .join, tint: 2, symbol: "qrcode.viewfinder", title: "Join",
                                 subtitle: "Enter a code or pick a room")
                    }
                    .riseIn(2)
                    statsStrip.riseIn(3)
                    rules.riseIn(4)
                }
                .padding(Theme.gutter)
            }
            .clashBackground()
            .toolbar(.hidden, for: .navigationBar)
            .navigationDestination(for: HomeRoute.self) { route in
                switch route {
                case .solo: SoloSetupView()
                case .host: HostSetupView()
                case .join: JoinView()
                case .settings: SettingsView()
                case .profile: ProfileView()
                }
            }
        }
        .tint(Theme.voltInk)
        .onChange(of: app.showJoin) { _, show in
            if show {
                app.showJoin = false
                path = [.join]
            }
        }
    }

    private var header: some View {
        HStack(alignment: .center, spacing: 10) {
            Wordmark(size: .title2)
            Spacer(minLength: 8)
            Button { path.append(.settings) } label: {
                Image(systemName: "gearshape")
                    .font(.system(size: 17, weight: .semibold))
                    .foregroundStyle(Theme.ink)
                    .frame(width: 40, height: 40)
                    .background(CardBackground(corner: 20))
            }
            .buttonStyle(.press)
            .accessibilityLabel("Settings")
            if let profile = app.profile {
                Button { path.append(.profile) } label: {
                    AvatarBadge(avatar: profile.avatar, size: 40)
                }
                .buttonStyle(.press)
                .accessibilityLabel("Profile, \(profile.name)")
            }
        }
        .padding(.top, 8)
    }

    /// The main call to action: a big accent card with a faint oversized glyph.
    private var soloCard: some View {
        Button { path.append(.solo) } label: {
            ZStack(alignment: .topTrailing) {
                Image(systemName: "bolt.fill")
                    .font(.system(size: 150, weight: .black))
                    .foregroundStyle(Theme.onVolt.opacity(0.08))
                    .rotationEffect(.degrees(12))
                    .offset(x: 26, y: -18)
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 14) {
                    HStack(spacing: 8) {
                        Image(systemName: "person.fill")
                        Text("Solo").textCase(.uppercase).tracking(1.2)
                    }
                    .font(.label(.caption))
                    .opacity(0.75)
                    Text("Play now").font(.display(.largeTitle))
                    Text("Beat your best score. Works offline.")
                        .font(.subheadline)
                        .opacity(0.8)
                    HStack {
                        if let best = app.displayStats.bestScores["10"] {
                            Label("Best \(Format.points(best))", systemImage: "trophy.fill")
                                .font(.label(.footnote))
                                .padding(.horizontal, 10).padding(.vertical, 6)
                                .background(Capsule().fill(Theme.onVolt.opacity(0.12)))
                        }
                        Spacer()
                        Image(systemName: "arrow.right")
                            .font(.headline.weight(.heavy))
                            .frame(width: 44, height: 44)
                            .background(Circle().fill(Theme.onVolt.opacity(0.14)))
                    }
                    .padding(.top, 4)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .foregroundStyle(Theme.onVolt)
            .padding(20)
            .background(
                RoundedRectangle(cornerRadius: 26, style: .continuous)
                    .fill(Theme.volt)
                    .overlay(RoundedRectangle(cornerRadius: 26, style: .continuous)
                        .fill(LinearGradient(colors: [Color.white.opacity(0.25), .clear, Color.black.opacity(0.08)],
                                             startPoint: .topLeading, endPoint: .bottomTrailing)))
                    .shadow(color: Theme.volt.opacity(0.35), radius: 20, y: 10)
            )
            .clipShape(RoundedRectangle(cornerRadius: 26, style: .continuous))
        }
        .buttonStyle(.press)
        .accessibilityElement(children: .combine)
        .accessibilityLabel("Solo. Play now. Beat your best score. Works offline.")
        .accessibilityAddTraits(.isButton)
    }

    private func modeCard(route: HomeRoute, tint: Int, symbol: String, title: String, subtitle: String) -> some View {
        let colour = Theme.modeTint(tint)
        return Button { path.append(route) } label: {
            VStack(alignment: .leading, spacing: 12) {
                Image(systemName: symbol)
                    .font(.system(size: 20, weight: .bold))
                    .foregroundStyle(colour == nil ? Theme.voltInk : Color.white)
                    .frame(width: 44, height: 44)
                    .background(RoundedRectangle(cornerRadius: 12, style: .continuous)
                        .fill(colour ?? Theme.surfaceRaised))
                Spacer(minLength: 0)
                Text(title).font(.display(.title3)).foregroundStyle(Theme.ink)
                Text(subtitle).font(.footnote).foregroundStyle(Theme.inkMuted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, minHeight: 150, alignment: .topLeading)
            .padding(16)
            .background(CardBackground(corner: 22))
        }
        .buttonStyle(.press)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isButton)
    }

    private var statsStrip: some View {
        let s = app.displayStats
        return VStack(alignment: .leading, spacing: 10) {
            SectionLabel(text: "Your record")
            HStack(spacing: 10) {
                stat(value: s.bestScores["10"].map(Format.points) ?? "—", label: "Best (10)")
                stat(value: s.questionsAnswered == 0 ? "—" : Format.percent(s.accuracy), label: "Accuracy")
                stat(value: "\(s.bestStreak)", label: "Best streak")
                stat(value: "\(s.multiplayerWins)", label: "Wins")
            }
        }
    }

    private func stat(value: String, label: String) -> some View {
        VStack(spacing: 4) {
            Text(value).font(.numeric(.title3)).foregroundStyle(Theme.ink).lineLimit(1).minimumScaleFactor(0.6)
            Text(label).font(.caption2).foregroundStyle(Theme.inkMuted).lineLimit(1).minimumScaleFactor(0.7)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 14)
        .background(CardBackground(corner: 14))
        .accessibilityElement(children: .combine)
    }

    private var rules: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionLabel(text: "How scoring works")
            Panel {
                VStack(alignment: .leading, spacing: 8) {
                    rule("checkmark", "1,000 for a correct answer")
                    rule("bolt.fill", "Up to +250 for answering fast")
                    rule("flame.fill", "+50 per answer in a streak (max +200)")
                    rule("timer", "10 seconds per question. First answer is final.")
                }
            }
        }
    }

    private func rule(_ symbol: String, _ text: String) -> some View {
        HStack(spacing: 10) {
            Image(systemName: symbol)
                .font(.system(size: 13, weight: .bold))
                .foregroundStyle(Theme.voltInk)
                .frame(width: 28, height: 28)
                .background(Circle().fill(Theme.surfaceRaised))
                .accessibilityHidden(true)
            Text(text).font(.subheadline).foregroundStyle(Theme.ink)
        }
    }
}

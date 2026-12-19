import SwiftUI

struct SettingsView: View {
    @EnvironmentObject private var app: AppState
    @State private var confirmReset = false
    @State private var confirmStats = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 22) {
                Text("Settings").font(.display(.largeTitle)).foregroundStyle(Theme.ink).riseIn(0)

                section("Theme", index: 1) {
                    ThemePicker(selection: Binding(
                        get: { app.preferences.look },
                        set: { look in withAnimation(.clash) { app.preferences.look = look } }))
                }

                section("Appearance", index: 2,
                        footer: "Animations follow your device's Reduce Motion setting.") {
                    SegmentedSwitch(selection: $app.preferences.appearance,
                                    options: AppearanceSetting.allCases.map { (value: $0, label: $0.title) })
                }

                section("Feedback", index: 3) {
                    Panel {
                        VStack(spacing: 4) {
                            toggleRow("Sound effects", symbol: "speaker.wave.2.fill", isOn: $app.preferences.soundOn)
                            Divider().overlay(Theme.stroke)
                            toggleRow("Haptics", symbol: "hand.tap.fill", isOn: $app.preferences.hapticsOn)
                        }
                    }
                }

                section("Question bank", index: 4,
                        footer: "Every question includes an explanation and a reference link shown after the round. Answers are stored encrypted in the app and only revealed when a round closes.") {
                    Panel {
                        VStack(spacing: 10) {
                            valueRow("Questions", "\(app.bank?.questions.count ?? 0)")
                            valueRow("Categories", "\(TriviaCategory.allCases.count)")
                            if let verified = app.bank?.verifiedOn, !verified.isEmpty {
                                valueRow("Last reviewed", verified)
                            }
                        }
                    }
                }

                section("Privacy", index: 5) {
                    Panel {
                        VStack(alignment: .leading, spacing: 14) {
                            Text("Trivia Clasher has no accounts, ads or tracking. Your name, badge, settings and stats stay on this phone. In nearby games, your name and badge are shared only with players in the same room over a direct, encrypted local connection.")
                                .font(.footnote)
                                .foregroundStyle(Theme.inkMuted)
                                .fixedSize(horizontal: false, vertical: true)
                            Button("Reset statistics") { confirmStats = true }
                                .buttonStyle(.secondary)
                            Button { confirmReset = true } label: {
                                Text("Delete all my data").foregroundStyle(Theme.wrong)
                            }
                            .buttonStyle(.secondary)
                        }
                    }
                }

                section("About", index: 6) {
                    Panel { valueRow("Version", Bundle.main.versionString) }
                }
            }
            .padding(Theme.gutter)
        }
        .clashBackground()
        .navigationBarTitleDisplayMode(.inline)
        .confirmationDialog("Reset your statistics?", isPresented: $confirmStats, titleVisibility: .visible) {
            Button("Reset statistics", role: .destructive) { app.resetStats() }
        }
        .confirmationDialog("Delete all data on this phone?", isPresented: $confirmReset, titleVisibility: .visible) {
            Button("Delete everything", role: .destructive) { app.resetAllData() }
        } message: {
            Text("This removes your name, badge, settings, stats and question history. It can't be undone.")
        }
    }

    private func section<Content: View>(_ title: String, index: Int, footer: String? = nil,
                                        @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionLabel(text: title)
            content()
            if let footer {
                Text(footer).font(.footnote).foregroundStyle(Theme.inkMuted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .riseIn(index)
    }

    private func toggleRow(_ title: String, symbol: String, isOn: Binding<Bool>) -> some View {
        Toggle(isOn: isOn) {
            HStack(spacing: 12) {
                Image(systemName: symbol)
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(Theme.voltInk)
                    .frame(width: 30, height: 30)
                    .background(RoundedRectangle(cornerRadius: 8, style: .continuous).fill(Theme.surfaceRaised))
                    .accessibilityHidden(true)
                Text(title).font(.label(.body)).foregroundStyle(Theme.ink)
            }
        }
        .tint(Theme.voltInk)
        .padding(.vertical, 4)
    }

    private func valueRow(_ title: String, _ value: String) -> some View {
        HStack {
            Text(title).font(.body).foregroundStyle(Theme.ink)
            Spacer()
            Text(value).font(.label(.body)).foregroundStyle(Theme.inkMuted)
        }
        .accessibilityElement(children: .combine)
    }
}

/// A small picture of each theme: its page, a card, an accent button and the
/// answer letters. Tapping one switches the whole app at once.
struct ThemePicker: View {
    @Binding var selection: Look

    var body: some View {
        LazyVGrid(columns: [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)], spacing: 12) {
            ForEach(Look.allCases) { look in
                Button {
                    guard look != selection else { return }
                    Haptics.tap()
                    selection = look
                } label: {
                    ThemeSwatch(look: look, selected: look == selection)
                }
                .buttonStyle(.press)
                .accessibilityLabel("\(look.title) theme, \(look.blurb)")
                .accessibilityAddTraits(look == selection ? .isSelected : [])
            }
        }
    }
}

struct ThemeSwatch: View {
    let look: Look
    let selected: Bool

    var body: some View {
        let p = look.palette
        VStack(alignment: .leading, spacing: 10) {
            // Miniature screen
            ZStack(alignment: .topLeading) {
                RoundedRectangle(cornerRadius: 12, style: .continuous).fill(p.background)
                Circle().fill(p.glowA).frame(width: 70).blur(radius: 18).offset(x: 70, y: -20)
                VStack(alignment: .leading, spacing: 6) {
                    RoundedRectangle(cornerRadius: 6, style: .continuous).fill(p.accent).frame(height: 22)
                        .overlay(alignment: .leading) {
                            Capsule().fill(p.onAccent.opacity(0.7)).frame(width: 34, height: 5).padding(.leading, 8)
                        }
                    HStack(spacing: 4) {
                        ForEach(0..<4, id: \.self) { i in
                            RoundedRectangle(cornerRadius: 4, style: .continuous)
                                .fill(look.isColorful ? letterColour(i) : p.surfaceRaised)
                                .frame(height: 14)
                        }
                    }
                    RoundedRectangle(cornerRadius: 6, style: .continuous).fill(p.surface).frame(height: 18)
                        .overlay(alignment: .leading) {
                            Capsule().fill(p.inkMuted.opacity(0.6)).frame(width: 44, height: 4).padding(.leading, 8)
                        }
                }
                .padding(8)
            }
            .frame(height: 92)
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))

            HStack(alignment: .firstTextBaseline) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(look.title).font(.label(.subheadline)).foregroundStyle(Theme.ink)
                    Text(look.blurb).font(.caption2).foregroundStyle(Theme.inkMuted).lineLimit(1).minimumScaleFactor(0.8)
                }
                Spacer(minLength: 0)
                Image(systemName: selected ? "checkmark.circle.fill" : "circle")
                    .font(.title3)
                    .foregroundStyle(selected ? Theme.voltInk : Theme.stroke)
                    .contentTransition(.symbolEffect(.replace))
            }
        }
        .padding(10)
        .background(
            RoundedRectangle(cornerRadius: Theme.corner, style: .continuous)
                .fill(Theme.surface)
                .overlay(RoundedRectangle(cornerRadius: Theme.corner, style: .continuous)
                    .strokeBorder(selected ? Theme.voltInk : Theme.stroke.opacity(0.6), lineWidth: selected ? 2 : 1))
        )
        .scaleEffect(selected ? 1 : 0.98)
        .animation(.clash, value: selected)
    }

    private func letterColour(_ i: Int) -> Color {
        [Color(UIColor(hex: 0xFF4F8B)), Color(UIColor(hex: 0x00A3FF)),
         Color(UIColor(hex: 0xFF8A00)), Color(UIColor(hex: 0x00B47A))][i]
    }
}

struct ProfileView: View {
    @EnvironmentObject private var app: AppState
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        VStack(spacing: 0) {
            if let profile = app.profile {
                ProfileEditor(title: "Your profile", buttonTitle: "Save", initialName: profile.name,
                              initialAvatar: profile.avatar) { name, avatar in
                    app.saveProfile(name: name, avatar: avatar)
                    dismiss()
                }
                statsPanel.padding(.horizontal, Theme.gutter).padding(.bottom, 20)
            }
        }
        .clashBackground()
        .navigationBarTitleDisplayMode(.inline)
    }

    private var statsPanel: some View {
        let s = app.stats
        return Panel {
            VStack(alignment: .leading, spacing: 8) {
                SectionLabel(text: "Stats")
                LabeledContent("Solo games", value: "\(s.gamesPlayed)")
                LabeledContent("Nearby games", value: "\(s.multiplayerGames) · \(s.multiplayerWins) won")
                LabeledContent("Accuracy", value: s.questionsAnswered == 0 ? "—" : Format.percent(s.accuracy))
                LabeledContent("Best streak", value: "\(s.bestStreak)")
                ForEach(MatchSettings.soloLengths, id: \.self) { n in
                    LabeledContent("Best score (\(n))", value: s.bestScores["\(n)"].map(Format.points) ?? "—")
                }
            }
            .font(.subheadline)
            .foregroundStyle(Theme.ink)
        }
    }
}

extension Bundle {
    var versionString: String {
        let v = infoDictionary?["CFBundleShortVersionString"] as? String ?? "1.0"
        let b = infoDictionary?["CFBundleVersion"] as? String ?? "1"
        return "\(v) (\(b))"
    }
}

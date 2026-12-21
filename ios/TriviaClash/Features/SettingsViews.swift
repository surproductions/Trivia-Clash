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

                if TriviaServer.isConfigured {
                    section("Sync with the website", index: 4,
                            footer: "Keeps one name, badge and set of stats on this phone and the Beat the Clock Trivia website (or another phone). No account or email.") {
                        SyncPanel(sync: app.sync)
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
                            Text("Beat the Clock Trivia has no accounts, ads or tracking. Your name, badge, settings and stats stay on this phone. In nearby games, your name and badge are shared only with players in the same room over a direct, encrypted local connection. In online games they go through the Beat the Clock Trivia server to players in the same room. If you turn on sync, your name, badge and game totals are kept on the server so your devices match; stopping sync removes this phone from them.")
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
        let s = app.displayStats
        return Panel {
            VStack(alignment: .leading, spacing: 8) {
                SectionLabel(text: app.sync.isOn ? "Stats · all linked devices" : "Stats")
                LabeledContent("Solo games", value: "\(s.gamesPlayed)")
                LabeledContent("Party games", value: "\(s.multiplayerGames) · \(s.multiplayerWins) won")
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

// MARK: - Sync with the website

/// Turn sync on with a one-time link code, or type a code shown on the website.
struct SyncPanel: View {
    @EnvironmentObject private var app: AppState
    @ObservedObject var sync: SyncService
    @State private var shownCode: (code: String, expires: Date)?
    @State private var entering = false
    @State private var typed = ""
    @State private var error: String?
    @State private var working = false
    @State private var confirmStop = false

    private static let alphabet = Set("ABCDEFGHJKMNPQRSTUVWXYZ23456789")
    private var cleanTyped: String { String(typed.uppercased().filter { Self.alphabet.contains($0) }.prefix(6)) }

    var body: some View {
        Panel {
            VStack(alignment: .leading, spacing: 14) {
                if let shown = shownCode {
                    codeView(shown)
                } else if entering {
                    enterView
                } else if sync.isOn {
                    linkedView
                } else {
                    offView
                }
                if let error {
                    Text(error).font(.footnote).foregroundStyle(Theme.wrong)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .animation(.clash, value: sync.isOn)
        }
        .confirmationDialog("Stop syncing on this phone?", isPresented: $confirmStop, titleVisibility: .visible) {
            Button("Stop syncing", role: .destructive) { Task { await sync.stop() } }
        } message: {
            Text("This phone's stats leave the shared totals. Your other devices keep syncing.")
        }
    }

    private var offView: some View {
        VStack(alignment: .leading, spacing: 12) {
            Label("Play on the website too?", systemImage: "globe").font(.label(.body)).foregroundStyle(Theme.ink)
            Text("Link this phone with the website at \(TriviaServer.baseURL?.host ?? "the Beat the Clock Trivia website") to keep one name, badge and set of stats.")
                .font(.footnote).foregroundStyle(Theme.inkMuted).fixedSize(horizontal: false, vertical: true)
            Button(working ? "Getting a code…" : "Show a link code") { showCode() }
                .buttonStyle(.primary).disabled(working)
            Button("Enter a code from the website") { error = nil; entering = true }
                .buttonStyle(.secondary)
        }
    }

    private var linkedView: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 8) {
                Circle().fill(Theme.correct).frame(width: 10, height: 10)
                Text("Sync is on").font(.label(.body)).foregroundStyle(Theme.ink)
            }
            if let devices = sync.player?.devices, !devices.isEmpty {
                VStack(alignment: .leading, spacing: 6) {
                    ForEach(devices) { d in
                        Label(d.thisDevice ? "\(d.label) (this one)" : d.label,
                              systemImage: d.kind == "app" ? "iphone" : "globe")
                            .font(.footnote).foregroundStyle(Theme.inkMuted)
                    }
                }
            }
            Button(working ? "Getting a code…" : "Show a link code") { showCode() }
                .buttonStyle(.primary).disabled(working)
            Button { confirmStop = true } label: { Text("Stop syncing on this phone").foregroundStyle(Theme.wrong) }
                .buttonStyle(.secondary)
        }
    }

    private func codeView(_ shown: (code: String, expires: Date)) -> some View {
        VStack(spacing: 10) {
            SectionLabel(text: "Your link code")
            Text(shown.code)
                .font(.system(size: 40, weight: .black, design: .monospaced))
                .tracking(6)
                .foregroundStyle(Theme.voltInk)
                .textSelection(.enabled)
                .accessibilityLabel("Link code \(shown.code.map(String.init).joined(separator: " "))")
            TimelineView(.periodic(from: .now, by: 1)) { context in
                let left = max(0, Int(shown.expires.timeIntervalSince(context.date)))
                Text(left > 0 ? "Works once, for \(left / 60):\(String(format: "%02d", left % 60)) more" : "This code has run out.")
                    .font(.footnote.monospacedDigit()).foregroundStyle(Theme.inkMuted)
            }
            Text("On the website, choose \u{201C}I already play on the app\u{201D} (or Settings → Sync → I have a code) and type this code.")
                .font(.footnote).foregroundStyle(Theme.inkMuted).multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
            Button("Done") {
                shownCode = nil
                app.refreshSync()
            }
            .buttonStyle(.secondary)
        }
        .frame(maxWidth: .infinity)
    }

    private var enterView: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("On the website, open Settings → Sync → Show a link code, then type it here.")
                .font(.footnote).foregroundStyle(Theme.inkMuted).fixedSize(horizontal: false, vertical: true)
            TextField("ABC123", text: $typed)
                .font(.system(.title, design: .monospaced).weight(.heavy))
                .tracking(6)
                .multilineTextAlignment(.center)
                .textInputAutocapitalization(.characters)
                .autocorrectionDisabled()
                .keyboardType(.asciiCapable)
                .padding(.vertical, 10)
                .background(CardBackground(fill: Theme.surfaceRaised))
                .onChange(of: typed) { _, value in
                    let clean = String(value.uppercased().filter { Self.alphabet.contains($0) }.prefix(6))
                    if clean != value { typed = clean }
                }
                .accessibilityLabel("Link code, 6 characters")
            Text("Your name and badge will change to the ones used there, and your stats are added together.")
                .font(.caption).foregroundStyle(Theme.inkMuted).fixedSize(horizontal: false, vertical: true)
            Button(working ? "Linking…" : "Link") { claim() }
                .buttonStyle(.primary)
                .disabled(cleanTyped.count != 6 || working)
            Button("Cancel") { entering = false; typed = ""; error = nil }
                .buttonStyle(.secondary)
        }
    }

    private func showCode() {
        guard let profile = app.profile else { return }
        error = nil
        working = true
        Task { @MainActor in
            defer { working = false }
            do {
                let result = try await sync.linkCode(profile: profile, stats: app.stats)
                withAnimation(.clash) { shownCode = result }
            } catch {
                self.error = error.localizedDescription
            }
        }
    }

    private func claim() {
        error = nil
        working = true
        let code = cleanTyped
        Task { @MainActor in
            defer { working = false }
            do {
                let player = try await sync.claim(code: code, stats: app.stats)
                app.adoptShared(player)
                Haptics.result(true)
                withAnimation(.clash) {
                    entering = false
                    typed = ""
                }
            } catch {
                self.error = error.localizedDescription
                Haptics.warning()
            }
        }
    }
}

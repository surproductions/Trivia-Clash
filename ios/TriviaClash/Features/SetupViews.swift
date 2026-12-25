import SwiftUI

/// Category tiles + difficulty + length, shared by solo setup, host setup and the lobby.
struct MatchSettingsForm: View {
    @Binding var settings: MatchSettings
    let mode: GameMode
    let bank: QuestionBank?
    var showTeams: Bool = false

    private var lengths: [Int] { mode == .solo ? MatchSettings.soloLengths : MatchSettings.partyLengths }
    private var available: Int { bank?.available(for: settings) ?? 0 }

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    SectionLabel(text: "Categories")
                    Spacer()
                    Button("Surprise me") {
                        settings.categories = Array(TriviaCategory.allCases.shuffled().prefix(3))
                        Haptics.tap()
                    }
                    .font(.label(.caption))
                    Button(settings.categories.isEmpty ? "All on" : "Mix all") {
                        settings.categories = []
                        Haptics.tap()
                    }
                    .font(.label(.caption))
                    .disabled(settings.categories.isEmpty)
                }
                CategoryGrid(selected: $settings.categories, bank: bank, difficulty: settings.difficulty)
            }

            VStack(alignment: .leading, spacing: 10) {
                SectionLabel(text: "Difficulty")
                SegmentedSwitch(selection: $settings.difficulty,
                                options: DifficultyFilter.allCases.map { (value: $0, label: $0.title) })
                if settings.difficulty == .mixed || settings.difficulty == .expert {
                    Text(settings.difficulty == .expert ? "Deep-cut questions for people who really know the subject."
                         : "Easy, medium and hard together. Expert is only played when you choose it.")
                        .font(.footnote)
                        .foregroundStyle(Theme.inkMuted)
                }
            }

            VStack(alignment: .leading, spacing: 10) {
                SectionLabel(text: "Questions")
                SegmentedSwitch(selection: $settings.questionCount,
                                options: lengths.map { n in (value: n, label: mode == .solo && n == 30 ? "30 · Extended" : "\(n)") })
            }

            if showTeams {
                VStack(alignment: .leading, spacing: 10) {
                    SectionLabel(text: "Teams")
                    SegmentedSwitch(selection: $settings.teamCount,
                                    options: (2...4).map { (value: $0, label: "\($0) teams") })
                }
            }

            Toggle(isOn: $settings.finalDouble) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Double-points finale").font(.label(.body)).foregroundStyle(Theme.ink)
                    Text("The last question is worth twice as much.").font(.footnote).foregroundStyle(Theme.inkMuted)
                }
            }
            .tint(Theme.voltInk)

            if available < settings.questionCount {
                Label(available < 3 ? "Not enough questions for this combination." :
                        "Only \(available) questions match — the match will be shorter.",
                      systemImage: "exclamationmark.triangle.fill")
                    .font(.footnote)
                    .foregroundStyle(Theme.warning)
            }
        }
    }
}

struct CategoryGrid: View {
    @Binding var selected: [TriviaCategory]
    let bank: QuestionBank?
    let difficulty: DifficultyFilter

    private let columns = [GridItem(.adaptive(minimum: 104), spacing: 10)]

    var body: some View {
        LazyVGrid(columns: columns, spacing: 10) {
            ForEach(TriviaCategory.allCases) { cat in
                let isOn = selected.isEmpty || selected.contains(cat)
                let count = bank?.count(in: cat, difficulty: difficulty) ?? 0
                Button {
                    toggle(cat)
                } label: {
                    VStack(alignment: .leading, spacing: 8) {
                        Image(systemName: cat.symbol).font(.system(size: 20, weight: .bold))
                        Text(cat.title)
                            .font(.label(.footnote))
                            .multilineTextAlignment(.leading)
                            .lineLimit(2)
                            .minimumScaleFactor(0.8)
                        Text("\(count) Qs").font(.caption2).opacity(0.7)
                    }
                    .foregroundStyle(isOn ? (Theme.look.isColorful ? Color.white : Theme.onVolt) : Theme.inkMuted)
                    .frame(maxWidth: .infinity, minHeight: 92, alignment: .topLeading)
                    .padding(12)
                    .background(CardBackground(corner: 16, fill: isOn ? Theme.categoryFill(cat) : Theme.surface))
                    .scaleEffect(isOn ? 1 : 0.96)
                    .animation(.clash, value: isOn)
                }
                .buttonStyle(.press)
                .accessibilityLabel(cat.title)
                .accessibilityValue(isOn ? "Included, \(count) questions" : "Excluded")
                .accessibilityAddTraits(isOn ? .isSelected : [])
            }
        }
    }

    /// Empty selection means "all". Tapping a tile while everything is on
    /// switches to just that category; deselecting the last one returns to all.
    private func toggle(_ cat: TriviaCategory) {
        Haptics.tap()
        if selected.isEmpty {
            selected = [cat]
        } else if let i = selected.firstIndex(of: cat) {
            selected.remove(at: i)
        } else {
            selected.append(cat)
            if selected.count == TriviaCategory.allCases.count { selected = [] }
        }
    }
}

struct SoloSetupView: View {
    @EnvironmentObject private var app: AppState
    @State private var settings = MatchSettings()
    @State private var loaded = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 22) {
                Text("Solo").font(.display(.largeTitle)).foregroundStyle(Theme.ink)
                MatchSettingsForm(settings: $settings, mode: .solo, bank: app.bank)
                bestScore
                Button("Start") { app.startSolo(settings: settings.sanitized(for: .solo)) }
                    .buttonStyle(.primary)
                    .disabled((app.bank?.available(for: settings) ?? 0) < 3)
            }
            .padding(Theme.gutter)
        }
        .clashBackground()
        .navigationBarTitleDisplayMode(.inline)
        .onAppear {
            guard !loaded else { return }
            loaded = true
            settings = app.store.lastSoloSettings.sanitized(for: .solo)
        }
    }

    private var bestScore: some View {
        let best = app.stats.bestScores["\(settings.questionCount)"]
        return HStack {
            Image(systemName: "trophy.fill").foregroundStyle(Theme.voltInk)
            Text(best.map { "Personal best for \(settings.questionCount): \(Format.points($0))" } ?? "No best score yet for \(settings.questionCount) questions.")
                .font(.subheadline)
                .foregroundStyle(Theme.inkMuted)
        }
    }
}

/// Where a hosted room runs: on this phone for players nearby, or on the
/// Beat the Clock Trivia server for players anywhere (app or website).
enum HostPlace: String, Hashable {
    case nearby, online
}

struct HostSetupView: View {
    @EnvironmentObject private var app: AppState
    @State private var mode: GameMode = .ffa
    @AppStorage("tc.hostPlace") private var place: HostPlace = .nearby
    @State private var settings = MatchSettings()
    @State private var loaded = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 22) {
                Text("Host a game").font(.display(.largeTitle)).foregroundStyle(Theme.ink)
                if TriviaServer.isConfigured {
                    VStack(alignment: .leading, spacing: 10) {
                        SectionLabel(text: "Where")
                        SegmentedSwitch(selection: $place,
                                        options: [(value: HostPlace.nearby, label: "Nearby"),
                                                  (value: HostPlace.online, label: "Online")])
                    }
                }
                Panel {
                    VStack(alignment: .leading, spacing: 8) {
                        if isOnline {
                            Label("Friends join from anywhere: in the Beat the Clock Trivia app or on the website, with the room code.",
                                  systemImage: "globe")
                            Label("Needs an internet connection. If the server has been quiet, opening the room can take up to a minute.",
                                  systemImage: "wifi")
                        } else {
                            Label("Players join from their own phones nearby (Wi-Fi or Bluetooth). Keep the app open while you host.",
                                  systemImage: "dot.radiowaves.left.and.right")
                        }
                        Label("Up to 12 players.", systemImage: "person.3.fill")
                    }
                    .font(.footnote)
                    .foregroundStyle(Theme.inkMuted)
                }
                VStack(alignment: .leading, spacing: 10) {
                    SectionLabel(text: "Mode")
                    SegmentedSwitch(selection: $mode,
                                    options: [(value: GameMode.ffa, label: GameMode.ffa.title),
                                              (value: GameMode.teams, label: GameMode.teams.title)])
                }
                MatchSettingsForm(settings: $settings, mode: mode, bank: app.bank, showTeams: mode == .teams)
                Button(isOnline ? "Open online room" : "Open room") {
                    if isOnline {
                        app.hostOnline(mode: mode, settings: settings.sanitized(for: mode))
                    } else {
                        app.host(mode: mode, settings: settings.sanitized(for: mode))
                    }
                }
                    .buttonStyle(.primary)
                    .disabled((app.bank?.available(for: settings) ?? 0) < 3)
            }
            .padding(Theme.gutter)
        }
        .clashBackground()
        .navigationBarTitleDisplayMode(.inline)
        .onAppear {
            guard !loaded else { return }
            loaded = true
            settings = app.store.lastPartySettings.sanitized(for: .ffa)
        }
    }

    private var isOnline: Bool { TriviaServer.isConfigured && place == .online }
}

struct JoinView: View {
    @EnvironmentObject private var app: AppState
    @StateObject private var browser: NearbyBrowser
    @State private var code = ""
    @State private var waitingForCode = false
    @FocusState private var codeFocused: Bool

    init() {
        _browser = StateObject(wrappedValue: NearbyBrowser(profile: LocalStore.shared.profile
            ?? Profile(id: UUID().uuidString, name: "Player", avatar: 0)))
    }

    private var normalized: String { RoomCode.normalize(code) }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 22) {
                Text("Join a game").font(.display(.largeTitle)).foregroundStyle(Theme.ink)

                VStack(alignment: .leading, spacing: 10) {
                    SectionLabel(text: "Room code")
                    TextField("ABCDE", text: $code)
                        .font(.system(.largeTitle, design: .monospaced).weight(.heavy))
                        .tracking(8)
                        .multilineTextAlignment(.center)
                        .textInputAutocapitalization(.characters)
                        .autocorrectionDisabled()
                        .keyboardType(.asciiCapable)
                        .submitLabel(.join)
                        .focused($codeFocused)
                        .padding(.vertical, 14)
                        .background(CardBackground())
                        .onChange(of: code) { _, value in
                            let n = RoomCode.normalize(value)
                            if n != value { code = n }
                        }
                        .onSubmit(joinByCode)
                        .accessibilityLabel("Room code, 5 characters")
                    Text("Codes never use O, 0, I, 1 or L, so there's nothing to mix up.")
                        .font(.footnote)
                        .foregroundStyle(Theme.inkMuted)
                    Button(waitingForCode ? "Looking for \(normalized)…" : "Join") { joinByCode() }
                        .buttonStyle(.primary)
                        .disabled(!RoomCode.isValid(normalized) || waitingForCode)
                }

                VStack(alignment: .leading, spacing: 10) {
                    HStack {
                        SectionLabel(text: "Nearby rooms")
                        ProgressView().controlSize(.small)
                    }
                    if let error = browser.error {
                        Label(error, systemImage: "lock.shield").font(.footnote).foregroundStyle(Theme.warning)
                    }
                    if browser.rooms.isEmpty {
                        Text("Searching for games hosted nearby… Make sure Wi-Fi or Bluetooth is on.")
                            .font(.subheadline)
                            .foregroundStyle(Theme.inkMuted)
                            .padding(.vertical, 8)
                    }
                    ForEach(browser.rooms) { room in
                        Button { join(room) } label: {
                            HStack {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text("\(room.hostName)'s room").font(.label(.body)).foregroundStyle(Theme.ink)
                                    Text(room.code).font(.system(.subheadline, design: .monospaced).weight(.bold))
                                        .foregroundStyle(Theme.inkMuted)
                                }
                                Spacer()
                                Image(systemName: "arrow.right.circle.fill").font(.title2).foregroundStyle(Theme.voltInk)
                            }
                            .padding(14)
                            .background(CardBackground())
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Join \(room.hostName)'s room, code \(room.code)")
                    }
                }
            }
            .padding(Theme.gutter)
        }
        .clashBackground()
        .navigationBarTitleDisplayMode(.inline)
        .onAppear {
            browser.start()
            if let pending = app.pendingJoinCode {
                code = pending
                app.pendingJoinCode = nil
                joinByCode()
            }
        }
        // A nearby guest keeps using the browser's connection; otherwise stop searching.
        .onDisappear { if !(app.session is NearbyGuestSession) { browser.stop() } }
        .onChange(of: browser.rooms) { _, _ in
            if waitingForCode, let room = browser.room(withCode: normalized) { join(room) }
        }
    }

    /// Looks for the code nearby and online at the same time; whichever has it wins.
    private func joinByCode() {
        guard RoomCode.isValid(normalized) else { return }
        codeFocused = false
        if let room = browser.room(withCode: normalized) {
            join(room)
            return
        }
        waitingForCode = true
        let code = normalized
        if TriviaServer.isConfigured {
            Task { @MainActor in
                if await TriviaServer.roomExists(code) == true, waitingForCode, normalized == code {
                    waitingForCode = false
                    browser.error = nil
                    app.joinOnline(code: code)
                }
            }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 12) {
            if waitingForCode {
                waitingForCode = false
                browser.error = TriviaServer.isConfigured
                    ? "No room with code \(code) found nearby or online. Check the code."
                    : "No room with code \(code) found nearby. Check the code and that you're near the host."
            }
        }
    }

    private func join(_ room: NearbyRoom) {
        waitingForCode = false
        browser.error = nil
        app.join(room: room, browser: browser)
    }
}

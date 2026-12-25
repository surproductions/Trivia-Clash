import Foundation
import Security
import SwiftUI
import UIKit

// Online play and sync through the Beat the Clock Trivia server (web/ in this repository,
// hosted on Render). The server runs the same match rules as MatchEngine.swift and
// sends each player the same PlayerView JSON a nearby host would, so every game
// screen works unchanged. Protocol: docs/ONLINE.md.

enum TriviaServer {
    /// The server's address, from Info.plist (TCServerURL, set in project.yml).
    static var baseURL: URL? {
        guard let raw = Bundle.main.object(forInfoDictionaryKey: "TCServerURL") as? String,
              let url = URL(string: raw.trimmingCharacters(in: .whitespaces)), url.scheme == "https" || url.scheme == "http"
        else { return nil }
        return url
    }

    static var isConfigured: Bool { baseURL != nil }

    static var socketURL: URL? {
        guard let base = baseURL, var comps = URLComponents(url: base, resolvingAgainstBaseURL: false) else { return nil }
        comps.scheme = base.scheme == "https" ? "wss" : "ws"
        comps.path = "/ws"
        return comps.url
    }

    /// A link anyone can open in a browser to join the room (also opens on the website).
    static func joinLink(_ code: String) -> URL? { baseURL?.appendingPathComponent("join").appendingPathComponent(code) }

    /// Whether an online room with this code is running. nil when the server can't be reached.
    static func roomExists(_ code: String) async -> Bool? {
        guard let url = baseURL?.appendingPathComponent("api/rooms").appendingPathComponent(code) else { return nil }
        var request = URLRequest(url: url, timeoutInterval: 8)
        request.cachePolicy = .reloadIgnoringLocalCacheData
        guard let (_, response) = try? await URLSession.shared.data(for: request),
              let http = response as? HTTPURLResponse else { return nil }
        if http.statusCode == 200 { return true }
        if http.statusCode == 404 { return false }
        return nil
    }
}

// MARK: - Online game session

/// A game whose authoritative engine runs on the server. Players on the website and
/// in the app share the room.
final class OnlineSession: GameSession {
    static let protocolVersion = 1

    private let profile: Profile
    private let seen: [String]
    private var create: (mode: GameMode, settings: MatchSettings)?
    private(set) var roomCode: String?
    private let secret: String
    private var task: URLSessionWebSocketTask?
    private var heartbeatTimer: Timer?
    private var reconnectDeadline: Date?
    private var everConnected = false
    private var finished = false
    private var attempt = 0
    /// Whether the server accepted this socket (welcome received).
    private var welcomed = false
    /// Question ids served in this session, to avoid repeats in later games.
    private(set) var servedQuestionIds: [String] = []

    init(profile: Profile, create: (mode: GameMode, settings: MatchSettings)? = nil, code: String? = nil, seen: [String]) {
        self.profile = profile
        self.create = create
        self.roomCode = code
        self.seen = seen
        secret = Self.seatSecret()
        super.init(myId: profile.id)
        connection = .connecting
        // Render's free plan sleeps when idle and takes up to a minute to wake.
        reconnectDeadline = Date().addingTimeInterval(75)
        UIApplication.shared.isIdleTimerDisabled = true
        let t = Timer(timeInterval: 1, repeats: true) { [weak self] _ in self?.heartbeat() }
        RunLoop.main.add(t, forMode: .common)
        heartbeatTimer = t
        connect()
    }

    /// One seat secret per phone, so rejoining a room after the app was closed always
    /// works, while nobody else can take this player's seat.
    private static func seatSecret() -> String {
        let key = "tc.onlineSecret"
        if let s = UserDefaults.standard.string(forKey: key), s.count >= 16 { return s }
        var bytes = [UInt8](repeating: 0, count: 24)
        _ = SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
        let s = bytes.map { String(format: "%02x", $0) }.joined()
        UserDefaults.standard.set(s, forKey: key)
        return s
    }

    override var title: String { view?.room.mode.title ?? "Online" }
    override var isOnline: Bool { true }
    override var shareLink: URL? { view.flatMap { TriviaServer.joinLink($0.room.code) } }

    private func connect() {
        guard !finished, let url = TriviaServer.socketURL else {
            connection = .lost("Online play isn't set up in this version of the app.")
            return
        }
        task?.cancel(with: .goingAway, reason: nil)
        let task = URLSession.shared.webSocketTask(with: url)
        task.maximumMessageSize = 256 * 1024
        self.task = task
        welcomed = false
        task.resume()
        var hello: [String: Any] = [
            "t": "hello", "v": Self.protocolVersion, "playerId": profile.id, "secret": secret,
            "name": profile.name, "avatar": profile.avatar, "seen": Array(seen.suffix(300)),
            "supports": ["expert"],
        ]
        if let code = roomCode {
            hello["code"] = code
        } else if let create {
            hello["create"] = ["mode": create.mode.rawValue, "settings": Self.json(create.settings) ?? [String: Any]()] as [String: Any]
        }
        send(hello)
        receive(on: task)
    }

    private func receive(on task: URLSessionWebSocketTask) {
        task.receive { [weak self] result in
            DispatchQueue.main.async {
                guard let self, task === self.task else { return }
                switch result {
                case .success(let message):
                    var data: Data?
                    switch message {
                    case .string(let text): data = text.data(using: .utf8)
                    case .data(let d): data = d
                    @unknown default: data = nil
                    }
                    if let data { self.handle(data) }
                    self.receive(on: task)
                case .failure:
                    self.dropped()
                }
            }
        }
    }

    private func dropped() {
        guard !finished else { return }
        if case .lost = connection { return }
        connection = everConnected ? .reconnecting : .connecting
        if reconnectDeadline == nil { reconnectDeadline = Date().addingTimeInterval(60) }
        attempt += 1
        task = nil
        let delay = min(0.5 * Double(attempt), 3)
        DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in
            guard let self, !self.finished, self.task == nil else { return }
            self.connect()
        }
    }

    private func heartbeat() {
        if connection == .connected {
            send(["t": "ping", "sentAt": Monotonic.nowMs()])
        } else if let deadline = reconnectDeadline, Date() > deadline {
            lose(everConnected ? "Lost connection to the game." : "Couldn't reach the game server. Check your connection and try again.")
        }
    }

    private func lose(_ reason: String) {
        connection = .lost(reason)
        stop()
    }

    private func stop() {
        finished = true
        heartbeatTimer?.invalidate()
        task?.cancel(with: .normalClosure, reason: nil)
        task = nil
        UIApplication.shared.isIdleTimerDisabled = false
    }

    private struct Incoming: Decodable {
        var t: String
        var code: String?
        var view: PlayerView?
        var outcome: SubmitOutcome?
        var sentAt: Int64?
        var serverNow: Int64?
        var reason: String?
        var message: String?
    }

    private func handle(_ data: Data) {
        let now = Monotonic.nowMs()
        guard let m = try? JSONDecoder().decode(Incoming.self, from: data) else { return }
        switch m.t {
        case "welcome":
            welcomed = true
            roomCode = m.code
            create = nil
            everConnected = true
            attempt = 0
            reconnectDeadline = nil
            connection = .connected
            // A quick burst of clock probes; the lowest-latency sample wins.
            for i in 0..<6 {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.15 * Double(i)) { [weak self] in
                    self?.send(["t": "ping", "sentAt": Monotonic.nowMs()])
                }
            }
        case "state":
            guard let newView = m.view else { return }
            apply(newView, receivedAt: now)
            if let qid = newView.round?.qid, !servedQuestionIds.contains(qid) { servedQuestionIds.append(qid) }
        case "submitResult":
            guard let outcome = m.outcome else { return }
            switch outcome.status {
            case .accepted, .alreadyAnswered: pendingChoice = outcome.choice
            case .tooLate:
                pendingChoice = nil
                notice = "Time's up — that answer arrived too late."
            case .notActive: pendingChoice = nil
            }
        case "pong":
            if let sentAt = m.sentAt, let serverNow = m.serverNow {
                recordClockSample(sentAt: sentAt, authorityNow: serverNow, receivedAt: now)
            }
        case "ping":
            if let sentAt = m.sentAt { send(["t": "pong", "sentAt": sentAt]) }
        case "notice":
            if let text = m.message { notice = text }
        case "rejected":
            // Refused on joining (the room is gone or full): nothing to wait for.
            let reason = m.reason ?? "That didn't work."
            if !welcomed { lose(reason) } else { notice = reason }
        case "closed":
            lose(m.reason ?? "This game has ended.")
        default:
            break
        }
    }

    private func send(_ object: [String: Any]) {
        guard let task, let data = try? JSONSerialization.data(withJSONObject: object),
              let text = String(data: data, encoding: .utf8) else { return }
        task.send(.string(text)) { _ in }
    }

    private static func json<T: Encodable>(_ value: T) -> Any? {
        guard let data = try? JSONEncoder().encode(value) else { return nil }
        return try? JSONSerialization.jsonObject(with: data)
    }

    // MARK: Actions

    override func submit(choice: Int) {
        guard let round = view?.round, pendingChoice == nil, !round.closed, isRevealed(round) else { return }
        pendingChoice = choice
        send(["t": "submit", "round": round.no, "choice": choice, "elapsedMs": reactionMs(round)])
    }

    override func setReady(_ ready: Bool) { send(["t": "ready", "ready": ready]) }
    override func setTeam(target: String, team: Int) { send(["t": "team", "target": target, "team": team]) }
    override func shuffleTeams() { send(["t": "shuffle"]) }
    override func updateSettings(_ settings: MatchSettings, mode: GameMode?) {
        var m: [String: Any] = ["t": "settings", "settings": Self.json(settings) ?? [String: Any]()]
        if let mode { m["mode"] = mode.rawValue }
        send(m)
    }
    override func start() { send(["t": "start"]) }
    override func skipReveal() { send(["t": "skip"]) }
    override func rematch() { send(["t": "rematch"]) }
    override func kick(_ playerId: String) { send(["t": "kick", "target": playerId]) }

    /// The host leaving hands the room to someone else; the game keeps going.
    override func leave() {
        send(["t": "leave"])
        let task = self.task
        finished = true
        heartbeatTimer?.invalidate()
        UIApplication.shared.isIdleTimerDisabled = false
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { task?.cancel(with: .normalClosure, reason: nil) }
    }

    /// Back from the background: the socket may have died while the app was asleep,
    /// so start a fresh connection with a fresh deadline instead of giving up at once.
    override func resume() {
        guard !finished else { return }
        if case .lost = connection { return }
        reconnectDeadline = Date().addingTimeInterval(45)
        // A socket that still says "connected" reports its error by itself if it died.
        guard connection != .connected else { return }
        attempt = 0
        task?.cancel(with: .goingAway, reason: nil)
        task = nil
        connect()
    }

    deinit { heartbeatTimer?.invalidate() }
}

// MARK: - Sync with the website

/// What the server knows about a linked player: one name and badge, and the
/// stats of every linked device added together.
struct SyncPlayer: Codable, Equatable {
    struct Device: Codable, Equatable, Identifiable {
        var label: String
        var kind: String
        var at: Double
        var thisDevice: Bool
        var id: String { "\(kind)|\(label)|\(at)" }
    }
    var id: String
    var name: String
    var avatar: Int
    var profileAt: Double
    var totals: SoloStats
    var devices: [Device]
}

struct SyncError: LocalizedError {
    let message: String
    var errorDescription: String? { message }
}

/// Links this phone with the website (or another phone) through a one-time code.
/// No account or email: the server gives each linked device a random token.
/// Published values change on the main thread only.
final class SyncService: ObservableObject {
    @Published private(set) var player: SyncPlayer?
    @Published private(set) var busy = false

    private let defaults: UserDefaults
    private var token: String? {
        get { defaults.string(forKey: "tc.syncToken") }
        set { defaults.set(newValue, forKey: "tc.syncToken") }
    }

    var isOn: Bool { token != nil }

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        if let data = defaults.data(forKey: "tc.syncPlayer") {
            player = try? JSONDecoder().decode(SyncPlayer.self, from: data)
        }
    }

    private func remember(_ p: SyncPlayer?) {
        if let p, let data = try? JSONEncoder().encode(p) { defaults.set(data, forKey: "tc.syncPlayer") }
        else { defaults.removeObject(forKey: "tc.syncPlayer") }
        onMain { self.player = p }
    }

    private func setBusy(_ value: Bool) { onMain { self.busy = value } }

    private func onMain(_ work: @escaping () -> Void) {
        if Thread.isMainThread { work() } else { DispatchQueue.main.async(execute: work) }
    }

    private struct PlayerReply: Decodable { var player: SyncPlayer; var token: String? }
    private struct CodeReply: Decodable { var code: String; var expiresInSec: Int }
    private struct ErrorReply: Decodable { var error: String }

    private func call<T: Decodable>(_ method: String, _ path: String, body: [String: Any]? = nil,
                                    auth: Bool = true, bearer: String? = nil, as type: T.Type) async throws -> T {
        guard let url = TriviaServer.baseURL?.appendingPathComponent(path) else {
            throw SyncError(message: "Sync isn't set up in this version of the app.")
        }
        var request = URLRequest(url: url, timeoutInterval: 70)
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if auth, let token = bearer ?? token { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        if let body { request.httpBody = try JSONSerialization.data(withJSONObject: body) }
        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await URLSession.shared.data(for: request)
        } catch {
            throw SyncError(message: "Can't reach Beat the Clock Trivia right now. Check your connection.")
        }
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        if status == 401, auth, bearer == nil {
            token = nil
            remember(nil)
        }
        guard (200..<300).contains(status) else {
            let message = (try? JSONDecoder().decode(ErrorReply.self, from: data))?.error ?? "Something went wrong. Try again."
            throw SyncError(message: message)
        }
        return try JSONDecoder().decode(T.self, from: data)
    }

    private static func statsJSON(_ stats: SoloStats) -> [String: Any] {
        guard let data = try? JSONEncoder().encode(stats),
              let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return [:] }
        return object
    }

    private var deviceLabel: String { "\(UIDevice.current.model) app" }

    /// Turns sync on with this phone as the first device.
    func start(profile: Profile, stats: SoloStats) async throws {
        guard token == nil else { return }
        setBusy(true)
        defer { setBusy(false) }
        let reply = try await call("POST", "api/sync/register",
                                   body: ["name": profile.name, "avatar": profile.avatar, "kind": "app",
                                          "label": deviceLabel, "stats": Self.statsJSON(stats)],
                                   auth: false, as: PlayerReply.self)
        token = reply.token
        remember(reply.player)
    }

    /// A short one-time code to type on the website or another phone.
    func linkCode(profile: Profile, stats: SoloStats) async throws -> (code: String, expires: Date) {
        if token == nil { try await start(profile: profile, stats: stats) }
        let reply = try await call("POST", "api/sync/link", as: CodeReply.self)
        return (reply.code, Date().addingTimeInterval(TimeInterval(reply.expiresInSec)))
    }

    /// Joins the player that showed this code. Returns the shared name and badge.
    func claim(code: String, stats: SoloStats) async throws -> SyncPlayer {
        setBusy(true)
        defer { setBusy(false) }
        let reply = try await call("POST", "api/sync/claim",
                                   body: ["code": code, "kind": "app", "label": deviceLabel, "stats": Self.statsJSON(stats)],
                                   auth: false, as: PlayerReply.self)
        token = reply.token
        remember(reply.player)
        return reply.player
    }

    @discardableResult
    func refresh() async -> SyncPlayer? {
        guard token != nil, let reply = try? await call("GET", "api/sync/me", as: PlayerReply.self) else { return nil }
        remember(reply.player)
        return reply.player
    }

    func push(profile: Profile, at: Date) async {
        guard token != nil,
              let reply = try? await call("PUT", "api/sync/profile",
                                          body: ["name": profile.name, "avatar": profile.avatar,
                                                 "at": Int64(at.timeIntervalSince1970 * 1000)],
                                          as: PlayerReply.self) else { return }
        remember(reply.player)
    }

    func push(stats: SoloStats) async {
        guard token != nil,
              let reply = try? await call("PUT", "api/sync/stats", body: ["stats": Self.statsJSON(stats)],
                                          as: PlayerReply.self) else { return }
        remember(reply.player)
    }

    /// Stops syncing on this phone; the other devices keep their link.
    func stop() async {
        guard let current = token else { return }
        token = nil
        remember(nil)
        struct Ok: Decodable {}
        _ = try? await call("DELETE", "api/sync/device", bearer: current, as: Ok.self)
    }

    /// Forgets the link without telling the server (used by "Delete all my data").
    func forget() {
        token = nil
        remember(nil)
    }
}

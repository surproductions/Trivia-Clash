import XCTest
@testable import TriviaClash

final class QuestionBankTests: XCTestCase {
    private func bundled() throws -> QuestionBank {
        try QuestionBank.loadBundled(from: Bundle(for: AppState.self))
    }

    func testBundledBankDecryptsAndIsValid() throws {
        let bank = try bundled()
        XCTAssertGreaterThanOrEqual(bank.questions.count, 10_000)
        XCTAssertEqual(Set(bank.questions.map(\.id)).count, bank.questions.count, "ids must be unique")
        XCTAssertEqual(Set(bank.questions.map { $0.prompt.lowercased() }).count, bank.questions.count, "prompts must be unique")
        for q in bank.questions {
            XCTAssertEqual(q.options.count, 4, q.id)
            XCTAssertTrue((0..<4).contains(q.answer), q.id)
            XCTAssertEqual(Set(q.options.map { $0.lowercased() }).count, 4, "duplicate options in \(q.id)")
            XCTAssertFalse(q.explanation.isEmpty, q.id)
            XCTAssertTrue(q.source.hasPrefix("https://"), q.id)
            XCTAssertTrue(q.id.hasPrefix(q.category.rawValue + "-"), q.id)
        }
    }

    func testEveryCategoryHasEnoughQuestionsForEveryDifficulty() throws {
        let bank = try bundled()
        for cat in TriviaCategory.allCases {
            // The default (mixed) count leaves Expert out, so count the whole category here.
            XCTAssertGreaterThanOrEqual(bank.questions.filter { $0.category == cat }.count, 550, cat.rawValue)
            XCTAssertEqual(bank.count(in: cat) + bank.count(in: cat, difficulty: .expert),
                           bank.questions.filter { $0.category == cat }.count, "mixed + expert = all, \(cat.rawValue)")
            for d in DifficultyFilter.allCases {
                XCTAssertGreaterThanOrEqual(bank.count(in: cat, difficulty: d), 60, "\(cat.rawValue) \(d.rawValue)")
            }
        }
    }

    func testAnswersAreNotAlwaysInTheSamePosition() throws {
        let positions = Set(try bundled().questions.map(\.answer))
        XCTAssertEqual(positions, [0, 1, 2, 3])
    }

    func testTamperedBundleIsRejected() throws {
        guard let url = Bundle(for: AppState.self).url(forResource: "questions", withExtension: "bin") else {
            return XCTFail("bundle missing")
        }
        var data = try Data(contentsOf: url)
        data[data.count / 2] ^= 0xFF
        XCTAssertThrowsError(try QuestionBank.decode(encrypted: data))
    }

    func testMixedLeavesExpertOutAndExpertIsOptIn() {
        let bank = QuestionBank(questions: Difficulty.allCases.enumerated().map {
            Fixtures.question($0.offset, category: .space, difficulty: $0.element)
        })
        XCTAssertEqual(bank.count(in: .space), 3)
        XCTAssertEqual(bank.count(in: .space, difficulty: .expert), 1)
        let mixed = bank.pick(settings: MatchSettings(questionCount: 5, categories: [.space], difficulty: .mixed), seen: [], count: 5)
        XCTAssertFalse(mixed.contains { $0.difficulty == .expert })
        let expert = bank.pick(settings: MatchSettings(questionCount: 5, categories: [.space], difficulty: .expert), seen: [], count: 5)
        XCTAssertEqual(expert.map(\.difficulty), [.expert])
    }

    func testPickRespectsCategoryAndDifficulty() {
        let bank = Fixtures.bank(160)
        var rng = SplitMix64(seed: 3)
        let settings = MatchSettings(questionCount: 5, categories: [.science, .history], difficulty: .medium)
        let picked = bank.pick(settings: settings, seen: [], count: 5, using: &rng)
        XCTAssertFalse(picked.isEmpty)
        XCTAssertTrue(picked.allSatisfy { [.science, .history].contains($0.category) && $0.difficulty == .medium })
    }

    func testPickPrefersUnseenQuestionsAndHasNoDuplicates() {
        let bank = Fixtures.bank(64)
        var rng = SplitMix64(seed: 9)
        let seen = Set(bank.questions.prefix(50).map(\.id))
        let picked = bank.pick(settings: MatchSettings(questionCount: 20), seen: seen, count: 20, using: &rng)
        XCTAssertEqual(picked.count, 20)
        XCTAssertEqual(Set(picked.map(\.id)).count, 20)
        XCTAssertEqual(picked.filter { !seen.contains($0.id) }.count, 14, "all 14 unseen questions come first")
    }

    func testMixedPickSpreadsAcrossCategories() {
        let bank = Fixtures.bank(320)
        var rng = SplitMix64(seed: 5)
        let picked = bank.pick(settings: MatchSettings(questionCount: 16), seen: [], count: 16, using: &rng)
        XCTAssertEqual(Set(picked.map(\.category)).count, 16)
    }
}

final class WireProtocolTests: XCTestCase {
    func testClientMessagesRoundTrip() throws {
        let messages: [ClientMessage] = [
            .hello(playerId: "p", name: "Sam", avatar: 3, seen: ["a", "b"], protocolVersion: 1),
            .setReady(ready: true), .setTeam(target: "p", team: 2),
            .submit(round: 4, choice: 1, elapsedMs: 2_345), .ping(sentAt: 123), .pong(sentAt: 456), .leave(reason: "bye"),
        ]
        for m in messages {
            let data = try XCTUnwrap(WireProtocol.encode(m))
            XCTAssertEqual(WireProtocol.decode(ClientMessage.self, from: data), m)
        }
    }

    func testHostStateMessageCarriesNoAnswerBeforeClose() throws {
        let e = Fixtures.engine()
        let open = try e.startStandard(["host", "guest"])
        let message = HostMessage.state(view: e.view(for: "guest", now: open + 50))
        let data = try XCTUnwrap(WireProtocol.encode(message))
        let json = String(decoding: data, as: UTF8.self)
        XCTAssertFalse(json.contains("correctChoice"))
        XCTAssertFalse(json.contains("explanation"))
        XCTAssertEqual(WireProtocol.decode(HostMessage.self, from: data), message)
    }

    func testGarbageIsIgnored() {
        XCTAssertNil(WireProtocol.decode(ClientMessage.self, from: Data("{\"nope\":1}".utf8)))
    }
}

final class ClockSyncTests: XCTestCase {
    private func view(serverNow: Int64, version: Int = 2, round: RoundView? = nil) -> PlayerView {
        PlayerView(serverNow: serverNow, version: version, me: "me",
                   room: RoomInfo(id: "r", code: "ABCDE", mode: .ffa, status: .question, hostId: "h", questionCount: 10,
                                  totalRounds: 10, categories: [], difficulty: .mixed, teamCount: 2, finalDouble: false,
                                  matchNo: 1, currentRound: 1, phaseEndsAt: serverNow + 10_000, maxPlayers: 12),
                   members: [], teams: nil, round: round, reveal: nil)
    }

    private func round(opensAt: Int64) -> RoundView {
        RoundView(no: 1, total: 10, category: .general, difficulty: .easy, prompt: "Q?", options: ["a", "b", "c", "d"],
                  opensAt: opensAt, closesAt: opensAt + 10_000, multiplier: 1, answeredCount: 0, myChoice: nil, closed: false)
    }

    func testClockOffsetUsesLowestLatencySample() {
        let session = GameSession(myId: "me")
        // Local and host clocks differ by exactly 1,000,000 ms.
        session.recordClockSample(sentAt: 1_000, authorityNow: 1_001_150, receivedAt: 1_300) // rtt 300, skewed
        session.recordClockSample(sentAt: 2_000, authorityNow: 1_002_010, receivedAt: 2_020) // rtt 20, accurate
        session.recordClockSample(sentAt: 3_000, authorityNow: 1_003_200, receivedAt: 3_250) // rtt 250
        XCTAssertTrue(session.hasClockSync)
        XCTAssertEqual(session.clockOffsetMs, 1_000_000)
        XCTAssertEqual(session.localTime(ofAuthority: 1_010_000), 10_000)
    }

    func testEveryPhoneRevealsAtTheSharedMoment() {
        let session = GameSession(myId: "me")
        session.recordClockSample(sentAt: 0, authorityNow: 1_000_000, receivedAt: 0)
        // The question arrives 300 ms early (delivery lead) and is revealed at the scheduled time.
        session.apply(view(serverNow: 1_004_700, round: round(opensAt: 1_005_000)), receivedAt: 4_700)
        let r = session.view!.round!
        XCTAssertFalse(session.isRevealed(r, now: 4_999))
        XCTAssertTrue(session.isRevealed(r, now: 5_000))
        XCTAssertEqual(session.reactionMs(r, now: 7_500), 2_500)
        XCTAssertEqual(session.remainingMs(until: r.closesAt, now: 5_000), 10_000)
    }

    func testLateArrivingQuestionStartsThePlayersClockOnArrival() {
        let session = GameSession(myId: "me")
        session.recordClockSample(sentAt: 0, authorityNow: 1_000_000, receivedAt: 0)
        // E.g. after a reconnect the question shows up 2 s after the shared reveal.
        session.apply(view(serverNow: 1_007_000, round: round(opensAt: 1_005_000)), receivedAt: 7_000)
        let r = session.view!.round!
        XCTAssertEqual(session.reactionMs(r, now: 8_000), 1_000, "reaction is measured from when the player saw it")
        XCTAssertEqual(session.remainingMs(until: r.closesAt, now: 8_000), 7_000, "but the deadline doesn't move")
    }

    func testStaleViewsAreIgnored() {
        let session = GameSession(myId: "me")
        session.apply(view(serverNow: 100, version: 5), receivedAt: 0)
        session.apply(view(serverNow: 50, version: 4), receivedAt: 10)
        XCTAssertEqual(session.view?.version, 5)
    }
}

final class ProfileTests: XCTestCase {
    func testNamesAreCleanedAndValidated() {
        XCTAssertEqual(Profile.clean("  Ada   Lovelace  "), "Ada Lovelace")
        XCTAssertEqual(Profile.clean("ABCDEFGHIJKLMNOPQRST"), "ABCDEFGHIJKLMNOP")
        XCTAssertFalse(Profile.isValid("A"))
        XCTAssertTrue(Profile.isValid("Al"))
        XCTAssertFalse(Profile.isValid("shitlord"))
    }
}

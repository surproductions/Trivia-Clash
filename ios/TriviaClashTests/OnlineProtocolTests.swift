import XCTest
@testable import TriviaClash

/// The online server (web/lib/engine.js) sends the same PlayerView JSON as a nearby
/// host. These views were produced by the server's engine; if they stop decoding,
/// the app and the website can no longer share a room.
final class OnlineProtocolTests: XCTestCase {
    private let questionView = #"""
{"serverNow":5400,"version":6,"me":"guest","room":{"id":"a8bbbd2d-bc4b-4ddf-b857-fa7eb8681a6f","code":"ABCDE","mode":"teams","status":"question","hostId":"host","questionCount":5,"totalRounds":5,"categories":[],"difficulty":"mixed","teamCount":2,"finalDouble":true,"matchNo":1,"currentRound":1,"phaseEndsAt":15600,"maxPlayers":12},"members":[{"id":"host","name":"Hosty","avatar":0,"team":0,"ready":true,"host":true,"connected":true,"left":false,"score":0,"correct":0,"answered":0,"streak":0,"bestStreak":0,"fastestMs":null,"avgMs":null,"lastPoints":0,"lastCorrect":null,"rank":1,"lockedIn":false},{"id":"guest","name":"Guesty","avatar":3,"team":1,"ready":true,"host":false,"connected":true,"left":false,"score":0,"correct":0,"answered":0,"streak":0,"bestStreak":0,"fastestMs":null,"avgMs":null,"lastPoints":0,"lastCorrect":null,"rank":1,"lockedIn":false}],"teams":[{"index":0,"size":1,"score":0,"total":0,"correct":0,"rank":1},{"index":1,"size":1,"score":0,"total":0,"correct":0,"rank":1}],"round":{"no":1,"qid":"popculture-3edff7921e","total":5,"category":"popculture","difficulty":"medium","prompt":"Which stretchy putty bounces and comes in an egg?","options":["Slime","Silly Putty","Flubber","Play-Doh"],"opensAt":5200,"closesAt":15200,"multiplier":1,"answeredCount":0,"myChoice":null,"closed":false},"reveal":null}
"""#

    private let revealView = #"""
{"serverNow":16400,"version":8,"me":"guest","room":{"id":"a8bbbd2d-bc4b-4ddf-b857-fa7eb8681a6f","code":"ABCDE","mode":"teams","status":"reveal","hostId":"host","questionCount":5,"totalRounds":5,"categories":[],"difficulty":"mixed","teamCount":2,"finalDouble":true,"matchNo":1,"currentRound":1,"phaseEndsAt":22600,"maxPlayers":12},"members":[{"id":"host","name":"Hosty","avatar":0,"team":0,"ready":true,"host":true,"connected":true,"left":false,"score":0,"correct":0,"answered":0,"streak":0,"bestStreak":0,"fastestMs":null,"avgMs":null,"lastPoints":0,"lastCorrect":null,"rank":1,"lockedIn":false},{"id":"guest","name":"Guesty","avatar":3,"team":1,"ready":true,"host":false,"connected":true,"left":false,"score":0,"correct":0,"answered":1,"streak":0,"bestStreak":0,"fastestMs":null,"avgMs":null,"lastPoints":0,"lastCorrect":false,"rank":1,"lockedIn":false}],"teams":[{"index":0,"size":1,"score":0,"total":0,"correct":0,"rank":1},{"index":1,"size":1,"score":0,"total":0,"correct":0,"rank":1}],"round":{"no":1,"qid":"popculture-3edff7921e","total":5,"category":"popculture","difficulty":"medium","prompt":"Which stretchy putty bounces and comes in an egg?","options":["Slime","Silly Putty","Flubber","Play-Doh"],"opensAt":5200,"closesAt":15200,"multiplier":1,"answeredCount":1,"myChoice":2,"closed":true},"reveal":{"correctChoice":1,"explanation":"It was invented during World War II.","source":"https://en.wikipedia.org/wiki/Silly_Putty","my":{"correct":false,"points":0,"base":0,"speed":0,"streakBonus":0,"responseMs":1000},"distribution":[0,0,1,0]}}
"""#

    func testServerQuestionViewDecodes() throws {
        let view = try JSONDecoder().decode(PlayerView.self, from: Data(questionView.utf8))
        XCTAssertEqual(view.room.status, .question)
        XCTAssertEqual(view.room.mode, .teams)
        XCTAssertEqual(view.members.count, 2)
        XCTAssertEqual(view.teams?.count, 2)
        let round = try XCTUnwrap(view.round)
        XCTAssertEqual(round.options.count, 4)
        XCTAssertNotNil(round.qid)
        XCTAssertNil(view.reveal, "the answer must not be sent before the round closes")
    }

    func testServerRevealViewDecodes() throws {
        let view = try JSONDecoder().decode(PlayerView.self, from: Data(revealView.utf8))
        XCTAssertEqual(view.room.status, .reveal)
        let reveal = try XCTUnwrap(view.reveal)
        XCTAssertEqual(reveal.distribution.reduce(0, +), 1)
        XCTAssertEqual(reveal.my?.responseMs, 1000)
    }

    func testRoundViewWithoutQidStillDecodes() throws {
        // Nearby hosts don't send qid.
        let round = RoundView(no: 1, total: 10, category: .general, difficulty: .easy, prompt: "Q?",
                              options: ["a", "b", "c", "d"], opensAt: 0, closesAt: 10_000, multiplier: 1,
                              answeredCount: 0, myChoice: nil, closed: false)
        let data = try JSONEncoder().encode(round)
        XCTAssertNil(try JSONDecoder().decode(RoundView.self, from: data).qid)
    }
}

import XCTest

/// Drives the app through a real solo match and a lobby, saving App Store
/// screenshots. Run by .github/workflows/screenshots.yml; not part of the
/// normal test scheme.
final class AppStoreScreenshots: XCTestCase {
    private var app: XCUIApplication!
    private var outDir: URL?

    override func setUpWithError() throws {
        continueAfterFailure = true
        if let dir = ProcessInfo.processInfo.environment["SHOT_DIR"], !dir.isEmpty {
            outDir = URL(fileURLWithPath: dir, isDirectory: true)
            try? FileManager.default.createDirectory(at: outDir!, withIntermediateDirectories: true)
        }
        // Accept any system prompt (local network, notifications) so it never covers a shot.
        addUIInterruptionMonitor(withDescription: "System alert") { alert in
            for label in ["Allow", "OK", "Allow While Using App", "Continue"] where alert.buttons[label].exists {
                alert.buttons[label].tap()
                return true
            }
            return false
        }
        app = XCUIApplication()
        app.launch()
    }

    func testCaptureScreenshots() throws {
        onboard()
        shot("debug-after-onboarding")
        dumpTree("after-onboarding")

        // Solo match.
        tap(button("Solo. Play now. Beat your best score. Works offline."), "Solo card")
        tap(button("Start"), "Start")

        var tookQuestion = false
        var tookReveal = false
        for _ in 0..<12 {
            let answer = app.buttons.matching(NSPredicate(format: "label BEGINSWITH[c] 'Answer A:'")).firstMatch
            guard answer.waitForExistence(timeout: 15) else { break }
            sleep(2) // let the options rise in and the ring start draining
            if !tookQuestion { shot("2-question"); tookQuestion = true }
            answer.tap()

            let next = button("Next question")
            let results = button("See results")
            _ = next.waitForExistence(timeout: 15) || results.exists
            sleep(2) // let the points roll up
            if !tookReveal && app.staticTexts.matching(NSPredicate(format: "label ==[c] %@", "Correct!")).firstMatch.exists {
                shot("3-reveal")
                tookReveal = true
            }
            if results.exists { results.tap(); break }
            if next.exists { next.tap() } else { break }
        }

        // Final results with the podium.
        let newMatch = button("New match")
        if newMatch.waitForExistence(timeout: 20) {
            sleep(3) // confetti and podium settle
            shot("4-results")
            newMatch.tap()
        }
        // "New match" lands on the solo setup screen: go back home.
        sleep(1)
        if button("Back").exists { button("Back").tap() }
        else if app.navigationBars.buttons.firstMatch.exists { app.navigationBars.buttons.firstMatch.tap() }
        else { app.coordinate(withNormalizedOffset: CGVector(dx: 0.01, dy: 0.5)).press(forDuration: 0.1, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5))) }

        // Home, now with a record filled in.
        let solo = button("Solo. Play now. Beat your best score. Works offline.")
        if solo.waitForExistence(timeout: 10) {
            sleep(2)
            shot("1-home")
        }

        // Lobby: host a nearby room.
        let host = app.buttons.matching(NSPredicate(format: "label BEGINSWITH[c] 'Host'")).firstMatch
        tap(host, "Host card")
        let open = button("Open room")
        if !open.waitForExistence(timeout: 5) {
            if button("Nearby").exists { button("Nearby").tap() }
        }
        scrollTo(button("Open room"))
        tap(button("Open room"), "Open room")
        app.tap() // lets the interruption monitor handle a local-network prompt
        sleep(5)
        shot("5-lobby")
    }

    // MARK: - Helpers

    private func onboard() {
        let next = button("Next")
        guard next.waitForExistence(timeout: 20) else { return } // already onboarded
        shot("0-onboarding")
        next.tap()
        if next.waitForExistence(timeout: 3) { next.tap() }
        let field = app.textFields["Display name"]
        if field.waitForExistence(timeout: 5) {
            field.tap()
            field.typeText("Sam")
        }
        let badge = button("Badge 3")
        if badge.exists { badge.tap() }
        let play = button("Let's play")
        // Dismiss the keyboard by dragging the form, then press the button.
        if app.keyboards.count > 0 { app.swipeDown() }
        if app.keyboards.count > 0 { app.keyboards.buttons.element(boundBy: app.keyboards.buttons.count - 1).tap() }
        scrollTo(play)
        tap(play, "Let's play")
        _ = button("Solo. Play now. Beat your best score. Works offline.").waitForExistence(timeout: 10)
    }

    private func tap(_ element: XCUIElement, _ name: String) {
        let found = element.waitForExistence(timeout: 15)
        XCTAssertTrue(found, "\(name) not found")
        if found { element.tap() } else { shot("debug-missing-\(name)"); dumpTree("missing-\(name)") }
    }

    private func button(_ label: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label ==[c] %@", label)).firstMatch
    }

    private func dumpTree(_ name: String) {
        let attachment = XCTAttachment(string: app.debugDescription)
        attachment.name = "tree-\(name)"
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    private func scrollTo(_ element: XCUIElement) {
        var tries = 0
        while !(element.exists && element.isHittable) && tries < 6 {
            app.swipeUp()
            tries += 1
        }
    }

    private func shot(_ name: String) {
        let screenshot = XCUIScreen.main.screenshot()
        let attachment = XCTAttachment(screenshot: screenshot)
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
        if let outDir {
            try? screenshot.pngRepresentation.write(to: outDir.appendingPathComponent("\(name).png"))
        }
    }
}

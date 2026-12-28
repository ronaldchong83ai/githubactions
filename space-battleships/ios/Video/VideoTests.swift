import StoreKitTest
import XCTest

/// Plays through the game in the simulator while .github/workflows/ios-video.yml
/// records the screen: menu, a battle, the shop, then the one-time purchase in
/// Apple's StoreKit test environment. Not part of the app.
final class VideoTests: XCTestCase {
    private var app: XCUIApplication!

    /// A point inside the page, in CSS pixels; negative values count from the right or bottom.
    private func at(_ x: CGFloat, _ y: CGFloat) -> XCUICoordinate {
        let web = app.webViews.firstMatch, size = web.frame.size
        return web.coordinate(withNormalizedOffset: .zero)
            .withOffset(CGVector(dx: x < 0 ? size.width + x : x, dy: y < 0 ? size.height + y : y))
    }

    private func button(_ start: String) -> XCUIElement {
        app.webViews.buttons.matching(NSPredicate(format: "label CONTAINS[c] %@", start)).firstMatch
    }

    @MainActor
    func testPlayAndPurchase() throws {
        continueAfterFailure = false
        let config = try XCTUnwrap(Bundle(for: Self.self).url(forResource: "Unlimited", withExtension: "storekit"))
        let session = try SKTestSession(contentsOf: config)
        session.resetToDefaultState()
        session.clearTransactions()

        app = XCUIApplication()
        let env = ProcessInfo.processInfo.environment
        app.launchEnvironment["SB_SCRIPT"] = env["SB_SCRIPT"] ?? ""
        XCUIDevice.shared.press(.home)
        sleep(4)
        app.launch()
        XCTAssertTrue(button("LAUNCH").waitForExistence(timeout: 30))
        sleep(4)

        // ship, name, launch
        at(416, 250).tap()
        sleep(2)
        let field = app.webViews.textFields.firstMatch
        field.coordinate(withNormalizedOffset: CGVector(dx: 0.95, dy: 0.5)).tap()
        sleep(1)
        field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 18))
        for letter in "Captain Ron" { field.typeText(String(letter)) }
        sleep(1)
        // the bar above the keyboard has a tick or Done button; Return starts the battle directly
        let done = app.toolbars.buttons.matching(NSPredicate(format: "label IN {'Done', 'done', 'selected'}")).firstMatch
        print("VIDEO keyboard bar:", app.toolbars.buttons.allElementsBoundByIndex.map(\.label))
        if done.exists {
            done.tap()
            sleep(2)
            button("LAUNCH").tap()
        } else {
            field.typeText("\n")
        }
        XCTAssertTrue(button("QUIT BATTLE").waitForExistence(timeout: 20))
        sleep(3)

        // the shop, at the home starbase
        at(153, -163).tap()
        sleep(4)
        at(531, 108).tap()          // buy the first upgrade; the shop closes by itself
        sleep(2)

        // the two sticks by hand, then the script flies (SB_FLY_AFTER)
        at(76, -70).press(forDuration: 0.1, thenDragTo: at(125, -80), withVelocity: .default, thenHoldForDuration: 3)
        at(-76, -70).press(forDuration: 0.1, thenDragTo: at(-30, -85), withVelocity: .default, thenHoldForDuration: 3)
        sleep(32)

        // leave, launch again: the free battle is used up
        at(57, 18).tap()
        let ok = app.alerts.buttons["OK"]
        XCTAssertTrue(ok.waitForExistence(timeout: 10))
        sleep(1)
        ok.tap()
        XCTAssertTrue(button("LAUNCH").waitForExistence(timeout: 20))
        sleep(3)
        button("LAUNCH").tap()
        let unlock = button("UNLOCK UNLIMITED")
        XCTAssertTrue(unlock.waitForExistence(timeout: 15), app.debugDescription)
        sleep(5)
        unlock.tap()
        confirmPurchase()

        XCTAssertTrue(button("QUIT BATTLE").waitForExistence(timeout: 30), app.debugDescription)
        sleep(10)
        print("VIDEO purchases:", session.allTransactions().map(\.productIdentifier))
    }

    /// The system's purchase sheet stays upright while the game is sideways, and its
    /// buttons can't be looked up, so press where Purchase is (iPhone 17 Pro Max).
    @MainActor
    private func confirmPurchase() {
        sleep(6)
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        for attempt in 1...3 where !button("QUIT BATTLE").exists {
            let wide = springboard.frame.width > springboard.frame.height
            print("VIDEO purchase press", attempt, springboard.frame)
            springboard.coordinate(withNormalizedOffset: .zero)
                .withOffset(wide ? CGVector(dx: 901, dy: 220) : CGVector(dx: 220, dy: 901)).tap()
            sleep(5)
            // "You're all set"
            for host in [springboard, app!] {
                let ok = host.buttons["OK"].firstMatch
                if ok.exists {
                    print("VIDEO OK in", host)
                    ok.tap()
                    sleep(3)
                }
            }
        }
        print("VIDEO springboard buttons:", springboard.buttons.allElementsBoundByIndex.prefix(20).map(\.label))
    }
}

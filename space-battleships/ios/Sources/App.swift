import AVFoundation
import SwiftUI

/// The iPhone app: the game client bundled as local files (see
/// tools/build-ios-www.js) in a full-screen web view, playing against the live
/// server, with Apple In-App Purchase behind the paywall.
@main
struct SpaceBattleshipsApp: App {
    init() {
        // game sound that respects the silent switch and other apps' music
        try? AVAudioSession.sharedInstance().setCategory(.ambient)
    }

    var body: some Scene {
        WindowGroup {
            ZStack {
                Color("LaunchBackground").ignoresSafeArea()
                // keep the HUD clear of the notch at the sides, use the full height
                GameView().ignoresSafeArea(edges: .vertical)
            }
            .statusBarHidden()
            .persistentSystemOverlays(.hidden)
        }
    }
}

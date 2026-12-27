import AppKit
import Sparkle

/// Owns Sparkle's updater. Background checks use SUFeedURL / SUPublicEDKey from Info.plist.
@MainActor
final class UpdaterManager {
    static let shared = UpdaterManager()

    let controller: SPUStandardUpdaterController

    private init() {
        controller = SPUStandardUpdaterController(
            startingUpdater: true,
            updaterDelegate: nil,
            userDriverDelegate: nil
        )
    }

    @objc func checkForUpdates(_ sender: Any?) {
        controller.checkForUpdates(sender)
    }
}

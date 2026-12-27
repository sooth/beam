import AirPlayBridgeCore
import AVFoundation
import AVKit
import AppKit
import CoreMedia
import Foundation
import QuartzCore

final class PlayerLayerView: NSView {
    let playerLayer = AVPlayerLayer()

    override init(frame frameRect: NSRect) {
        super.init(frame: frameRect)
        wantsLayer = true
        layer?.backgroundColor = NSColor.black.cgColor
        playerLayer.videoGravity = .resizeAspect
        playerLayer.backgroundColor = NSColor.black.cgColor
        layer?.addSublayer(playerLayer)
    }

    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    override func layout() {
        super.layout()
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        playerLayer.frame = bounds
        CATransaction.commit()
    }
}

@MainActor
final class PlayerController: NSObject, PlayerControlling {
    let player: AVPlayer = {
        let p = AVPlayer()
        p.allowsExternalPlayback = true
        return p
    }()

    var onStateChange: (() -> Void)?

    private var currentTitle: String = ""
    private var lastError: String?
    private var itemStatusString: String = "unknown"

    private var externalPlaybackObs: NSKeyValueObservation?
    private var timeControlObs: NSKeyValueObservation?
    private var itemStatusObs: NSKeyValueObservation?
    private var itemErrorObs: NSKeyValueObservation?

    var showWindowHandler: (() -> Void)?

    override init() {
        super.init()
        externalPlaybackObs = player.observe(\.isExternalPlaybackActive, options: [.initial, .new]) { [weak self] _, _ in
            Task { @MainActor in self?.onStateChange?() }
        }
        timeControlObs = player.observe(\.timeControlStatus, options: [.initial, .new]) { [weak self] _, _ in
            Task { @MainActor in self?.onStateChange?() }
        }
    }

    private func observeItem(_ item: AVPlayerItem?) {
        itemStatusObs?.invalidate()
        itemErrorObs?.invalidate()
        itemStatusObs = nil
        itemErrorObs = nil

        guard let item else {
            itemStatusString = "unknown"
            lastError = nil
            onStateChange?()
            return
        }

        itemStatusObs = item.observe(\.status, options: [.initial, .new]) { [weak self] observed, _ in
            let status = observed.status
            let errMsg = observed.error?.localizedDescription
            Task { @MainActor in
                guard let self else { return }
                switch status {
                case .readyToPlay:
                    self.itemStatusString = "ready"
                    self.lastError = nil
                case .failed:
                    self.itemStatusString = "failed"
                    self.lastError = errMsg ?? "Playback failed"
                default:
                    self.itemStatusString = "unknown"
                }
                self.onStateChange?()
            }
        }

        itemErrorObs = item.observe(\.error, options: [.new]) { [weak self] observed, _ in
            let errMsg = observed.error?.localizedDescription
            Task { @MainActor in
                guard let self, let errMsg else { return }
                self.lastError = errMsg
                self.itemStatusString = "failed"
                self.onStateChange?()
            }
        }
    }

    func togglePlayPause() {
        if player.timeControlStatus == .paused {
            player.play()
        } else {
            player.pause()
        }
        onStateChange?()
    }

    func currentSnapshot() -> PlayerSnapshot {
        let tc: String
        switch player.timeControlStatus {
        case .playing: tc = "playing"
        case .waitingToPlayAtSpecifiedRate: tc = "waiting"
        default: tc = "paused"
        }
        return PlayerSnapshot(
            loaded: player.currentItem != nil,
            externalPlaybackActive: player.isExternalPlaybackActive,
            timeControlStatus: tc,
            itemStatus: itemStatusString,
            title: currentTitle,
            error: lastError
        )
    }

    func load(url: URL, title: String, position: Double) async throws -> PlayerSnapshot {
        let item = AVPlayerItem(url: url)
        currentTitle = title
        lastError = nil
        itemStatusString = "unknown"
        observeItem(item)
        player.replaceCurrentItem(with: item)
        if position > 0 {
            let target = CMTime(seconds: position, preferredTimescale: 600)
            await player.seek(to: target)
        }
        player.play()
        onStateChange?()
        if !player.isExternalPlaybackActive {
            showWindowHandler?()
        }
        return currentSnapshot()
    }

    func stop() async -> PlayerSnapshot {
        player.pause()
        observeItem(nil)
        player.replaceCurrentItem(with: nil)
        currentTitle = ""
        lastError = nil
        onStateChange?()
        return currentSnapshot()
    }

    func status() async -> PlayerSnapshot {
        currentSnapshot()
    }

    func showWindow() async {
        showWindowHandler?()
    }
}

@MainActor
final class AppController: NSObject, NSApplicationDelegate, NSWindowDelegate {
    private let playerController = PlayerController()
    private var mediaProxy: MediaProxyServer?
    private var controlAPI: ControlAPIServer?
    private var serverTasks: [Task<Void, Never>] = []

    private var statusItem: NSStatusItem!
    private var menuStatusItem: NSMenuItem!
    private var menuStopItem: NSMenuItem!

    private var window: NSWindow!
    private var playPauseButton: NSButton!
    private var statusLabel: NSTextField!
    private var routePickerView: AVRoutePickerView!
    private var playerView: PlayerLayerView!

    func applicationDidFinishLaunching(_ notification: Notification) {
        Remuxer.cleanStaleRemuxDir()
        _ = UpdaterManager.shared
        buildStatusItem()
        buildWindow()

        playerController.onStateChange = { [weak self] in
            self?.refreshUI()
        }
        playerController.showWindowHandler = { [weak self] in
            self?.presentWindow()
        }
        refreshUI()
        startServers()
    }

    func applicationWillTerminate(_ notification: Notification) {
        let tasks = serverTasks
        serverTasks.removeAll()
        for task in tasks {
            task.cancel()
        }
        let proxy = mediaProxy
        let api = controlAPI
        mediaProxy = nil
        controlAPI = nil

        let sem = DispatchSemaphore(value: 0)
        Task.detached {
            await api?.stop()
            await proxy?.stop()
            sem.signal()
        }
        _ = sem.wait(timeout: .now() + 2.0)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        return false
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        sender.orderOut(nil)
        if !playerController.player.isExternalPlaybackActive {
            playerController.player.pause()
        }
        return false
    }

    private func buildStatusItem() {
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        if let button = statusItem.button {
            let img = NSImage(systemSymbolName: "airplayvideo", accessibilityDescription: "Beam")
            img?.isTemplate = true
            button.image = img
        }

        let menu = NSMenu()
        menuStatusItem = NSMenuItem(title: "Idle", action: nil, keyEquivalent: "")
        menuStatusItem.isEnabled = false
        menu.addItem(menuStatusItem)

        menu.addItem(.separator())

        let showItem = NSMenuItem(title: "Show Player Window", action: #selector(showWindowClicked), keyEquivalent: "o")
        showItem.target = self
        menu.addItem(showItem)

        menuStopItem = NSMenuItem(title: "Stop AirPlay", action: #selector(stopClicked), keyEquivalent: "s")
        menuStopItem.target = self
        menuStopItem.isEnabled = false
        menu.addItem(menuStopItem)

        menu.addItem(.separator())

        let updatesItem = NSMenuItem(title: "Check for Updates…", action: #selector(checkForUpdatesClicked), keyEquivalent: "")
        updatesItem.target = self
        menu.addItem(updatesItem)

        let quitItem = NSMenuItem(title: "Quit Beam", action: #selector(quitClicked), keyEquivalent: "q")
        quitItem.target = self
        menu.addItem(quitItem)

        statusItem.menu = menu
    }

    private func buildWindow() {
        let frame = NSRect(x: 0, y: 0, width: 420, height: 280)
        window = NSWindow(
            contentRect: frame,
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        window.title = "Beam"
        window.delegate = self
        window.center()
        window.minSize = NSSize(width: 360, height: 220)

        let root = NSView(frame: frame)
        root.autoresizingMask = [.width, .height]

        let topBar = NSView(frame: NSRect(x: 0, y: frame.height - 44, width: frame.width, height: 44))
        topBar.autoresizingMask = [.width, .minYMargin]

        playPauseButton = NSButton(title: "Play", target: self, action: #selector(playPauseClicked))
        playPauseButton.frame = NSRect(x: 10, y: 9, width: 62, height: 26)
        playPauseButton.bezelStyle = .rounded
        playPauseButton.isEnabled = false
        topBar.addSubview(playPauseButton)

        statusLabel = NSTextField(labelWithString: "Ready")
        statusLabel.frame = NSRect(x: 80, y: 12, width: frame.width - 134, height: 20)
        statusLabel.autoresizingMask = [.width]
        statusLabel.font = NSFont.systemFont(ofSize: 13, weight: .medium)
        statusLabel.lineBreakMode = .byTruncatingTail
        topBar.addSubview(statusLabel)

        routePickerView = AVRoutePickerView(frame: NSRect(x: frame.width - 46, y: 9, width: 34, height: 26))
        routePickerView.autoresizingMask = [.minXMargin]
        routePickerView.player = playerController.player
        routePickerView.isRoutePickerButtonBordered = true
        routePickerView.setRoutePickerButtonColor(.systemBlue, for: .active)
        topBar.addSubview(routePickerView)

        let separator = NSBox(frame: NSRect(x: 0, y: frame.height - 45, width: frame.width, height: 1))
        separator.boxType = .separator
        separator.autoresizingMask = [.width, .minYMargin]

        playerView = PlayerLayerView(frame: NSRect(x: 0, y: 0, width: frame.width, height: frame.height - 45))
        playerView.autoresizingMask = [.width, .height]
        playerView.playerLayer.player = playerController.player

        root.addSubview(playerView)
        root.addSubview(separator)
        root.addSubview(topBar)

        window.contentView = root
    }

    private func startServers() {
        do {
            let proxy = try MediaProxyServer(bindAllInterfaces: true, port: 48292)
            let api = try ControlAPIServer(host: "127.0.0.1", port: 48291, mediaProxy: proxy, player: playerController)
            self.mediaProxy = proxy
            self.controlAPI = api

            serverTasks.append(Task.detached {
                do {
                    try await proxy.run()
                } catch is CancellationError {
                } catch {
                    fputs("Media proxy exited with error: \(error)\n", stderr)
                }
            })
            serverTasks.append(Task.detached {
                do {
                    try await api.run()
                } catch is CancellationError {
                } catch {
                    fputs("Control API exited with error: \(error)\n", stderr)
                }
            })

            fputs("Beam Control API: http://127.0.0.1:48291\n", stdout)
            fputs("Beam Media Proxy: http://0.0.0.0:48292\n", stdout)
            fflush(stdout)
        } catch {
            fputs("Failed to initialize Beam servers: \(error)\n", stderr)
            NSApp.terminate(nil)
        }
    }

    private func presentWindow() {
        NSApp.activate(ignoringOtherApps: true)
        window.makeKeyAndOrderFront(nil)
    }

    private func refreshUI() {
        let snap = playerController.currentSnapshot()
        playPauseButton.isEnabled = snap.loaded
        playPauseButton.title = snap.timeControlStatus == "paused" ? "Play" : "Pause"
        menuStopItem.isEnabled = snap.loaded

        if let err = snap.error {
            statusLabel.stringValue = "Error: \(err)"
            statusLabel.textColor = .systemRed
            menuStatusItem.title = "Error: \(err)"
        } else if snap.externalPlaybackActive {
            statusLabel.stringValue = "AirPlaying on Apple TV"
            statusLabel.textColor = .systemBlue
            menuStatusItem.title = "AirPlaying on Apple TV"
        } else if snap.loaded {
            statusLabel.stringValue = "Loaded — click AirPlay icon →"
            statusLabel.textColor = .labelColor
            menuStatusItem.title = "Select TV in Beam Window"
        } else {
            statusLabel.stringValue = "Ready"
            statusLabel.textColor = .labelColor
            menuStatusItem.title = "Idle"
        }
    }

    @objc private func playPauseClicked() {
        playerController.togglePlayPause()
    }

    @objc private func showWindowClicked() {
        presentWindow()
    }

    @objc private func stopClicked() {
        let proxy = mediaProxy
        Task {
            _ = await playerController.stop()
            await proxy?.store.clearSession()
        }
    }

    @objc private func checkForUpdatesClicked() {
        NSApp.activate(ignoringOtherApps: true)
        UpdaterManager.shared.checkForUpdates(nil)
    }

    @objc private func quitClicked() {
        NSApp.terminate(nil)
    }
}

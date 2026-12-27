import FlyingFox
import FlyingSocks
import Foundation

public struct PlayerSnapshot: Sendable, Codable {
    public var loaded: Bool
    public var externalPlaybackActive: Bool
    public var timeControlStatus: String
    public var itemStatus: String
    public var title: String
    public var error: String?

    public init(
        loaded: Bool = false,
        externalPlaybackActive: Bool = false,
        timeControlStatus: String = "paused",
        itemStatus: String = "unknown",
        title: String = "",
        error: String? = nil
    ) {
        self.loaded = loaded
        self.externalPlaybackActive = externalPlaybackActive
        self.timeControlStatus = timeControlStatus
        self.itemStatus = itemStatus
        self.title = title
        self.error = error
    }
}

public protocol PlayerControlling: Sendable {
    func load(url: URL, title: String, position: Double) async throws -> PlayerSnapshot
    func stop() async -> PlayerSnapshot
    func status() async -> PlayerSnapshot
    func showWindow() async
}

public final class ControlAPIServer: Sendable {
    public static let version = "1.0.0"

    private let server: HTTPServer
    private let requestedPort: UInt16

    public init(
        host: String = "127.0.0.1",
        port: UInt16 = 48291,
        mediaProxy: MediaProxyServer,
        player: any PlayerControlling,
        lanIPProvider: @escaping @Sendable () -> String = { BridgeHeaders.primaryLANIP() }
    ) throws {
        self.requestedPort = port
        let addr = try sockaddr_in.inet(ip4: host, port: port)
        let handler = ControlAPIHandler(
            mediaProxy: mediaProxy,
            player: player,
            lanIPProvider: lanIPProvider
        )
        self.server = HTTPServer(address: addr, timeout: 60, logger: SilentHTTPLogger(), handler: handler)
    }

    public var port: UInt16 {
        get async {
            if case .ip4(_, let boundPort) = await server.listeningAddress {
                return boundPort
            }
            return requestedPort
        }
    }

    public func run() async throws {
        try await server.run()
    }

    public func waitUntilListening() async throws {
        try await server.waitUntilListening()
    }

    public func stop() async {
        await server.stop(timeout: 0.5)
    }
}

private struct CastRequestPayload: Decodable {
    let url: String
    let mode: String?
    let headers: [String: String]?
    let title: String?
    let position: Double?
}

private struct ControlAPIHandler: HTTPHandler, Sendable {
    let mediaProxy: MediaProxyServer
    let player: any PlayerControlling
    let lanIPProvider: @Sendable () -> String

    func handleRequest(_ request: HTTPRequest) async throws -> HTTPResponse {
        let origin = request.headers[HTTPHeader("Origin")]
        if let origin, !origin.hasPrefix("chrome-extension://") {
            return jsonResponse(status: .forbidden, ["error": "Origin not allowed"])
        }

        let response: HTTPResponse
        if request.method == .OPTIONS {
            response = HTTPResponse(statusCode: .noContent)
        } else {
            response = await dispatch(request)
        }

        guard let origin else {
            return response
        }
        var out = response
        out.headers[HTTPHeader("Access-Control-Allow-Origin")] = origin
        out.headers[HTTPHeader("Access-Control-Allow-Methods")] = "GET, POST, OPTIONS"
        out.headers[HTTPHeader("Access-Control-Allow-Headers")] = "Content-Type"
        out.headers[HTTPHeader("Vary")] = "Origin"
        return out
    }

    private func dispatch(_ request: HTTPRequest) async -> HTTPResponse {
        switch (request.method, request.path) {
        case (.GET, "/api/health"):
            return jsonResponse(status: .ok, [
                "ok": true,
                "version": ControlAPIServer.version,
                "backend": "swift",
                "app": "Beam",
            ])

        case (.GET, "/api/status"):
            return await handleStatus()

        case (.POST, "/api/cast"):
            return await handleCast(request)

        case (.POST, "/api/stop"):
            _ = await player.stop()
            await mediaProxy.store.clearSession()
            return jsonResponse(status: .ok, ["state": "idle"])

        case (.POST, "/api/show"):
            await player.showWindow()
            return jsonResponse(status: .ok, ["ok": true])

        default:
            return jsonResponse(status: .notFound, ["error": "Not found"])
        }
    }

    private func handleStatus() async -> HTTPResponse {
        let snap = await player.status()
        let stats = await mediaProxy.store.stats()
        let state: String
        if let _ = snap.error, snap.itemStatus == "failed" {
            state = "error"
        } else if snap.externalPlaybackActive {
            state = "playing"
        } else if snap.loaded {
            state = "awaiting_route"
        } else {
            state = "idle"
        }

        var payload: [String: Any] = [
            "state": state,
            "title": snap.title.isEmpty ? stats.title : snap.title,
            "hit_count": stats.hitCount,
            "bytes_served": stats.bytesServed,
            "external_playback_active": snap.externalPlaybackActive,
        ]
        payload["error"] = snap.error ?? NSNull()
        return jsonResponse(status: .ok, payload)
    }

    private func handleCast(_ request: HTTPRequest) async -> HTTPResponse {
        let bodyData: Data
        do {
            bodyData = try await request.bodyData
        } catch {
            return jsonResponse(status: .badRequest, ["error": "Failed to read request body"])
        }

        let payload: CastRequestPayload
        do {
            payload = try JSONDecoder().decode(CastRequestPayload.self, from: bodyData)
        } catch {
            return jsonResponse(status: .badRequest, ["error": "Invalid JSON body: \(error.localizedDescription)"])
        }

        let rawURL = payload.url.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let inputURL = URL(string: rawURL),
              let scheme = inputURL.scheme?.lowercased(),
              scheme == "http" || scheme == "https" else {
            return jsonResponse(status: .badRequest, ["error": "url must be http:// or https://"])
        }

        let cleanHeaders = BridgeHeaders.sanitize(payload.headers)
        let requestedMode = (payload.mode ?? "auto").trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let initialTitle = (payload.title ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let position = max(0, payload.position ?? 0)

        var targetURL = inputURL
        var targetHeaders = cleanHeaders
        var targetTitle = initialTitle.isEmpty ? rawURL : initialTitle
        var mode: CastMode = .direct
        var remuxProc: RemuxProcess?

        do {
            switch requestedMode {
            case "ytdlp":
                let resolved = try await Remuxer.resolveWithYtDlp(pageURL: rawURL, headers: cleanHeaders)
                switch resolved {
                case .hls(let u, let h, let t):
                    targetURL = u
                    targetHeaders = h
                    if initialTitle.isEmpty { targetTitle = t }
                    mode = .hls
                case .direct(let u, let h, let t):
                    targetURL = u
                    targetHeaders = h
                    if initialTitle.isEmpty { targetTitle = t }
                    mode = .direct
                case .remux(let inputs, let h, let vc, let ac, let live, let t):
                    targetHeaders = h
                    if initialTitle.isEmpty { targetTitle = t }
                    mode = .remux
                    let proc = RemuxProcess(
                        token: UUID().uuidString.replacingOccurrences(of: "-", with: "").lowercased(),
                        inputs: inputs,
                        headers: h,
                        vcodec: vc,
                        acodec: ac,
                        isLive: live
                    )
                    try await proc.start()
                    remuxProc = proc
                }

            case "auto", "":
                let ext = inputURL.pathExtension.lowercased()
                if ext == "m3u8" {
                    mode = .hls
                } else if ext == "mpd" {
                    mode = .remux
                    let proc = RemuxProcess(
                        token: UUID().uuidString.replacingOccurrences(of: "-", with: "").lowercased(),
                        inputs: [inputURL],
                        headers: cleanHeaders
                    )
                    try await proc.start()
                    remuxProc = proc
                } else {
                    mode = .direct
                }

            case "hls":
                mode = .hls

            case "direct":
                mode = .direct

            case "remux":
                mode = .remux
                let proc = RemuxProcess(
                    token: UUID().uuidString.replacingOccurrences(of: "-", with: "").lowercased(),
                    inputs: [inputURL],
                    headers: cleanHeaders
                )
                try await proc.start()
                remuxProc = proc

            default:
                return jsonResponse(status: .badRequest, ["error": "Unsupported cast mode: \(requestedMode)"])
            }
        } catch {
            if let remuxProc {
                await remuxProc.stop()
            }
            return jsonResponse(status: .internalServerError, [
                "state": "error",
                "error": error.localizedDescription,
            ])
        }

        let (_, entryPath) = await mediaProxy.store.createSession(
            sourceURL: targetURL,
            mode: mode,
            headers: targetHeaders,
            title: targetTitle,
            remux: remuxProc,
            token: remuxProc?.token
        )
        let lanIP = lanIPProvider()
        let mediaPort = await mediaProxy.port
        guard let proxyURL = URL(string: "http://\(lanIP):\(mediaPort)\(entryPath)") else {
            await mediaProxy.store.clearSession()
            return jsonResponse(status: .internalServerError, [
                "state": "error",
                "error": "Failed to build proxy URL",
            ])
        }

        fputs("Casting \(targetTitle) (\(mode.rawValue)) via \(proxyURL.absoluteString)\n", stdout)

        do {
            _ = try await player.load(url: proxyURL, title: targetTitle, position: position)
        } catch {
            await mediaProxy.store.clearSession()
            return jsonResponse(status: .internalServerError, [
                "state": "error",
                "error": error.localizedDescription,
            ])
        }

        let deadline = Date().addingTimeInterval(2.0)
        while Date() < deadline {
            let snap = await player.status()
            if snap.itemStatus == "failed" {
                let errMsg = snap.error ?? "AVPlayer failed to load stream."
                return jsonResponse(status: .ok, [
                    "state": "error",
                    "title": targetTitle,
                    "error": errMsg,
                ])
            }
            if snap.externalPlaybackActive {
                return jsonResponse(status: .ok, [
                    "state": "playing",
                    "title": targetTitle,
                    "proxy_url": proxyURL.absoluteString,
                ])
            }
            if snap.itemStatus == "ready" {
                break
            }
            try? await Task.sleep(nanoseconds: 150_000_000)
        }

        return jsonResponse(status: .ok, [
            "state": "awaiting_route",
            "title": targetTitle,
            "proxy_url": proxyURL.absoluteString,
        ])
    }

    private func jsonResponse(status: HTTPStatusCode, _ object: [String: Any]) -> HTTPResponse {
        let data = (try? JSONSerialization.data(withJSONObject: object, options: [])) ?? Data("{\"ok\":false}".utf8)
        var headers = HTTPHeaders()
        headers[.contentType] = "application/json"
        return HTTPResponse(statusCode: status, headers: headers, body: data)
    }
}

@testable import AirPlayBridgeCore
import Foundation
import XCTest

private actor TestPlayerController: PlayerControlling {
    var snapshot = PlayerSnapshot()

    func load(url: URL, title: String, position: Double) async throws -> PlayerSnapshot {
        snapshot = PlayerSnapshot(
            loaded: true,
            externalPlaybackActive: false,
            timeControlStatus: "playing",
            itemStatus: "ready",
            title: title,
            error: nil
        )
        return snapshot
    }

    func stop() async -> PlayerSnapshot {
        snapshot = PlayerSnapshot()
        return snapshot
    }

    func status() async -> PlayerSnapshot {
        snapshot
    }

    func showWindow() async {}
}

final class ControlAPITests: XCTestCase {
    func testHealthOriginProtectionAndStatus() async throws {
        let proxy = try MediaProxyServer(bindAllInterfaces: false, port: 0)
        let proxyTask = Task { try? await proxy.run() }
        try await proxy.waitUntilListening()

        let player = TestPlayerController()
        let api = try ControlAPIServer(host: "127.0.0.1", port: 0, mediaProxy: proxy, player: player)
        let apiTask = Task { try? await api.run() }
        try await api.waitUntilListening()
        defer {
            apiTask.cancel()
            proxyTask.cancel()
        }

        let port = await api.port
        let base = "http://127.0.0.1:\(port)"
        let session = URLSession(configuration: .ephemeral)

        // No Origin (CLI) -> 200.
        let (healthData, healthRespAny) = try await session.data(from: URL(string: "\(base)/api/health")!)
        XCTAssertEqual((healthRespAny as? HTTPURLResponse)?.statusCode, 200)
        let healthObj = try XCTUnwrap(JSONSerialization.jsonObject(with: healthData) as? [String: Any])
        XCTAssertEqual(healthObj["ok"] as? Bool, true)
        XCTAssertEqual(healthObj["version"] as? String, ControlAPIServer.version)
        XCTAssertEqual(healthObj["backend"] as? String, "swift")
        XCTAssertEqual(healthObj["app"] as? String, "Beam")

        // Disallowed origins -> 403.
        for evil in ["https://evil.example", "http://localhost:3000"] {
            var req = URLRequest(url: URL(string: "\(base)/api/health")!)
            req.setValue(evil, forHTTPHeaderField: "Origin")
            let (_, resp) = try await session.data(for: req)
            XCTAssertEqual((resp as? HTTPURLResponse)?.statusCode, 403)
        }

        // Extension origin -> 200 with reflected ACAO.
        let extOrigin = "chrome-extension://abcdefghijklmnop"
        var extReq = URLRequest(url: URL(string: "\(base)/api/health")!)
        extReq.setValue(extOrigin, forHTTPHeaderField: "Origin")
        let (_, extRespAny) = try await session.data(for: extReq)
        let extResp = try XCTUnwrap(extRespAny as? HTTPURLResponse)
        XCTAssertEqual(extResp.statusCode, 200)
        XCTAssertEqual(extResp.value(forHTTPHeaderField: "Access-Control-Allow-Origin"), extOrigin)

        // OPTIONS preflight -> 204.
        var optReq = URLRequest(url: URL(string: "\(base)/api/cast")!)
        optReq.httpMethod = "OPTIONS"
        optReq.setValue(extOrigin, forHTTPHeaderField: "Origin")
        optReq.setValue("POST", forHTTPHeaderField: "Access-Control-Request-Method")
        optReq.setValue("Content-Type", forHTTPHeaderField: "Access-Control-Request-Headers")
        let (_, optRespAny) = try await session.data(for: optReq)
        let optResp = try XCTUnwrap(optRespAny as? HTTPURLResponse)
        XCTAssertEqual(optResp.statusCode, 204)
        XCTAssertEqual(optResp.value(forHTTPHeaderField: "Access-Control-Allow-Origin"), extOrigin)

        // Status shape with no leaked credentials.
        let (statusData, statusRespAny) = try await session.data(from: URL(string: "\(base)/api/status")!)
        XCTAssertEqual((statusRespAny as? HTTPURLResponse)?.statusCode, 200)
        let statusObj = try XCTUnwrap(JSONSerialization.jsonObject(with: statusData) as? [String: Any])
        XCTAssertEqual(statusObj["state"] as? String, "idle")
        XCTAssertEqual(statusObj["hit_count"] as? Int, 0)
        XCTAssertEqual(statusObj["bytes_served"] as? Int, 0)
        let lowerKeys = Set(statusObj.keys.map { $0.lowercased() })
        XCTAssertFalse(lowerKeys.contains("cookie"))
        XCTAssertFalse(lowerKeys.contains("authorization"))
        XCTAssertFalse(lowerKeys.contains("headers"))

        await api.stop()
        await proxy.stop()
    }
}

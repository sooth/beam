@testable import AirPlayBridgeCore
import FlyingFox
import FlyingSocks
import Foundation
import XCTest

private let requiredCookie = "session=ok"
private let requiredReferer = "https://stream.example/watch"
private let mp4Bytes = Data((0..<4096).map { UInt8($0 % 251) })
private let keyBytes = Data([0x00, 0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x77, 0x88, 0x99, 0xAA, 0xBB, 0xCC, 0xDD, 0xEE, 0xFF])
private let segBytes = Data(repeating: 0x47, count: 2048)

private struct UpstreamTestHandler: HTTPHandler {
    func isAuthorized(_ request: HTTPRequest) -> Bool {
        request.headers[.cookie] == requiredCookie
            && request.headers[HTTPHeader("Referer")] == requiredReferer
    }

    func handleRequest(_ request: HTTPRequest) async throws -> HTTPResponse {
        guard isAuthorized(request) else {
            return HTTPResponse(statusCode: .forbidden, body: Data("Missing required auth headers".utf8))
        }

        switch request.path {
        case "/live/master.m3u8":
            return HTTPResponse(statusCode: .found, headers: HTTPHeaders([.location: "/cdn/master.m3u8"]))

        case "/cdn/master.m3u8":
            let body = "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1500000\nvariants/720p.m3u8?sig=abc\n"
            return HTTPResponse(
                statusCode: .ok,
                headers: HTTPHeaders([.contentType: "application/vnd.apple.mpegurl"]),
                body: Data(body.utf8)
            )

        case "/cdn/variants/720p.m3u8":
            guard request.query["sig"] == "abc" else {
                return HTTPResponse(statusCode: .forbidden, body: Data("bad sig".utf8))
            }
            let body = "#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-KEY:METHOD=AES-128,URI=\"../keys/k.bin\"\n#EXTINF:4.0,\nseg1.ts\n#EXT-X-ENDLIST\n"
            return HTTPResponse(
                statusCode: .ok,
                headers: HTTPHeaders([.contentType: "application/vnd.apple.mpegurl"]),
                body: Data(body.utf8)
            )

        case "/cdn/keys/k.bin":
            return HTTPResponse(
                statusCode: .ok,
                headers: HTTPHeaders([.contentType: "application/octet-stream"]),
                body: keyBytes
            )

        case "/cdn/variants/seg1.ts":
            return HTTPResponse(
                statusCode: .ok,
                headers: HTTPHeaders([.contentType: "video/MP2T"]),
                body: segBytes
            )

        case "/vod/video.mp4":
            let total = mp4Bytes.count
            var headers = HTTPHeaders()
            headers[.contentType] = "video/mp4"
            headers[.acceptRanges] = "bytes"
            if request.method == .HEAD {
                headers[.contentLength] = String(total)
                return HTTPResponse(statusCode: .ok, headers: headers)
            }
            if let rng = request.headers[.range], rng.hasPrefix("bytes=") {
                let spec = rng.dropFirst("bytes=".count)
                let pieces = spec.split(separator: "-", omittingEmptySubsequences: false)
                guard pieces.count == 2, let start = Int(pieces[0]) else {
                    return HTTPResponse(statusCode: .rangeNotSatisfiable)
                }
                let end = pieces[1].isEmpty ? (total - 1) : min(Int(pieces[1]) ?? (total - 1), total - 1)
                guard start <= end, start < total else {
                    return HTTPResponse(statusCode: .rangeNotSatisfiable)
                }
                let chunk = Data(mp4Bytes[start...end])
                headers[.contentRange] = "bytes \(start)-\(end)/\(total)"
                return HTTPResponse(statusCode: .partialContent, headers: headers, body: chunk)
            }
            return HTTPResponse(statusCode: .ok, headers: headers, body: mp4Bytes)

        default:
            return HTTPResponse(statusCode: .notFound)
        }
    }
}

final class MediaProxyTests: XCTestCase {
    private func startUpstream() async throws -> (HTTPServer, Task<Void, Never>, UInt16) {
        let addr = try sockaddr_in.inet(ip4: "127.0.0.1", port: 0)
        let server = HTTPServer(address: addr, handler: UpstreamTestHandler())
        let task = Task<Void, Never> { _ = try? await server.run() }
        try await server.waitUntilListening()
        guard case .ip4(_, let port) = await server.listeningAddress else {
            throw URLError(.cannotFindHost)
        }
        return (server, task, port)
    }

    private func firstMatch(_ pattern: String, in text: String) -> String? {
        guard let regex = try? NSRegularExpression(pattern: pattern),
              let match = regex.firstMatch(in: text, range: NSRange(text.startIndex..., in: text)),
              match.numberOfRanges >= 2,
              let range = Range(match.range(at: 1), in: text) else {
            return nil
        }
        return String(text[range])
    }

    func testHLSProxyAuthRedirectAndRewriting() async throws {
        let (upstream, upstreamTask, upstreamPort) = try await startUpstream()
        let proxy = try MediaProxyServer(bindAllInterfaces: false, port: 0)
        let proxyTask = Task { try? await proxy.run() }
        try await proxy.waitUntilListening()
        defer {
            upstreamTask.cancel()
            proxyTask.cancel()
        }

        let proxyPort = await proxy.port
        let proxyBase = "http://127.0.0.1:\(proxyPort)"
        let (token, entryPath) = await proxy.store.createSession(
            sourceURL: URL(string: "http://127.0.0.1:\(upstreamPort)/live/master.m3u8")!,
            mode: .hls,
            headers: ["Cookie": requiredCookie, "Referer": requiredReferer],
            title: "Live Test"
        )

        let session = URLSession(configuration: .ephemeral)
        let (masterData, masterRespAny) = try await session.data(from: URL(string: proxyBase + entryPath)!)
        let masterResp = try XCTUnwrap(masterRespAny as? HTTPURLResponse)
        XCTAssertEqual(masterResp.statusCode, 200)
        XCTAssertTrue((masterResp.value(forHTTPHeaderField: "Content-Type") ?? "").contains("mpegurl"))
        XCTAssertEqual(masterResp.value(forHTTPHeaderField: "Cache-Control"), "no-cache")

        let masterText = String(decoding: masterData, as: UTF8.self)
        let escapedToken = NSRegularExpression.escapedPattern(for: token)
        let variantPath = try XCTUnwrap(firstMatch("(/s/\(escapedToken)/u/[^/\\s]+/720p\\.m3u8)", in: masterText))

        let (variantData, variantRespAny) = try await session.data(from: URL(string: proxyBase + variantPath)!)
        let variantResp = try XCTUnwrap(variantRespAny as? HTTPURLResponse)
        XCTAssertEqual(variantResp.statusCode, 200)
        let variantText = String(decoding: variantData, as: UTF8.self)
        let keyPath = try XCTUnwrap(firstMatch("URI=\"(/s/\(escapedToken)/u/[^/\\s\"]+/k\\.bin)\"", in: variantText))
        let segPath = try XCTUnwrap(firstMatch("(/s/\(escapedToken)/u/[^/\\s]+/seg1\\.ts)", in: variantText))

        let (keyData, keyRespAny) = try await session.data(from: URL(string: proxyBase + keyPath)!)
        XCTAssertEqual((keyRespAny as? HTTPURLResponse)?.statusCode, 200)
        XCTAssertEqual(keyData, keyBytes)

        let (segData, segRespAny) = try await session.data(from: URL(string: proxyBase + segPath)!)
        XCTAssertEqual((segRespAny as? HTTPURLResponse)?.statusCode, 200)
        XCTAssertEqual(segData, segBytes)

        let stats = await proxy.store.stats()
        XCTAssertEqual(stats.hitCount, 4)
        XCTAssertGreaterThanOrEqual(stats.bytesServed, Int64(keyBytes.count + segBytes.count))

        let (_, badTokResp) = try await session.data(from: URL(string: "\(proxyBase)/s/wrongtoken/entry/master.m3u8")!)
        XCTAssertEqual((badTokResp as? HTTPURLResponse)?.statusCode, 404)

        let (_, badUIDResp) = try await session.data(from: URL(string: "\(proxyBase)/s/\(token)/u/nonexistent/seg1.ts")!)
        XCTAssertEqual((badUIDResp as? HTTPURLResponse)?.statusCode, 404)

        await proxy.store.clearSession()
        let (_, clearedResp) = try await session.data(from: URL(string: proxyBase + entryPath)!)
        XCTAssertEqual((clearedResp as? HTTPURLResponse)?.statusCode, 404)

        await proxy.stop()
        await upstream.stop(timeout: 0.2)
    }

    func testMP4HeadAndRangeProxy() async throws {
        let (upstream, upstreamTask, upstreamPort) = try await startUpstream()
        let proxy = try MediaProxyServer(bindAllInterfaces: false, port: 0)
        let proxyTask = Task { try? await proxy.run() }
        try await proxy.waitUntilListening()
        defer {
            upstreamTask.cancel()
            proxyTask.cancel()
        }

        let proxyPort = await proxy.port
        let proxyBase = "http://127.0.0.1:\(proxyPort)"
        let (_, entryPath) = await proxy.store.createSession(
            sourceURL: URL(string: "http://127.0.0.1:\(upstreamPort)/vod/video.mp4")!,
            mode: .direct,
            headers: ["Cookie": requiredCookie, "Referer": requiredReferer],
            title: "MP4 Test"
        )

        let session = URLSession(configuration: .ephemeral)
        var headReq = URLRequest(url: URL(string: proxyBase + entryPath)!)
        headReq.httpMethod = "HEAD"
        let (_, headRespAny) = try await session.data(for: headReq)
        let headResp = try XCTUnwrap(headRespAny as? HTTPURLResponse)
        XCTAssertEqual(headResp.statusCode, 200)
        XCTAssertEqual(headResp.value(forHTTPHeaderField: "Content-Length"), String(mp4Bytes.count))
        XCTAssertEqual(headResp.value(forHTTPHeaderField: "Accept-Ranges"), "bytes")

        var rangeReq = URLRequest(url: URL(string: proxyBase + entryPath)!)
        rangeReq.setValue("bytes=100-199", forHTTPHeaderField: "Range")
        let (rangeData, rangeRespAny) = try await session.data(for: rangeReq)
        let rangeResp = try XCTUnwrap(rangeRespAny as? HTTPURLResponse)
        XCTAssertEqual(rangeResp.statusCode, 206)
        XCTAssertEqual(rangeResp.value(forHTTPHeaderField: "Content-Range"), "bytes 100-199/\(mp4Bytes.count)")
        XCTAssertEqual(rangeResp.value(forHTTPHeaderField: "Accept-Ranges"), "bytes")
        XCTAssertEqual(rangeData, Data(mp4Bytes[100...199]))

        await proxy.stop()
        await upstream.stop(timeout: 0.2)
    }
}

import FlyingFox
import FlyingSocks
import Foundation
import Security

public enum CastMode: String, Sendable {
    case hls
    case direct
    case remux
}

public struct MediaProxyStats: Sendable {
    public let title: String
    public let hitCount: Int
    public let bytesServed: Int64
    public let active: Bool
}

private func randomToken(byteCount: Int = 16) -> String {
    var bytes = [UInt8](repeating: 0, count: byteCount)
    _ = SecRandomCopyBytes(kSecRandomDefault, byteCount, &bytes)
    return Data(bytes)
        .base64EncodedString()
        .replacingOccurrences(of: "+", with: "-")
        .replacingOccurrences(of: "/", with: "_")
        .replacingOccurrences(of: "=", with: "")
}

private final class CastSession {
    let token: String
    let sourceURL: URL
    let mode: CastMode
    let headers: [String: String]
    let title: String
    let remux: RemuxProcess?

    var urlOrder: [String] = []
    var urlRegistry: [String: URL] = [:]
    var reverseRegistry: [URL: String] = [:]
    var hitCount: Int = 0
    var bytesServed: Int64 = 0

    private let maxEntries = 5000

    init(
        token: String,
        sourceURL: URL,
        mode: CastMode,
        headers: [String: String],
        title: String,
        remux: RemuxProcess?
    ) {
        self.token = token
        self.sourceURL = sourceURL
        self.mode = mode
        self.headers = BridgeHeaders.sanitize(headers)
        self.title = title
        self.remux = remux
    }

    func registerURL(_ upstreamURL: URL) -> (uid: String, filename: String) {
        let filename = HLSRewrite.safeFilename(from: upstreamURL, defaultName: "chunk")
        if let existing = reverseRegistry[upstreamURL] {
            if let idx = urlOrder.firstIndex(of: existing) {
                urlOrder.remove(at: idx)
            }
            urlOrder.append(existing)
            return (existing, filename)
        }

        while urlOrder.count >= maxEntries {
            let oldUID = urlOrder.removeFirst()
            if let oldURL = urlRegistry.removeValue(forKey: oldUID) {
                reverseRegistry.removeValue(forKey: oldURL)
            }
        }

        var uid = randomToken(byteCount: 8)
        while urlRegistry[uid] != nil {
            uid = randomToken(byteCount: 8)
        }
        urlOrder.append(uid)
        urlRegistry[uid] = upstreamURL
        reverseRegistry[upstreamURL] = uid
        return (uid, filename)
    }
}

public actor MediaProxyStore {
    private var session: CastSession?

    public init() {}

    public func createSession(
        sourceURL: URL,
        mode: CastMode,
        headers: [String: String],
        title: String,
        remux: RemuxProcess? = nil,
        token: String? = nil
    ) async -> (token: String, entryPath: String) {
        await clearSession()
        let sessionToken = token ?? remux?.token ?? randomToken(byteCount: 16)
        let newSession = CastSession(
            token: sessionToken,
            sourceURL: sourceURL,
            mode: mode,
            headers: headers,
            title: title,
            remux: remux
        )
        session = newSession

        if mode == .remux {
            return (sessionToken, "/s/\(sessionToken)/remux/index.m3u8")
        }
        let defaultName = mode == .hls ? "playlist.m3u8" : "video.mp4"
        let fname = HLSRewrite.safeFilename(from: sourceURL, defaultName: defaultName)
        return (sessionToken, "/s/\(sessionToken)/entry/\(fname)")
    }

    public func clearSession() async {
        let old = session
        session = nil
        if let remux = old?.remux {
            await remux.stop()
        }
    }

    public func stats() -> MediaProxyStats {
        guard let session else {
            return MediaProxyStats(title: "", hitCount: 0, bytesServed: 0, active: false)
        }
        return MediaProxyStats(
            title: session.title,
            hitCount: session.hitCount,
            bytesServed: session.bytesServed,
            active: true
        )
    }

    fileprivate func resolveEntry(token: String) -> (url: URL, headers: [String: String], token: String)? {
        guard let session, constantTimeEquals(session.token, token) else { return nil }
        session.hitCount += 1
        return (session.sourceURL, session.headers, session.token)
    }

    fileprivate func resolveRegistered(token: String, uid: String) -> (url: URL, headers: [String: String], token: String)? {
        guard let session, constantTimeEquals(session.token, token),
              let url = session.urlRegistry[uid] else {
            return nil
        }
        session.hitCount += 1
        return (url, session.headers, session.token)
    }

    fileprivate func resolveRemuxDir(token: String) -> URL? {
        guard let session, constantTimeEquals(session.token, token),
              let remux = session.remux else {
            return nil
        }
        session.hitCount += 1
        return remux.outputDir
    }

    fileprivate func rewritePlaylist(token: String, data: Data, effectiveURL: URL) -> Data? {
        guard let session, constantTimeEquals(session.token, token) else { return nil }
        let text = String(data: data, encoding: .utf8) ?? String(decoding: data, as: UTF8.self)
        let rewritten = HLSRewrite.rewriteM3U8(text, baseURL: effectiveURL) { absURL in
            let (uid, fname) = session.registerURL(absURL)
            return "/s/\(session.token)/u/\(uid)/\(fname)"
        }
        let body = Data(rewritten.utf8)
        session.bytesServed += Int64(body.count)
        return body
    }

    fileprivate func addBytesServed(token: String, count: Int) {
        guard let session, constantTimeEquals(session.token, token), count > 0 else { return }
        session.bytesServed += Int64(count)
    }

    private func constantTimeEquals(_ a: String, _ b: String) -> Bool {
        let ab = Array(a.utf8)
        let bb = Array(b.utf8)
        guard ab.count == bb.count else { return false }
        var diff: UInt8 = 0
        for i in 0..<ab.count {
            diff |= ab[i] ^ bb[i]
        }
        return diff == 0
    }
}

private final class DataChunkSequence: AsyncBufferedSequence, @unchecked Sendable {
    typealias Element = UInt8

    private let stream: AsyncThrowingStream<Data, Error>
    private let onCancel: @Sendable () -> Void

    init(stream: AsyncThrowingStream<Data, Error>, onCancel: @escaping @Sendable () -> Void) {
        self.stream = stream
        self.onCancel = onCancel
    }

    func makeAsyncIterator() -> Iterator {
        Iterator(iterator: stream.makeAsyncIterator(), onCancel: onCancel)
    }

    struct Iterator: AsyncBufferedIteratorProtocol {
        typealias Element = UInt8
        typealias Buffer = Data

        private var iterator: AsyncThrowingStream<Data, Error>.AsyncIterator
        private var pending = Data()
        private let onCancel: @Sendable () -> Void

        init(iterator: AsyncThrowingStream<Data, Error>.AsyncIterator, onCancel: @escaping @Sendable () -> Void) {
            self.iterator = iterator
            self.onCancel = onCancel
        }

        mutating func next() async throws -> UInt8? {
            guard let buf = try await nextBuffer(suggested: 1), let first = buf.first else {
                return nil
            }
            return first
        }

        mutating func nextBuffer(suggested count: Int) async throws -> Data? {
            if Task.isCancelled {
                onCancel()
                throw CancellationError()
            }
            while pending.isEmpty {
                guard let chunk = try await iterator.next() else {
                    return nil
                }
                if !chunk.isEmpty {
                    pending = chunk
                }
            }
            if count > 0 && pending.count > count {
                let slice = pending.prefix(count)
                pending = Data(pending.dropFirst(count))
                return Data(slice)
            }
            let whole = pending
            pending = Data()
            return whole
        }
    }
}

private final class UpstreamFetchContext: @unchecked Sendable {
    let originalHeaders: [String: String]
    let onBytes: @Sendable (Int) -> Void

    private var responseContinuation: CheckedContinuation<(HTTPURLResponse, DataChunkSequence), Error>?
    private var streamContinuation: AsyncThrowingStream<Data, Error>.Continuation?
    private let lock = NSLock()
    private var finished = false
    weak var task: URLSessionDataTask?

    init(originalHeaders: [String: String], onBytes: @escaping @Sendable (Int) -> Void) {
        self.originalHeaders = originalHeaders
        self.onBytes = onBytes
    }

    func awaitResponse(
        _ register: (CheckedContinuation<(HTTPURLResponse, DataChunkSequence), Error>) -> Void
    ) async throws -> (HTTPURLResponse, DataChunkSequence) {
        try await withCheckedThrowingContinuation { cont in
            lock.lock()
            self.responseContinuation = cont
            lock.unlock()
            register(cont)
        }
    }

    func handleResponse(_ response: HTTPURLResponse, allowBody: Bool) {
        lock.lock()
        let respCont = responseContinuation
        responseContinuation = nil
        if !allowBody {
            finished = true
            lock.unlock()
            let empty = AsyncThrowingStream<Data, Error> { $0.finish() }
            respCont?.resume(returning: (response, DataChunkSequence(stream: empty, onCancel: {})))
            return
        }

        var localCont: AsyncThrowingStream<Data, Error>.Continuation?
        let stream = AsyncThrowingStream<Data, Error> { cont in
            localCont = cont
        }
        self.streamContinuation = localCont
        lock.unlock()

        weak let weakTask = self.task
        let seq = DataChunkSequence(stream: stream) {
            weakTask?.cancel()
        }
        respCont?.resume(returning: (response, seq))
    }

    func handleData(_ data: Data) {
        guard !data.isEmpty else { return }
        lock.lock()
        let cont = streamContinuation
        lock.unlock()
        onBytes(data.count)
        cont?.yield(data)
    }

    func handleComplete(_ error: Error?) {
        lock.lock()
        if finished {
            lock.unlock()
            return
        }
        finished = true
        let respCont = responseContinuation
        responseContinuation = nil
        let streamCont = streamContinuation
        streamContinuation = nil
        lock.unlock()

        if let error {
            respCont?.resume(throwing: error)
            streamCont?.finish(throwing: error)
        } else {
            respCont?.resume(throwing: URLError(.badServerResponse))
            streamCont?.finish()
        }
    }
}

private final class UpstreamHTTPClient: NSObject, URLSessionDataDelegate, @unchecked Sendable {
    private let lock = NSLock()
    private var contexts: [Int: UpstreamFetchContext] = [:]
    private lazy var session: URLSession = {
        let cfg = URLSessionConfiguration.ephemeral
        cfg.httpCookieStorage = nil
        cfg.httpShouldSetCookies = false
        cfg.urlCache = nil
        cfg.requestCachePolicy = .reloadIgnoringLocalCacheData
        cfg.timeoutIntervalForRequest = 30
        cfg.timeoutIntervalForResource = 0
        let queue = OperationQueue()
        queue.maxConcurrentOperationCount = 4
        return URLSession(configuration: cfg, delegate: self, delegateQueue: queue)
    }()

    func open(
        request: URLRequest,
        authHeaders: [String: String],
        onBytes: @escaping @Sendable (Int) -> Void
    ) async throws -> (HTTPURLResponse, DataChunkSequence) {
        let ctx = UpstreamFetchContext(originalHeaders: authHeaders, onBytes: onBytes)
        let isHead = (request.httpMethod ?? "GET").uppercased() == "HEAD"

        return try await ctx.awaitResponse { _ in
            let dataTask = self.session.dataTask(with: request)
            ctx.task = dataTask
            self.lock.lock()
            self.contexts[dataTask.taskIdentifier] = ctx
            self.lock.unlock()
            dataTask.resume()
            _ = isHead
        }
    }

    private func context(for task: URLSessionTask) -> UpstreamFetchContext? {
        lock.lock()
        let ctx = contexts[task.taskIdentifier]
        lock.unlock()
        return ctx
    }

    private func removeContext(for task: URLSessionTask) -> UpstreamFetchContext? {
        lock.lock()
        let ctx = contexts.removeValue(forKey: task.taskIdentifier)
        lock.unlock()
        return ctx
    }

    func urlSession(
        _ session: URLSession,
        task: URLSessionTask,
        willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest,
        completionHandler: @escaping (URLRequest?) -> Void
    ) {
        guard let ctx = context(for: task),
              let srcURL = task.currentRequest?.url ?? task.originalRequest?.url,
              let dstURL = request.url else {
            completionHandler(request)
            return
        }

        var nextReq = request
        // Preserve session cookies on same-origin/subdomain redirects and avoid leaking auth cross-origin.
        for key in ["Referer", "Origin", "User-Agent", "Accept-Language"] {
            if let value = ctx.originalHeaders[key] {
                nextReq.setValue(value, forHTTPHeaderField: key)
            }
        }
        if BridgeHeaders.sameOriginOrUpgrade(srcURL, dstURL), let auth = ctx.originalHeaders["Authorization"] {
            nextReq.setValue(auth, forHTTPHeaderField: "Authorization")
        } else {
            nextReq.setValue(nil, forHTTPHeaderField: "Authorization")
        }
        if BridgeHeaders.sameSiteForCookie(srcURL, dstURL), let cookie = ctx.originalHeaders["Cookie"] {
            nextReq.setValue(cookie, forHTTPHeaderField: "Cookie")
        } else {
            nextReq.setValue(nil, forHTTPHeaderField: "Cookie")
        }
        completionHandler(nextReq)
    }

    func urlSession(
        _ session: URLSession,
        dataTask: URLSessionDataTask,
        didReceive response: URLResponse,
        completionHandler: @escaping (URLSession.ResponseDisposition) -> Void
    ) {
        guard let ctx = context(for: dataTask),
              let httpResp = response as? HTTPURLResponse else {
            completionHandler(.cancel)
            return
        }
        let isHead = (dataTask.originalRequest?.httpMethod ?? "GET").uppercased() == "HEAD"
        ctx.handleResponse(httpResp, allowBody: !isHead)
        completionHandler(.allow)
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        context(for: dataTask)?.handleData(data)
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        removeContext(for: task)?.handleComplete(error)
    }

    func invalidate() {
        session.invalidateAndCancel()
    }
}

public final class MediaProxyServer: Sendable {
    private static let maxSniffBytes = 2 * 1024 * 1024
    private static let binaryExtensions: Set<String> = [
        "mp4", "m4v", "mov", "m4s", "ts", "aac", "mp3", "key", "bin", "jpg", "jpeg", "png", "webp",
    ]
    private static let passthroughHeaders: [HTTPHeader] = [
        .contentType, .contentLength, .contentRange, .acceptRanges, .eTag, .lastModified,
    ]

    public let store: MediaProxyStore
    private let server: HTTPServer
    private let upstream = UpstreamHTTPClient()
    private let requestedPort: UInt16

    public init(bindAllInterfaces: Bool = true, port: UInt16 = 48292, store: MediaProxyStore = MediaProxyStore()) throws {
        self.store = store
        self.requestedPort = port
        let addr: sockaddr_in = bindAllInterfaces
            ? .inet(port: port)
            : try .inet(ip4: "127.0.0.1", port: port)
        let handler = MediaProxyHandler(store: store, upstream: upstream)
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
        await store.clearSession()
        upstream.invalidate()
        await server.stop(timeout: 0.5)
    }

    fileprivate static func looksLikeM3U8(_ url: URL) -> Bool {
        url.pathExtension.lowercased() == "m3u8"
    }

    fileprivate static func looksLikeBinary(_ url: URL) -> Bool {
        binaryExtensions.contains(url.pathExtension.lowercased())
    }

    fileprivate static func guessRemuxContentType(_ filename: String) -> String {
        let lower = filename.lowercased()
        if lower.hasSuffix(".m3u8") { return "application/vnd.apple.mpegurl" }
        if lower.hasSuffix(".ts") { return "video/MP2T" }
        if lower.hasSuffix(".m4s") { return "video/iso.segment" }
        if lower.hasSuffix(".mp4") { return "video/mp4" }
        return "application/octet-stream"
    }

    fileprivate static func copySafeHeaders(from response: HTTPURLResponse, isHead: Bool) -> (headers: HTTPHeaders, contentLength: Int?) {
        var out = HTTPHeaders()
        let encoding = (response.value(forHTTPHeaderField: "Content-Encoding") ?? "")
            .trimmingCharacters(in: .whitespaces)
            .lowercased()
        let isEncoded = !encoding.isEmpty && encoding != "identity"
        var cl: Int?

        for header in passthroughHeaders {
            if header == .contentLength && isEncoded {
                continue
            }
            if let value = response.value(forHTTPHeaderField: header.rawValue), !value.isEmpty {
                out[header] = value
                if header == .contentLength, let parsed = Int(value), parsed >= 0 {
                    cl = parsed
                }
            }
        }
        if out[.contentRange] != nil && out[.acceptRanges] == nil {
            out[.acceptRanges] = "bytes"
        }
        if isHead, let cl {
            out[.contentLength] = String(cl)
        }
        return (out, cl)
    }
}

private struct MediaProxyHandler: HTTPHandler, Sendable {
    let store: MediaProxyStore
    let upstream: UpstreamHTTPClient

    func handleRequest(_ request: HTTPRequest) async throws -> HTTPResponse {
        guard request.method == .GET || request.method == .HEAD else {
            return HTTPResponse(statusCode: .methodNotAllowed, body: Data("Method not allowed".utf8))
        }

        let parts = request.path.split(separator: "/", omittingEmptySubsequences: true).map(String.init)
        guard parts.count >= 4, parts[0] == "s" else {
            return HTTPResponse(statusCode: .notFound, body: Data("Session not found".utf8))
        }

        let token = parts[1]
        let kind = parts[2]

        if kind == "entry", parts.count == 4 {
            let filename = parts[3]
            guard let entry = await store.resolveEntry(token: token) else {
                return HTTPResponse(statusCode: .notFound, body: Data("Session not found".utf8))
            }
            return await proxyUpstream(
                request: request,
                token: entry.token,
                upstreamURL: entry.url,
                sessionHeaders: entry.headers,
                label: "entry/\(filename)"
            )
        }

        if kind == "u", parts.count == 5 {
            let uid = parts[3]
            let filename = parts[4]
            guard let entry = await store.resolveRegistered(token: token, uid: uid) else {
                return HTTPResponse(statusCode: .notFound, body: Data("Media resource not found".utf8))
            }
            return await proxyUpstream(
                request: request,
                token: entry.token,
                upstreamURL: entry.url,
                sessionHeaders: entry.headers,
                label: "u/\(filename)"
            )
        }

        if kind == "remux", parts.count == 4 {
            let filename = parts[3]
            return await serveRemux(request: request, token: token, filename: filename)
        }

        return HTTPResponse(statusCode: .notFound, body: Data("Not found".utf8))
    }

    private func serveRemux(request: HTTPRequest, token: String, filename: String) async -> HTTPResponse {
        guard !filename.isEmpty, !filename.contains("/"), !filename.contains("\\"), !filename.contains("..") else {
            return HTTPResponse(statusCode: .notFound, body: Data("Invalid filename".utf8))
        }
        guard let outputDir = await store.resolveRemuxDir(token: token) else {
            return HTTPResponse(statusCode: .notFound, body: Data("Remux session not active".utf8))
        }

        let baseDir = outputDir.standardizedFileURL
        let target = baseDir.appendingPathComponent(filename).standardizedFileURL
        guard target.deletingLastPathComponent() == baseDir,
              let attrs = try? FileManager.default.attributesOfItem(atPath: target.path),
              let fileSize = attrs[.size] as? Int else {
            return HTTPResponse(statusCode: .notFound, body: Data("File not found".utf8))
        }

        var headers = HTTPHeaders()
        headers[.contentType] = MediaProxyServer.guessRemuxContentType(filename)
        if filename.lowercased().hasSuffix(".m3u8") {
            headers[.cacheControl] = "no-cache"
        }

        if request.method == .HEAD {
            headers[.contentLength] = String(fileSize)
            fputs("Proxy HEAD -> 200 (remux/\(filename))\n", stdout)
            return HTTPResponse(statusCode: .ok, headers: headers)
        }

        guard let data = try? Data(contentsOf: target) else {
            return HTTPResponse(statusCode: .notFound, body: Data("File not found".utf8))
        }
        await store.addBytesServed(token: token, count: data.count)
        fputs("Proxy GET -> 200 (remux/\(filename), \(data.count) bytes)\n", stdout)
        return HTTPResponse(statusCode: .ok, headers: headers, body: data)
    }

    private func proxyUpstream(
        request: HTTPRequest,
        token: String,
        upstreamURL: URL,
        sessionHeaders: [String: String],
        label: String
    ) async -> HTTPResponse {
        let isHead = request.method == .HEAD
        var urlReq = URLRequest(url: upstreamURL)
        urlReq.httpMethod = isHead ? "HEAD" : "GET"
        urlReq.cachePolicy = .reloadIgnoringLocalCacheData

        for (k, v) in sessionHeaders {
            urlReq.setValue(v, forHTTPHeaderField: k)
        }
        let rangeHeader = request.headers[.range]
        if let rangeHeader {
            urlReq.setValue(rangeHeader, forHTTPHeaderField: "Range")
        }
        if let ifRange = request.headers[HTTPHeader("If-Range")] {
            urlReq.setValue(ifRange, forHTTPHeaderField: "If-Range")
        }
        let isM3U8Hint = MediaProxyServer.looksLikeM3U8(upstreamURL)
        if !isM3U8Hint && (rangeHeader != nil || MediaProxyServer.looksLikeBinary(upstreamURL)) {
            urlReq.setValue("identity", forHTTPHeaderField: "Accept-Encoding")
        }

        let isPlaylistTarget = AtomicFlag()
        let storeRef = store

        do {
            let (httpResp, chunkSeq) = try await upstream.open(request: urlReq, authHeaders: sessionHeaders) { count in
                if !isPlaylistTarget.value {
                    Task { await storeRef.addBytesServed(token: token, count: count) }
                }
            }

            let effectiveURL = httpResp.url ?? upstreamURL
            let statusCode = httpResp.statusCode
            let contentType = (httpResp.value(forHTTPHeaderField: "Content-Type") ?? "").lowercased()
            let (safeHeaders, contentLength) = MediaProxyServer.copySafeHeaders(from: httpResp, isHead: isHead)

            if isHead {
                fputs("Proxy HEAD -> \(statusCode) (\(label))\n", stdout)
                return HTTPResponse(
                    statusCode: HTTPStatusCode(statusCode, phrase: HTTPURLResponse.localizedString(forStatusCode: statusCode)),
                    headers: safeHeaders
                )
            }

            let definitelyHLS = statusCode == 200 && (
                MediaProxyServer.looksLikeM3U8(effectiveURL)
                    || isM3U8Hint
                    || contentType.contains("mpegurl")
            )
            if definitelyHLS {
                isPlaylistTarget.setTrue()
                var raw = Data()
                var iter = chunkSeq.makeAsyncIterator()
                while let chunk = try await iter.nextBuffer(suggested: 65536) {
                    raw.append(chunk)
                }
                guard let rewritten = await store.rewritePlaylist(token: token, data: raw, effectiveURL: effectiveURL) else {
                    return HTTPResponse(statusCode: .notFound, body: Data("Session not found".utf8))
                }
                fputs("Proxy GET -> 200 HLS (\(label), \(raw.count) bytes)\n", stdout)
                var hlsHeaders = HTTPHeaders()
                hlsHeaders[.contentType] = "application/vnd.apple.mpegurl"
                hlsHeaders[.cacheControl] = "no-cache"
                return HTTPResponse(statusCode: .ok, headers: hlsHeaders, body: rewritten)
            }

            let canSniffHLS = statusCode == 200
                && rangeHeader == nil
                && !MediaProxyServer.looksLikeBinary(effectiveURL)
                && !contentType.hasPrefix("video/")
                && !contentType.hasPrefix("audio/")
                && !contentType.hasPrefix("image/")
                && (contentLength == nil || contentLength! <= 2 * 1024 * 1024)

            if canSniffHLS {
                var iter = chunkSeq.makeAsyncIterator()
                if let first = try await iter.nextBuffer(suggested: 65536), !first.isEmpty {
                    let prefix = first.prefix(64)
                    var trimmed = prefix
                    while let b = trimmed.first, b == 0x20 || b == 0x09 || b == 0x0A || b == 0x0D {
                        trimmed = trimmed.dropFirst()
                    }
                    if trimmed.starts(with: [0xEF, 0xBB, 0xBF]) {
                        trimmed = trimmed.dropFirst(3)
                        while let b = trimmed.first, b == 0x20 || b == 0x09 || b == 0x0A || b == 0x0D {
                            trimmed = trimmed.dropFirst()
                        }
                    }
                    if trimmed.starts(with: Array("#EXTM3U".utf8)) {
                        var buf = first
                        var overflow = false
                        while let more = try await iter.nextBuffer(suggested: 65536) {
                            buf.append(more)
                            if buf.count > 2 * 1024 * 1024 {
                                overflow = true
                                break
                            }
                        }
                        if !overflow {
                            isPlaylistTarget.setTrue()
                            guard let rewritten = await store.rewritePlaylist(token: token, data: buf, effectiveURL: effectiveURL) else {
                                return HTTPResponse(statusCode: .notFound, body: Data("Session not found".utf8))
                            }
                            fputs("Proxy GET -> 200 HLS-sniff (\(label), \(buf.count) bytes)\n", stdout)
                            var hlsHeaders = HTTPHeaders()
                            hlsHeaders[.contentType] = "application/vnd.apple.mpegurl"
                            hlsHeaders[.cacheControl] = "no-cache"
                            return HTTPResponse(statusCode: .ok, headers: hlsHeaders, body: rewritten)
                        }
                        fputs("Proxy GET -> \(statusCode) (\(label), \(buf.count)+ bytes)\n", stdout)
                        return HTTPResponse(
                            statusCode: HTTPStatusCode(statusCode, phrase: HTTPURLResponse.localizedString(forStatusCode: statusCode)),
                            headers: safeHeaders,
                            body: buf
                        )
                    }

                    // Not HLS — stream the first chunk followed by remaining chunks.
                    let combined = PrefixedByteSequence(first: first, rest: iter)
                    let body = contentLength.map { HTTPBodySequence(from: combined, count: $0, suggestedBufferSize: 65536) }
                        ?? HTTPBodySequence(from: combined, suggestedBufferSize: 65536)
                    fputs("Proxy GET -> \(statusCode) (\(label))\n", stdout)
                    return HTTPResponse(
                        statusCode: HTTPStatusCode(statusCode, phrase: HTTPURLResponse.localizedString(forStatusCode: statusCode)),
                        headers: safeHeaders,
                        body: body
                    )
                }
            }

            let body = contentLength.map { HTTPBodySequence(from: chunkSeq, count: $0, suggestedBufferSize: 65536) }
                ?? HTTPBodySequence(from: chunkSeq, suggestedBufferSize: 65536)
            fputs("Proxy GET -> \(statusCode) (\(label))\n", stdout)
            return HTTPResponse(
                statusCode: HTTPStatusCode(statusCode, phrase: HTTPURLResponse.localizedString(forStatusCode: statusCode)),
                headers: safeHeaders,
                body: body
            )
        } catch {
            fputs("Proxy error for \(label): \(error.localizedDescription)\n", stderr)
            return HTTPResponse(statusCode: .badGateway, body: Data("Upstream error: \(error.localizedDescription)".utf8))
        }
    }
}

private final class AtomicFlag: @unchecked Sendable {
    private let lock = NSLock()
    private var _value = false
    var value: Bool {
        lock.lock()
        defer { lock.unlock() }
        return _value
    }
    func setTrue() {
        lock.lock()
        _value = true
        lock.unlock()
    }
}

private final class PrefixedByteSequence: AsyncBufferedSequence, @unchecked Sendable {
    typealias Element = UInt8
    private var first: Data?
    private var rest: DataChunkSequence.Iterator

    init(first: Data, rest: DataChunkSequence.Iterator) {
        self.first = first
        self.rest = rest
    }

    func makeAsyncIterator() -> Iterator {
        let initial = first
        first = nil
        return Iterator(first: initial, rest: rest)
    }

    struct Iterator: AsyncBufferedIteratorProtocol {
        typealias Element = UInt8
        typealias Buffer = Data
        private var first: Data?
        private var rest: DataChunkSequence.Iterator

        init(first: Data?, rest: DataChunkSequence.Iterator) {
            self.first = first
            self.rest = rest
        }

        mutating func next() async throws -> UInt8? {
            guard let buf = try await nextBuffer(suggested: 1), let b = buf.first else { return nil }
            return b
        }

        mutating func nextBuffer(suggested count: Int) async throws -> Data? {
            if let f = first, !f.isEmpty {
                if count > 0 && f.count > count {
                    let slice = f.prefix(count)
                    first = Data(f.dropFirst(count))
                    return Data(slice)
                }
                first = nil
                return f
            }
            return try await rest.nextBuffer(suggested: count)
        }
    }
}

struct SilentHTTPLogger: Logging {
    func logDebug(_ debug: @autoclosure () -> String) {}
    func logInfo(_ info: @autoclosure () -> String) {}
    func logWarning(_ warning: @autoclosure () -> String) {}
    func logError(_ error: @autoclosure () -> String) {}
    func logCritical(_ critical: @autoclosure () -> String) {
        fputs("HTTP server critical: \(critical())\n", stderr)
    }
}

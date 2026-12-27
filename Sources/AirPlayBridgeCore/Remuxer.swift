import Foundation

public enum ResolvedStream: Sendable {
    case hls(url: URL, headers: [String: String], title: String)
    case direct(url: URL, headers: [String: String], title: String)
    case remux(inputs: [URL], headers: [String: String], vcodec: String?, acodec: String?, isLive: Bool, title: String)
}

public enum RemuxError: LocalizedError {
    case toolMissing(String)
    case ytdlpFailed(String)
    case ffmpegFailed(String)
    case timedOut(String)

    public var errorDescription: String? {
        switch self {
        case .toolMissing(let msg), .ytdlpFailed(let msg), .ffmpegFailed(let msg), .timedOut(let msg):
            return msg
        }
    }
}

public enum Remuxer {
    private static let copyableVideoPrefixes = ["avc", "h264", "hev", "hvc", "h265"]
    private static let copyableAudioPrefixes = ["mp4a", "aac"]

    public static func defaultFFmpegPath() -> String {
        for path in ["/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg", "/usr/bin/ffmpeg"] {
            if FileManager.default.isExecutableFile(atPath: path) {
                return path
            }
        }
        return "/opt/homebrew/bin/ffmpeg"
    }

    public static func defaultYtDlpPath() -> String {
        let home = FileManager.default.homeDirectoryForCurrentUser.path
        for path in ["\(home)/.local/bin/yt-dlp", "/opt/homebrew/bin/yt-dlp", "/usr/local/bin/yt-dlp"] {
            if FileManager.default.isExecutableFile(atPath: path) {
                return path
            }
        }
        return "\(home)/.local/bin/yt-dlp"
    }

    public static func defaultRemuxDir() -> URL {
        FileManager.default.homeDirectoryForCurrentUser
            .appendingPathComponent(".cache/brave-airplay-bridge/remux", isDirectory: true)
    }

    public static func cleanStaleRemuxDir(_ dir: URL = defaultRemuxDir()) {
        let fm = FileManager.default
        if fm.fileExists(atPath: dir.path) {
            try? fm.removeItem(at: dir)
        }
        try? fm.createDirectory(at: dir, withIntermediateDirectories: true)
    }

    public static func resolveWithYtDlp(
        pageURL: String,
        headers: [String: String],
        ytdlpBin: String = defaultYtDlpPath()
    ) async throws -> ResolvedStream {
        guard FileManager.default.isExecutableFile(atPath: ytdlpBin) else {
            throw RemuxError.toolMissing("yt-dlp not found at \(ytdlpBin)")
        }

        let cleanHeaders = BridgeHeaders.sanitize(headers)
        var args = [
            "-J",
            "--no-playlist",
            "-f",
            "bestvideo[vcodec^=avc1]+bestaudio[acodec^=mp4a]/best[ext=mp4]/best",
        ]
        for (k, v) in cleanHeaders.sorted(by: { $0.key < $1.key }) {
            args.append(contentsOf: ["--add-header", "\(k): \(v)"])
        }
        args.append(pageURL)

        let (exitCode, stdoutData, stderrData) = try await runProcess(
            executable: ytdlpBin,
            arguments: args,
            timeout: 45
        )
        if exitCode != 0 {
            let errText = String(data: stderrData, encoding: .utf8) ?? "unknown error"
            let tail = errText
                .split(separator: "\n", omittingEmptySubsequences: true)
                .suffix(5)
                .joined(separator: "\n")
            throw RemuxError.ytdlpFailed("yt-dlp failed: \(tail.isEmpty ? "unknown error" : tail)")
        }

        guard let obj = try JSONSerialization.jsonObject(with: stdoutData) as? [String: Any] else {
            throw RemuxError.ytdlpFailed("yt-dlp returned invalid JSON")
        }

        let title = (obj["title"] as? String) ?? pageURL
        let isLive = (obj["is_live"] as? Bool) ?? false
        let infoHeaders = obj["http_headers"] as? [String: String]

        if let requested = obj["requested_formats"] as? [[String: Any]], requested.count >= 2 {
            guard let vStr = requested[0]["url"] as? String,
                  let aStr = requested[1]["url"] as? String,
                  let vURL = URL(string: vStr),
                  let aURL = URL(string: aStr) else {
                throw RemuxError.ytdlpFailed("yt-dlp returned split formats without usable URLs.")
            }
            let fmtHeaders = (requested[0]["http_headers"] as? [String: String]) ?? infoHeaders
            let merged = BridgeHeaders.merge(primary: fmtHeaders, fallback: cleanHeaders)
            return .remux(
                inputs: [vURL, aURL],
                headers: merged,
                vcodec: requested[0]["vcodec"] as? String,
                acodec: requested[1]["acodec"] as? String,
                isLive: isLive,
                title: title
            )
        }

        guard let urlStr = obj["url"] as? String, let mediaURL = URL(string: urlStr) else {
            throw RemuxError.ytdlpFailed("yt-dlp did not return a playable media URL.")
        }

        let proto = ((obj["protocol"] as? String) ?? "").lowercased()
        let ext = ((obj["ext"] as? String) ?? "").lowercased()
        let vcodec = ((obj["vcodec"] as? String) ?? "").lowercased()
        let acodec = ((obj["acodec"] as? String) ?? "").lowercased()
        let merged = BridgeHeaders.merge(primary: infoHeaders, fallback: cleanHeaders)
        let pathLower = mediaURL.path.lowercased()

        if proto == "m3u8" || proto == "m3u8_native" || pathLower.hasSuffix(".m3u8") {
            return .hls(url: mediaURL, headers: merged, title: title)
        }

        let videoOK = vcodec.isEmpty || copyableVideoPrefixes.contains { vcodec.hasPrefix($0) }
        let audioOK = acodec.isEmpty || acodec == "none" || copyableAudioPrefixes.contains { acodec.hasPrefix($0) }
        if ["mp4", "m4v", "mov"].contains(ext),
           ["http", "https", ""].contains(proto),
           !proto.contains("dash"),
           videoOK,
           audioOK {
            return .direct(url: mediaURL, headers: merged, title: title)
        }

        return .remux(
            inputs: [mediaURL],
            headers: merged,
            vcodec: obj["vcodec"] as? String,
            acodec: obj["acodec"] as? String,
            isLive: isLive,
            title: title
        )
    }

    static func shouldCopyVideo(_ vcodec: String?) -> Bool {
        guard let v = vcodec?.trimmingCharacters(in: .whitespaces).lowercased(), !v.isEmpty else {
            return true
        }
        if v == "unknown" || v == "none" { return true }
        return copyableVideoPrefixes.contains { v.hasPrefix($0) }
    }

    static func shouldCopyAudio(_ acodec: String?) -> Bool {
        guard let a = acodec?.trimmingCharacters(in: .whitespaces).lowercased(), !a.isEmpty else {
            return true
        }
        if a == "unknown" || a == "none" { return true }
        return copyableAudioPrefixes.contains { a.hasPrefix($0) }
    }

    private static func runProcess(
        executable: String,
        arguments: [String],
        timeout: TimeInterval
    ) async throws -> (Int32, Data, Data) {
        let process = Process()
        process.executableURL = URL(fileURLWithPath: executable)
        process.arguments = arguments

        let outPipe = Pipe()
        let errPipe = Pipe()
        process.standardOutput = outPipe
        process.standardError = errPipe

        try process.run()

        let start = Date()
        while process.isRunning {
            if Date().timeIntervalSince(start) > timeout {
                process.terminate()
                try? await Task.sleep(nanoseconds: 300_000_000)
                if process.isRunning {
                    kill(process.processIdentifier, SIGKILL)
                }
                throw RemuxError.timedOut("yt-dlp timed out while resolving the stream URL.")
            }
            try await Task.sleep(nanoseconds: 100_000_000)
        }

        let stdoutData = outPipe.fileHandleForReading.readDataToEndOfFile()
        let stderrData = errPipe.fileHandleForReading.readDataToEndOfFile()
        return (process.terminationStatus, stdoutData, stderrData)
    }
}

public final class RemuxProcess: @unchecked Sendable {
    public let token: String
    public let inputs: [URL]
    public let headers: [String: String]
    public let outputDir: URL
    public let playlistURL: URL
    public let ffmpegBin: String
    public let vcodec: String?
    public let acodec: String?
    public let isLive: Bool

    private var process: Process?
    private var stderrHandle: FileHandle?
    private let stderrLock = NSLock()
    private var stderrTail: [String] = []

    public init(
        token: String,
        inputs: [URL],
        headers: [String: String],
        remuxDir: URL = Remuxer.defaultRemuxDir(),
        ffmpegBin: String = Remuxer.defaultFFmpegPath(),
        vcodec: String? = nil,
        acodec: String? = nil,
        isLive: Bool = false
    ) {
        self.token = token
        self.inputs = inputs
        self.headers = BridgeHeaders.sanitize(headers)
        self.outputDir = remuxDir.appendingPathComponent(token, isDirectory: true)
        self.playlistURL = self.outputDir.appendingPathComponent("index.m3u8")
        self.ffmpegBin = ffmpegBin
        self.vcodec = vcodec
        self.acodec = acodec
        self.isLive = isLive
    }

    private func buildArguments() -> [String] {
        var args = ["-y", "-hide_banner", "-loglevel", "warning"]
        let headerStr = headers
            .sorted(by: { $0.key < $1.key })
            .map { "\($0.key): \($0.value)\r\n" }
            .joined()

        for url in inputs {
            if !headerStr.isEmpty {
                args.append(contentsOf: ["-headers", headerStr])
            }
            if isLive {
                args.append(contentsOf: [
                    "-reconnect", "1",
                    "-reconnect_streamed", "1",
                    "-reconnect_delay_max", "5",
                ])
            }
            args.append(contentsOf: ["-i", url.absoluteString])
        }

        if inputs.count >= 2 {
            args.append(contentsOf: ["-map", "0:v:0", "-map", "1:a:0"])
        }

        if Remuxer.shouldCopyVideo(vcodec) {
            args.append(contentsOf: ["-c:v", "copy"])
        } else {
            args.append(contentsOf: ["-c:v", "h264_videotoolbox", "-b:v", "6M"])
        }

        if Remuxer.shouldCopyAudio(acodec) {
            args.append(contentsOf: ["-c:a", "copy"])
        } else {
            args.append(contentsOf: ["-c:a", "aac", "-b:a", "192k"])
        }

        let segPattern = outputDir.appendingPathComponent("seg_%05d.ts").path
        args.append(contentsOf: ["-f", "hls", "-hls_time", "4"])
        if isLive {
            args.append(contentsOf: [
                "-hls_list_size", "10",
                "-hls_flags", "delete_segments+independent_segments",
            ])
        } else {
            args.append(contentsOf: [
                "-hls_list_size", "0",
                "-hls_flags", "independent_segments",
            ])
        }
        args.append(contentsOf: ["-hls_segment_filename", segPattern, playlistURL.path])
        return args
    }

    private func appendStderr(_ text: String) {
        let lines = text.split(separator: "\n", omittingEmptySubsequences: true).map(String.init)
        guard !lines.isEmpty else { return }
        stderrLock.lock()
        stderrTail.append(contentsOf: lines)
        if stderrTail.count > 40 {
            stderrTail.removeFirst(stderrTail.count - 40)
        }
        stderrLock.unlock()
    }

    private func stderrSummary() -> String {
        stderrLock.lock()
        let summary = stderrTail.suffix(6).joined(separator: " | ")
        stderrLock.unlock()
        return summary.isEmpty ? "no stderr output" : summary
    }

    public func start(timeout: TimeInterval = 15.0) async throws {
        guard FileManager.default.isExecutableFile(atPath: ffmpegBin) else {
            throw RemuxError.toolMissing("ffmpeg not found at \(ffmpegBin)")
        }

        try FileManager.default.createDirectory(at: outputDir, withIntermediateDirectories: true)

        let proc = Process()
        proc.executableURL = URL(fileURLWithPath: ffmpegBin)
        proc.arguments = buildArguments()
        proc.standardOutput = FileHandle.nullDevice

        let errPipe = Pipe()
        proc.standardError = errPipe
        let handle = errPipe.fileHandleForReading
        handle.readabilityHandler = { [weak self] fh in
            let data = fh.availableData
            if data.isEmpty { return }
            if let str = String(data: data, encoding: .utf8) {
                self?.appendStderr(str)
            }
        }

        self.stderrHandle = handle
        self.process = proc

        fputs("Starting ffmpeg remux session \(token) (\(inputs.count) input(s))\n", stdout)
        try proc.run()

        let deadline = Date().addingTimeInterval(timeout)
        while Date() < deadline {
            if !proc.isRunning {
                try? await Task.sleep(nanoseconds: 50_000_000)
                let msg = "ffmpeg exited early (code \(proc.terminationStatus)): \(stderrSummary())"
                await stop()
                throw RemuxError.ffmpegFailed(msg)
            }

            if let content = try? String(contentsOf: playlistURL, encoding: .utf8) {
                let extinfCount = content.components(separatedBy: "#EXTINF:").count - 1
                if extinfCount >= 2 || content.contains("#EXT-X-ENDLIST") {
                    fputs("Remux session \(token) ready (\(extinfCount) segment(s))\n", stdout)
                    return
                }
            }

            try await Task.sleep(nanoseconds: 200_000_000)
        }

        let msg = "ffmpeg timed out waiting for HLS segments: \(stderrSummary())"
        await stop()
        throw RemuxError.timedOut(msg)
    }

    public func stop() async {
        stderrHandle?.readabilityHandler = nil
        stderrHandle = nil

        if let proc = process {
            process = nil
            if proc.isRunning {
                proc.terminate()
                let deadline = Date().addingTimeInterval(2.0)
                while proc.isRunning && Date() < deadline {
                    try? await Task.sleep(nanoseconds: 50_000_000)
                }
                if proc.isRunning {
                    kill(proc.processIdentifier, SIGKILL)
                }
            }
        }

        try? FileManager.default.removeItem(at: outputDir)
    }
}

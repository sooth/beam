@testable import AirPlayBridgeCore
import Foundation
import XCTest

final class HLSRewriteTests: XCTestCase {
    func testSafeFilenameFromURL() {
        XCTAssertEqual(
            HLSRewrite.safeFilename(from: URL(string: "https://cdn.example/video/seg_001.ts?token=abc")!),
            "seg_001.ts"
        )
        XCTAssertEqual(
            HLSRewrite.safeFilename(from: URL(string: "https://cdn.example/a/b/weird%20name!.m3u8")!),
            "weird_name_.m3u8"
        )
        XCTAssertEqual(
            HLSRewrite.safeFilename(from: URL(string: "https://cdn.example/")!),
            "media"
        )
        XCTAssertEqual(
            HLSRewrite.safeFilename(from: URL(string: "https://cdn.example/")!, defaultName: "playlist.m3u8"),
            "playlist.m3u8"
        )
    }

    func testRewriteMasterPlaylist() {
        let playlist = """
        #EXTM3U
        #EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="English",URI="audio/eng.m3u8?q=1"
        #EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="sub",NAME="EN",URI="/subs/en.m3u8"
        #EXT-X-I-FRAME-STREAM-INF:BANDWIDTH=86000,URI="https://other.cdn/iframes.m3u8"
        #EXT-X-STREAM-INF:BANDWIDTH=2800000,RESOLUTION=1280x720
        variants/720p.m3u8?sig=abc
        #EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080
        /abs/1080p.m3u8

        """
        var seen: [String] = []
        let base = URL(string: "https://stream.example/live/master.m3u8")!
        let out = HLSRewrite.rewriteM3U8(playlist, baseURL: base) { url in
            seen.append(url.absoluteString)
            return "/s/tok/u/\(seen.count)/\(HLSRewrite.safeFilename(from: url))"
        }

        XCTAssertTrue(out.contains(#"URI="/s/tok/u/1/eng.m3u8""#))
        XCTAssertTrue(out.contains(#"URI="/s/tok/u/2/en.m3u8""#))
        XCTAssertTrue(out.contains(#"URI="/s/tok/u/3/iframes.m3u8""#))
        XCTAssertTrue(out.contains("\n/s/tok/u/4/720p.m3u8\n"))
        XCTAssertTrue(out.contains("\n/s/tok/u/5/1080p.m3u8\n"))
        XCTAssertEqual(seen, [
            "https://stream.example/live/audio/eng.m3u8?q=1",
            "https://stream.example/subs/en.m3u8",
            "https://other.cdn/iframes.m3u8",
            "https://stream.example/live/variants/720p.m3u8?sig=abc",
            "https://stream.example/abs/1080p.m3u8",
        ])
    }

    func testRewriteMediaPlaylistWithRedirectBaseAndBOM() {
        let playlist = "\u{FEFF}#EXTM3U\n"
            + "#EXT-X-VERSION:7\n"
            + "#EXT-X-SESSION-KEY:METHOD=AES-128,URI=\"../keys/session.key\"\n"
            + "#EXT-X-KEY:METHOD=AES-128,URI=\"../keys/k.bin?v=2\",IV=0x01\n"
            + "#EXT-X-MAP:URI=\"init.mp4\"\n"
            + "#EXTINF:4.0,\n"
            + "seg0001.m4s\n"
            + "#EXT-X-PART:DURATION=1.0,URI=\"parts/p1.m4s\"\n"
            + "#EXT-X-PRELOAD-HINT:TYPE=PART,URI=\"parts/p2.m4s\"\n"
            + "#EXT-X-ENDLIST\n"

        var seen: [String] = []
        let base = URL(string: "https://cdn.example/v2/variants/720p.m3u8")!
        let out = HLSRewrite.rewriteM3U8(playlist, baseURL: base) { url in
            seen.append(url.absoluteString)
            return "PROXY(\(url.absoluteString))"
        }

        XCTAssertFalse(out.hasPrefix("\u{FEFF}"))
        XCTAssertTrue(out.contains(#"URI="PROXY(https://cdn.example/v2/keys/session.key)""#))
        XCTAssertTrue(out.contains(#"URI="PROXY(https://cdn.example/v2/keys/k.bin?v=2)",IV=0x01"#))
        XCTAssertTrue(out.contains(#"URI="PROXY(https://cdn.example/v2/variants/init.mp4)""#))
        XCTAssertTrue(out.contains("\nPROXY(https://cdn.example/v2/variants/seg0001.m4s)\n"))
        XCTAssertTrue(out.contains(#"URI="PROXY(https://cdn.example/v2/variants/parts/p1.m4s)""#))
        XCTAssertTrue(out.contains(#"URI="PROXY(https://cdn.example/v2/variants/parts/p2.m4s)""#))
        XCTAssertTrue(out.hasSuffix("#EXT-X-ENDLIST\n"))
        XCTAssertEqual(seen.count, 6)
    }
}

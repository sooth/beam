import Darwin
import Foundation

public enum BridgeHeaders {
    private static let allowlist: [String: String] = [
        "user-agent": "User-Agent",
        "referer": "Referer",
        "origin": "Origin",
        "cookie": "Cookie",
        "authorization": "Authorization",
        "accept-language": "Accept-Language",
    ]

    public static func sanitize(_ raw: [String: String]?) -> [String: String] {
        guard let raw else { return [:] }
        var clean: [String: String] = [:]
        for (key, value) in raw {
            let k = key
                .replacingOccurrences(of: "\r", with: "")
                .replacingOccurrences(of: "\n", with: "")
                .trimmingCharacters(in: .whitespacesAndNewlines)
                .lowercased()
            guard let canonical = allowlist[k] else { continue }
            let v = value
                .replacingOccurrences(of: "\r", with: "")
                .replacingOccurrences(of: "\n", with: "")
                .trimmingCharacters(in: .whitespacesAndNewlines)
            if !v.isEmpty {
                clean[canonical] = v
            }
        }
        return clean
    }

    public static func merge(primary: [String: String]?, fallback: [String: String]?) -> [String: String] {
        var merged = sanitize(fallback)
        for (k, v) in sanitize(primary) {
            merged[k] = v
        }
        return merged
    }

    public static func primaryLANIP() -> String {
        let fd = socket(AF_INET, SOCK_DGRAM, 0)
        guard fd >= 0 else { return "127.0.0.1" }
        defer { close(fd) }

        var remote = sockaddr_in()
        remote.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
        remote.sin_family = sa_family_t(AF_INET)
        remote.sin_port = in_port_t(80).bigEndian
        inet_pton(AF_INET, "1.1.1.1", &remote.sin_addr)

        let connectResult = withUnsafePointer(to: &remote) { ptr in
            ptr.withMemoryRebound(to: sockaddr.self, capacity: 1) { sockPtr in
                Darwin.connect(fd, sockPtr, socklen_t(MemoryLayout<sockaddr_in>.size))
            }
        }
        guard connectResult == 0 else { return "127.0.0.1" }

        var local = sockaddr_in()
        var len = socklen_t(MemoryLayout<sockaddr_in>.size)
        let nameResult = withUnsafeMutablePointer(to: &local) { ptr in
            ptr.withMemoryRebound(to: sockaddr.self, capacity: 1) { sockPtr in
                getsockname(fd, sockPtr, &len)
            }
        }
        guard nameResult == 0 else { return "127.0.0.1" }

        var buf = [CChar](repeating: 0, count: Int(INET_ADDRSTRLEN))
        guard let cStr = inet_ntop(AF_INET, &local.sin_addr, &buf, socklen_t(INET_ADDRSTRLEN)) else {
            return "127.0.0.1"
        }
        return String(cString: cStr)
    }

    private static func originTuple(_ url: URL) -> (scheme: String, host: String, port: Int) {
        let scheme = (url.scheme ?? "").lowercased()
        let host = (url.host ?? "").lowercased()
        let port = url.port ?? (scheme == "https" ? 443 : 80)
        return (scheme, host, port)
    }

    public static func sameOriginOrUpgrade(_ src: URL, _ dst: URL) -> Bool {
        let s = originTuple(src)
        let d = originTuple(dst)
        guard !s.host.isEmpty, s.host == d.host else { return false }
        if s.scheme == d.scheme && s.port == d.port {
            return true
        }
        return s.scheme == "http" && d.scheme == "https" && s.port == 80 && d.port == 443
    }

    public static func sameSiteForCookie(_ src: URL, _ dst: URL) -> Bool {
        if sameOriginOrUpgrade(src, dst) {
            return true
        }
        let s = originTuple(src)
        let d = originTuple(dst)
        return s.host.contains(".") && d.host.hasSuffix("." + s.host)
    }
}

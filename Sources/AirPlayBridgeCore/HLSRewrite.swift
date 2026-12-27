import Foundation

public enum HLSRewrite {
    private static let uriAttrRegex = try! NSRegularExpression(pattern: #"URI="([^"]+)""#, options: [])
    private static let unsafeCharsRegex = try! NSRegularExpression(pattern: #"[^A-Za-z0-9._-]+"#, options: [])

    public static func safeFilename(from url: URL, defaultName: String = "media") -> String {
        let rawName = url.lastPathComponent
        guard !rawName.isEmpty, rawName != "/", rawName != ".", rawName != ".." else {
            return defaultName
        }
        let decoded = rawName.removingPercentEncoding ?? rawName
        let nsDecoded = decoded as NSString
        let replaced = unsafeCharsRegex.stringByReplacingMatches(
            in: decoded,
            options: [],
            range: NSRange(location: 0, length: nsDecoded.length),
            withTemplate: "_"
        )
        var cleaned = replaced.trimmingCharacters(in: CharacterSet(charactersIn: "._"))
        if cleaned.isEmpty {
            return defaultName
        }
        if cleaned.count > 120 {
            if let dot = cleaned.lastIndex(of: ".") {
                let ext = String(cleaned[cleaned.index(after: dot)...])
                if ext.count <= 10 {
                    let stemLen = max(1, 119 - ext.count)
                    cleaned = String(cleaned.prefix(stemLen)) + "." + ext
                } else {
                    cleaned = String(cleaned.prefix(120))
                }
            } else {
                cleaned = String(cleaned.prefix(120))
            }
        }
        return cleaned
    }

    public static func resolveURL(_ raw: String, baseURL: URL) -> URL? {
        if let direct = URL(string: raw, relativeTo: baseURL)?.absoluteURL {
            return direct
        }
        if let encoded = raw.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed),
           let fallback = URL(string: encoded, relativeTo: baseURL)?.absoluteURL {
            return fallback
        }
        return nil
    }

    public static func rewriteM3U8(
        _ playlistText: String,
        baseURL: URL,
        rewriteURL: (URL) -> String
    ) -> String {
        var text = playlistText
        if text.hasPrefix("\u{FEFF}") {
            text.removeFirst()
        }

        let hasTrailingNewline = text.hasSuffix("\n")
        let normalized = text
            .replacingOccurrences(of: "\r\n", with: "\n")
            .replacingOccurrences(of: "\r", with: "\n")
        var lines = normalized.components(separatedBy: "\n")
        if hasTrailingNewline, lines.last == "" {
            lines.removeLast()
        }

        var out: [String] = []
        out.reserveCapacity(lines.count)

        for line in lines {
            let trimmed = line.trimmingCharacters(in: .whitespaces)
            if trimmed.isEmpty {
                out.append(line)
            } else if trimmed.hasPrefix("#") {
                if line.contains(#"URI=""#) {
                    let nsLine = line as NSString
                    let matches = uriAttrRegex.matches(
                        in: line,
                        options: [],
                        range: NSRange(location: 0, length: nsLine.length)
                    )
                    if matches.isEmpty {
                        out.append(line)
                    } else {
                        var mutable = line
                        for match in matches.reversed() {
                            guard match.numberOfRanges >= 2,
                                  let fullRange = Range(match.range(at: 0), in: mutable),
                                  let uriRange = Range(match.range(at: 1), in: mutable) else {
                                continue
                            }
                            let rawURI = String(mutable[uriRange])
                            if let absURL = resolveURL(rawURI, baseURL: baseURL) {
                                let replacement = #"URI="\#(rewriteURL(absURL))""#
                                mutable.replaceSubrange(fullRange, with: replacement)
                            }
                        }
                        out.append(mutable)
                    }
                } else {
                    out.append(line)
                }
            } else {
                if let absURL = resolveURL(trimmed, baseURL: baseURL) {
                    out.append(rewriteURL(absURL))
                } else {
                    out.append(line)
                }
            }
        }

        var result = out.joined(separator: "\n")
        if hasTrailingNewline {
            result.append("\n")
        }
        return result
    }
}

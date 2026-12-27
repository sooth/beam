# Beam

AirPlay non-DRM streaming video from Brave (or any Chromium browser) directly to Apple TV without screen mirroring.

Beam has two pieces:

- **`Beam.app`** (`Sources/Beam`, `Sources/AirPlayBridgeCore`) — a native Swift menu-bar app using [FlyingFox](https://github.com/swhitty/FlyingFox) for a loopback control API (`127.0.0.1:48291`) and LAN media proxy (`0.0.0.0:48292`), plus Apple's own `AVPlayer` and `AVRoutePickerView` for native AirPlay 2 video handoff (compatible with tvOS 26+ and HomePod Home Theater groups). Auto-updates via [Sparkle](https://sparkle-project.org/).
- **Brave Extension** (`extension/`) — a Manifest V3 addon that detects `.m3u8`, `.mp4`, `.m4v`, `.mov`, and `.mpd` streams with their `Cookie`, `Referer`, and `User-Agent` headers, and hands them off to `Beam.app` in one click.

## Download & Install

1. Download the signed and notarized macOS app from [beam.dmalson.com](https://beam.dmalson.com/) (or [GitHub Releases](https://github.com/sooth/beam/releases)), unzip, and drag **`Beam.app`** to `/Applications`.
2. Download `Beam-Extension-1.0.0.zip`, unzip it, open `brave://extensions`, enable **Developer mode**, click **Load unpacked**, and select the unzipped folder.
3. Launch **Beam** (it sits in the menu bar), play any non-DRM video in Brave, click the **Beam** toolbar icon, press **AirPlay**, and pick your Apple TV via the AirPlay icon in the Beam window.

> **Note on DRM:** Widevine-protected sites (Netflix, Disney+, Prime Video, Max) cannot be extracted from Chromium browsers. Use Safari or the native Apple TV app for DRM streams.

## Optional Dependencies

- **yt-dlp** (`~/.local/bin/yt-dlp` or `/opt/homebrew/bin/yt-dlp`) for **Cast Current Page (yt-dlp)** (YouTube, Vimeo, Twitch, etc.).
- **ffmpeg** (`/opt/homebrew/bin/ffmpeg`) for remuxing DASH (`.mpd`) or split video/audio streams into local HLS.

## Build from Source

```bash
swift test
./scripts/build.sh
```

Release packaging (Developer ID sign, Apple notarization, staple, Sparkle appcast, GitHub release):

```bash
./scripts/package.sh
```

## License

MIT — see [LICENSE](LICENSE).

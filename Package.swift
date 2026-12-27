// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "Beam",
    platforms: [
        .macOS(.v13),
    ],
    products: [
        .library(name: "AirPlayBridgeCore", targets: ["AirPlayBridgeCore"]),
        .executable(name: "Beam", targets: ["Beam"]),
    ],
    dependencies: [
        .package(url: "https://github.com/swhitty/FlyingFox.git", from: "0.26.0"),
        .package(url: "https://github.com/sparkle-project/Sparkle", from: "2.10.0"),
    ],
    targets: [
        .target(
            name: "AirPlayBridgeCore",
            dependencies: [
                .product(name: "FlyingFox", package: "FlyingFox"),
                .product(name: "FlyingSocks", package: "FlyingFox"),
            ],
            swiftSettings: [
                .swiftLanguageMode(.v5),
            ]
        ),
        .executableTarget(
            name: "Beam",
            dependencies: [
                "AirPlayBridgeCore",
                .product(name: "Sparkle", package: "Sparkle"),
            ],
            swiftSettings: [
                .swiftLanguageMode(.v5),
            ],
            linkerSettings: [
                .linkedFramework("AppKit"),
                .linkedFramework("AVFoundation"),
                .linkedFramework("AVKit"),
                .linkedFramework("CoreMedia"),
                .linkedFramework("QuartzCore"),
            ]
        ),
        .testTarget(
            name: "AirPlayBridgeTests",
            dependencies: [
                "AirPlayBridgeCore",
                .product(name: "FlyingFox", package: "FlyingFox"),
            ],
            swiftSettings: [
                .swiftLanguageMode(.v5),
            ]
        ),
    ]
)

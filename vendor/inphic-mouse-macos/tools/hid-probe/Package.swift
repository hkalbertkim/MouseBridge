// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "hid-probe",
    platforms: [.macOS(.v14)],
    products: [
        .executable(name: "hid-probe", targets: ["hid-probe"]),
        .executable(name: "mousebridge-native", targets: ["MouseBridgeNative"]),
        .executable(name: "native-gui-selftest", targets: ["NativeGUISelfTest"]),
        .executable(name: "native-lifecycle-selftest", targets: ["NativeLifecycleSelfTest"]),
        .executable(name: "probe-selftest", targets: ["ProbeSelfTest"]),
        .library(name: "HIDProbeCore", targets: ["HIDProbeCore"]),
    ],
    dependencies: [
        .package(name: "InphicMouse", path: "../.."),
    ],
    targets: [
        .target(name: "HIDProbeCore", dependencies: [
            .product(name: "InphicMouseProtocol", package: "InphicMouse"),
        ]),
        .executableTarget(name: "hid-probe", dependencies: [
            "HIDProbeCore",
            .product(name: "InphicMouseProtocol", package: "InphicMouse"),
        ]),
        .executableTarget(name: "MouseBridgeNative", dependencies: ["HIDProbeCore"]),
        .executableTarget(name: "NativeGUISelfTest", dependencies: ["HIDProbeCore"]),
        .executableTarget(name: "NativeLifecycleSelfTest", dependencies: ["HIDProbeCore"]),
        .executableTarget(name: "ProbeSelfTest", dependencies: [
            "HIDProbeCore",
            .product(name: "InphicMouseProtocol", package: "InphicMouse"),
        ]),
    ]
)

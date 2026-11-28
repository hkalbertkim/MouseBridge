import Foundation
import HIDProbeCore

func printSnapshot(_ label: String, _ value: A9NativeSnapshot) {
    let activeSlot = Int(value.settings.activeMode)
    let configured = value.dpi.configured.map { $0.cpi.formatted() }.joined(separator: " · ")
    let presets = value.presetDPI.map { $0.cpi.formatted() }.joined(separator: " · ")
    let active = value.presetDPI[activeSlot].cpi
    let indices = value.settings.dpiIndices.map(String.init).joined(separator: ", ")
    let wired = value.settings.wiredPollingHz.map(String.init).joined(separator: ", ")

    print("\(label): model \(String(format: "%08X", value.identity.modelID)), firmware \(String(format: "%04X", value.identity.firmware))")
    print("\(label): active preset \(activeSlot + 1), \(active.formatted()) DPI")
    print("\(label): configured DPI [\(configured)]")
    print("\(label): preset DPI [\(presets)], indices [\(indices)]")
    print("\(label): wired polling [\(wired)] Hz")
}

let reader = A9NativeReader()
defer { reader.disconnect() }

do {
    print("native-lifecycle-selftest: Connect")
    let connected = try reader.connect()
    printSnapshot("Connect", connected)

    print("native-lifecycle-selftest: Refresh")
    let refreshed = try reader.refresh()
    printSnapshot("Refresh", refreshed)
    guard refreshed == connected else {
        throw NSError(
            domain: "MouseBridge.NativeLifecycleSelfTest",
            code: 1,
            userInfo: [NSLocalizedDescriptionKey: "Refresh did not reproduce the connected read-only snapshot."]
        )
    }

    print("native-lifecycle-selftest: Disconnect")
    reader.disconnect()

    print("native-lifecycle-selftest: Reconnect")
    let reconnected = try reader.connect()
    printSnapshot("Reconnect", reconnected)
    guard reconnected == connected else {
        throw NSError(
            domain: "MouseBridge.NativeLifecycleSelfTest",
            code: 2,
            userInfo: [NSLocalizedDescriptionKey: "Reconnect did not reproduce the initial read-only snapshot."]
        )
    }

    reader.disconnect()
    print("native-lifecycle-selftest: PASS (Connect, Refresh, Disconnect, Reconnect, Disconnect)")
    exit(0)
} catch {
    reader.disconnect()
    fputs("native-lifecycle-selftest: FAIL: \(error)\n", stderr)
    exit(1)
}

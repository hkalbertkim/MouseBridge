import HIDProbeCore
import Foundation

var passed = 0
var failed = 0
@MainActor func check(_ condition: @autoclosure () -> Bool, _ name: String) {
    if condition() { passed += 1 } else { failed += 1; print("FAIL: \(name)") }
}

var state = A9NativePresentation()
check(state.phase == .disconnected, "initial state")
check(state.canConnect && !state.canRefresh, "initial actions")
state.apply(.connectStarted)
check(state.phase == .connecting && !state.canConnect && !state.canRefresh, "connecting state")
state.apply(.failed("timeout"))
check(state.status == "Error: timeout" && state.canConnect && !state.canRefresh, "recoverable error")

var identityBytes = A9ReadOnly.request(.identity)
identityBytes[13...18] = [0x00, 0x71, 0x01, 0x07, 0xEB, 0x02]
let identity = try A9ReadOnly.parseIdentity(identityBytes)
let settings = try A9ReadOnly.parseSettings([
    0x20, 0x00, 0x00, 0x03, 0xF3, 0xF3, 0xF3, 0x40,
] + [UInt8](repeating: 0, count: 23))
let dpiInfoBytes: [UInt8] = [34,16,14,30,46,62,94,254,255,255,2,32,3,64,6,96,9,128,12,0,0,0,0,0,0,0,0,0,0,0,0]
let dpiTableBytes: [UInt8] = [35,50,0,255,0,100,0,0,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0]
let dpiInfo = try A9ReadOnly.parseDPIInfo(dpiInfoBytes)
let supported = try A9ReadOnly.parseDPITable(dpiTableBytes, encoding: dpiInfo.encoding)
let configured = try A9ReadOnly.resolveConfiguredDPI(dpiInfo, supported: supported)
let dpi = A9ReadOnly.DPICapabilities(info: dpiInfo, supported: supported, configured: configured)
let presetDPI = try A9ReadOnly.resolvePresetDPI(configured, indices: settings.dpiIndices)
let snapshot = A9NativeSnapshot(identity: identity, settings: settings, dpi: dpi, presetDPI: presetDPI)
state.apply(.loaded(snapshot))
check(state.snapshot == snapshot && state.canRefresh, "loaded snapshot")
check(state.status == "Connected — read-only", "truthful connected label")
check(configured.map(\.cpi) == [800, 1600, 2400, 3200, 4800, 12800], "friendly physical DPI values")
check(configured[Int(settings.dpiIndices[Int(settings.activeMode)]) - 1].cpi == 2400, "one-based active DPI join")
check(presetDPI.map(\.cpi) == [2400, 2400, 2400, 2400], "friendly preset DPI values")
check((try? A9ReadOnly.resolvePresetDPI(configured, indices: [3, 0, 2, 2])) == nil, "invalid configured-slot index fails closed")
state.apply(.refreshStarted)
check(state.phase == .connecting, "refresh progress")
state.apply(.loaded(snapshot))
state.apply(.disconnected)
check(state.phase == .disconnected && state.snapshot == nil, "disconnect clears snapshot")

let unsupported = A9NativeReaderError.unsupportedIdentity(model: 1, firmware: 2).description
check(unsupported.contains("Stopped after identity"), "unsupported identity error is explicit")
check(Set(A9ReadOnly.Request.allCases) == Set([.identity, .settings, .dpiInfo, .dpiTable]), "closed native read-only request allowlist")
check(A9ReadOnly.Request(rawValue: 0x24) == nil, "native request allowlist rejects unknown commands")

print("native-gui-selftest: \(passed) passed, \(failed) failed")
if failed > 0 { exit(1) }

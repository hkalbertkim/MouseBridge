import HIDProbeCore
import SwiftUI

@MainActor
final class NativeAppModel: ObservableObject {
    @Published private(set) var presentation = A9NativePresentation()
    private let reader = A9NativeReader()

    func connect() {
        presentation.apply(.connectStarted)
        do { presentation.apply(.loaded(try reader.connect())) }
        catch { presentation.apply(.failed(String(describing: error))) }
    }

    func refresh() {
        guard presentation.canRefresh else { return }
        presentation.apply(.refreshStarted)
        do { presentation.apply(.loaded(try reader.refresh())) }
        catch { presentation.apply(.failed(String(describing: error))) }
    }

    func disconnect() {
        reader.disconnect()
        presentation.apply(.disconnected)
    }
}

struct UnsupportedRow: View {
    let title: String
    let reason: String
    var body: some View {
        HStack {
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.headline)
                Text(reason).font(.caption).foregroundStyle(.secondary)
            }
            Spacer()
            Button("Unsupported") {}.disabled(true)
        }.padding(.vertical, 3)
    }
}

struct ContentView: View {
    @StateObject private var model = NativeAppModel()

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack {
                VStack(alignment: .leading) {
                    Text("MouseBridge Native").font(.largeTitle.bold())
                    Text("A9 inspection fallback — no hardware writes").foregroundStyle(.secondary)
                }
                Spacer()
                Button("Connect", action: model.connect).disabled(!model.presentation.canConnect).accessibilityIdentifier("connectButton")
                Button("Refresh", action: model.refresh).disabled(!model.presentation.canRefresh).accessibilityIdentifier("refreshButton")
                Button("Disconnect", action: model.disconnect).disabled(model.presentation.snapshot == nil).accessibilityIdentifier("disconnectButton")
            }

            GroupBox("Connection") {
                HStack {
                    Image(systemName: model.presentation.snapshot == nil ? "cable.connector.slash" : "checkmark.shield")
                    Text(model.presentation.status).textSelection(.enabled).accessibilityIdentifier("connectionStatus")
                    Spacer()
                }.padding(6)
            }

            if let value = model.presentation.snapshot {
                let activeDPI = value.presetDPI[Int(value.settings.activeMode)].cpi.formatted() + " DPI"
                GroupBox("Verified identity and settings") {
                    Grid(alignment: .leading, horizontalSpacing: 18, verticalSpacing: 8) {
                        GridRow { Text("Model"); Text(String(format: "%08X", value.identity.modelID)).monospaced() }
                        GridRow { Text("Firmware"); Text(String(format: "%04X", value.identity.firmware)).monospaced() }
                        GridRow { Text("Active preset"); Text("\(Int(value.settings.activeMode) + 1) · \(activeDPI)") }
                        GridRow { Text("Configured DPI"); Text(value.dpi.configured.map { "\($0.cpi.formatted())" }.joined(separator: " · ") + " DPI") }
                        GridRow { Text("Preset DPI"); Text(value.presetDPI.map { "\($0.cpi.formatted())" }.joined(separator: " · ") + " DPI") }
                        GridRow { Text("Slot indices"); Text(value.settings.dpiIndices.map(String.init).joined(separator: ", ")).monospaced() }
                        GridRow { Text("Wired polling"); Text(value.settings.wiredPollingHz.map { "\($0) Hz" }.joined(separator: ", ")) }
                        GridRow { Text("Other-radio fields"); Text(value.settings.radioPollingHz.map { "\($0) Hz" }.joined(separator: ", ")) }
                    }.padding(6)
                }.accessibilityIdentifier("verifiedSettings")
            }

            GroupBox("Controls") {
                VStack {
                    UnsupportedRow(title: "Buttons", reason: "No physically verified A9 read/write semantics")
                    Divider()
                    UnsupportedRow(title: "Lighting", reason: "No physically verified A9 read/write semantics")
                    Divider()
                    UnsupportedRow(title: "Polling rate", reason: "Configured values are read-only; transport selection is unproven")
                    Divider()
                    UnsupportedRow(title: "Firmware", reason: "Firmware operations are intentionally absent")
                }.padding(6)
            }.accessibilityIdentifier("unsupportedControls")
            Spacer()
            Text("Only exact identity-gated 0x21, 0x20, 0x22 and 0x23 read requests are available in this build.")
                .font(.caption).foregroundStyle(.secondary)
        }
        .padding(22)
        .frame(minWidth: 720, minHeight: 590)
    }
}

@main
struct MouseBridgeNativeApp: App {
    var body: some Scene {
        WindowGroup { ContentView() }
            .windowResizability(.contentMinSize)
    }
}

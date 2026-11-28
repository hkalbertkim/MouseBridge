import Foundation

public struct A9NativeSnapshot: Equatable, Sendable {
    public let identity: A9ReadOnly.Identity
    public let settings: A9ReadOnly.Settings
    public let dpi: A9ReadOnly.DPICapabilities
    public let presetDPI: [A9ReadOnly.DPIEntry]

    public init(identity: A9ReadOnly.Identity, settings: A9ReadOnly.Settings, dpi: A9ReadOnly.DPICapabilities, presetDPI: [A9ReadOnly.DPIEntry]) {
        self.identity = identity
        self.settings = settings
        self.dpi = dpi
        self.presetDPI = presetDPI
    }
}

public struct A9NativePresentation: Equatable, Sendable {
    public enum Phase: Equatable, Sendable {
        case disconnected
        case connecting
        case connected(A9NativeSnapshot)
        case failed(String)
    }

    public enum Event: Equatable, Sendable {
        case connectStarted
        case refreshStarted
        case loaded(A9NativeSnapshot)
        case failed(String)
        case disconnected
    }

    public private(set) var phase: Phase = .disconnected

    public init() {}

    public var canConnect: Bool {
        if case .connecting = phase { return false }
        return true
    }

    public var canRefresh: Bool {
        if case .connected = phase { return true }
        return false
    }

    public var snapshot: A9NativeSnapshot? {
        if case let .connected(value) = phase { return value }
        return nil
    }

    public var status: String {
        switch phase {
        case .disconnected: "Not connected"
        case .connecting: "Reading device…"
        case .connected: "Connected — read-only"
        case let .failed(message): "Error: \(message)"
        }
    }

    public mutating func apply(_ event: Event) {
        switch event {
        case .connectStarted, .refreshStarted: phase = .connecting
        case let .loaded(snapshot): phase = .connected(snapshot)
        case let .failed(message): phase = .failed(message)
        case .disconnected: phase = .disconnected
        }
    }
}

public enum A9NativeReaderError: Error, Equatable, CustomStringConvertible {
    case noExactInterface(count: Int)
    case openFailed(String)
    case identityUnavailable
    case identityParse(String)
    case unsupportedIdentity(model: UInt32, firmware: UInt16)
    case settingsUnavailable
    case settingsParse(String)
    case dpiInfoUnavailable
    case dpiInfoParse(String)
    case dpiTableUnavailable
    case dpiTableParse(String)
    case dpiJoin(String)
    case notConnected

    public var description: String {
        switch self {
        case let .noExactInterface(count):
            "Expected exactly one identity-matched A9 interface; found \(count). Check the USB connection."
        case let .openFailed(result): "Could not open the matched HID interface: \(result)."
        case .identityUnavailable: "The read-only identity request failed or timed out. No settings request was sent."
        case let .identityParse(message): "The identity reply was invalid: \(message)"
        case let .unsupportedIdentity(model, firmware):
            String(format: "Unsupported identity model=%08X firmware=%04X. Stopped after identity.", model, firmware)
        case .settingsUnavailable: "The identity-gated settings request failed or timed out."
        case let .settingsParse(message): "The settings reply was invalid: \(message)"
        case .dpiInfoUnavailable: "The identity-gated DPI configuration request failed or timed out."
        case let .dpiInfoParse(message): "The DPI configuration reply was invalid: \(message)"
        case .dpiTableUnavailable: "The identity-gated DPI capability request failed or timed out."
        case let .dpiTableParse(message): "The DPI capability reply was invalid: \(message)"
        case let .dpiJoin(message): "Configured DPI slots did not match the reported capability table: \(message)"
        case .notConnected: "Connect before refreshing."
        }
    }
}

/// Stateful, nonexclusive, read-only adapter. It exposes no arbitrary frame or setter API.
public final class A9NativeReader {
    private var enumerator: HIDEnumerator?
    private var session: HIDDeviceSession?

    public init() {}

    deinit { session?.close() }

    public func connect(timeout: TimeInterval = 1.5) throws -> A9NativeSnapshot {
        disconnect()
        let enumerator = try HIDEnumerator()
        let matches = enumerator.entries().filter { A9ReadOnly.matches($0.info) }
        guard matches.count == 1, let target = matches.first else {
            throw A9NativeReaderError.noExactInterface(count: matches.count)
        }
        let session = HIDDeviceSession(device: target.device, info: target.info)
        let result = session.open()
        guard result == kIOReturnSuccess else {
            throw A9NativeReaderError.openFailed(HIDEnumeratorError.returnText(result))
        }
        self.enumerator = enumerator
        self.session = session
        do { return try read(session: session, timeout: timeout) }
        catch { disconnect(); throw error }
    }

    public func refresh(timeout: TimeInterval = 1.5) throws -> A9NativeSnapshot {
        guard let session else { throw A9NativeReaderError.notConnected }
        do { return try read(session: session, timeout: timeout) }
        catch { disconnect(); throw error }
    }

    public func disconnect() {
        session?.close()
        session = nil
        enumerator = nil
    }

    private func read(session: HIDDeviceSession, timeout: TimeInterval) throws -> A9NativeSnapshot {
        let identityResult = session.exchangeA9ReadOnly(.identity, timeout: timeout)
        guard identityResult.writeReturn == kIOReturnSuccess, let bytes = identityResult.response else {
            throw A9NativeReaderError.identityUnavailable
        }
        let identity: A9ReadOnly.Identity
        do { identity = try A9ReadOnly.parseIdentity(bytes) }
        catch { throw A9NativeReaderError.identityParse(String(describing: error)) }
        guard identity.isVerified else {
            throw A9NativeReaderError.unsupportedIdentity(model: identity.modelID, firmware: identity.firmware)
        }
        let settingsResult = session.exchangeA9ReadOnly(.settings, timeout: timeout)
        guard settingsResult.writeReturn == kIOReturnSuccess, let bytes = settingsResult.response else {
            throw A9NativeReaderError.settingsUnavailable
        }
        let settings: A9ReadOnly.Settings
        do { settings = try A9ReadOnly.parseSettings(bytes) }
        catch { throw A9NativeReaderError.settingsParse(String(describing: error)) }
        let infoResult = session.exchangeA9ReadOnly(.dpiInfo, timeout: timeout)
        guard infoResult.writeReturn == kIOReturnSuccess, let bytes = infoResult.response else {
            throw A9NativeReaderError.dpiInfoUnavailable
        }
        let info: A9ReadOnly.DPIInfo
        do { info = try A9ReadOnly.parseDPIInfo(bytes) }
        catch { throw A9NativeReaderError.dpiInfoParse(String(describing: error)) }
        let tableResult = session.exchangeA9ReadOnly(.dpiTable, timeout: timeout)
        guard tableResult.writeReturn == kIOReturnSuccess, let bytes = tableResult.response else {
            throw A9NativeReaderError.dpiTableUnavailable
        }
        let supported: [A9ReadOnly.DPIEntry]
        do { supported = try A9ReadOnly.parseDPITable(bytes, encoding: info.encoding) }
        catch { throw A9NativeReaderError.dpiTableParse(String(describing: error)) }
        let configured: [A9ReadOnly.DPIEntry]
        do { configured = try A9ReadOnly.resolveConfiguredDPI(info, supported: supported) }
        catch { throw A9NativeReaderError.dpiJoin(String(describing: error)) }
        let presetDPI: [A9ReadOnly.DPIEntry]
        do { presetDPI = try A9ReadOnly.resolvePresetDPI(configured, indices: settings.dpiIndices) }
        catch { throw A9NativeReaderError.dpiJoin(String(describing: error)) }
        return A9NativeSnapshot(
            identity: identity,
            settings: settings,
            dpi: .init(info: info, supported: supported, configured: configured),
            presetDPI: presetDPI
        )
    }
}

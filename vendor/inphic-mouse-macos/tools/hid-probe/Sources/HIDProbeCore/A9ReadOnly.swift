import Foundation

public enum A9ReadOnly {
    public static let vendorID = 0x32C2
    public static let productID = 0x0024
    public static let primaryUsage = HIDUsagePair(page: 0x0C, usage: 1)
    public static let vendorUsage = HIDUsagePair(page: 0xFF0F, usage: 1)
    public static let reportID: UInt32 = 0x0E
    public static let payloadLength = 31
    public static let nativeReportLength = payloadLength + 1
    public static let testedModel: UInt32 = 0x00710107
    public static let testedFirmware: UInt16 = 0xEB02
    public static let reportDescriptor: [UInt8] = [
        0x05,0x0C,0x09,0x01,0xA1,0x01,0x85,0x03,0x19,0x01,0x2A,0xFF,0x03,0x15,0x01,0x26,
        0xFF,0x03,0x95,0x01,0x75,0x10,0x81,0x00,0xC0,0x06,0x0F,0xFF,0x09,0x01,0xA1,0x01,
        0x85,0x0E,0x09,0x02,0x15,0x00,0x26,0xFF,0x00,0x75,0x08,0x95,0x1F,0x81,0x02,0x09,
        0x02,0x15,0x00,0x26,0xFF,0x00,0x75,0x08,0x95,0x1F,0x91,0x02,0xC0,
    ]

    public enum Request: UInt8, CaseIterable, Sendable {
        case settings = 0x20
        case identity = 0x21
        case dpiInfo = 0x22
        case dpiTable = 0x23
    }

    public struct Identity: Equatable, Sendable {
        public let modelID: UInt32
        public let firmware: UInt16
        public var isVerified: Bool {
            modelID == A9ReadOnly.testedModel && firmware == A9ReadOnly.testedFirmware
        }
    }

    public struct Settings: Equatable, Sendable {
        public let activeMode: UInt8
        public let dpiIndices: [UInt8]
        public let wiredPollingIndices: [UInt8]
        public let radioPollingIndices: [UInt8]
        public let wiredPollingHz: [Int]
        public let radioPollingHz: [Int]
        public let raw: [UInt8]
    }

    public struct DPIInfo: Equatable, Sendable {
        public let headerValue: UInt8
        public let configuredCodes: [UInt8]
        public let encoding: UInt8
        public let raw: [UInt8]
    }

    public struct DPIEntry: Equatable, Sendable {
        public let level: Int
        public let cpi: Int
        public let value: UInt8
    }

    public struct DPICapabilities: Equatable, Sendable {
        public let info: DPIInfo
        public let supported: [DPIEntry]
        public let configured: [DPIEntry]

        public init(info: DPIInfo, supported: [DPIEntry], configured: [DPIEntry]) {
            self.info = info
            self.supported = supported
            self.configured = configured
        }
    }

    public enum ParseError: Error, Equatable, CustomStringConvertible {
        case unexpectedReply(expected: UInt8, count: Int, command: UInt8?)

        public var description: String {
            switch self {
            case let .unexpectedReply(expected, count, command):
                let actual = command.map { String(format: "0x%02X", $0) } ?? "none"
                return "unexpected A9 reply: expected 31 bytes beginning 0x\(String(format: "%02X", expected)); got count=\(count), command=\(actual)"
            }
        }
    }

    public static func request(_ command: Request) -> [UInt8] {
        var bytes = [UInt8](repeating: 0, count: payloadLength)
        bytes[0] = command.rawValue
        return bytes
    }

    public static func parseIdentity(_ bytes: [UInt8]) throws -> Identity {
        try require(bytes, command: 0x21)
        let model = bytes[13...16].reduce(UInt32(0)) { ($0 << 8) | UInt32($1) }
        let firmware = bytes[17...18].reduce(UInt16(0)) { ($0 << 8) | UInt16($1) }
        return Identity(modelID: model, firmware: firmware)
    }

    public static func parseSettings(_ bytes: [UInt8]) throws -> Settings {
        try require(bytes, command: 0x20)
        let encoded = Array(bytes[3...6])
        let wired = encoded.map { ($0 >> 6) & 3 }
        let radio = encoded.map { ($0 >> 4) & 3 }
        let rates = [125, 250, 500, 1000]
        return Settings(
            activeMode: bytes[1] & 3,
            dpiIndices: bytes[3...6].map { $0 & 7 },
            wiredPollingIndices: wired,
            radioPollingIndices: radio,
            wiredPollingHz: wired.map { rates[Int($0)] },
            radioPollingHz: radio.map { rates[Int($0)] },
            raw: bytes
        )
    }

    public static func parseDPIInfo(_ bytes: [UInt8]) throws -> DPIInfo {
        try require(bytes, command: 0x22)
        let encoding = bytes[10]
        guard encoding == 1 || encoding == 2 else {
            throw ParseError.unexpectedReply(expected: 0x22, count: bytes.count, command: bytes.first)
        }
        return DPIInfo(headerValue: bytes[1], configuredCodes: Array(bytes[2...9]), encoding: encoding, raw: bytes)
    }

    public static func parseDPITable(_ bytes: [UInt8], encoding: UInt8) throws -> [DPIEntry] {
        try require(bytes, command: 0x23)
        guard encoding == 1 || encoding == 2 else {
            throw ParseError.unexpectedReply(expected: 0x23, count: bytes.count, command: bytes.first)
        }
        var entries: [DPIEntry] = []
        if encoding == 1 {
            for index in 0..<10 {
                let offset = 1 + index * 3
                let cpi = Int(bytes[offset]) | (Int(bytes[offset + 1]) << 8)
                if cpi == 0 { break }
                entries.append(DPIEntry(level: index + 1, cpi: cpi, value: bytes[offset + 2]))
            }
        } else if encoding == 2 {
            let step = Int(bytes[1]) | (Int(bytes[2]) << 8)
            let count = Int(bytes[3]) | (Int(bytes[4]) << 8)
            let base = Int(bytes[5]) | (Int(bytes[6]) << 8)
            guard count <= 255 else {
                throw ParseError.unexpectedReply(expected: 0x23, count: bytes.count, command: bytes.first)
            }
            for index in 0..<count {
                entries.append(DPIEntry(
                    level: index + 1,
                    cpi: base + index * step,
                    value: bytes[7] &+ UInt8(truncatingIfNeeded: index) &* bytes[8]
                ))
            }
        }
        guard !entries.isEmpty else {
            throw ParseError.unexpectedReply(expected: 0x23, count: bytes.count, command: bytes.first)
        }
        return entries
    }

    public static func resolveConfiguredDPI(_ info: DPIInfo, supported: [DPIEntry]) throws -> [DPIEntry] {
        var byValue: [UInt8: DPIEntry] = [:]
        for entry in supported {
            guard byValue.updateValue(entry, forKey: entry.value) == nil else {
                throw ParseError.unexpectedReply(expected: 0x23, count: supported.count, command: nil)
            }
        }
        var configured: [DPIEntry] = []
        for code in info.configuredCodes {
            if code == 0xFF { break }
            guard let entry = byValue[code] else {
                throw ParseError.unexpectedReply(expected: 0x23, count: supported.count, command: code)
            }
            configured.append(entry)
        }
        guard !configured.isEmpty else {
            throw ParseError.unexpectedReply(expected: 0x22, count: info.configuredCodes.count, command: nil)
        }
        return configured
    }

    public static func resolvePresetDPI(_ configured: [DPIEntry], indices: [UInt8]) throws -> [DPIEntry] {
        try indices.map { index in
            guard index > 0, Int(index) <= configured.count else {
                throw ParseError.unexpectedReply(expected: 0x20, count: indices.count, command: index)
            }
            return configured[Int(index) - 1]
        }
    }

    public static func matches(_ info: HIDDeviceInfo) -> Bool {
        info.vendorID == vendorID && info.productID == productID &&
            HIDUsagePair(page: info.usagePage, usage: info.usage) == primaryUsage &&
            Set(info.usagePairs) == Set([primaryUsage, vendorUsage]) &&
            info.reportDescriptor == reportDescriptor &&
            info.maxInputReportSize == nativeReportLength &&
            info.maxOutputReportSize == nativeReportLength
    }

    private static func require(_ bytes: [UInt8], command: UInt8) throws {
        guard bytes.count == payloadLength, bytes.first == command else {
            throw ParseError.unexpectedReply(expected: command, count: bytes.count, command: bytes.first)
        }
    }
}

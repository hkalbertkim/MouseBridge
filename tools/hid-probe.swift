import Foundation
import IOKit.hid

let manager = IOHIDManagerCreate(kCFAllocatorDefault, 0)
IOHIDManagerSetDeviceMatching(manager, ["VendorID": 0x32c2, "ProductID": 0x24] as CFDictionary)
let devices = IOHIDManagerCopyDevices(manager) as? Set<IOHIDDevice> ?? []
print("Matched: \(devices.count)")
for device in devices {
    for key in ["Product", "PrimaryUsagePage", "PrimaryUsage", "MaxInputReportSize", "MaxOutputReportSize", "MaxFeatureReportSize", "ReportDescriptor"] {
        guard let value = IOHIDDeviceGetProperty(device, key as CFString) else { continue }
        if let data = value as? Data {
            print(key, data.map { String(format: "%02x", $0) }.joined())
        } else { print(key, value) }
    }
    let result = IOHIDDeviceOpen(device, 0)
    print("Nonexclusive open:", String(format: "0x%08x", UInt32(bitPattern: result)))
    if result == 0 { IOHIDDeviceClose(device, 0) }
}

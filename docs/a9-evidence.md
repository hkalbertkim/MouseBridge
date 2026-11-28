# A9 protocol verification

## Supported scope

The physically tested device is INPHIC A9 Explorer V2 over USB (VID/PID 32c2:0024, model 00710107, firmware eb02), with Chrome on macOS.

- Six configured DPI slots: 800, 1600, 2400, 3200, 4800 and 12800. Only inactive presets can be edited.
- Configured wired polling for inactive preset 3: 125, 250, 500 and 1000 Hz. Real-device change/readback/restoration tests verified these settings and full baseline restoration.
- The combined Save & Finish flow is covered by mock-device tests for success, partial failure, disconnection and final readback failure. A real-device read-only check matched the completion screen.
- No measured report frequency, power-cycle persistence, radio write, active preset write, button or lighting control, firmware operation, or other-device hardware support is claimed.

The production protocol checks device identity and baseline bytes before each bounded change. It reads the result from the device and stops on an uncertain outcome. See the TypeScript source and regression tests under `web/`.

The isolated QA entry under `qa/a9-polling/` is a developer test tool, not part of the website artifact. The original research and operational logs are not distributed. The official vendor driver is not included.

## Provenance

The MIT-licensed InphicMouse for macOS source is preserved under `vendor/inphic-mouse-macos` with its original notice. IN9 codecs are offline-only; they are not supported hardware paths in MouseBridge v0.1.


## 2.4GHz receiver evidence (2026-11-28)

The receiver presents USB VID/PID `32c2:0027`, vendor usage `ff0f:1`, report ID `0e`, 15-byte output and 31-byte input payloads. Exact receiver model `01660004`, firmware `0902`, paired A9 model `00710107`, mouse firmware `eb02`. Separate receiver initialization reads precede RF mouse identity, settings and capabilities. The RF settings/DPI response layouts normalize to the wired parsers after command validation.

The physically verified local Chrome read returned the same four DPI presets as the prior USB read: 3200, 12800, 1600, 1600. Both polling banks were configured to 1000 Hz. One initial RF identity query timed out; a separate fresh read-only attempt succeeded.

With only the receiver connected, an owner-triggered isolated Chrome test changed inactive preset 3 from 1600 to 2400 DPI, then restored 1600. Exact settings bytes and capability table matched the expected target and restore, including a fresh session. A second owner-triggered test independently changed the inactive preset 3 radio bank to 500, 250 and 125 Hz, restoring 1000 Hz after each. Only byte offset 5 bits 4–5 changed. All six write/restore operations and final fresh-session settings/capabilities matched. No wired-bank, unrelated DPI, pairing, lighting, button or firmware changes were requested.

These results establish configured settings and readback, not measured wireless polling frequency or Bluetooth persistence. Direct Bluetooth discovery exposed no vendor configuration service to the application. The receiver production scope is limited to these verified operations; other inactive DPI presets remain read-only over the receiver.

## Connection recovery and Bluetooth investigation

The receiver may respond to its USB identity while the paired mouse fails to answer the RF identity query. A direct macOS read-only probe reproduced this failure independently of Chrome. MouseBridge can reopen a timed-out read session up to three attempts, repeating all identity and baseline checks. It may recover a pre-write read timeout, but does not replay a configuration command after transmission. Identity/descriptor mismatches and transport errors do not trigger recovery. Persistent RF failure remains visible; the mouse must be awake and in 2.4G mode.

The A9 Bluetooth LE HID device was observed as `32c2:0026` with no vendor configuration collection. CoreBluetooth discovery exposed Device Information (`180A`, PnP ID) and Battery (`180F`), but no writable vendor configuration characteristic was identified. The manufacturer [driver instructions](https://www.inphic.com/pages/drivers-manuals) specify wired or 2.4G use. Chrome's [WebHID security model](https://developer.chrome.com/docs/capabilities/hid#security_and_privacy) protects ordinary mouse/keyboard reports, and the [Web Bluetooth GATT blocklist](https://github.com/WebBluetoothCG/registries/blob/master/gatt_blocklist.txt) excludes the HID service. MouseBridge does not bypass those protections.

The experimental `qa/a9-bluetooth/` diagnostic uses an explicit device chooser and only standard Device Information/Battery reads. It is not included in the shipped web artifact; its browser path still requires physical verification. Direct Bluetooth configuration and the persistence of USB/receiver DPI settings in Bluetooth mode are not established.

## Experimental active preset selection

Static analysis of the ignored vendor executable identifies a separate receiver active-preset operation: the DongleMouseDevice SetMode caller passes the zero-based mode in the low two bits of the first selector with bit 5 set, and zero as the secondary selector, to the established mouse-device-info command. This is independent of the saved DPI and polling selectors. Local QA sends exactly one 15-byte receiver request after the complete identity, peer, capability and settings checks; it requires a matching independent readback in which only the active-mode bits change. The uncertain outcome path never repeats the write.

The local QA UI is enabled only by a local preview HTML marker on the literal 127.0.0.1 hostname, absent from the ordinary web build. It has a separate active preset selector, explicit Activate preset button, and prevents activation during staged edits. All four choices are covered by mocks, not yet by physical verification. The public web build continues to use the physical switching instruction. No Bluetooth or wired active-preset setter is claimed. The next physical test should use the owner-selected preset 4 and confirm that saved DPI/polling values remain unchanged before continuing the Bluetooth comparison.

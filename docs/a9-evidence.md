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

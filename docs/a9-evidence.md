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

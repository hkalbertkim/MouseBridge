# Changelog

## Next release — 2.4GHz receiver support

- Detect the supported USB cable and 2.4GHz receiver automatically.
- Read all four presets over the receiver and display its wireless polling bank.
- Edit inactive preset 3 at 1,600 or 2,400 DPI, and at 125, 250, 500 or 1,000 Hz. Other receiver DPI writes remain disabled.
- Preserve USB support and the single Save & Finish workflow. Uncertain writes stop without retrying or automatic restoration.
- Save a local reference backup before each settings transaction; block changes when the backup cannot be saved or a preset index is invalid.
- Retire experimental active-preset switching after a physical readback mismatch.
- Bluetooth configuration remains unsupported.

The bounded receiver writes and restoration passed on physical hardware in isolated Chrome QA. The integrated interface is undergoing release verification.

## v0.1.0 — Initial web release

**Your mouse. Your browser. No drivers.**

MouseBridge makes the supported mouse settings available directly in Chrome on macOS. Connect by USB, choose a preset, adjust the values, and select **Save & Finish**.

### Included

- Browser-only interface with local device access and no account or telemetry.
- Four saved preset summaries, with the active preset clearly marked.
- Six device-reported sensitivity choices: 800, 1,600, 2,400, 3,200, 4,800 and 12,800 DPI.
- Wired polling choices of 125, 250, 500 and 1,000 Hz.
- Short explanations of the trade-offs and suggested starting values.
- One Save & Finish action with readback verification, a completion screen, and explicit partial-failure reporting.

### Supported hardware

INPHIC A9, wired USB, model `00710107`, firmware `eb02`. Chrome on macOS is the physically tested environment. Only inactive DPI presets and wired polling on inactive preset 3 can be edited. The displayed values are configured settings, not measured report timing.

Button mapping, lighting, radio settings, firmware changes, other devices and native application distribution are not included.

### Verification

Physical tests verified the bounded DPI and polling operations and restoration. The combined Save & Finish flow has automated mock-device coverage, including partial failure and final-read failure; the latest real-device readback also matched the completion screen. The Web build includes both MIT notices and raster artwork.

[Open MouseBridge](https://hkalbertkim.github.io/MouseBridge/) · [Request another mouse](README.md#request-another-mouse)

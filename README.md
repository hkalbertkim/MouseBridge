# MouseBridge

![MouseBridge. A wired mouse connects to a Mac through a cable shaped like a bridge.](web/assets/banner.webp)

**MouseBridge is browser-only: there is nothing to install and no account to create.** Connect a supported mouse by USB, open the Web app in a compatible browser, and grant access when prompted. Device traffic stays between the browser and the mouse; MouseBridge has no telemetry.

MouseBridge solves a narrow problem: inspect and, only where physically proven, configure supported mouse settings without a proprietary vendor driver. Chrome on macOS is the only physically tested browser/platform combination. Chromium browsers with WebHID may work over HTTPS or loopback, but they are not release-tested; Safari and Firefox do not expose the required WebHID interface. Mobile browsers and non-macOS platforms are unsupported.

**v0.1.0 — Web Only.** Adjust sensitivity and wired polling on the supported INPHIC A9. No download, driver, or account is needed.

**[Open MouseBridge](https://hkalbertkim.github.io/MouseBridge/)**

[Release notes](CHANGELOG.md) · [Supported settings](#support-matrix)

## Contents

- [Getting started](#getting-started) — connect your mouse in Chrome.
- [Support matrix](#support-matrix) — exactly what works and what does not.
- [Request another mouse](#request-another-mouse) — tell us what you need.
- [Local development](#local-development) — build and test locally.
- [Release build](#release-build) — build and verify the static site.
- [MIT provenance](#mit-provenance) — upstream source and notices.
- [Protocol evidence](docs/a9-evidence.md) — reproducible hardware observations.

<br />

## Getting started

1. Open MouseBridge in Chrome on macOS.
2. Connect the supported A9 by USB and close any vendor mouse utility.
3. Select **Connect mouse**. Choose the mouse in Chrome’s device list and confirm. It may appear as **USB Gaming Mouse**.
4. In **Performance**, choose an inactive preset and select a DPI. You can also select a wired polling rate for inactive preset 3. Your selections are not written yet.
5. Review the changes and select **Save & Finish**. MouseBridge writes and verifies each change and performs a final read. Close the browser tab when **You’re all set!** appears. If any change cannot be confirmed, refresh and review the actual settings before trying again.

Buttons and lighting are not supported in v0.1.

### Choosing your settings

The four presets are saved profiles on the mouse, not four fixed sensitivity values. The app shows which one is active and which values are saved. Lower DPI makes the cursor easier to control for fine work; higher DPI moves it farther with less hand movement. Try 1,600 DPI as a starting point and adjust to your preference. Lower polling rates send fewer updates; higher rates can improve response and smoothness but may increase processor work. Try 500 Hz as a starting point. See [Logitech’s polling rate guide](https://www.logi.com/en-gb/discover/a/polling-rate-on-a-mouse) for background. The displayed rates are configured values, not measured timing.

<br />

## Support matrix

| Device / feature | Supported | Evidence or limitation |
| --- | --- | --- |
| INPHIC A9 Explorer V2 `32c2:0024`, model `00710107`, firmware `eb02`: identity/settings reads | Web only | Physically verified in Chrome on macOS; exact interface identity required |
| A9 inactive-mode DPI slot selection | Web only | Six-slot physical change/readback/restoration passed; strict identity and byte-level gates |
| A9 buttons or lighting | No | Controls are disabled; no physically verified A9 read/write semantics |
| A9 wired inactive preset 3 polling configuration | Web only; 125/250/500/1000 Hz configured values | Exact `eb02` physical `1000 → 125/250/500 → 1000` target/readback/restore and fresh-session baseline proof; active preset and radio writes are excluded |
| A9 firmware operations | No | Intentionally absent |
| Other A9 models/firmware | No | Browser stops after identity; no settings traffic or controls follow |
| IN9 buttons, lighting, DPI, device settings, macros, key codes, and framing | Offline codecs only | Ported from vendored MIT sources with deterministic fixtures; no independent hardware claim and no A9 routing |

For the exact A9 model `00710107` on firmware `eb02`, the browser resolves six configured DPI levels: 800, 1600, 2400, 3200, 4800, and 12800. DPI and polling edits are limited to inactive presets: the active preset cannot be changed. Every edit re-reads identity and the complete settings baseline, bounds the target to physically proven values, and checks readback. Unknown or changed identity fails closed. Buttons, lighting, firmware operations, radio settings, active-mode writes, other A9 identities, and all IN9 hardware access are unavailable.

Polling values are configured protocol fields, not measured report timing. On exact A9 firmware `eb02`, Performance can change only wired preset 3 (zero-based 2), only while inactive, and only among the physically proven configured values 125, 250, 500 and 1000 Hz. Each action requires unchanged fresh identity and all 31 baseline bytes, derives both complete banks from that baseline, sends one target, and requires exact identity-gated readback. Uncertain outcomes stop without retry. Radio, other presets, and active-mode writes remain unavailable.

<br />

## Request another mouse

**Can't configure your mouse on a Mac?**

Send the brand, exact model and settings you want to change to [hkalbert71@gmail.com](mailto:hkalbert71@gmail.com?subject=MouseBridge%20-%20Mouse%20support%20request). I'll look into adding support to MouseBridge. New models need hardware verification before they can be supported.

<br />

## Local development

```sh
cd web
npm ci
npm test
python3 -m http.server 18765 --bind 127.0.0.1 --directory dist
```

Open the loopback page in Chrome and grant access to the configuration interface. Chrome/macOS is the only physically tested browser/platform combination; other Chromium/WebHID combinations are untested. Do not run the vendor utility concurrently.

Native Swift sources and the `hid-probe` CLI remain in the repository only as internal protocol-regression fixtures. They are not a distributed product, fallback, onboarding path, release artifact, or supported user interface.

<br />

## Release build

```sh
scripts/build-private-web-release.sh
python3 -m http.server 18765 --bind 127.0.0.1 --directory artifacts/web-private/site
```

Run the release builder from a clean committed checkout. It produces a static artifact with source-commit and SHA-256 records. It does not deploy or change repository visibility. See the [manual Pages gate plan](docs/release-plan.md).

The build is local and reproducible. Publication requires review of the exact source, license notices, and Git history as described in the release plan.

<br />

## MIT provenance

[InphicMouse for macOS](https://github.com/Uwith/inphic-mouse-macos) is preserved under `vendor/inphic-mouse-macos` at commit `4f04c12fccdfdb120eab6d549277e82c428b0d41`, including its MIT license. Offline IN9 TypeScript codecs are ports of those vendored Swift codecs and remain strictly separate from A9 hardware paths. Notices are retained in `web/LICENSE-UPSTREAM.txt` and the built static site.

The official Windows driver is not included or redistributed.

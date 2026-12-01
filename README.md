# MouseBridge

![MouseBridge. A wired mouse connects to a Mac through a cable shaped like a bridge.](web/assets/banner.webp)

**MouseBridge is browser-only: there is nothing to install and no account to create.** Connect a supported mouse by USB cable or its 2.4GHz USB receiver, open the Web app in a compatible browser, and grant access when prompted. Device traffic stays between the browser and the mouse; MouseBridge has no telemetry.

MouseBridge solves a narrow problem: inspect and, only where physically proven, configure supported mouse settings without a proprietary vendor driver. Chrome on macOS is the only physically tested browser/platform combination. Chromium browsers with WebHID may work over HTTPS or loopback, but they are not release-tested; Safari and Firefox do not expose the required WebHID interface. Mobile browsers and non-macOS platforms are unsupported.

**Web Only.** Adjust sensitivity and polling on the supported INPHIC A9 via USB cable or its 2.4GHz receiver. No download, driver, or account is needed. Bluetooth configuration is not supported.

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
2. Connect the A9 by USB cable or its 2.4GHz receiver. Use only one connection for setup, wake the mouse, and close any vendor mouse utility.
3. Select **Connect mouse**. Choose the mouse in Chrome’s device list and confirm. It may appear as **USB Gaming Mouse** or **2.4G Wireless Receiver**.
4. In **Performance**, choose a supported DPI and polling rate. USB supports inactive DPI presets; the receiver supports the verified 1,600/2,400 DPI pair on inactive preset 3. Polling is editable on inactive preset 3 in either connection. Your selections are not written yet.
5. Review the changes and select **Save & Finish**. MouseBridge first saves a local reference backup, then writes and verifies each change and performs a final read. Close the browser tab when **You’re all set!** appears. If any change cannot be confirmed, refresh and review the actual settings before trying again.

Buttons and lighting are not supported in v0.1.

### Choosing your settings

The four presets are saved profiles on the mouse, not four fixed sensitivity values. The app shows which one is active and which values are saved. Lower DPI makes the cursor easier to control for fine work; higher DPI moves it farther with less hand movement. Try 1,600 DPI as a starting point and adjust to your preference. Lower polling rates send fewer updates; higher rates can improve response and smoothness but may increase processor work. Try 500 Hz as a starting point. See [Logitech’s polling rate guide](https://www.logi.com/en-gb/discover/a/polling-rate-on-a-mouse) for background. The displayed rates are configured values, not measured timing.

<br />

## Support matrix

INPHIC A9 Explorer V2, device-reported model `00710107`, firmware `eb02`. Tested in Chrome on macOS.

| Feature | USB cable | 2.4GHz receiver | Bluetooth |
| --- | --- | --- | --- |
| Read four saved presets | Yes | Yes | No |
| DPI editing | Inactive presets, all six reported slots | Inactive preset 3: 1,600 ↔ 2,400 DPI | No |
| Polling rate editing | Inactive preset 3 | Inactive preset 3 | No |
| Configured polling choices | 125 / 250 / 500 / 1000 Hz | 125 / 250 / 500 / 1000 Hz | No |
| Buttons, lighting, firmware | No | No | No |

The USB interface is `32c2:0024`. The receiver is `32c2:0027`, model `01660004`, firmware `0902`. Other models and firmware are unsupported. IN9 codecs are offline regression fixtures only.

All four DPI presets are readable. Six device-reported slots are 800, 1600, 2400, 3200, 4800 and 12800 DPI. For the receiver, use the USB cable for DPI changes outside the physically tested preset 3 transition. Switch presets on the mouse, then refresh if the preset to edit is active.

Each edit verifies the identity and complete saved settings, applies a bounded change and verifies readback. The receiver preserves the wired polling bank when editing its wireless bank. An uncertain write stops without retrying or automatically restoring the previous values. Invalid saved DPI indices block all settings changes. The last pre-change backup stays in this browser, contains only settings values, and is never automatically applied. The backup is for reference, not a unique device identity or an automatic repair. If you see **Recovery needed**, connect by USB, keep the existing backup, and request support. Active-preset switching through software is disabled. The displayed polling rates are configured values, not measured report frequency. Bluetooth direct configuration and USB-to-Bluetooth DPI persistence have not been established.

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

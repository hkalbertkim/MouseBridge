#!/bin/sh
set -eu
repo=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
package="$repo/vendor/inphic-mouse-macos/tools/hid-probe"
output="$repo/artifacts/native"
if [ "$#" -ne 0 ]; then echo "Output is fixed to artifacts/native." >&2; exit 2; fi
mkdir -p "$repo/artifacts"
if [ -L "$repo/artifacts" ] || [ -L "$output" ]; then echo "Refusing symlink output." >&2; exit 2; fi
scratch="${TMPDIR:-/tmp}/mousebridge-native-release"
module_cache="${TMPDIR:-/tmp}/mousebridge-native-modules"
rm -rf "$scratch" "$output/MouseBridge Native.app"
mkdir -p "$output/MouseBridge Native.app/Contents/MacOS" "$output/MouseBridge Native.app/Contents/Resources" "$module_cache"
CLANG_MODULE_CACHE_PATH="$module_cache" SWIFTPM_MODULECACHE_OVERRIDE="$module_cache" \
  swift build --package-path "$package" --scratch-path "$scratch" -c release --product mousebridge-native
cp "$scratch/release/mousebridge-native" "$output/MouseBridge Native.app/Contents/MacOS/MouseBridgeNative"
cp "$repo/resources/native-Info.plist" "$output/MouseBridge Native.app/Contents/Info.plist"
cp "$repo/LICENSE" "$output/MouseBridge Native.app/Contents/Resources/MouseBridge-LICENSE.txt"
cp "$repo/vendor/inphic-mouse-macos/LICENSE" "$output/MouseBridge Native.app/Contents/Resources/InphicMouse-LICENSE.txt"
printf '%s\n' "Built unsigned local QA app: $output/MouseBridge Native.app"

#!/bin/sh
set -eu
cd -- "$(dirname -- "$0")"
output=$(mktemp -d ./dist-build.XXXXXX)
trap 'rm -rf "$output"' EXIT
tsc --outDir "$output"
cp index.html style.css LICENSE-UPSTREAM.txt "$output/"
cp ../LICENSE "$output/LICENSE.txt"
mkdir "$output/assets"
for asset in icon.png wordmark.webp hero.webp device.webp banner.webp; do
  cp "assets/$asset" "$output/assets/$asset"
done
rm -rf ./dist
mv "$output" ./dist

#!/bin/sh
set -eu
repo=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
output="$repo/artifacts/web-private"
if [ "$#" -ne 0 ]; then echo "Output is fixed to artifacts/web-private." >&2; exit 2; fi
if [ -n "$(git -C "$repo" status --porcelain --untracked-files=normal)" ]; then
  echo "Commit source changes before building a release artifact." >&2; exit 2
fi
cd "$repo/web"
npm run build
mkdir -p "$repo/artifacts"
if [ -L "$repo/artifacts" ] || [ -L "$output" ]; then echo "Refusing symlink output." >&2; exit 2; fi
rm -rf "$output"
mkdir -p "$output/site"
cp -R dist/. "$output/site/"
(cd "$output/site" && find . -type f -print | LC_ALL=C sort | xargs shasum -a 256) > "$output/SHA256SUMS"
git -C "$repo" rev-parse HEAD > "$output/SOURCE_COMMIT"
printf '%s\n' "Built private static artifact: $output"

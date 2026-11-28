# Web release checklist

1. Run `npm ci && npm test` from `web/`. Confirm the three CI jobs pass on the exact commit.
2. Build from a clean committed checkout using `scripts/build-private-web-release.sh`.
3. Verify SOURCE_COMMIT, SHA256SUMS, the project and upstream MIT notices, and the site file allowlist.
4. Confirm supported hardware and feature boundaries; never claim untested hardware or measured polling frequency.
5. After maintainer approval, dispatch Manual GitHub Pages release with RELEASE on the verified commit. Only the static site artifact is uploaded.
6. Confirm the HTTPS page, asset hashes, and release tag. Hardware access on a new origin requires a normal WebHID permission grant.

Native code is preserved for developer regression only; no native app is distributed.

# MCP Session Sync

A lightweight, cross-browser (Firefox + Chrome) Manifest V3 WebExtension for syncing signed-in retail browser sessions (Walmart, Amazon, Costco, Target) to your self-hosted MCP servers.

## Features

- **1-click refresh:** Auto-detects the active retail site tab and uploads the session (including `HttpOnly` cookies) directly to your MCP server's `POST /session` endpoint.
- **Multi-user support:** Configure one or more account names per service (e.g., `jason, spouse`) and switch accounts right in the popup.
- **Fast onboarding:** Export/Import setup JSON in Settings to copy configuration to another browser or family member's laptop in seconds.
- **Firefox & Chrome MV3:** Single codebase producing `dist/firefox/` and `dist/chrome/`.

## Build & Test

```sh
npm install
npm test
npm run build      # outputs dist/chrome and dist/firefox
npm run zip        # also packages dist/mcp-session-sync-{chrome,firefox}-v*.zip
```

## Installing

### Firefox
- **Temporary (quick test):** Open `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on** → select `dist/firefox/manifest.json`.
- **Permanent (standard Firefox):** Run `npm run zip`, upload `dist/mcp-session-sync-firefox-v*.zip` to [Mozilla AMO](https://addons.mozilla.org/developers/addon/submit/distribution) choosing **"On your own" (unlisted)** — Mozilla auto-signs a private `.xpi` in ~2 minutes that installs permanently in standard Firefox.

### Chrome
1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select `dist/chrome`.

## Automated Releases & Firefox Auto-Signing

`.github/workflows/release.yml` runs tests and builds both Chrome and Firefox `.zip` packages on every push to `main` (uploaded as workflow artifacts) and publishes them to a **GitHub Release** on every `vX.Y.Z` tag:

```sh
git tag -a v0.1.0 -m "v0.1.0"
git push origin v0.1.0
```

### Automatic Unlisted Firefox Signing (Mozilla AMO)

To automatically submit and sign each tagged release on Mozilla Add-ons Developer Hub (unlisted) and attach the signed `.xpi` directly to the GitHub Release:

1. Generate API credentials at https://addons.mozilla.org/en-US/developers/addon/api/key/.
2. Add two GitHub repository secrets in `jasonwaters/mcp-session-sync`:
   - `AMO_JWT_ISSUER` (JWT issuer)
   - `AMO_JWT_SECRET` (JWT secret)
3. On the next `vX.Y.Z` tag push, the workflow runs `web-ext sign --channel=unlisted` and attaches the signed `.xpi` alongside the `.zip` files on the GitHub Release.

# MCP Session Sync

A lightweight, cross-browser (Firefox + Chrome) Manifest V3 WebExtension for syncing signed-in retail browser sessions (Walmart, Amazon, Costco, Target) to your self-hosted MCP servers.

## Features

- **1-click refresh:** Auto-detects the active retail orders page and uploads the session (including `HttpOnly` cookies) directly to your MCP server's `POST /session` endpoint, with server-side verification.
- **Multi-account auto-discovery:** Queries `GET /session/status` to discover configured accounts on your MCP server and lets you pick which account to sync right in the popup.
- **Fast onboarding:** Export/Import setup JSON in Settings to copy configuration to another browser or family member's laptop in seconds.
- **Firefox & Chrome MV3:** Single codebase producing `dist/firefox/` and `dist/chrome/`.

## Supported MCP Servers

| Retail Site | MCP Server                                                                        | Description                                                                                                                                                                            |
| ----------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Amazon**  | [`alexdlaird/amazon-orders-mcp`](https://github.com/alexdlaird/amazon-orders-mcp) | Amazon order history, line items, and transactions _(use the included [session-sync wrapper](wrappers/amazon-orders-mcp/README.md) image for `POST /session` & `GET /session/status`)_ |
| **Walmart** | [`jasonwaters/walmart-mcp`](https://github.com/jasonwaters/walmart-mcp)           | Walmart.com order history MCP server and CLI                                                                                                                                           |
| **Costco**  | [`jasonwaters/costco-mcp`](https://github.com/jasonwaters/costco-mcp)             | Costco warehouse receipts and online orders MCP server                                                                                                                                 |
| **Target**  | [`jasonwaters/target-go`](https://github.com/jasonwaters/target-go)               | Target.com order history Go library, CLI, and MCP server                                                                                                                               |

## Using with `amazon-orders-mcp`

Upstream [`alexdlaird/amazon-orders-mcp`](https://github.com/alexdlaird/amazon-orders-mcp) intentionally does not accept Amazon cookies over HTTP. To enable 1-click syncing from this extension without maintaining a fork, run the drop-in wrapper image built directly on top of the official upstream image (using only upstream's public Python hooks):

```yaml
services:
  amazon-orders-mcp:
    image: ghcr.io/jasonwaters/amazon-orders-mcp-session-sync:latest
    command:
      - --transport
      - streamable-http
      - --host
      - 0.0.0.0
      - --public-url
      - https://amazon-mcp.example.com
      - --token-file
      - /run/secrets/amazon-orders-mcp-token
    volumes:
      - ./config:/home/app/.config/amazonorders
      - ./secrets/server-secret:/run/secrets/amazon-orders-mcp-token:ro
```

Then in **MCP Session Sync → Settings → Amazon**:

1. Set **Server URL** to your MCP server's base URL (e.g. `https://amazon-mcp.example.com`).
2. Set **Upload Secret** to the same owner secret passed via `--token-file` or `AMAZON_ORDERS_MCP_TOKEN` (OAuth tokens issued to AI clients cannot call `/session`).
3. Open **Amazon Orders** while signed in and click **Sync Amazon**.

See [`wrappers/amazon-orders-mcp/README.md`](wrappers/amazon-orders-mcp/README.md) for details.

## Screenshots

### One-click session sync (with server-side verification)

![Syncing an Amazon session from the orders page with verified confirmation](docs/screenshots/amazon-synced.png)

![Syncing a Walmart session from the purchase history page](docs/screenshots/walmart-sync.png)

### Supported sites & settings

|                                            Supported Sites                                             |                                               Settings                                                |
| :----------------------------------------------------------------------------------------------------: | :---------------------------------------------------------------------------------------------------: |
| ![Supported sites popup showing Walmart, Amazon, Costco, and Target](docs/screenshots/popup-sites.png) | ![Settings page with MCP Server URL, server secret, and Export/Import](docs/screenshots/settings.png) |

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

`.github/workflows/release.yml` automatically runs whenever a commit pushed to `main` modifies extension files (`src/**`, `scripts/**`, `index.html`, `package*.json`, `vite.config.ts`, `tsconfig.json`):

1. Runs `npm run typecheck`, `npm test`, and `npm run lint:firefox`.
2. Computes the next SemVer version (`scripts/next-version.mjs`) from Conventional Commits since the latest `vX.Y.Z` tag (`BREAKING CHANGE` / `!:` → major, `feat:` → minor, anything else → patch).
3. Builds Chrome & Firefox `.zip` packages, signs the Firefox `.xpi` via Mozilla AMO, pushes the new `vX.Y.Z` tag, publishes a GitHub Release, and updates `updates.json` on `main` (with `[skip ci]`) so installed Firefox extensions auto-update.

Commits that only touch docs (`README.md`, `docs/**`) or `wrappers/**` do not trigger an extension release. You can also trigger a manual bump via **Actions → Build & Release Extensions → Run workflow** or push an explicit `vX.Y.Z` tag.

### Automatic Unlisted Firefox Signing (Mozilla AMO)

To automatically submit and sign each tagged release on Mozilla Add-ons Developer Hub (unlisted) and attach the signed `.xpi` directly to the GitHub Release:

1. Generate API credentials at https://addons.mozilla.org/en-US/developers/addon/api/key/.
2. Add two GitHub repository secrets in `jasonwaters/mcp-session-sync`:
   - `AMO_JWT_ISSUER` (JWT issuer)
   - `AMO_JWT_SECRET` (JWT secret)
3. On the next `vX.Y.Z` tag push, the workflow runs `web-ext sign --channel=unlisted` and attaches the signed `.xpi` alongside the `.zip` files on the GitHub Release.

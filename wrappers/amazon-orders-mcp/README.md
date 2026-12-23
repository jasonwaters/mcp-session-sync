# `amazon-orders-mcp` Session-Sync Wrapper

Thin wrapper image layered directly on top of the official upstream
[`alexdlaird/amazon-orders-mcp`](https://hub.docker.com/r/alexdlaird/amazon-orders-mcp)
image. It uses only upstream's public hooks (`create_server`, `create_http_app`,
`SavedSession.run_with_session`, and `AmazonSession.import_cookies`) to add:

- `POST /session` — write-only cookie upload with atomic verify-and-rollback
- `GET /session/status` — account discovery for the `mcp-session-sync` browser extension

Both endpoints require `Authorization: Bearer <server-secret>` (the owner's
`--token-file` / `AMAZON_ORDERS_MCP_TOKEN` secret). OAuth tokens issued to AI
clients cannot call them.

## Usage

Drop-in replacement for `alexdlaird/amazon-orders-mcp` — accepts the exact same
CLI flags and environment variables:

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
```

For the one-off interactive login container, use upstream's stock
`alexdlaird/amazon-orders-mcp:3-login` image directly.

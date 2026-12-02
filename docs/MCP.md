# Curricumax MCP Server (`POST /api/mcp`)

## 1. Protocol & Security Model
- **Transport:** Streamable HTTP JSON-RPC 2.0 (`protocolVersion: "2025-03-26"`) at `https://<your-domain>/api/mcp`.
- **Authentication:** OAuth 2.0 Bearer token (`Authorization: Bearer <token>`), SHA-256 hashed in `public.mcp_oauth_tokens`. Tokens are issued per user via `POST /api/mcp/oauth/token` (authenticated session required).
- **Scopes (Least Privilege):**
  - `cv:read` — `get_cv`, `score_cv`
  - `atlas:read` — `get_digest`
  - `tailor:write` — `tailor_cv`, `generate_cover_letter` (requires `confirmWrite: true`)
  - `interview:write` — `prep_interview` (requires `confirmWrite: true`)
  - `negotiation:write` — `analyze_offer` (requires `confirmWrite: true`)
- **Entitlements & Rate Limits:** Enforces the exact same plan quotas as the web app (`Free` is blocked from paid tools with `-32002`; `30 req/min` per user).
- **Prompt Injection Defense:** Write tools require `confirmWrite: true` so untrusted text inside CVs or job postings cannot silently trigger mutations.

## 2. Client Setup

> Note: Connector UIs in ChatGPT, Claude, and Codex evolve frequently; verify exact menu labels in each client's current settings.

- **Claude (Claude.ai / Claude Desktop):**
  - Remote MCP (Connectors): Add `https://<your-domain>/api/mcp` with your OAuth Bearer token.
- **ChatGPT (Developer Mode / MCP Connectors):**
  - Add custom MCP server URL `https://<your-domain>/api/mcp` and configure Bearer auth with your scoped token.
- **Codex CLI (`~/.codex/config.toml`):**
  ```toml
  [mcp_servers.curricumax]
  url = "https://<your-domain>/api/mcp"
  bearer_token_env_var = "CURRICUMAX_MCP_TOKEN"
  ```

# Lucca MCP server

`lucca-mcp.mjs` — a zero-dependency MCP (Model Context Protocol) server over stdio that bridges to the Lucca CLI in this repo (`../bin/lucca-cli.mjs`). It exists for MCP-only clients that can't load filesystem skills but can run a local MCP server — primarily **Claude Desktop** (Claude Code / Codex / openclaw use the `lucca` skill instead).

It shells out to the CLI, so it automatically uses this repo's `.env` and bundled catalog, and needs no updates when CLI resources change.

## Tools

| Tool | Purpose |
|---|---|
| `lucca_capabilities` | Returns `CAPABILITIES.md` — the full map of native commands + 162 legacy operations. |
| `lucca_catalog` | Discover legacy v3/v4 operations (`action: "modules"` or `"list"` with optional `module`/`search`). No credentials needed. |
| `lucca_cli` | Run any CLI command via an `args` string array, e.g. `["absences","week"]` or `["v3","get","/users","--fields","id,firstName,lastName","--all"]`. `--json` is added automatically. |

## Install (Claude Desktop)

Add to `~/Library/Application Support/Claude/claude_desktop_config.json`, then restart Claude Desktop:

```json
{
  "mcpServers": {
    "lucca": {
      "command": "node",
      "args": ["/absolute/path/to/lucca-cli/mcp/lucca-mcp.mjs"]
    }
  }
}
```

No `env` block is needed — the server reads credentials from this repo's `.env` via the CLI.

## Protocol notes

Implements the MCP methods `initialize`, `tools/list`, `tools/call`, and `ping` over newline-delimited JSON-RPC 2.0 on stdio. stdout carries only protocol messages; logs go to stderr.

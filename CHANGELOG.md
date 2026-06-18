# Changelog

All notable changes to this project are documented here. The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0/).

## [0.1.0] — 2026-06-18

Initial release. Zero-dependency, agent-friendly CLI for the Lucca API.

### Added

- **Modern API (`Api-Version 2024-11-01`, OAuth2 client-credentials)** — 21 resources
  with `list`/`get` and, where supported, `create`/`update`/`delete`: employees,
  employments, departments, organization, employee attributes, taxonomies, webhooks,
  files, portraits, and more. Cursor pagination (`--all`), `--dry-run`, `--verbose`,
  structured JSON output, and a consistent error taxonomy.
- **`absences`** (legacy v3) — typed convenience command: `week`, `range`, `today`,
  returning confirmed leave periods overlapping the window, grouped per employee.
- **Generic legacy client `v3` / `v4`** — `get`/`post`/`put`/`delete` against any
  `/api/v3` or `/api/v4` path, covering the whole legacy surface (Cleemy, Timmi, Pagga,
  Poplee, Schedule, Directory, Recruitment…) with `--fields`, `--paging`, repeatable
  `--query`, and auto-pagination.
- **`catalog`** — offline discovery of the 162 documented legacy operations across 14
  products (`modules`, `list --module/--search`), generated from Lucca's `llms.txt`.
- **MCP server** (`mcp/lucca-mcp.mjs`) — zero-dependency stdio bridge so MCP-only
  clients (e.g. Claude Desktop) can drive the CLI. Tools: `lucca_capabilities`,
  `lucca_catalog`, `lucca_cli`.
- **Skills** — `lucca` (API wrapper with guided setup) and `sync` (detect upstream
  spec changes and regenerate), plus `AGENTS.md` and `CAPABILITIES.md` for agent onboarding.
- **Reproducible generators** — `npm run build` regenerates `data/legacy-catalog.json`
  and `CAPABILITIES.md`.
- Smoke test suite (`npm test`) covering CLI structure, error handling, dry-run, the
  generic client, and the catalog — runs with no credentials.

[0.1.0]: https://keepachangelog.com/en/1.1.0/

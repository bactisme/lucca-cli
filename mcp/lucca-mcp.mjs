#!/usr/bin/env node
// Lucca MCP server — zero-dependency stdio bridge to the lucca-cli in this repo.
// Lets MCP clients that only reach the local machine via MCP (e.g. Claude Desktop)
// use the same install + .env as the CLI. Wraps bin/lucca-cli.mjs; reads its .env.
//
// Protocol: MCP over stdio (newline-delimited JSON-RPC 2.0). No external deps.
// Everything not a JSON-RPC response goes to stderr — stdout is the transport.

import { createInterface } from "node:readline";
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CLI = resolve(ROOT, "bin", "lucca-cli.mjs");
const pkg = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8"));
const SERVER = { name: "lucca", version: pkg.version };
const DEFAULT_PROTOCOL = "2025-06-18";

// --- Run the CLI and capture output (the CLI loads this repo's .env itself). ---
function runCli(args) {
  return new Promise((res) => {
    execFile("node", [CLI, ...args], { cwd: ROOT, timeout: 120000, maxBuffer: 32 * 1024 * 1024 },
      (err, stdout, stderr) => {
        const out = (stdout || "").trim();
        if (err) {
          // The CLI prints a structured JSON error to stdout on failure (exit 1).
          res({ ok: false, text: out || (stderr || "").trim() || `CLI failed: ${err.message}` });
        } else {
          res({ ok: true, text: out });
        }
      });
  });
}

// --- Tool definitions ---
const TOOLS = [
  {
    name: "lucca_capabilities",
    description:
      "Return the full capability map of the Lucca CLI (every native command + all ~162 legacy v3/v4 operations by product). Read this first to learn what is available before calling lucca_cli.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
    handler: async () => {
      try { return { ok: true, text: readFileSync(resolve(ROOT, "CAPABILITIES.md"), "utf8") }; }
      catch { return runCli(["--help"]); }
    },
  },
  {
    name: "lucca_catalog",
    description:
      "Discover legacy v3/v4 operations without credentials. Action 'modules' lists products + counts; 'list' returns operations (verb, title, doc URL), optionally filtered by module and/or search text.",
    inputSchema: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["modules", "list"], description: "modules | list" },
        module: { type: "string", description: "Filter by module, e.g. timmi-absences (action=list)" },
        search: { type: "string", description: "Filter by text in title/resource (action=list)" },
      },
      required: ["action"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
    handler: async (a) => {
      const args = ["catalog", a.action];
      if (a.module) args.push("--module", a.module);
      if (a.search) args.push("--search", a.search);
      return runCli([...args, "--json"]);
    },
  },
  {
    name: "lucca_cli",
    description:
      "Run the Lucca CLI with raw arguments and get JSON back. This is the full surface: modern resources (employees, employments, departments, webhooks, …), typed 'absences', and the generic legacy client 'v3'/'v4'. Examples of args: ['employees','list','--search','Doe'] · ['absences','week'] · ['v3','get','/users','--fields','id,firstName,lastName','--all'] · ['v3','post','/departments','--body','{\"name\":\"Sales\"}']. Use lucca_capabilities / lucca_catalog to discover commands. --json is added automatically.",
    inputSchema: {
      type: "object",
      properties: {
        args: {
          type: "array",
          items: { type: "string" },
          description: "Argument vector passed to lucca-cli (without --json), e.g. ['employees','list','--limit','5'].",
        },
      },
      required: ["args"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    handler: async (a) => {
      if (!Array.isArray(a.args) || a.args.some((x) => typeof x !== "string")) {
        return { ok: false, text: JSON.stringify({ type: "error", code: "validation_error", message: "args must be an array of strings" }) };
      }
      const args = a.args.includes("--json") ? a.args : [...a.args, "--json"];
      return runCli(args);
    },
  },
];
const TOOL_BY_NAME = Object.fromEntries(TOOLS.map((t) => [t.name, t]));

// --- JSON-RPC plumbing ---
function send(msg) { process.stdout.write(JSON.stringify(msg) + "\n"); }
function reply(id, result) { send({ jsonrpc: "2.0", id, result }); }
function replyError(id, code, message) { send({ jsonrpc: "2.0", id, error: { code, message } }); }

async function handle(msg) {
  const { id, method, params } = msg;
  const isRequest = id !== undefined && id !== null;

  switch (method) {
    case "initialize":
      reply(id, {
        protocolVersion: (params && params.protocolVersion) || DEFAULT_PROTOCOL,
        capabilities: { tools: {} },
        serverInfo: SERVER,
      });
      return;
    case "notifications/initialized":
    case "notifications/cancelled":
      return; // notifications: no response
    case "ping":
      if (isRequest) reply(id, {});
      return;
    case "tools/list":
      reply(id, { tools: TOOLS.map(({ name, description, inputSchema, annotations }) => ({ name, description, inputSchema, annotations })) });
      return;
    case "tools/call": {
      const tool = TOOL_BY_NAME[(params || {}).name];
      if (!tool) { replyError(id, -32602, `Unknown tool: ${(params || {}).name}`); return; }
      try {
        const { ok, text } = await tool.handler((params || {}).arguments || {});
        const content = [{ type: "text", text: text || "(no output)" }];
        reply(id, { content, isError: !ok });
      } catch (err) {
        reply(id, { content: [{ type: "text", text: `Tool error: ${err.message}` }], isError: true });
      }
      return;
    }
    default:
      if (isRequest) replyError(id, -32601, `Method not found: ${method}`);
  }
}

const rl = createInterface({ input: process.stdin });
rl.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let msg;
  try { msg = JSON.parse(trimmed); } catch { return; } // ignore non-JSON lines
  Promise.resolve(handle(msg)).catch((e) => process.stderr.write(`handler error: ${e.stack}\n`));
});
process.stderr.write(`lucca-mcp ready (cli: ${CLI})\n`);

// Smoke tests for lucca-cli — verify CLI structure, not API responses.
// They pass with no .env / no credentials (no network calls).

import { describe, it } from "node:test";
import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const CLI = resolve(__dirname, "..", "bin", "lucca-cli.mjs");
const ROOT = resolve(__dirname, "..");

// Strip all Lucca credentials and ignore any local .env so tests never
// authenticate or hit the API (fully hermetic).
function cleanEnv() {
  const { LUCCA_HOST, LUCCA_CLIENT_ID, LUCCA_CLIENT_SECRET, LUCCA_SCOPES, LUCCA_APPLICATION_KEY, ...rest } = process.env;
  return { ...rest, LUCCA_CLI_SKIP_DOTENV: "1" };
}
function run(...args) {
  try {
    const stdout = execFileSync("node", [CLI, ...args], { encoding: "utf8", env: cleanEnv(), timeout: 5000 });
    return { stdout, stderr: "", exitCode: 0 };
  } catch (err) {
    return { stdout: err.stdout || "", stderr: err.stderr || "", exitCode: err.status };
  }
}
function runJson(...args) {
  const result = run("--json", ...args);
  if (result.stdout.trim()) result.parsed = JSON.parse(result.stdout.trim());
  return result;
}

const RESOURCES = [
  "files", "legal-entities", "business-establishments", "departments", "professions",
  "occupation-categories", "job-qualifications", "employees", "employee-attribute-definitions",
  "employee-attributes", "portraits", "employee-personal-records", "employments",
  "employment-templates", "job-positions", "probationary-periods", "taxonomies",
  "taxonomy-labels", "webhook-endpoints", "webhook-deliveries", "webhook-delivery-attempts",
  "absences", "v3", "v4", "catalog",
];

describe("--version", () => {
  it("prints version from package.json", () => {
    const { stdout, exitCode } = run("--version");
    const pkg = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8"));
    assert.equal(stdout.trim(), pkg.version);
    assert.equal(exitCode, 0);
  });
});

describe("--help", () => {
  it("shows usage with all resources", () => {
    const { stdout, exitCode } = run("--help");
    assert.match(stdout, /Usage:/);
    for (const r of RESOURCES) assert.match(stdout, new RegExp(r.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.equal(exitCode, 0);
  });
  it("shows resource help", () => {
    const { stdout, exitCode } = run("employees", "--help");
    assert.match(stdout, /Actions:/);
    assert.match(stdout, /list/);
    assert.equal(exitCode, 0);
  });
  it("shows action-level help with flags", () => {
    const { stdout, exitCode } = run("employees", "get", "--help");
    assert.match(stdout, /Flags:/);
    assert.match(stdout, /--id/);
    assert.equal(exitCode, 0);
  });
  it("documents list filters", () => {
    const { stdout } = run("employees", "list", "--help");
    assert.match(stdout, /Documented filters/);
    assert.match(stdout, /--query/);
  });
});

describe("auth missing", () => {
  it("returns auth_missing on a real request", () => {
    const result = runJson("employees", "list");
    assert.equal(result.parsed.type, "error");
    assert.equal(result.parsed.code, "auth_missing");
    assert.equal(result.parsed.retryable, false);
  });
});

describe("unknown resource", () => {
  it("returns validation_error", () => {
    const result = runJson("nonexistent", "list");
    assert.equal(result.parsed.code, "validation_error");
    assert.match(result.parsed.message, /Unknown resource/);
  });
});

describe("unknown action", () => {
  it("returns validation_error with available actions", () => {
    const result = runJson("employees", "nonexistent");
    assert.equal(result.parsed.code, "validation_error");
    assert.match(result.parsed.message, /Unknown action/);
  });
});

describe("validation", () => {
  it("missing required flag returns validation_error before auth", () => {
    const result = runJson("employees", "get"); // --id missing
    assert.equal(result.parsed.code, "validation_error");
    assert.match(result.parsed.message, /Required: --id/);
  });
});

describe("dry-run", () => {
  it("previews the request without credentials or network", () => {
    const result = runJson("employees", "list", "--dry-run");
    assert.equal(result.parsed.type, "dry_run");
    assert.equal(result.parsed.request.method, "GET");
    assert.match(result.parsed.request.url, /\/lucca-api\/employees/);
    assert.equal(result.parsed.request.headers.Authorization, "Bearer ***");
    assert.equal(result.parsed.request.headers["Api-Version"], "2024-11-01");
  });
});

describe("no hardcoded secrets", () => {
  it("source contains no API keys or tokens", () => {
    const source = readFileSync(resolve(ROOT, "bin", "lucca-cli.mjs"), "utf8");
    assert.doesNotMatch(source, /sk_[a-zA-Z0-9]{20,}/);
    assert.doesNotMatch(source, /Bearer [a-zA-Z0-9]{20,}/);
  });
});

describe("resource coverage", () => {
  it("every resource exposes its actions in resource help", () => {
    for (const r of RESOURCES) {
      const { stdout, exitCode } = run(r, "--help");
      assert.equal(exitCode, 0, `resource ${r} should have help`);
      assert.match(stdout, /Actions:/, `resource ${r} should list actions`);
    }
  });
  it("write actions are present on departments and webhook-endpoints", () => {
    assert.match(run("departments", "--help").stdout, /create/);
    assert.match(run("departments", "--help").stdout, /update/);
    assert.match(run("webhook-endpoints", "--help").stdout, /delete/);
  });
});

describe("absences (legacy v3)", () => {
  it("exposes week/range/today actions", () => {
    const { stdout } = run("absences", "--help");
    for (const a of ["week", "range", "today"]) assert.match(stdout, new RegExp(a));
  });
  it("week --dry-run computes a Monday..Sunday window without credentials", () => {
    const result = runJson("absences", "week", "--dry-run");
    assert.equal(result.parsed.type, "dry_run");
    assert.match(result.parsed.request.url, /\/api\/v3\/leavePeriods/);
    const qs = new URLSearchParams(result.parsed.request.url.split("?")[1]);
    const from = qs.get("endsOn").split(",")[1];
    const to = qs.get("startsOn").split(",")[1];
    assert.equal(new Date(from + "T00:00:00").getDay(), 1, "from is a Monday");
    assert.equal(new Date(to + "T00:00:00").getDay(), 0, "to is a Sunday");
    assert.equal(result.parsed.request.headers.Authorization, "lucca application=***");
  });
  it("range requires --from and --to", () => {
    const result = runJson("absences", "range");
    assert.equal(result.parsed.code, "validation_error");
    assert.match(result.parsed.message, /--from/);
  });
  it("returns auth_missing without a legacy key", () => {
    const result = runJson("absences", "today");
    assert.equal(result.parsed.code, "auth_missing");
  });
});

describe("generic legacy client (v3/v4)", () => {
  it("v3 get --dry-run hits /api/v3 with the legacy auth header", () => {
    const result = runJson("v3", "get", "/users", "--fields", "id,name", "--dry-run");
    assert.equal(result.parsed.type, "dry_run");
    assert.match(result.parsed.request.url, /\/api\/v3\/users/);
    assert.match(result.parsed.request.url, /fields=id/);
    assert.equal(result.parsed.request.headers.Authorization, "lucca application=***");
  });
  it("v4 get --dry-run hits /api/v4", () => {
    const result = runJson("v4", "get", "/leaveRequests", "--dry-run");
    assert.match(result.parsed.request.url, /\/api\/v4\/leaveRequests/);
  });
  it("get without a path returns validation_error", () => {
    const result = runJson("v3", "get");
    assert.equal(result.parsed.code, "validation_error");
    assert.match(result.parsed.message, /path/);
  });
  it("post requires --body", () => {
    const result = runJson("v3", "post", "/something");
    assert.equal(result.parsed.code, "validation_error");
    assert.match(result.parsed.message, /--body/);
  });
});

describe("catalog", () => {
  it("lists modules from the bundled index without credentials", () => {
    const result = runJson("catalog", "modules");
    assert.equal(result.parsed.type, "catalog_modules");
    assert.ok(result.parsed.operationCount > 100, "should index 100+ operations");
    assert.ok(result.parsed.modules.some((m) => m.module === "timmi-absences"));
  });
  it("searches operations", () => {
    const result = runJson("catalog", "list", "--search", "expense");
    assert.equal(result.parsed.type, "catalog");
    assert.ok(result.parsed.count > 0);
    assert.ok(result.parsed.operations.every((o) => o.doc.startsWith("https://")));
  });
});

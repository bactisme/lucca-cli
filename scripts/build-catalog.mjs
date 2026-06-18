#!/usr/bin/env node
// Regenerate data/legacy-catalog.json from Lucca's official docs index (llms.txt).
// The legacy v3/v4 API has no OpenAPI spec; this index is the source of truth for
// which operations exist. Usage: node scripts/build-catalog.mjs
//
// Classification of each `/api-reference/legacy/...md` entry:
//   doc       — top-level pages (depth 1) and overview pages (get-started, using-*)
//   guide     — anything under a /guides/ path
//   resource  — a resource description page ("The X resource")
//   operation — an actual API call (everything else); verb inferred from the title
// Only `operation` entries are counted/exposed by `lucca-cli catalog`.

import { writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const INDEX_URL = "https://developers.luccasoftware.com/llms.txt";
const OUT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "data", "legacy-catalog.json");

const LINK_RE = /\[(.*?)\]\((https:\/\/developers\.luccasoftware\.com\/api-reference\/legacy\/([^)]+)\.md)\)(?::\s*(.*))?/;
const OVERVIEW_SLUGS = /^(get-started|getting-started|introduction|overview)$/;

function classify(title, pathPart) {
  const segs = pathPart.split("/");
  const slug = segs[segs.length - 1];
  if (segs.length === 1) return { kind: "doc" };                       // top-level pages
  if (/\/guides\//.test(pathPart)) return { kind: "guide" };
  if (OVERVIEW_SLUGS.test(slug) || /^using-/.test(slug)) return { kind: "doc" };
  if (/^The .+ resource$/i.test(title) || slug.endsWith("-resource")) return { kind: "resource" };

  const t = title.toLowerCase();
  let verb = "action";
  if (/^list\b|\blist$|retrieve a list|list of/.test(t)) verb = "list";
  else if (/^delete\b|^remove\b/.test(t)) verb = "delete";
  else if (/^create\b|^add\b|^import\b|^post\b|^book\b|^send\b|^upload\b/.test(t)) verb = "create";
  else if (/^update\b|^edit\b|^put\b|^patch\b|^replace\b/.test(t)) verb = "update";
  else if (/^get\b|^retrieve\b/.test(t)) verb = "get";
  return { kind: "operation", verb };
}

async function main() {
  const res = await fetch(INDEX_URL);
  if (!res.ok) { console.error(`Failed to fetch ${INDEX_URL}: ${res.status}`); process.exit(1); }
  const text = await res.text();

  const modules = {};
  let operationCount = 0;
  const excluded = [];
  for (const line of text.split("\n")) {
    const m = line.match(LINK_RE);
    if (!m) continue;
    const [, title, url, pathPart, desc = ""] = m;
    const segs = pathPart.split("/");
    const module = segs[0];
    const resource = segs.length > 2 ? segs[1] : "";
    const { kind, verb } = classify(title, pathPart);
    if (kind !== "operation") { excluded.push(`${kind.padEnd(8)} ${pathPart}`); continue; }
    (modules[module] = modules[module] || []).push({ resource, title, verb, kind, url, desc: desc.trim().slice(0, 160) });
    operationCount++;
  }

  const sortedModules = Object.fromEntries(
    Object.entries(modules).sort((a, b) => b[1].length - a[1].length)
  );
  const out = {
    generatedFrom: INDEX_URL,
    generatedAt: new Date().toISOString(),
    operationCount,
    moduleCount: Object.keys(modules).length,
    modules: sortedModules,
  };
  writeFileSync(OUT, JSON.stringify(out, null, 1));

  console.log(`Wrote ${OUT}`);
  console.log(`${operationCount} operations across ${out.moduleCount} modules.`);
  console.log(`Excluded ${excluded.length} non-operation pages (docs/guides/resource descriptions).`);
  if (process.argv.includes("--verbose")) excluded.forEach((e) => console.log("  - " + e));
}

main();

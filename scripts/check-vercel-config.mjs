// Guards vercel.json against keys Vercel's config schema rejects.
//
// Vercel validates vercel.json against https://openapi.vercel.sh/vercel.json
// before a build starts, and that schema sets `additionalProperties: false` at
// every level. A stray key — a `"comment"` beside a header, for example — makes
// the whole file invalid and Vercel rejects the deployment with a 400 before
// any build runs. CI never asks Vercel to read the config, so the site can go
// months without a successful deploy while every check stays green: the
// `"comment"` added to the CSP header in e6be1d86 (2026-10-05) did exactly
// that, and production stayed on the previous build until it was removed.
//
// The allowlists below mirror the schema's top-level, header-rule and
// header-item properties (fetched 2026-12-24). Update them if Vercel adds a
// key you need; never add a key that is not in the schema.
//
//   node scripts/check-vercel-config.mjs
//
// No dependencies — runs in a bare CI container.
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const file = path.join(root, "vercel.json");

const TOP_LEVEL_KEYS = new Set([
  "$schema", "alias", "build", "builds", "skipMiddlewareRequestBody", "cleanUrls", "env",
  "passiveRegions", "functionFailoverRegions", "functions", "git", "github", "headers",
  "images", "name", "redirects", "bulkRedirectsPath", "regions", "rewrites", "routes", "scope",
  "trailingSlash", "version", "wildcard", "buildCommand", "ignoreCommand", "devCommand",
  "framework", "installCommand", "outputDirectory", "crons", "schedules", "relatedProjects",
  "fluid", "publishContainerImages", "bunVersion", "proxy", "experimentalAtproto",
  "manualProvisioning", "experimentalBYOC", "experimentalEnvironmentVariables", "ci",
  "experimentalServices", "experimentalServiceGroups", "services", "experimentalServicesV2",
  "daemons", "subscribers",
]);
const HEADER_RULE_KEYS = new Set(["source", "headers", "has", "missing"]);
const HEADER_ITEM_KEYS = new Set(["key", "value"]);

let config;
try {
  config = JSON.parse(fs.readFileSync(file, "utf8"));
} catch (error) {
  console.error(`check-vercel-config: cannot read vercel.json (${error.message})`);
  process.exit(1);
}

const problems = [];

for (const key of Object.keys(config)) {
  if (!TOP_LEVEL_KEYS.has(key)) problems.push(`top-level key "${key}"`);
}

if (config.headers !== undefined && !Array.isArray(config.headers)) {
  problems.push("headers must be an array");
} else {
  for (const [i, rule] of (config.headers ?? []).entries()) {
    if (!rule || typeof rule !== "object" || Array.isArray(rule)) {
      problems.push(`headers[${i}] must be an object`);
      continue;
    }
    for (const key of Object.keys(rule)) {
      if (!HEADER_RULE_KEYS.has(key)) problems.push(`headers[${i}] key "${key}"`);
    }
    if (!Array.isArray(rule.headers)) {
      problems.push(`headers[${i}].headers must be an array`);
      continue;
    }
    for (const [j, header] of rule.headers.entries()) {
      if (!header || typeof header !== "object" || Array.isArray(header)) {
        problems.push(`headers[${i}].headers[${j}] must be an object`);
        continue;
      }
      for (const key of Object.keys(header)) {
        if (!HEADER_ITEM_KEYS.has(key)) {
          problems.push(`headers[${i}].headers[${j}] (${header.key ?? "?"}) key "${key}"`);
        }
      }
      if (typeof header.key !== "string" || typeof header.value !== "string") {
        problems.push(`headers[${i}].headers[${j}] needs string key and value`);
      }
    }
  }
}

if (problems.length > 0) {
  console.error(
    "check-vercel-config: vercel.json has properties Vercel's schema rejects " +
      "(https://openapi.vercel.sh/vercel.json sets additionalProperties: false).\n" +
      "Vercel refuses the config before building, so every deployment fails:\n",
  );
  for (const problem of problems) console.error(`  - ${problem}`);
  console.error("\nMove any explanation into README.md or a source comment; JSON cannot carry comments.");
  process.exit(1);
}

console.log("check-vercel-config: vercel.json matches the Vercel config schema keys");

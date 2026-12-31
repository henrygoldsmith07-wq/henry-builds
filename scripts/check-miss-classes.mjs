#!/usr/bin/env node
// Recurring miss classes for this repo, checked mechanically so a review pass
// does not have to re-find them by eye.
//
// 1. undefined-animation   an `animate-[name…]` class whose keyframe is not
//                          defined in src/index.css (Tailwind's spin, ping,
//                          pulse and bounce are built in).
// 2. hidden-by-animation   an element with `opacity-0` that relies on an
//                          `animate-[…]` to become visible, or has no
//                          animation at all. When the keyframe is missing the
//                          content never appears.
// 3. unmounted-page        a file in src/pages that no route imports.
// 4. light-palette-in-dark `bg-white` / `text-black` with no `dark:` sibling.
//
// Usage: node scripts/check-miss-classes.mjs [--json]

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const asJson = process.argv.includes("--json");

const BUILT_IN_KEYFRAMES = new Set(["spin", "ping", "pulse", "bounce"]);

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(tsx?|jsx?)$/.test(entry.name)) out.push(full);
  }
  return out;
}

function definedKeyframes() {
  const css = fs.readFileSync(path.join(root, "src/index.css"), "utf8");
  const names = new Set(BUILT_IN_KEYFRAMES);
  for (const match of css.matchAll(/@keyframes\s+([A-Za-z0-9_-]+)/g)) names.add(match[1]);
  return names;
}

// Class strings in the source, with the line each one starts on.
function classStrings(file) {
  const text = fs.readFileSync(file, "utf8");
  const out = [];
  const re = /className=(?:"([^"]*)"|\{([\s\S]*?)\})/g;
  for (const match of text.matchAll(re)) {
    const value = match[1] ?? match[2] ?? "";
    const line = text.slice(0, match.index).split("\n").length;
    out.push({ value, line });
  }
  return out;
}

const keyframes = definedKeyframes();
const findings = [];
const srcFiles = walk(path.join(root, "src"));

for (const file of srcFiles) {
  const relative = path.relative(root, file).replace(/\\/g, "/");
  for (const { value, line } of classStrings(file)) {
    const animations = [...value.matchAll(/animate-\[([A-Za-z0-9-]+)(?:_|\])/g)].map((m) => m[1]);
    for (const name of animations) {
      if (!keyframes.has(name)) {
        findings.push({
          rule: "undefined-animation",
          file: relative,
          line,
          detail: `animate-[${name}…] has no @keyframes ${name} in src/index.css`,
        });
      }
    }
    // Only a bare `opacity-0` counts: `group-data-[collapsible=icon]:opacity-0`
    // and friends are toggled by a variant and are meant to hide.
    const alwaysHidden = /(^|\s)opacity-0(\s|$)/.test(value);
    if (alwaysHidden && animations.length > 0) {
      findings.push({
        rule: "hidden-by-animation",
        file: relative,
        line,
        detail: `opacity-0 paired with animate-[${animations.join(", ")}…] — the element is invisible unless that animation runs`,
      });
    }
    if (alwaysHidden && animations.length === 0) {
      findings.push({
        rule: "hidden-by-animation",
        file: relative,
        line,
        detail: "opacity-0 with no animation and no conditional — the element never appears",
      });
    }
    // Light surfaces inside a preview mock (ProjectPreview, slider thumbs) are
    // deliberate; the rule is about page-level copy that forgets dark mode.
    const lightPalette = [...value.matchAll(/\b(bg-white|text-black)(\/\d+)?\b/g)].map((m) => m[1]);
    if (relative.startsWith("src/pages/") && lightPalette.length > 0 && !/\bdark:/.test(value)) {
      findings.push({
        rule: "light-palette-in-dark",
        file: relative,
        line,
        detail: `${[...new Set(lightPalette)].join(", ")} without a dark: sibling`,
      });
    }
  }
}

// Every page module must be reachable from the router.
const main = fs.readFileSync(path.join(root, "src/main.tsx"), "utf8");
const pages = fs.readdirSync(path.join(root, "src/pages")).filter((f) => f.endsWith(".tsx"));
for (const page of pages) {
  const name = page.replace(/\.tsx$/, "");
  const imported = new RegExp(`(import\\(|from\\s+)[^\\n]*pages/${name}`).test(main);
  if (!imported) {
    findings.push({
      rule: "unmounted-page",
      file: `src/pages/${page}`,
      line: 1,
      detail: "page module is not imported by src/main.tsx",
    });
  }
}

// A workflow step that reads a generated file must tolerate its absence: when
// an earlier step fails, the file was never written and the job reports a
// second, misleading "Cannot find module" error instead of the real failure.
const workflows = path.join(root, ".github/workflows");
if (fs.existsSync(workflows)) {
  for (const entry of fs.readdirSync(workflows)) {
    if (!/\.ya?ml$/.test(entry)) continue;
    const relative = `.github/workflows/${entry}`;
    const text = fs.readFileSync(path.join(workflows, entry), "utf8");
    text.split("\n").forEach((line, index) => {
      const required = [...line.matchAll(/require\(['"]\.\/([^'"]+)['"]\)/g)].map((m) => m[1]);
      for (const file of required) {
        if (!line.includes("existsSync")) {
          findings.push({
            rule: "ci-artefact-guard",
            file: relative,
            line: index + 1,
            detail: `reads ./${file} without checking it exists — an earlier failing step leaves it missing and the job reports a second, misleading error`,
          });
        }
      }
    });
  }
}

if (asJson) {
  console.log(JSON.stringify({ keyframes: [...keyframes].sort(), findings }, null, 2));
} else {
  const byRule = new Map();
  for (const f of findings) byRule.set(f.rule, (byRule.get(f.rule) ?? 0) + 1);
  console.log(`check-miss-classes: ${findings.length} finding(s) across ${srcFiles.length} files`);
  for (const [rule, count] of byRule) console.log(`  ${rule}: ${count}`);
  for (const f of findings.slice(0, 60)) console.log(`  ${f.file}:${f.line}  [${f.rule}] ${f.detail}`);
  if (findings.length > 60) console.log(`  … ${findings.length - 60} more`);
}

process.exitCode = findings.length === 0 ? 0 : 1;

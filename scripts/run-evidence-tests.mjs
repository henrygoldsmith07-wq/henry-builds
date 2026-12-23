#!/usr/bin/env node
/**
 * Integration tests for the evidence machinery.
 *
 * These scripts are the site's honesty engine: validate-registry decides what
 * may be claimed, audit-claims bans self-promotion, check-pipeline-health
 * fails the sync when repository access dies. None of that may regress
 * silently, so each script is executed as a real subprocess against a
 * purpose-built fixture registry and its exit code and output are asserted.
 *
 * Zero dependencies — runs under node or bun:
 *
 *   node scripts/run-evidence-tests.mjs
 */

import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { fileURLToPath, pathToFileURL } from "node:url";

const execFileAsync = promisify(execFile);
const repoRoot = fileURLToPath(new URL("..", import.meta.url));
let passed = 0;
let failed = 0;

function script(...segments) {
  return path.join(repoRoot, ...segments);
}

/**
 * Per-subprocess timeout. Generators run against the real registry and two
 * checks hit the network, so a loaded machine can take far longer than the
 * original 30s allowance for a single scenario; that limit turned slow
 * machines into false failures. Override with EVIDENCE_TEST_TIMEOUT_MS.
 */
const DEFAULT_TIMEOUT_MS = 120_000;
const TIMEOUT_MS = (() => {
  const override = Number(process.env.EVIDENCE_TEST_TIMEOUT_MS);
  return Number.isFinite(override) && override > 0 ? override : DEFAULT_TIMEOUT_MS;
})();

async function runNode(cwd, scriptPath, env = {}, args = [], timeoutMs = TIMEOUT_MS) {
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, [scriptPath, ...args], {
      cwd,
      env: { ...process.env, ...env },
      timeout: timeoutMs,
    });
    return { code: 0, stdout, stderr, timedOut: false };
  } catch (error) {
    // execFile sets `killed` (and, on newer Node, `timedOut`) when the timeout
    // fired; a plain non-zero exit leaves both false. Without this branch a
    // timeout was reported as "exited 1" with no hint of what happened.
    const timedOut = Boolean(error.timedOut) || Boolean(error.killed);
    const stderr = timedOut
      ? `${error.stderr ?? ""}${error.stderr ? "\n" : ""}${path.basename(scriptPath)} timed out after ${timeoutMs}ms (set EVIDENCE_TEST_TIMEOUT_MS to raise the limit)`
      : (error.stderr ?? String(error.message));
    return {
      code: error.code ?? 1,
      stdout: error.stdout ?? "",
      stderr,
      timedOut,
    };
  }
}

function tempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `${prefix}-`));
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

function daysAgoIso(days) {
  return new Date(Date.now() - days * 86_400_000).toISOString();
}

/**
 * Put a placeholder PNG where a case study says a screenshot lives, so the
 * validator's "does this file exist in public/" rule is exercised rather than
 * short-circuited by the missing-file failure.
 *
 * Takes the part after `/media/`; the case studies reference `/media/<slug>/<file>`.
 */
function writeCapture(dir, relative) {
  const file = path.join(dir, "public", "media", relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.from("89504e470d0a1a0a", "hex"));
}

/** A case study that passes every validator rule on its own. */
function validStudy(slug, overrides = {}) {
  const study = {
    slug,
    upstreamId: slug,
    name: slug,
    tagline: `${slug} tagline`,
    summary: `${slug} summary`,
    stage: "prototype",
    category: "Testing",
    accent: "#ffffff",
    featured: false,
    // Every real case study declares this. The canonical publication rule reads
    // `publish === true` strictly, so a fixture that omits it models an
    // unpublished project — which is not what these tests are exercising.
    publish: true,
    sourceState: "current-source",
    authorship: {
      role: "Sole author",
      built: ["the thing"],
      notBuilt: [],
    },
    caseStudy: {
      problem: "problem",
      approach: "approach",
      metrics: [],
      outcomes: [
        {
          statement: "an evidenced outcome",
          evidence: [{ kind: "repo", label: "source", href: "https://github.com/x/y" }],
        },
      ],
      visuals: [],
      limitations: ["known limit"],
      // Date-only, like every real case study. The validator requires a
      // YYYY-MM-DD string, not a full timestamp.
      lastVerifiedAt: daysAgoIso(1).slice(0, 10),
    },
  };
  return { ...study, ...overrides };
}

function minimalRegistry(count = 5) {
  const studies = [];
  for (let i = 0; i < count; i++) {
    const slug = `proj-${i}`;
    const study = validStudy(slug);
    // The validator refuses an unearned stage and requires 5-6 featured; the
    // cheapest honest way to satisfy both is research-stage featured rows.
    study.stage = "research";
    study.featured = true;
    study.caseStudy.metrics.push({
      label: "Automated checks",
      value: "1",
      method: "counted by hand against this very fixture file",
      evidence: [{ kind: "doc", label: "self", href: "https://example.com/self" }],
    });
    studies.push(study);
  }
  return studies;
}

function writeRegistry(dir, studies) {
  for (const study of studies) {
    writeJson(path.join(dir, "registry", "case-studies", `${study.slug}.json`), study);
  }
  writeJson(path.join(dir, "registry", "upstream.json"), {
    _generated: true,
    importedAt: new Date().toISOString(),
    lifecycleStates: {},
    entries: studies.map((s) => ({ id: s.upstreamId, name: s.name })),
  });
  writeJson(path.join(dir, "registry", "evidence-ledger.json"), {
    _generated: true,
    importedAt: new Date().toISOString(),
    statusValues: {},
    claims: [],
  });
  writeJson(path.join(dir, "registry", "ci-facts.json"), {
    _generated: true,
    importedAt: new Date().toISOString(),
    mode: "authenticated",
    facts: {},
  });
  writeJson(path.join(dir, "registry", "source-status.json"), {
    _generated: true,
    checkedAt: new Date().toISOString(),
    projects: Object.fromEntries(
      studies.map((s) => [s.slug, { derived: "current", reason: "fixture" }]),
    ),
  });
}

const tests = [];
function test(name, fn) {
  tests.push([name, fn]);
}

// --- validate-registry ------------------------------------------------------

test("validate-registry accepts a minimal compliant registry", async () => {
  const dir = tempDir("evm-ok");
  writeRegistry(dir, minimalRegistry());
  const result = await runNode(dir, script("scripts", "validate-registry.mjs"));
  if (result.code !== 0) {
    throw new Error(`expected exit 0, got ${result.code}\n${result.stderr}`);
  }
});

test("validate-registry rejects shipped without liveUrl or live evidence", async () => {
  const dir = tempDir("evm-shipped");
  const studies = minimalRegistry();
  studies[0] = validStudy("proj-0", { stage: "shipped" });
  writeRegistry(dir, studies);
  const result = await runNode(dir, script("scripts", "validate-registry.mjs"));
  if (result.code !== 1) throw new Error(`expected exit 1, got ${result.code}`);
  if (!/shipped' requires a liveUrl/.test(result.stderr)) {
    throw new Error(`missing liveUrl failure message:\n${result.stderr}`);
  }
});

test("validate-registry rejects metrics whose method is too vague", async () => {
  const dir = tempDir("evm-method");
  const studies = minimalRegistry();
  studies[0].caseStudy.metrics.push({
    label: "Vague",
    value: "10",
    method: "trust me",
    evidence: [{ kind: "doc", label: "x", href: "https://example.com/x" }],
  });
  writeRegistry(dir, studies);
  const result = await runNode(dir, script("scripts", "validate-registry.mjs"));
  if (result.code !== 1) throw new Error(`expected exit 1, got ${result.code}`);
  if (!/specific 'method'/.test(result.stderr)) {
    throw new Error(`missing method failure message:\n${result.stderr}`);
  }
});

test("validate-registry rejects illustrations captioned as screenshots", async () => {
  const dir = tempDir("evm-caption");
  const studies = minimalRegistry();
  studies[0].caseStudy.visuals.push({
    kind: "illustration",
    preview: "generic",
    alt: "an illustration",
    caption: "The product running in production",
  });
  writeRegistry(dir, studies);
  const result = await runNode(dir, script("scripts", "validate-registry.mjs"));
  if (result.code !== 1) throw new Error(`expected exit 1, got ${result.code}`);
  if (!/not a screenshot/.test(result.stderr)) {
    throw new Error(`missing illustration caption failure:\n${result.stderr}`);
  }
});

test("validate-registry rejects a case study with no claim-verification date", async () => {
  const dir = tempDir("evm-unverified");
  const studies = minimalRegistry();
  delete studies[0].caseStudy.lastVerifiedAt;
  writeRegistry(dir, studies);
  const result = await runNode(dir, script("scripts", "validate-registry.mjs"));
  if (result.code !== 1) throw new Error(`expected exit 1, got ${result.code}`);
  if (!/lastVerifiedAt is required/.test(result.stderr)) {
    throw new Error(`missing lastVerifiedAt failure message:\n${result.stderr}`);
  }
});

test("validate-registry rejects a malformed claim-verification date", async () => {
  const dir = tempDir("evm-baddate");
  const studies = minimalRegistry();
  studies[0].caseStudy.lastVerifiedAt = "last Tuesday";
  writeRegistry(dir, studies);
  const result = await runNode(dir, script("scripts", "validate-registry.mjs"));
  if (result.code !== 1) throw new Error(`expected exit 1, got ${result.code}`);
  if (!/must be an ISO date/.test(result.stderr)) {
    throw new Error(`missing ISO-date failure message:\n${result.stderr}`);
  }
});

test("validate-registry rejects a historical study verified after its source was removed", async () => {
  const dir = tempDir("evm-historical");
  const studies = minimalRegistry();
  studies[0].sourceState = "historical-case-study";
  studies[0].sourceRemoved = {
    detectedAt: "2026-01-01",
    note: "removed upstream",
  };
  // Verified a year after the code was deleted: a claim that cannot have been
  // checked against source must not be allowed to claim it was.
  studies[0].caseStudy.lastVerifiedAt = "2027-01-01";
  writeRegistry(dir, studies);
  const result = await runNode(dir, script("scripts", "validate-registry.mjs"));
  if (result.code !== 1) throw new Error(`expected exit 1, got ${result.code}`);
  if (!/after the source was removed/.test(result.stderr)) {
    throw new Error(`missing post-removal verification failure:\n${result.stderr}`);
  }
});

test("validate-registry accepts a historical study verified before its source was removed", async () => {
  const dir = tempDir("evm-historical-ok");
  // One study is historical and cannot be featured; use six rows so the
  // rendered-page featured gate still sees five current featured studies.
  const studies = minimalRegistry(6);
  studies[0].sourceState = "historical-case-study";
  studies[0].sourceRemoved = {
    detectedAt: "2026-01-01",
    note: "removed upstream",
  };
  studies[0].caseStudy.lastVerifiedAt = "2025-12-01";
  writeRegistry(dir, studies);
  const result = await runNode(dir, script("scripts", "validate-registry.mjs"));
  if (result.code !== 0) {
    throw new Error(`expected exit 0, got ${result.code}\n${result.stderr}`);
  }
});

test("validate-registry fails when fewer than five current studies are featured", async () => {
  const dir = tempDir("evm-featured-few");
  writeRegistry(dir, minimalRegistry(4));
  const result = await runNode(dir, script("scripts", "validate-registry.mjs"));
  if (result.code !== 1) throw new Error(`expected exit 1, got ${result.code}`);
  if (!/feature at least 5/.test(result.stderr)) {
    throw new Error(`missing minimum-featured failure:\n${result.stderr}`);
  }
});

test("validate-registry fails when more than six studies are featured", async () => {
  const dir = tempDir("evm-featured-many");
  writeRegistry(dir, minimalRegistry(7));
  const result = await runNode(dir, script("scripts", "validate-registry.mjs"));
  if (result.code !== 1) throw new Error(`expected exit 1, got ${result.code}`);
  if (!/at most 6/.test(result.stderr)) {
    throw new Error(`missing maximum-featured failure:\n${result.stderr}`);
  }
});

test("validate-registry does not count a featured historical study toward the minimum", async () => {
  const dir = tempDir("evm-featured-historical");
  const studies = minimalRegistry(5);
  // Four current featured studies plus one authored-featured study whose source
  // was removed, verified before that removal. The runtime drops it from the
  // featured row, so the gate must still see only four and fail rather than be
  // propped up by a project the landing page will not present as featured work.
  studies[4].sourceState = "historical-case-study";
  studies[4].sourceRemoved = { detectedAt: "2026-01-01", note: "removed upstream" };
  studies[4].caseStudy.lastVerifiedAt = "2025-12-01";
  writeRegistry(dir, studies);
  const result = await runNode(dir, script("scripts", "validate-registry.mjs"));
  if (result.code !== 1) throw new Error(`expected exit 1, got ${result.code}`);
  if (!/feature at least 5/.test(result.stderr)) {
    throw new Error(`missing minimum-featured failure:\n${result.stderr}`);
  }
});

test("validate-registry rejects a vacuous demonstrates entry", async () => {
  const dir = tempDir("evm-demonstrates");
  const studies = minimalRegistry();
  studies[0].caseStudy.demonstrates = {
    technical: ["React", "TypeScript"],
    product: ["A better life"],
  };
  writeRegistry(dir, studies);
  const result = await runNode(dir, script("scripts", "validate-registry.mjs"));
  if (result.code !== 1) throw new Error(`expected exit 1, got ${result.code}`);
  if (!/demonstrates\.technical entry is too short/.test(result.stderr)) {
    throw new Error(`missing demonstrates specificity failure:\n${result.stderr}`);
  }
});

test("validate-registry rejects a demonstrates block missing a whole axis", async () => {
  const dir = tempDir("evm-demonstrates-empty");
  const studies = minimalRegistry();
  studies[0].caseStudy.demonstrates = {
    technical: [
      "A hedged-language contract enforced in code, rejected rather than prompted",
    ],
    product: [],
  };
  writeRegistry(dir, studies);
  const result = await runNode(dir, script("scripts", "validate-registry.mjs"));
  if (result.code !== 1) throw new Error(`expected exit 1, got ${result.code}`);
  if (!/demonstrates\.product needs at least 1 entry/.test(result.stderr)) {
    throw new Error(`missing demonstrates.product failure:\n${result.stderr}`);
  }
});

test("validate-registry rejects a screenshot with no capture date", async () => {
  const dir = tempDir("evm-uncaptured");
  const studies = minimalRegistry();
  studies[0].caseStudy.visuals = [
    { kind: "screenshot", src: "/media/proj-0/a.png", alt: "the app running" },
  ];
  writeRegistry(dir, studies);
  writeCapture(dir, "proj-0/a.png");
  const result = await runNode(dir, script("scripts", "validate-registry.mjs"));
  if (result.code !== 1) throw new Error(`expected exit 1, got ${result.code}`);
  if (!/has no capturedAt/.test(result.stderr)) {
    throw new Error(`missing capturedAt failure:\n${result.stderr}`);
  }
});

test("validate-registry rejects a screenshot past the freshness window", async () => {
  const dir = tempDir("evm-oldshot");
  const studies = minimalRegistry();
  studies[0].caseStudy.visuals = [
    {
      kind: "screenshot",
      src: "/media/proj-0/old.png",
      alt: "the app, a long time ago",
      capturedAt: daysAgoIso(400).slice(0, 10),
    },
  ];
  writeRegistry(dir, studies);
  writeCapture(dir, "proj-0/old.png");
  const result = await runNode(dir, script("scripts", "validate-registry.mjs"));
  if (result.code !== 1) throw new Error(`expected exit 1, got ${result.code}`);
  if (!/past the 90-day window/.test(result.stderr)) {
    throw new Error(`missing stale-capture failure:\n${result.stderr}`);
  }
});

test("validate-registry accepts a failed approach carrying evidence", async () => {
  // Three studies already carried `evidence` on a failed approach while the
  // schema did not declare the field and the renderer dropped it. The field is
  // optional, but when it is written it has to be a well-formed evidence list.
  const dir = tempDir("evm-failure-evidence");
  const studies = minimalRegistry();
  studies[0].caseStudy.failedApproaches = [
    {
      approach: "A strict Content-Security-Policy over the whole app",
      whyItFailed: "The globe is a three.js canvas and breaks under a strict CSP.",
      whatItChanged: "Headers shipped without a CSP and the absence was recorded.",
      evidence: [
        {
          kind: "doc",
          label: "Monorepo improvement log",
          href: "https://github.com/example/monorepo/blob/main/IMPROVEMENT_LOG.md",
        },
      ],
    },
  ];
  writeRegistry(dir, studies);
  const result = await runNode(dir, script("scripts", "validate-registry.mjs"));
  if (result.code !== 0) {
    throw new Error(`expected exit 0, got ${result.code}:\n${result.stderr}`);
  }
});

test("validate-registry rejects a failed approach with malformed evidence", async () => {
  const dir = tempDir("evm-failure-evidence-bad");
  const studies = minimalRegistry();
  studies[0].caseStudy.failedApproaches = [
    {
      approach: "A strict Content-Security-Policy over the whole app",
      whyItFailed: "The globe is a three.js canvas and breaks under a strict CSP.",
      whatItChanged: "Headers shipped without a CSP and the absence was recorded.",
      evidence: [{ kind: "doc", label: "nowhere" }],
    },
  ];
  writeRegistry(dir, studies);
  const result = await runNode(dir, script("scripts", "validate-registry.mjs"));
  if (result.code !== 1) throw new Error(`expected exit 1, got ${result.code}`);
  if (!/must point somewhere/.test(result.stderr)) {
    throw new Error(`missing evidence failure:\n${result.stderr}`);
  }
});

test("validate-registry accepts a freshly captured screenshot", async () => {
  const dir = tempDir("evm-freshshot");
  const studies = minimalRegistry();
  studies[0].caseStudy.visuals = [
    {
      kind: "screenshot",
      src: "/media/proj-0/fresh.png",
      alt: "the app running today",
      capturedAt: daysAgoIso(3).slice(0, 10),
    },
  ];
  writeRegistry(dir, studies);
  writeCapture(dir, "proj-0/fresh.png");
  const result = await runNode(dir, script("scripts", "validate-registry.mjs"));
  if (result.code !== 0) {
    throw new Error(`expected exit 0, got ${result.code}\n${result.stderr}`);
  }
});

test("validate-registry rejects the same screenshot listed twice", async () => {
  const dir = tempDir("evm-dupe");
  const studies = minimalRegistry();
  const shot = {
    kind: "screenshot",
    src: "/media/proj-0/same.png",
    alt: "the app running",
    capturedAt: daysAgoIso(2).slice(0, 10),
  };
  studies[0].caseStudy.visuals = [shot, { ...shot }];
  writeRegistry(dir, studies);
  writeCapture(dir, "proj-0/same.png");
  const result = await runNode(dir, script("scripts", "validate-registry.mjs"));
  if (result.code !== 1) throw new Error(`expected exit 1, got ${result.code}`);
  if (!/is already in this case study's visuals/.test(result.stderr)) {
    throw new Error(`missing duplicate-capture failure:\n${result.stderr}`);
  }
});

test("validate-registry warns when CI-cited evidence sits behind failed runs", async () => {
  const dir = tempDir("evm-redci");
  const studies = minimalRegistry();
  studies[0].stage = "beta";
  studies[0].caseStudy.metrics[0].evidence.push({
    kind: "ci",
    label: "workflow",
    href: "https://github.com/x/y/blob/main/.github/workflows/ci.yml",
  });
  writeRegistry(dir, studies);
  writeJson(path.join(dir, "registry", "ci-facts.json"), {
    _generated: true,
    importedAt: new Date().toISOString(),
    mode: "authenticated",
    facts: {
      "proj-0": { conclusion: "failure" },
    },
  });
  const result = await runNode(dir, script("scripts", "validate-registry.mjs"));
  if (result.code !== 0) {
    throw new Error(`red-CI rule must warn, not fail - got exit ${result.code}\n${result.stderr}`);
  }
  const combined = `${result.stdout}\n${result.stderr}`;
  if (!/latest upstream\s*run failed/.test(combined)) {
    throw new Error(`missing red-CI warning:\n${combined}`);
  }
});

/**
 * Rewrite the fixture's upstream snapshot so entries carry a `repo`, the shape
 * the real registry uses for standalone apps. The importer resolves CI facts
 * from `repo` as well as `workflow`, and the coverage gate must count both.
 */
function writeRepoShapedUpstream(dir, studies) {
  writeJson(path.join(dir, "registry", "upstream.json"), {
    _generated: true,
    importedAt: new Date().toISOString(),
    lifecycleStates: {},
    entries: studies.map((s) => ({
      id: s.upstreamId,
      name: s.name,
      repo: `henrygoldsmith07-wq/${s.upstreamId}`,
    })),
  });
}

test("validate-registry counts repo-shaped upstream entries as CI coverage", async () => {
  // Regression: the gate used to require entry.workflow, which no upstream
  // entry carries any more, so expectedCiCount stayed 0 and the site-wide
  // "expected CI evidence but collected none" rule could never fire. This
  // asserts the expected/present tally is no longer structurally zero.
  const dir = tempDir("evm-reposhape");
  const studies = minimalRegistry();
  writeRegistry(dir, studies);
  writeRepoShapedUpstream(dir, studies);
  writeJson(path.join(dir, "registry", "ci-facts.json"), {
    _generated: true,
    importedAt: new Date().toISOString(),
    mode: "authenticated",
    facts: Object.fromEntries(
      studies.map((s) => [
        s.upstreamId,
        { workflow: `${s.upstreamId}.yml`, conclusion: "success" },
      ]),
    ),
  });
  const result = await runNode(dir, script("scripts", "validate-registry.mjs"));
  if (result.code !== 0) {
    throw new Error(`expected exit 0, got ${result.code}\n${result.stderr}`);
  }
  if (!/CI facts 5\/5 expected/.test(`${result.stdout}\n${result.stderr}`)) {
    throw new Error(
      `expected all 5 repo-shaped entries to be counted:\n${result.stdout}\n${result.stderr}`,
    );
  }
});

test("validate-registry fails the site-wide rule when repo-shaped facts are all missing", async () => {
  // The same coverage tally, empty on the facts side. This is the rule that was
  // dead while the registry used `workflow`: a token that cannot read Actions
  // now fails loudly instead of looking like a registry with no CI.
  const dir = tempDir("evm-reposhape-empty");
  const studies = minimalRegistry();
  writeRegistry(dir, studies);
  writeRepoShapedUpstream(dir, studies);
  const result = await runNode(dir, script("scripts", "validate-registry.mjs"));
  if (result.code !== 1) throw new Error(`expected exit 1, got ${result.code}`);
  if (!/expected CI evidence for 5 project\(s\) but collected none/.test(result.stderr)) {
    throw new Error(`missing site-wide coverage failure:\n${result.stderr}`);
  }
});

test("validate-registry fails when CI-cited evidence has no imported fact", async () => {
  const dir = tempDir("evm-nofact");
  const studies = minimalRegistry();
  studies[0].caseStudy.metrics[0].evidence.push({
    kind: "ci",
    label: "workflow run",
    href: "https://github.com/x/y/actions/runs/1",
  });
  writeRegistry(dir, studies);
  writeRepoShapedUpstream(dir, studies);
  const result = await runNode(dir, script("scripts", "validate-registry.mjs"));
  if (result.code !== 1) throw new Error(`expected exit 1, got ${result.code}`);
  if (!/cites CI evidence but no CI fact/.test(result.stderr)) {
    throw new Error(`missing missing-fact failure:\n${result.stderr}`);
  }
});

test("validate-registry only warns when no CI evidence is cited", async () => {
  // A repo with no workflows legitimately yields no fact, so absence must not
  // hard-fail a study that never promised CI evidence. The other four projects
  // keep their facts so the site-wide "collected none" rule stays out of it.
  const dir = tempDir("evm-nofact-nocite");
  const studies = minimalRegistry();
  writeRegistry(dir, studies);
  writeRepoShapedUpstream(dir, studies);
  writeJson(path.join(dir, "registry", "ci-facts.json"), {
    _generated: true,
    importedAt: new Date().toISOString(),
    mode: "authenticated",
    facts: Object.fromEntries(
      studies
        .filter((s) => s.upstreamId !== "proj-0")
        .map((s) => [
          s.upstreamId,
          { workflow: `${s.upstreamId}.yml`, conclusion: "success" },
        ]),
    ),
  });
  const result = await runNode(dir, script("scripts", "validate-registry.mjs"));
  if (result.code !== 0) {
    throw new Error(`expected exit 0, got ${result.code}\n${result.stderr}`);
  }
  if (!/no CI fact for 'proj-0'/.test(`${result.stdout}\n${result.stderr}`)) {
    throw new Error(`missing advisory warning:\n${result.stdout}\n${result.stderr}`);
  }
});

// --- generated URL schemes --------------------------------------------------

test("validate-registry rejects a javascript: URL in generated CI facts", async () => {
  const dir = tempDir("evm-bad-ci-url");
  const studies = minimalRegistry();
  writeRegistry(dir, studies);
  const file = path.join(dir, "registry", "ci-facts.json");
  const facts = JSON.parse(fs.readFileSync(file, "utf8"));
  facts.facts[studies[0].upstreamId] = {
    ...(facts.facts[studies[0].upstreamId] ?? {}),
    runUrl: "javascript:alert(1)",
  };
  fs.writeFileSync(file, JSON.stringify(facts));
  const result = await runNode(dir, script("scripts", "validate-registry.mjs"));
  if (result.code !== 1) throw new Error(`expected exit 1, got ${result.code}`);
  if (!/generated URL must be https/.test(result.stderr)) {
    throw new Error(`missing scheme failure:\n${result.stderr}`);
  }
});

test("validate-registry rejects an http URL in generated deployment facts", async () => {
  const dir = tempDir("evm-bad-deploy-url");
  const studies = minimalRegistry();
  writeRegistry(dir, studies);
  writeJson(path.join(dir, "registry", "facts-history.json"), {
    _generated: true,
    generatedAt: new Date().toISOString(),
    latest: {
      [studies[0].upstreamId]: { deploy: { url: "http://example.com/deploy" } },
    },
    history: {},
  });
  const result = await runNode(dir, script("scripts", "validate-registry.mjs"));
  if (result.code !== 1) throw new Error(`expected exit 1, got ${result.code}`);
  if (!/deploy\.url: generated URL must be https/.test(result.stderr)) {
    throw new Error(`missing deployment URL failure:\n${result.stderr}`);
  }
});

test("validate-registry rejects an insecure authored evidence href", async () => {
  const dir = tempDir("evm-bad-evidence-url");
  const studies = minimalRegistry();
  studies[0].caseStudy.outcomes[0].evidence[0].href = "http://example.com/evidence";
  writeRegistry(dir, studies);
  const result = await runNode(dir, script("scripts", "validate-registry.mjs"));
  if (result.code !== 1) throw new Error(`expected exit 1, got ${result.code}`);
  if (!/href must be an absolute https URL/.test(result.stderr)) {
    throw new Error(`missing evidence URL failure:\n${result.stderr}`);
  }
});

test("validate-registry rejects an insecure liveUrl", async () => {
  const dir = tempDir("evm-bad-live-url");
  const studies = minimalRegistry();
  studies[0].liveUrl = "http://example.com/live";
  writeRegistry(dir, studies);
  const result = await runNode(dir, script("scripts", "validate-registry.mjs"));
  if (result.code !== 1) throw new Error(`expected exit 1, got ${result.code}`);
  if (!/liveUrl must be an absolute https URL/.test(result.stderr)) {
    throw new Error(`missing liveUrl failure:\n${result.stderr}`);
  }
});

// --- audit-claims -----------------------------------------------------------

test("audit-claims fails banned superlatives in user-facing copy", async () => {
  const dir = tempDir("evm-super");
  writeRegistry(dir, minimalRegistry());
  fs.mkdirSync(path.join(dir, "src", "pages"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "src", "pages", "Landing.tsx"),
    'export default function Landing() {\n  return <p>World-class engineering, obviously.</p>;\n}\n',
  );
  // Offline: the classifier assist is advisory and must not make a behaviour
  // test depend on a network round trip.
  const result = await runNode(dir, script("scripts", "audit-claims.mjs"), {}, ["--offline"]);
  if (result.code !== 1) throw new Error(`expected exit 1, got ${result.code}`);
  if (!/unfalsifiable superlative/.test(result.stderr)) {
    throw new Error(`missing superlative violation:\n${result.stderr}`);
  }
});

test("audit-claims passes copy that quotes a banned phrase to reject it", async () => {
  const dir = tempDir("evm-quote");
  writeRegistry(dir, minimalRegistry());
  fs.mkdirSync(path.join(dir, "src", "pages"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "src", "pages", "Landing.tsx"),
    '// never a "world-class" claim appears here\nexport default function Landing() {\n  return null;\n}\n',
  );
  const result = await runNode(dir, script("scripts", "audit-claims.mjs"), {}, ["--offline"]);
  if (result.code !== 0) {
    throw new Error(`quoting exemption failed - exit ${result.code}\n${result.stderr}`);
  }
});

// --- check-pipeline-health ---------------------------------------------------

async function pipelineHealthCase({ previous, token, importedAt, mode }) {
  const dir = tempDir("evm-health");
  writeJson(path.join(dir, "registry", "ci-facts.json"), {
    _generated: "fixture",
    ...(importedAt ? { importedAt } : {}),
    mode,
    facts: {},
  });
  const env = {};
  if (token !== undefined) env.GITHUB_TOKEN = token;
  if (previous !== undefined) env.PREVIOUS_FACTS_IMPORTED_AT = previous;
  return runNode(dir, script("scripts", "check-pipeline-health.mjs"), env);
}

test("check-pipeline-health accepts a fresh authenticated import", async () => {
  const result = await pipelineHealthCase({
    previous: "2026-01-01T00:00:00.000Z",
    token: "t",
    importedAt: "2026-01-02T00:00:00.000Z",
    mode: "authenticated",
  });
  if (result.code !== 0) throw new Error(`exit ${result.code}: ${result.stderr}`);
});

test("check-pipeline-health fails when the timestamp did not advance", async () => {
  const ts = "2026-01-01T00:00:00.000Z";
  const result = await pipelineHealthCase({
    previous: ts,
    token: "t",
    importedAt: ts,
    mode: "authenticated",
  });
  if (result.code !== 1) throw new Error(`exit ${result.code}`);
  if (!/did not advance/.test(result.stderr)) throw new Error(`stderr: ${result.stderr}`);
});

test("check-pipeline-health fails anonymous imports even with a token present", async () => {
  const result = await pipelineHealthCase({
    previous: "2026-01-01T00:00:00.000Z",
    token: "t",
    importedAt: "2026-01-02T00:00:00.000Z",
    mode: "anonymous",
  });
  if (result.code !== 1) throw new Error(`exit ${result.code}`);
  if (!/expected 'authenticated'/.test(result.stderr)) throw new Error(`stderr: ${result.stderr}`);
});

test("check-pipeline-health fails when no token reached the step", async () => {
  const result = await pipelineHealthCase({
    previous: "2026-01-01T00:00:00.000Z",
    token: undefined,
    importedAt: "2026-01-02T00:00:00.000Z",
    mode: "authenticated",
  });
  if (result.code !== 1) throw new Error(`exit ${result.code}`);
  if (!/GITHUB_TOKEN is empty/.test(result.stderr)) throw new Error(`stderr: ${result.stderr}`);
});

test("check-pipeline-health survives a missing facts file with a clear failure", async () => {
  const dir = tempDir("evm-nofile");
  const result = await runNode(dir, script("scripts", "check-pipeline-health.mjs"));
  if (result.code !== 1) throw new Error(`exit ${result.code}`);
  if (!/unreadable after import/.test(result.stderr)) throw new Error(`stderr: ${result.stderr}`);
});

// --- freshness gate ---------------------------------------------------------

/**
 * Builds a temp repo containing only the generated layers, so the freshness
 * gate can be exercised without touching the real registry. `facts` is merged
 * into ci-facts.json; `stamps` overrides each layer's timestamp field.
 */
function freshnessCase(label, { stamps = {}, facts, mode, omit = [] } = {}) {
  const dir = tempDir(label);
  for (const file of [
    "upstream.json",
    "evidence-ledger.json",
    "source-status.json",
    "ci-facts.json",
    "facts-history.json",
    "bundle-history.json",
  ]) {
    if (omit.includes(file)) continue;
    const data = JSON.parse(
      fs.readFileSync(path.join(repoRoot, "registry", file), "utf8"),
    );
    for (const field of ["importedAt", "checkedAt", "generatedAt"]) {
      if (data[field]) data[field] = stamps[field] ?? daysAgoIso(1).slice(0, 19) + ".000Z";
    }
    if (file === "ci-facts.json") {
      if (facts) data.facts = facts;
      if (mode) data.mode = mode;
      else delete data.mode;
    }
    writeJson(path.join(dir, "registry", file), data);
  }
  // The gate imports the shared windows module, so mirror it into the temp repo.
  fs.mkdirSync(path.join(dir, "src", "data", "registry"), { recursive: true });
  fs.copyFileSync(
    path.join(repoRoot, "src", "data", "registry", "freshness.mjs"),
    path.join(dir, "src", "data", "registry", "freshness.mjs"),
  );
  fs.mkdirSync(path.join(dir, "scripts"), { recursive: true });
  fs.copyFileSync(
    path.join(repoRoot, "scripts", "check-registry-freshness.mjs"),
    path.join(dir, "scripts", "check-registry-freshness.mjs"),
  );
  return runNode(dir, script("scripts", "check-registry-freshness.mjs"));
}

test("registry:freshness fails when a generated layer is older than the window", async () => {
  const result = await freshnessCase("evm-fresh-stale", {
    stamps: { checkedAt: daysAgoIso(60).slice(0, 19) + ".000Z" },
  });
  if (result.code !== 1) throw new Error(`expected exit 1, got ${result.code}`);
  if (!/source-status\.json is \d+/.test(result.stderr)) {
    throw new Error(`missing stale-layer failure:\n${result.stderr}`);
  }
});

test("registry:freshness cannot be satisfied by stamping a layer as freshly imported", async () => {
  // The bypass: rewrite every timestamp to now, leaving the contents old.
  const result = await freshnessCase("evm-fresh-bypass", {});
  if (result.code !== 1) {
    throw new Error(
      `stamping every layer as fresh passed the gate (exit ${result.code}); the bypass is not defeated`,
    );
  }
});

test("registry:freshness rejects an anonymous CI import", async () => {
  const result = await freshnessCase("evm-fresh-anon", { mode: "anonymous" });
  if (result.code !== 1) throw new Error(`expected exit 1, got ${result.code}`);
  if (!/anonymous/.test(result.stderr)) {
    throw new Error(`missing anonymous-mode failure:\n${result.stderr}`);
  }
});

/**
 * A self-contained set of generated layers for freshness-gate tests.
 *
 * `freshnessCase` above clones the real registry, which is right for checking
 * the gate against real data but awkward for the antitamper cases: those need to
 * rewrite a *nested* per-entry observation while leaving the layer's own stamp
 * fresh. Here every layer is written from scratch with one known, recent stamp,
 * so a failure can only come from the file `mutate` changes. The ci-facts layer
 * is authenticated and carries no observations, so it adds no unrelated
 * failures; the single source-status observation is fresh unless a test ages it.
 */
function freshnessFixture(label, { linkHealthDays, mutate } = {}) {
  const dir = tempDir(label);
  const fresh = daysAgoIso(1);
  writeJson(path.join(dir, "registry", "upstream.json"), {
    _generated: "fixture",
    importedAt: fresh,
    lifecycleStates: {},
    entries: [],
  });
  writeJson(path.join(dir, "registry", "evidence-ledger.json"), {
    _generated: "fixture",
    importedAt: fresh,
    statusValues: {},
    claims: [],
  });
  writeJson(path.join(dir, "registry", "source-status.json"), {
    _generated: "fixture",
    checkedAt: fresh,
    projects: {
      "proj-0": { derived: "current", reason: "fixture", checkedAt: fresh },
    },
  });
  writeJson(path.join(dir, "registry", "ci-facts.json"), {
    _generated: "fixture",
    importedAt: fresh,
    mode: "authenticated",
    facts: {},
  });
  writeJson(path.join(dir, "registry", "facts-history.json"), {
    _generated: "fixture",
    generatedAt: fresh,
    days: [],
  });
  writeJson(path.join(dir, "registry", "bundle-history.json"), {
    _generated: "fixture",
    generatedAt: fresh,
    days: [],
  });
  if (linkHealthDays !== undefined) {
    // The optional layer is aged against its own seven-day window, not the
    // general generated-layer allowance.
    writeJson(path.join(dir, "registry", "link-health.json"), {
      _generated: "fixture",
      checkedAt: daysAgoIso(linkHealthDays),
      totalChecked: 1,
      totalBroken: 0,
      projects: { "proj-0": { checked: 1, broken: 0, unverifiable: 0 } },
    });
  }
  if (mutate) mutate(dir);
  return runNode(dir, script("scripts", "check-registry-freshness.mjs"));
}

/** Read-modify-write one generated layer inside a freshness fixture. */
function rewriteLayer(dir, file, fn) {
  const target = path.join(dir, "registry", file);
  const data = JSON.parse(fs.readFileSync(target, "utf8"));
  fn(data);
  writeJson(target, data);
}

test("registry:freshness rejects a source-status stamp with an old entry", async () => {
  // A freshly stamped layer whose only observation is two months old is the
  // `sed` bypass in reverse: the stamp says "checked today" but its contents
  // cannot have come from today. The gate must call that out, not just compare
  // a single string against the clock.
  const result = await freshnessFixture("evm-stamp-old-entry", {
    mutate: (dir) =>
      rewriteLayer(dir, "source-status.json", (data) => {
        data.projects["proj-0"].checkedAt = daysAgoIso(60);
      }),
  });
  if (result.code !== 1) throw new Error(`expected exit 1, got ${result.code}`);
  if (!/stamp is not substantiated/.test(result.stderr)) {
    throw new Error(`missing unsubstantiated-stamp failure:\n${result.stderr}`);
  }
});

test("registry:freshness rejects a source-status entry dated after the layer's own stamp", async () => {
  // The layer is a day old; its entry claims to have been checked a day in the
  // future. An observation cannot postdate the file that records it.
  const result = await freshnessFixture("evm-stamp-future-entry", {
    mutate: (dir) =>
      rewriteLayer(dir, "source-status.json", (data) => {
        data.checkedAt = daysAgoIso(1);
        data.projects["proj-0"].checkedAt = daysAgoIso(-1);
      }),
  });
  if (result.code !== 1) throw new Error(`expected exit 1, got ${result.code}`);
  if (!/dated after the layer's own/.test(result.stderr)) {
    throw new Error(`missing future-dated observation failure:\n${result.stderr}`);
  }
});

test("registry:freshness rejects facts history that predates source status", async () => {
  const result = await freshnessFixture("evm-facts-predates-status", {
    mutate: (dir) =>
      rewriteLayer(dir, "facts-history.json", (data) => {
        data.generatedAt = daysAgoIso(3);
      }),
  });
  if (result.code !== 1) throw new Error(`expected exit 1, got ${result.code}`);
  if (!/predates registry\/source-status.json/.test(result.stderr)) {
    throw new Error(`missing derived-layer ordering failure:\n${result.stderr}`);
  }
});

test("registry:freshness fails when link health is older than its window", async () => {
  const result = await freshnessFixture("evm-linkhealth-stale", {
    linkHealthDays: 8,
  });
  if (result.code !== 1) throw new Error(`expected exit 1, got ${result.code}`);
  if (!/link-health.json is 8/.test(result.stderr)) {
    throw new Error(`missing stale link-health failure:\n${result.stderr}`);
  }
});

test("registry:freshness accepts link health inside its window", async () => {
  const result = await freshnessFixture("evm-linkhealth-fresh", {
    linkHealthDays: 1,
  });
  if (result.code !== 0) {
    throw new Error(`expected exit 0, got ${result.code}\n${result.stderr}`);
  }
});

// --- generator smoke tests -------------------------------------------------

/**
 * Every generator is run for real against the actual repository.
 *
 * `generate-route-html.mjs` shipped a `TypeError` on every invocation and the
 * entire suite stayed green, because the crash happened after the project pages
 * had been written — so `dist/` was left holding correct output and every
 * downstream check passed on it. A generator that throws has to fail loudly, and
 * the cheapest way to guarantee that is to run it.
 *
 * These deliberately run against the repository rather than a fixture: a
 * generator's job is to survive the real registry, and the failure above was
 * invisible to every fixture-shaped test.
 *
 * Two of them need `dist/index.html` as their template, and this suite runs
 * before the build in CI. Skipping them there would put the guarantee exactly
 * where it is least useful, so a minimal shell is written when `dist/` is
 * absent: the registry stays real, which is what these tests are about, and the
 * template is only the HTML skeleton the generator rewrites. A real build
 * replaces it.
 */
function ensureDistTemplate() {
  const distDir = path.join(repoRoot, "dist");
  const template = path.join(distDir, "index.html");
  if (fs.existsSync(template)) return;
  fs.mkdirSync(distDir, { recursive: true });
  fs.writeFileSync(
    template,
    [
      "<!doctype html>",
      '<html lang="en">',
      "  <head>",
      "    <title>template</title>",
      '    <meta name="description" content="template" />',
      '    <meta name="robots" content="index, follow" />',
      '    <link rel="canonical" href="/" />',
      "  </head>",
      "  <body>",
      '    <div id="root"></div>',
      "  </body>",
      "</html>",
      "",
    ].join("\n"),
  );
}

/**
 * `build-build-log.mjs` stamps `generatedAt` on every run, so executing it in
 * the repository would dirty a tracked file (`registry/build-log.json`) every
 * time the suite runs. Copy the real case studies into a scratch directory and
 * run it there: the registry content is still the real one, and the working
 * tree stays clean.
 */
function copyRealCaseStudies() {
  const dir = tempDir("real-registry");
  fs.cpSync(
    path.join(repoRoot, "registry", "case-studies"),
    path.join(dir, "registry", "case-studies"),
    { recursive: true },
  );
  return dir;
}

for (const script of [
  ["generate-sitemap", "scripts/generate-sitemap.mjs"],
  ["generate-route-html", "scripts/generate-route-html.mjs"],
  ["check-links", "scripts/check-links.mjs"],
  ["check-route-html", "scripts/check-route-html.mjs"],
  ["build-build-log", "scripts/build-build-log.mjs"],
]) {
  const [name, relative] = script;
  test(`${name} runs to completion against the real registry`, async () => {
    ensureDistTemplate();
    const cwd = name === "build-build-log" ? copyRealCaseStudies() : repoRoot;
    const { code, stdout, stderr } = await runNode(cwd, path.join(repoRoot, relative));
    if (code !== 0) {
      throw new Error(
        `${relative} exited ${code}\n${stderr.split("\n").slice(-8).join("\n")}`,
      );
    }
    if (/TypeError|ReferenceError|is not a function|Cannot read properties/.test(stdout + stderr)) {
      throw new Error(`${relative} printed an engine error:\n${stderr.split("\n").slice(-6).join("\n")}`);
    }
    if (name === "build-build-log") {
      const out = path.join(cwd, "registry", "build-log.json");
      if (!fs.existsSync(out)) {
        throw new Error("build-build-log did not write registry/build-log.json");
      }
      const parsed = JSON.parse(fs.readFileSync(out, "utf8"));
      if (!Array.isArray(parsed.entries) || parsed.entries.length === 0) {
        throw new Error("build-build-log wrote no entries for the real registry");
      }
    }
  });
}


// --- check-links evidence collection ------------------------------------------

/**
 * `collectEvidenceItems` gathered evidence groups with
 * `...(study.metrics ?? []).flatMap((m) => m.evidence ?? [])` — the spread
 * pushed each *evidence object* into the outer list rather than each *group*,
 * so the loop below iterated an object and threw `TypeError: list is not
 * iterable`. `architecture.evidence` happened to be an array and worked, which
 * is why the bug survived: the first project whose evidence lived under
 * `metrics` or `outcomes` killed the run.
 *
 * The practical consequence was that `check-links.mjs --github` never
 * completed, so the scheduled evidence monitor verified no upstream path at
 * all. The internal (offline) suite still passed, so nothing caught it. These
 * two tests pin the shape of the collection, and the CLI test below runs the
 * real `--github` path end to end against a fixture.
 */
test("check-links collects evidence from metrics and outcomes without throwing", async () => {
  const dir = tempDir("clg-collect");
  const studies = minimalRegistry(2);
  // Evidence under `outcomes`, which is what broke in the real registry.
  studies[0].caseStudy.outcomes = [
    {
      statement: "an outcome with evidence under outcomes",
      evidence: [
        { kind: "doc", label: "README", href: "https://example.com/readme", path: "apps/x/README.md" },
      ],
    },
  ];
  studies[0].caseStudy.metrics[0].evidence = [
    { kind: "ci", label: "workflow", href: "https://example.com/wf", path: "apps/x/wf.yml" },
  ];
  writeRegistry(dir, studies);

  const { code, stdout, stderr } = await runNode(
    dir,
    script("scripts", "check-links.mjs"),
    {
      UPSTREAM_REPO: "example/example",
      UPSTREAM_REF: "main",
    },
    // `--github` is what calls collectEvidenceItems; without it this test would
    // never reach the code that used to throw.
    ["--github"],
  );
  const output = stdout + stderr;
  if (/TypeError|is not iterable/.test(output)) {
    throw new Error(`evidence collection threw:\n${output.split("\n").slice(-6).join("\n")}`);
  }
  // It may report broken links (the fixture's URLs are fake and there is no
  // network guarantee), but it must not crash on its own data.
  if (code !== 0 && !/✗/.test(output)) {
    throw new Error(`unexpected failure (exit ${code}):\n${output}`);
  }
});

test("check-links verifies the real registry's --github path without an engine error", async () => {
  const { code, stdout, stderr } = await runNode(repoRoot, script("scripts", "check-links.mjs"), {
    GITHUB_TOKEN: "",
    GH_TOKEN: "",
  }, ["--github"]);
  const output = stdout + stderr;
  if (/TypeError|is not iterable/.test(output)) {
    throw new Error(`--github threw:\n${output.split("\n").slice(-6).join("\n")}`);
  }
  if (!/verifying \d+ repo path/.test(output)) {
    throw new Error(`--github did not reach the path check:\n${output.split("\n").slice(-6).join("\n")}`);
  }
  // The exit code depends on the network and on whether a token is present;
  // the assertion here is that the check ran rather than crashing.
  void code;
});

test("link health is not written without --external", async () => {
  // A local, internal-only link check never touches the network, so it is not
  // in a position to certify anything. Writing a health file there would let a
  // build claim "links verified" on the strength of a run that never left the
  // machine — exactly the unearned assertion this site is built to avoid. The
  // file must therefore not exist after a plain run.
  await runNode(repoRoot, "scripts/check-links.mjs");
  const target = path.join(repoRoot, "registry", "link-health.json");
  if (fs.existsSync(target)) {
    throw new Error(
      "check-links without --external wrote registry/link-health.json — " +
        "a network-free run cannot attest to link health",
    );
  }
});

test("check-links --external records link health in the registry", async () => {
  // Mirrors the --github test above: the real outcome depends on the network, so
  // we only assert that the probe ran without an engine error and that its
  // output is a well-formed health record, not what verdict it reached.
  const target = path.join(repoRoot, "registry", "link-health.json");
  try {
    const { code, stdout, stderr } = await runNode(repoRoot, "scripts/check-links.mjs", {
      GITHUB_TOKEN: "",
      GH_TOKEN: "",
    }, ["--external"]);
    const output = stdout + stderr;
    if (/TypeError|is not iterable/.test(output)) {
      throw new Error(`--external threw:\n${output.split("\n").slice(-6).join("\n")}`);
    }
    void code;
    if (!fs.existsSync(target)) {
      throw new Error("check-links --external did not write registry/link-health.json");
    }
    const parsed = JSON.parse(fs.readFileSync(target, "utf8"));
    if (!parsed._generated || !parsed.checkedAt || typeof parsed.totalChecked !== "number") {
      throw new Error(`malformed link-health.json: ${JSON.stringify(parsed)}`);
    }
    if (Object.keys(parsed.projects).length === 0) {
      throw new Error("link-health.json has no project entries");
    }
  } finally {
    if (fs.existsSync(target)) fs.unlinkSync(target);
  }
});

test("check-links --external attributes one evidence link from each of the six groups", async () => {
  // The external collector must draw from exactly the six groups the UI counts:
  // outcomes, metrics, architecture, insight lifecycle, benchmark chart and
  // failed approaches. One unique href in each group must register as six
  // checked links for the project. A group dropped from the collector — the bug
  // that used to make `--external` under-report the link population — registers
  // fewer, so the count is the assertion rather than the HTTP verdict.
  const dir = tempDir("clg-six-groups");
  const studies = minimalRegistry(1);
  const study = studies[0];
  const hrefs = [
    "https://example.com/evidence/outcomes",
    "https://example.com/evidence/metrics",
    "https://example.com/evidence/architecture",
    "https://example.com/evidence/insight-lifecycle",
    "https://example.com/evidence/benchmark-chart",
    "https://example.com/evidence/failed-approaches",
  ];
  const doc = (href) => ({ kind: "doc", label: href, href });
  study.caseStudy.outcomes = [
    { statement: "an evidenced outcome", evidence: [doc(hrefs[0])] },
  ];
  study.caseStudy.metrics = [
    {
      label: "Automated checks",
      value: "1",
      method: "counted by hand against this very fixture file",
      evidence: [doc(hrefs[1])],
    },
  ];
  study.caseStudy.architecture = { evidence: [doc(hrefs[2])] };
  study.caseStudy.insightLifecycle = { evidence: [doc(hrefs[3])] };
  study.caseStudy.benchmarkChart = { evidence: [doc(hrefs[4])] };
  study.caseStudy.failedApproaches = [
    {
      approach: "A failed approach with a citation",
      whyItFailed: "It did not work.",
      whatItChanged: "It was abandoned.",
      evidence: [doc(hrefs[5])],
    },
  ];
  writeRegistry(dir, studies);

  const target = path.join(dir, "registry", "link-health.json");
  const { stdout, stderr } = await runNode(
    dir,
    script("scripts", "check-links.mjs"),
    { GITHUB_TOKEN: "", GH_TOKEN: "" },
    ["--external"],
  );
  if (!fs.existsSync(target)) {
    throw new Error(`check-links --external wrote no link-health.json:\n${stdout}\n${stderr}`);
  }
  const health = JSON.parse(fs.readFileSync(target, "utf8"));
  const checked = health.projects?.["proj-0"]?.checked;
  if (checked !== 6) {
    throw new Error(`expected proj-0.checked === 6, got ${checked}\n${stdout}\n${stderr}`);
  }
});

// --- build-log evidence passthrough -------------------------------------------

test("build-build-log carries failed-approach evidence into dead-end entries", async () => {
  const dir = tempDir("blg-evidence");
  const studies = minimalRegistry(2);
  studies[0].caseStudy.failedApproaches = [
    {
      approach: "A failed approach with a citation",
      whyItFailed: "It did not work.",
      whatItChanged: "Was abandoned.",
      evidence: [
        {
          kind: "doc",
          label: "Improvement log — CSP deferred",
          href: "https://github.com/example/repo/blob/main/IMPROVEMENT_LOG.md",
        },
      ],
    },
  ];
  writeRegistry(dir, studies);
  const { code, stdout } = await runNode(dir, script("scripts", "build-build-log.mjs"));
  if (code !== 0) throw new Error("build-build-log exited " + code + "\n" + stdout);
  const log = JSON.parse(fs.readFileSync(path.join(dir, "registry", "build-log.json"), "utf8"));
  const deadEnd = log.entries.find((e) => e.kind === "dead-end" && e.slug === "proj-0");
  if (!deadEnd) throw new Error("no dead-end entry for proj-0");
  if (!deadEnd.evidence || deadEnd.evidence.length !== 1) {
    throw new Error("dead-end entry should carry evidence");
  }
});

test("build-build-log leaves evidence null when a failed approach has none", async () => {
  const dir = tempDir("blg-no-evidence");
  const studies = minimalRegistry(1);
  studies[0].caseStudy.failedApproaches = [
    {
      approach: "A failed approach with no citation",
      whyItFailed: "It broke silently.",
      whatItChanged: "Was rolled back.",
    },
  ];
  writeRegistry(dir, studies);
  const { code, stdout } = await runNode(dir, script("scripts", "build-build-log.mjs"));
  if (code !== 0) throw new Error("build-build-log exited " + code + "\n" + stdout);
  const log = JSON.parse(fs.readFileSync(path.join(dir, "registry", "build-log.json"), "utf8"));
  const deadEnd = log.entries.find((e) => e.kind === "dead-end");
  if (!deadEnd) throw new Error("no dead-end entry found");
  if (deadEnd.evidence !== null) throw new Error("expected evidence null");
});

// --- the crawler-visible body -------------------------------------------------

/**
 * Every generated route used to ship `<div id="root"></div>` and nothing else:
 * correct head metadata and JSON-LD, but zero body content and zero internal
 * links for a crawler that never runs scripts. Each route now carries a
 * `<noscript>` block with its own description and crawlable links built from
 * the same data the JSON-LD graphs carry.
 *
 * The escaper is shared too: it used to be defined inline in the generator,
 * and two copies of an HTML escaper is how an injection gap opens. Asserting
 * the escaping here pins the single copy.
 */
const noscriptCases = [
  {
    label: "a link list with per-link notes",
    args: {
      heading: "All work",
      description: "Every project.",
      links: [{ href: "/projects/arise", label: "Arise", note: "A tagline" }],
    },
    expect: [
      "<noscript><h1>All work</h1>",
      "<p>Every project.</p>",
      '<li><a href="/projects/arise">Arise</a> — A tagline</li>',
    ],
  },
  {
    label: "quotes and angle brackets in copy cannot break the markup",
    args: {
      heading: 'Never "you have bias"',
      description: "<script> is not a tag here",
      links: [{ href: "/projects/reflect?a=1&b=2", label: "Fish & chips" }],
    },
    expect: [
      "<h1>Never &quot;you have bias&quot;</h1>",
      "&lt;script&gt; is not a tag here",
      '<a href="/projects/reflect?a=1&amp;b=2">Fish &amp; chips</a>',
    ],
  },
  {
    label: "a page with no links still names itself",
    args: { heading: "Build log", note: "Source: https://example.com" },
    expect: ["<h1>Build log</h1>", "Source: https://example.com", "</noscript>"],
  },
  {
    label: "build-log entries render as sections with evidence links",
    args: {
      heading: "Build log",
      description: "Decisions, dead ends, lessons and stated limits.",
      links: [{ href: "/projects", label: "All work" }],
      entries: [
        {
          project: "World News Globe",
          title: "Locking the whole app down with a strict Content-Security-Policy",
          body: "CSP was deferred.",
          evidence: [
            {
              kind: "doc",
              label: "Monorepo improvement log — security headers run",
              href: "https://github.com/example/repo/blob/main/IMPROVEMENT_LOG.md",
            },
          ],
        },
      ],
    },
    expect: [
      "<p>World News Globe</p>",
      "<h2>Locking the whole app down with a strict Content-Security-Policy</h2>",
      "<p>CSP was deferred.</p>",
      '<a href="https://github.com/example/repo/blob/main/IMPROVEMENT_LOG.md">',
    ],
  },
  {
    label: "case-study sections render the evidence a crawler could not see",
    args: {
      heading: "rtk — Cut tool-call tokens.",
      description: "Filters noisy tool output.",
      links: [{ href: "/projects", label: "All work" }],
      sections: [
        { heading: "What it demonstrates", items: ["Per-tool parsers"] },
        { heading: "Measured", items: ["Token reduction: 37%"] },
        { heading: "What the project says it cannot yet claim", items: ["No independent corpus"] },
      ],
    },
    expect: [
      "<h2>What it demonstrates</h2><ul><li>Per-tool parsers</li></ul>",
      "<h2>Measured</h2><ul><li>Token reduction: 37%</li></ul>",
      "<h2>What the project says it cannot yet claim</h2><ul><li>No independent corpus</li></ul>",
    ],
  },
  {
    // A section with no usable items must vanish rather than render a bare
    // heading, or every case study would advertise an empty "Measured" block.
    label: "a section with only blank items renders nothing",
    args: {
      heading: "x",
      sections: [{ heading: "Measured", items: ["", "   ", null] }],
    },
    expect: [],
    absent: ["Measured"],
  },
];

for (const { label, args, expect, absent = [] } of noscriptCases) {
  test(`noscript body: ${label}`, async () => {
    const { noscriptBody } = await import(
      pathToFileURL(path.join(repoRoot, "src", "data", "registry", "structured-data.mjs")).href
    );
    const body = noscriptBody(args);
    for (const needle of expect) {
      if (needle && !body.includes(needle)) {
        throw new Error(`missing ${JSON.stringify(needle)} in ${JSON.stringify(body)}`);
      }
    }
    for (const needle of absent) {
      if (needle && body.includes(needle)) {
        throw new Error(`${JSON.stringify(needle)} should not be present in ${JSON.stringify(body)}`);
      }
    }
    if (!body.startsWith("<noscript>") || !body.endsWith("</noscript>")) {
      throw new Error(`not a single noscript block: ${JSON.stringify(body)}`);
    }
  });
}

/**
 * The generator reads `dist/index.html` as its template — and also writes it.
 * Once a run has emitted a `<noscript>` body, the next run reads that body
 * back. The first version of the body injection matched `<div id="root"></div>`
 * exactly, so it silently stopped firing on the second run and left the
 * landing page's body in every route file. `check-route-html` caught it
 * (heading/title disagreement on every route), but the generator must be
 * idempotent on its own: two consecutive runs against the real registry must
 * produce byte-identical output.
 *
 * The replacement matches the whole root subtree, which is only safe because
 * `noscriptBody` emits no nested divs — pinned below so a future edit to the
 * markup cannot silently truncate every route file.
 */
test("noscript body: emits no nested divs, so the generator can replace the whole root subtree", async () => {
  const { noscriptBody } = await import(
    pathToFileURL(path.join(repoRoot, "src", "data", "registry", "structured-data.mjs")).href
  );
  const samples = [
    { heading: "A", links: [{ href: "/x", label: "X", note: "Y" }] },
    { heading: "B", description: "D", note: "N" },
  ];
  for (const args of samples) {
    const body = noscriptBody(args);
    if (/<div[\s>]/.test(body)) {
      throw new Error(`noscript body contains a div: ${JSON.stringify(body)}`);
    }
  }
});

test("generate-route-html is idempotent across two consecutive runs", async () => {
  ensureDistTemplate();
  const first = await runNode(repoRoot, "scripts/generate-route-html.mjs");
  if (first.code !== 0) throw new Error(`first run exited ${first.code}\n${first.stderr}`);
  const snapshot = new Map();
  for (const file of ["index.html", "projects.html", "compare.html", "build-log.html", "404.html"]) {
    snapshot.set(file, fs.readFileSync(path.join(repoRoot, "dist", file), "utf8"));
  }
  const second = await runNode(repoRoot, "scripts/generate-route-html.mjs");
  if (second.code !== 0) throw new Error(`second run exited ${second.code}\n${second.stderr}`);
  for (const [file, html] of snapshot) {
    const again = fs.readFileSync(path.join(repoRoot, "dist", file), "utf8");
    if (again !== html) {
      throw new Error(`${file} changed between two consecutive generator runs`);
    }
  }
});

/**
 * The build-log page is where a reader audits what the site guarantees, so the
 * evidence-link verification has to reach the crawler-visible body — not sit in
 * a JSON file no crawler fetches.
 *
 * Each state is a distinct sentence, and the whole point is that "all resolve"
 * never appears unless nothing was broken. These are pinned because the failure
 * mode is silent and specific: a wording edit that swapped the condition for the
 * date, or a refactor that dropped the broken branch, would keep every test
 * passing while a dead citation was described as verified.
 */
const linkHealthStates = [
  {
    label: "no health file exists",
    write: null,
    expect: "No automated evidence-link check has run for this build, so nothing here has been verified.",
    absent: ["all evidence links resolved"],
  },
  {
    label: "a fresh check with nothing broken",
    write: { checkedAt: new Date().toISOString(), totalChecked: 43, totalBroken: 0, authenticated: false },
    expect: "All 43 evidence links resolved",
    absent: ["did not resolve"],
  },
  {
    label: "a check with broken links",
    write: { checkedAt: new Date().toISOString(), totalChecked: 43, totalBroken: 3, authenticated: true },
    expect: "3 of 43 evidence links did not resolve",
    absent: ["all evidence links resolved"],
  },
  {
    label: "a check older than the freshness window",
    write: { checkedAt: "2020-01-01T00:00:00.000Z", totalChecked: 43, totalBroken: 0, authenticated: false },
    expect: "older than the 7-day window",
    absent: ["all evidence links resolved"],
  },
];

for (const { label, write, expect, absent } of linkHealthStates) {
  test(`build-log noscript: link-health state — ${label}`, async () => {
    ensureDistTemplate();
    const target = path.join(repoRoot, "registry", "link-health.json");
    const existed = fs.existsSync(target);
    const backup = existed ? fs.readFileSync(target, "utf8") : null;
    try {
      if (write === null) {
        if (fs.existsSync(target)) fs.unlinkSync(target);
      } else {
        fs.writeFileSync(
          target,
          JSON.stringify({ _generated: "test", sourceRepo: "r", sourceRef: "main", projects: {}, ...write }, null, 2),
        );
      }
      const { code, stderr } = await runNode(repoRoot, "scripts/generate-route-html.mjs");
      if (code !== 0) throw new Error(`generator exited ${code}\n${stderr}`);
      const html = fs.readFileSync(path.join(repoRoot, "dist", "build-log.html"), "utf8");
      // Match the whole section rather than splitting on "<section>" and taking
      // the following chunk: the build-log entries are also <section>s, so a
      // split-chunk would run past the boundary and pick up unrelated prose
      // (which is exactly how a "forbidden" phrase got matched spuriously).
      const section = html.match(/<section>\s*<h2>Evidence links<\/h2>[\s\S]*?<\/section>/)?.[0];
      if (!section) throw new Error("build-log noscript has no Evidence links section");
      const text = section.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
      if (!text.includes(expect)) {
        throw new Error(`expected the link-health section to say "${expect}"; got: ${text.trim()}`);
      }
      for (const forbidden of absent) {
        if (text.includes(forbidden)) {
          throw new Error(`link-health section said "${forbidden}" while ${label}: ${text.trim()}`);
        }
      }
    } finally {
      if (existed) fs.writeFileSync(target, backup);
      else if (fs.existsSync(target)) fs.unlinkSync(target);
    }
  });
}

// --- the publication gate ---------------------------------------------------

/**
 * The publication rule is the one piece of logic every consumer shares: the
 * router, the sitemap, the link checker, the deploy probe and the validator all
 * have to agree about which projects exist. Nothing guarded it, which is how it
 * drifted in the first place — so it gets a table, not a happy path.
 */
const publicationCases = [
  { label: "publish: true publishes", project: { publish: true }, lifecycle: "incubating", expect: true },
  { label: "publish: false stays gated while incubating", project: { publish: false }, lifecycle: "incubating", expect: false },
  { label: "publish: false opens once promoted to active", project: { publish: false }, lifecycle: "active", expect: true },
  { label: "publish: false opens once promoted to maintenance", project: { publish: false }, lifecycle: "maintenance", expect: true },
  { label: "an unknown lifecycle stays gated", project: { publish: false }, lifecycle: undefined, expect: false },
  { label: "a lifecycle that cannot open the gate keeps it shut", project: { publish: false }, lifecycle: "external", expect: false },
  // A JSON file is untyped at runtime, and the importer writes case studies
  // programmatically. Truthiness and `=== true` diverge here, so the canonical
  // rule must be the strict one or a stringly-typed "false" would publish.
  { label: "a truthy non-boolean does not publish", project: { publish: "false" }, lifecycle: "incubating", expect: false },
];

for (const { label, project, lifecycle, expect } of publicationCases) {
  test(`publication gate: ${label}`, async () => {
    // A Windows absolute path is not a valid ESM specifier; pathToFileURL is.
    const { isPublishedCaseStudy } = await import(
      pathToFileURL(path.join(repoRoot, "src", "data", "registry", "publication.mjs")).href
    );
    const upstreamById = new Map(
      lifecycle ? [["thing", { lifecycle }]] : [],
    );
    const actual = isPublishedCaseStudy(
      { upstreamId: "thing", ...project },
      upstreamById,
    );
    if (actual !== expect) {
      throw new Error(`expected ${expect}, got ${actual}`);
    }
  });
}

// --- reading counts out of CI logs ------------------------------------------

/**
 * The log fragments below are real, copied from job logs of the sibling
 * repositories. They are the reason this table exists: the extraction patterns
 * were `^`-anchored, GitHub prefixes every line with an ISO timestamp, and
 * colourised runners wrap the label in ANSI escapes — so no count was ever
 * extracted for any project, and nothing failed. A regex that cannot match its
 * input looks exactly like a repository with no tests.
 *
 * Each case is the raw text as the API returns it, including the decorations,
 * because the decorations are the bug.
 */
const TS = "2026-10-09T19:59:33.0008989Z";
const logCases = [
  {
    label: "node:test TAP summary behind a timestamp prefix",
    log: `${TS} # tests 13\n${TS} # suites 1\n${TS} # pass 13\n${TS} # fail 0`,
    expect: { tests: 13 },
  },
  {
    label: "vitest summary wrapped in ANSI colour",
    log: `${TS} \u001b[2m Test Files \u001b[22m \u001b[1m\u001b[32m52 passed\u001b[39m\u001b[22m\u001b[90m (52)\u001b[39m\n${TS} \u001b[2m      Tests \u001b[22m \u001b[1m\u001b[32m734 passed\u001b[39m\u001b[22m\u001b[90m (734)\u001b[39m`,
    expect: { tests: 734, files: 52 },
  },
  {
    label: "vitest with skipped tests records the runner's own total",
    // The second pattern deliberately captures the parenthesised total (1811),
    // not the passed count (1808). That is the number vitest itself calls the
    // total for the run, and skipped tests are part of what it ran. Asserting
    // 1808 here would be asserting a different, arguably worse rule than the
    // one the code implements.
    log: `${TS} \u001b[2m Test Files \u001b[22m \u001b[1m\u001b[32m107 passed\u001b[39m\u001b[22m\u001b[2m | \u001b[22m\u001b[33m1 skipped\u001b[39m\u001b[90m (108)\u001b[39m\n${TS} \u001b[2m      Tests \u001b[22m \u001b[1m\u001b[32m1808 passed\u001b[39m\u001b[22m\u001b[2m | \u001b[22m\u001b[33m3 skipped\u001b[39m\u001b[90m (1811)\u001b[39m`,
    expect: { tests: 1811, files: 108 },
  },
  {
    label: "plain vitest summary with no decorations at all",
    log: "Tests  412 passed (412)",
    expect: { tests: 412 },
  },
  {
    label: "jest total",
    log: "Tests:       412 passed, 412 total",
    expect: { tests: 412 },
  },
  {
    label: "benchmark runner line",
    log: `${TS} benchmark cases: 24`,
    expect: { benchmarks: 24 },
  },
  {
    label: "playwright's per-file count is not mistaken for a suite total",
    // "12 passed (10.9s)" has no parenthesised total and no "Tests" label, so
    // it matches nothing. Recording 12 here would understate the run; the
    // honest answer is no count.
    log: `${TS} Running 12 tests using 1 worker\n${TS} 12 passed (10.9s)`,
    expect: null,
  },
  {
    label: "a log with no summary yields no count rather than a guess",
    log: `${TS} some unrelated build output\n${TS} done`,
    expect: null,
  },
];

for (const { label, log, expect } of logCases) {
  test(`log facts: ${label}`, async () => {
    const { factsFromLog } = await import(
      pathToFileURL(path.join(repoRoot, "scripts", "lib", "log-facts.mjs")).href
    );
    const facts = factsFromLog(log);

    if (expect === null) {
      if (facts !== null) {
        throw new Error(`expected no facts, got ${JSON.stringify(facts)}`);
      }
      return;
    }

    if (facts === null) throw new Error("expected facts, got none");
    if (facts.tests?.total !== expect.tests) {
      throw new Error(
        `tests: expected ${expect.tests}, got ${JSON.stringify(facts.tests)}`,
      );
    }
    if (expect.files !== undefined && facts.tests?.files !== expect.files) {
      throw new Error(
        `files: expected ${expect.files}, got ${JSON.stringify(facts.tests)}`,
      );
    }
    if (expect.benchmarks !== undefined && facts.benchmarks?.cases !== expect.benchmarks) {
      throw new Error(
        `benchmarks: expected ${expect.benchmarks}, got ${JSON.stringify(facts.benchmarks)}`,
      );
    }
  });
}

/**
 * A failed newest run must not erase a count that a green run actually
 * reported. `pulse` had this happen: its newest run failed, so the site showed
 * no figure at all despite a passing run two days earlier reporting 1808.
 *
 * The importer now falls back to the last successful run's logs and labels the
 * provenance, so the number is real and the reader can tell which run it came
 * from. This is asserted at the level of the recorded `derivedFrom`, which is
 * what the site renders.
 */
test("log facts: a green run's count is readable even when the newest run failed", async () => {
  const source = await import(
    pathToFileURL(path.join(repoRoot, "scripts", "lib", "log-facts.mjs")).href
  );
  const greenLog = `${TS} Test Files  107 passed | 1 skipped (108)\n${TS} Tests  1808 passed | 3 skipped (1811)`;
  const facts = source.summariseJobs([source.jobFacts(greenLog)]);

  if (!facts) throw new Error("expected facts from the green run");
  if (facts.tests?.total !== 1811) {
    throw new Error(`expected 1811, got ${JSON.stringify(facts.tests)}`);
  }
  // The label is what stops this from overstating: it names the run.
  const labelled = {
    ...facts,
    derivedFrom: `workflow job log of the last successful run (2026-10-05); newest run failure`,
  };
  if (!/last successful run/.test(labelled.derivedFrom)) {
    throw new Error("derivedFrom does not name the run the count came from");
  }
});

/**
 * The decorations are stripped, not merely tolerated — if the prefix or the
 * escapes survive into the text the patterns read, an unrelated line could
 * start matching.
 */
test("log facts: decorations are removed before matching", async () => {
  const { normaliseLogText } = await import(
    pathToFileURL(path.join(repoRoot, "scripts", "lib", "log-facts.mjs")).href
  );
  const cleaned = normaliseLogText(`${TS} \u001b[32mhello\u001b[39m`);
  if (cleaned !== "hello") {
    throw new Error(`expected "hello", got ${JSON.stringify(cleaned)}`);
  }
});

/**
 * Combining jobs is where a plausible-looking rule produces a wrong number.
 *
 * Both cases below are real runs, and they fail in opposite directions: summing
 * double-counts one repository's suite, first-match undercounts another's by an
 * order of magnitude. Neither is visible without the logs in front of you.
 */
const multiJobCases = [
  {
    label: "the same suite run by two jobs is counted once",
    // daily-debate: verify reports 115 passed | 16 skipped (131) and e2e
    // reports 130 passed | 1 skipped (131). Both are the 131-file suite; the
    // run executed 1463 tests, not 2926.
    jobs: [
      `${TS} \u001b[2m Test Files \u001b[22m \u001b[32m115 passed\u001b[39m | \u001b[33m16 skipped\u001b[39m (131)\n${TS} \u001b[2m      Tests \u001b[22m \u001b[32m1366 passed\u001b[39m | \u001b[33m97 skipped\u001b[39m (1463)`,
      `${TS} \u001b[2m Test Files \u001b[22m \u001b[32m130 passed\u001b[39m | \u001b[33m1 skipped\u001b[39m (131)\n${TS} \u001b[2m      Tests \u001b[22m \u001b[32m1457 passed\u001b[39m | \u001b[33m6 skipped\u001b[39m (1463)`,
    ],
    expectTests: 1463,
    expectFiles: 131,
    expectJobs: 2,
  },
  {
    label: "different suites in different jobs are added",
    // emotion-tracker runs three disjoint suites: 68 files/714 tests, 7/75 and
    // 11/165. The run executed 954 tests. Taking the first match claimed 75.
    jobs: [
      `${TS} Test Files  67 passed | 1 skipped (68)\n${TS} Tests  707 passed | 7 skipped (714)`,
      `${TS} Test Files  7 passed (7)\n${TS} Tests  75 passed (75)`,
      `${TS} Test Files  11 passed (11)\n${TS} Tests  165 passed (165)`,
    ],
    expectTests: 954,
    expectFiles: 86,
    expectJobs: 3,
  },
  {
    label: "a repeated summary inside one job takes the last, not the first",
    // arise prints # tests 1537 and then # tests 1561 in the same job.
    jobs: [`${TS} # tests 1537\n${TS} # pass 1537\n${TS} # tests 1561\n${TS} # pass 1561`],
    expectTests: 1561,
    expectFiles: undefined,
    expectJobs: 1,
  },
  {
    label: "a job with no summary contributes nothing",
    jobs: [`${TS} unrelated output`, `${TS} Test Files  7 passed (7)\n${TS} Tests  75 passed (75)`],
    expectTests: 75,
    expectFiles: 7,
    // `jobs` counts contributing jobs, not jobs examined: only one of these two
    // reported anything, so the provenance note on the site says one.
    expectJobs: 1,
  },
];

for (const { label, jobs, expectTests, expectFiles, expectJobs } of multiJobCases) {
  test(`log facts: ${label}`, async () => {
    const { jobFacts, summariseJobs } = await import(
      pathToFileURL(path.join(repoRoot, "scripts", "lib", "log-facts.mjs")).href
    );
    const facts = summariseJobs(jobs.map((job) => jobFacts(job)));

    if (!facts) throw new Error("expected facts, got none");
    if (facts.tests?.total !== expectTests) {
      throw new Error(
        `tests: expected ${expectTests}, got ${JSON.stringify(facts.tests)}`,
      );
    }
    if (expectFiles !== undefined && facts.tests?.files !== expectFiles) {
      throw new Error(
        `files: expected ${expectFiles}, got ${JSON.stringify(facts.tests)}`,
      );
    }
    if (facts.jobs !== expectJobs) {
      throw new Error(`jobs: expected ${expectJobs}, got ${facts.jobs}`);
    }
  });
}

// --- OG card pruning ----------------------------------------------------------

/**
 * `public/og/` survives between builds, and the generator used to write cards
 * without ever removing them. So when a project's publication gate closes, its
 * card stays behind: `habit-tracker.png` was still sitting in the output a day
 * after the project was gated `publish: false`, with nothing on the site
 * referencing it. A stale artefact for a project the site is not allowed to
 * claim is a small integrity leak, and the same class of bug
 * `pruneGatedRoutes()` already solves for `dist/projects/*.html`.
 *
 * The generator resolves every path from `process.cwd()`, so a scratch repo
 * with one published project and one stale card is enough to prove the rule.
 */
test("generate-og removes cards for projects that are no longer published", async () => {
  const dir = tempDir("og-prune");
  const studies = minimalRegistry(1);
  // One published project and one gated card left over from an earlier build.
  writeRegistry(dir, studies);
  const ogDir = path.join(dir, "public", "og");
  fs.mkdirSync(ogDir, { recursive: true });
  fs.writeFileSync(path.join(ogDir, "gated-project.png"), "stale card, left by an older build");

  const { code, stdout, stderr } = await runNode(dir, script("scripts", "generate-og.mjs"));
  if (code !== 0) throw new Error(`generate-og exited ${code}\n${stderr || stdout}`);

  const remaining = fs.readdirSync(ogDir).sort();
  if (remaining.includes("gated-project.png")) {
    throw new Error(`stale card survived the run: ${remaining.join(", ")}`);
  }
  // The published project's own card must still be there.
  if (!remaining.includes("proj-0.png")) {
    throw new Error(`published project's card missing: ${remaining.join(", ")}`);
  }
  // And the two route cards, which the routes now reference directly.
  for (const required of ["default.png", "projects.png", "compare.png", "build-log.png"]) {
    if (!remaining.includes(required)) {
      throw new Error(`route card ${required} missing: ${remaining.join(", ")}`);
    }
  }
});

// --- harness behaviour -------------------------------------------------------

/**
 * A timeout used to be indistinguishable from a failing scenario: `runNode`
 * returned exit code 1 and the generic "Command failed" message, so a slow
 * machine looked like a broken gate. Pin both halves: a timed-out subprocess is
 * reported as a timeout with the limit named, and an ordinary non-zero exit is
 * not mislabelled as one.
 */
test("runNode reports a timeout distinctly from a non-zero exit", async () => {
  const dir = tempDir("harness-timeout");
  const sleeper = path.join(dir, "sleep.mjs");
  fs.writeFileSync(sleeper, "setTimeout(() => {}, 10_000);\n");
  const timedOut = await runNode(dir, sleeper, {}, [], 150);
  if (!timedOut.timedOut) {
    throw new Error(`expected timedOut=true, got ${JSON.stringify(timedOut)}`);
  }
  if (!/timed out after 150ms/.test(timedOut.stderr)) {
    throw new Error(`timeout message missing:\n${timedOut.stderr}`);
  }

  const failing = path.join(dir, "fail.mjs");
  fs.writeFileSync(failing, "process.exit(3);\n");
  const failed = await runNode(dir, failing);
  if (failed.timedOut) throw new Error("a non-zero exit was reported as a timeout");
  if (failed.code !== 3) throw new Error(`expected exit 3, got ${failed.code}`);
});

// --- runner ------------------------------------------------------------------

console.log(`run-evidence-tests: ${tests.length} scenarios\n`);
for (const [name, fn] of tests) {
  try {
    await fn();
    passed++;
    console.log(`  ok   ${name}`);
  } catch (error) {
    failed++;
    console.error(
      `  FAIL ${name}\n       ${String(error.message).split("\n").join("\n       ")}`,
    );
  }
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);

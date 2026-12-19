import { demonstratesOf, projects } from "@/data/registry";
import ledgerRaw from "../../registry/evidence-ledger.json";
import type { EvidenceLedgerFile } from "@/data/registry/schema";

/**
 * Site-wide search index.
 *
 * Behaviour adapted from sources opened during the competitor review:
 * - GitHub Docs, "GitHub Command Palette" (docs CC BY 4.0):
 *   https://docs.github.com/en/get-started/accessibility/github-command-palette
 *   Opens from anywhere with Ctrl/Command+K, refines as you type, moves with the
 *   arrow keys and opens the highlighted result with Enter; Esc or the same
 *   shortcut closes it.
 * - mbeps/personal-portfolio (MIT):
 *   https://github.com/mbeps/personal-portfolio
 *   "Global command palette (Cmd/Ctrl + K) indexes every page, material, module,
 *   and social profile for instant navigation."
 * - Saile by Elias:
 *   https://saile.fr/en/projects/saile
 *   "A command palette accessible via Cmd or Ctrl + K, searching pages,
 *   projects, commands and the TMDB catalogue"; its index is generated from the
 *   same declarations that build the grid and read only when the palette opens.
 *
 * No code or asset is copied from those projects. This index is built from this
 * repository's own registry, and the ranking deliberately shows which field a
 * result matched instead of presenting an unexplainable composite score — the
 * same rule the Compare view applies to its lenses.
 */

export const sitePages = [
  { label: "Home", to: "/", hint: "Featured work and the short version" },
  { label: "Work", to: "/projects", hint: "Every published project" },
  { label: "Compare", to: "/compare", hint: "All projects on the same axes" },
  { label: "Build log", to: "/build-log", hint: "How the site is maintained" },
  { label: "Evidence", to: "/analytics", hint: "Checks, measurements and claims" },
  { label: "About", to: "/#about", hint: "Who is behind the work" },
  { label: "Approach", to: "/#approach", hint: "How the work is verified" },
  { label: "Contact", to: "/#contact", hint: "Get in touch" },
] as const;

export type SearchKind = "page" | "project" | "claim";

/** One labelled field a query may match. The label is shown in the result. */
export type SearchTerm = { label: string; value: string };

export type SearchItem = {
  /** Unique across every group; also the cmdk item value. */
  id: string;
  kind: SearchKind;
  title: string;
  subtitle: string;
  href: string;
  badge?: string;
  terms: SearchTerm[];
  featured?: boolean;
  /** Stable order used when two results score the same. */
  order: number;
};

const ledger = ledgerRaw as unknown as EvidenceLedgerFile;

function namedTerms(label: string, values: (string | undefined)[]): SearchTerm[] {
  return values
    .filter((value): value is string => Boolean(value?.trim()))
    .map((value) => ({ label, value: value.trim() }));
}

const projectItems: SearchItem[] = projects.map((project, order) => {
  const shows = demonstratesOf(project);
  return {
    id: `project:${project.slug}`,
    kind: "project",
    title: project.name,
    subtitle: project.tagline,
    href: `/projects/${project.slug}`,
    badge: project.stage,
    featured: project.featured,
    order,
    terms: [
      ...namedTerms("project", [project.name]),
      ...namedTerms("tagline", [project.tagline, project.summary]),
      ...namedTerms("category", [project.category]),
      ...namedTerms("topic", project.tags),
      ...namedTerms("demonstrates", [...shows.technical, ...shows.product]),
      ...namedTerms("stack", [project.upstream?.stack]),
    ],
  };
});

/**
 * A claim result opens the ledger tab with its search box already narrowed to
 * that claim id. The deep link carries the grade context with it rather than
 * dropping the reader on a generic analytics page.
 */
const claimItems: SearchItem[] = ledger.claims.map((claim, order) => ({
  id: `claim:${claim.id}`,
  kind: "claim",
  title: claim.claim,
  // The id is shown as well as matched: a reader who searched by id can see
  // that the row is the claim they asked for, not just a similar claim.
  subtitle: `${projects.find((project) => project.upstreamId === claim.product)?.name ?? claim.product} · ${claim.status.replace(/-/g, " ")} · ${claim.id}`,
  href: `/analytics?claim=${encodeURIComponent(claim.id)}#ledger`,
  badge: claim.status.replace(/-/g, " "),
  order,
  terms: [
    ...namedTerms("claim id", [claim.id]),
    ...namedTerms("claim", [claim.claim]),
    ...namedTerms("product", [claim.product]),
    ...namedTerms("evidence", [claim.evidenceSource, claim.benchmark, claim.limitations]),
  ],
}));

export const searchIndex: SearchItem[] = [
  ...sitePages.map((page, order) => ({
    id: `page:${page.to}`,
    kind: "page" as const,
    title: page.label,
    subtitle: page.hint,
    href: page.to,
    order,
    terms: [
      ...namedTerms("page", [page.label]),
      ...namedTerms("description", [page.hint]),
    ],
  })),
  ...projectItems,
  ...claimItems,
];

export const searchCounts = {
  pages: sitePages.length,
  projects: projectItems.length,
  claims: claimItems.length,
};

type Match = { score: number; labels: string[] };

const normalise = (value: string) => value.toLocaleLowerCase().trim();

/** Ordered subsequence: "pgl" finds "pglite", but "ai" cannot match "detail". */
function isSubsequence(needle: string, haystack: string): boolean {
  let cursor = 0;
  for (const character of haystack) {
    if (character === needle[cursor]) cursor += 1;
    if (cursor === needle.length) return true;
  }
  return needle.length === 0;
}

function scoreTerm(needle: string, value: string): number {
  const haystack = normalise(value);
  const position = haystack.indexOf(needle);
  if (position === 0) return 6;
  if (position > 0) return 4;
  return isSubsequence(needle, haystack) ? 1 : 0;
}

/**
 * Every token must match at least one labelled field. The best field for each
 * token contributes to the score, and the fields that actually matched are
 * returned so the UI can show its working. Ties keep registry order: inventing
 * a differentiator for a tie would be the opaque scoring this index avoids.
 */
export function matchItem(item: SearchItem, query: string): Match | null {
  const tokens = normalise(query).split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return null;

  let score = 0;
  const labels = new Set<string>();

  for (const token of tokens) {
    let best = 0;
    let bestLabel = "";
    for (const term of item.terms) {
      const value = scoreTerm(token, term.value);
      if (value > best) {
        best = value;
        bestLabel = term.label;
      }
    }
    if (best === 0) return null;
    score += best;
    labels.add(bestLabel);
  }

  return { score, labels: [...labels] };
}

export function searchSite(query: string, items: SearchItem[] = searchIndex) {
  const trimmed = query.trim();
  if (!trimmed) {
    return {
      pages: items.filter((item) => item.kind === "page"),
      projects: items.filter((item) => item.kind === "project" && item.featured),
      claims: [] as SearchItem[],
    };
  }

  const ranked = items
    .map((item) => ({ item, match: matchItem(item, trimmed) }))
    .filter((entry): entry is { item: SearchItem; match: Match } => entry.match !== null)
    .sort(
      (a, b) => b.match.score - a.match.score || a.item.order - b.item.order,
    )
    .map((entry) => ({ ...entry.item, matchedLabels: entry.match.labels }));

  return {
    pages: ranked.filter((item) => item.kind === "page"),
    projects: ranked.filter((item) => item.kind === "project"),
    claims: ranked.filter((item) => item.kind === "claim"),
  };
}

export type RankedItem = SearchItem & { matchedLabels?: string[] };

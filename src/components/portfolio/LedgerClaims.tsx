import { Link, useSearchParams } from "react-router";
import { useMemo, useState } from "react";
import ledgerRaw from "../../../registry/evidence-ledger.json";
import type { EvidenceLedgerFile, LedgerClaim } from "@/data/registry/schema";
import { ledgerGradeRank, projects } from "@/data/registry";

/**
 * Every graded claim from the imported evidence ledger, in one place.
 *
 * The case studies show a ledger badge only where an outcome cites a claim.
 * This view exposes the whole ledger — including claims with no published case
 * study — with the grade's own definition, sample size and stated limitations.
 * It adds no score: a grade is only as strong as the evidence behind it.
 */
const ledger = ledgerRaw as unknown as EvidenceLedgerFile;

function projectFor(claim: LedgerClaim) {
  return projects.find((project) => project.upstreamId === claim.product);
}

function gradeLabel(status: string): string {
  return status.replace(/-/g, " ");
}

export function LedgerClaims() {
  const [searchParams] = useSearchParams();
  // A result in the site-wide search deep-links here with ?claim=<id>. A key,
  // rather than an effect that writes state, resets the panel when the linked
  // claim changes — including when the reader is already on this tab.
  const claimParam = searchParams.get("claim") ?? "";
  return <LedgerPanel key={claimParam} claimParam={claimParam} />;
}

function LedgerPanel({ claimParam }: { claimParam: string }) {
  const [grade, setGrade] = useState<string>("all");
  const [query, setQuery] = useState(claimParam);

  const grades = useMemo(() => {
    const counts = new Map<string, number>();
    for (const claim of ledger.claims) {
      counts.set(claim.status, (counts.get(claim.status) ?? 0) + 1);
    }
    return [...counts.entries()].sort(
      (a, b) => ledgerGradeRank(b[0]) - ledgerGradeRank(a[0]),
    );
  }, []);

  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return ledger.claims
      .filter((claim) => grade === "all" || claim.status === grade)
      .filter((claim) => {
        if (!needle) return true;
        const project = projectFor(claim);
        return [claim.id, claim.claim, claim.product, project?.name ?? "", claim.evidenceSource]
          .join(" ")
          .toLowerCase()
          .includes(needle);
      })
      .sort((a, b) => {
        const byGrade = ledgerGradeRank(b.status) - ledgerGradeRank(a.status);
        return byGrade || a.id.localeCompare(b.id);
      });
  }, [grade, query]);

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-border bg-background p-8">
        <h2 className="text-2xl font-bold tracking-tight">Claims ledger</h2>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">
          Every graded claim the registry imported, with the measurement count
          and limits recorded upstream. Grades are shown as published — they
          are not averaged, weighted or turned into a score.
        </p>
        <dl className="mt-6 flex flex-wrap gap-x-8 gap-y-3 text-sm">
          <div>
            <dt className="text-xs uppercase tracking-wider text-muted-foreground">Claims</dt>
            <dd className="mt-1 font-semibold">{ledger.claims.length}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wider text-muted-foreground">Grades</dt>
            <dd className="mt-1 font-semibold">{grades.length}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wider text-muted-foreground">Ledger imported</dt>
            <dd className="mt-1 font-semibold">
              {new Date(ledger.importedAt).toISOString().slice(0, 10)}
            </dd>
          </div>
        </dl>
      </div>

      <div className="rounded-2xl border border-border bg-background p-6">
        <label htmlFor="ledger-search" className="text-sm font-medium">
          Search claims
        </label>
        {claimParam && (
          <p className="mt-1.5 text-xs text-muted-foreground">
            Opened from site search for <span className="font-mono">{claimParam}</span>.
          </p>
        )}
        <input
          id="ledger-search"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Filter by claim, product or ID"
          className="mt-2 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
        />
        <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="Filter by grade">
          <button
            type="button"
            aria-pressed={grade === "all"}
            onClick={() => setGrade("all")}
            className={`rounded-full border px-3 py-1.5 text-xs ${
              grade === "all" ? "border-primary bg-primary/5" : "border-border"
            }`}
          >
            All ({ledger.claims.length})
          </button>
          {grades.map(([status, count]) => (
            <button
              key={status}
              type="button"
              aria-pressed={grade === status}
              title={ledger.statusValues?.[status]}
              onClick={() => setGrade(status)}
              className={`rounded-full border px-3 py-1.5 text-xs ${
                grade === status ? "border-primary bg-primary/5" : "border-border"
              }`}
            >
              {gradeLabel(status)} ({count})
            </button>
          ))}
        </div>
        <p className="mt-4 text-xs text-muted-foreground" role="status">
          Showing {shown.length} of {ledger.claims.length} claims
        </p>
      </div>

      {shown.length === 0 ? (
        <p className="rounded-2xl border border-border bg-background p-8 text-sm text-muted-foreground">
          No claims match this filter. Clear the search or choose another grade.
        </p>
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {shown.map((claim) => {
            const project = projectFor(claim);
            return (
              <li key={claim.id} className="rounded-2xl border border-border bg-background p-6">
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span className="rounded-full border border-border px-2 py-0.5 font-medium text-foreground">
                    {gradeLabel(claim.status)}
                  </span>
                  <span>{claim.id}</span>
                  {claim.lastUpdated && <span>· graded {claim.lastUpdated}</span>}
                </div>
                <h3 className="mt-3 text-base font-semibold leading-6">{claim.claim}</h3>
                <p className="mt-3 text-sm leading-6 text-muted-foreground">
                  {project ? (
                    <Link to={`/projects/${project.slug}`} className="underline">
                      {project.name}
                    </Link>
                  ) : (
                    claim.product
                  )}
                  {" · "}
                  {claim.sampleSize && claim.sampleSize > 0
                    ? `${claim.sampleSize} measurement${claim.sampleSize === 1 ? "" : "s"}`
                    : "No measurement recorded"}
                </p>
                {claim.benchmark && (
                  <p className="mt-3 text-sm leading-6">{claim.benchmark}</p>
                )}
                <p className="mt-3 text-xs leading-5 text-muted-foreground">
                  <span className="font-medium text-foreground/80">Evidence source: </span>
                  {claim.evidenceSource}
                </p>
                {claim.limitations && (
                  <p className="mt-3 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-xs leading-5">
                    <span className="font-medium">Limits: </span>
                    {claim.limitations}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

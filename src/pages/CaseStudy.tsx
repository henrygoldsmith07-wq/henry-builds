import { ArrowLeft, ArrowRight, Check, Cpu, ExternalLink, Github, Link2, Minus, Plus, TriangleAlert, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { ArchitectureDiagram } from "@/components/portfolio/ArchitectureDiagram";
import { BenchmarkChart } from "@/components/portfolio/BenchmarkChart";
import { CaseStudyToc } from "@/components/portfolio/CaseStudyToc";
import {
  ClaimItem,
  EvidenceProjectContext,
  EvidenceRow,
  MetricCard,
  SourceAccessContext,
} from "@/components/portfolio/Evidence";
import { SourceVerificationRow } from "@/components/portfolio/EvidenceMeta";
import { ProjectPreview } from "@/components/portfolio/ProjectPreview";
import { SiteFooter, SiteHeader } from "@/components/portfolio/SiteChrome";
import { SiteMetadata } from "@/components/portfolio/SiteMetadata";
import { SourceStateBadge, VerificationLine } from "@/components/portfolio/SourceState";
import { StageBadge } from "@/components/portfolio/StageBadge";
import { TestTrend } from "@/components/portfolio/TestTrend";
import { SimilarCapabilities } from "@/components/portfolio/SimilarCapabilities";
import NotFound from "@/pages/NotFound";
import {
  daysSinceVerified,
  demonstratesOf,
  DEPLOY_SNAPSHOT_WINDOW_DAYS,
  deploySnapshotAgeDays,
  FRESH_CLAIM_WINDOW_DAYS,
  getProject,
  hasCarriedCi,
  hasRedCi,
  ledgerClaimOf,
  projects,
  registryMeta,
} from "@/data/registry";

/**
 * Section numbers are assigned from the sections that actually render, not
 * hardcoded per branch. Several sections are optional — a project without an
 * insight lifecycle or without a demo simply has one fewer — and hardcoded
 * numbers left visible gaps in the sequence (04, then 06) on exactly the
 * thinner case studies a reader is most likely to doubt.
 *
 * `Section` itself owns the formatting; each call site just takes the next
 * number from this counter, which is re-created on every render so it always
 * reflects the sections that survived this render's conditions.
 */
function formatSectionNumber(n: number): string {
  return String(n).padStart(2, "0");
}

/** One column of the "what this demonstrates" pair, with a matching icon. */
function DemonstratesColumn({
  heading,
  items,
  tone,
}: {
  heading: string;
  items: string[];
  tone: "technical" | "product";
}) {
  const Icon = tone === "technical" ? Cpu : Users;
  return (
    <div className="bg-background p-6">
      <p className="eyebrow flex items-center gap-2">
        <Icon className="size-3.5" aria-hidden="true" /> {heading}
      </p>
      <ul className="mt-4 space-y-3">
        {items.map((item) => (
          <li key={item} className="flex gap-3 text-sm leading-6 text-muted-foreground">
            <span
              aria-hidden="true"
              className="mt-2 size-1.5 shrink-0 rounded-full bg-foreground/30"
            />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Copy a link to this section of the case study. Long reference pages and
 * published knowledge bases put a small copy-link control beside each heading:
 * it gives a sharable URL without moving the reader or relying on the address
 * bar. We adapt that behaviour with our own icon and status wording. A failed
 * clipboard write says so plainly rather than pretending it worked.
 */
function SectionCopyButton({ id, title }: { id: string; title: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    if (state === "idle") return;
    const timer = window.setTimeout(() => setState("idle"), 1800);
    return () => window.clearTimeout(timer);
  }, [state]);

  async function copy() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("clipboard unavailable");
      await navigator.clipboard.writeText(
        `${window.location.origin}${window.location.pathname}#${id}`,
      );
      setState("copied");
    } catch {
      setState("failed");
    }
  }

  return (
    <>
      <button
        type="button"
        className="section-anchor-copy"
        onClick={copy}
        aria-label={`Copy link to section: ${title}`}
        title={`Copy link to section: ${title}`}
      >
        {state === "copied" ? (
          <Check className="size-4" aria-hidden="true" />
        ) : (
          <Link2 className="size-4" aria-hidden="true" />
        )}
      </button>
      <span className="sr-only" role="status" aria-live="polite">
        {state === "copied"
          ? "Link copied"
          : state === "failed"
            ? "Copy failed — use the address bar to copy the link"
            : ""}
      </span>
    </>
  );
}

function Section({
  number,
  title,
  children,
  id,
}: {
  number: string;
  title: string;
  children: React.ReactNode;
  id?: string;
}) {
  return (
    <section id={id} className="case-section">
      <div className="case-section-head">
        <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
          {number}
        </span>
        <h2 className="text-xl font-semibold tracking-[-0.03em]">{title}</h2>
        {id && <SectionCopyButton id={id} title={title} />}
      </div>
      <div className="case-section-body">{children}</div>
    </section>
  );
}

export default function CaseStudy() {
  const { slug } = useParams<{ slug: string }>();
  const project = slug ? getProject(slug) : undefined;

  if (!project) return <NotFound />;

  const index = projects.findIndex((item) => item.slug === project.slug);
  const previous = index > 0 ? projects[index - 1] : undefined;
  const next = index < projects.length - 1 ? projects[index + 1] : undefined;

  const { caseStudy: study, authorship } = project;
  const lead = study.visuals[0];
  // Everything after the lead. Captures and illustrations alike — each already
  // labels itself, so a mockup is never read as a screenshot.
  const gallery = study.visuals.slice(1);
  const demonstrates = demonstratesOf(project);

  /**
   * What this page actually establishes, counted from the case study rather
   * than asserted in prose.
   *
   * "Built" and "not built" already come from the authorship record. This adds
   * the distinction that matters most and was missing: an outcome carrying
   * evidence is *proven*, and an outcome with none is *claimed*. Both are
   * legitimate things for a case study to contain — but a reader has to be able
   * to tell which is which, and until now nothing on the page said so.
   */
  const outcomesWithEvidence = study.outcomes.filter((o) => o.evidence.length > 0).length;
  const outcomesWithoutEvidence = study.outcomes.length - outcomesWithEvidence;
  const metricsWithEvidence = study.metrics.filter((m) => (m.evidence?.length ?? 0) > 0).length;

  /**
   * A project with no outcomes at all is a different situation from one whose
   * outcomes are all evidenced, and the copy must not blur them. "Every stated
   * outcome is backed" is false for a page that states none.
   */
  const claimsSummary =
    study.outcomes.length === 0
      ? `This case study states no outcomes at all, so there is nothing here that a source link could back. Read the sections below as design notes, not as verified results.`
      : outcomesWithoutEvidence === 0
        ? "Every stated outcome on this page is backed by something you can open."
        : `${outcomesWithoutEvidence} of ${study.outcomes.length} outcomes are stated without a source link. They are believed, not demonstrated — treat them accordingly.`;
  const verifiedAgeDays = daysSinceVerified(project);
  const deployAgeDays = deploySnapshotAgeDays(project);

  // Assigned in render order, so the numbering always matches the sections a
  // reader actually sees on this particular case study.
  let sectionCounter = 0;
  const nextSection = () => formatSectionNumber(++sectionCounter);

  return (
    <div className="portfolio-shell min-h-screen overflow-x-hidden bg-background text-foreground">
      <SiteMetadata
        title={`${project.name} — ${project.tagline}`}
        description={project.summary}
        path={`/projects/${project.slug}`}
        type="article"
        project={project}
      />
      <SiteHeader />

      <main id="main">
        <SourceAccessContext.Provider value={project.sourceAccess === "private"}>
        <EvidenceProjectContext.Provider value={project}>
        <article>
          {/* ---- header ---------------------------------------------------- */}
          <header className="mx-auto max-w-[1380px] px-5 pb-12 pt-28 sm:px-8 sm:pt-36 lg:px-12">
            <Link to="/projects" className="inline-link mb-10">
              <ArrowLeft className="size-3.5" aria-hidden="true" /> All work
            </Link>

            <div className="grid gap-10 lg:grid-cols-[1.15fr_0.85fr] lg:items-end">
              <div>
                <div className="flex flex-wrap items-center gap-3">
                  <StageBadge stage={project.stage} />
                  <SourceStateBadge sourceState={project.sourceState} />
                  <span className="text-xs text-muted-foreground">{project.category}</span>
                  {project.upstream?.stack && (
                    <span className="text-xs text-muted-foreground">· {project.upstream.stack}</span>
                  )}
                </div>
                <h1 className="mt-6 text-5xl font-semibold tracking-[-0.06em] sm:text-7xl">
                  {project.name}
                </h1>
                <p className="mt-4 max-w-xl text-xl leading-8 tracking-tight text-muted-foreground">
                  {project.tagline}
                </p>
              </div>

              <div>
                <p className="max-w-md text-sm leading-6 text-muted-foreground">{project.summary}</p>
                <div className="mt-7 flex flex-wrap gap-3">
                  {project.liveUrl && (
                    <a
                      className="button-primary"
                      href={project.liveUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Visit live <ExternalLink className="size-4" aria-hidden="true" />
                    </a>
                  )}
                  {/* A removed source renders provenance, not a link. The four historical
                      studies point at monorepo paths that no longer exist, and a
                      "View source" button leading to a 404 would undercut the
                      one promise this site makes. */}
                  {project.repo && "href" in project.repo ? (
                    <a
                      className="button-secondary"
                      href={project.repo.href}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {project.repo.label} <Github className="size-4" aria-hidden="true" />
                    </a>
                  ) : (
                    project.repo && (
                      <p className="flex items-center gap-2 text-xs text-muted-foreground">
                        <Github className="size-4 shrink-0" aria-hidden="true" />
                        <span>
                          <span className="font-medium text-foreground">{project.repo.label}</span>
                          {" — "}
                          {project.repo.note}
                        </span>
                      </p>
                    )
                  )}
                </div>
                <div className="mt-6 flex flex-wrap gap-2">
                  {project.tags.map((tag) => (
                    <span key={tag} className="pill">
                      {tag}
                    </span>
                  ))}
                </div>
                <div className="mt-5">
                  <VerificationLine ci={project.ci} importedAt={registryMeta.importedAt} />
                </div>
                {project.sourceState === "historical-case-study" && (
                  <div
                    className="mt-5 flex gap-3 rounded-[1rem] border border-amber-500/40 bg-amber-500/10 p-4"
                    role="note"
                  >
                    <TriangleAlert
                      className="mt-0.5 size-4 shrink-0 tone-warn"
                      aria-hidden="true"
                    />
                    <p className="text-xs leading-5 text-foreground/80">
                      Historical case study — the source for this project no longer exists in the
                      monorepo
                      {project.sourceRemoved?.detectedAt
                        ? ` (removed on or before ${project.sourceRemoved.detectedAt})`
                        : ""}
                      . It is kept as a record; its claims cannot currently be re-verified.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </header>

          {/* ---- lead visual ----------------------------------------------- */}
          {lead && (
            <div className="mx-auto max-w-[1380px] px-5 sm:px-8 lg:px-12">
              <ProjectPreview
                visual={lead}
                accent={project.accent}
                name={project.name}
                featured
                priority
              />
              {lead.caption && (
                <p className="mt-3 text-xs text-muted-foreground">{lead.caption}</p>
              )}
            </div>
          )}

          {/* ---- further captures --------------------------------------------
              Anything beyond the lead. A single screenshot shows one screen; the
              rest of `visuals` is where a reader sees the product actually being
              used. Real captures are dated on the image itself. */}
          {gallery.length > 0 && (
            <section className="mx-auto max-w-[1380px] px-5 pb-6 pt-12 sm:px-8 lg:px-12">
              <h2 className="eyebrow mb-5">
                {gallery.length} further {gallery.length === 1 ? "capture" : "captures"}
              </h2>
              <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {gallery.map((visual) => (
                  <figure
                    key={visual.kind === "screenshot" ? visual.src : visual.preview}
                    className="min-w-0"
                  >
                    <ProjectPreview
                      visual={visual}
                      accent={project.accent}
                      name={project.name}
                    />
                    {visual.caption && (
                      <p className="mt-3 text-xs leading-5 text-muted-foreground">
                        {visual.caption}
                      </p>
                    )}
                  </figure>
                ))}
              </div>
            </section>
          )}

          <div className="mx-auto grid max-w-[1380px] gap-x-12 px-5 sm:px-8 lg:px-12 xl:grid-cols-[210px_minmax(0,1fr)]">
            {/* Sticky only on wide viewports; below xl the section-label rail
                inside each section is the only navigation affordance. */}
            <CaseStudyToc slug={project.slug} />
            <div className="min-w-0">
            {/* ---- verification strip: where the source sits, what is deployed,
                   when CI last went green, when the claims were last checked -- */}
            <SourceVerificationRow
              status={project.sourceState}
              statusReason={project.sourceReason}
              sha={project.sourceSha}
              shaUrl={project.sourceShaUrl}
              checkedAt={project.sourceCheckedAt}
              ci={
                project.ci
                  ? {
                      conclusion: project.ci.conclusion,
                      lastSuccessAt: project.ci.lastVerifiedAt,
                      greenRunUrl: project.ci.runUrl,
                    }
                  : undefined
              }
              deploy={project.facts?.deploy}
              release={project.facts?.release}
              vulnerabilities={project.facts?.vulnerabilities}
              sourceAccess={project.sourceAccess}
              claimsCheckedAt={study.lastVerifiedAt}
              claimsAgeDays={verifiedAgeDays}
              freshWithinDays={FRESH_CLAIM_WINDOW_DAYS}
              deployAgeDays={deployAgeDays}
              deployWindowDays={DEPLOY_SNAPSHOT_WINDOW_DAYS}
              linkCheck={project.linkCheck}
            />

            {/* ---- live-status caveat: shown when the generated facts and the
                   code disagree, so the reader is never quietly misled ----- */}
            {(hasRedCi(project) || hasCarriedCi(project)) && (
              <div
                className="mt-4 flex gap-3 rounded-[1rem] border border-amber-500/40 bg-amber-500/10 p-4"
                role="note"
              >
                <TriangleAlert
                  className="mt-0.5 size-4 shrink-0 tone-warn"
                  aria-hidden="true"
                />
                <div className="text-xs leading-5 text-foreground/80">
                  {hasRedCi(project) ? (
                    <p>
                      <strong className="font-semibold">The newest CI run for this project
                      failed.</strong>{" "}
                      The green date above is the last run that passed
                      {project.ci?.lastVerifiedAt
                        ? ` (${project.ci.lastVerifiedAt.slice(0, 10)})`
                        : ""}
                      , not the current state of the default branch. Treat the measurements
                      below as describing that last passing revision.
                    </p>
                  ) : (
                    <p>
                      <strong className="font-semibold">These CI facts are carried forward.</strong>{" "}
                      The importer could not reach this repository&apos;s Actions data on the
                      last refresh, so the run shown above is from an earlier import rather
                      than a fresh check.
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* ---- what I built -------------------------------------------- */}
            <Section number={nextSection()} title="What I built" id="authorship">
              <p className="text-sm leading-6 text-foreground/85">{authorship.role}</p>
              <div className="mt-8 grid gap-px overflow-hidden border border-border bg-border sm:grid-cols-2">
                <div className="bg-background p-6">
                  <p className="eyebrow flex items-center gap-2">
                    <Plus className="size-3.5" aria-hidden="true" /> Built by me
                  </p>
                  <ul className="mt-4 space-y-3">
                    {authorship.built.map((item) => (
                      <li key={item} className="text-sm leading-6 text-muted-foreground">
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="bg-background p-6">
                  <p className="eyebrow flex items-center gap-2">
                    <Minus className="size-3.5" aria-hidden="true" /> Not mine
                  </p>
                  {authorship.notBuilt.length > 0 ? (
                    <ul className="mt-4 space-y-3">
                      {authorship.notBuilt.map((item) => (
                        <li key={item} className="text-sm leading-6 text-muted-foreground">
                          {item}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-4 text-sm leading-6 text-muted-foreground">
                      Nothing substantial borrowed beyond the language and its standard library.
                    </p>
                  )}
                </div>
              </div>
            </Section>

            {/* ---- what this demonstrates ----------------------------------- */}
            {(demonstrates.technical.length > 0 || demonstrates.product.length > 0) && (
              <Section number={nextSection()} title="What this demonstrates" id="demonstrates">
                <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
                  Two different questions, answered separately: what the engineering has to hold
                  up, and what changes for the person using it.
                </p>
                <div className="mt-7 grid gap-px overflow-hidden border border-border bg-border md:grid-cols-2">
                  <DemonstratesColumn
                    heading="Technically"
                    items={demonstrates.technical}
                    tone="technical"
                  />
                  <DemonstratesColumn
                    heading="Product-wise"
                    items={demonstrates.product}
                    tone="product"
                  />
                </div>
                <p className="mt-4 text-xs leading-5 text-muted-foreground">
                  Compare these side by side across every project on the{" "}
                  <Link to="/compare" className="underline underline-offset-2 hover:text-foreground">
                    comparison view
                  </Link>
                  .
                </p>
              </Section>
            )}

            {/* Why this is here, before any of the technical detail. A reader deciding
                whether this person can do what they need should not have to
                scroll past architecture and metrics to find out. */}
            {study.whyItMatters && (
              <Section number={nextSection()} title="Why this matters" id="why-it-matters">
                <p className="large-copy max-w-3xl">{study.whyItMatters}</p>
              </Section>
            )}

            <Section number={nextSection()} title="What this establishes" id="establishes">
              {/*
                Four buckets, all counted from this case study's own fields.
                A project with nothing in "claimed" is genuinely stronger, and a
                project with entries there is not being quietly hidden — they are
                named so a reader can weigh them.
              */}
              <dl className="grid gap-px overflow-hidden border border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
                <div className="bg-background p-5">
                  <dt className="eyebrow">Built</dt>
                  <dd className="mt-2 text-sm leading-6 text-muted-foreground">
                    {authorship.built.length} of {authorship.built.length + authorship.notBuilt.length}{" "}
                    claimed as mine, listed under{" "}
                    <a href="#authorship" className="underline underline-offset-2 hover:text-foreground">
                      what I built
                    </a>
                    .
                  </dd>
                </div>
                <div className="bg-background p-5">
                  <dt className="eyebrow">Supplied</dt>
                  <dd className="mt-2 text-sm leading-6 text-muted-foreground">
                    {authorship.notBuilt.length === 0
                      ? "Nothing substantial borrowed beyond the language and its standard library."
                      : `${authorship.notBuilt.length} ${authorship.notBuilt.length === 1 ? "piece" : "pieces"} of third-party or existing work, named rather than folded into the result.`}
                  </dd>
                </div>
                <div className="bg-background p-5">
                  <dt className="eyebrow">Proven</dt>
                  <dd className="mt-2 text-sm leading-6 text-muted-foreground">
                    {outcomesWithEvidence === 0 && study.outcomes.length === 0
                      ? `No outcomes are stated, so nothing on this page is presented as proven. ${metricsWithEvidence} of ${study.metrics.length} measured figures carry a source.`
                      : `${outcomesWithEvidence} of ${study.outcomes.length} stated outcomes carry a source link, plus ${metricsWithEvidence} of ${study.metrics.length} measured figures.`}
                  </dd>
                </div>
                <div className="bg-background p-5">
                  <dt className="eyebrow">Claimed</dt>
                  <dd className="mt-2 text-sm leading-6 text-muted-foreground">
                    {claimsSummary}
                  </dd>
                </div>
              </dl>
            </Section>

            {/* ---- problem / approach-------------------------------------- */}
            <Section number={nextSection()} title="The problem" id="problem">
              <p className="large-copy max-w-3xl">{study.problem}</p>
            </Section>

            <Section number={nextSection()} title="The approach" id="approach">
              <p className="max-w-3xl text-base leading-7 text-muted-foreground">
                {study.approach}
              </p>
            </Section>

            {/* ---- limitations: prominent by design ----------------------- */}
            {study.limitations.length > 0 && (
              <section id="limitations" className="case-section">
                <div className="case-section-head">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                    {nextSection()}
                  </span>
                  <h2 className="flex items-center gap-2 text-xl font-semibold tracking-[-0.03em]">
                    <TriangleAlert
                      className="size-4 tone-warn"
                      aria-hidden="true"
                    />
                    What this cannot yet claim
                  </h2>
                </div>
                <div className="rounded-[1.25rem] border border-amber-500/40 bg-amber-500/5 p-6 sm:p-8">
                  <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">
                    Read this before the measurements
                  </p>
                  <ul className="mt-4 space-y-3">
                    {study.limitations.map((limitation) => (
                      <li key={limitation} className="flex gap-3">
                        <span
                          aria-hidden="true"
                          className="mt-2 size-1.5 shrink-0 rounded-full bg-amber-600/70 dark:bg-amber-400/70"
                        />
                        <p className="max-w-3xl text-sm leading-6 text-foreground/85">{limitation}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>
            )}

            {/* ---- insight lifecycle states -------------------------------- */}
            {study.insightLifecycle && (
              <Section
                number={nextSection()}
                title="Insight Lifecycle States"
                id="insight-lifecycle"
              >
                <p className="max-w-3xl text-base leading-7 text-muted-foreground">
                  {study.insightLifecycle.summary}
                </p>
                <div className="mt-8 space-y-px overflow-hidden border border-border bg-border">
                  {study.insightLifecycle.states.map((state, i) => (
                    <div key={state.state} className="bg-background p-6">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                        <span className="text-[11px] font-semibold tracking-[0.14em] text-muted-foreground">
                          {String(i + 1).padStart(2, "0")}
                        </span>
                        <p className="text-sm font-semibold tracking-tight">{state.state}</p>
                        {state.next.length > 0 && (
                          <span className="ml-auto flex flex-wrap gap-1.5">
                            {state.next.map((to) => (
                              <span key={to} className="pill">
                                → {to}
                              </span>
                            ))}
                          </span>
                        )}
                      </div>
                      <p className="mt-4 max-w-3xl text-sm leading-6 text-muted-foreground">
                        {state.meaning}
                      </p>
                      <p className="eyebrow mt-5">Entry to this state</p>
                      <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
                        {state.entry}
                      </p>
                    </div>
                  ))}
                </div>
                <p className="eyebrow mt-8">Rules that gate the moves</p>
                <ul className="mt-4 space-y-5">
                  {study.insightLifecycle.rules.map((rule, i) => (
                    <li key={rule} className="flex gap-5">
                      <span className="text-[11px] font-semibold tracking-[0.14em] text-muted-foreground">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <p className="max-w-2xl text-sm leading-6 text-foreground/85">{rule}</p>
                    </li>
                  ))}
                </ul>
                <div className="mt-8 flex flex-wrap gap-1.5">
                  <EvidenceRow items={study.insightLifecycle.evidence} />
                </div>
              </Section>
            )}

            {/* ---- architecture -------------------------------------------- */}
            {study.architecture && (
              <Section number={nextSection()} title="Architecture" id="architecture">
                <ArchitectureDiagram architecture={study.architecture} />
              </Section>
            )}

            {/* ---- demo video ---------------------------------------------- */}
            {study.video && (
              <Section number={nextSection()} title="Demo" id="demo">
                <video
                  className="w-full rounded-[1.25rem] border border-border"
                  src={study.video.src}
                  poster={study.video.poster}
                  controls
                  preload="none"
                />
                <p className="mt-3 text-xs text-muted-foreground">{study.video.caption}</p>
              </Section>
            )}

            {/* ---- measurements + benchmark chart --------------------------- */}
            {(study.metrics.length > 0 || study.benchmarkChart) && (
              <Section number={nextSection()} title="Measurements" id="measurements">
                {study.metrics.length > 0 && (
                  <div className="grid gap-px overflow-hidden border border-border bg-border sm:grid-cols-2">
                    {study.metrics.map((metric) => (
                      <MetricCard key={metric.label} metric={metric} />
                    ))}
                  </div>
                )}
                {study.metrics.some((metric) => typeof metric.chart === "number") && (
                  <div className="mt-8 rounded-[1.25rem] border border-border p-6 sm:p-8">
                    <BenchmarkChart metrics={study.metrics} />
                  </div>
                )}
                {project.factsHistory.length >= 2 && (
                  <div className="mt-8 rounded-[1.25rem] border border-border p-6 sm:p-8">
                    <TestTrend history={project.factsHistory} />
                  </div>
                )}
                {study.benchmarkChart && (
                  <div className="mt-8 rounded-[1.25rem] border border-border p-6 sm:p-8">
                    <div className="flex flex-wrap items-baseline justify-between gap-3">
                      <h3 className="text-base font-semibold tracking-[-0.02em]">
                        {study.benchmarkChart.title}
                      </h3>
                      <p className="text-xs text-muted-foreground">{study.benchmarkChart.unit}</p>
                    </div>
                    <ul
                      className="mt-6 space-y-4"
                      aria-label={`${study.benchmarkChart.title} — ${study.benchmarkChart.unit}`}
                    >
                      {study.benchmarkChart.series.map((point) => {
                        const width = Math.max(0, Math.min(100, point.value));
                        return (
                          <li key={point.label}>
                            <div className="flex items-baseline justify-between gap-4">
                              <span className="text-sm font-medium tracking-tight">
                                {point.label}
                              </span>
                              <span className="text-sm tabular-nums text-muted-foreground">
                                {point.value} {study.benchmarkChart?.unit}
                              </span>
                            </div>
                            <div
                              className="mt-2 h-3 overflow-hidden rounded-full bg-muted"
                              role="img"
                              aria-label={`${point.label}: ${point.value} ${study.benchmarkChart?.unit}`}
                            >
                              <div
                                className="h-full rounded-full bg-foreground/70"
                                style={{ width: `${width}%` }}
                              />
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                    {study.benchmarkChart.note && (
                      <p className="mt-4 text-xs leading-5 text-muted-foreground">
                        {study.benchmarkChart.note}
                      </p>
                    )}
                    <EvidenceRow items={study.benchmarkChart.evidence} />
                  </div>
                )}
              </Section>
            )}

            {/* ---- outcomes ------------------------------------------------ */}
            {study.outcomes.length > 0 && (
              <Section number={nextSection()} title="What holds up" id="outcomes">
                <p className="mb-7 max-w-2xl text-sm leading-6 text-muted-foreground">
                  Each statement links to the thing that backs it. Nothing appears here without one.
                </p>
                <ul className="space-y-px overflow-hidden border border-border bg-border">
                  {study.outcomes.map((outcome) => (
                    <ClaimItem
                      key={outcome.statement}
                      claim={outcome}
                      ledgerClaim={ledgerClaimOf(project, outcome.ledgerClaimId)}
                    />
                  ))}
                </ul>
              </Section>
            )}

            {/* ---- trade-offs ---------------------------------------------- */}
            {study.tradeoffs.length > 0 && (
              <Section number={nextSection()} title="Trade-offs" id="tradeoffs">
                <div className="space-y-px overflow-hidden border border-border bg-border">
                  {study.tradeoffs.map((tradeoff) => (
                    <div key={tradeoff.choice} className="bg-background p-6">
                      <p className="text-sm font-semibold tracking-tight">{tradeoff.choice}</p>
                      <div className="mt-5 grid gap-5 sm:grid-cols-2">
                        <div>
                          <p className="eyebrow">What it gained</p>
                          <p className="mt-2 text-sm leading-6 text-muted-foreground">
                            {tradeoff.gained}
                          </p>
                        </div>
                        <div>
                          <p className="eyebrow">What it cost</p>
                          <p className="mt-2 text-sm leading-6 text-muted-foreground">
                            {tradeoff.gaveUp}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </Section>
            )}

            {/* ---- failed approaches --------------------------------------- */}
            {study.failedApproaches.length > 0 && (
              <Section number={nextSection()} title="What did not work" id="failed">
                <div className="space-y-px overflow-hidden border border-border bg-border">
                  {study.failedApproaches.map((failure) => (
                    <div key={failure.approach} className="bg-background p-6">
                      <p className="text-sm font-semibold tracking-tight">{failure.approach}</p>
                      <div className="mt-5 grid gap-5 sm:grid-cols-2">
                        <div>
                          <p className="eyebrow">Why it failed</p>
                          <p className="mt-2 text-sm leading-6 text-muted-foreground">
                            {failure.whyItFailed}
                          </p>
                        </div>
                        <div>
                          <p className="eyebrow">What changed</p>
                          <p className="mt-2 text-sm leading-6 text-muted-foreground">
                            {failure.whatItChanged}
                          </p>
                        </div>
                      </div>
                      {/* A recorded failure is a claim about why something was
                          abandoned, so it carries the same evidence rule as an
                          outcome. Three studies already carried `evidence` here
                          with the field silently dropped at render time. */}
                      <EvidenceRow items={failure.evidence} />
                    </div>
                  ))}
                </div>
              </Section>
            )}

            {/* ---- lessons -------------------------------------------------- */}
            {study.lessons.length > 0 && (
              <Section number={nextSection()} title="What I took from it" id="lessons">
                <ul className="space-y-6">
                  {study.lessons.map((lesson, i) => (
                    <li key={lesson} className="flex gap-5">
                      <span className="text-[11px] font-semibold tracking-[0.14em] text-muted-foreground">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <p className="max-w-2xl text-base leading-7 text-foreground/85">{lesson}</p>
                    </li>
                  ))}
                </ul>
              </Section>
            )}
            
            {/* ---- similar projects --------------------------------------- */}
            <SimilarCapabilities currentProject={project} maxResults={3} number={nextSection()} />
            </div>
          </div>
        </article>
        </EvidenceProjectContext.Provider>
        </SourceAccessContext.Provider>

        {/* ---- prev / next ------------------------------------------------- */}
        <nav
          className="mx-auto mt-10 grid max-w-[1380px] gap-px border-y border-border bg-border sm:grid-cols-2"
          aria-label="More projects"
        >
          {previous ? (
            <Link to={`/projects/${previous.slug}`} className="case-nav group">
              <span className="eyebrow flex items-center gap-2">
                <ArrowLeft className="size-3.5 transition-transform group-hover:-translate-x-1" />
                Previous
              </span>
              <span className="mt-4 text-2xl font-semibold tracking-[-0.04em]">{previous.name}</span>
            </Link>
          ) : (
            <span className="case-nav" aria-hidden="true" />
          )}
          {next && (
            <Link to={`/projects/${next.slug}`} className="case-nav group sm:text-right">
              <span className="eyebrow flex items-center gap-2 sm:justify-end">
                Next
                <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-1" />
              </span>
              <span className="mt-4 text-2xl font-semibold tracking-[-0.04em]">{next.name}</span>
            </Link>
          )}
        </nav>
      </main>

      <SiteFooter />
    </div>
  );
}

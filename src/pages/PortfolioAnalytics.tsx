import { ArrowRight } from "lucide-react";
import { Link } from "react-router";
import { SiteFooter, SiteHeader } from "@/components/portfolio/SiteChrome";
import { SiteMetadata } from "@/components/portfolio/SiteMetadata";
import { Skeleton } from "@/components/ui/skeleton";
import { PROJECT_ANALYTICS_TITLE, PROJECT_ANALYTICS_DESCRIPTION, collectionGraph } from "@/data/registry/structured-data.mjs";
// Only the overview renders on first visit. Loading the other nine views on
// demand keeps them out of the route's initial chunk.
const SkillMatcher = lazy(() => import("@/components/portfolio/SkillMatcher").then((m) => ({ default: m.SkillMatcher })));
const SkillsHeatmap = lazy(() => import("@/components/portfolio/SkillsHeatmap").then((m) => ({ default: m.SkillsHeatmap })));
const ProjectComplexityVisualizer = lazy(() => import("@/components/portfolio/ProjectComplexityVisualizer").then((m) => ({ default: m.ProjectComplexityVisualizer })));
const EvidenceVerificationTimeline = lazy(() => import("@/components/portfolio/EvidenceVerificationTimeline").then((m) => ({ default: m.EvidenceVerificationTimeline })));
const CapabilityEvolutionTimeline = lazy(() => import("@/components/portfolio/CapabilityEvolutionTimeline").then((m) => ({ default: m.CapabilityEvolutionTimeline })));
const InteractivePortfolioSimulator = lazy(() => import("@/components/portfolio/InteractivePortfolioSimulator").then((m) => ({ default: m.InteractivePortfolioSimulator })));
const RiskSignals = lazy(() => import("@/components/portfolio/RiskSignals").then((m) => ({ default: m.RiskSignals })));
const EvidenceReview = lazy(() => import("@/components/portfolio/EvidenceReview").then((m) => ({ default: m.EvidenceReview })));
const LedgerClaims = lazy(() => import("@/components/portfolio/LedgerClaims").then((m) => ({ default: m.LedgerClaims })));
import { projects, demonstratesOf } from "@/data/registry";
import { stageOrder, type Stage } from "@/data/registry/schema";
import { lazy, Suspense, useState, useEffect, type KeyboardEvent } from "react";

/**
 * Portfolio analytics: the registry's own counts, read out in one place.
 * Every figure is computed from the registry; nothing here is scored.
 */
const portfolioAnalytics = {
  buildStructuredData: ({ origin }: { origin: string }) =>
    collectionGraph({
      origin,
      route: "/analytics",
      title: PROJECT_ANALYTICS_TITLE,
      description: PROJECT_ANALYTICS_DESCRIPTION,
    }),
};

type AnalyticsTab =
  | "overview"
  | "resume"
  | "skills"
  | "complexity"
  | "verification"
  | "evolution"
  | "simulator"
  | "risk"
  | "review"
  | "ledger";

// Tab order drives both the roving tabindex and arrow-key navigation.
const tabIds: AnalyticsTab[] = [
  "overview",
  "resume",
  "skills",
  "complexity",
  "verification",
  "evolution",
  "simulator",
  "risk",
  "review",
  "ledger",
];

const tabLabels: Record<AnalyticsTab, string> = {
  overview: "Overview",
  resume: "Resume Matcher",
  skills: "Skills Heatmap",
  complexity: "Case-study shape",
  verification: "Evidence Timeline",
  evolution: "Capability Coverage",
  simulator: "Challenge Simulator",
  risk: "Risk signals",
  review: "Evidence review",
  ledger: "Claims Ledger",
};

const overviewLinks: { title: string; description: string; link: string }[] = [
  { title: "Skill matcher", description: "Check words from the registry against text you supply", link: "#resume" },
  { title: "Capability map", description: "Coverage counts from published case studies, not skill ratings", link: "#skills" },
  { title: "Case-study shape", description: "Counts of outcomes, limits, trade-offs, layers and evidence pointers", link: "#complexity" },
  { title: "Evidence timeline", description: "When each claim was last verified", link: "#verification" },
  { title: "Capability coverage", description: "Which capabilities published case studies record", link: "#evolution" },
  { title: "Challenge simulator", description: "Walk through real engineering decisions made during development", link: "#simulator" },
  { title: "Risk signals", description: "Facts that need attention, with no invented score", link: "#risk" },
  { title: "Evidence review", description: "The registry facts, with no score or verdict", link: "#review" },
  { title: "Claims ledger", description: "Every imported graded claim, its sample size and its limits", link: "#ledger" },
  { title: "All projects", description: "Every project with an honest stage label", link: "/projects" },
  { title: "Compare projects", description: "Two projects side by side, field by field", link: "/compare" },
];

function isAnalyticsTab(id: string): id is AnalyticsTab {
  return (tabIds as string[]).includes(id);
}

export default function PortfolioAnalytics() {
  // A direct load on /analytics#risk should open that tab, not overview.
  const [activeTab, setActiveTab] = useState<AnalyticsTab>(() => {
    const id = typeof window === "undefined" ? "" : window.location.hash.slice(1);
    return isAnalyticsTab(id) ? id : "overview";
  });

  // Back/forward navigation changes the hash without a React click handler.
  useEffect(() => {
    const syncFromHash = () => {
      const id = window.location.hash.slice(1);
      if (isAnalyticsTab(id)) setActiveTab(id);
    };
    window.addEventListener("hashchange", syncFromHash);
    return () => window.removeEventListener("hashchange", syncFromHash);
  }, []);

  // Mutating the URL from an event handler is a React Compiler violation;
  // effects are the correct place for this side effect. pushState (rather than
  // replaceState) keeps browser Back working for tab changes.
  useEffect(() => {
    const target = `#${activeTab}`;
    if (window.location.hash !== target) {
      window.history.pushState(
        null,
        "",
        `${window.location.pathname}${window.location.search}${target}`,
      );
    }
  }, [activeTab]);

  function openSection(link: string) {
    if (link.startsWith("#")) {
      setActiveTab(link.slice(1) as typeof activeTab);
    }
  }

  function selectTab(id: AnalyticsTab) {
    setActiveTab(id);
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, id: typeof activeTab) {
    const currentIndex = tabIds.indexOf(id);
    let nextId: typeof activeTab | undefined;
    switch (event.key) {
      case "ArrowRight":
        nextId = tabIds[(currentIndex + 1) % tabIds.length];
        break;
      case "ArrowLeft":
        nextId = tabIds[(currentIndex - 1 + tabIds.length) % tabIds.length];
        break;
      case "Home":
        nextId = tabIds[0];
        break;
      case "End":
        nextId = tabIds[tabIds.length - 1];
        break;
    }
    if (nextId) {
      event.preventDefault();
      selectTab(nextId);
      document.getElementById(`tab-${nextId}`)?.focus();
    }
  }

  // Calculate portfolio-wide metrics
  const portfolioMetrics = {
    totalProjects: projects.length,
    totalEvidence: projects.reduce((acc, p) => acc + (p.caseStudy.outcomes.filter(o => o.evidence.length > 0).length), 0),
    // An evidenced claim is an outcome that carries at least one piece of
    // evidence. This is the same definition proofSummary.evidencedClaims uses;
    // counting metrics here quietly reported a different, smaller number.
    verifiedClaims: projects.reduce(
      (acc, p) => acc + p.caseStudy.outcomes.filter(o => o.evidence.length > 0).length,
      0,
    ),
    // Measured numbers are a separate, genuine metric count (also counted on
    // the landing page as proofSummary.measuredMetrics).
    measuredMetrics: projects.reduce(
      (acc, p) => acc + p.caseStudy.metrics.length,
      0,
    ),
    techStackSize: Array.from(new Set(projects.flatMap(p => demonstratesOf(p).technical))).length,
    avgEvidencePerProject: projects.reduce((acc, p) => acc + p.caseStudy.outcomes.filter(o => o.evidence.length > 0).length, 0) / projects.length,
    liveDeployments: projects.filter(p => p.liveUrl).length,
    // Use the real stage vocabulary from the schema. The old distribution
    // counted "production" and "alpha", which are not stages the registry has,
    // so two of its four cards always showed zero.
    stageDistribution: Object.fromEntries(
      stageOrder.map((stage) => [stage, projects.filter((p) => p.stage === stage).length]),
    ) as Record<Stage, number>,
  };

  return (
    <div className="portfolio-shell">
      <SiteMetadata
        title={PROJECT_ANALYTICS_TITLE}
        description={PROJECT_ANALYTICS_DESCRIPTION}
        path="/analytics"
        image="/og/default.png"
        buildStructuredData={portfolioAnalytics.buildStructuredData}
      />
      <SiteHeader />
      <main id="main">
        <section className="mx-auto max-w-[1380px] px-5 pb-16 pt-36 sm:px-8 lg:px-12">
          <p className="eyebrow mb-6">Evidence</p>
          <h1 className="section-title max-w-4xl">
            Evidence,
            <br />
            <span className="text-muted-foreground">counted</span>
            <span className="accent-dot">.</span>
          </h1>
          <p className="mt-8 max-w-xl text-base leading-7 text-muted-foreground">
            Capability coverage, evidence density, verification dates and stated limits. Every
            figure is computed from the registry; no score or recommendation is invented.
          </p>

          <dl className="mt-12 grid gap-px border border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: "Projects", value: portfolioMetrics.totalProjects.toString() },
              { label: "Evidenced outcomes", value: portfolioMetrics.verifiedClaims.toString() },
              { label: "Skills tracked", value: portfolioMetrics.techStackSize.toString() },
              { label: "Live deployments", value: portfolioMetrics.liveDeployments.toString() },
            ].map(({ label, value }) => (
              <div key={label} className="bg-background p-6">
                <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  {label}
                </dt>
                <dd className="mt-2 text-3xl font-semibold tracking-[-0.04em]">{value}</dd>
              </div>
            ))}
          </dl>

          <div className="mt-8 flex flex-wrap gap-3">
            <a href="#resume" className="button-secondary" onClick={() => openSection("#resume")}>
              Skill matcher
            </a>
            <a href="#complexity" className="button-secondary" onClick={() => openSection("#complexity")}>
              Case-study shape
            </a>
            <a href="#review" className="button-secondary" onClick={() => openSection("#review")}>
              Evidence review
            </a>
          </div>
        </section>

        {/* Tabs */}
        <section className="border-b border-border">
          <div className="mx-auto max-w-[1380px] px-5 sm:px-8 lg:px-12">
            <nav
              role="tablist"
              aria-label="Analytics sections"
              className="-mb-px flex gap-6 overflow-x-auto whitespace-nowrap"
            >
              {tabIds.map((id) => (
                <button
                  key={id}
                  id={`tab-${id}`}
                  role="tab"
                  aria-selected={activeTab === id}
                  aria-controls={activeTab}
                  tabIndex={activeTab === id ? 0 : -1}
                  onClick={() => selectTab(id)}
                  onKeyDown={(event) => handleTabKeyDown(event, id)}
                  className={`border-b-2 px-1 py-4 text-sm font-semibold transition-colors ${
                    activeTab === id
                      ? "border-foreground text-foreground"
                      : "border-transparent text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {tabLabels[id]}
                </button>
              ))}
            </nav>
          </div>
        </section>

        {/* Tab Content — one panel whose id tracks the active tab so #resume,
            #skills, etc. deep links land on the matching section. */}
        <section
          role="tabpanel"
          id={activeTab}
          aria-labelledby={`tab-${activeTab}`}
          className="mx-auto max-w-[1380px] px-5 pb-24 pt-12 sm:px-8 lg:px-12"
        >
          {activeTab === "overview" && (
            <div className="space-y-16">
              <div>
                <h2 className="text-2xl font-semibold tracking-tight">At a glance</h2>
                <dl className="mt-6 grid gap-px border border-border bg-border sm:grid-cols-2 lg:grid-cols-5">
                  {[
                    { label: "Total projects", value: portfolioMetrics.totalProjects.toString() },
                    { label: "Measured metrics", value: portfolioMetrics.measuredMetrics.toString() },
                    { label: "Unique skills", value: portfolioMetrics.techStackSize.toString() },
                    { label: "Avg evidenced outcomes / project", value: portfolioMetrics.avgEvidencePerProject.toFixed(1) },
                    { label: "Live deployments", value: portfolioMetrics.liveDeployments.toString() },
                  ].map(({ label, value }) => (
                    <div key={label} className="bg-background p-6">
                      <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                        {label}
                      </dt>
                      <dd className="mt-2 text-3xl font-semibold tracking-[-0.04em]">{value}</dd>
                    </div>
                  ))}
                </dl>

                <div className="mt-8 border border-border p-6">
                  <h3 className="text-lg font-semibold tracking-tight">Project stages</h3>
                  <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-3">
                    {stageOrder.map((stage) => (
                      <div key={stage} className="flex items-baseline gap-2">
                        <dt className="text-sm text-muted-foreground">{stage}</dt>
                        <dd className="text-sm font-semibold">{portfolioMetrics.stageDistribution[stage]}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </div>

              <div>
                <h2 className="text-2xl font-semibold tracking-tight">Explore</h2>
                <ul className="mt-6 grid gap-px border border-border bg-border sm:grid-cols-2 lg:grid-cols-3">
                  {overviewLinks.map(({ title, description, link }) => {
                    const body = (
                      <>
                        <span className="text-lg font-semibold tracking-tight">{title}</span>
                        <span className="mt-2 text-sm leading-6 text-muted-foreground">{description}</span>
                        <span className="mt-4 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground group-hover:text-foreground">
                          Open
                          <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                        </span>
                      </>
                    );
                    const className = "group flex h-full flex-col p-6 transition-colors hover:bg-muted";
                    return (
                      <li key={title} className="bg-background">
                        {link.startsWith("#") ? (
                          <a href={link} onClick={() => openSection(link)} className={className}>
                            {body}
                          </a>
                        ) : (
                          <Link to={link} className={className}>
                            {body}
                          </Link>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          )}

          <Suspense
            fallback={
              <div className="space-y-4" role="status" aria-label="Loading section">
                <Skeleton className="h-8 w-56" />
                <Skeleton className="h-4 w-full max-w-2xl" />
                <Skeleton className="h-4 w-full max-w-xl" />
                <Skeleton className="h-48 w-full" />
              </div>
            }
          >
            {activeTab === "resume" && (
              <div className="max-w-4xl">
                <SkillMatcher />
              </div>
            )}

            {activeTab === "skills" && (
              <div className="max-w-6xl">
                <SkillsHeatmap />
              </div>
            )}

            {activeTab === "complexity" && (
              <div className="max-w-6xl">
                <ProjectComplexityVisualizer />
              </div>
            )}

            {activeTab === "verification" && (
              <div className="max-w-6xl">
                <EvidenceVerificationTimeline />
              </div>
            )}

            {activeTab === "evolution" && (
              <div className="max-w-6xl">
                <CapabilityEvolutionTimeline />
              </div>
            )}

            {activeTab === "simulator" && (
              <div className="max-w-6xl">
                <InteractivePortfolioSimulator />
              </div>
            )}

            {activeTab === "risk" && (
              <div className="max-w-6xl">
                <RiskSignals />
              </div>
            )}

            {activeTab === "review" && (
              <div className="max-w-6xl">
                <EvidenceReview />
              </div>
            )}

            {activeTab === "ledger" && (
              <div className="max-w-6xl">
                <LedgerClaims />
              </div>
            )}
          </Suspense>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}

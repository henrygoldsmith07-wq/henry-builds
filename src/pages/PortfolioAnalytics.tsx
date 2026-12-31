import { ArrowRight, BarChart3, BookOpen, Briefcase, Calendar, CheckCircle2, FileText, Globe, GitBranch, Grid, Hash, LayoutTemplate, ShieldAlert, ShieldCheck, TrendingUp } from "lucide-react";
import { Link } from "react-router";
import { SiteFooter, SiteHeader } from "@/components/portfolio/SiteChrome";
import { SiteMetadata } from "@/components/portfolio/SiteMetadata";
import { PROJECT_ANALYTICS_TITLE, PROJECT_ANALYTICS_DESCRIPTION, collectionGraph } from "@/data/registry/structured-data.mjs";
// Only the overview renders on first visit. Loading the other eight views on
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
 * Portfolio Intelligence Hub - Advanced analytics and insights
 * 
 * Aggregates all advanced portfolio features into a single destination
 * for deeper engagement with hiring managers and technical evaluators.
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
        {/* Hero */}
        <section className="mx-auto max-w-[1380px] px-5 pb-14 pt-28 sm:px-8 lg:px-12">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            Portfolio analytics
          </p>
          <h1 className="mt-4 max-w-3xl text-4xl font-semibold tracking-[-0.04em] sm:text-6xl">
            Portfolio Intelligence Platform
          </h1>
          <p className="mt-5 max-w-2xl text-lg leading-relaxed text-muted-foreground">
            Read the engineering work from several angles — capability distribution, evidence density,
            verification dates and stated limits. Every figure here comes from the registry; no score
            or recommendation is invented.
          </p>

          <dl className="mt-10 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border bg-border lg:grid-cols-4">
            {[
              { label: "Projects", value: portfolioMetrics.totalProjects.toString() },
              { label: "Evidenced outcomes", value: portfolioMetrics.verifiedClaims.toString() },
              { label: "Skills tracked", value: portfolioMetrics.techStackSize.toString() },
              { label: "Live deployments", value: portfolioMetrics.liveDeployments.toString() },
            ].map(({ label, value }) => (
              <div key={label} className="bg-background p-6">
                <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{label}</dt>
                <dd className="mt-3 text-5xl font-semibold tracking-[-0.04em] tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>

          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            {[
              { title: "Skill matcher", desc: "Check words from the registry against text you supply", link: "#resume", icon: FileText },
              { title: "Case-study shape", desc: "Counts of outcomes, limits, trade-offs, layers and evidence pointers", link: "#complexity", icon: TrendingUp },
              { title: "Evidence review", desc: "The registry facts behind the proof summary", link: "#review", icon: ShieldCheck },
            ].map(({ title, desc, link, icon: Icon }) => (
              <a
                key={title}
                href={link}
                onClick={() => openSection(link)}
                className="group flex items-start gap-3 rounded-2xl border border-border bg-background p-5 transition-colors hover:border-foreground/25"
              >
                <Icon className="mt-0.5 size-5 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" aria-hidden="true" />
                <span>
                  <span className="block text-base font-semibold tracking-tight">{title}</span>
                  <span className="mt-1 block text-sm text-muted-foreground">{desc}</span>
                </span>
              </a>
            ))}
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
              {[
                { id: "overview", label: "Overview", icon: Grid },
                { id: "resume", label: "Resume Matcher", icon: FileText },
                { id: "skills", label: "Skills Heatmap", icon: BarChart3 },
                { id: "complexity", label: "Case-study shape", icon: TrendingUp },
                { id: "verification", label: "Evidence Timeline", icon: Calendar },
                { id: "evolution", label: "Capability Coverage", icon: GitBranch },
                { id: "simulator", label: "Challenge Simulator", icon: LayoutTemplate },
                { id: "risk", label: "Risk signals", icon: ShieldAlert },
                { id: "review", label: "Evidence review", icon: ShieldCheck },
                { id: "ledger", label: "Claims Ledger", icon: BookOpen },
              ].map(({ id, label, icon: Icon }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    id={"tab-" + id}
                    role="tab"
                    aria-selected={active}
                    aria-controls={activeTab}
                    tabIndex={active ? 0 : -1}
                    onClick={() => selectTab(id as typeof activeTab)}
                    onKeyDown={(event) => handleTabKeyDown(event, id as typeof activeTab)}
                    className={
                      "flex items-center gap-2 border-b-2 px-1 py-4 text-sm font-semibold transition-colors " +
                      (active
                        ? "border-primary text-foreground"
                        : "border-transparent text-muted-foreground hover:text-foreground")
                    }
                  >
                    <Icon className="size-4" aria-hidden="true" />
                    {label}
                  </button>
                );
              })}
            </nav>
          </div>
        </section>

        {/* Tab Content — one panel whose id tracks the active tab so #resume,
            #skills, etc. deep links land on the matching section. */}
        <section
          role="tabpanel"
          id={activeTab}
          aria-labelledby={"tab-" + activeTab}
          className="mx-auto max-w-[1380px] px-5 pb-24 sm:px-8 lg:px-12"
        >
          {activeTab === "overview" && (
            <div className="space-y-16 pt-12">
              {/* Portfolio Summary Cards */}
              <div>
                <h2 className="mb-6 text-2xl font-semibold tracking-tight">At a Glance</h2>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                  {[
                    { label: "Total Projects", value: portfolioMetrics.totalProjects.toString(), icon: Hash },
                    { label: "Measured Metrics", value: portfolioMetrics.measuredMetrics.toString(), icon: CheckCircle2 },
                    { label: "Unique Skills", value: portfolioMetrics.techStackSize.toString(), icon: Briefcase },
                    { label: "Avg evidenced outcomes / project", value: portfolioMetrics.avgEvidencePerProject.toFixed(1), icon: FileText },
                    { label: "Live Deployments", value: portfolioMetrics.liveDeployments.toString(), icon: Globe },
                  ].map(({ label, value, icon: Icon }) => (
                    <div key={label} className="rounded-2xl border border-border bg-background p-6">
                      <span className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                        <Icon className="size-4" aria-hidden="true" /> {label}
                      </span>
                      <span className="mt-3 block text-4xl font-semibold tracking-[-0.04em] tabular-nums">{value}</span>
                    </div>
                  ))}
                </div>

                {/* Stage Distribution */}
                <div className="mt-6 rounded-2xl border border-border bg-background p-6">
                  <h3 className="mb-4 text-lg font-semibold tracking-tight">Project Stages</h3>
                  <div className="flex flex-wrap gap-3">
                    {stageOrder.map((stage) => (
                      <div key={stage} className="flex items-center gap-2 rounded-xl border border-border px-4 py-2.5">
                        <span className="size-2.5 rounded-full bg-foreground/30" />
                        <span className="text-sm font-medium">{stage}</span>
                        <span className="rounded-full bg-foreground/10 px-2 py-0.5 text-xs font-semibold tabular-nums">{portfolioMetrics.stageDistribution[stage]}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Quick Access Links */}
              <div>
                <h2 className="mb-6 text-2xl font-semibold tracking-tight">Explore Deeply</h2>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {[
                    {
                      title: "Skill matcher",
                      description: "Check words from the registry against text you supply",
                      link: "#resume",
                      icon: FileText,
                    },
                    {
                      title: "Capability map",
                      description: "Coverage counts from published case studies, not skill ratings",
                      link: "#skills",
                      icon: BarChart3,
                    },
                    {
                      title: "Case-study shape",
                      description: "Counts of outcomes, limits, trade-offs, layers and evidence pointers",
                      link: "#complexity",
                      icon: TrendingUp,
                    },
                    {
                      title: "Evidence Verification Timeline",
                      description: "When each claim was last verified - transparent proof tracking",
                      link: "#verification",
                      icon: Calendar,
                    },
                    {
                      title: "Capability Coverage",
                      description: "Which capabilities published case studies record, not a learning timeline",
                      link: "#evolution",
                      icon: GitBranch,
                    },
                    {
                      title: "Challenge Simulator",
                      description: "Walk through real engineering decisions made during development",
                      link: "#simulator",
                      icon: LayoutTemplate,
                    },
                    {
                      title: "Risk signals",
                      description: "Facts that need attention, with no invented score",
                      link: "#risk",
                      icon: ShieldAlert,
                    },
                    {
                      title: "Claims Ledger",
                      description: "Every imported graded claim, its sample size and its limits",
                      link: "#ledger",
                      icon: BookOpen,
                    },
                    {
                      title: "All projects",
                      description: "Every project with an honest stage label",
                      link: "/projects",
                      icon: Grid,
                    },
                  ].map(({ title, description, link, icon: Icon }) => (
                    <Link
                      key={title}
                      to={link}
                      onClick={() => openSection(link)}
                      className="group rounded-2xl border border-border bg-background p-6 transition-colors hover:border-foreground/25"
                    >
                      <Icon className="size-5 text-muted-foreground transition-colors group-hover:text-primary" aria-hidden="true" />
                      <h3 className="mt-4 text-lg font-semibold tracking-tight">{title}</h3>
                      <p className="mt-2 text-sm text-muted-foreground">{description}</p>
                      <span className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-foreground/80 transition-colors group-hover:text-primary">
                        Explore →
                        <ArrowRight className="size-3 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                      </span>
                    </Link>
                  ))}
                </div>
              </div>

              {/* For Hiring Managers */}
              <div>
                <h2 className="mb-6 text-2xl font-semibold tracking-tight">For Hiring Managers & Evaluators</h2>
                <div className="rounded-2xl border border-border bg-background p-6 sm:p-8">
                  <p className="text-lg leading-7 text-muted-foreground">
                    Use this platform to evaluate technical competence through actual shipped work, not resumes. Every metric is derived from verified evidence.
                  </p>
                  <ol className="mt-6 space-y-4">
                    {[
                      { step: "Review capability map", desc: "Coverage counts from published case studies" },
                      { step: "Check case-study shape", desc: "Counts of outcomes, limits, trade-offs, layers and evidence pointers" },
                      { step: "Analyze Evidence Timeline", desc: "Verify what's current vs. stale claims" },
                      { step: "Review capability coverage", desc: "Which capabilities published case studies record" },
                      { step: "Walk Challenge Simulator", desc: "Experience real engineering decision-making" },
                      { step: "Evaluate Risk Factors", desc: "Understand where projects might need maintenance" },
                      { step: "Read the evidence review", desc: "The registry facts, with no score or verdict" },
                    ].map(({ step, desc }, i) => (
                      <li key={step} className="flex items-start gap-4">
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold tabular-nums text-primary">
                          {i + 1}
                        </span>
                        <div className="flex-1">
                          <p className="font-semibold">{step}</p>
                          <p className="mt-1 text-sm text-muted-foreground">{desc}</p>
                        </div>
                      </li>
                    ))}
                  </ol>

                  <div className="mt-8 grid gap-4 sm:grid-cols-3">
                    {[
                      { title: "Evidence review", link: "#review", icon: ShieldCheck, caption: "Navigate on this page →" },
                      { title: "Compare Projects", link: "/compare", icon: Grid, caption: "Open page →" },
                      { title: "View All Work", link: "/projects", icon: Globe, caption: "Open page →" },
                    ].map(({ title, link, icon: Icon, caption }) => {
                      const body = (
                        <>
                          <Icon className="size-5 text-muted-foreground transition-colors group-hover:text-primary" aria-hidden="true" />
                          <h4 className="mt-3 text-lg font-semibold tracking-tight">{title}</h4>
                          <p className="mt-1 text-sm text-muted-foreground">{caption}</p>
                        </>
                      );
                      const className = "group rounded-2xl border border-border p-5 transition-colors hover:border-foreground/25";
                      return link.startsWith("#") ? (
                        <a key={title} href={link} onClick={() => openSection(link)} className={className}>
                          {body}
                        </a>
                      ) : (
                        <Link key={title} to={link} onClick={() => openSection(link)} className={className}>
                          {body}
                        </Link>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          <Suspense
            fallback={
              <p className="p-8 text-sm text-muted-foreground">Loading section…</p>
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

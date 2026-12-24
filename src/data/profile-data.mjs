/**
 * The authored profile, as pure ESM.
 *
 * The static generator needs the same personal identifiers the browser uses —
 * the GitHub URL and `knowsAbout` behind the Person JSON-LD graph — and cannot
 * import `profile.ts`, whose `import.meta.env` line is browser-only. Before
 * this file the generator hardcoded the GitHub URL and silently dropped
 * `knowsAbout`, so the crawler-visible page described a person with fewer
 * checkable attributes than the hydrated page described for the same URL.
 *
 * Moving the literals here follows the pattern of publication.mjs and
 * freshness.mjs: no `node:` imports, no browser globals, so Node scripts and
 * the Vite bundle load the identical object and the two renderers cannot drift.
 *
 * `profile.ts` re-exports this as `profile` with `siteUrl` added from
 * `import.meta.env`, so every existing consumer keeps working unchanged.
 *
 * No address, handle or URL in this file may be invented. Fields that are not
 * populated stay empty strings; the contact block renders only what is present.
 */
export const profileData = {
  siteName: "Henry Goldsmith",
  siteTitle: "Henry Goldsmith — Software, evidence-first",
  siteDescription:
    "Projects by Henry Goldsmith, each with a stage label, the numbers behind it and a link to the source. Prototypes are labelled as prototypes.",
  name: "Henry Goldsmith",
  monogram: "HG",
  role: "Student developer — product engineering & applied AI",
  /**
   * The one-line version of what he is trying to become, used as the hero's
   * supporting line and the Person structured-data `jobTitle`.
   *
   * "Student · Developer" was accurate and said nothing: it did not tell a
   * reader which problems he picks or what he is trying to get better at. The
   * claims below are the ones the registry actually supports — an AI boundary
   * held narrow and testable across several projects, and a preference for
   * shipping the constraint rather than the feature.
   */
  roleSummary:
    "I build small products end to end, keep the AI part narrow enough to test, and write down what the thing actually does.",
  statement: "Build it, measure it, say what it actually does.",
  intro:
    "I build software around problems I run into myself, then try to be honest about how far each one actually got. Every project here carries a stage label, and every number links to the thing that produced it.",

  /** Shown in the About section. Kept short and specific. */
  about: [
    "Most of these projects start with a small frustration — a revision system that scattered across five apps, a pantry nobody could keep accurate, a debate I lost because I could not name why my argument was weak.",
    "The part I find interesting is not getting something working once. It is deciding what a product should refuse to do, and then making that refusal something a test can check.",
  ],

  /** The three ideas the work keeps coming back to. */
  principles: [
    {
      title: "Deterministic core, narrow AI boundary",
      description:
        "Where a model is involved, it writes sentences. Scores, schedules and decisions are computed in code so they are reproducible and testable — and so the product still works with no provider configured.",
    },
    {
      title: "A claim needs a source",
      description:
        "Numbers carry the method that produced them. Coverage figures match the granularity of the underlying data. If something cannot be pointed at, it does not get stated.",
    },
    {
      title: "Say what it isn't",
      description:
        "Every project here says what stage it is at and what I did not build. A prototype labelled as a prototype is more useful than a prototype described as a product.",
    },
  ],

  /**
   * What he is doing now.
   *
   * This used to say "mostly in one monorepo", which stopped being true during
   * the 2026-08 migration: every project now lives in its own repository, and
   * the README says so. Profile copy that contradicts the repository is worse
   * than no copy, so it names the architecture that is actually there.
   */
  currently:
    "Building the projects listed here. Each one is its own repository now — they left the shared monorepo during the 2026-08 migration, which is why the archive is split across a dozen private repos rather than one tree.",
  learning: "Statistics, testing strategy and how to design a product constraint.",
  outsideCoding: "Fitness, cycling and football.",
  approach: "Start with a problem I actually have.",

  /** Used for Person structured data. */
  knowsAbout: [
    "Software development",
    "TypeScript",
    "React",
    "Product design",
    "Applied statistics",
    "Accessibility",
    "Test automation",
  ],

  /**
   * The areas the work keeps coming back to.
   *
   * Every one of these is derivable from the registry rather than aspirational:
   * each names projects that demonstrate it, and the matching `/compare` view
   * finds them from the same fields. If a line here cannot be pointed at, it
   * does not belong here.
   */
  focus: [
    {
      title: "Product engineering",
      description:
        "Small tools built end to end around a problem I actually hit — a revision system that scattered across five apps, a pantry nobody could keep accurate, a debate I lost because I could not name why my argument was weak.",
      slugs: ["revise", "forq", "noticed"],
    },
    {
      title: "Learning tools",
      description:
        "Software that has to teach something and then admit what it has not proven. The Spanish app knows roughly where you are; the revision app marks against a mark scheme it has only double-marked internally.",
      slugs: ["le-studio-french", "revise", "rapport"],
    },
    {
      title: "Applied AI, held to a narrow boundary",
      description:
        "Where a model is involved it writes sentences; scores, schedules and decisions are computed in code so they stay reproducible and testable — and the product still runs with no provider configured.",
      slugs: ["rapport", "pulse", "reflect", "revise"],
    },
    {
      title: "Developer tooling",
      description:
        "Command-line and systems work: parsers, compression strategies and a benchmark harness that fails the build if a reduction ever costs a line the reader needed.",
      slugs: ["rtk", "dictation-typer", "meeting-recorder"],
    },
    {
      title: "Evidence-driven software",
      description:
        "This site. Every claim carries a stage label and a link to whatever produced it, and stale data is shown as stale rather than quietly dropped.",
      slugs: [],
    },
  ],

  /**
   * The productised offer for local businesses.
   *
   * Every deliverable, price and term below is copied from the money fleet's
   * websites-local sector kit (Shared/ai-money/sectors/websites-local/OFFER.md,
   * 23 Dec 2026) — The Websmith Fix. Nothing here is invented: the founding
   * rate, the 7-day timeline and the exclusions are the offer file's own
   * wording. It is a founding draft, so the section is published only once
   * Henry approves the offer; the PR that added it says so.
   */
  offer: {
    title: "A website in",
    titleMuted: "7 days",
    heroLine:
      "For Cardiff businesses: a one-page website, live in 7 days — £250 fixed.",
    intro:
      "For Cardiff businesses with no website — or a Google \"website\" button that goes to Facebook, Instagram, a Blogspot or a dead link. One business at a time, built from your real details and reviews: no invented facts, no stock photos, no fake testimonials.",
    deliverables: [
      {
        title: "One-page mobile site",
        description:
          "A single file with your name, address, phone, hours, what you do, real review quotes, a map link and one clear action. Zero JavaScript, no stock images. Yours to host for free, or hosted on a free tier once you approve launch.",
      },
      {
        title: "Google Business Profile rewrite",
        description:
          "Done with you, on your own Google account: name, category, address, phone, hours, a 750-character description, services, website link and a photo checklist. You stay in control of your Google account.",
      },
      {
        title: "Three review replies in your voice",
        description:
          "Written from your real public reviews, each under 50 words, plus a one-page rule card for 1–2 star reviews. You approve every word before anything is posted.",
      },
      {
        title: "15-minute handover",
        description:
          "A walkthrough in person or on the phone, and a one-page \"what changed\" sheet listing every change and where each fact came from.",
      },
    ],
    terms: [
      {
        label: "Fixed price",
        value: "£250",
        note: "£125 to start, £125 on handover. Founding rate for the first three Cardiff businesses, in exchange for a short testimonial and permission to show the finished work.",
      },
      {
        label: "After the first three",
        value: "£350",
        note: "The standard rate once three live sites carry testimonials.",
      },
      {
        label: "Keep-it-fresh, optional",
        value: "£39/month",
        note: "Four review replies, one Google post, and hours or holiday updates. Cancel anytime.",
      },
      {
        label: "Delivered in",
        value: "7 days",
        note: "From the deposit: Day 1 call, listing and replies by Day 3, site by Day 5, handover on Day 7.",
      },
    ],
    notIncluded:
      "Not included: paid ads, photography, video or social media management; posting as your business or logging into your Google account; a booking system (the site links to the one you already use); domain or hosting fees — free hosting is included, and a custom domain is optional and paid by you.",
  },

  /**
   * Contact and the CV link.
   *
   * Fields that are not populated are left as empty strings rather than filled
   * with something plausible: the contact block renders only what is present,
   * so adding an address here is the single edit that puts it on the page. No
   * address, handle or URL in this file may be invented.
   *
   * `cv` is a path under /public, not an external link, so it is served by the
   * same origin as the site and does not leak a third-party profile URL.
   */
  contact: {
    github: "https://github.com/henrygoldsmith07-wq",
    /**
     * Prefilled GitHub issue for enquiries. GitHub is the only contact channel
     * the site publishes (no email), so this is the one-click way to start a
     * conversation: the visitor edits the template and posts it themselves.
     * Nothing is sent by the site. The repo's issues are public, so the
     * template asks only for what the sender chooses to share.
     */
    issueUrl:
      "https://github.com/henrygoldsmith07-wq/henry-builds/issues/new?title=Enquiry&body=Business%20name%20(if%20any)%3A%0AWhat%20you%20need%3A%0ABest%20way%20to%20reply%3A%0A",
    /** Empty until he supplies one; the site hides the row rather than showing a dead mailto. */
    email: "",
    /** Empty until he supplies one. */
    linkedin: "",
    /** Public CV file under /public, or "" for none. */
    cv: "",
    /** Short status line shown next to the contact actions. Not a promise of availability. */
    availability: "",
  },
};

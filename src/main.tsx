import {
  Component,
  StrictMode,
  Suspense,
  lazy,
  useEffect,
  type ErrorInfo,
  type ReactNode,
} from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes, useLocation } from "react-router";
import "./index.css";
import "./types/global.d.ts";
import { Skeleton } from "@/components/ui/skeleton";
// Imported through the `@/` specifier so the build-time alias in
// `vite.config.ts` matches it; a relative "./lib/vly-optional" would resolve to
// the real module and defeat the whole point.
import * as vlyOptional from "@/lib/vly-optional";

const Landing = lazy(() => import("./pages/Landing.tsx"));
const NotFound = lazy(() => import("./pages/NotFound.tsx"));
const Projects = lazy(() => import("./pages/Projects.tsx"));
const Compare = lazy(() => import("./pages/Compare.tsx"));
const BuildLog = lazy(() => import("./pages/BuildLog.tsx"));
const CaseStudy = lazy(() => import("./pages/CaseStudy.tsx"));
const PortfolioAnalytics = lazy(() => import("./pages/PortfolioAnalytics.tsx"));

const isVlyDeployment =
  typeof window !== "undefined" &&
  window.location.hostname.endsWith(".vly.sh");

function isTrustedVlyParent(hostname: string) {
  return (
    hostname === "vly.sh" ||
    hostname.endsWith(".vly.sh") ||
    hostname === "freebuff.com" ||
    hostname.endsWith(".freebuff.com")
  );
}

function resolveVlyParentOrigin() {
  if (
    typeof window === "undefined" ||
    window.parent === window ||
    !isVlyDeployment
  ) {
    return null;
  }

  try {
    const referrer = document.referrer ? new URL(document.referrer) : null;
    if (!referrer) return null;

    const configured = import.meta.env.VITE_VLY_PARENT_ORIGIN as
      | string
      | undefined;
    if (configured) {
      const allowed = new URL(configured).origin;
      return referrer.origin === allowed ? allowed : null;
    }

    return isTrustedVlyParent(referrer.hostname) ? referrer.origin : null;
  } catch {
    return null;
  }
}

const vlyParentOrigin = resolveVlyParentOrigin();

/**
 * The build emits one static HTML file per route (`/projects.html`,
 * `/projects/arise.html`) so crawlers that never run JavaScript still get
 * correct metadata. Anything serving `dist/` as-is — a plain static host, or
 * Lighthouse CI's own server — hands the browser that .html URL.
 *
 * React Router matches on the full pathname, so `/projects/arise.html` matched
 * no route, fell through to the `*` NotFound page, and that page's
 * `noIndex` rewrote the served `<meta name="robots">` to "noindex, nofollow".
 * The result: the portfolio declared its own case studies unindexable, and the
 * Lighthouse SEO budget failed on routes that are supposed to be indexable.
 *
 * Dropping the extension makes those URLs resolve to the real routes. This is
 * a `replaceState` rather than a redirect so the address bar shows the clean
 * canonical path — the same thing `cleanUrls` does on Vercel. Nothing is
 * re-requested; only the router's idea of the path changes.
 *
 * `/404.html` becomes `/404`, which still matches no route and still renders
 * NotFound, so the deliberate noindex on the 404 page is preserved.
 */
function normalizeCleanUrlPathname(): void {
  if (typeof window === "undefined") return;
  const { pathname, search, hash } = window.location;
  if (!pathname.endsWith(".html")) return;
  const clean = pathname.replace(/\.html$/, "") || "/";
  window.history.replaceState(null, "", `${clean}${search}${hash}`);
}

normalizeCleanUrlPathname();

/**
 * Vly's editor integration.
 *
 * Resolved through `@/lib/vly-optional`, which `vite.config.ts` aliases to a
 * stub unless `VITE_VLY_APP_ID` is set. A `lazy(() => import(...))` written
 * inline here would still emit its chunk — the dynamic import stays reachable
 * through `lazy()` and the dead branch is only known at runtime — so `dist/`
 * carried ~289 KB of toolbar and ~73 KB of instrumentation that no visitor on
 * the production domain could ever execute.
 *
 * The same flag decides whether `vlyPlugin()` is registered in the Vite config,
 * so the toolbar cannot appear without the editor that drives it.
 */
const { VlyToolbar, VlyInstrumentation } = vlyOptional;

function RouteLoading() {
  return (
    <div
      className="portfolio-shell min-h-screen bg-background text-foreground"
      role="status"
      aria-label="Loading page"
    >
      <div className="mx-auto max-w-[1380px] px-5 pt-32 sm:px-8 lg:px-12">
        <Skeleton className="h-3 w-40" />
        <Skeleton className="mt-8 h-14 w-full max-w-3xl" />
        <Skeleton className="mt-3 h-14 w-2/3 max-w-xl" />
        <Skeleton className="mt-10 h-4 w-full max-w-md" />
        <Skeleton className="mt-3 h-4 w-2/3 max-w-sm" />
      </div>
    </div>
  );
}

class PublicErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Portfolio render failed", error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;

    return (
      <main
        id="main"
        className="flex min-h-screen items-center justify-center bg-background px-6 text-foreground"
      >
        <div className="max-w-md text-center">
          <p className="eyebrow">Something went wrong</p>
          <h1 className="mt-4 text-3xl font-semibold tracking-tight">
            This page could not render.
          </h1>
          <p className="mt-4 text-sm leading-6 text-muted-foreground">
            Reload the page once. If the problem persists, return to the
            portfolio home page.
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              className="button-primary"
              onClick={() => window.location.reload()}
            >
              Reload
            </button>
            <a href="/" className="button-secondary">
              Home
            </a>
          </div>
        </div>
      </main>
    );
  }
}

function OptionalVlyInstrumentation({ children }: { children: ReactNode }) {
  if (!VlyInstrumentation) return <>{children}</>;

  return (
    <Suspense fallback={null}>
      <VlyInstrumentation>{children}</VlyInstrumentation>
    </Suspense>
  );
}

/**
 * Restores scroll position across client-side navigations, and honours a hash
 * so links like /#about work from any page rather than only from the landing page.
 */
function ScrollManager() {
  const location = useLocation();

  useEffect(() => {
    if (!location.hash) {
      window.scrollTo({ top: 0, left: 0 });
      return;
    }

    const targetId = decodeURIComponent(location.hash.slice(1));
    let timer = 0;
    const scrollToTarget = () => {
      if (!document.getElementById(targetId)) return false;

      // A lazy route can still be committing DOM changes when the target first
      // appears. Scrolling at that instant measures a temporary layout; a
      // smooth scroll then chases the target as the page settles and can end
      // up at the footer instead of the section. Wait one short turn for the
      // final layout, then scroll to the current element with that id.
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const target = document.getElementById(targetId);
        if (!target) return;

        // The site header is fixed. Give fragment targets enough scroll margin
        // to remain visible below it instead of hiding their first line behind
        // the navigation after scrollIntoView aligns them with the viewport top.
        const header = document.querySelector<HTMLElement>(".site-nav");
        const headerHeight = header?.getBoundingClientRect().height ?? 0;
        target.style.scrollMarginTop = `${headerHeight + 16}px`;
        const reduceMotion = window.matchMedia(
          "(prefers-reduced-motion: reduce)",
        ).matches;
        target.scrollIntoView({
          behavior: reduceMotion ? "auto" : "smooth",
          block: "start",
        });
      }, 120);
      return true;
    };

    // Route components are lazy-loaded. On a cross-page hash navigation the
    // destination section may not exist on the first effect, so wait for the
    // Suspense boundary to mount it instead of silently falling back to the top.
    if (scrollToTarget()) return () => window.clearTimeout(timer);

    const observer = new MutationObserver(() => {
      if (scrollToTarget()) observer.disconnect();
    });
    observer.observe(document.body, { childList: true, subtree: true });

    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, [location.pathname, location.hash]);

  return null;
}

/** Vly iframe navigation bridge. Never mounted on the public portfolio. */
function RouteSyncer() {
  const location = useLocation();

  useEffect(() => {
    if (!vlyParentOrigin) return;
    window.parent.postMessage(
      { type: "iframe-route-change", path: location.pathname },
      vlyParentOrigin,
    );
  }, [location.pathname]);

  useEffect(() => {
    function handleMessage(event: MessageEvent) {
      // Only the embedding parent is allowed to drive browser history. Without
      // this guard, any window holding a reference to the preview could send a
      // forged navigation message because postMessage events are cross-origin.
      if (
        !vlyParentOrigin ||
        event.source !== window.parent ||
        event.origin !== vlyParentOrigin
      ) {
        return;
      }

      if (event.data?.type === "navigate") {
        if (event.data.direction === "back") window.history.back();
        if (event.data.direction === "forward") window.history.forward();
      }
    }
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, []);

  return null;
}

function AppRoutes() {
  return (
    <BrowserRouter>
      {vlyParentOrigin && <RouteSyncer />}
      <ScrollManager />
      <Suspense fallback={<RouteLoading />}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/projects" element={<Projects />} />
          <Route path="/compare" element={<Compare />} />
          <Route path="/build-log" element={<BuildLog />} />
          <Route path="/analytics" element={<PortfolioAnalytics />} />
          <Route path="/projects/:slug" element={<CaseStudy />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {VlyToolbar && (
      <Suspense fallback={null}>
        <VlyToolbar />
      </Suspense>
    )}
    <OptionalVlyInstrumentation>
      <PublicErrorBoundary>
        <AppRoutes />
      </PublicErrorBoundary>
    </OptionalVlyInstrumentation>
  </StrictMode>,
);

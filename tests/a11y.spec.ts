import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { allRoutes, projectSlugs } from "./routes";

/**
 * Accessibility audit over every published route, in both colour schemes.
 *
 * Serious and critical violations fail the build. Minor and moderate ones are
 * reported in the test output so they are visible without blocking a merge on
 * a colour-contrast nit in a decorative illustration.
 */
const BLOCKING = new Set(["serious", "critical"]);

for (const route of allRoutes) {
  for (const theme of ["light", "dark"] as const) {
    test(`${route.name} has no serious accessibility violations (${theme})`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: theme });
      // The site honours prefers-reduced-motion by rendering final states
      // immediately (see the reveal variants). Emulating it here keeps axe
      // from sampling elements mid-entrance, where a fading overlay reads as
      // a contrast violation that no user ever sees.
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      await page.addInitScript((mode) => {
        window.localStorage.setItem("henry-theme", mode);
      }, theme);

      const pageErrors: string[] = [];
      page.on("pageerror", (error) => pageErrors.push(error.message));

      await page.goto(route.path);
      await page.waitForLoadState("networkidle");

      // An empty page has no accessibility violations, so without this the
      // suite goes green when the app fails to boot. Assert it rendered first.
      await expect(page.locator("#root > *")).not.toHaveCount(0);
      await expect(page.locator("main")).toBeVisible();
      expect(pageErrors, `uncaught errors on ${route.path}`).toEqual([]);

      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();

      const blocking = results.violations.filter((violation) =>
        BLOCKING.has(violation.impact ?? ""),
      );
      const advisory = results.violations.filter(
        (violation) => !BLOCKING.has(violation.impact ?? ""),
      );

      if (advisory.length) {
        console.log(
          `${route.path} (${theme}) — ${advisory.length} advisory: ` +
            advisory.map((v) => `${v.id}[${v.impact}]`).join(", "),
        );
      }

      expect(
        blocking,
        blocking
          .map(
            (v) =>
              `${v.id} (${v.impact}): ${v.help}\n  ${v.nodes[0]?.target.join(" ")}`,
          )
          .join("\n"),
      ).toEqual([]);
    });
  }
}

for (const theme of ["light", "dark"] as const) {
  test(`the expanded smart contact form has no serious accessibility violations (${theme})`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await page.addInitScript((mode) => {
      window.localStorage.setItem("henry-theme", mode);
    }, theme);

    await page.goto("/#contact");
    await page.waitForLoadState("networkidle");
    await expect(page.locator("main")).toBeVisible();

    const scan = async (label: string) => {
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      const blocking = results.violations.filter((violation) =>
        BLOCKING.has(violation.impact ?? ""),
      );
      expect(
        blocking,
        `${label}: ` +
          blocking
            .map(
              (v) =>
                `${v.id} (${v.impact}): ${v.help}\n  ${v.nodes[0]?.target.join(" ")}`,
            )
            .join("\n"),
      ).toEqual([]);
    };

    // The form ships collapsed, so the route scans above never see inside it.
    // Expanded, its boxes sit inside the inverted contact panel; without the
    // theme-normal card they rendered at ~1:1 contrast in both schemes.
    await page.getByRole("button", { name: /Smart contact options/i }).click();
    await expect(
      page.getByRole("heading", { name: "Let's talk about it" }),
    ).toBeVisible();
    await scan("expanded form");

    // The evidence brief is the other state no route scan reaches.
    await page.fill(
      "#message",
      "Hello Henry, I would like to discuss a project with you.",
    );
    await page.getByRole("button", { name: /Prepare an evidence brief/i }).click();
    await expect(page.locator("#inquiry-brief-heading")).toBeVisible();
    await scan("evidence brief open");
  });
}

/*
 * Browser-side helper: composited contrast ratio of every visible element
 * matching `selector`, measured by rasterising each text colour over its real
 * ancestor background chain on a 1px canvas — the browser composites alpha in
 * sRGB exactly as on screen. axe cannot parse semi-transparent oklab colours
 * (it files them "incomplete" and never fails), so tests that guard faint
 * text measure the ratio directly with this.
 */
function compositedContrastOf(selector: string) {
  const luminance = (data: Uint8ClampedArray): number => {
    const channel = (value: number): number => {
      const v = value / 255;
      return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    };
    return (
      0.2126 * channel(data[0]) +
      0.7152 * channel(data[1]) +
      0.0722 * channel(data[2])
    );
  };
  const ratioOf = (el: Element): number => {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2d canvas unavailable");
    const paint = (colour: string) => {
      ctx.fillStyle = "#010203";
      const sentinel = ctx.fillStyle;
      ctx.fillStyle = colour;
      if (ctx.fillStyle === sentinel) {
        throw new Error(`canvas rejected colour: ${colour}`);
      }
      ctx.fillRect(0, 0, 1, 1);
    };
    const chain: string[] = [];
    for (let node: Element | null = el; node; node = node.parentElement) {
      chain.unshift(getComputedStyle(node).backgroundColor);
    }
    ctx.clearRect(0, 0, 1, 1);
    for (const colour of chain) {
      if (colour && colour !== "rgba(0, 0, 0, 0)" && colour !== "transparent") {
        paint(colour);
      }
    }
    const bg = ctx.getImageData(0, 0, 1, 1).data;
    paint(getComputedStyle(el).color);
    const fg = ctx.getImageData(0, 0, 1, 1).data;
    const a = luminance(fg);
    const b = luminance(bg);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  };

  const out: { label: string; ratio: number; fontSize: number }[] = [];
  for (const el of Array.from(
    document.querySelectorAll<HTMLElement>(selector),
  )) {
    if (!el.getClientRects().length) continue;
    out.push({
      label: `${el.tagName.toLowerCase()} (${String(el.className).split(" ").slice(0, 4).join(" ")})`,
      ratio: ratioOf(el),
      fontSize: parseFloat(getComputedStyle(el).fontSize),
    });
  }
  return out;
}

for (const theme of ["light", "dark"] as const) {
  test(`faint meta text in the expanded contact form still meets 4.5:1 (${theme})`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await page.addInitScript((mode) => {
      window.localStorage.setItem("henry-theme", mode);
    }, theme);

    await page.goto("/#contact");
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: /Smart contact options/i }).click();
    await expect(
      page.getByRole("heading", { name: "Let's talk about it" }),
    ).toBeVisible();

    /*
     * axe cannot parse semi-transparent oklab colours — it files them as
     * "incomplete" and never fails — so measure the composited ratio
     * directly: rasterise each text colour over its real background chain on
     * a 1px canvas, which makes the browser composite the alpha in sRGB
     * exactly as it does on screen. WCAG 1.4.3 requires 4.5:1 at this size.
     * The project picker's meta line ("N evidenced outcomes • M documented
     * limitations") shipped at 70% opacity, ~3:1 in both schemes.
     */
    const measured = await page.evaluate(() => {
      const alphaOf = (colour: string): number => {
        const slash = colour.match(/\/\s*([0-9.]+)%?\s*\)/);
        if (slash) {
          const value = parseFloat(slash[1]);
          return value > 1 ? value / 100 : value;
        }
        const rgba = colour.match(/rgba\([^)]*,\s*([0-9.]+)\s*\)/);
        return rgba ? parseFloat(rgba[1]) : 1;
      };
      const luminance = (data: Uint8ClampedArray): number => {
        const channel = (value: number): number => {
          const v = value / 255;
          return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
        };
        return (
          0.2126 * channel(data[0]) +
          0.7152 * channel(data[1]) +
          0.0722 * channel(data[2])
        );
      };
      const ratioOf = (el: Element): number => {
        const canvas = document.createElement("canvas");
        canvas.width = 1;
        canvas.height = 1;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("2d canvas unavailable");
        const paint = (colour: string) => {
          ctx.fillStyle = "#010203";
          const sentinel = ctx.fillStyle;
          ctx.fillStyle = colour;
          if (ctx.fillStyle === sentinel) {
            throw new Error(`canvas rejected colour: ${colour}`);
          }
          ctx.fillRect(0, 0, 1, 1);
        };
        const chain: string[] = [];
        for (let node: Element | null = el; node; node = node.parentElement) {
          chain.unshift(getComputedStyle(node).backgroundColor);
        }
        ctx.clearRect(0, 0, 1, 1);
        for (const colour of chain) {
          if (
            colour &&
            colour !== "rgba(0, 0, 0, 0)" &&
            colour !== "transparent"
          ) {
            paint(colour);
          }
        }
        const bg = ctx.getImageData(0, 0, 1, 1).data;
        paint(getComputedStyle(el).color);
        const fg = ctx.getImageData(0, 0, 1, 1).data;
        const a = luminance(fg);
        const b = luminance(bg);
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      };

      const form = document.querySelector("section#contact form");
      if (!form) throw new Error("contact form not found");
      const meta = Array.from(form.querySelectorAll("p")).find((p) =>
        p.textContent?.includes("evidenced outcomes"),
      );
      const faint: { label: string; ratio: number }[] = [];
      for (const el of Array.from(form.querySelectorAll<HTMLElement>("*"))) {
        if (!el.getClientRects().length) continue;
        const hasText = Array.from(el.childNodes).some(
          (node) =>
            node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
        );
        if (!hasText) continue;
        if (alphaOf(getComputedStyle(el).color) < 1) {
          faint.push({
            label: `${el.tagName.toLowerCase()} (${String(el.className).split(" ").slice(0, 4).join(" ")})`,
            ratio: ratioOf(el),
          });
        }
      }
      return { meta: meta ? ratioOf(meta) : null, faint };
    });

    if (measured.meta === null) {
      throw new Error("project meta line not found in the expanded form");
    }
    expect(
      measured.meta,
      `project meta line contrast ${measured.meta.toFixed(2)}:1 in ${theme} mode`,
    ).toBeGreaterThanOrEqual(4.5);
    for (const entry of measured.faint) {
      expect(
        entry.ratio,
        `${entry.label} at ${entry.ratio.toFixed(2)}:1 in ${theme} mode`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  test(`accent dot punctuation on the landing headings meets large-text contrast (${theme})`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await page.addInitScript((mode) => {
      window.localStorage.setItem("henry-theme", mode);
    }, theme);

    await page.goto("/");
    await page.waitForLoadState("networkidle");

    /*
     * The hero and "Three rules" headings end their sentences with an
     * accent-coloured period (.accent-dot). It shipped as the surface accent
     * token, which on the near-white light background composited to
     * 1.7-1.8:1 — nearly invisible, and below the WCAG 1.4.3 3:1 floor for
     * large text (these render at 90-154px bold). axe cannot see it either,
     * so measure the composited ratio directly. The fix uses a text-safe
     * accent token that targets 4.5:1 for margin; this assertion holds the
     * WCAG large-text floor in both schemes.
     */
    const dots = await page.evaluate(compositedContrastOf, ".accent-dot");
    expect(
      dots.length,
      "expected the h1 and h2 accent dots on the landing page",
    ).toBeGreaterThanOrEqual(2);
    for (const dot of dots) {
      expect(
        dot.ratio,
        `${dot.label} at ${dot.ratio.toFixed(2)}:1 in ${theme} mode`,
      ).toBeGreaterThanOrEqual(3);
    }
  });
}

test("every page has exactly one h1 and a main landmark", async ({ page }) => {
  for (const route of allRoutes) {
    await page.goto(route.path);
    await expect(
      page.locator("h1"),
      `${route.path} should have exactly one h1`,
    ).toHaveCount(1);
    await expect(
      page.locator("main"),
      `${route.path} should have a main landmark`,
    ).toHaveCount(1);
  }
});

test("the skip link is reachable by keyboard and moves focus", async ({
  page,
}) => {
  await page.goto("/");
  const skipLink = page.locator(".skip-link");
  await expect(skipLink).toBeAttached();
  await page.keyboard.press("Tab");
  await expect(skipLink).toBeFocused();
  await expect(skipLink).toBeVisible();
});

test("project discovery filters are shareable and reset cleanly", async ({
  page,
}) => {
  await page.goto("/projects?q=revise");

  await expect(
    page.getByRole("searchbox", { name: "Search projects" }),
  ).toHaveValue("revise");
  await expect(page.getByRole("status")).toContainText("Showing 1 of");
  await expect(page.getByRole("heading", { name: "Revise" })).toBeVisible();

  await page.getByRole("button", { name: /^beta \(/i }).click();
  await expect(page).toHaveURL(/q=revise/);
  await expect(page).toHaveURL(/stage=beta/);

  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page).toHaveURL(/\/projects$/);
  await expect(page.getByRole("status")).toContainText(
    `Showing ${projectSlugs.length} of ${projectSlugs.length} projects`,
  );
});

test("project search preserves spaces while typing a multi-word query", async ({
  page,
}) => {
  await page.goto("/projects");
  const search = page.getByRole("searchbox", { name: "Search projects" });
  await search.click();
  await page.keyboard.type("studio french", { delay: 30 });

  await expect(search).toHaveValue("studio french");
  await expect(page).toHaveURL(/q=studio(?:\+|%20)french/);
  await expect(page.getByRole("status")).toContainText("Showing 1 of");
  await expect(
    page.getByRole("heading", { name: "Le Studio French" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(search).toHaveValue("");
  await expect(page).toHaveURL(/\/projects$/);
  await expect(page.getByRole("status")).toContainText(
    `Showing ${projectSlugs.length} of ${projectSlugs.length} projects`,
  );
});

test("cross-page hash links reach lazy-loaded landing sections", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name === "mobile", "Desktop header exposes the main navigation directly");

  await page.goto("/projects");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "About" }).click();

  await expect(page).toHaveURL(/\/#about$/);
  await expect(page.locator("#about")).toBeVisible();
  await expect
    .poll(() =>
      page.locator("#about").evaluate((element) => {
        const rect = element.getBoundingClientRect();
        const header = document.querySelector<HTMLElement>(".site-nav");
        const headerBottom = header?.getBoundingClientRect().bottom ?? 0;
        return rect.top >= headerBottom && rect.top < window.innerHeight;
      }),
    )
    .toBe(true);
});

test("fragment navigation respects reduced-motion preference", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name === "mobile", "Desktop header exposes the main navigation directly");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/projects");
  await page.evaluate(() => {
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (options?: boolean | ScrollIntoViewOptions) {
      (window as typeof window & { __fragmentScrollBehavior?: ScrollBehavior }).__fragmentScrollBehavior =
        typeof options === "object" ? options.behavior : undefined;
      return original.call(this, options);
    };
  });

  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "About" }).click();
  await expect(page.locator("#about")).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as typeof window & { __fragmentScrollBehavior?: ScrollBehavior })
            .__fragmentScrollBehavior,
      ),
    )
    .toBe("auto");
});

test("missing routes tell crawlers not to index them", async ({ page }) => {
  await page.goto("/__missing-page-for-test__");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    "noindex, nofollow",
  );
});

test("crawler-visible .html URLs still resolve to their real route", async ({
  page,
}) => {
  // The build emits /projects.html and /projects/<slug>.html. A static host
  // (or Lighthouse CI's server) hands the browser that URL verbatim, and the
  // router used to fall through to NotFound — which then marked the portfolio's
  // own case studies noindex and failed the Lighthouse SEO budget.
  await page.goto("/projects.html");
  await expect(page.getByRole("heading", { name: "Revise" })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    "index, follow",
  );
  // The clean path is what the visitor is left on, matching cleanUrls.
  await expect(page).toHaveURL(/\/projects$/);

  await page.goto("/projects/revise.html");
  await expect(page.locator("main h1")).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    "index, follow",
  );
  await expect(page).toHaveURL(/\/projects\/revise$/);
});

test("the generated 404 page stays noindex after the .html rewrite", async ({
  page,
}) => {
  // /404.html normalises to /404, which must still land on NotFound rather than
  // becoming indexable.
  await page.goto("/404.html");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    "noindex, nofollow",
  );
});

test("saved theme preference is applied on navigation", async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem("henry-theme", "dark");
  });
  await page.goto("/");
  await expect(page.locator("html")).toHaveClass(/dark/);
});

for (const theme of ["light", "dark"] as const) {
  test(`mobile menu has an opaque surface that covers its links (${theme})`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile", "Mobile navigation only renders below md");
    await page.setViewportSize({ width: 320, height: 800 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await page.addInitScript((mode) => {
      window.localStorage.setItem("henry-theme", mode);
    }, theme);
    await page.goto("/");
    await page.getByRole("button", { name: "Open menu" }).click();
    const navigation = page.getByRole("navigation", { name: "Mobile" });
    await expect(navigation).toBeVisible();

    const surface = await page.locator("header.site-nav").evaluate((header) => {
      const nav = document.querySelector("#mobile-nav");
      if (!nav) throw new Error("mobile navigation not found");
      const canvas = document.createElement("canvas");
      canvas.width = 1;
      canvas.height = 1;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("2d canvas unavailable");
      context.fillStyle = getComputedStyle(header).backgroundColor;
      context.fillRect(0, 0, 1, 1);
      const headerRect = header.getBoundingClientRect();
      const navRect = nav.getBoundingClientRect();
      return {
        alpha: context.getImageData(0, 0, 1, 1).data[3],
        headerBottom: headerRect.bottom,
        navBottom: navRect.bottom,
      };
    });
    expect(surface.alpha, "the open menu must not let page content show through").toBe(255);
    expect(surface.navBottom).toBeLessThanOrEqual(surface.headerBottom + 1);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(1);

    const scan = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(
      scan.violations.filter((violation) => BLOCKING.has(violation.impact ?? "")),
    ).toEqual([]);
  });
}

test("mobile menu closes with Escape and returns focus", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "Mobile navigation only renders below md");

  await page.goto("/");
  const trigger = page.getByRole("button", { name: "Open menu" });
  await trigger.click();

  await expect(page.getByRole("navigation", { name: "Mobile" })).toBeVisible();
  await page.keyboard.press("Escape");

  await expect(page.getByRole("navigation", { name: "Mobile" })).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

/**
 * The JSON-LD a crawler-without-JavaScript reads must describe the same page as
 * the JSON-LD the hydrated app leaves behind.
 *
 * `generate-route-html.mjs` writes a CollectionPage per list route; SiteMetadata
 * used to overwrite it with the generic Person/WebSite graph on mount, so the
 * two classes of crawler disagreed about what `/projects` is. The builders are
 * now shared (structured-data.mjs), and this test is what keeps that true:
 * without it, the next person to touch either side has nothing telling them the
 * outputs must match.
 *
 * Origins are normalised because the static HTML is generated with the
 * production origin while a local preview serves it from localhost. Everything
 * else — graph type, wording, item order, per-project URLs' paths — must be
 * exactly equal. Production origin agreement is governed by SITE_URL being set
 * at build time, which `check-registry-freshness` and the sitemap already
 * depend on.
 *
 * The synthetic 404 route is skipped: `allRoutes` includes it so the
 * accessibility suite covers the error page, but it has no generated
 * counterpart to compare against — its own test asserts the noindex tag.
 */
test("the hydrated page's structured data agrees with the crawler-visible HTML", async ({
  page,
}) => {
  const staticScriptPattern =
    /<script\b[^>]*id=["']portfolio-structured-data["'][^>]*>([\s\S]*?)<\/script>/i;

  const staticPathFor = (routePath: string) =>
    routePath === "/" ? "index.html" : `${routePath.replace(/^\//, "")}.html`;

  const readStatic = (routePath: string) => {
    const relative = staticPathFor(routePath);
    const file = path.join(process.cwd(), "dist", relative);
    const html = fs.readFileSync(file, "utf8");
    const match = html.match(staticScriptPattern);
    if (!match) throw new Error(`${relative} has no portfolio-structured-data script`);
    return JSON.parse(match[1]) as Record<string, unknown>;
  };

  const originOf = (graph: Record<string, unknown>): string => {
    const url =
      (graph.url as string | undefined) ??
      ((graph["@graph"] as Array<{ url?: string }> | undefined)?.find(
        (node) => typeof node.url === "string",
      )?.url);
    if (!url) throw new Error("graph carries no URL to read an origin from");
    return new URL(url).origin;
  };

  // Replaces every occurrence of a graph's own origin so two graphs that agree
  // on everything but where they were served from still compare equal.
  const normalize = (graph: Record<string, unknown>) => {
    const origin = originOf(graph);
    return JSON.parse(
      JSON.stringify(graph).split(origin).join("ORIGIN"),
    ) as Record<string, unknown>;
  };

  for (const route of allRoutes) {
    // Routes without generated HTML (the synthetic 404) have no static side.
    if (!fs.existsSync(path.join(process.cwd(), "dist", staticPathFor(route.path)))) {
      continue;
    }

    const staticGraph = normalize(readStatic(route.path));

    await page.goto(route.path);
    await page.waitForLoadState("networkidle");
    const runtimeText = await page.evaluate(
      () =>
        document.getElementById("portfolio-structured-data")?.textContent ?? "",
    );
    expect(runtimeText, `${route.path} hydrated without structured data`).toBeTruthy();

    const runtimeGraph = normalize(JSON.parse(runtimeText));
    expect(runtimeGraph, `${route.path}: hydrated JSON-LD differs from the static HTML`).toEqual(
      staticGraph,
    );
  }
});

/*
 * The wide data tables overflow narrow viewports. A scrollable wrapper that
 * no key can reach locks keyboard users out of its right-hand columns
 * (WCAG 2.1.1), so each wrapper is a focusable, named region: focus lands on
 * it and the arrow keys scroll it. These assertions guard that contract on
 * all three tables, at a width where every one of them overflows.
 */
test("wide data tables are focusable named regions that the arrow keys scroll", async ({
  page,
}) => {
  await page.setViewportSize({ width: 480, height: 900 });

  const expectKeyboardScrollable = async (name: string, path: string) => {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const region = page.getByRole("region", { name, exact: true });
    await expect(region, `${path}: no region named "${name}"`).toBeVisible();
    await region.focus();
    await expect(region).toBeFocused();
    const before = await region.evaluate((el) => el.scrollLeft);
    await page.keyboard.press("ArrowRight");
    await expect
      .poll(() => region.evaluate((el) => el.scrollLeft))
      .toBeGreaterThan(before);
  };

  await expectKeyboardScrollable("Project comparison table", "/compare");
  await expectKeyboardScrollable("Case-study shape table", "/analytics#complexity");
  await expectKeyboardScrollable("Evidence review table", "/analytics#review");

  // axe's own keyboard rule for scrollable regions agrees on the worst case.
  await page.goto("/compare");
  await page.waitForLoadState("networkidle");
  const scan = await new AxeBuilder({ page })
    .withRules(["scrollable-region-focusable"])
    .analyze();
  expect(scan.violations.map((violation) => violation.id)).toEqual([]);
});

/*
 * The shop window: a visitor who wants to buy a website needs the offer, the
 * price and a way to start a conversation on the landing page. This guards the
 * section against being dropped in a refactor and checks its CTA lands on the
 * contact section.
 */
test("the Work with me offer states its price and deliverables and its CTA reaches contact", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.waitForLoadState("networkidle");

  const offer = page.locator("#work-with-me");
  await expect(offer).toBeVisible();
  await expect(offer.getByRole("heading", { level: 2 })).toContainText(/website/i);
  await expect(offer.getByText("£250", { exact: true })).toBeVisible();
  await expect(offer.getByRole("definition").filter({ hasText: /^7 days$/ })).toBeVisible();
  await expect(offer.getByRole("heading", { level: 3 })).toHaveCount(4);

  await offer.getByRole("button", { name: /Talk about your business/i }).click();
  await expect(page.locator("#contact")).toBeInViewport();
});

/*
 * The offer is five sections down, past thirteen projects. A business owner
 * arriving from an outreach message should see it from the first screen: the
 * hero states it in one line and its button jumps to the section.
 */
test("the hero states the local-business offer and jumps to it", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.waitForLoadState("networkidle");

  const hero = page.locator(".hero-section");
  await expect(hero.getByText(/For Cardiff businesses/i)).toBeVisible();
  await expect(hero.getByRole("link", { name: /See the offer/i })).toHaveAttribute(
    "href",
    "#work-with-me",
  );

  await hero.getByRole("button", { name: /Work with me/i }).click();
  await expect(page.locator("#work-with-me")).toBeInViewport();
});

/*
 * Unslop UI rules (DESIGN_RULES.md): the analytics overview is the site's
 * editorial layout, not a gradient/purple dashboard. This guards the rewrite
 * against a regression back to decorative gradients, glows or purple accents,
 * and checks the stage labels stay plain text rather than pills on every row.
 */
test("the analytics overview stays plain: no gradient or purple decoration, stage labels are text", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/analytics");
  await page.waitForLoadState("networkidle");

  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "At a glance" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Explore" })).toBeVisible();

  const decorative = await page
    .locator(
      "main [class*='bg-gradient'], main [class*='purple-'], main [class*='from-blue-'], main [class*='via-purple']",
    )
    .count();
  expect(decorative).toBe(0);

  // The overview links are full-row targets: each card is one link.
  const explore = page.locator("main ul li a");
  await expect(explore.first()).toBeVisible();
  const cardBox = await explore.first().boundingBox();
  const listBox = await explore.first().locator("..").boundingBox();
  expect(cardBox?.width).toBeGreaterThan((listBox?.width ?? 0) * 0.9);

  await page.goto("/projects");
  await page.waitForLoadState("networkidle");
  const badge = page.locator(".stage-badge").first();
  await expect(badge).toBeVisible();
  const border = await badge.evaluate((el) => {
    const style = getComputedStyle(el);
    return { width: style.borderTopWidth, radius: style.borderTopLeftRadius };
  });
  expect(border.width).toBe("0px");
  expect(border.radius).toBe("0px");
});

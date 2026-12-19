import { expect, test } from "@playwright/test";

/**
 * Three representative case studies, each traced from a cold shared URL to one
 * substantive claim and the evidence that backs it. No claim is authored here:
 * the statements and links come from the registry, and the labels assert only
 * what the rendered chip says. The GitHub destination is stubbed locally so the
 * evidence round trip is repeatable without hitting the network.
 */
const PROJECTS = [
  {
    slug: "revise",
    claim:
      "Adding a new exam board requires one new curriculum module and no changes elsewhere — the board-agnostic split is real, not aspirational.",
    block: ".claim-item",
    evidence: "Docs: README — architecture is board-agnostic — opens in a new tab",
    href: "https://github.com/henrygoldsmith07-wq/revise/blob/main/README.md",
  },
  {
    slug: "arise",
    claim:
      "Every exercise declares its equipment and a substitution, so a bodyweight-only user is never shown a barbell lift as recommended.",
    block: ".claim-item",
    evidence: "Docs: README — exercise browser — opens in a new tab",
    href: "https://github.com/henrygoldsmith07-wq/arise/blob/main/README.md",
  },
  {
    slug: "forq",
    claim: "7, each bounded to 0.7–1.6",
    block: ".metric-card",
    evidence:
      "Docs: Historical monorepo improvement log — Forq recommender audit — opens in a new tab",
    href: "https://github.com/henrygoldsmith07-wq/Claude-Code/blob/main/IMPROVEMENT_LOG.md",
  },
] as const;

const configuredContact = "https://github.com/henrygoldsmith07-wq";

for (const project of PROJECTS) {
  test(`${project.slug}: cold deep link traces one claim to its evidence`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));

    const response = await page.goto(`/projects/${project.slug}`);
    expect(response?.status()).toBe(200);
    await expect(page).toHaveURL(new RegExp(`/projects/${project.slug}$`));

    // Landmark and heading structure is the keyboard/screen-reader skeleton.
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("main")).toHaveCount(1);
    expect(await page.getByRole("heading", { level: 2 }).count()).toBeGreaterThan(1);

    // The claim and its chip live in the same registry-rendered block, so the
    // link is demonstrably attached to this statement rather than merely
    // somewhere on the page.
    const block = page.locator(project.block).filter({ hasText: project.claim });
    await expect(block).toHaveCount(1);
    const chip = block.getByRole("link", { name: project.evidence });
    await expect(chip).toHaveCount(1);
    await expect(chip).toHaveAttribute("href", project.href);

    expect(errors).toEqual([]);
  });

  test(`${project.slug}: keyboard focus is visible and the skip link enters main`, async ({
    page,
  }) => {
    await page.goto(`/projects/${project.slug}`);
    // Case studies hydrate lazily loaded chunks; Tab before that settles can
    // land on the body and be lost when React attaches.
    await page.waitForLoadState("networkidle");
    await expect(page.locator("#root > *")).not.toHaveCount(0);

    await page.keyboard.press("Tab");
    const skip = page.locator(".skip-link");
    await expect(skip).toBeFocused();
    await expect(skip).toBeVisible();
    const outline = await skip.evaluate(
      (element) => getComputedStyle(element).outlineStyle,
    );
    expect(outline, "keyboard focus must have a visible ring").not.toBe("none");

    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#main$/);
    // After the skip link, the next Tab must continue inside the main landmark
    // rather than starting again at the site header.
    await page.keyboard.press("Tab");
    const inMain = await page.evaluate(
      () => document.querySelector("main")?.contains(document.activeElement) ?? false,
    );
    expect(inMain).toBe(true);
  });

  test(`${project.slug}: evidence opens in a new tab and the case study keeps its place`, async ({
    page,
    context,
  }) => {
    await page.goto(`/projects/${project.slug}`);
    const block = page.locator(project.block).filter({ hasText: project.claim });
    const chip = block.getByRole("link", { name: project.evidence });
    await chip.scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => window.scrollY);

    // Local stub: the evidence destination is external and may require sign-in.
    await context.route("https://github.com/**", (route) =>
      route.fulfill({
        status: 200,
        contentType: "text/html",
        body: "<html><body>Evidence destination stub</body></html>",
      }),
    );

    const [popup] = await Promise.all([
      context.waitForEvent("page"),
      chip.click(),
    ]);
    await popup.waitForLoadState("domcontentloaded");
    expect(popup.url()).toBe(project.href);
    await popup.close();

    await expect(page).toHaveURL(new RegExp(`/projects/${project.slug}$`));
    const after = await page.evaluate(() => window.scrollY);
    expect(Math.abs(after - before)).toBeLessThan(3);
    await expect(chip).toBeFocused();
  });
}

test("at 320px, a case study reaches the configured contact option by keyboard", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/projects/revise");

  // At this width the desktop nav is hidden; the footer link is the visible
  // in-page route to contact from any case study.
  const contact = page
    .getByRole("navigation", { name: "Footer" })
    .getByRole("link", { name: "Contact" });
  await contact.focus();
  await expect(contact).toBeFocused();
  const outline = await contact.evaluate(
    (element) => getComputedStyle(element).outlineStyle,
  );
  expect(outline).not.toBe("none");
  await page.keyboard.press("Enter");

  await expect(page).toHaveURL(/\/#contact$/);
  await expect(page.locator("#contact")).toBeVisible();
  const github = page
    .locator("#contact")
    .getByRole("link", { name: /GitHub/ })
    .first();
  await expect(github).toBeVisible();
  await expect(github).toHaveAttribute("href", configuredContact);
});

test("at 320px, the mobile menu reaches the configured contact option", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/projects/arise");

  const menuButton = page.getByRole("button", { name: "Open menu" });
  await expect(menuButton).toBeVisible();
  await menuButton.focus();
  await page.keyboard.press("Enter");

  const menu = page.getByRole("navigation", { name: "Mobile" });
  await expect(menu).toBeVisible();
  await menu.getByRole("link", { name: "Contact" }).click();

  await expect(page).toHaveURL(/\/#contact$/);
  await expect(page.locator("#contact")).toBeVisible();
  const github = page
    .locator("#contact")
    .getByRole("link", { name: /GitHub/ })
    .first();
  await expect(github).toBeVisible();
  await expect(github).toHaveAttribute("href", configuredContact);
});

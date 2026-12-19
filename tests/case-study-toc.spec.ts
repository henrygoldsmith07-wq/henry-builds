import { expect, test } from "@playwright/test";

/**
 * The on-page contents rail is derived from the case study's rendered sections.
 * These checks prove it lists the real deep-link targets, that following a link
 * clears the fixed header, that the current section is marked for assistive
 * technology, and that the rail stays out of the way on narrow screens.
 */
const slug = "revise";
const study = `/projects/${slug}`;

function contents(page: import("@playwright/test").Page) {
  return page.getByRole("navigation", { name: "On this page" });
}

test("the rail lists exactly the sections the case study rendered", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "contents rail appears on wide screens only");
  await page.goto(study);
  await page.waitForLoadState("networkidle");

  const nav = contents(page);
  await expect(nav).toBeVisible();

  const sectionIds = await page
    .locator("main .case-section[id]")
    .evaluateAll((sections) => sections.map((section) => section.id));
  const hrefs = await nav
    .locator("a.case-toc-link")
    .evaluateAll((links) => links.map((link) => link.getAttribute("href")));

  expect(sectionIds.length).toBeGreaterThan(3);
  expect(hrefs).toEqual(sectionIds.map((id) => `#${id}`));
  await expect(nav.getByRole("heading", { name: "On this page" })).toBeVisible();
});

test("a contents link lands its heading below the header and marks it current", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "contents rail appears on wide screens only");
  await page.goto(study);
  await page.waitForLoadState("networkidle");

  const nav = contents(page);
  await expect(nav).toBeVisible();
  const links = nav.locator("a.case-toc-link");
  const target = await links.nth(2).getAttribute("href");
  expect(target).toMatch(/^#[a-z-]+$/);
  const id = target!.slice(1);
  const link = nav.locator(`a.case-toc-link[href="#${id}"]`);

  await link.click();
  await expect(page).toHaveURL(new RegExp(`#${id}$`));

  // Smooth scrolling needs a moment; poll until the heading really settles.
  const headerBottom = await page.locator("header.site-nav").evaluate((el) => el.getBoundingClientRect().bottom);
  await expect
    .poll(
      () =>
        page.locator(`#${id}`).evaluate((el) => el.getBoundingClientRect().top),
      { timeout: 5000 },
    )
    .toBeGreaterThanOrEqual(headerBottom - 2);
  await expect(link).toHaveAttribute("aria-current", "location");
});

test("a deep link opens with its section marked current", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "contents rail appears on wide screens only");
  await page.goto(`${study}#limitations`);
  await page.waitForLoadState("networkidle");

  const link = contents(page).locator('a.case-toc-link[href="#limitations"]');
  await expect(link).toHaveAttribute("aria-current", "location");
  await expect(page.getByRole("heading", { name: /what this cannot yet claim/i })).toBeVisible();
});

test("the rail is hidden on mobile while anchors still work", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "collapses behind the section rails on wide screens");
  await page.goto(`${study}#authorship`);
  await page.waitForLoadState("networkidle");

  await expect(contents(page)).toBeHidden();
  await expect(page.getByRole("heading", { name: "What I built" })).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
});

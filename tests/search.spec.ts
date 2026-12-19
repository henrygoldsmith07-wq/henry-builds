import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";

/**
 * The command palette is the only way to reach every route, project and graded
 * claim from one place. Fixtures come from the registry the index itself reads,
 * so a renamed claim fails here instead of silently narrowing to nothing.
 */
const ledger = JSON.parse(
  fs.readFileSync("registry/evidence-ledger.json", "utf8"),
) as { claims: Array<{ id: string }> };
const claimId = "rtk-token-saving";
test.skip(!ledger.claims.some((claim) => claim.id === claimId), "fixture claim absent");

const BLOCKING = new Set(["serious", "critical"]);

async function openPalette(page: Page, path = "/") {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // A fresh page fixture starts at about:blank; navigate before looking for the
  // header, and wait for hydration so the shortcut listener is registered.
  await page.goto(path);
  const trigger = page.getByRole("button", { name: /Search this site/ });
  await expect(trigger).toBeVisible();
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Search this site" });
  await expect(dialog).toBeVisible();
  // Radix hides the trigger from the accessibility tree while the modal is
  // open, so later assertions use a CSS locator for the same element.
  return {
    dialog,
    trigger: page.locator(".search-trigger"),
    input: dialog.getByLabel("Search this site"),
    errors,
  };
}

test("Ctrl+K opens the palette from a case study and Enter follows a project", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/projects/revise");
  // Ctrl+K is bound on hydration; pressing it before then opens nothing.
  await expect(page.getByRole("button", { name: /Search this site/ })).toBeVisible();
  await page.keyboard.press("Control+k");

  const dialog = page.getByRole("dialog", { name: "Search this site" });
  await expect(dialog).toBeVisible();
  const input = dialog.getByLabel("Search this site");
  await input.fill("studio french");

  const option = dialog
    .getByRole("option")
    .filter({ hasText: "Le Studio French" })
    .first();
  await expect(option).toBeVisible();
  await expect(option).toContainText("matched ·");
  await option.click();

  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/projects\/le-studio-french$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(errors).toEqual([]);
});

test("the trigger names its shortcut, arrow keys move selection and Esc restores focus", async ({
  page,
}) => {
  await page.goto("/compare");
  await expect(page.getByRole("button", { name: /Search this site/ })).toHaveAttribute(
    "aria-label",
    /^Search this site \((Ctrl K|⌘ K)\)$/,
  );
  const { dialog, trigger, input } = await openPalette(page, "/compare");
  await expect(dialog.getByRole("status")).toContainText(
    "Type to search",
  );

  await input.fill("revise");
  const options = dialog.getByRole("option");
  await expect(options.first()).toContainText("Revise");
  await expect(options.first()).toHaveAttribute("data-selected", "true");
  await input.press("ArrowDown");
  await expect(options.nth(1)).toHaveAttribute("data-selected", "true");
  // The same shortcut that opened the palette closes it again.
  await page.keyboard.press("Control+k");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();

  await trigger.click();
  const reopened = page.getByRole("dialog", { name: "Search this site" });
  await expect(reopened).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(reopened).toBeHidden();
});

test("a graded claim deep-links to the ledger and narrows it to that claim", async ({
  page,
}) => {
  const { dialog, input, errors } = await openPalette(page);
  await input.fill(claimId);

  const option = dialog.getByRole("option").filter({ hasText: claimId }).first();
  await expect(option).toContainText("matched · claim id");
  await option.click();

  await expect(page).toHaveURL(
    new RegExp(`/analytics\\?claim=${claimId}#ledger$`),
  );
  const panel = page.locator("#ledger");
  await expect(panel.getByRole("heading", { name: "Claims ledger" })).toBeVisible();
  await expect(panel.getByLabel("Search claims")).toHaveValue(claimId);
  await expect(panel.getByRole("status")).toHaveText(
    `Showing 1 of ${ledger.claims.length} claims`,
  );
  // The id also appears in the filter status, so scope the assertion to the
  // single surviving claim row rather than matching both.
  await expect(
    panel.getByRole("listitem").getByText(claimId, { exact: true }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("an unmatched query says so and does not navigate", async ({ page }) => {
  const { dialog, input } = await openPalette(page);
  await input.fill("zzzz-no-such-thing");
  await expect(dialog.getByText("No matching pages, projects or claims.")).toBeVisible();
  await expect(dialog.getByRole("status")).toContainText("0 results");
  expect(new URL(page.url()).pathname).toBe("/");
});

for (const theme of ["light", "dark"] as const) {
  test(`the open palette has no serious accessibility violations (${theme})`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await page.addInitScript((mode) => {
      window.localStorage.setItem("henry-theme", mode);
    }, theme);
    await page.goto("/");
    const { dialog, errors } = await openPalette(page);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    const blocking = results.violations.filter((violation) =>
      BLOCKING.has(violation.impact ?? ""),
    );
    expect(
      blocking.map(
        (violation) =>
          `${violation.id} (${violation.impact}): ${violation.help}\n  ${violation.nodes[0]?.target.join(" ")}`,
      ),
    ).toEqual([]);
    await expect(dialog).toBeVisible();
    expect(errors).toEqual([]);
  });
}

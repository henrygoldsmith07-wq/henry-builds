import { expect, test } from "@playwright/test";
import fs from "node:fs";

/**
 * The claims ledger tab is the only place a visitor can audit every imported
 * graded claim at once. Fixtures below are derived from the generated registry
 * file, not hardcoded, so the test tracks the data it displays.
 */
const ledger = JSON.parse(
  fs.readFileSync("registry/evidence-ledger.json", "utf8"),
) as {
  claims: Array<{ id: string; status: string; product: string }>;
  importedAt: string;
};

async function openLedger(page: import("@playwright/test").Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/analytics#ledger");
  const panel = page.locator("#ledger");
  await expect(panel.getByRole("heading", { name: "Claims ledger" })).toBeVisible();
  return { panel, errors };
}

test("a shared ledger URL opens the tab and lists every imported claim", async ({
  page,
}) => {
  const { panel, errors } = await openLedger(page);

  await expect(panel.getByRole("status")).toHaveText(
    `Showing ${ledger.claims.length} of ${ledger.claims.length} claims`,
  );
  await expect(panel.locator("ul > li")).toHaveCount(ledger.claims.length);
  await expect(
    panel.getByText(ledger.importedAt.slice(0, 10), { exact: true }),
  ).toBeVisible();

  const gradeCounts = new Map<string, number>();
  for (const claim of ledger.claims) {
    gradeCounts.set(claim.status, (gradeCounts.get(claim.status) ?? 0) + 1);
  }
  for (const [status, count] of gradeCounts) {
    await expect(
      panel.getByRole("button", {
        name: `${status.replace(/-/g, " ")} (${count})`,
      }),
    ).toBeVisible();
  }

  expect(errors).toEqual([]);
});

test("grade and search filters narrow the ledger without losing the counts", async ({
  page,
}) => {
  const { panel } = await openLedger(page);
  const infra = ledger.claims.filter((claim) => claim.status === "infrastructure-only");

  await panel
    .getByRole("button", { name: `infrastructure only (${infra.length})` })
    .click();
  await expect(panel.locator("ul > li")).toHaveCount(infra.length);
  await expect(panel.getByRole("status")).toHaveText(
    `Showing ${infra.length} of ${ledger.claims.length} claims`,
  );

  await panel.getByRole("button", { name: `All (${ledger.claims.length})` }).click();
  await panel.getByLabel("Search claims").fill("marking");
  await expect(panel.locator("ul > li")).toHaveCount(1);
  await expect(panel.locator("ul > li").first()).toContainText(
    "revise-marking-accuracy",
  );

  await panel.getByLabel("Search claims").fill("no-such-claim");
  await expect(panel.getByText("No claims match this filter")).toBeVisible();
});

test("a graded claim links to the case study that uses its registry data", async ({
  page,
}) => {
  const { panel } = await openLedger(page);
  await panel.getByLabel("Search claims").fill("marking");

  const link = panel.getByRole("link", { name: "Revise" });
  await expect(link).toHaveAttribute("href", "/projects/revise");
  await link.click();
  await expect(page).toHaveURL(/\/projects\/revise$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

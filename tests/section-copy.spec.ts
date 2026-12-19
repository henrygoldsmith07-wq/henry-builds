import { expect, test } from "@playwright/test";

/**
 * Browser coverage for the section copy affordance: it must produce a link to
 * the exact section, announce success or failure, and never navigate away from
 * the case study. Clipboard access is granted locally; no external service is
 * called.
 */
const SECTION = "What I built";
const BUTTON = `Copy link to section: ${SECTION}`;

test("section copy writes the deep link and keeps the reader in place", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/projects/revise");
  const before = page.url();

  const section = page.locator("#authorship");
  const button = section.getByRole("button", { name: BUTTON });
  await expect(button).toBeVisible();
  await button.click();

  await expect(section.getByRole("status")).toHaveText("Link copied");
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toBe(`${before}#authorship`);
  expect(page.url()).toBe(before);
});

test("section copy is keyboard reachable and announces a failed clipboard write", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: () => Promise.reject(new Error("denied")) },
    });
  });
  await page.goto("/projects/arise");

  const section = page.locator("#authorship");
  const button = section.getByRole("button", { name: BUTTON });
  await button.focus();
  await expect(button).toBeFocused();
  const outline = await button.evaluate(
    (element) => getComputedStyle(element).outlineStyle,
  );
  expect(outline).not.toBe("none");

  await page.keyboard.press("Enter");
  await expect(section.getByRole("status")).toHaveText(
    "Copy failed — use the address bar to copy the link",
  );
});

import { expect, test, type Page } from "@playwright/test";

/**
 * Synthetic contact fixtures. Nothing here is sent anywhere: this build has no
 * configured endpoint, and the test asserts that no POST is attempted.
 */
const NAME = "Draft Tester";
const EMAIL = "draft-tester@example.com";
const MESSAGE =
  "I have a revision scheduling project with a strict no-invented-data constraint and would like to discuss scope, timeline and the evidence behind it.";
const CONSENT = /I agree to receive a response via email/i;

async function fillInquiry(page: Page, consent: boolean) {
  await page.goto("/");
  await page.getByRole("button", { name: /Smart contact options/i }).click();
  await page.locator("#name").fill(NAME);
  await page.locator("#email").fill(EMAIL);
  await page.locator("#message").fill(MESSAGE);
  await page.locator("button").filter({ hasText: "Forq" }).first().click();
  await page.getByRole("button", { name: "Backend Systems" }).click();
  if (consent) await page.getByLabel(CONSENT).check();
}

async function openAgain(page: Page) {
  await page.reload();
  await page.getByRole("button", { name: /Smart contact options/i }).click();
}

test("an inquiry draft survives reload, but consent does not", async ({ page }) => {
  await fillInquiry(page, true);
  const send = page.getByRole("button", { name: "Send inquiry" });
  await expect(send).toBeEnabled();

  await openAgain(page);
  await expect(page.locator("#name")).toHaveValue(NAME);
  await expect(page.locator("#email")).toHaveValue(EMAIL);
  await expect(page.locator("#message")).toHaveValue(MESSAGE);
  await expect(
    page.locator("button").filter({ hasText: "Forq" }).first(),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("button", { name: "Backend Systems" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("status")).toContainText(
    "earlier draft was restored",
  );

  // Explicit consent is a fresh act on the page that will send the message.
  await expect(send).toBeDisabled();
  await page.getByLabel(CONSENT).check();
  await expect(send).toBeEnabled();
});

test("a failed send keeps the draft and sends no request", async ({ page }) => {
  const posts: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST") posts.push(request.url());
  });

  await fillInquiry(page, true);
  await page.getByRole("button", { name: "Send inquiry" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Direct contact is not configured",
  );

  await openAgain(page);
  await expect(page.locator("#message")).toHaveValue(MESSAGE);
  await expect(page.locator("#name")).toHaveValue(NAME);
  expect(posts).toEqual([]);
});

test("stale or corrupt stored selections cannot pre-check the form", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.localStorage.setItem(
      "henry-contact-draft",
      JSON.stringify({
        name: "",
        email: "",
        referralSource: "",
        inquiryType: "consulting",
        message:
          "A synthetic draft from an older build of the site, kept to test stale selections.",
        interestedProjects: ["no-such-project"],
        interestAreas: ["not-an-area"],
        consent: { emailConsent: true },
      }),
    );
  });
  await page.goto("/");
  await page.getByRole("button", { name: /Smart contact options/i }).click();

  await expect(page.locator("#message")).toHaveValue(/older build/);
  await expect(page.getByRole("button", { name: "Send inquiry" })).toBeDisabled();
  await expect(page.getByLabel(CONSENT)).not.toBeChecked();
});

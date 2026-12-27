import { expect, test, type Page } from "@playwright/test";

/**
 * The no-endpoint contact path now produces a real, evidence-backed brief.
 * Fixtures are synthetic; all project data in the brief comes from the
 * registry and no POST is made.
 */
const MESSAGE =
  "Synthetic browser fixture: I want to discuss a revision scheduler with a narrow AI boundary, its evidence and its documented limits.";

async function reachBrief(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: /Smart contact options/i }).click();
  await page.locator("#name").fill("Brief Tester");
  await page.locator("#email").fill("brief-tester@example.com");
  await page.locator("#message").fill(MESSAGE);
  await page.locator("button").filter({ hasText: "Forq" }).first().click();
  await page.getByRole("button", { name: "Backend Systems" }).click();
  await page.getByLabel(/I agree to receive a response via email/i).check();
  await page.getByRole("button", { name: "Send inquiry" }).click();

  await expect(page.getByRole("alert")).toContainText(
    "Direct contact is not configured",
  );
  await page
    .getByRole("button", { name: /Prepare an evidence brief instead/i })
    .click();
}

test("the brief uses registry evidence and the visitor's own words", async ({
  page,
}) => {
  const posts: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST") posts.push(request.url());
  });
  await reachBrief(page);

  await expect(
    page.getByRole("heading", { name: "Your evidence brief" }),
  ).toBeVisible();
  const brief = (await page.locator("pre").textContent()) ?? "";
  expect(brief).toContain("Inquiry for Henry Goldsmith");
  expect(brief).toContain("Forq");
  expect(brief).toContain("Every number comes from something you actually logged");
  expect(brief).toMatch(/https:\/\/github\.com\/\S+/);
  expect(brief).toContain(MESSAGE);
  expect(brief).toContain("Backend Systems");
  expect(brief).toContain("No message was sent");
  expect(posts).toEqual([]);
});

test("the brief can be copied to the clipboard", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await reachBrief(page);

  const expected = (await page.locator("pre").textContent()) ?? "";
  const button = page.getByRole("button", { name: "Copy brief" });
  await expect(button).toBeVisible();
  await button.click();

  await expect(page.getByRole("status")).toHaveText(
    "Evidence brief copied to clipboard",
  );
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied.replace(/\r\n/g, "\n")).toBe(expected);
});

test("the brief can be downloaded as a markdown file", async ({ page }) => {
  await reachBrief(page);

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /Download brief/i }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("henry-builds-inquiry.md");
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  const saved = Buffer.concat(chunks).toString("utf8");
  expect(saved).toContain("Inquiry for Henry Goldsmith");
  expect(saved).toContain("Forq");
  expect(saved).toContain("No message was sent");
});

test("the brief actions are keyboard reachable", async ({ page }) => {
  await reachBrief(page);
  const copy = page.getByRole("button", { name: "Copy brief" });
  // Move away and back with the keyboard so :focus-visible applies; a mouse
  // click or programmatic focus alone does not show the keyboard ring.
  await copy.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(copy).toBeFocused();
  const outline = await copy.evaluate(
    (element) => getComputedStyle(element).outlineStyle,
  );
  expect(outline).not.toBe("none");
});

test("the no-endpoint state is stated up front and the brief waits for real content", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Smart contact options/i }).click();

  // The limitation is visible before the visitor invests effort or presses Send.
  await expect(
    page.getByText(/Send inquiry cannot deliver a message/i),
  ).toBeVisible();

  // The takeaway action is offered without a failed send, but stays disabled
  // while the form holds nothing a brief could carry.
  const briefButton = page.getByRole("button", {
    name: /Prepare an evidence brief instead/i,
  });
  await expect(briefButton).toBeVisible();
  await expect(briefButton).toBeDisabled();

  await page.locator("#message").fill(MESSAGE);
  await expect(briefButton).toBeEnabled();
});

test("a failed copy says so visibly", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: () => Promise.reject(new Error("synthetic denial")) },
    });
  });
  await reachBrief(page);

  await page.getByRole("button", { name: "Copy brief" }).click();
  await expect(page.getByText(/copy it manually/i)).toBeVisible();
});

/*
 * With no endpoint configured, Send inquiry cannot deliver anything. The form
 * therefore leads with the one action that does work: a prefilled GitHub issue
 * carrying the visitor's own message, projects and capabilities.
 */
test("the no-endpoint form offers a prefilled issue carrying what the visitor typed", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Smart contact options/i }).click();

  const issueLink = page.getByRole("link", {
    name: /Open a prefilled issue with this message/i,
  });
  await expect(issueLink).toBeVisible();
  await expect(issueLink).toHaveAttribute("target", "_blank");
  // With an empty form it still opens the issue template.
  await expect(issueLink).toHaveAttribute("href", /issues\/new\?title=Enquiry/);

  await page.locator("#name").fill("Brief Tester");
  await page.locator("#message").fill(MESSAGE);
  await page.locator("button").filter({ hasText: "Forq" }).first().click();
  await page.getByRole("button", { name: "Backend Systems" }).click();

  const href = (await issueLink.getAttribute("href")) ?? "";
  const url = new URL(href);
  expect(url.origin + url.pathname).toBe(
    "https://github.com/henrygoldsmith07-wq/henry-builds/issues/new",
  );
  const body = url.searchParams.get("body") ?? "";
  expect(body).toContain(MESSAGE);
  expect(body).toContain("Name: Brief Tester");
  expect(body).toContain("Projects: Forq");
  expect(body).toContain("Capabilities: Backend Systems");
  expect(url.searchParams.get("title")).toContain("Enquiry");
});

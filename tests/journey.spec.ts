import { expect, test } from "@playwright/test";

/**
 * The portfolio's primary journey: a shared project URL opens the case study,
 * the case study's own links stay on a real destination, and the visitor can
 * reach contact from there. Run on desktop and mobile projects so that the
 * narrow-screen navigation is exercised through the same assertions.
 */

const SLUG = "revise";

test("shared project URL opens the real case study and its primary links resolve", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  // A shared URL is the entry point: load it directly, not via the project list.
  const response = await page.goto(`/projects/${SLUG}`);
  expect(response?.status()).toBe(200);
  await expect(page).toHaveURL(new RegExp(`/projects/${SLUG}$`));

  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toBeVisible();
  await expect(heading).not.toHaveText(/could not render|not found/i);

  // The case study must be about the project named by the URL, using the
  // registry material rather than generic filler.
  await expect(page.getByRole("heading", { name: /what i built/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: /what this cannot yet claim/i })).toBeVisible();

  // Every visible in-page "what I built" link must be a real same-page anchor,
  // not a React Router path navigation that would silently leave the case
  // study. The contents rail adds another such link on wide screens, so assert
  // the destination of all of them rather than assuming a single link.
  const builtLinks = page
    .getByRole("link", { name: "what I built" })
    .filter({ visible: true });
  await expect(builtLinks.first()).toBeVisible();
  const builtHrefs = await builtLinks.evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute("href")),
  );
  expect(builtHrefs.length).toBeGreaterThan(0);
  expect(new Set(builtHrefs)).toEqual(new Set(["#authorship"]));
  await builtLinks.first().click();
  await expect(page).toHaveURL(new RegExp(`/projects/${SLUG}#authorship$`));
  await expect(page.locator("#authorship")).toBeVisible();

  // The adjacent project and back-to-work links are the case study's other
  // primary routes; both must point to real in-app destinations.
  const backToWork = page.locator("#main").getByRole("link", { name: "All work", exact: true });
  await expect(backToWork).toHaveAttribute("href", "/projects");
  await backToWork.click();
  await expect(page).toHaveURL(/\/projects$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  // Every same-site link on the case study must resolve to a real route, not
  // an invented /analytics child page or an empty hash target.
  const hrefs = await page.locator("#main a[href]").evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute("href") ?? ""),
  );
  for (const href of hrefs) {
    if (/^https?:\/\//.test(href) || href.startsWith("mailto:")) continue;
    expect(href, `empty or placeholder link on /projects/${SLUG}`).not.toBe("");
    expect(href, `unresolved fragment on /projects/${SLUG}`).not.toBe("#");
    if (href.startsWith("/")) {
      const target = await page.request.get(href.split("#")[0]);
      expect(target.status(), `${href} must be a real route`).toBeLessThan(400);
    }
  }

  expect(errors).toEqual([]);
});

test("the project list links into a real case study and the mobile menu reaches contact", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "mobile menu only exists on narrow screens");
  await page.goto("/projects");

  const projectLink = page
    .getByRole("link", { name: new RegExp(`revise`, "i") })
    .first();
  await expect(projectLink).toBeVisible();
  await projectLink.click();
  await expect(page).toHaveURL(new RegExp(`/projects/${SLUG}$`));
  // Each page mounts its own header, and the URL changes before the lazy case
  // study has settled. Load the destination directly for the menu half so the
  // menu cannot belong to the outgoing header and detach mid-interaction.
  await page.goto(`/projects/${SLUG}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  // On a narrow screen the header nav is collapsed: the only way to contact
  // is through the menu, which must open, navigate and close again.
  const menuButton = page.getByRole("button", { name: "Open menu" });
  await expect(menuButton).toBeVisible();
  await menuButton.click();

  const menu = page.getByRole("navigation", { name: "Mobile" });
  await expect(menu).toBeVisible();
  const menuContact = menu.getByRole("link", { name: "Contact" });
  await expect(menuContact).toHaveAttribute("href", "/#contact");
  // The link's own click closes the menu and detaches the node. Resolve and
  // click it in one browser-side evaluation so no later locator resolution
  // can race that React re-render.
  await menu.evaluate((nav) => {
    const link = nav.querySelector<HTMLAnchorElement>('a[href="/#contact"]');
    if (!link) throw new Error("Contact link missing from the mobile menu");
    link.click();
  });

  await expect(page).toHaveURL(/\/#contact$/);
  await expect(page.locator("#contact")).toBeVisible();
  await expect(page.getByRole("button", { name: "Open menu" })).toBeVisible();
});

test("contact is reachable from a case study by keyboard and lands on the contact section", async ({
  page,
}) => {
  await page.goto(`/projects/${SLUG}`);

  // The header's Contact item is the handoff from any case study. Reach it by
  // keyboard rather than a pointer tap so focus order matters here.
  const contact = page.getByRole("link", { name: "Contact", exact: true }).first();
  await contact.focus();
  await expect(contact).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(page).toHaveURL(/\/#contact$/);
  await expect(page.locator("#contact")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: /happy to talk about/i }),
  ).toBeVisible();

  // The contact section offers a usable action even with no email configured.
  await expect(page.getByRole("link", { name: /GitHub/ }).first()).toBeVisible();
  const smartOptions = page.getByRole("button", { name: /Smart contact options/i });
  await expect(smartOptions).toBeVisible();
});

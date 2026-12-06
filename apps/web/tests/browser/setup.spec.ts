import { test, expect } from "@playwright/test";
test("configures a community, preserves the draft, and saves a local preview", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Use Volcanic coast style", exact: true })
    .click();
  await expect(page.locator(".live-panel .community-cover")).toHaveAttribute(
    "src",
    "/images/volcanic-coast.webp",
  );
  await expect(
    page.getByRole("button", { name: /Meetup and Show & Tell/ }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.screenshot({
    path: "test-results/wizard-desktop.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: /Build group Work on projects/ })
    .click();
  await page.getByRole("button", { name: /Continue/ }).click();
  await page.getByLabel("Community name").fill("Penang Builders");
  await page
    .getByLabel("What brings your members together?")
    .fill("We build useful tools and help each other.");
  await page.getByRole("button", { name: /Continue/ }).click();
  await page.getByRole("switch", { name: "Events and participation" }).check();
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Draft saved");
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Use Volcanic coast style", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: /Review and launch/ }).click();
  await expect(
    page.getByRole("definition").filter({ hasText: "Penang Builders" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Save local preview" }).click();
  await expect(page.getByRole("status")).toContainText("No site was deployed");
  await page.getByRole("link", { name: /Preview site/ }).click();
  await expect(
    page.getByRole("heading", { name: "Penang Builders" }),
  ).toBeVisible();
  await expect(page.locator(".community-cover")).toHaveAttribute(
    "src",
    "/images/volcanic-coast.webp",
  );
});
test("mobile wizard has no horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("button", { name: /Continue/ })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/wizard-mobile.png",
    fullPage: true,
  });
});
test("profile answers keep their question after the organizer changes the form", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("link", { name: "My profile", exact: true }).click();
  await page
    .getByRole("button", { name: "Join community", exact: true })
    .click();
  await page
    .getByLabel("Display name", { exact: true })
    .fill("Preview builder");
  const answer = page
    .locator(".tool-panel label")
    .filter({ hasText: "Private answer. It will not appear" })
    .first()
    .locator("textarea");
  await answer.fill("Original private answer");
  await page.getByRole("button", { name: "Save profile", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Profile saved");
  await page.getByRole("link", { name: "Site setup", exact: true }).click();
  await page.getByRole("button", { name: /Your community/ }).click();
  await page.getByLabel("Profile questions").fill("A replacement question?");
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Draft saved");
  await page.getByRole("link", { name: "My profile", exact: true }).click();
  await expect(page.getByLabel("A replacement question?")).toHaveValue("");
  await expect(
    page.getByText("Earlier question. Your answer remains private."),
  ).toBeVisible();

  await expect(page.locator("textarea").last()).toHaveValue(
    "Original private answer",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
test("routes have their own URLs and server routes answer", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/setup$/);
  await page.getByRole("link", { name: "Members", exact: true }).click();
  await expect(page).toHaveURL(/\/members$/);
  await page.goto("/membership");
  await expect(
    page.getByRole("link", { name: "Membership review", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  const did = await request.get("/.well-known/did.json");
  expect(did.status()).toBe(404);
  expect(did.headers()["content-type"]).toContain("application/json");
});

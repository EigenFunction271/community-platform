import { test, expect } from "@playwright/test";
import { useConfig } from "./config.ts";
test("site setup shows the modules and integrations from the config", async ({
  page,
}) => {
  await useConfig(page, { name: "Penang Builders" });
  await page.goto("/setup");
  await expect(
    page.getByRole("heading", { name: "Modules and integrations" }),
  ).toBeVisible();
  await expect(page.getByText("community.config.json").first()).toBeVisible();
  const card = (title: string) =>
    page.locator(".module-card").filter({
      has: page.getByRole("heading", { name: title, exact: true }),
    });
  await expect(card("Events and participation")).toContainText("On");
  await expect(card("Engagement")).toContainText("Off");
  await expect(page.locator(".connector-card").filter({ hasText: "Telegram" })).toBeVisible();
  // Nothing to edit here: no form controls in the overview.
  await expect(page.locator("main.overview").getByRole("textbox")).toHaveCount(0);
  await page.screenshot({ path: "test-results/setup-desktop.png", fullPage: true });
  // No landing page: the community opens on its first member page.
  await page.getByRole("link", { name: /Open community/ }).click();
  await expect(page).toHaveURL(/\/events$/);
  await expect(page.getByRole("link", { name: "Penang Builders" })).toBeVisible();
});
test("mobile setup has no horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/setup");
  await expect(
    page.getByRole("heading", { name: "Modules and integrations" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/setup-mobile.png",
    fullPage: true,
  });
});
test("profile answers keep their question after the organizer changes the form", async ({
  page,
}) => {
  await useConfig(page);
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
  // The organizer replaces the questions in the config. Later init scripts win.
  await useConfig(page, { profileQuestions: ["A replacement question?"] });
  await page.reload();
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
  await useConfig(page);
  await page.goto("/");
  await expect(page).toHaveURL(/\/events$/);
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

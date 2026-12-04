import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
async function community(page: Page, name: string) {
  await page.goto("http://127.0.0.1:5173/");
  await page.getByRole("button", { name: /Your community/ }).click();
  await page.getByLabel("Community name", { exact: true }).fill(name);
  await page.getByRole("button", { name: /Choose modules/ }).click();
  await page
    .getByRole("switch", { name: "Profile exchange", exact: true })
    .check();
  await page.getByRole("button", { name: /Review and launch/ }).click();
  await page
    .getByRole("button", { name: "Save local preview", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("No site was deployed");
  await page.getByRole("button", { name: "My profile", exact: true }).click();
  await page
    .getByRole("button", { name: "Join community", exact: true })
    .click();
}
test("two independent communities exchange only member-selected fields", async ({
  page,
  browser,
}) => {
  await community(page, "Penang Builders");
  await page.getByLabel("Display name", { exact: true }).fill("Source builder");
  await page
    .getByLabel("About you", { exact: true })
    .fill("A private source biography");
  await page
    .getByLabel("Website", { exact: true })
    .fill("https://unselected.example.test");
  await page.getByRole("button", { name: "Save profile", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Profile saved");
  await page
    .getByText("Export selected profile fields", { exact: true })
    .click();
  for (const box of await page
    .getByRole("group", { name: "Choose fields to export" })
    .getByRole("checkbox")
    .all())
    await expect(box).not.toBeChecked();
  await page
    .getByRole("button", { name: "Preview export", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText("at least one");
  await page.getByRole("checkbox", { name: /^Export Display name/ }).check();
  await page.getByRole("checkbox", { name: /^Export Biography/ }).check();
  await page
    .getByRole("button", { name: "Preview export", exact: true })
    .click();
  const file = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download selected profile", exact: true })
    .click();
  const download = await file;
  const json = readFileSync((await download.path())!, "utf8");
  const exported = JSON.parse(json);
  expect(exported.profile).toEqual({
    displayName: "Source builder",
    bio: "A private source biography",
  });
  expect(exported.source.name).toBe("Penang Builders");
  expect(json).not.toContain("unselected.example.test");
  const context = await browser.newContext();
  const target = await context.newPage();
  await community(target, "Sabah Builders");
  await target
    .getByLabel("Display name", { exact: true })
    .fill("Local builder");
  await target
    .getByLabel("Website", { exact: true })
    .fill("https://local.example.test");
  await target
    .getByRole("button", { name: "Save profile", exact: true })
    .click();
  await expect(target.getByRole("status")).toContainText("Profile saved");
  await target
    .getByText("Import a community, AISEA, or Malaysian.AI snapshot", {
      exact: true,
    })
    .click();
  await target
    .getByLabel("Profile snapshot file", { exact: true })
    .setInputFiles({
      name: "member-profile.json",
      mimeType: "application/json",
      buffer: Buffer.from(json),
    });
  await expect(
    target.getByRole("button", { name: "Read snapshot", exact: true }),
  ).toBeEnabled();
  await target
    .getByRole("button", { name: "Read snapshot", exact: true })
    .click();
  for (const box of await target
    .getByRole("group", { name: "Choose fields to import" })
    .getByRole("checkbox")
    .all())
    await expect(box).not.toBeChecked();
  await target.getByRole("checkbox", { name: /^Import Biography/ }).check();
  await target
    .getByRole("button", { name: "Review selected import", exact: true })
    .click();
  const payload = JSON.parse(
    await target.locator(".import-preview .snapshot-json").innerText(),
  );
  expect(payload.profile).toEqual({ bio: "A private source biography" });
  await target
    .getByRole("checkbox", {
      name: "I have reviewed these fields and want to save a private copy.",
    })
    .check();
  await target
    .getByRole("button", { name: "Import selected fields", exact: true })
    .click();
  await expect(target.getByRole("status")).toContainText("private draft");
  await expect(target.getByLabel("Display name", { exact: true })).toHaveValue(
    "Local builder",
  );
  await expect(target.getByLabel("Website", { exact: true })).toHaveValue(
    "https://local.example.test",
  );
  await expect(target.getByLabel("About you", { exact: true })).toHaveValue(
    "A private source biography",
  );
  await expect(
    target.getByRole("checkbox", {
      name: "Publish my selected profile fields and display name",
    }),
  ).not.toBeChecked();
  await page.reload();
  await page.getByRole("button", { name: "My profile", exact: true }).click();
  await expect(page.getByLabel("Display name", { exact: true })).toHaveValue(
    "Source builder",
  );
  await expect(page.getByLabel("Website", { exact: true })).toHaveValue(
    "https://unselected.example.test",
  );
  await target.setViewportSize({ width: 390, height: 844 });
  expect(
    await target.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await target.screenshot({
    path: "test-results/profile-exchange-mobile.png",
    fullPage: true,
  });
  await context.close();
});

import { test, expect } from "@playwright/test";
import { useConfig } from "./config.ts";

// Preview mode: synthetic seed data, no bots and no LLM calls.
test("engagement: post, find similar members, link chat, import and summarise", async ({
  page,
}) => {
  // Connectors switch on their Engagement dependency.
  await useConfig(page, {
    modules: ["telegram", "discord", "whatsapp-checkin", "whatsapp-export"],
  });
  await page.goto("/");
  await expect(page).toHaveURL(/\/engagement$/);

  await page.getByRole("link", { name: "Working on" }).click();
  await page.getByRole("button", { name: "Join community" }).click();
  await page
    .getByLabel("What are you working on?")
    .fill("Fine-tuning Whisper for Malay ASR, need call-centre audio");
  await page.getByRole("button", { name: "Post update" }).click();
  await expect(page.getByRole("status")).toContainText("Update posted");

  const section = (heading: string) =>
    page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: heading }) });
  const similar = section("People working on similar things");
  await expect(similar).toContainText("Mei Lin Tan");

  await page.getByRole("button", { name: "Get a link code" }).first().click();
  await expect(page.getByText(/Code [0-9A-F]{10}/)).toBeVisible();
  await page
    .getByRole("button", { name: "Get a new link code", exact: true })
    .click();
  await expect(page.getByText(/Code [0-9A-F]{10}/)).toBeVisible();

  await page.getByLabel("Your name in the WhatsApp group").fill("Test Builder");
  await page.getByRole("button", { name: "Include my messages" }).click();
  await expect(page.getByRole("status")).toContainText("Name claimed");

  await page.getByLabel("WhatsApp export file").setInputFiles({
    name: "chat.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(
      "[06/12/2026, 09:02:10] Test Builder: Shipping the ASR eval notebook\n" +
        "[06/12/2026, 09:03:00] Stranger: not a member\n",
    ),
  });
  await expect(
    page.getByRole("cell", { name: "Dropped: not claimed" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Import claimed messages" }).click();
  await expect(page.getByRole("status")).toContainText("Imported 1 message");
  await page.getByLabel("WhatsApp export file").setInputFiles({
    name: "too-many.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(
      Array.from(
        { length: 5001 },
        (_, i) => `[06/12/2026, 09:02:10] Test Builder: Synthetic update ${i}`,
      ).join("\n"),
    ),
  });
  await page.getByRole("button", { name: "Import claimed messages" }).click();
  await expect(page.getByRole("alert")).toContainText("at most 5000");

  await page.getByRole("button", { name: "Summarise chat now" }).click();
  await expect(page.getByRole("status")).toContainText("Preview: summarised");
  const mine = section("Your updates");
  await expect(mine.getByText("Summarised from chat").first()).toBeVisible();
  await expect(mine.getByText("Only you can see this").first()).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: "test-results/engagement-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/engagement-mobile.png",
    fullPage: true,
  });
});

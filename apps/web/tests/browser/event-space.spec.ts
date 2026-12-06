import { test, expect, type Page } from "@playwright/test";
async function event(
  page: Page,
  title: string,
  template: string,
  link?: string,
) {
  // Wait for the events route to render before reading the composer state.
  await page.locator(".event-composer > summary").waitFor();
  if (!(await page.getByLabel("Event title", { exact: true }).isVisible()))
    await page.locator(".event-composer > summary").click();
  await page.getByLabel("Event title", { exact: true }).fill(title);
  await page
    .getByLabel("Event template", { exact: true })
    .selectOption(template);
  await page
    .getByRole("button", { name: "Apply template defaults", exact: true })
    .click();
  await page.getByLabel("Topic", { exact: true }).fill("Useful agent tools");
  await page
    .getByLabel("Host or community", { exact: true })
    .fill("Penang Builders");
  await page.getByLabel("Start, UTC", { exact: true }).fill("2026-12-01T10:00");
  await page.getByLabel("End, UTC", { exact: true }).fill("2026-12-01T12:00");
  if (link)
    await page
      .getByRole("group", { name: "Link to related sessions", exact: true })
      .getByRole("checkbox", { name: link, exact: true })
      .check();
  await page
    .getByRole("checkbox", {
      name: "Publish this event to the selected audience",
      exact: true,
    })
    .check();
  await page.getByRole("button", { name: "Save event", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Event saved");
  await expect(page.getByLabel("Event title", { exact: true })).not.toBeVisible();
}
function card(page: Page, title: string) {
  return page
    .locator("article")
    .filter({ has: page.getByRole("heading", { name: title, exact: true }) });
}
test("setup modules support linked event archives with projects, readings, and feedback", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Choose modules/ }).click();
  for (const name of [
    "Linked sessions",
    "Readings and shared notes",
    "Event feedback",
  ])
    await page.getByRole("switch", { name, exact: true }).check();
  await page
    .getByRole("checkbox", {
      name: "Offer Social gathering and roundtable",
      exact: true,
    })
    .uncheck();
  await page.getByRole("button", { name: /Review and launch/ }).click();
  await page
    .getByRole("button", { name: "Save local preview", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("No site was deployed");
  await page.getByRole("link", { name: "Events", exact: true }).click();
  await expect(
    page
      .getByLabel("Event template", { exact: true })
      .locator("option[value=social]"),
  ).toHaveCount(0);
  await event(page, "Demo evening", "build-demo");
  await event(page, "Build morning", "workshop", "Demo evening");
  await card(page, "Build morning")
    .getByRole("button", { name: "Open event space", exact: true })
    .click();
  const space = page.getByRole("region", { name: "Event space", exact: true });
  await expect(page).toHaveURL(/\/events\/[^/]+$/);
  const spaceUrl = page.url();
  await expect(
    space.getByRole("heading", {
      name: "Build morning · Event space",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    space.getByRole("button", { name: "Demo evening", exact: true }),
  ).toBeVisible();
  await space.getByLabel("Entry title", { exact: true }).fill("Unsaved draft");
  await page.getByRole("link", { name: "My profile", exact: true }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Save or discard" }),
  ).toBeVisible();
  await card(page, "Demo evening")
    .getByRole("button", { name: "Open event space", exact: true })
    .click();
  await expect(space.getByLabel("Entry title", { exact: true })).toHaveValue(
    "Unsaved draft",
  );
  await space
    .getByRole("button", { name: "Discard entry changes", exact: true })
    .click();
  await space.getByLabel("Entry title", { exact: true }).fill("Agent diary");
  await space
    .getByLabel("Entry details", { exact: true })
    .fill("Working demo. Next step: test it with a builder.");
  await space
    .getByLabel("Project or demo URL", { exact: true })
    .fill("https://demo.example.test");
  await space
    .getByLabel("Repository URL", { exact: true })
    .fill("https://github.com/example/synthetic");
  await expect(space.getByLabel("Entry audience", { exact: true })).toHaveValue(
    "private",
  );
  await space
    .getByRole("button", { name: "Save event entry", exact: true })
    .click();
  await expect(space.getByRole("status")).toContainText("Event entry saved");
  await expect(
    space.getByRole("heading", { name: "Agent diary", exact: true }),
  ).toBeVisible();
  await space
    .getByRole("button", { name: "Readings and notes", exact: true })
    .click();
  await space.getByLabel("Entry title", { exact: true }).fill("Memory reading");
  await space
    .getByLabel("Entry details", { exact: true })
    .fill("Read the introduction. What makes retrieval useful?");
  await space
    .getByLabel("Resource URL", { exact: true })
    .fill("https://papers.example.test/memory");
  await space
    .getByLabel("Entry audience", { exact: true })
    .selectOption("public");
  await space
    .getByRole("button", { name: "Save event entry", exact: true })
    .click();
  await expect(space.getByRole("status")).toContainText("Event entry saved");
  await space.getByRole("button", { name: "Feedback", exact: true }).click();
  await expect(space.getByLabel("Entry audience", { exact: true })).toHaveValue(
    "organizers",
  );
  await space.getByLabel("Entry title", { exact: true }).fill("Next time");
  await space
    .getByLabel("Entry details", { exact: true })
    .fill("Allow more time for feedback between builders.");
  await space
    .getByRole("button", { name: "Save event entry", exact: true })
    .click();
  await expect(
    space.getByRole("heading", { name: "Next time", exact: true }),
  ).toBeVisible();
  await page.reload();
  expect(page.url()).toBe(spaceUrl);
  await expect(
    space.getByRole("heading", { name: "Agent diary", exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Events", exact: true }).click();
  await expect(page).toHaveURL(/\/events$/);
  await card(page, "Build morning")
    .getByRole("button", { name: "Open event space", exact: true })
    .click();
  await expect(
    space.getByRole("heading", { name: "Agent diary", exact: true }),
  ).toBeVisible();
  await space
    .getByRole("button", { name: "Readings and notes", exact: true })
    .click();
  await expect(
    space.getByRole("heading", { name: "Memory reading", exact: true }),
  ).toBeVisible();
  await space.getByRole("button", { name: "Feedback", exact: true }).click();
  await expect(
    space.getByRole("heading", { name: "Next time", exact: true }),
  ).toBeVisible();
  await card(page, "Build morning")
    .getByRole("button", { name: "Edit event", exact: true })
    .click();
  await page
    .getByRole("group", { name: "Event format and tools", exact: true })
    .getByRole("checkbox", { name: "Feedback", exact: true })
    .uncheck();
  await page.getByRole("button", { name: "Save event", exact: true }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Event saved" }),
  ).toBeVisible();
  await expect(
    space.getByRole("button", { name: "Feedback", exact: true }),
  ).toHaveCount(0);
  await card(page, "Build morning")
    .getByRole("button", { name: "Edit event", exact: true })
    .click();
  await page
    .getByRole("group", { name: "Event format and tools", exact: true })
    .getByRole("checkbox", { name: "Feedback", exact: true })
    .check();
  await page.getByRole("button", { name: "Save event", exact: true }).click();
  await expect(
    space.getByRole("button", { name: "Feedback", exact: true }),
  ).toBeVisible();
  await space.getByRole("button", { name: "Feedback", exact: true }).click();
  await expect(
    space.getByRole("heading", { name: "Next time", exact: true }),
  ).toBeVisible();
  await space
    .getByRole("button", { name: "Demo evening", exact: true })
    .click();
  await expect(
    space.getByRole("heading", {
      name: "Demo evening · Event space",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    space.getByRole("button", { name: "Readings and notes", exact: true }),
  ).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/event-space-mobile.png",
    fullPage: true,
  });
});

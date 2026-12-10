import {
  test,
  expect,
  type Page,
  type APIRequestContext,
} from "@playwright/test";
import { randomBytes, createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";
import {
  defaultConfig,
  toggleModule,
  validateConfig,
} from "../../src/modules.ts";
const root = new URL("../../../../", import.meta.url);
const s = JSON.parse(
  readFileSync(new URL(".setup/supabase-status.json", root), "utf8"),
);
if (
  s.API_URL !== "http://127.0.0.1:55321" ||
  !["127.0.0.1", "localhost"].includes(new URL(s.DB_URL).hostname)
)
  throw new Error("Test only against the isolated local stack.");
const statePath = new URL(".setup/supabase-e2e.json", root);
const state: { secret: string; owner: string } = existsSync(statePath)
  ? JSON.parse(readFileSync(statePath, "utf8"))
  : {
      secret: randomBytes(32).toString("hex"),
      owner: `owner-${Date.now()}@example.test`,
    };
writeFileSync(statePath, JSON.stringify(state), { mode: 0o600 });
function sql(query: string) {
  const r = spawnSync("psql", [s.DB_URL, "-v", "ON_ERROR_STOP=1", "-At"], {
    encoding: "utf8",
    input: query,
  });
  if (r.status !== 0) throw new Error(r.stderr);
  return r.stdout.trim();
}
async function emailSignIn(
  page: Page,
  request: APIRequestContext,
  address: string,
) {
  const beforeResponse = await request.get(
    "http://127.0.0.1:55324/api/v1/messages",
  );
  const previous = new Set(
    ((await beforeResponse.json()).messages as { ID: string }[]).map(
      (m) => m.ID,
    ),
  );
  await page.goto("/");
  await page.getByLabel("Email", { exact: true }).fill(address);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Check your email");
  let id = "";
  await expect
    .poll(
      async () => {
        const response = await request.get(
          "http://127.0.0.1:55324/api/v1/messages",
        );
        const messages = (await response.json()).messages as {
          ID: string;
          To: { Address: string }[];
        }[];
        id =
          messages.find(
            (m) =>
              !previous.has(m.ID) && m.To.some((to) => to.Address === address),
          )?.ID ?? "";
        return !!id;
      },
      { timeout: 30000 },
    )
    .toBe(true);
  const response = await request.get(
    `http://127.0.0.1:55324/api/v1/message/${id}`,
  );
  const message = await response.json();
  const html = message.HTML as string;
  const encoded = html.match(/href="([^"]*\/auth\/v1\/verify[^"]*)"/)?.[1];
  if (!encoded) throw new Error("Test email has no verification link.");
  const link = encoded.replaceAll("&amp;", "&");
  if (new URL(link).origin !== s.API_URL)
    throw new Error("Unexpected sign-in link origin.");
  await page.goto(link);
  await expect(
    page.getByRole("button", { name: "Sign out", exact: true }),
  ).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          location.search.includes("code=") ||
          location.hash.includes("access_token="),
      ),
    )
    .toBe(false);
  return link;
}
async function edgeProbe(
  page: Page,
  request: APIRequestContext,
  status: number,
  message: string,
) {
  if (process.env.TEST_LUMA_EDGE !== "1") return;
  const token = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) =>
      /^sb-.+-auth-token$/.test(k),
    );
    return key ? JSON.parse(localStorage.getItem(key)!).access_token : null;
  });
  if (!token) throw new Error("Missing local test session.");
  const response = await request.post(s.API_URL + "/functions/v1/luma", {
    headers: {
      Origin: "http://127.0.0.1:5174",
      apikey: s.ANON_KEY,
      Authorization: "Bearer " + token,
    },
    data: { eventId: null, sourceEventId: "evt-test" },
  });
  expect(response.status()).toBe(status);
  expect((await response.json()).error).toContain(message);
}
test("Supabase email sign-in, owner setup, profiles, events, and reviewed Luma CSV", async ({
  page,
  browser,
  request,
}) => {
  const hash = createHash("sha256").update(state.secret).digest("hex");
  const existing = sql(
    "select coalesce(owner_id::text,'') from private.installation where singleton;",
  );
  if (existing) {
    const owner = sql(
      `select email from auth.users where id='${existing}'::uuid;`,
    );
    if (owner !== state.owner)
      throw new Error(
        "This test stack has a different owner. Do not overwrite it.",
      );
  } else
    sql(
      `update private.installation set bootstrap_hash='${hash}' where singleton and owner_id is null;`,
    );
  await emailSignIn(page, request, state.owner);
  if (!existing) {
    await page
      .getByLabel("Installation secret", { exact: true })
      .fill(state.secret);
    await page
      .getByRole("button", { name: "Set up owner access", exact: true })
      .click();
  }
  // What `npm run config:apply` does, through the test stack's database URL.
  let config = defaultConfig();
  for (const id of [
    "engagement",
    "profile-exchange",
    "events",
    "projects",
    "sessions",
    "readings",
    "feedback",
  ] as const)
    config = toggleModule(config, id, true);
  const literal = JSON.stringify(validateConfig(config)).replaceAll("'", "''");
  sql(`select private.platform_apply('${literal}'::jsonb);`);
  await page.reload();
  await page.getByRole("link", { name: "Site setup", exact: true }).click();
  await expect(page.locator(".module-card.on")).toHaveCount(8);
  await edgeProbe(page, request, 400, "Set the server Luma key");
  await page.getByRole("link", { name: "My profile", exact: true }).click();
  await page
    .getByRole("button", { name: "Join community", exact: true })
    .or(page.getByLabel("Display name", { exact: true }))
    .first()
    .waitFor();
  if (
    await page
      .getByRole("button", { name: "Join community", exact: true })
      .isVisible()
  )
    await page
      .getByRole("button", { name: "Join community", exact: true })
      .click();
  await page.getByLabel("Display name", { exact: true }).fill("Test organizer");
  await page.getByRole("button", { name: "Save profile", exact: true }).click();
  await page.getByRole("link", { name: "Events", exact: true }).click();
  const title = `Test event ${Date.now()}`;
  const hiddenSessionTitle = `Member follow-up ${Date.now()}`;
  const lumaSourceId = `evt-test-${Date.now()}`;
  if (!(await page.getByLabel("Event title", { exact: true }).isVisible()))
    await page.locator(".event-composer > summary").click();
  await page.getByLabel("Event title", { exact: true }).fill(title);
  await page
    .getByLabel("Event template", { exact: true })
    .selectOption("workshop");
  await page
    .getByRole("button", { name: "Apply template defaults", exact: true })
    .click();
  await page.getByLabel("Start, UTC", { exact: true }).fill("2026-12-10T10:00");
  await page.getByLabel("End, UTC", { exact: true }).fill("2026-12-10T12:00");
  await page.getByLabel("Publish this event to the selected audience").check();
  await page.getByRole("button", { name: "Save event", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Event saved");
  if (!(await page.getByLabel("Event title", { exact: true }).isVisible()))
    await page.locator(".event-composer > summary").click();
  await page
    .getByLabel("Event title", { exact: true })
    .fill(hiddenSessionTitle);
  await page.getByLabel("Start, UTC", { exact: true }).fill("2026-12-11T10:00");
  await page.getByLabel("End, UTC", { exact: true }).fill("2026-12-11T12:00");
  await page.getByLabel("Audience", { exact: true }).selectOption("members");
  await page.getByLabel("Publish this event to the selected audience").check();
  await page.getByRole("button", { name: "Save event", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Event saved");
  await page
    .locator("article")
    .filter({ has: page.getByRole("heading", { name: title, exact: true }) })
    .getByRole("button", { name: "Edit event", exact: true })
    .click();
  await page
    .getByRole("group", { name: "Link to related sessions", exact: true })
    .getByRole("checkbox", { name: new RegExp(hiddenSessionTitle) })
    .check();
  await page.getByRole("button", { name: "Save event", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Event saved");
  const memberName = `Test builder ${Date.now()}`;
  const memberEmail = `member-${Date.now()}@example.test`;
  const context = await browser.newContext();
  const member = await context.newPage();
  const link = await emailSignIn(member, request, memberEmail);
  await edgeProbe(member, request, 403, "Owner access");
  await member.reload();
  await expect(
    member.getByRole("button", { name: "Sign out", exact: true }),
  ).toBeVisible();
  await expect(
    member.getByRole("link", { name: "Site setup", exact: true }),
  ).toHaveCount(0);
  await member.getByRole("link", { name: "My profile", exact: true }).click();
  await member
    .getByRole("button", { name: "Join community", exact: true })
    .click();
  await member.getByLabel("Display name", { exact: true }).fill(memberName);
  await member
    .getByLabel("About you", { exact: true })
    .fill("Private biography");
  await member
    .getByRole("button", { name: "Save profile", exact: true })
    .click();
  await expect(member.getByRole("status")).toContainText("Profile saved");
  await page.getByRole("link", { name: "Members", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: memberName, exact: true }),
  ).toHaveCount(0);
  await member
    .getByLabel("Publish my selected profile fields and display name")
    .check();
  await member
    .getByRole("button", { name: "Save profile", exact: true })
    .click();
  await expect(member.getByRole("status")).toContainText("Profile saved");
  await page.getByRole("link", { name: "Events", exact: true }).click();
  await page.getByRole("link", { name: "Members", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: memberName, exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Private biography", { exact: true }),
  ).toHaveCount(0);
  await member.getByRole("link", { name: "Events", exact: true }).click();
  const memberEvent = member
    .locator("article")
    .filter({ has: member.getByRole("heading", { name: title, exact: true }) });
  await memberEvent
    .getByRole("button", { name: "Register", exact: true })
    .click();
  await expect(member.getByRole("status")).toContainText("Registered");
  await memberEvent
    .getByRole("button", { name: "Check in", exact: true })
    .click();
  await expect(member.getByRole("status")).toContainText(
    "Organizer confirmation is separate",
  );
  await page.getByRole("link", { name: "Events", exact: true }).click();
  const ownerEvent = page
    .locator("article")
    .filter({ has: page.getByRole("heading", { name: title, exact: true }) });
  await ownerEvent
    .getByRole("button", { name: "Guest roster and Luma import", exact: true })
    .click();
  await expect(
    page.getByRole("cell").filter({ hasText: /^Unconfirmed/ }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Confirm attendance", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("confirmation updated");
  await page.getByLabel("Luma event ID", { exact: true }).fill(lumaSourceId);
  await page
    .getByLabel("CSV text", { exact: true })
    .fill(
      `guest_id,name,email,status,checked_in\nguest-test,${memberName},${memberEmail},approved,true`,
    );
  await page
    .getByRole("button", { name: "Preview CSV import", exact: true })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "Review 1 private guest records",
      exact: true,
    }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Apply reviewed import", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("No emails");
  await member.getByRole("link", { name: "My profile", exact: true }).click();
  await member
    .getByRole("button", {
      name: "Claim imported history for my verified email",
      exact: true,
    })
    .click();
  await expect(member.getByRole("status")).toContainText(
    "No attendance was added or confirmed",
  );
  await member
    .getByText("Import a community, AISEA, or Malaysian.AI snapshot", {
      exact: true,
    })
    .click();
  const portableJson = readFileSync(
    new URL("packages/core/tests/fixtures/malaysian-ai-profile-v1.json", root),
    "utf8",
  );
  const incoming = JSON.parse(portableJson);
  await member.getByLabel("Snapshot JSON", { exact: true }).fill(portableJson);
  await member
    .getByRole("button", { name: "Read snapshot", exact: true })
    .click();
  await expect(
    member.getByRole("checkbox", { name: /^Import Biography/ }),
  ).not.toBeChecked();
  await member.getByRole("checkbox", { name: /^Import Biography/ }).check();
  await member
    .getByRole("button", { name: "Review selected import", exact: true })
    .click();
  await member
    .getByRole("checkbox", {
      name: "I have reviewed these fields and want to save a private copy.",
    })
    .check();
  const sent = member.waitForRequest((r) =>
    r.url().endsWith("/rpc/community_profile_import"),
  );
  await member
    .getByRole("button", { name: "Import selected fields", exact: true })
    .click();
  expect((await sent).postDataJSON().p_request.snapshot.profile).toEqual({
    bio: incoming.profile.bio,
  });
  await expect(member.getByRole("status")).toContainText("private draft");
  await expect(member.getByLabel("Display name", { exact: true })).toHaveValue(
    memberName,
  );
  await expect(member.getByLabel("About you", { exact: true })).toHaveValue(
    incoming.profile.bio,
  );
  await expect(
    member.getByRole("checkbox", {
      name: "Publish my selected profile fields and display name",
    }),
  ).not.toBeChecked();
  await member.reload();
  await member.getByRole("link", { name: "My profile", exact: true }).click();
  await expect(member.getByLabel("About you", { exact: true })).toHaveValue(
    incoming.profile.bio,
  );
  await member.getByRole("link", { name: "Events", exact: true }).click();
  await member
    .locator("article")
    .filter({ has: member.getByRole("heading", { name: title, exact: true }) })
    .getByRole("button", { name: "Open event space", exact: true })
    .click();
  const memberSpace = member.getByRole("region", {
    name: "Event space",
    exact: true,
  });
  await expect(
    memberSpace.getByRole("button", { name: hiddenSessionTitle, exact: true }),
  ).toBeVisible();
  const projectTitle = `Working project ${Date.now()}`;
  await memberSpace
    .getByLabel("Entry title", { exact: true })
    .fill(projectTitle);
  await memberSpace
    .getByLabel("Entry details", { exact: true })
    .fill("A working prototype with a useful next step.");
  await memberSpace
    .getByLabel("Project or demo URL", { exact: true })
    .fill("https://demo.example.test");
  await memberSpace
    .getByLabel("Repository URL", { exact: true })
    .fill("https://github.com/example/test");
  await memberSpace
    .getByLabel("Entry audience", { exact: true })
    .selectOption("public");
  await memberSpace
    .getByRole("button", { name: "Save event entry", exact: true })
    .click();
  await expect(memberSpace.getByRole("status")).toContainText(
    "Event entry saved",
  );
  await memberSpace
    .getByRole("button", { name: "Feedback", exact: true })
    .click();
  await expect(
    memberSpace.getByLabel("Entry audience", { exact: true }),
  ).toHaveValue("organizers");
  const organizerFeedback = `Organizer feedback ${Date.now()}`;
  await memberSpace
    .getByLabel("Entry title", { exact: true })
    .fill(organizerFeedback);
  await memberSpace
    .getByLabel("Entry details", { exact: true })
    .fill("More time for peer feedback would help.");
  await memberSpace
    .getByRole("button", { name: "Save event entry", exact: true })
    .click();
  await expect(memberSpace.getByRole("status")).toContainText(
    "Event entry saved",
  );
  const privateFeedback = `Private reflection ${Date.now()}`;
  await memberSpace
    .getByLabel("Entry title", { exact: true })
    .fill(privateFeedback);
  await memberSpace
    .getByLabel("Entry details", { exact: true })
    .fill("This reflection stays with its author.");
  await memberSpace
    .getByLabel("Entry audience", { exact: true })
    .selectOption("private");
  await memberSpace
    .getByRole("button", { name: "Save event entry", exact: true })
    .click();
  await expect(
    memberSpace.getByRole("heading", { name: privateFeedback, exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Events", exact: true }).click();
  await page
    .locator("article")
    .filter({ has: page.getByRole("heading", { name: title, exact: true }) })
    .getByRole("button", { name: "Open event space", exact: true })
    .click();
  const ownerSpace = page.getByRole("region", {
    name: "Event space",
    exact: true,
  });
  await ownerSpace
    .getByRole("button", { name: "Readings and notes", exact: true })
    .click();
  const readingTitle = `Event reading ${Date.now()}`;
  await ownerSpace
    .getByLabel("Entry title", { exact: true })
    .fill(readingTitle);
  await ownerSpace
    .getByLabel("Entry details", { exact: true })
    .fill("Read the introduction and bring a question.");
  await ownerSpace
    .getByLabel("Resource URL", { exact: true })
    .fill("https://papers.example.test/synthetic");
  await ownerSpace
    .getByLabel("Entry audience", { exact: true })
    .selectOption("public");
  await ownerSpace
    .getByRole("button", { name: "Save event entry", exact: true })
    .click();
  await expect(ownerSpace.getByRole("status")).toContainText(
    "Event entry saved",
  );
  await ownerSpace
    .getByRole("button", { name: "Feedback", exact: true })
    .click();
  await ownerSpace
    .getByLabel("View entries", { exact: true })
    .selectOption("organizers");
  await expect(
    ownerSpace.getByRole("heading", { name: organizerFeedback, exact: true }),
  ).toBeVisible();
  await expect(
    ownerSpace.getByRole("heading", { name: privateFeedback, exact: true }),
  ).toHaveCount(0);
  await ownerSpace
    .getByLabel("View entries", { exact: true })
    .selectOption("private");
  await expect(
    ownerSpace.getByRole("heading", { name: privateFeedback, exact: true }),
  ).toHaveCount(0);
  await member.reload();
  await member.getByRole("link", { name: "Events", exact: true }).click();
  await member
    .locator("article")
    .filter({ has: member.getByRole("heading", { name: title, exact: true }) })
    .getByRole("button", { name: "Open event space", exact: true })
    .click();
  await expect(
    memberSpace.getByRole("heading", { name: projectTitle, exact: true }),
  ).toBeVisible();
  await memberSpace
    .getByRole("button", { name: "Feedback", exact: true })
    .click();
  await expect(
    memberSpace.getByRole("heading", { name: privateFeedback, exact: true }),
  ).toBeVisible();
  await memberSpace
    .getByRole("button", { name: "Readings and notes", exact: true })
    .click();
  await expect(
    memberSpace.getByRole("heading", { name: readingTitle, exact: true }),
  ).toBeVisible();
  await member.getByRole("link", { name: "Working on", exact: true }).click();
  const privateUpdate = `Private engagement ${Date.now()}`;
  await member
    .getByLabel("What are you working on?", { exact: true })
    .fill(privateUpdate);
  await member
    .getByLabel("Who sees this", { exact: true })
    .selectOption("private");
  await member
    .getByRole("button", { name: "Post update", exact: true })
    .click();
  await expect(member.getByText(privateUpdate, { exact: true })).toBeVisible();
  await member.reload();
  await expect(member.getByText(privateUpdate, { exact: true })).toBeVisible();
  const anon = createClient(s.API_URL, s.PUBLISHABLE_KEY ?? s.ANON_KEY, {
    auth: { persistSession: false },
  });
  const result = await anon.rpc("community_features", { p_query: {} });
  expect(result.error).toBeNull();
  const eventRecord = (
    result.data.events as { id: string; title: string }[]
  ).find((e) => e.title === title)!;
  const anonymousSpace = await anon.rpc("community_event_space", {
    p_event_id: eventRecord.id,
  });
  expect(anonymousSpace.error).toBeNull();
  expect(anonymousSpace.data.related).toEqual([]);
  expect(JSON.stringify(anonymousSpace.data)).not.toContain(hiddenSessionTitle);
  for (const kind of ["project", "reading", "feedback"]) {
    const notes = await anon.rpc("community_event_notes", {
      p_query: {
        eventId: eventRecord.id,
        kind,
        audience: "public",
        after: null,
      },
    });
    expect(notes.error).toBeNull();
    const text = JSON.stringify(notes.data);
    expect(text).not.toContain(organizerFeedback);
    expect(text).not.toContain(privateFeedback);
    expect(text).not.toContain(memberEmail);
    if (kind === "project") expect(text).toContain(projectTitle);
    if (kind === "reading") expect(text).toContain(readingTitle);
  }

  expect(JSON.stringify(result.data)).not.toContain(memberEmail);
  expect(JSON.stringify(result.data)).not.toContain("Private biography");
  expect(JSON.stringify(result.data)).not.toContain(incoming.profile.bio);
  const forbidden = await anon.rpc("community_luma_api_stage", {
    p_actor: existing || null,
    p_event_id: null,
    p_snapshot: {},
  });
  expect(forbidden.error).not.toBeNull();
  const server = createClient(s.API_URL, s.SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  const ownerId =
    existing ||
    sql("select owner_id::text from private.installation where singleton;");
  const staged = await server.rpc("community_luma_api_stage", {
    p_actor: ownerId,
    p_event_id: null,
    p_snapshot: {
      sourceEventId: lumaSourceId,
      calendarId: "cal-test",
      event: null,
      guests: [],
      complete: true,
      origin: "api",
    },
  });
  expect(staged.error).toBeNull();
  expect(staged.data.id).toBeTruthy();

  await member.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(
    member.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
  await expect(member.getByText(privateUpdate, { exact: true })).toHaveCount(0);
  await member.reload();
  await expect(
    member.getByRole("button", { name: "Sign out", exact: true }),
  ).toHaveCount(0);
  await member.goto(link);
  await expect(member.getByRole("alert")).toContainText("Request a new link");
  await expect(
    member.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
  await expect(
    member.getByRole("button", { name: "Sign out", exact: true }),
  ).toHaveCount(0);
  await page.screenshot({
    path: "test-results/supabase-roster.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  const overflow = await page.evaluate(() =>
    [...document.querySelectorAll("body *")]
      .filter((el) => {
        const box = el.getBoundingClientRect();
        return (
          box.right > innerWidth + 1 &&
          getComputedStyle(el).position !== "absolute"
        );
      })
      .map((el) => ({
        tag: el.tagName,
        class: el.className,
        width: el.getBoundingClientRect().width,
      }))
      .slice(0, 20),
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    JSON.stringify(overflow),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/supabase-roster-mobile.png",
    fullPage: true,
  });
  await context.close();
});

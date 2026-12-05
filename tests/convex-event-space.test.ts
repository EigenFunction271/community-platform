import { convexTest } from "convex-test";
import { makeFunctionReference } from "convex/server";
import { describe, it, expect } from "vitest";
import schema from "../convex/schema.ts";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import type { Infer } from "convex/values";
import { eventInput } from "../convex/featureValidators.ts";
import { noteInput, noteQuery } from "../convex/eventSpaceValidators.ts";
import { defaultConfig } from "../shared/community.ts";
import { emptyEvent, emptyQuery } from "../shared/features.ts";
import { emptyEventPlan } from "../shared/event-templates.ts";
import {
  emptyEventNote,
  type EventNote,
  type EventNotePage,
  type EventSpace,
} from "../shared/event-space.ts";

const functions = import.meta.glob("../convex/**/*.ts");
const context = makeFunctionReference<
  "query",
  { eventId: Id<"events"> },
  EventSpace
>("eventSpace:context");
const list = makeFunctionReference<
  "query",
  { query: Infer<typeof noteQuery> },
  EventNotePage
>("eventSpace:list");
const save = makeFunctionReference<
  "mutation",
  { note: Infer<typeof noteInput> },
  EventNote
>("eventSpace:save");
const moderate = makeFunctionReference<
  "mutation",
  { id: Id<"eventNotes">; revision: number; hidden: boolean },
  null
>("eventSpace:moderate");
const remove = makeFunctionReference<
  "mutation",
  { id: Id<"eventNotes">; revision: number },
  null
>("eventSpace:remove");
const identity = (name: string) => ({
  subject: name,
  issuer: "https://clerk.example",
  tokenIdentifier: `https://clerk.example|${name}`,
  email: `${name}@example.test`,
  emailVerified: true,
});
type Client = Pick<ReturnType<typeof convexTest>, "query" | "mutation">;
function input(
  eventId: Id<"events">,
  kind: "project" | "reading" | "feedback" = "project",
  audience: "private" | "organizers" | "members" | "public" = "private",
) {
  return {
    ...emptyEventNote(eventId, kind),
    eventId,
    id: null,
    title: `${kind} title`,
    body: "A useful note",
    audience,
  };
}
function query(
  eventId: Id<"events">,
  kind: Infer<typeof noteQuery>["kind"] = "project",
  audience: Infer<typeof noteQuery>["audience"] = "public",
) {
  return { eventId, kind, audience, after: null };
}
async function put(
  client: Client,
  eventId: Id<"events">,
  kind: Infer<typeof noteInput>["kind"] = "project",
  audience: Infer<typeof noteInput>["audience"] = "private",
) {
  return client.mutation(save, { note: input(eventId, kind, audience) });
}
async function fixture() {
  const t = convexTest(schema, functions),
    owner = t.withIdentity(identity("owner")),
    alice = t.withIdentity(identity("alice")),
    bob = t.withIdentity(identity("bob")),
    pending = t.withIdentity(identity("pending"));
  const config = {
    ...defaultConfig("convex-clerk"),
    preset: "convex-clerk" as const,
    modules: [
      "profiles",
      "events",
      "projects",
      "sessions",
      "readings",
      "feedback",
    ] as (
      | "profiles"
      | "events"
      | "projects"
      | "sessions"
      | "readings"
      | "feedback"
    )[],
  };
  const ids = await t.run(async (ctx) => {
    await ctx.db.insert("installation", {
      key: "community",
      owner: identity("owner").tokenIdentifier,
    });
    const settings = await ctx.db.insert("settings", {
      key: "community",
      config,
      revision: 1,
      publishedConfig: config,
      publishedRevision: 1,
    });
    const aliceId = await ctx.db.insert("members", {
      account: identity("alice").tokenIdentifier,
      email: "alice@example.test",
      displayName: "Alice",
      status: "active",
    });
    const bobId = await ctx.db.insert("members", {
      account: identity("bob").tokenIdentifier,
      email: "bob@example.test",
      displayName: "Bob",
      status: "active",
    });
    await ctx.db.insert("members", {
      account: identity("pending").tokenIdentifier,
      email: "pending@example.test",
      displayName: "Pending",
      status: "pending",
    });
    const create = async (
      title: string,
      visibility: "public" | "members" = "public",
      published = true,
      withPlan = true,
    ) => {
      const payload: Infer<typeof eventInput> = {
        ...emptyEvent(),
        id: null,
        title,
        startsAt: "2026-12-10T10:00:00Z",
        endsAt: "2026-12-10T12:00:00Z",
        visibility,
        published,
        revision: 1,
        ...(withPlan
          ? {
              plan: {
                ...emptyEventPlan(),
                template: "build-demo",
                tools: ["projects", "readings", "feedback"],
                relatedEventIds: [] as Id<"events">[],
              },
            }
          : { plan: undefined }),
      };
      if (!withPlan) delete payload.plan;
      return ctx.db.insert("events", {
        payload,
        revision: 1,
        sourceEventId: null,
        sourceCalendarId: null,
        sourceSnapshot: null,
        audience: published ? visibility : "draft",
      });
    };
    const main = await create("Main build"),
      members = await create("Members session", "members"),
      draft = await create("Private draft", "public", false),
      linked = await create("Public follow-up"),
      legacy = await create("Legacy event", "public", true, false);
    const e = (await ctx.db.get(main))!;
    await ctx.db.patch(main, {
      payload: {
        ...e.payload,
        plan: { ...e.payload.plan!, relatedEventIds: [members, draft, linked] },
      },
    });
    return { settings, aliceId, bobId, main, members, draft, linked, legacy };
  });
  return { t, owner, alice, bob, pending, config, ...ids };
}

describe("Convex event spaces", () => {
  it("projects only visible linked sessions and hides raw related IDs from nonowners", async () => {
    const f = await fixture();
    const anon = await f.t.query(context, { eventId: f.main });
    expect(anon.related.map((e) => e.id)).toEqual([f.linked]);
    expect(anon.event.plan?.relatedEventIds).toEqual([]);
    const member = await f.alice.query(context, { eventId: f.main });
    expect(member.related.map((e) => e.id)).toEqual([f.members, f.linked]);
    expect(
      member.related.every((e) => e.plan?.relatedEventIds.length === 0),
    ).toBe(true);
    expect(
      (await f.owner.query(context, { eventId: f.main })).related,
    ).toHaveLength(3);
    const feed = await f.t.query(api.features.read, {
      query: { ...emptyQuery, eventId: null },
      section: "events",
    });
    expect(
      feed.events.find((e) => e.id === f.main)?.plan?.relatedEventIds,
    ).toEqual([]);
    await expect(f.t.query(context, { eventId: f.members })).rejects.toThrow(
      "available",
    );
    await expect(
      f.pending.query(context, { eventId: f.members }),
    ).rejects.toThrow("available");
    await expect(f.alice.query(context, { eventId: f.draft })).rejects.toThrow(
      "available",
    );
    await f.t.run((ctx) =>
      ctx.db.patch(f.settings, {
        config: { ...f.config, modules: ["profiles", "events"] },
        publishedConfig: { ...f.config, modules: ["profiles", "events"] },
      }),
    );
    const disabled = await f.alice.query(context, { eventId: f.main });
    expect(disabled.related).toEqual([]);
    expect(disabled.event.plan?.tools).toEqual([]);
    expect(
      (await f.owner.query(context, { eventId: f.legacy })).event.plan,
    ).toBeUndefined();
  });
  it("keeps private and organizer notes private, independent of member profile publication", async () => {
    const f = await fixture();
    const secret = await put(f.alice, f.main, "feedback", "private");
    const organizer = await put(f.alice, f.main, "feedback", "organizers");
    await put(f.bob, f.main, "feedback", "organizers");
    const publicNote = await put(f.alice, f.main, "project", "public");
    const membersNote = await put(f.alice, f.main, "project", "members");
    expect(
      (
        await f.owner.query(list, {
          query: query(f.main, "feedback", "private"),
        })
      ).notes,
    ).toEqual([]);
    expect(
      (await f.bob.query(list, { query: query(f.main, "feedback", "private") }))
        .notes,
    ).toEqual([]);
    expect(
      (
        await f.alice.query(list, {
          query: query(f.main, "feedback", "private"),
        })
      ).notes.map((n) => n.id),
    ).toEqual([secret.id]);
    expect(
      (
        await f.alice.query(list, {
          query: query(f.main, "feedback", "organizers"),
        })
      ).notes.map((n) => n.id),
    ).toEqual([organizer.id]);
    expect(
      (
        await f.owner.query(list, {
          query: query(f.main, "feedback", "organizers"),
        })
      ).notes,
    ).toHaveLength(2);
    expect(
      (await f.t.query(list, { query: query(f.main, "project", "members") }))
        .notes,
    ).toEqual([]);
    expect(
      (
        await f.bob.query(list, { query: query(f.main, "project", "members") })
      ).notes.map((n) => n.id),
    ).toEqual([membersNote.id]);
    const publicPage = await f.t.query(list, { query: query(f.main) });
    expect(publicPage.notes.map((n) => n.id)).toEqual([publicNote.id]);
    expect(publicPage.notes[0]).toMatchObject({
      authorName: "Alice",
      own: false,
      hidden: false,
    });
    expect(JSON.stringify(publicPage)).not.toContain("https://clerk.example|");
    expect(JSON.stringify(publicPage)).not.toContain("alice@example.test");
    await f.t.run((ctx) => ctx.db.patch(f.aliceId, { status: "declined" }));
    expect((await f.t.query(list, { query: query(f.main) })).notes).toEqual([]);
    expect((await f.bob.query(list, { query: query(f.main) })).notes).toEqual(
      [],
    );
    expect(
      (await f.bob.query(list, { query: query(f.main, "project", "members") }))
        .notes,
    ).toEqual([]);
    expect(
      (await f.owner.query(list, { query: query(f.main) })).notes.map(
        (n) => n.id,
      ),
    ).toEqual([publicNote.id]);
    expect(
      (
        await f.owner.query(list, {
          query: query(f.main, "project", "members"),
        })
      ).notes.map((n) => n.id),
    ).toEqual([membersNote.id]);
    expect(
      (
        await f.owner.query(list, {
          query: query(f.main, "feedback", "private"),
        })
      ).notes,
    ).toEqual([]);
    await f.owner.mutation(moderate, {
      id: publicNote.id as Id<"eventNotes">,
      revision: 1,
      hidden: true,
    });
    await f.owner.mutation(moderate, {
      id: membersNote.id as Id<"eventNotes">,
      revision: 1,
      hidden: true,
    });
    expect(
      (await f.owner.query(list, { query: query(f.main) })).notes[0].hidden,
    ).toBe(true);
    expect(
      (
        await f.owner.query(list, {
          query: query(f.main, "project", "members"),
        })
      ).notes[0].hidden,
    ).toBe(true);
    expect(
      (await f.alice.query(list, { query: query(f.main, "project", "mine") }))
        .notes,
    ).toHaveLength(2);
  });
  it("lets the current owner curate readings without a member row and requires active contributors", async () => {
    const f = await fixture();
    const reading = await put(f.owner, f.main, "reading", "public");
    expect(reading.authorName).toBe("Organizer");
    expect(
      (await f.t.query(list, { query: query(f.main, "reading") })).notes,
    ).toHaveLength(1);
    await expect(put(f.alice, f.main, "reading")).rejects.toThrow("Owner");
    await expect(put(f.pending, f.main, "project")).rejects.toThrow("Active");
    await expect(put(f.t, f.main, "feedback")).rejects.toThrow("verified");
    await f.t.run((ctx) => ctx.db.patch(f.settings, { publishedConfig: null }));
    await expect(f.alice.query(context, { eventId: f.main })).rejects.toThrow(
      "available",
    );
    await expect(put(f.alice, f.main)).rejects.toThrow("available");
    expect((await f.owner.query(context, { eventId: f.main })).owner).toBe(
      true,
    );
  });
  it("enforces own edits, stale revisions, hidden status and private-note moderation boundaries", async () => {
    const f = await fixture();
    const note = await put(f.alice, f.main, "project", "public");
    const id = note.id as Id<"eventNotes">;
    await expect(
      f.bob.mutation(save, { note: { ...input(f.main), id, revision: 1 } }),
    ).rejects.toThrow("not found");
    await expect(
      f.bob.mutation(moderate, { id, revision: 1, hidden: true }),
    ).rejects.toThrow("Owner");
    await expect(f.owner.mutation(remove, { id, revision: 1 })).rejects.toThrow(
      "not found",
    );
    await f.owner.mutation(moderate, { id, revision: 1, hidden: true });
    expect((await f.t.query(list, { query: query(f.main) })).notes).toEqual([]);
    expect(
      (await f.owner.query(list, { query: query(f.main) })).notes[0].hidden,
    ).toBe(true);
    await expect(
      f.alice.mutation(save, { note: { ...input(f.main), id, revision: 1 } }),
    ).rejects.toThrow("changed");
    const edited = await f.alice.mutation(save, {
      note: {
        ...input(f.main, "project", "public"),
        id,
        revision: 2,
        title: "Edited hidden project",
      },
    });
    expect(edited.hidden).toBe(true);
    await expect(
      f.alice.mutation(save, { note: { ...input(f.linked), id, revision: 3 } }),
    ).rejects.toThrow("cannot move");
    await expect(
      f.alice.mutation(save, {
        note: { ...input(f.main, "feedback"), id, revision: 3 },
      }),
    ).rejects.toThrow("cannot move");
    await expect(
      f.owner.mutation(moderate, { id, revision: 2, hidden: false }),
    ).rejects.toThrow("changed");
    const privateNote = await put(f.alice, f.main);
    await expect(
      f.owner.mutation(moderate, {
        id: privateNote.id as Id<"eventNotes">,
        revision: 1,
        hidden: true,
      }),
    ).rejects.toThrow("not found");
    await f.alice.mutation(remove, { id, revision: 3 });
    expect(
      (
        await f.alice.query(list, { query: query(f.main, "project", "mine") })
      ).notes.map((n) => n.id),
    ).toEqual([privateNote.id]);
  });
  it("rechecks module and per-event tools on save, keeps history after cancellation, and allows own cleanup", async () => {
    const f = await fixture();
    const n = await put(f.alice, f.main);
    await f.t.run(async (ctx) => {
      const e = (await ctx.db.get(f.main))!;
      await ctx.db.patch(f.main, {
        payload: { ...e.payload, lifecycle: "cancelled" },
      });
    });
    expect(
      (await f.alice.query(list, { query: query(f.main, "project", "mine") }))
        .notes,
    ).toHaveLength(1);
    await f.t.run(async (ctx) => {
      const e = (await ctx.db.get(f.main))!;
      await ctx.db.patch(f.main, {
        payload: {
          ...e.payload,
          plan: { ...e.payload.plan!, tools: ["readings", "feedback"] },
        },
      });
    });
    await expect(put(f.alice, f.main)).rejects.toThrow("tool is disabled");
    await f.t.run((ctx) =>
      ctx.db.patch(f.settings, {
        publishedConfig: {
          ...f.config,
          modules: ["profiles", "events", "readings"],
        },
      }),
    );
    await expect(put(f.alice, f.main, "feedback")).rejects.toThrow(
      "module is disabled",
    );
    await expect(
      f.alice.query(list, { query: query(f.main, "project", "mine") }),
    ).rejects.toThrow("module is disabled");
    await f.alice.mutation(remove, {
      id: n.id as Id<"eventNotes">,
      revision: 1,
    });
    expect(await f.t.run((ctx) => ctx.db.query("eventNotes").take(1))).toEqual(
      [],
    );
  });
  it("checks plan templates and links atomically while preserving retired settings on unrelated edits", async () => {
    const f = await fixture();
    const saved = (await f.t.run((ctx) => ctx.db.get(f.main)))!;
    const base = { ...saved.payload, id: f.main, revision: 1 };
    await expect(
      f.owner.mutation(api.features.command, {
        command: {
          type: "event",
          event: {
            ...base,
            plan: { ...base.plan!, relatedEventIds: [f.main] },
          },
        },
      }),
    ).rejects.toThrow("itself");
    const missing = await f.t.run(async (ctx) => {
      const id = await ctx.db.insert("events", {
        payload: { ...saved.payload, title: "To delete" },
        revision: saved.revision,
        sourceEventId: null,
        sourceCalendarId: null,
        sourceSnapshot: null,
        audience: "public",
      });
      await ctx.db.delete(id);
      return id;
    });
    await expect(
      f.owner.mutation(api.features.command, {
        command: {
          type: "event",
          event: {
            ...base,
            plan: { ...base.plan!, relatedEventIds: [missing] },
          },
        },
      }),
    ).rejects.toThrow("not found");
    await f.t.run((ctx) =>
      ctx.db.patch(f.settings, {
        publishedConfig: {
          ...f.config,
          eventTemplates: [],
          modules: ["profiles", "events"],
        },
      }),
    );
    await f.owner.mutation(api.features.command, {
      command: {
        type: "event",
        event: { ...base, title: "Retired template retained" },
      },
    });
    const changed = (await f.t.run((ctx) => ctx.db.get(f.main)))!;
    expect(changed.payload.plan?.template).toBe("build-demo");
    expect(changed.payload.plan?.relatedEventIds).toHaveLength(3);
    await expect(
      f.owner.mutation(api.features.command, {
        command: {
          type: "event",
          event: {
            ...changed.payload,
            id: f.main,
            revision: 2,
            plan: { ...changed.payload.plan!, template: "paper-club" },
          },
        },
      }),
    ).rejects.toThrow("template is disabled");
    await f.owner.mutation(api.features.command, {
      command: {
        type: "event",
        event: {
          ...changed.payload,
          id: f.main,
          revision: 2,
          plan: {
            ...changed.payload.plan!,
            template: "custom",
            tools: [],
            relatedEventIds: [],
          },
        },
      },
    });
    const newEvent: Infer<typeof eventInput> = {
      ...base,
      id: null,
      revision: 0,
      plan: {
        ...emptyEventPlan(),
        template: "build-demo",
        relatedEventIds: [],
      },
    };
    await expect(
      f.owner.mutation(api.features.command, {
        command: { type: "event", event: newEvent },
      }),
    ).rejects.toThrow("template is disabled");
  });
  it("keeps reading ownership after owner handover and lets the author remove old content", async () => {
    const f = await fixture();
    const reading = await put(f.owner, f.main, "reading", "public");
    await f.t.run(async (ctx) => {
      const installation = await ctx.db
        .query("installation")
        .withIndex("by_key", (q) => q.eq("key", "community"))
        .unique();
      await ctx.db.patch(installation!._id, {
        owner: identity("bob").tokenIdentifier,
      });
    });
    await expect(
      f.bob.mutation(save, {
        note: {
          ...input(f.main, "reading", "public"),
          id: reading.id as Id<"eventNotes">,
          revision: 1,
        },
      }),
    ).rejects.toThrow("not found");
    await expect(
      f.owner.mutation(save, {
        note: {
          ...input(f.main, "reading", "public"),
          id: reading.id as Id<"eventNotes">,
          revision: 1,
        },
      }),
    ).rejects.toThrow("Owner");
    await f.bob.mutation(moderate, {
      id: reading.id as Id<"eventNotes">,
      revision: 1,
      hidden: true,
    });
    await f.owner.mutation(remove, {
      id: reading.id as Id<"eventNotes">,
      revision: 2,
    });
    expect(await f.t.run((ctx) => ctx.db.query("eventNotes").take(1))).toEqual(
      [],
    );
  });
  it("paginates one indexed audience without exposing private entries or creating attendance", async () => {
    const f = await fixture();
    await f.t.run(async (ctx) => {
      for (let n = 0; n < 51; n++)
        await ctx.db.insert("eventNotes", {
          eventId: f.main,
          author: identity("alice").tokenIdentifier,
          authorName: "Alice",
          kind: "project",
          title: `Demo ${n}`,
          body: "A shared demo",
          url: "",
          repositoryUrl: "",
          audience: "public",
          revision: 1,
          hidden: false,
        });
    });
    const first = await f.t.query(list, { query: query(f.main) });
    expect(first.notes).toHaveLength(50);
    expect(first.next).toBeTruthy();
    const next = await f.t.query(list, {
      query: { ...query(f.main), after: first.next },
    });
    expect(next.notes).toHaveLength(1);
    expect(next.next).toBeNull();
    expect(
      await f.t.run((ctx) => ctx.db.query("registrations").take(1)),
    ).toEqual([]);
    expect((await f.t.run((ctx) => ctx.db.get(f.aliceId)))?.status).toBe(
      "active",
    );
  });
});

import { convexTest } from "convex-test";
import { describe, it, expect } from "vitest";
import schema from "../convex/schema.ts";
import { api, internal } from "../convex/_generated/api";
import { defaultConfig } from "../shared/community.ts";
import {
  emptyProfile,
  emptyEvent,
  emptyQuery,
  mergeFeaturePages,
  type FeatureQuery,
} from "../shared/features.ts";
import type { Id } from "../convex/_generated/dataModel";
const functions = import.meta.glob("../convex/**/*.ts");
async function read(
  client: Pick<ReturnType<typeof convexTest>, "query">,
  q: FeatureQuery = emptyQuery,
) {
  return mergeFeaturePages(
    await Promise.all(
      (["self", "members", "profiles", "events", "registrations"] as const).map(
        (section) =>
          client.query(api.features.read, {
            query: { ...q, eventId: q.eventId as Id<"events"> | null },
            section,
          }),
      ),
    ),
  );
}
const identity = {
  subject: "owner",
  issuer: "https://clerk.example",
  tokenIdentifier: "https://clerk.example|owner",
  email: "owner@example.test",
  emailVerified: true,
};
async function fixture() {
  const t = convexTest(schema, functions),
    owner = t.withIdentity(identity);
  process.env.COMMUNITY_BOOTSTRAP_HASH = "a".repeat(64);
  await owner.mutation(internal.community.bootstrapOwner, {
    hash: "a".repeat(64),
  });
  const config = {
    ...defaultConfig("convex-clerk"),
    preset: "convex-clerk" as const,
  };
  await owner.mutation(api.community.save, {
    config,
    revision: 0,
    publish: true,
  });
  await owner.mutation(api.features.command, { command: { type: "join" } });
  const member = t.withIdentity({
    ...identity,
    subject: "member",
    tokenIdentifier: "https://clerk.example|member",
    email: "member@example.test",
  });
  return { t, owner, member, config };
}
describe("Convex member and event contract", () => {
  it("keeps profiles private, separates check-in from confirmation, and imports without duplicate credit", async () => {
    const { t, owner, member } = await fixture();
    await member.mutation(api.features.command, { command: { type: "join" } });
    const p = {
      ...emptyProfile(),
      displayName: "Member",
      bio: "Private biography",
      answers: [
        { question: "What are you working on?", value: "Private answer" },
      ],
    };
    await member.mutation(api.features.command, {
      command: { type: "profile", profile: p },
    });
    expect((await read(t)).profiles).toEqual([]);
    const created = await owner.mutation(api.features.command, {
      command: {
        type: "event",
        event: {
          ...emptyEvent(),
          id: null,
          title: "Public session",
          startsAt: "2026-12-10T10:00:00Z",
          endsAt: "2026-12-10T12:00:00Z",
          published: true,
        },
      },
    });
    const eventId = created.id as Id<"events">;
    await member.mutation(api.features.command, {
      command: { type: "register", eventId },
    });
    await member.mutation(api.features.command, {
      command: { type: "checkIn", eventId },
    });
    const mine = await read(member);
    expect(mine.registrations[0]).toMatchObject({
      checkedIn: true,
      confirmed: false,
      email: null,
    });
    await owner.mutation(api.features.command, {
      command: {
        type: "confirm",
        registrationId: mine.registrations[0].id as Id<"registrations">,
        confirmed: true,
      },
    });
    const preview = await owner.mutation(api.luma.csv, {
      eventId,
      sourceEventId: "evt-test",
      csv: "guest_id,name,email,status,checked_in\nguest-1,Member,member@example.test,approved,true",
      complete: false,
    });
    expect(
      (await read(owner, { ...emptyQuery, eventId })).registrations,
    ).toHaveLength(1);
    const receipt = await owner.mutation(api.luma.apply, { id: preview.id });
    expect(await owner.mutation(api.luma.apply, { id: preview.id })).toEqual(
      receipt,
    );
    expect(
      (
        await member.mutation(api.features.command, {
          command: { type: "claimHistory" },
        })
      ).count,
    ).toBe(1);
    await member.mutation(api.features.command, {
      command: {
        type: "profile",
        profile: {
          ...p,
          revision: 1,
          published: true,
          publicFields: ["attendance"],
        },
      },
    });
    const publicData = await read(t);
    expect(publicData.profiles[0]).toMatchObject({
      displayName: "Member",
      bio: "",
      attendance: [{ eventId, title: "Public session" }],
    });
    expect(JSON.stringify(publicData)).not.toContain("Private answer");
    expect(JSON.stringify(publicData)).not.toContain("member@example.test");
    expect(publicData.registrations).toEqual([]);
  });
  it("requires admission, rejects non-owner actions and stale imports, and enforces module switches", async () => {
    const { t, owner, member, config } = await fixture();
    await owner.mutation(api.community.save, {
      config: { ...config, membership: "approval" },
      revision: 1,
      publish: true,
    });
    await member.mutation(api.features.command, { command: { type: "join" } });
    const state = await read(member);
    expect(state.me?.status).toBe("pending");
    await expect(
      member.mutation(api.features.command, {
        command: {
          type: "profile",
          profile: {
            ...emptyProfile(),
            displayName: "Pending",
            published: true,
          },
        },
      }),
    ).rejects.toThrow("active");
    await expect(
      member.mutation(api.features.command, {
        command: { type: "invite", email: "anyone@example.test" },
      }),
    ).rejects.toThrow("Owner");
    await owner.mutation(api.features.command, {
      command: {
        type: "admit",
        memberId: state.me!.id as Id<"members">,
        status: "active",
      },
    });
    const created = await owner.mutation(api.features.command, {
      command: {
        type: "event",
        event: {
          ...emptyEvent(),
          id: null,
          title: "Test",
          startsAt: "2026-12-10T10:00:00Z",
          endsAt: "2026-12-10T12:00:00Z",
        },
      },
    });
    const eventId = created.id as Id<"events">;
    await expect(
      member.mutation(api.luma.csv, {
        eventId,
        sourceEventId: "evt-test",
        csv: "guest_id,name",
        complete: false,
      }),
    ).rejects.toThrow("Owner");
    const preview = await owner.mutation(api.luma.csv, {
      eventId,
      sourceEventId: "evt-test",
      csv: "guest_id,name",
      complete: true,
    });
    await owner.mutation(api.community.save, {
      config: { ...config, modules: ["profiles"] },
      revision: 2,
      publish: true,
    });
    await expect(
      owner.mutation(api.luma.apply, { id: preview.id }),
    ).rejects.toThrow("disabled");
    expect((await read(t)).events).toEqual([]);
  });
  it("rejects duplicate Luma source links during preview and after another preview is applied", async () => {
    const { owner } = await fixture();
    const makeEvent = async (title: string) =>
      (
        await owner.mutation(api.features.command, {
          command: {
            type: "event",
            event: {
              ...emptyEvent(),
              id: null,
              title,
              startsAt: "2026-12-10T10:00:00Z",
              endsAt: "2026-12-10T12:00:00Z",
            },
          },
        })
      ).id as Id<"events">;
    const first = await makeEvent("First"),
      second = await makeEvent("Second");
    const one = await owner.mutation(api.luma.csv, {
      eventId: first,
      sourceEventId: "evt-shared",
      csv: "guest_id,name",
      complete: false,
    });
    const two = await owner.mutation(api.luma.csv, {
      eventId: second,
      sourceEventId: "evt-shared",
      csv: "guest_id,name",
      complete: false,
    });
    await owner.mutation(api.luma.apply, { id: one.id });
    await expect(
      owner.mutation(api.luma.apply, { id: two.id }),
    ).rejects.toThrow("linked to another event");
    await expect(
      owner.mutation(api.luma.csv, {
        eventId: second,
        sourceEventId: "evt-shared",
        csv: "guest_id,name",
        complete: false,
      }),
    ).rejects.toThrow("linked to another event");
    expect(
      (await read(owner)).events
        .filter((e) => e.sourceEventId === "evt-shared")
        .map((e) => e.id),
    ).toEqual([first]);
  });
  it("refreshes the member email from the verified account when claiming imported history", async () => {
    const { t, owner, member } = await fixture();
    await member.mutation(api.features.command, { command: { type: "join" } });
    const created = await owner.mutation(api.features.command, {
      command: {
        type: "event",
        event: {
          ...emptyEvent(),
          id: null,
          title: "History",
          startsAt: "2026-12-10T10:00:00Z",
          endsAt: "2026-12-10T12:00:00Z",
        },
      },
    });
    const eventId = created.id as Id<"events">;
    const batch = await owner.mutation(api.luma.csv, {
      eventId,
      sourceEventId: "evt-history",
      csv: "guest_id,name,email\nguest-1,Member,new@example.test",
      complete: false,
    });
    await owner.mutation(api.luma.apply, { id: batch.id });
    const updated = t.withIdentity({
      ...identity,
      subject: "member",
      tokenIdentifier: "https://clerk.example|member",
      email: "new@example.test",
    });
    expect(
      await updated.mutation(api.features.command, {
        command: { type: "claimHistory" },
      }),
    ).toMatchObject({ count: 1 });
    const updatedState = await read(updated);
    expect(updatedState.registrations).toHaveLength(1);
    expect(
      (await read(owner)).members.find((m) => m.id === updatedState.me?.id)
        ?.email,
    ).toBe("new@example.test");
  });
  it("requires review when a new verified email belongs to another community member", async () => {
    const { t, owner, member } = await fixture();
    await member.mutation(api.features.command, { command: { type: "join" } });
    const other = t.withIdentity({
      ...identity,
      subject: "other",
      tokenIdentifier: "https://clerk.example|other",
      email: "other@example.test",
    });
    await other.mutation(api.features.command, { command: { type: "join" } });
    const updated = t.withIdentity({
      ...identity,
      subject: "member",
      tokenIdentifier: "https://clerk.example|member",
      email: "other@example.test",
    });
    await expect(
      updated.mutation(api.features.command, {
        command: { type: "claimHistory" },
      }),
    ).rejects.toThrow("organizer review");
    const mine = (await read(member)).me!;
    expect(
      (await read(owner)).members.find((m) => m.id === mine.id)?.email,
    ).toBe("member@example.test");
  });
  it("keeps confirmed attendance visible after 100 later unconfirmed or removed registrations", async () => {
    const { t, owner, member } = await fixture();
    await member.mutation(api.features.command, { command: { type: "join" } });
    const created = await owner.mutation(api.features.command, {
      command: {
        type: "event",
        event: {
          ...emptyEvent(),
          id: null,
          title: "Confirmed session",
          startsAt: "2026-12-10T10:00:00Z",
          endsAt: "2026-12-10T12:00:00Z",
          published: true,
        },
      },
    });
    const eventId = created.id as Id<"events">;
    await member.mutation(api.features.command, {
      command: { type: "register", eventId },
    });
    const registration = (await read(member)).registrations[0];
    await owner.mutation(api.features.command, {
      command: {
        type: "confirm",
        registrationId: registration.id as Id<"registrations">,
        confirmed: true,
      },
    });
    const memberId = (await read(member)).me!.id as Id<"members">;
    await t.run(async (ctx) => {
      for (let n = 0; n < 101; n++)
        await ctx.db.insert("registrations", {
          eventId,
          memberId,
          sourceGuestId: "guest-" + n,
          name: "Member",
          email: null,
          status: "registered",
          sourceCheckedIn: false,
          checkedIn: false,
          confirmed: n % 2 === 0,
          removed: n % 2 === 0,
          confirmedBy: null,
        });
    });
    await member.mutation(api.features.command, {
      command: {
        type: "profile",
        profile: {
          ...emptyProfile(),
          displayName: "Member",
          published: true,
          publicFields: ["attendance"],
        },
      },
    });
    expect((await read(t)).profiles[0].attendance).toEqual([
      { eventId, title: "Confirmed session" },
    ]);
  });
});

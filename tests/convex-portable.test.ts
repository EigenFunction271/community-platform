import { convexTest } from "convex-test";
import { makeFunctionReference } from "convex/server";
import { describe, expect, it } from "vitest";
import schema from "../convex/schema.ts";
import { defaultConfig } from "../shared/community.ts";
import { emptyProfile } from "../shared/features.ts";
import type {
  ProfileImportReceipt,
  ProfileImportRequest,
} from "../shared/portable.ts";

const functions = import.meta.glob("../convex/**/*.ts");
const importProfile = makeFunctionReference<
  "mutation",
  { request: ProfileImportRequest },
  ProfileImportReceipt
>("portable:importProfile");
const ownImports = makeFunctionReference<
  "query",
  Record<string, never>,
  ProfileImportReceipt[]
>("portable:ownImports");
const identity = {
  subject: "alice",
  issuer: "https://clerk.example",
  tokenIdentifier: "https://clerk.example|alice",
  email: "alice@example.test",
  emailVerified: true,
};
const bobIdentity = {
  ...identity,
  subject: "bob",
  tokenIdentifier: "https://clerk.example|bob",
  email: "bob@example.test",
};
const request = (): ProfileImportRequest => ({
  requestId: "a0000000-0000-4000-8000-000000000001",
  revision: 1,
  snapshot: {
    format: "community-member-profile",
    version: 1,
    snapshotId: "b0000000-0000-4000-8000-000000000001",
    exportedAt: "2026-12-05T00:00:00Z",
    source: { type: "aisea", name: "AISEA", url: "https://aisea.example.test" },
    profile: {
      displayName: "Imported Alice",
      bio: "Imported private biography",
      answers: [
        { question: "Current focus", value: "Imported private answer" },
      ],
    },
  },
});
async function fixture(status: "active" | "pending" | "declined" = "active") {
  const t = convexTest(schema, functions),
    alice = t.withIdentity(identity),
    bob = t.withIdentity(bobIdentity);
  const config = {
    ...defaultConfig("convex-clerk"),
    preset: "convex-clerk" as const,
    modules: ["profiles", "events", "profile-exchange"] as (
      | "profiles"
      | "events"
      | "profile-exchange"
    )[],
  };
  const ids = await t.run(async (ctx) => {
    const settingsId = await ctx.db.insert("settings", {
      key: "community",
      config,
      revision: 1,
      publishedConfig: config,
      publishedRevision: 1,
    });
    const aliceId = await ctx.db.insert("members", {
      account: identity.tokenIdentifier,
      email: identity.email,
      displayName: "Local Alice",
      status,
    });
    const bobId = await ctx.db.insert("members", {
      account: bobIdentity.tokenIdentifier,
      email: bobIdentity.email,
      displayName: "Bob",
      status: "active",
    });
    const aliceProfile = await ctx.db.insert("profiles", {
      memberId: aliceId,
      payload: {
        ...emptyProfile(),
        displayName: "Local Alice",
        website: "https://local.example.test",
        answers: [{ question: "Local question", value: "Keep local answer" }],
        published: status === "active",
        publicFields: status === "active" ? ["bio"] : [],
        revision: 1,
      },
      published: status === "active",
    });
    const bobProfile = await ctx.db.insert("profiles", {
      memberId: bobId,
      payload: { ...emptyProfile(), displayName: "Bob", revision: 1 },
      published: false,
    });
    return { settingsId, aliceId, bobId, aliceProfile, bobProfile };
  });
  return { t, alice, bob, config, ...ids };
}

describe("Convex portable profile import", () => {
  it("imports selected data only into the caller's private draft and stores metadata-only receipts", async () => {
    const f = await fixture();
    const result = await f.alice.mutation(importProfile, {
      request: request(),
    });
    expect(result).toMatchObject({
      requestId: request().requestId,
      snapshotId: request().snapshot.snapshotId,
      profileRevision: 2,
      fields: ["displayName", "bio", "answers"],
      answerQuestions: ["Current focus"],
    });
    const data = await f.t.run(async (ctx) => ({
      alice: await ctx.db.get(f.aliceProfile),
      bob: await ctx.db.get(f.bobProfile),
      member: await ctx.db.get(f.aliceId),
      registrations: await ctx.db.query("registrations").take(1),
      imports: await ctx.db.query("profileImports").take(2),
      audits: await ctx.db.query("auditEvents").take(2),
    }));
    expect(data.alice?.payload).toMatchObject({
      displayName: "Imported Alice",
      bio: "Imported private biography",
      website: "https://local.example.test",
      published: false,
      publicFields: [],
      revision: 2,
      answers: [
        { question: "Local question", value: "Keep local answer" },
        { question: "Current focus", value: "Imported private answer" },
      ],
    });
    expect(data.alice?.published).toBe(false);
    expect(data.bob?.payload.displayName).toBe("Bob");
    expect(data.member).toMatchObject({
      account: identity.tokenIdentifier,
      email: identity.email,
      status: "active",
      displayName: "Imported Alice",
    });
    expect(data.registrations).toEqual([]);
    expect(data.imports).toHaveLength(1);
    expect(data.audits).toHaveLength(1);
    expect(JSON.stringify(data.imports)).not.toContain(
      "Imported private biography",
    );
    expect(JSON.stringify(data.imports)).not.toContain(
      "Imported private answer",
    );
    expect(await f.bob.query(ownImports, {})).toEqual([]);
    expect(await f.alice.query(ownImports, {})).toEqual([result]);
  });
  it("returns the same receipt on retry without reapplying stale data", async () => {
    const f = await fixture();
    const r = request();
    const result = await f.alice.mutation(importProfile, { request: r });
    expect(await f.alice.mutation(importProfile, { request: r })).toEqual(
      result,
    );
    const data = await f.t.run(async (ctx) => ({
      profile: await ctx.db.get(f.aliceProfile),
      imports: await ctx.db.query("profileImports").take(3),
      audits: await ctx.db.query("auditEvents").take(3),
    }));
    expect(data.profile?.payload.revision).toBe(2);
    expect(data.imports).toHaveLength(1);
    expect(data.audits).toHaveLength(1);
  });
  it("allows pending members to prepare drafts without granting admission or source authority", async () => {
    const f = await fixture("pending");
    await f.alice.mutation(importProfile, { request: request() });
    expect(await f.t.run((ctx) => ctx.db.get(f.aliceId))).toMatchObject({
      status: "pending",
    });
    expect(await f.t.run((ctx) => ctx.db.get(f.aliceProfile))).toMatchObject({
      published: false,
      payload: { publicFields: [], published: false },
    });
    await expect(
      f.alice.mutation(importProfile, {
        request: {
          ...request(),
          requestId: "a0000000-0000-4000-8000-000000000002",
          revision: 2,
          snapshot: {
            ...request().snapshot,
            profile: {
              displayName: "Forged",
              attendance: [{ confirmed: true }],
            } as unknown as ProfileImportRequest["snapshot"]["profile"],
          },
        },
      }),
    ).rejects.toThrow();
  });
  it("rejects anonymous, unverified, nonmember, declined, and cross-member request arguments", async () => {
    const f = await fixture();
    await expect(
      f.t.mutation(importProfile, { request: request() }),
    ).rejects.toThrow("verified");
    await expect(f.t.query(ownImports, {})).rejects.toThrow("verified");
    await expect(
      f.t
        .withIdentity({ ...identity, emailVerified: false })
        .mutation(importProfile, { request: request() }),
    ).rejects.toThrow("verified");
    await expect(
      f.t
        .withIdentity({
          ...identity,
          tokenIdentifier: "https://clerk.example|new",
        })
        .mutation(importProfile, { request: request() }),
    ).rejects.toThrow("Join");
    await expect(
      f.alice.mutation(importProfile, {
        request: request(),
        memberId: f.bobId,
      } as unknown as { request: ProfileImportRequest }),
    ).rejects.toThrow();
    await f.t.run((ctx) => ctx.db.patch(f.aliceId, { status: "declined" }));
    await expect(
      f.alice.mutation(importProfile, { request: request() }),
    ).rejects.toThrow("Join");
    await expect(f.alice.query(ownImports, {})).rejects.toThrow("Join");
  });
  it("uses published module settings and refuses unpublished or disabled exchange", async () => {
    const f = await fixture();
    await f.t.run((ctx) =>
      ctx.db.patch(f.settingsId, {
        config: { ...f.config, modules: ["profiles"] },
        publishedConfig: { ...f.config, modules: ["profiles"] },
      }),
    );
    await expect(
      f.alice.mutation(importProfile, { request: request() }),
    ).rejects.toThrow("disabled");
    await expect(f.alice.query(ownImports, {})).rejects.toThrow("disabled");
    await f.t.run((ctx) => ctx.db.patch(f.settingsId, { config: f.config }));
    await expect(
      f.alice.mutation(importProfile, { request: request() }),
    ).rejects.toThrow("disabled");
    await f.t.run((ctx) =>
      ctx.db.patch(f.settingsId, { publishedConfig: null }),
    );
    await expect(
      f.alice.mutation(importProfile, { request: request() }),
    ).rejects.toThrow("not open");
  });
  it("rejects stale revisions and unsafe values without partial writes", async () => {
    const f = await fixture();
    await expect(
      f.alice.mutation(importProfile, {
        request: { ...request(), revision: 0 },
      }),
    ).rejects.toThrow("changed");
    await expect(
      f.alice.mutation(importProfile, {
        request: {
          ...request(),
          snapshot: {
            ...request().snapshot,
            profile: { website: "javascript:alert(1)" },
          },
        },
      }),
    ).rejects.toThrow();
    const data = await f.t.run(async (ctx) => ({
      profile: await ctx.db.get(f.aliceProfile),
      imports: await ctx.db.query("profileImports").take(1),
    }));
    expect(data.profile?.payload.displayName).toBe("Local Alice");
    expect(data.profile?.published).toBe(true);
    expect(data.imports).toEqual([]);
  });
});

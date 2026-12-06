import { convexTest } from "convex-test";
import { beforeEach, describe, expect, it } from "vitest";
import schema from "../convex/schema.ts";
import { api, internal } from "../convex/_generated/api";
import { defaultConfig } from "../shared/community.ts";
const functions = import.meta.glob("../convex/**/*.ts");
const identity = {
  subject: "owner",
  issuer: "https://clerk.example",
  tokenIdentifier: "https://clerk.example|owner",
  email: "owner@example.test",
  emailVerified: true,
};
describe("Convex settings and owner boundary", () => {
  beforeEach(() => {
    process.env.COMMUNITY_BOOTSTRAP_HASH = "a".repeat(64);
  });
  it("requires verified identity and the secret hash, and consumes owner setup", async () => {
    const t = convexTest(schema, functions);
    await expect(
      t.mutation(internal.community.bootstrapOwner, { hash: "a".repeat(64) }),
    ).rejects.toThrow("verified");
    const owner = t.withIdentity(identity);
    await expect(
      owner.mutation(internal.community.bootstrapOwner, {
        hash: "b".repeat(64),
      }),
    ).rejects.toThrow("secret");
    await owner.mutation(internal.community.bootstrapOwner, {
      hash: "a".repeat(64),
    });
    await expect(
      owner.mutation(internal.community.bootstrapOwner, {
        hash: "a".repeat(64),
      }),
    ).rejects.toThrow("complete");
    expect(await owner.query(api.community.access, {})).toEqual({
      owner: true,
      signedIn: true,
      initialized: true,
    });
    expect(
      (
        await t
          .withIdentity({ ...identity, emailVerified: false })
          .query(api.community.access, {})
      ).owner,
    ).toBe(false);
  });
  it("protects drafts, rejects non-owner and stale edits, and keeps the published copy", async () => {
    const t = convexTest(schema, functions);
    const owner = t.withIdentity(identity);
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
      publish: false,
    });
    expect(await t.query(api.community.load, {})).toBeNull();
    await expect(
      t
        .withIdentity({ ...identity, tokenIdentifier: "other" })
        .mutation(api.community.save, { config, revision: 1, publish: true }),
    ).rejects.toThrow("Owner");
    await owner.mutation(api.community.save, {
      config,
      revision: 1,
      publish: true,
    });
    await expect(
      owner.mutation(api.community.save, {
        config,
        revision: 1,
        publish: false,
      }),
    ).rejects.toThrow("changed");
    await owner.mutation(api.community.save, {
      config: {
        ...config,
        name: "Private next draft",
        appearance: "after-hours",
      },
      revision: 2,
      publish: false,
    });
    expect((await t.query(api.community.load, {}))?.config.name).toBe(
      config.name,
    );
    expect((await owner.query(api.community.load, {}))?.config.name).toBe(
      "Private next draft",
    );
    expect((await owner.query(api.community.load, {}))?.config.appearance).toBe(
      "after-hours",
    );
    expect((await t.query(api.community.load, {}))?.config.appearance).toBe(
      "highlands",
    );
    await expect(
      owner.mutation(api.community.save, {
        config: { ...config, modules: ["projects"] },
        revision: 3,
        publish: false,
      }),
    ).rejects.toThrow("needs");
  });
});

import { query, mutation, internalMutation } from "./_generated/server";
import { v } from "convex/values";
import { validateConfig } from "../shared/community.ts";
import { configValidator, siteValidator } from "./validators.ts";
import type { QueryCtx, MutationCtx } from "./_generated/server";

async function actor(ctx: QueryCtx | MutationCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity || identity.emailVerified !== true)
    throw new Error("Sign in with a verified email address.");
  return identity.tokenIdentifier;
}
export const access = query({
  args: {},
  returns: v.object({
    signedIn: v.boolean(),
    owner: v.boolean(),
    initialized: v.boolean(),
  }),
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    const installation = await ctx.db
      .query("installation")
      .withIndex("by_key", (q) => q.eq("key", "community"))
      .unique();
    return {
      signedIn: identity !== null,
      owner:
        identity?.emailVerified === true &&
        installation?.owner === identity?.tokenIdentifier,
      initialized: installation !== null,
    };
  },
});
export const load = query({
  args: {},
  returns: v.union(siteValidator, v.null()),
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    const installation = await ctx.db
      .query("installation")
      .withIndex("by_key", (q) => q.eq("key", "community"))
      .unique();
    const settings = await ctx.db
      .query("settings")
      .withIndex("by_key", (q) => q.eq("key", "community"))
      .unique();
    if (!settings) return null;
    const owner =
      identity?.emailVerified === true &&
      installation?.owner === identity?.tokenIdentifier;
    const config = owner ? settings.config : settings.publishedConfig;
    return config
      ? {
          config,
          revision: owner ? settings.revision : settings.publishedRevision,
          published: settings.publishedConfig !== null,
        }
      : null;
  },
});
export const bootstrapOwner = internalMutation({
  args: { hash: v.string() },
  returns: v.null(),
  handler: async (ctx, { hash }) => {
    const owner = await actor(ctx);
    if (
      !process.env.COMMUNITY_BOOTSTRAP_HASH ||
      hash !== process.env.COMMUNITY_BOOTSTRAP_HASH
    )
      throw new Error("Invalid installation secret.");
    const existing = await ctx.db
      .query("installation")
      .withIndex("by_key", (q) => q.eq("key", "community"))
      .unique();
    if (existing) throw new Error("Owner setup is already complete.");
    await ctx.db.insert("installation", { key: "community", owner });
    return null;
  },
});
export const save = mutation({
  args: { config: configValidator, revision: v.number(), publish: v.boolean() },
  returns: siteValidator,
  handler: async (ctx, args) => {
    const owner = await actor(ctx);
    const installation = await ctx.db
      .query("installation")
      .withIndex("by_key", (q) => q.eq("key", "community"))
      .unique();
    if (!installation || installation.owner !== owner)
      throw new Error("Owner access is required.");
    const config = validateConfig(
      args.config,
      "convex-clerk",
    ) as typeof args.config;
    const existing = await ctx.db
      .query("settings")
      .withIndex("by_key", (q) => q.eq("key", "community"))
      .unique();
    if (
      !Number.isSafeInteger(args.revision) ||
      args.revision !== (existing?.revision ?? 0)
    )
      throw new Error("Settings changed. Reload before saving.");
    const revision = args.revision + 1;
    const fields = {
      config,
      revision,
      publishedConfig: args.publish
        ? config
        : (existing?.publishedConfig ?? null),
      publishedRevision: args.publish
        ? revision
        : (existing?.publishedRevision ?? 0),
    };
    if (existing) await ctx.db.patch(existing._id, fields);
    else await ctx.db.insert("settings", { key: "community", ...fields });
    return { config, revision, published: fields.publishedConfig !== null };
  },
});

import type { QueryCtx, MutationCtx } from "./_generated/server";
import { requireModule } from "../shared/community.ts";
import { email } from "../shared/luma.ts";
export async function featureContext(
  ctx: QueryCtx | MutationCtx,
  required = false,
) {
  const identity = await ctx.auth.getUserIdentity();
  const verified =
    identity?.emailVerified === true && typeof identity.email === "string";
  if (required && !verified)
    throw new Error("Sign in with a verified email address.");
  const actor = verified ? identity!.tokenIdentifier : null;
  const installation = await ctx.db
    .query("installation")
    .withIndex("by_key", (q) => q.eq("key", "community"))
    .unique();
  const settings = await ctx.db
    .query("settings")
    .withIndex("by_key", (q) => q.eq("key", "community"))
    .unique();
  const me = actor
    ? await ctx.db
        .query("members")
        .withIndex("by_account", (q) => q.eq("account", actor))
        .unique()
    : null;
  return {
    actor,
    owner: !!actor && installation?.owner === actor,
    email: verified ? email(identity!.email) : null,
    settings,
    config: settings?.publishedConfig ?? settings?.config,
    me,
  };
}
export function ownerRequired(c: Awaited<ReturnType<typeof featureContext>>) {
  if (!c.owner) throw new Error("Owner access is required.");
}
export function eventRequired(c: Awaited<ReturnType<typeof featureContext>>) {
  if (!c.config) throw new Error("Configure the community first.");
  requireModule(c.config, "events");
}

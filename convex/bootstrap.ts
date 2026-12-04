"use node";
import { createHash } from "node:crypto";
import { action } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";

export const owner = action({
  args: { secret: v.string() },
  returns: v.null(),
  handler: async (ctx, { secret }): Promise<null> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity || identity.emailVerified !== true)
      throw new Error("Sign in with a verified email address.");
    if (!/^[a-f0-9]{64}$/.test(secret))
      throw new Error("Invalid installation secret.");
    return await ctx.runMutation(internal.community.bootstrapOwner, {
      hash: createHash("sha256").update(secret).digest("hex"),
    });
  },
});

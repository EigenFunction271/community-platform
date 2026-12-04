"use node";
import { action } from "./_generated/server";
import { internal } from "./_generated/api";
import { v, type Infer } from "convex/values";
import { preview, snapshot } from "./featureValidators.ts";
import { fetchLumaSnapshot } from "../shared/luma.ts";
export const previewEvent = action({
  args: {
    eventId: v.union(v.id("events"), v.null()),
    sourceEventId: v.string(),
  },
  returns: preview,
  handler: async (ctx, args): Promise<Infer<typeof preview>> => {
    await ctx.runQuery(internal.luma.permission, {});
    const result = await fetchLumaSnapshot(
      args.sourceEventId,
      process.env.LUMA_API_KEY ?? "",
      process.env.LUMA_CALENDAR_ID ?? "",
    );
    return await ctx.runMutation(internal.luma.stageApi, {
      eventId: args.eventId,
      snapshot: result as Infer<typeof snapshot>,
    });
  },
});

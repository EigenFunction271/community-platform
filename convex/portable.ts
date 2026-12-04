import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { featureContext } from "./featureAccess.ts";
import { requireModule } from "../shared/community.ts";
import {
  mergeSnapshot,
  portableUuid,
  validateSnapshot,
} from "../shared/portable.ts";
import {
  profileImportReceipt,
  profileImportRequest,
} from "./portableValidators.ts";

function exchangeMember(c: Awaited<ReturnType<typeof featureContext>>) {
  if (!c.me || c.me.status === "declined")
    throw new Error("Join the community before importing a profile.");
  const config = c.settings?.publishedConfig;
  if (!config) throw new Error("The community is not open yet.");
  requireModule(config, "profiles");
  requireModule(config, "profile-exchange");
  return c.me;
}

export const importProfile = mutation({
  args: { request: profileImportRequest },
  returns: profileImportReceipt,
  handler: async (ctx, { request }) => {
    const c = await featureContext(ctx, true);
    const me = exchangeMember(c);
    const requestId = portableUuid(request.requestId);
    const snapshot = validateSnapshot(request.snapshot);
    const previous = await ctx.db
      .query("profileImports")
      .withIndex("by_memberId_and_requestId", (q) =>
        q.eq("memberId", me._id).eq("requestId", requestId),
      )
      .unique();
    if (previous) return previous.receipt;
    const existing = await ctx.db
      .query("profiles")
      .withIndex("by_memberId", (q) => q.eq("memberId", me._id))
      .unique();
    const merged = mergeSnapshot(
      existing?.payload ?? null,
      snapshot,
      request.revision,
    );
    const payload = { ...merged, revision: merged.revision + 1 };
    const profile = { memberId: me._id, payload, published: false };
    if (existing) await ctx.db.patch(existing._id, profile);
    else await ctx.db.insert("profiles", profile);
    await ctx.db.patch(me._id, { displayName: payload.displayName });
    const receipt = {
      requestId,
      snapshotId: snapshot.snapshotId,
      profileRevision: payload.revision,
      source: snapshot.source,
      exportedAt: snapshot.exportedAt,
      fields: Object.keys(snapshot.profile),
      answerQuestions:
        snapshot.profile.answers?.map((answer) => answer.question) ?? [],
      importedAt: new Date(Date.now()).toISOString(),
    };
    await ctx.db.insert("profileImports", {
      memberId: me._id,
      requestId,
      receipt,
    });
    await ctx.db.insert("auditEvents", {
      actor: c.actor!,
      action: "profile_snapshot_imported",
      objectId: requestId,
    });
    return receipt;
  },
});

export const ownImports = query({
  args: {},
  returns: v.array(profileImportReceipt),
  handler: async (ctx) => {
    const c = await featureContext(ctx, true);
    const me = exchangeMember(c);
    const imports = await ctx.db
      .query("profileImports")
      .withIndex("by_memberId", (q) => q.eq("memberId", me._id))
      .order("desc")
      .take(20);
    return imports.map((entry) => entry.receipt);
  },
});

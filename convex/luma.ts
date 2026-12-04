import { mutation, internalMutation, internalQuery } from "./_generated/server";
import { v, type Infer } from "convex/values";
import {
  preview,
  receipt,
  snapshot as snapshotValidator,
} from "./featureValidators.ts";
import {
  featureContext,
  ownerRequired,
  eventRequired,
} from "./featureAccess.ts";
import { csvSnapshot, sourceEventId, validateGuests } from "../shared/luma.ts";
import { validateEvent } from "../shared/features.ts";
import type { MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";

async function stage(
  ctx: MutationCtx,
  eventId: Id<"events"> | null,
  s: Infer<typeof snapshotValidator>,
) {
  const c = await featureContext(ctx, true);
  ownerRequired(c);
  eventRequired(c);
  sourceEventId(s.sourceEventId);
  s = { ...s, guests: validateGuests(s.guests) };
  const linked = await ctx.db
    .query("events")
    .withIndex("by_sourceEventId", (i) =>
      i.eq("sourceEventId", s.sourceEventId),
    )
    .unique();
  const event = eventId ? await ctx.db.get(eventId) : linked;
  if (eventId && !event) throw new Error("Event not found.");
  if (linked && linked._id !== event?._id)
    throw new Error("The Luma source is linked to another event.");
  if (!event && (s.origin !== "api" || !s.event))
    throw new Error("Select an existing event for CSV import.");
  if (s.event) validateEvent(s.event);
  if (event?.sourceEventId && event.sourceEventId !== s.sourceEventId)
    throw new Error("The event is linked to another Luma source.");
  const expiresAt = Date.now() + 15 * 60 * 1000;
  const id = await ctx.db.insert("lumaBatches", {
    actor: c.actor!,
    eventId: event?._id ?? null,
    sourceEventId: s.sourceEventId,
    eventRevision: event?.revision ?? 0,
    settingsRevision: c.settings!.revision,
    snapshot: s,
    expiresAt,
    receipt: null,
  });
  return {
    id,
    eventId: event?._id ?? null,
    sourceEventId: s.sourceEventId,
    count: s.guests.length,
    guests: s.guests,
    complete: s.complete,
    expiresAt,
    applied: false,
  };
}
export const csv = mutation({
  args: {
    eventId: v.id("events"),
    sourceEventId: v.string(),
    csv: v.string(),
    complete: v.boolean(),
  },
  returns: preview,
  handler: async (ctx, args) =>
    stage(
      ctx,
      args.eventId,
      csvSnapshot(args.csv, args.sourceEventId, args.complete) as Infer<
        typeof snapshotValidator
      >,
    ),
});
export const permission = internalQuery({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const c = await featureContext(ctx, true);
    ownerRequired(c);
    eventRequired(c);
    return null;
  },
});
export const stageApi = internalMutation({
  args: {
    eventId: v.union(v.id("events"), v.null()),
    snapshot: snapshotValidator,
  },
  returns: preview,
  handler: async (ctx, args) => stage(ctx, args.eventId, args.snapshot),
});
export const apply = mutation({
  args: { id: v.id("lumaBatches") },
  returns: receipt,
  handler: async (ctx, { id }) => {
    const c = await featureContext(ctx, true);
    ownerRequired(c);
    const b = await ctx.db.get(id);
    if (!b || b.actor !== c.actor) throw new Error("Import preview not found.");
    if (b.receipt) return b.receipt;
    eventRequired(c);
    if (
      Date.now() > b.expiresAt ||
      c.settings!.revision !== b.settingsRevision ||
      !b.snapshot
    )
      throw new Error("Preview expired or settings changed. Preview again.");
    const s = b.snapshot;
    let eventId = b.eventId;
    const linked = await ctx.db
      .query("events")
      .withIndex("by_sourceEventId", (i) =>
        i.eq("sourceEventId", s.sourceEventId),
      )
      .unique();
    if (linked && linked._id !== eventId)
      throw new Error(
        "The Luma source is linked to another event. Preview again.",
      );
    if (eventId) {
      const e = await ctx.db.get(eventId);
      if (!e || e.revision !== b.eventRevision)
        throw new Error("Event changed. Preview again.");
      await ctx.db.patch(eventId, {
        sourceEventId: s.sourceEventId,
        sourceCalendarId: s.calendarId ?? e.sourceCalendarId,
        sourceSnapshot: s.origin === "api" ? s.event : e.sourceSnapshot,
        revision: e.revision + 1,
      });
    } else {
      if (!s.event) throw new Error("No imported event.");
      eventId = await ctx.db.insert("events", {
        payload: { ...s.event, published: false },
        revision: 1,
        sourceEventId: s.sourceEventId,
        sourceCalendarId: s.calendarId,
        sourceSnapshot: s.event,
        audience: "draft",
      });
    }
    const existing = await ctx.db
      .query("registrations")
      .withIndex("by_eventId", (i) => i.eq("eventId", eventId!))
      .take(1001);
    if (existing.length > 1000)
      throw new Error(
        "This event exceeds the current 1,000-registration reconciliation limit.",
      );
    const incoming = new Set(s.guests.map((g) => g.sourceGuestId));
    for (const guest of s.guests) {
      const old = await ctx.db
        .query("registrations")
        .withIndex("by_eventId_and_sourceGuestId", (i) =>
          i.eq("eventId", eventId!).eq("sourceGuestId", guest.sourceGuestId),
        )
        .unique();
      const fields = {
        eventId,
        sourceGuestId: guest.sourceGuestId,
        name: guest.name,
        email: guest.email,
        status: guest.status,
        sourceCheckedIn: guest.sourceCheckedIn,
        removed: false,
      };
      if (old)
        await ctx.db.patch(old._id, {
          ...fields,
          ...(old.email === guest.email
            ? {}
            : {
                memberId: null,
                checkedIn: false,
                confirmed: false,
                confirmedBy: null,
              }),
        });
      else
        await ctx.db.insert("registrations", {
          ...fields,
          memberId: null,
          checkedIn: false,
          confirmed: false,
          confirmedBy: null,
        });
    }
    if (s.complete)
      for (const r of existing)
        if (r.sourceGuestId && !incoming.has(r.sourceGuestId))
          await ctx.db.patch(r._id, { removed: true });
    const result = { id, count: s.guests.length, eventId };
    await ctx.db.patch(id, { receipt: result, snapshot: null });
    await ctx.db.insert("auditEvents", {
      actor: c.actor!,
      action: "luma_import_applied",
      objectId: id,
    });
    return result;
  },
});

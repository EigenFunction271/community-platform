import {
  query,
  mutation,
  type QueryCtx,
  type MutationCtx,
} from "./_generated/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import {
  featureContext,
  eventRequired,
  ownerRequired,
} from "./featureAccess.ts";
import { requireModule } from "../shared/community.ts";
import {
  noteModules,
  validateEventNote,
  type NoteKind,
} from "../shared/event-space.ts";
import { revision } from "../shared/features.ts";
import {
  eventSpace,
  notePage,
  noteInput,
  noteQuery,
  noteResult,
} from "./eventSpaceValidators.ts";

type Context = Awaited<ReturnType<typeof featureContext>>;
export function projectEvent(c: Context, e: Doc<"events">) {
  const payload = e.payload;
  return {
    ...payload,
    id: e._id,
    revision: e.revision,
    sourceEventId: e.sourceEventId,
    ...(payload.plan && !c.owner
      ? {
          plan: {
            ...payload.plan,
            relatedEventIds: [],
            tools: payload.plan.tools.filter((tool) =>
              c.config?.modules.includes(tool),
            ),
          },
        }
      : {}),
  };
}
function canRead(c: Context, e: Doc<"events">) {
  return (
    c.owner ||
    !!(
      c.settings?.publishedConfig &&
      e.payload.published &&
      (e.payload.visibility === "public" || c.me?.status === "active")
    )
  );
}
async function readable(
  ctx: QueryCtx | MutationCtx,
  c: Context,
  eventId: Id<"events">,
) {
  eventRequired(c);
  const e = await ctx.db.get(eventId);
  if (!e || !canRead(c, e)) throw new Error("Event is not available.");
  return e;
}
function enabled(c: Context, e: Doc<"events">, kind: NoteKind) {
  const module = noteModules[kind];
  requireModule(c.config!, module);
  if (!e.payload.plan?.tools.includes(module))
    throw new Error("This event tool is disabled.");
}
function canWrite(c: Context, kind: NoteKind) {
  if (kind === "reading") {
    ownerRequired(c);
    return;
  }
  if (!c.owner && c.me?.status !== "active")
    throw new Error("Active membership is required.");
}
async function ownerAccount(ctx: QueryCtx | MutationCtx) {
  return (
    (
      await ctx.db
        .query("installation")
        .withIndex("by_key", (q) => q.eq("key", "community"))
        .unique()
    )?.owner ?? null
  );
}
async function authorActive(
  ctx: QueryCtx,
  n: Doc<"eventNotes">,
  owner: string | null,
) {
  if (n.author === owner) return true;
  const m = await ctx.db
    .query("members")
    .withIndex("by_account", (q) => q.eq("account", n.author))
    .unique();
  return m?.status === "active";
}
function projection(c: Context, n: Doc<"eventNotes">) {
  return {
    id: n._id,
    eventId: n.eventId,
    kind: n.kind,
    title: n.title,
    body: n.body,
    url: n.url,
    repositoryUrl: n.repositoryUrl,
    audience: n.audience,
    revision: n.revision,
    authorName: n.authorName,
    own: n.author === c.actor,
    hidden: n.hidden,
  };
}

export const context = query({
  args: { eventId: v.id("events") },
  returns: eventSpace,
  handler: async (ctx, { eventId }) => {
    const c = await featureContext(ctx),
      e = await readable(ctx, c, eventId);
    const related = [];
    if (c.config?.modules.includes("sessions"))
      for (const id of e.payload.plan?.relatedEventIds ?? []) {
        const linked = await ctx.db.get(id);
        if (linked && canRead(c, linked)) related.push(projectEvent(c, linked));
      }
    return {
      event: projectEvent(c, e),
      related,
      owner: c.owner,
      canContribute: c.owner || c.me?.status === "active",
    };
  },
});
export const list = query({
  args: { query: noteQuery },
  returns: notePage,
  handler: async (ctx, { query: q }) => {
    const c = await featureContext(ctx),
      e = await readable(ctx, c, q.eventId);
    enabled(c, e, q.kind);
    if (
      (q.audience === "mine" ||
        q.audience === "private" ||
        q.audience === "organizers") &&
      !c.actor
    )
      return { notes: [], next: null };
    if (q.audience === "members" && !c.owner && c.me?.status !== "active")
      return { notes: [], next: null };
    const mine = q.audience === "mine" || q.audience === "private";
    const page = mine
      ? await ctx.db
          .query("eventNotes")
          .withIndex("by_eventId_and_kind_and_author", (i) =>
            i
              .eq("eventId", q.eventId)
              .eq("kind", q.kind)
              .eq("author", c.actor!),
          )
          .paginate({ cursor: q.after, numItems: 50 })
      : await ctx.db
          .query("eventNotes")
          .withIndex("by_eventId_and_kind_and_audience", (i) =>
            i
              .eq("eventId", q.eventId)
              .eq("kind", q.kind)
              .eq(
                "audience",
                q.audience as "public" | "members" | "organizers",
              ),
          )
          .paginate({ cursor: q.after, numItems: 50 });
    const owner = await ownerAccount(ctx),
      notes = [];
    for (const n of page.page) {
      const own = n.author === c.actor;
      if (q.audience === "private" && n.audience !== "private") continue;
      if (n.audience === "private" && !own) continue;
      if (own) {
        notes.push(projection(c, n));
        continue;
      }
      if (n.audience === "organizers" && !c.owner) continue;
      if (n.audience === "members" && !c.owner && c.me?.status !== "active")
        continue;
      if (n.hidden && !c.owner) continue;
      if (!c.owner && !(await authorActive(ctx, n, owner))) continue;
      notes.push(projection(c, n));
    }
    return { notes, next: page.isDone ? null : page.continueCursor };
  },
});
export const save = mutation({
  args: { note: noteInput },
  returns: noteResult,
  handler: async (ctx, { note: input }) => {
    const c = await featureContext(ctx, true),
      note = validateEventNote(input) as typeof input,
      e = await readable(ctx, c, note.eventId);
    enabled(c, e, note.kind);
    canWrite(c, note.kind);
    let id = note.id;
    let hidden = false;
    if (id) {
      const old = await ctx.db.get(id);
      if (!old || old.author !== c.actor)
        throw new Error("Your event entry was not found.");
      if (old.eventId !== note.eventId || old.kind !== note.kind)
        throw new Error("An entry cannot move to another event or tool.");
      if (old.revision !== note.revision)
        throw new Error("Entry changed. Reload before saving.");
      hidden = old.hidden;
      await ctx.db.patch(id, {
        title: note.title,
        body: note.body,
        url: note.url,
        repositoryUrl: note.repositoryUrl,
        audience: note.audience,
        revision: note.revision + 1,
      });
    } else {
      if (note.revision !== 0) throw new Error("Invalid new entry revision.");
      id = await ctx.db.insert("eventNotes", {
        eventId: note.eventId,
        author: c.actor!,
        authorName: c.me?.displayName ?? "Organizer",
        kind: note.kind,
        title: note.title,
        body: note.body,
        url: note.url,
        repositoryUrl: note.repositoryUrl,
        audience: note.audience,
        revision: 1,
        hidden,
      });
    }
    await ctx.db.insert("auditEvents", {
      actor: c.actor!,
      action: "event_entry_saved",
      objectId: id,
    });
    return projection(c, (await ctx.db.get(id))!);
  },
});
export const moderate = mutation({
  args: { id: v.id("eventNotes"), revision: v.number(), hidden: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const c = await featureContext(ctx, true);
    ownerRequired(c);
    const n = await ctx.db.get(args.id);
    if (!n || !["members", "public"].includes(n.audience))
      throw new Error("Shared event entry not found.");
    const e = await readable(ctx, c, n.eventId);
    enabled(c, e, n.kind);
    if (n.revision !== revision(args.revision))
      throw new Error("Entry changed. Reload before moderating.");
    await ctx.db.patch(n._id, {
      hidden: args.hidden,
      revision: n.revision + 1,
    });
    await ctx.db.insert("auditEvents", {
      actor: c.actor!,
      action: "event_entry_moderated",
      objectId: n._id,
    });
    return null;
  },
});
export const remove = mutation({
  args: { id: v.id("eventNotes"), revision: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const c = await featureContext(ctx, true),
      n = await ctx.db.get(args.id);
    if (!n || n.author !== c.actor)
      throw new Error("Your event entry was not found.");
    if (n.revision !== revision(args.revision))
      throw new Error("Entry changed. Reload before removing.");
    await ctx.db.delete(n._id);
    await ctx.db.insert("auditEvents", {
      actor: c.actor!,
      action: "event_entry_removed",
      objectId: n._id,
    });
    return null;
  },
});

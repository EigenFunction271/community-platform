import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { commandInput, featureState, queryInput } from "./featureValidators.ts";
import {
  featureContext,
  ownerRequired,
  eventRequired,
} from "./featureAccess.ts";
import { requireModule } from "../shared/community.ts";
import {
  validateProfile,
  validateEvent,
  emptyFeatures,
} from "../shared/features.ts";
import { email } from "../shared/luma.ts";
import type { Id } from "./_generated/dataModel";
import { projectEvent } from "./eventSpace.ts";
import { checkEventPlanAccess } from "../shared/event-templates.ts";

export const read = query({
  args: {
    query: queryInput,
    section: v.optional(
      v.union(
        v.literal("self"),
        v.literal("members"),
        v.literal("profiles"),
        v.literal("events"),
        v.literal("registrations"),
      ),
    ),
  },
  returns: featureState,
  handler: async (ctx, { query: q, section = "self" }) => {
    const c = await featureContext(ctx);
    const out = emptyFeatures();
    if (c.me) {
      out.me = {
        id: c.me._id,
        displayName: c.me.displayName,
        status: c.me.status,
      };
      const p = await ctx.db
        .query("profiles")
        .withIndex("by_memberId", (i) => i.eq("memberId", c.me!._id))
        .unique();
      if (p) out.profile = { ...p.payload, id: c.me._id };
    }
    if (c.owner && section === "members") {
      const page = await ctx.db
        .query("members")
        .paginate({ cursor: q.memberAfter, numItems: 50 });
      out.members = page.page.map((m) => ({
        id: m._id,
        email: m.email,
        displayName: m.displayName,
        status: m.status,
      }));
      out.memberNext = page.isDone ? null : page.continueCursor;
    }
    if (
      section === "profiles" &&
      c.settings?.publishedConfig &&
      c.config?.modules.includes("profiles")
    ) {
      const page = await ctx.db
        .query("profiles")
        .withIndex("by_published", (i) => i.eq("published", true))
        .paginate({ cursor: q.profileAfter, numItems: 50 });
      for (const p of page.page) {
        const m = await ctx.db.get(p.memberId);
        if (m?.status !== "active") continue;
        const attendance: { eventId: string; title: string }[] = [];
        // shortcut: inspect the latest 100 confirmed, nonremoved registrations; paginate when full history is needed.
        if (
          p.payload.publicFields.includes("attendance") &&
          c.config.modules.includes("events")
        ) {
          const regs = await ctx.db
            .query("registrations")
            .withIndex("by_memberId_and_confirmed_and_removed", (i) =>
              i
                .eq("memberId", m._id)
                .eq("confirmed", true)
                .eq("removed", false),
            )
            .order("desc")
            .take(100);
          for (const r of regs) {
            if (attendance.some((a) => a.eventId === r.eventId)) continue;
            const e = await ctx.db.get(r.eventId);
            if (e?.payload.published && e.payload.visibility === "public")
              attendance.push({ eventId: e._id, title: e.payload.title });
          }
        }
        out.profiles.push({
          id: m._id,
          displayName: p.payload.displayName,
          bio: p.payload.publicFields.includes("bio") ? p.payload.bio : "",
          website: p.payload.publicFields.includes("links")
            ? p.payload.website
            : "",
          github: p.payload.publicFields.includes("links")
            ? p.payload.github
            : "",
          attendance,
        });
      }
      out.profileNext = page.isDone ? null : page.continueCursor;
    }
    if (c.config?.modules.includes("events")) {
      // Owner pages include drafts. Members see both published audiences without reading draft content.
      const audience = c.owner
        ? null
        : c.me?.status === "active"
          ? "members"
          : "public";
      if (section === "events" && (c.owner || c.settings?.publishedConfig)) {
        if (audience === "members") {
          const page = await ctx.db
            .query("events")
            .paginate({ cursor: q.eventAfter, numItems: 50 });
          out.events = page.page
            .filter((e) => e.audience !== "draft")
            .map((e) => projectEvent(c, e));
          out.eventNext = page.isDone ? null : page.continueCursor;
        } else if (audience === "public") {
          const page = await ctx.db
            .query("events")
            .withIndex("by_audience", (i) => i.eq("audience", "public"))
            .paginate({ cursor: q.eventAfter, numItems: 50 });
          out.events = page.page.map((e) => projectEvent(c, e));
          out.eventNext = page.isDone ? null : page.continueCursor;
        } else {
          const page = await ctx.db
            .query("events")
            .paginate({ cursor: q.eventAfter, numItems: 50 });
          out.events = page.page.map((e) => projectEvent(c, e));
          out.eventNext = page.isDone ? null : page.continueCursor;
        }
      }
      if (section === "registrations" && c.owner && q.eventId) {
        const page = await ctx.db
          .query("registrations")
          .withIndex("by_eventId", (i) => i.eq("eventId", q.eventId!))
          .paginate({ cursor: q.registrationAfter, numItems: 50 });
        out.registrations = page.page.map((r) => ({
          id: r._id,
          eventId: r.eventId,
          memberId: r.memberId,
          name: r.name,
          email: r.email,
          status: r.status,
          source: r.sourceGuestId ? "luma" : "native",
          sourceCheckedIn: r.sourceCheckedIn,
          checkedIn: r.checkedIn,
          confirmed: r.confirmed,
          removed: r.removed,
        }));
        out.registrationNext = page.isDone ? null : page.continueCursor;
      } else if (
        section === "registrations" &&
        !c.owner &&
        c.me?.status === "active"
      ) {
        const page = await ctx.db
          .query("registrations")
          .withIndex(
            q.eventId ? "by_eventId_and_memberId" : "by_memberId",
            (i) =>
              q.eventId
                ? i.eq("eventId", q.eventId).eq("memberId", c.me!._id)
                : i.eq("memberId", c.me!._id),
          )
          .paginate({ cursor: q.registrationAfter, numItems: 50 });
        out.registrations = page.page.map((r) => ({
          id: r._id,
          eventId: r.eventId,
          memberId: r.memberId,
          name: r.name,
          email: null,
          status: r.status,
          source: r.sourceGuestId ? "luma" : "native",
          sourceCheckedIn: r.sourceCheckedIn,
          checkedIn: r.checkedIn,
          confirmed: r.confirmed,
          removed: r.removed,
        }));
        out.registrationNext = page.isDone ? null : page.continueCursor;
      }
    }
    return out as typeof featureState.type;
  },
});

export const command = mutation({
  args: { command: commandInput },
  returns: v.object({ id: v.union(v.string(), v.null()), count: v.number() }),
  handler: async (ctx, { command: cmd }) => {
    const c = await featureContext(ctx, true);
    let id: string | null = null;
    let count = 0;
    if (cmd.type === "join") {
      if (!c.owner && !c.settings?.publishedConfig)
        throw new Error("The community is not open yet.");
      const invite = await ctx.db
        .query("memberInvites")
        .withIndex("by_email", (i) => i.eq("email", c.email!))
        .unique();
      if (!c.me) {
        if (!c.owner && c.config?.membership === "invite" && !invite)
          throw new Error("An invitation is required.");
        id = await ctx.db.insert("members", {
          account: c.actor!,
          email: c.email!,
          displayName: "New member",
          status:
            c.owner || c.config?.membership !== "approval"
              ? "active"
              : "pending",
        });
      } else id = c.me._id;
      if (invite) await ctx.db.delete(invite._id);
    } else if (cmd.type === "invite") {
      ownerRequired(c);
      const address = email(cmd.email);
      if (!address) throw new Error("Provide an invitation email.");
      const old = await ctx.db
        .query("memberInvites")
        .withIndex("by_email", (i) => i.eq("email", address))
        .unique();
      if (!old)
        await ctx.db.insert("memberInvites", {
          email: address,
          createdBy: c.actor!,
        });
    } else if (cmd.type === "admit") {
      ownerRequired(c);
      const m = await ctx.db.get(cmd.memberId);
      if (!m || m.account === c.actor)
        throw new Error("Member not found or owner status cannot be changed.");
      await ctx.db.patch(m._id, { status: cmd.status });
      id = m._id;
    } else if (cmd.type === "profile") {
      if (!c.config) throw new Error("Configure the community first.");
      requireModule(c.config, "profiles");
      if (!c.me || c.me.status === "declined")
        throw new Error("Join the community first.");
      const p = validateProfile(cmd.profile);
      if (p.published && c.me.status !== "active")
        throw new Error("Only active members can publish a profile.");
      const old = await ctx.db
        .query("profiles")
        .withIndex("by_memberId", (i) => i.eq("memberId", c.me!._id))
        .unique();
      if (p.revision !== (old?.payload.revision ?? 0))
        throw new Error("Profile changed. Reload before saving.");
      const fields = {
        memberId: c.me._id,
        payload: { ...p, revision: p.revision + 1 },
        published: p.published,
      };
      if (old) await ctx.db.patch(old._id, fields);
      else await ctx.db.insert("profiles", fields);
      await ctx.db.patch(c.me._id, { displayName: p.displayName });
      id = c.me._id;
    } else if (cmd.type === "event") {
      ownerRequired(c);
      eventRequired(c);
      const e = validateEvent(cmd.event) as typeof cmd.event;
      const audience = e.published ? e.visibility : "draft";
      const previous = e.id ? await ctx.db.get(e.id) : null;
      if (e.id && (!previous || previous.revision !== e.revision))
        throw new Error("Event changed. Reload before saving.");
      checkEventPlanAccess(
        e.plan,
        previous?.payload.plan,
        c.config!.modules,
        c.config!.eventTemplates,
      );
      for (const linkedId of e.plan?.relatedEventIds ?? [])
        if (!(await ctx.db.get(linkedId)))
          throw new Error("Linked event not found.");
      if (!e.id) {
        if (e.revision !== 0) throw new Error("Invalid new event revision.");
        id = await ctx.db.insert("events", {
          payload: { ...e, revision: 1 },
          revision: 1,
          sourceEventId: null,
          sourceCalendarId: null,
          sourceSnapshot: null,
          audience,
        });
      } else {
        await ctx.db.patch(e.id, {
          payload: { ...e, revision: e.revision + 1 },
          revision: e.revision + 1,
          audience,
        });
        id = e.id;
      }
    } else if (cmd.type === "register" || cmd.type === "checkIn") {
      eventRequired(c);
      if (c.me?.status !== "active")
        throw new Error("Active membership is required.");
      const e = await ctx.db.get(cmd.eventId);
      if (!e?.payload.published || e.payload.lifecycle !== "scheduled")
        throw new Error("This event is not open.");
      if (e.sourceEventId)
        throw new Error(
          "Register on the original Luma event. Claim imported history separately.",
        );
      const rows = await ctx.db
        .query("registrations")
        .withIndex("by_eventId_and_memberId", (i) =>
          i.eq("eventId", e._id).eq("memberId", c.me!._id),
        )
        .take(2);
      const old = rows.find((r) => r.sourceGuestId === null);
      if (cmd.type === "checkIn") {
        if (!old) throw new Error("Register before checking in.");
        await ctx.db.patch(old._id, { checkedIn: true });
        id = old._id;
      } else if (old) id = old._id;
      else
        id = await ctx.db.insert("registrations", {
          eventId: e._id,
          memberId: c.me._id,
          sourceGuestId: null,
          name: c.me.displayName,
          email: null,
          status: "registered",
          sourceCheckedIn: false,
          checkedIn: false,
          confirmed: false,
          removed: false,
          confirmedBy: null,
        });
    } else if (cmd.type === "confirm") {
      ownerRequired(c);
      eventRequired(c);
      const r = await ctx.db.get(cmd.registrationId);
      if (!r || r.removed) throw new Error("Registration not found.");
      await ctx.db.patch(r._id, {
        confirmed: cmd.confirmed,
        confirmedBy: c.actor,
      });
      id = r._id;
    } else if (cmd.type === "claimHistory") {
      eventRequired(c);
      if (c.me?.status !== "active")
        throw new Error("Active membership is required.");
      const people = await ctx.db
        .query("members")
        .withIndex("by_email", (i) => i.eq("email", c.email!))
        .take(2);
      if (people.some((person) => person._id !== c.me!._id))
        throw new Error("This identity needs organizer review.");
      if (c.me.email !== c.email)
        await ctx.db.patch(c.me._id, { email: c.email! });
      const rows = await ctx.db
        .query("registrations")
        .withIndex("by_email_and_memberId", (i) =>
          i.eq("email", c.email).eq("memberId", null),
        )
        .take(200);
      for (const r of rows)
        if (!r.memberId && r.sourceGuestId) {
          await ctx.db.patch(r._id, { memberId: c.me._id });
          count++;
        }
    }
    await ctx.db.insert("auditEvents", {
      actor: c.actor!,
      action: cmd.type,
      objectId: id,
    });
    return { id, count };
  },
});

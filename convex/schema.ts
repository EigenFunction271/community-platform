import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { noteInput } from "./eventSpaceValidators.ts";
import { configValidator } from "./validators.ts";
import { profileImportReceipt } from "./portableValidators.ts";
import {
  eventInput,
  profileInput,
  snapshot,
  receipt,
} from "./featureValidators.ts";

export default defineSchema({
  eventNotes: defineTable({
    eventId: v.id("events"),
    author: v.string(),
    authorName: v.string(),
    kind: noteInput.fields.kind,
    title: v.string(),
    body: v.string(),
    url: v.string(),
    repositoryUrl: v.string(),
    audience: noteInput.fields.audience,
    revision: v.number(),
    hidden: v.boolean(),
  })
    .index("by_eventId_and_kind_and_audience", ["eventId", "kind", "audience"])
    .index("by_eventId_and_kind_and_author", ["eventId", "kind", "author"]),
  profileImports: defineTable({
    memberId: v.id("members"),
    requestId: v.string(),
    receipt: profileImportReceipt,
  })
    .index("by_memberId_and_requestId", ["memberId", "requestId"])
    .index("by_memberId", ["memberId"]),
  members: defineTable({
    account: v.string(),
    email: v.string(),
    displayName: v.string(),
    status: v.union(
      v.literal("active"),
      v.literal("pending"),
      v.literal("declined"),
    ),
  })
    .index("by_account", ["account"])
    .index("by_email", ["email"])
    .index("by_status", ["status"]),
  memberInvites: defineTable({
    email: v.string(),
    createdBy: v.string(),
  }).index("by_email", ["email"]),
  profiles: defineTable({
    memberId: v.id("members"),
    payload: profileInput,
    published: v.boolean(),
  })
    .index("by_memberId", ["memberId"])
    .index("by_published", ["published"]),
  events: defineTable({
    payload: eventInput,
    revision: v.number(),
    sourceEventId: v.union(v.string(), v.null()),
    sourceCalendarId: v.union(v.string(), v.null()),
    sourceSnapshot: v.union(eventInput, v.null()),
    audience: v.union(
      v.literal("public"),
      v.literal("members"),
      v.literal("draft"),
    ),
  })
    .index("by_sourceEventId", ["sourceEventId"])
    .index("by_audience", ["audience"]),
  registrations: defineTable({
    eventId: v.id("events"),
    memberId: v.union(v.id("members"), v.null()),
    sourceGuestId: v.union(v.string(), v.null()),
    name: v.string(),
    email: v.union(v.string(), v.null()),
    status: v.string(),
    sourceCheckedIn: v.boolean(),
    checkedIn: v.boolean(),
    confirmed: v.boolean(),
    removed: v.boolean(),
    confirmedBy: v.union(v.string(), v.null()),
  })
    .index("by_eventId", ["eventId"])
    .index("by_memberId", ["memberId"])
    .index("by_memberId_and_confirmed_and_removed", [
      "memberId",
      "confirmed",
      "removed",
    ])
    .index("by_eventId_and_memberId", ["eventId", "memberId"])
    .index("by_eventId_and_sourceGuestId", ["eventId", "sourceGuestId"])
    .index("by_email", ["email"])
    .index("by_email_and_memberId", ["email", "memberId"]),
  lumaBatches: defineTable({
    actor: v.string(),
    eventId: v.union(v.id("events"), v.null()),
    sourceEventId: v.string(),
    eventRevision: v.number(),
    settingsRevision: v.number(),
    snapshot: v.union(snapshot, v.null()),
    expiresAt: v.number(),
    receipt: v.union(receipt, v.null()),
  }).index("by_actor", ["actor"]),
  auditEvents: defineTable({
    actor: v.string(),
    action: v.string(),
    objectId: v.union(v.string(), v.null()),
  }),
  installation: defineTable({
    key: v.literal("community"),
    owner: v.string(),
  }).index("by_key", ["key"]),
  settings: defineTable({
    key: v.literal("community"),
    config: configValidator,
    revision: v.number(),
    publishedConfig: v.union(configValidator, v.null()),
    publishedRevision: v.number(),
  }).index("by_key", ["key"]),
});

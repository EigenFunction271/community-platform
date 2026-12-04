import { v } from "convex/values";

export const portableSource = v.object({
  type: v.union(
    v.literal("community-platform"),
    v.literal("aisea"),
    v.literal("malaysian-ai"),
  ),
  name: v.string(),
  url: v.optional(v.string()),
});
export const profileSnapshot = v.object({
  format: v.literal("community-member-profile"),
  version: v.literal(1),
  snapshotId: v.string(),
  exportedAt: v.string(),
  source: portableSource,
  profile: v.object({
    displayName: v.optional(v.string()),
    bio: v.optional(v.string()),
    website: v.optional(v.string()),
    github: v.optional(v.string()),
    answers: v.optional(
      v.array(v.object({ question: v.string(), value: v.string() })),
    ),
  }),
});
export const profileImportRequest = v.object({
  requestId: v.string(),
  snapshot: profileSnapshot,
  revision: v.number(),
});
export const profileImportReceipt = v.object({
  requestId: v.string(),
  snapshotId: v.string(),
  profileRevision: v.number(),
  source: portableSource,
  exportedAt: v.string(),
  fields: v.array(v.string()),
  answerQuestions: v.array(v.string()),
  importedAt: v.string(),
});

import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { configValidator } from "./validators.ts";

export default defineSchema({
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

import { v } from "convex/values";
export const configValidator = v.object({
  version: v.literal(1),
  appearance: v.optional(
    v.union(
      v.literal("highlands"),
      v.literal("volcanic-coast"),
      v.literal("rainforest"),
      v.literal("studio"),
      v.literal("after-hours"),
      v.literal("field-notes"),
    ),
  ),
  eventTemplates: v.optional(
    v.array(
      v.union(
        v.literal("build-demo"),
        v.literal("paper-club"),
        v.literal("creative-jam"),
        v.literal("workshop"),
        v.literal("hackathon"),
        v.literal("social"),
      ),
    ),
  ),
  preset: v.literal("convex-clerk"),
  template: v.union(
    v.literal("meetup-show-and-tell"),
    v.literal("build-group"),
  ),
  name: v.string(),
  description: v.string(),
  language: v.string(),
  timezone: v.string(),
  accent: v.string(),
  membership: v.union(
    v.literal("open"),
    v.literal("approval"),
    v.literal("invite"),
  ),
  profileQuestions: v.array(v.string()),
  modules: v.array(
    v.union(
      v.literal("profiles"),
      v.literal("events"),
      v.literal("projects"),
      v.literal("email"),
      v.literal("profile-exchange"),
      v.literal("sessions"),
      v.literal("readings"),
      v.literal("feedback"),
    ),
  ),
});
export const siteValidator = v.object({
  config: configValidator,
  revision: v.number(),
  published: v.boolean(),
});

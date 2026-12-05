import { v } from "convex/values";
import { eventInput } from "./featureValidators.ts";

export const noteKind = v.union(
  v.literal("project"),
  v.literal("reading"),
  v.literal("feedback"),
);
export const noteAudience = v.union(
  v.literal("private"),
  v.literal("organizers"),
  v.literal("members"),
  v.literal("public"),
);
export const noteInput = v.object({
  id: v.union(v.id("eventNotes"), v.null()),
  eventId: v.id("events"),
  kind: noteKind,
  title: v.string(),
  body: v.string(),
  url: v.string(),
  repositoryUrl: v.string(),
  audience: noteAudience,
  revision: v.number(),
});
export const noteResult = v.object({
  ...noteInput.fields,
  id: v.id("eventNotes"),
  authorName: v.string(),
  own: v.boolean(),
  hidden: v.boolean(),
});
export const noteQuery = v.object({
  eventId: v.id("events"),
  kind: noteKind,
  audience: v.union(noteAudience, v.literal("mine")),
  after: v.union(v.string(), v.null()),
});
export const notePage = v.object({
  notes: v.array(noteResult),
  next: v.union(v.string(), v.null()),
});
export const eventRecord = v.object({
  ...eventInput.fields,
  id: v.id("events"),
  sourceEventId: v.union(v.string(), v.null()),
});
export const eventSpace = v.object({
  event: eventRecord,
  related: v.array(eventRecord),
  owner: v.boolean(),
  canContribute: v.boolean(),
});

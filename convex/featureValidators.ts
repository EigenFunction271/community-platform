import { v } from "convex/values";
export const member = v.object({
  id: v.id("members"),
  displayName: v.string(),
  status: v.union(
    v.literal("active"),
    v.literal("pending"),
    v.literal("declined"),
  ),
});
export const profileInput = v.object({
  displayName: v.string(),
  bio: v.string(),
  website: v.string(),
  github: v.string(),
  answers: v.array(v.object({ question: v.string(), value: v.string() })),
  publicFields: v.array(
    v.union(v.literal("bio"), v.literal("links"), v.literal("attendance")),
  ),
  published: v.boolean(),
  revision: v.number(),
});
export const profile = v.object({
  id: v.id("members"),
  ...profileInput.fields,
});
export const eventPlan = v.object({
  template: v.union(
    v.literal("custom"),
    v.literal("build-demo"),
    v.literal("paper-club"),
    v.literal("creative-jam"),
    v.literal("workshop"),
    v.literal("hackathon"),
    v.literal("social"),
  ),
  topic: v.string(),
  audience: v.string(),
  prerequisites: v.string(),
  participation: v.string(),
  host: v.string(),
  cohosts: v.array(v.string()),
  tools: v.array(
    v.union(
      v.literal("projects"),
      v.literal("readings"),
      v.literal("feedback"),
    ),
  ),
  relatedEventIds: v.array(v.id("events")),
});
export const eventInput = v.object({
  plan: v.optional(eventPlan),
  id: v.union(v.id("events"), v.null()),
  title: v.string(),
  description: v.string(),
  startsAt: v.string(),
  endsAt: v.string(),
  timezone: v.string(),
  location: v.string(),
  registrationUrl: v.string(),
  visibility: v.union(v.literal("public"), v.literal("members")),
  lifecycle: v.union(v.literal("scheduled"), v.literal("cancelled")),
  published: v.boolean(),
  revision: v.number(),
});
export const guest = v.object({
  sourceGuestId: v.string(),
  name: v.string(),
  email: v.union(v.string(), v.null()),
  status: v.string(),
  sourceCheckedIn: v.boolean(),
});
export const snapshot = v.object({
  sourceEventId: v.string(),
  calendarId: v.union(v.string(), v.null()),
  event: v.union(eventInput, v.null()),
  guests: v.array(guest),
  complete: v.boolean(),
  origin: v.union(v.literal("csv"), v.literal("api")),
});
export const receipt = v.object({
  id: v.id("lumaBatches"),
  count: v.number(),
  eventId: v.id("events"),
});
export const preview = v.object({
  id: v.id("lumaBatches"),
  eventId: v.union(v.id("events"), v.null()),
  sourceEventId: v.string(),
  count: v.number(),
  guests: v.array(guest),
  complete: v.boolean(),
  expiresAt: v.number(),
  applied: v.boolean(),
});
export const queryInput = v.object({
  memberAfter: v.union(v.string(), v.null()),
  profileAfter: v.union(v.string(), v.null()),
  eventAfter: v.union(v.string(), v.null()),
  registrationAfter: v.union(v.string(), v.null()),
  eventId: v.union(v.id("events"), v.null()),
});
export const featureState = v.object({
  me: v.union(member, v.null()),
  profile: v.union(profile, v.null()),
  members: v.array(v.object({ ...member.fields, email: v.string() })),
  profiles: v.array(
    v.object({
      id: v.id("members"),
      displayName: v.string(),
      bio: v.string(),
      website: v.string(),
      github: v.string(),
      attendance: v.array(
        v.object({ eventId: v.id("events"), title: v.string() }),
      ),
    }),
  ),
  events: v.array(
    v.object({
      ...eventInput.fields,
      id: v.id("events"),
      sourceEventId: v.union(v.string(), v.null()),
    }),
  ),
  registrations: v.array(
    v.object({
      id: v.id("registrations"),
      eventId: v.id("events"),
      memberId: v.union(v.id("members"), v.null()),
      name: v.string(),
      email: v.union(v.string(), v.null()),
      status: v.string(),
      source: v.union(v.literal("native"), v.literal("luma")),
      sourceCheckedIn: v.boolean(),
      checkedIn: v.boolean(),
      confirmed: v.boolean(),
      removed: v.boolean(),
    }),
  ),
  memberNext: v.union(v.string(), v.null()),
  profileNext: v.union(v.string(), v.null()),
  eventNext: v.union(v.string(), v.null()),
  registrationNext: v.union(v.string(), v.null()),
});
export const commandInput = v.union(
  v.object({ type: v.literal("join") }),
  v.object({
    type: v.literal("admit"),
    memberId: v.id("members"),
    status: v.union(v.literal("active"), v.literal("declined")),
  }),
  v.object({ type: v.literal("invite"), email: v.string() }),
  v.object({ type: v.literal("profile"), profile: profileInput }),
  v.object({ type: v.literal("event"), event: eventInput }),
  v.object({ type: v.literal("register"), eventId: v.id("events") }),
  v.object({ type: v.literal("checkIn"), eventId: v.id("events") }),
  v.object({
    type: v.literal("confirm"),
    registrationId: v.id("registrations"),
    confirmed: v.boolean(),
  }),
  v.object({ type: v.literal("claimHistory") }),
);

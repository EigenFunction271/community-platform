import { validateEventPlan, type EventPlan } from "./event-templates.ts";
export type Member = {
  id: string;
  displayName: string;
  status: "active" | "pending" | "declined";
};
export type MemberSummary = Member & { email: string };
export type ProfileInput = {
  displayName: string;
  bio: string;
  website: string;
  github: string;
  answers: { question: string; value: string }[];
  publicFields: ("bio" | "links" | "attendance")[];
  published: boolean;
  revision: number;
};
export type Profile = ProfileInput & { id: string };
export type PublicProfile = {
  id: string;
  displayName: string;
  bio: string;
  website: string;
  github: string;
  attendance: { eventId: string; title: string }[];
};
export type EventInput = {
  plan?: EventPlan;
  id: string | null;
  title: string;
  description: string;
  startsAt: string;
  endsAt: string;
  timezone: string;
  location: string;
  registrationUrl: string;
  visibility: "public" | "members";
  lifecycle: "scheduled" | "cancelled";
  published: boolean;
  revision: number;
};
export type EventRecord = EventInput & {
  id: string;
  sourceEventId: string | null;
};
export type Registration = {
  id: string;
  eventId: string;
  memberId: string | null;
  name: string;
  email: string | null;
  status: string;
  source: "native" | "luma";
  sourceCheckedIn: boolean;
  checkedIn: boolean;
  confirmed: boolean;
  removed: boolean;
};
export type FeatureQuery = {
  memberAfter: string | null;
  profileAfter: string | null;
  eventAfter: string | null;
  registrationAfter: string | null;
  eventId: string | null;
};
export type FeatureState = {
  me: Member | null;
  profile: Profile | null;
  members: MemberSummary[];
  profiles: PublicProfile[];
  events: EventRecord[];
  registrations: Registration[];
  memberNext: string | null;
  profileNext: string | null;
  eventNext: string | null;
  registrationNext: string | null;
};
export const emptyQuery: FeatureQuery = {
  memberAfter: null,
  profileAfter: null,
  eventAfter: null,
  registrationAfter: null,
  eventId: null,
};
export const emptyFeatures = (): FeatureState => ({
  me: null,
  profile: null,
  members: [],
  profiles: [],
  events: [],
  registrations: [],
  memberNext: null,
  profileNext: null,
  eventNext: null,
  registrationNext: null,
});
export function mergeFeaturePages(pages: FeatureState[]): FeatureState {
  const out = emptyFeatures();
  for (const p of pages) {
    out.me ??= p.me;
    out.profile ??= p.profile;
    out.members.push(...p.members);
    out.profiles.push(...p.profiles);
    out.events.push(...p.events);
    out.registrations.push(...p.registrations);
    out.memberNext ??= p.memberNext;
    out.profileNext ??= p.profileNext;
    out.eventNext ??= p.eventNext;
    out.registrationNext ??= p.registrationNext;
  }
  return out;
}
export function emptyProfile(): ProfileInput {
  return {
    displayName: "",
    bio: "",
    website: "",
    github: "",
    answers: [],
    publicFields: [],
    published: false,
    revision: 0,
  };
}
export function emptyEvent(): Omit<EventInput, "plan"> {
  return {
    id: null,
    title: "",
    description: "",
    startsAt: "",
    endsAt: "",
    timezone: "Asia/Kuala_Lumpur",
    location: "",
    registrationUrl: "",
    visibility: "public",
    lifecycle: "scheduled",
    published: false,
    revision: 0,
  };
}
export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Expected an object.");
  return value as Record<string, unknown>;
}
export function text(value: unknown, max: number, required = false): string {
  if (
    typeof value !== "string" ||
    value.length > max ||
    (required && !value.trim())
  )
    throw new Error("A text field is missing or too long.");
  return value.trim();
}
export function validLink(value: unknown): string {
  const link = text(value, 500);
  if (!link) return "";
  const u = new URL(link);
  if (u.protocol !== "https:" || u.username || u.password)
    throw new Error("Links must use HTTPS without credentials.");
  return link;
}
export function revision(value: unknown): number {
  if (!Number.isSafeInteger(value) || (value as number) < 0)
    throw new Error("Invalid revision.");
  return value as number;
}
export function validateProfile(value: unknown): ProfileInput {
  const p = record(value);
  if (
    Object.keys(p).some(
      (k) =>
        ![
          "displayName",
          "bio",
          "website",
          "github",
          "answers",
          "publicFields",
          "published",
          "revision",
        ].includes(k),
    )
  )
    throw new Error("Unknown profile field.");
  if (!Array.isArray(p.answers) || p.answers.length > 12)
    throw new Error("Use up to 12 answers.");
  if (
    new Set(p.answers.map((a) => record(a).question)).size !== p.answers.length
  )
    throw new Error("Duplicate profile question.");
  if (
    !Array.isArray(p.publicFields) ||
    p.publicFields.length > 3 ||
    new Set(p.publicFields).size !== p.publicFields.length ||
    p.publicFields.some((f) => !["bio", "links", "attendance"].includes(f))
  )
    throw new Error("Invalid public profile fields.");
  if (typeof p.published !== "boolean")
    throw new Error("Choose profile visibility.");
  return {
    displayName: text(p.displayName, 80, true),
    bio: text(p.bio, 2000),
    website: validLink(p.website),
    github: validLink(p.github),
    answers: p.answers.map((a) => {
      const entry = record(a);
      return {
        question: text(entry.question, 160, true),
        value: text(entry.value, 1000),
      };
    }),
    publicFields: [...p.publicFields],
    published: p.published,
    revision: revision(p.revision),
  } as ProfileInput;
}
export function validateEvent(value: unknown): EventInput {
  const e = record(value);
  if (
    Object.keys(e).some(
      (k) =>
        ![
          "id",
          "title",
          "description",
          "startsAt",
          "endsAt",
          "timezone",
          "location",
          "registrationUrl",
          "visibility",
          "lifecycle",
          "published",
          "revision",
          "plan",
        ].includes(k),
    )
  )
    throw new Error("Unknown event field.");
  if (e.id !== null && (typeof e.id !== "string" || !e.id || e.id.length > 100))
    throw new Error("Invalid event identifier.");
  const start = Date.parse(text(e.startsAt, 40, true)),
    end = Date.parse(text(e.endsAt, 40, true));
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start)
    throw new Error("Provide valid event dates. End must follow start.");
  const timezone = text(e.timezone, 80, true);
  try {
    new Intl.DateTimeFormat("en", { timeZone: timezone });
  } catch {
    throw new Error("Invalid event time zone.");
  }
  if (
    !["public", "members"].includes(e.visibility as string) ||
    !["scheduled", "cancelled"].includes(e.lifecycle as string) ||
    typeof e.published !== "boolean"
  )
    throw new Error("Invalid event visibility or status.");
  const plan = e.plan !== undefined ? validateEventPlan(e.plan) : undefined;
  if (e.id !== null && plan?.relatedEventIds.includes(e.id))
    throw new Error("An event cannot link to itself.");
  return {
    ...(plan ? { plan } : {}),
    id: e.id,
    title: text(e.title, 160, true),
    description: text(e.description, 4000),
    startsAt: new Date(start).toISOString(),
    endsAt: new Date(end).toISOString(),
    timezone,
    location: text(e.location, 500),
    registrationUrl: validLink(e.registrationUrl),
    visibility: e.visibility,
    lifecycle: e.lifecycle,
    published: e.published,
    revision: revision(e.revision),
  } as EventInput;
}

export type LumaGuest = {
  sourceGuestId: string;
  name: string;
  email: string | null;
  status: string;
  sourceCheckedIn: boolean;
};
export type LumaSnapshot = {
  sourceEventId: string;
  calendarId: string | null;
  event: EventInput | null;
  guests: LumaGuest[];
  complete: boolean;
  origin: "csv" | "api";
};
export type ImportPreview = {
  id: string;
  eventId: string | null;
  sourceEventId: string;
  count: number;
  guests: LumaGuest[];
  complete: boolean;
  expiresAt: number;
  applied: boolean;
};
export type ImportReceipt = { id: string; count: number; eventId: string };
export type FeatureCommand =
  | { type: "join" }
  | { type: "admit"; memberId: string; status: "active" | "declined" }
  | { type: "invite"; email: string }
  | { type: "profile"; profile: ProfileInput }
  | { type: "event"; event: EventInput }
  | { type: "register" | "checkIn"; eventId: string }
  | { type: "confirm"; registrationId: string; confirmed: boolean }
  | { type: "claimHistory" };
export type FeatureResult = { id: string | null; count: number };

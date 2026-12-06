import { record, revision, text, validLink } from "@openforum/core";
import { validateEventPlan, type EventPlan } from "./event-templates.ts";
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

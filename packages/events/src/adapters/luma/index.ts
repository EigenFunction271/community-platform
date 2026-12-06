import { record, text } from "@openforum/core";
import { validateEvent, type EventInput } from "../../events.ts";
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
export const MAX_LUMA_GUESTS = 200;
export const MAX_CSV_BYTES = 300_000;
const statuses = [
  "approved",
  "session",
  "pending_approval",
  "invited",
  "declined",
  "waitlist",
  "cancelled",
];
export function sourceEventId(value: unknown) {
  const id = text(value, 100, true);
  if (!/^evt-[A-Za-z0-9_-]+$/.test(id))
    throw new Error("Use the stable Luma event ID, starting with evt-.");
  return id;
}
export function email(value: unknown): string | null {
  if (value === null || value === "") return null;
  const s = text(value, 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s))
    throw new Error("Invalid guest email.");
  return s;
}
export function validateGuests(value: unknown): LumaGuest[] {
  if (!Array.isArray(value) || value.length > MAX_LUMA_GUESTS)
    throw new Error(`Import up to ${MAX_LUMA_GUESTS} guests per event.`);
  const seen = new Set<string>();
  return value.map((v) => {
    const g = record(v),
      id = text(g.sourceGuestId, 150, true);
    if (seen.has(id)) throw new Error("Duplicate source guest ID.");
    seen.add(id);
    if (
      !statuses.includes(g.status as string) ||
      typeof g.sourceCheckedIn !== "boolean"
    )
      throw new Error("Invalid Luma registration state.");
    return {
      sourceGuestId: id,
      name: text(g.name, 160, true),
      email: email(g.email),
      status: g.status as string,
      sourceCheckedIn: g.sourceCheckedIn,
    };
  });
}
export function parseCsv(csv: string): string[][] {
  if (new TextEncoder().encode(csv).length > MAX_CSV_BYTES)
    throw new Error("CSV exceeds 300 KB.");
  const rows: string[][] = [];
  let row: string[] = [],
    cell = "",
    quoted = false,
    closed = false;
  for (let i = 0; i < csv.length; i++) {
    const c = csv[i];
    if (quoted) {
      if (c === '"') {
        if (csv[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else cell += c;
      continue;
    }
    if (c === '"') {
      if (cell || closed) throw new Error("Invalid CSV quoting.");
      quoted = true;
    } else if (c === "," || c === "\n" || c === "\r") {
      row.push(cell);
      cell = "";
      closed = false;
      if (c !== ",") {
        if (c === "\r" && csv[i + 1] === "\n") i++;
        if (row.some((v) => v.trim())) rows.push(row);
        row = [];
      }
    } else {
      if (closed) throw new Error("Unexpected text after CSV quote.");
      cell += c;
    }
  }
  if (quoted) throw new Error("CSV contains an unclosed quote.");
  row.push(cell);
  if (row.some((v) => v.trim())) rows.push(row);
  if (rows.length > MAX_LUMA_GUESTS + 1) throw new Error("Too many CSV rows.");
  return rows;
}
export function csvSnapshot(
  csv: string,
  eventId: string,
  complete: boolean,
): LumaSnapshot {
  const rows = parseCsv(csv.replace(/^\uFEFF/, ""));
  if (!rows.length) throw new Error("Provide a CSV header and guest rows.");
  const aliases: Record<string, string> = {
    api_id: "guest_id",
    id: "guest_id",
    user_name: "name",
    user_email: "email",
    approval_status: "status",
    checked_in_at: "checked_in",
  };
  const headers = rows[0].map((h) => {
    const key = h.trim().toLowerCase().replaceAll(" ", "_");
    return aliases[key] ?? key;
  });
  if (
    new Set(headers).size !== headers.length ||
    !headers.includes("guest_id") ||
    !headers.includes("name")
  )
    throw new Error("CSV needs unique guest_id and name columns.");
  const guests = rows.slice(1).map((r) => {
    if (r.length !== headers.length)
      throw new Error("CSV column counts do not match.");
    const g = Object.fromEntries(headers.map((h, i) => [h, r[i].trim()]));
    const checked = (g.checked_in ?? "").toLowerCase();
    let sourceCheckedIn = false;
    if (["true", "1", "yes"].includes(checked)) sourceCheckedIn = true;
    else if (!["", "false", "0", "no"].includes(checked)) {
      if (
        !/^\d{4}-\d{2}-\d{2}/.test(checked) ||
        !Number.isFinite(Date.parse(checked))
      )
        throw new Error("Use a boolean or a date for source check-in.");
      sourceCheckedIn = true;
    }
    return {
      sourceGuestId: g.guest_id,
      name: g.name,
      email: g.email || null,
      status: g.status || "approved",
      sourceCheckedIn,
    };
  });
  return {
    sourceEventId: sourceEventId(eventId),
    calendarId: null,
    event: null,
    guests: validateGuests(guests),
    complete,
    origin: "csv",
  };
}
export async function fetchLumaSnapshot(
  eventId: string,
  key: string,
  calendarId: string,
  fetcher: typeof fetch = fetch,
): Promise<LumaSnapshot> {
  sourceEventId(eventId);
  if (!key || !/^cal-[A-Za-z0-9_-]+$/.test(calendarId))
    throw new Error("Set the server Luma key and calendar ID.");
  async function get(path: string, params: Record<string, string> = {}) {
    const u = new URL(`https://public-api.luma.com/v1/${path}`);
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
    const r = await fetcher(u, {
      headers: { "x-luma-api-key": key, "x-luma-calendar-id": calendarId },
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) throw new Error(`Luma request failed (${r.status}).`);
    if (Number(r.headers.get("content-length") ?? 0) > 2_000_000)
      throw new Error("Luma response too large.");
    const reader = r.body?.getReader();
    if (!reader) throw new Error("Empty Luma response.");
    let size = 0,
      body = "";
    const decoder = new TextDecoder();
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > 2_000_000) {
        await reader.cancel();
        throw new Error("Luma response too large.");
      }
      body += decoder.decode(part.value, { stream: true });
    }
    body += decoder.decode();
    return record(JSON.parse(body));
  }
  const self = await get("api-keys/get-self");
  if (record(self.calendar).id !== calendarId)
    throw new Error("The Luma key does not match the configured calendar.");
  const event = await get("events/get", { event_id: eventId });
  if (
    event.id !== eventId ||
    event.calendar_id !== calendarId ||
    event.access !== "manage"
  )
    throw new Error("This calendar does not manage that event.");
  const guests: LumaGuest[] = [];
  let pages = 0;
  let cursor: string | undefined;
  const cursors = new Set<string>();
  do {
    if (++pages > 5)
      throw new Error("Luma pagination exceeded the safe request limit.");
    const page = await get("events/guests/list", {
      event_id: eventId,
      pagination_limit: "100",
      ...(cursor ? { pagination_cursor: cursor } : {}),
    });
    if (!Array.isArray(page.entries) || typeof page.has_more !== "boolean")
      throw new Error("Unexpected Luma guest response.");
    for (const item of page.entries) {
      const g = record(item);
      guests.push({
        sourceGuestId: text(g.id, 150, true),
        name:
          typeof g.user_name === "string" && g.user_name.trim()
            ? g.user_name
            : "Unnamed guest",
        email: email(g.user_email),
        status: text(g.approval_status, 30, true),
        sourceCheckedIn:
          Array.isArray(g.event_tickets) &&
          g.event_tickets.some((t) => !!record(t).checked_in_at),
      });
    }
    if (guests.length > MAX_LUMA_GUESTS)
      throw new Error(
        "This event exceeds the current 200-guest import limit. No partial roster was staged.",
      );
    cursor = page.has_more ? text(page.next_cursor, 500, true) : undefined;
    if (cursor) {
      if (cursors.has(cursor))
        throw new Error("Luma repeated a pagination cursor.");
      cursors.add(cursor);
    }
  } while (cursor);
  return {
    sourceEventId: eventId,
    calendarId,
    event: validateEvent({
      id: null,
      title: text(event.name, 160, true),
      description: text(event.description_md ?? "", 4000),
      startsAt: event.start_at,
      endsAt: event.end_at,
      timezone: event.timezone,
      location: "See the original Luma event for location details.",
      registrationUrl: event.url ?? "",
      visibility: "members",
      lifecycle: "scheduled",
      published: false,
      revision: 0,
    }),
    guests: validateGuests(guests),
    complete: true,
    origin: "api",
  };
}

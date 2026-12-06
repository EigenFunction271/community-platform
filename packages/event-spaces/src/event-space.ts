import { record, text, revision, validLink } from "@openforum/core";
import type { EventRecord } from "@openforum/events";
export const noteKinds = ["project", "reading", "feedback"] as const;
export type NoteKind = (typeof noteKinds)[number];
export const noteAudiences = [
  "private",
  "organizers",
  "members",
  "public",
] as const;
export type NoteAudience = (typeof noteAudiences)[number];
export type EventNoteInput = {
  id: string | null;
  eventId: string;
  kind: NoteKind;
  title: string;
  body: string;
  url: string;
  repositoryUrl: string;
  audience: NoteAudience;
  revision: number;
};
export type EventNote = EventNoteInput & {
  id: string;
  authorName: string;
  own: boolean;
  hidden: boolean;
};
export type EventNoteQuery = {
  eventId: string;
  kind: NoteKind;
  audience: NoteAudience | "mine";
  after: string | null;
};
export type EventNotePage = { notes: EventNote[]; next: string | null };
export type EventSpace = {
  event: EventRecord;
  related: EventRecord[];
  owner: boolean;
  canContribute: boolean;
};
export const noteModules = {
  project: "projects",
  reading: "readings",
  feedback: "feedback",
} as const;
export function emptyEventNote(
  eventId: string,
  kind: NoteKind,
): EventNoteInput {
  return {
    id: null,
    eventId,
    kind,
    title: "",
    body: "",
    url: "",
    repositoryUrl: "",
    audience: kind === "feedback" ? "organizers" : "private",
    revision: 0,
  };
}
export function validateEventNote(value: unknown): EventNoteInput {
  const p = record(value);
  if (
    Object.keys(p).some(
      (k) =>
        ![
          "id",
          "eventId",
          "kind",
          "title",
          "body",
          "url",
          "repositoryUrl",
          "audience",
          "revision",
        ].includes(k),
    )
  )
    throw new Error("Unknown event entry field.");
  if (p.id !== null && (typeof p.id !== "string" || !p.id || p.id.length > 100))
    throw new Error("Invalid entry ID.");
  if (
    !noteKinds.includes(p.kind as NoteKind) ||
    !noteAudiences.includes(p.audience as NoteAudience)
  )
    throw new Error("Invalid entry kind or audience.");
  for (const value of [p.url, p.repositoryUrl])
    if (typeof value === "string" && /\s/.test(value))
      throw new Error(
        "Use HTTPS links without spaces. Encode spaces in the URL.",
      );
  const repositoryUrl = validLink(p.repositoryUrl);
  if (p.kind !== "project" && repositoryUrl)
    throw new Error("Only projects can have a repository link.");
  return {
    id: p.id as string | null,
    eventId: text(p.eventId, 100, true),
    kind: p.kind as NoteKind,
    title: text(p.title, 160, true),
    body: text(p.body, 4000),
    url: validLink(p.url),
    repositoryUrl,
    audience: p.audience as NoteAudience,
    revision: revision(p.revision),
  };
}

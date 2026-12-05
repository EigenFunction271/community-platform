import { validateEventNote, type EventNote } from "../../shared/event-space.ts";
import { checkEventPlanAccess } from "../../shared/event-templates.ts";
import {
  mergeSnapshot,
  validateSnapshot,
  portableUuid,
  type ProfileImportReceipt,
} from "../../shared/portable.ts";
import {
  defaultConfig,
  requireModule,
  type CommunityConfig,
  type Preset,
} from "../../shared/community.ts";
import {
  emptyFeatures,
  validateProfile,
  validateEvent,
  type FeatureState,
  type Registration,
  type ImportPreview,
} from "../../shared/features.ts";
import { csvSnapshot } from "../../shared/luma.ts";
import type { Platform } from "./contracts.ts";
type Stored = Omit<FeatureState, "registrations"> & {
  registrations: (Registration & { sourceGuestId?: string })[];
  imports?: ProfileImportReceipt[];
  notes?: EventNote[];
  batches: Record<
    string,
    { preview: ImportPreview; eventId: string; revision: number }
  >;
};
export function previewFeatures(
  preset: Preset,
  config: () => { config: CommunityConfig; revision: number } | null,
): Pick<
  Platform,
  | "features"
  | "command"
  | "previewCsv"
  | "previewLumaApi"
  | "applyImport"
  | "importProfile"
  | "profileImports"
  | "eventSpace"
  | "eventNotes"
  | "saveEventNote"
  | "moderateEventNote"
  | "removeEventNote"
> {
  const key = `community-platform.features.v1.${preset}`;
  const read = (): Stored =>
    JSON.parse(
      localStorage.getItem(key) ??
        JSON.stringify({ ...emptyFeatures(), batches: {} }),
    );
  const write = (data: Stored) =>
    localStorage.setItem(key, JSON.stringify(data));
  const current = () => config()?.config ?? defaultConfig(preset);
  function requireExchange() {
    requireModule(current(), "profiles");
    requireModule(current(), "profile-exchange");
    const d = read();
    if (!d.me || d.me.status === "declined")
      throw new Error("Join the community first.");
    return d;
  }
  function context(eventId: string) {
    requireModule(current(), "events");
    const d = read(),
      event = d.events.find((e) => e.id === eventId);
    if (!event) throw new Error("Event not found.");
    return {
      event,
      related: current().modules.includes("sessions")
        ? d.events.filter((e) => event.plan?.relatedEventIds.includes(e.id))
        : [],
      owner: true,
      canContribute: true,
    };
  }
  function noteTool(eventId: string, kind: "project" | "reading" | "feedback") {
    const c = context(eventId);
    const module =
      kind === "project"
        ? "projects"
        : kind === "reading"
          ? "readings"
          : "feedback";
    requireModule(current(), module);
    if (!c.event.plan?.tools.includes(module))
      throw new Error("This event tool is disabled.");
    return c;
  }
  return {
    async eventSpace(eventId) {
      return context(eventId);
    },
    async eventNotes(query) {
      noteTool(query.eventId, query.kind);
      const rows = (read().notes ?? [])
        .filter(
          (n) =>
            n.eventId === query.eventId &&
            n.kind === query.kind &&
            (query.audience === "mine" || n.audience === query.audience) &&
            (!query.after || n.id > query.after),
        )
        .sort((a, b) => a.id.localeCompare(b.id))
        .slice(0, 50);
      return { notes: rows, next: rows.length === 50 ? rows.at(-1)!.id : null };
    },
    async saveEventNote(value) {
      const note = validateEventNote(value);
      noteTool(note.eventId, note.kind);
      const d = read();
      const old = d.notes?.find((n) => n.id === note.id);
      if (note.id && (!old || old.revision !== note.revision))
        throw new Error("Entry changed. Reload before saving.");
      if (!note.id && note.revision !== 0)
        throw new Error("Invalid new entry revision.");
      if (old && (old.kind !== note.kind || old.eventId !== note.eventId))
        throw new Error("Entry event and kind cannot change.");
      const row: EventNote = {
        ...note,
        id: note.id ?? crypto.randomUUID(),
        revision: note.revision + 1,
        authorName: d.me?.displayName ?? "Organizer",
        own: true,
        hidden: old?.hidden ?? false,
      };
      d.notes = old
        ? (d.notes ?? []).map((n) => (n.id === row.id ? row : n))
        : [...(d.notes ?? []), row];
      write(d);
      return row;
    },
    async moderateEventNote(id, revision, hidden) {
      const d = read(),
        n = d.notes?.find((n) => n.id === id);
      if (!n || n.revision !== revision)
        throw new Error("Entry changed. Reload before saving.");
      noteTool(n.eventId, n.kind);
      if (!["members", "public"].includes(n.audience))
        throw new Error("Only shared entries can be moderated.");
      n.hidden = hidden;
      n.revision++;
      write(d);
    },
    async removeEventNote(id, revision) {
      const d = read(),
        n = d.notes?.find((n) => n.id === id);
      if (!n || n.revision !== revision)
        throw new Error("Entry changed. Reload before saving.");
      d.notes = d.notes!.filter((row) => row.id !== id);
      write(d);
    },
    async profileImports() {
      return (requireExchange().imports ?? []).slice(-20).reverse();
    },
    async importProfile(request) {
      const d = requireExchange();
      portableUuid(request.requestId);
      const snapshot = validateSnapshot(request.snapshot);
      const previous = d.imports?.find(
        (r) => r.requestId === request.requestId,
      );
      if (previous) return previous;
      const old = d.profile ? (({ id: _, ...p }) => p)(d.profile) : null;
      const profile = mergeSnapshot(old, snapshot, request.revision);
      const profileRevision = profile.revision + 1;
      d.profile = { ...profile, revision: profileRevision, id: d.me!.id };
      d.me!.displayName = profile.displayName;
      const receipt: ProfileImportReceipt = {
        requestId: request.requestId,
        snapshotId: snapshot.snapshotId,
        profileRevision,
        source: snapshot.source,
        exportedAt: snapshot.exportedAt,
        fields: Object.keys(snapshot.profile),
        answerQuestions: snapshot.profile.answers?.map((a) => a.question) ?? [],
        importedAt: new Date().toISOString(),
      };
      d.imports = [...(d.imports ?? []), receipt];
      write(d);
      return receipt;
    },
    async features(query) {
      const data = read(),
        c = current();
      const profile = data.profile;
      return {
        ...data,
        registrations: query.eventId
          ? data.registrations.filter((r) => r.eventId === query.eventId)
          : [],
        events: c.modules.includes("events") ? data.events : [],
        profiles:
          c.modules.includes("profiles") && profile?.published
            ? [
                {
                  id: profile.id,
                  displayName: profile.displayName,
                  bio: profile.publicFields.includes("bio") ? profile.bio : "",
                  website: profile.publicFields.includes("links")
                    ? profile.website
                    : "",
                  github: profile.publicFields.includes("links")
                    ? profile.github
                    : "",
                  attendance: [],
                },
              ]
            : [],
      };
    },
    async command(cmd) {
      const d = read();
      let id: string | null = null;
      let count = 0;
      if (cmd.type === "join") {
        d.me ??= {
          id: "preview-member",
          displayName: "New member",
          status: "active",
        };
        id = d.me.id;
      } else if (cmd.type === "profile") {
        requireModule(current(), "profiles");
        if (!d.me) throw new Error("Join the community first.");
        const p = validateProfile(cmd.profile);
        if (p.revision !== (d.profile?.revision ?? 0))
          throw new Error("Profile changed. Reload before saving.");
        d.profile = { ...p, id: d.me.id, revision: p.revision + 1 };
        d.me.displayName = p.displayName;
        id = d.me.id;
      } else if (cmd.type === "event") {
        requireModule(current(), "events");
        const e = validateEvent(cmd.event);
        const old = d.events.find((row) => row.id === e.id);
        checkEventPlanAccess(
          e.plan,
          old?.plan,
          current().modules,
          current().eventTemplates,
        );
        if (
          e.plan?.relatedEventIds.some(
            (id) => !d.events.some((event) => event.id === id),
          )
        )
          throw new Error("Linked event not found.");
        if (e.id && (!old || old.revision !== e.revision))
          throw new Error("Event changed. Reload before saving.");
        id = e.id ?? crypto.randomUUID();
        const row = {
          ...e,
          id,
          revision: e.revision + 1,
          sourceEventId: old?.sourceEventId ?? null,
        };
        d.events = old
          ? d.events.map((x) => (x.id === id ? row : x))
          : [...d.events, row];
      } else if (cmd.type === "admit") {
        d.members = d.members.map((m) =>
          m.id === cmd.memberId ? { ...m, status: cmd.status } : m,
        );
      } else if (cmd.type === "register" || cmd.type === "checkIn") {
        requireModule(current(), "events");
        if (!d.me) throw new Error("Join first.");
        const event = d.events.find((e) => e.id === cmd.eventId);
        if (!event?.published || event.lifecycle !== "scheduled")
          throw new Error("This event is not open.");
        if (event.sourceEventId)
          throw new Error("Register on the original Luma event.");
        const old = d.registrations.find(
          (r) =>
            r.eventId === event.id &&
            r.memberId === d.me!.id &&
            r.source === "native",
        );
        if (cmd.type === "checkIn") {
          if (!old) throw new Error("Register before checking in.");
          old.checkedIn = true;
          id = old.id;
        } else if (old) id = old.id;
        else {
          id = crypto.randomUUID();
          d.registrations.push({
            id,
            eventId: event.id,
            memberId: d.me.id,
            name: d.me.displayName,
            email: null,
            status: "registered",
            source: "native",
            sourceCheckedIn: false,
            checkedIn: false,
            confirmed: false,
            removed: false,
          });
        }
      } else if (cmd.type === "confirm") {
        requireModule(current(), "events");
        const row = d.registrations.find((r) => r.id === cmd.registrationId);
        if (!row || row.removed) throw new Error("Registration not found.");
        row.confirmed = cmd.confirmed;
        id = row.id;
      } else if (cmd.type === "claimHistory") {
        requireModule(current(), "events");
        count = 0;
      }
      write(d);
      return { id, count };
    },
    async previewCsv(eventId, sourceId, csv, complete) {
      requireModule(current(), "events");
      const d = read(),
        event = d.events.find((e) => e.id === eventId);
      if (!event) throw new Error("Select an event.");
      if (event.sourceEventId && event.sourceEventId !== sourceId)
        throw new Error("The event is linked to another Luma source.");
      const s = csvSnapshot(csv, sourceId, complete);
      const preview = {
        id: crypto.randomUUID(),
        eventId,
        sourceEventId: s.sourceEventId,
        count: s.guests.length,
        guests: s.guests,
        complete,
        expiresAt: Date.now() + 15 * 60000,
        applied: false,
      };
      d.batches[preview.id] = { preview, eventId, revision: event.revision };
      write(d);
      return preview;
    },
    async previewLumaApi() {
      throw new Error(
        "Connect a real backend and configure its server Luma credentials first.",
      );
    },
    async applyImport(id) {
      requireModule(current(), "events");
      const d = read(),
        batch = d.batches[id];
      if (!batch) throw new Error("Import preview not found.");
      if (batch.preview.applied)
        return { id, eventId: batch.eventId, count: batch.preview.count };
      const e = d.events.find((x) => x.id === batch.eventId)!;
      if (Date.now() > batch.preview.expiresAt || e.revision !== batch.revision)
        throw new Error("Preview expired or event changed. Preview again.");
      const incoming = new Set(
        batch.preview.guests.map((g) => g.sourceGuestId),
      );
      for (const g of batch.preview.guests) {
        const old = d.registrations.find(
          (r) => r.eventId === e.id && r.sourceGuestId === g.sourceGuestId,
        );
        if (old) {
          if (old.email !== g.email) {
            old.memberId = null;
            old.confirmed = false;
            old.checkedIn = false;
          }
          Object.assign(old, {
            name: g.name,
            email: g.email,
            status: g.status,
            sourceCheckedIn: g.sourceCheckedIn,
            removed: false,
          });
        } else
          d.registrations.push({
            id: crypto.randomUUID(),
            eventId: e.id,
            memberId: null,
            name: g.name,
            email: g.email,
            status: g.status,
            sourceCheckedIn: g.sourceCheckedIn,
            checkedIn: false,
            confirmed: false,
            removed: false,
            source: "luma",
            sourceGuestId: g.sourceGuestId,
          });
      }
      if (batch.preview.complete)
        for (const r of d.registrations)
          if (
            r.eventId === e.id &&
            r.source === "luma" &&
            !incoming.has(r.sourceGuestId!)
          )
            r.removed = true;
      e.sourceEventId = batch.preview.sourceEventId;
      e.revision++;
      batch.preview.applied = true;
      write(d);
      return { id, eventId: e.id, count: batch.preview.count };
    },
  };
}

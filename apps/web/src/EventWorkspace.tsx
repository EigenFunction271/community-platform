import { useEffect, useState } from "react";
import type { Platform } from "./platform/contracts.ts";
import type { CommunityConfig } from "@openforum/core";
import { eventTemplates, emptyEventPlan } from "@openforum/events";
import {
  emptyEventNote,
  validateEventNote,
  noteKinds,
  noteModules,
  type NoteKind,
  type EventNoteInput,
  type EventNotePage,
  type EventNoteQuery,
  type EventSpace,
  type EventNote,
} from "@openforum/event-spaces";
const titles = {
  project: "Projects and demos",
  reading: "Readings and notes",
  feedback: "Feedback",
};
const audiences = {
  private: "Only me",
  organizers: "Me and the organizer",
  members: "Community members",
  public: "Public",
};
export type EventWorkspaceProps = {
  eventId: string;
  platform: Platform;
  config: CommunityConfig;
  signedIn: boolean;
  onOpen: (id: string) => void;
  onClose: () => void;
  eventRevision: number;
  refreshKey: number;
  onDirtyChange: (dirty: boolean) => void;
};
export function EventWorkspace({
  eventId,
  platform,
  config,
  signedIn,
  onOpen,
  onClose,
  eventRevision,
  refreshKey,
  onDirtyChange,
}: EventWorkspaceProps) {
  const [space, setSpace] = useState<EventSpace | null>(null),
    [kind, setKind] = useState<NoteKind>("project"),
    [audience, setAudience] = useState<EventNoteQuery["audience"]>(
      signedIn ? "mine" : "public",
    ),
    [after, setAfter] = useState<string | null>(null),
    [page, setPage] = useState<EventNotePage>({ notes: [], next: null }),
    [input, setInput] = useState<EventNoteInput>(() =>
      emptyEventNote(eventId, "project"),
    ),
    [baseline, setBaseline] = useState(() =>
      JSON.stringify(emptyEventNote(eventId, "project")),
    ),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [deleteId, setDeleteId] = useState<string | null>(null);
  const dirty = JSON.stringify(input) !== baseline,
    plan = space?.event.plan ?? emptyEventPlan();
  useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);
  const available = noteKinds.filter(
    (k) =>
      plan.tools.includes(noteModules[k]) &&
      config.modules.includes(noteModules[k]),
  );
  useEffect(() => {
    let active = true;
    setLoading(true);
    platform
      .eventSpace(eventId)
      .then((result) => {
        if (active) {
          setSpace(result);
          const tools = noteKinds.filter(
            (k) =>
              result.event.plan?.tools.includes(noteModules[k]) &&
              config.modules.includes(noteModules[k]),
          );
          const initial = tools[0] ?? "project";
          setKind(initial);
          if (initial === "reading" && !result.owner) setAudience("public");
          const next = emptyEventNote(eventId, initial);
          setInput(next);
          setBaseline(JSON.stringify(next));
          setLoading(false);
        }
      })
      .catch((e) => {
        if (active) {
          setError(e.message);
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [eventId, platform, signedIn, eventRevision, refreshKey]);
  useEffect(() => {
    let active = true;
    if (!space || !available.includes(kind)) {
      setPage({ notes: [], next: null });
      return;
    }
    platform
      .eventNotes({ eventId, kind, audience, after })
      .then((result) => active && setPage(result))
      .catch((e) => {
        if (active) {
          setPage({ notes: [], next: null });
          setError(e.message);
        }
      });
    return () => {
      active = false;
    };
  }, [platform, eventId, space, kind, audience, after]);
  function clearEditor() {
    const next = emptyEventNote(eventId, kind);
    setInput(next);
    setBaseline(JSON.stringify(next));
    setDeleteId(null);
  }
  function chooseKind(next: NoteKind) {
    if (dirty) {
      setError("Save or discard your entry before changing tools.");
      return;
    }
    setKind(next);
    if (next === "reading" && !space?.owner) setAudience("public");
    setAfter(null);
    setError("");
    setNotice("");
    const blank = emptyEventNote(eventId, next);
    setInput(blank);
    setBaseline(JSON.stringify(blank));
  }
  async function work(
    fn: () => Promise<unknown>,
    message: string,
    mine = false,
  ) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
      const result = await platform.eventSpace(eventId);
      setSpace(result);
      if (mine) {
        setAudience("mine");
        setAfter(null);
      } else if (result.event.plan?.tools.includes(noteModules[kind]))
        setPage(await platform.eventNotes({ eventId, kind, audience, after }));
      setNotice(message);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "The event entry could not be saved.",
      );
    } finally {
      setBusy(false);
    }
  }
  function edit(note: EventNote) {
    if (dirty) {
      setError("Save or discard your entry before editing another.");
      return;
    }
    const { authorName: _, own: __, hidden: ___, ...value } = note;
    setInput(value);
    setBaseline(JSON.stringify(value));
    setError("");
    setNotice("");
  }
  function navigate(id?: string) {
    if (dirty) {
      setError("Save or discard your entry before leaving this event space.");
      return;
    }
    if (id) onOpen(id);
    else onClose();
  }
  const canWrite =
    !!space?.canContribute && (kind !== "reading" || space.owner);
  return (
    <section className="tool-panel event-workspace" aria-label="Event space">
      <div className="tool-actions workspace-close">
        <button
          className="text-button"
          disabled={busy}
          onClick={() => navigate()}
        >
          Close event space
        </button>
      </div>
      {loading && <p role="status">Loading event space…</p>}
      {error && (
        <p className="alert error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="alert notice" role="status">
          {notice}
        </p>
      )}
      {space && (
        <>
          {plan.template !== "custom" && (
            <p className="event-kicker">{eventTemplates[plan.template].title}</p>
          )}
          <h2>{space.event.title} · Event space</h2>
          <dl className="event-meta">
            {plan.topic && (
              <div>
                <dt>Topic</dt>
                <dd>{plan.topic}</dd>
              </div>
            )}
            {plan.host && (
              <div>
                <dt>Host</dt>
                <dd>{plan.host}</dd>
              </div>
            )}
            {plan.cohosts.length > 0 && (
              <div>
                <dt>Cohosts</dt>
                <dd>{plan.cohosts.join(", ")}</dd>
              </div>
            )}
            {plan.audience && (
              <div>
                <dt>Who this is for</dt>
                <dd>{plan.audience}</dd>
              </div>
            )}
            {plan.prerequisites && (
              <div>
                <dt>Preparation</dt>
                <dd>{plan.prerequisites}</dd>
              </div>
            )}
            {plan.participation && (
              <div>
                <dt>What participants will do</dt>
                <dd>{plan.participation}</dd>
              </div>
            )}
          </dl>
          {space.related.length > 0 && (
            <section className="related-sessions">
              <h3>Linked sessions</h3>
              <p>Each session keeps its own audience and registration.</p>
              <div className="tool-actions">
                {space.related.map((event) => (
                  <button
                    key={event.id}
                    disabled={busy}
                    onClick={() => navigate(event.id)}
                  >
                    {event.title}
                  </button>
                ))}
              </div>
            </section>
          )}
          <p className="field-hint">
            Keep useful work and discussion here before and after the event.
            Entries do not confirm attendance or grant a community role.
          </p>
          {available.length === 0 ? (
            <p>
              The organizer has not enabled any available tools for this event.
            </p>
          ) : (
            <>
              <div
                className="tool-actions segmented"
                role="group"
                aria-label="Event tools"
              >
                {available.map((k) => (
                  <button
                    key={k}
                    aria-pressed={kind === k}
                    disabled={busy}
                    onClick={() => chooseKind(k)}
                  >
                    {titles[k]}
                  </button>
                ))}
              </div>
              <h3>{titles[kind]}</h3>
              <label className="entry-view">
                View entries
                <select
                  aria-label="View entries"
                  value={audience}
                  disabled={busy}
                  onChange={(e) => {
                    setAudience(e.target.value as typeof audience);
                    setAfter(null);
                    setError("");
                    setDeleteId(null);
                  }}
                >
                  {signedIn && (
                    <>
                      <option value="mine">My entries, all audiences</option>
                      <option value="private">My private entries</option>
                    </>
                  )}
                  {space.owner && (
                    <option value="organizers">For organizers</option>
                  )}
                  {space.canContribute && (
                    <option value="members">Community member entries</option>
                  )}
                  <option value="public">Public entries</option>
                </select>
              </label>
              {page.notes.length === 0 && (
                <p>
                  No entries in this view.
                  {signedIn
                    ? " Use My entries to find your private drafts."
                    : ""}
                </p>
              )}
              <div className="event-entries">
                {page.notes.map((note) => (
                  <article className="event-entry" key={note.id}>
                    <h4>{note.title}</h4>
                    <p className="entry-author">
                      {note.authorName} · {audiences[note.audience]}
                      {note.hidden ? " · Hidden by organizer" : ""}
                    </p>
                    <p className="entry-body">{note.body}</p>
                    {note.url && (
                      <p>
                        <a
                          href={note.url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {note.kind === "project"
                            ? "Open project or demo"
                            : "Open link"}
                        </a>
                      </p>
                    )}
                    {note.repositoryUrl && (
                      <p>
                        <a
                          href={note.repositoryUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Repository
                        </a>
                      </p>
                    )}
                    <div className="tool-actions">
                      {note.own && (
                        <>
                          <button
                            disabled={busy || !canWrite}
                            onClick={() => edit(note)}
                          >
                            Edit my entry
                          </button>
                          <button
                            disabled={busy}
                            onClick={() => setDeleteId(note.id)}
                          >
                            Delete my entry
                          </button>
                        </>
                      )}
                      {space.owner &&
                        ["public", "members"].includes(note.audience) && (
                          <button
                            disabled={busy}
                            onClick={() =>
                              void work(
                                () =>
                                  platform.moderateEventNote(
                                    note.id,
                                    note.revision,
                                    !note.hidden,
                                  ),
                                note.hidden
                                  ? "Entry restored to its selected audience."
                                  : "Entry hidden from the event.",
                              )
                            }
                          >
                            {note.hidden
                              ? "Restore shared entry"
                              : "Hide shared entry"}
                          </button>
                        )}
                    </div>
                    {deleteId === note.id && (
                      <div className="principle-note">
                        <p>
                          Delete this entry? This removes its text and links
                          from this community.
                        </p>
                        <div className="tool-actions">
                          <button
                            disabled={busy}
                            onClick={() =>
                              void work(async () => {
                                await platform.removeEventNote(
                                  note.id,
                                  note.revision,
                                );
                                setDeleteId(null);
                                if (input.id === note.id) clearEditor();
                              }, "Your entry was deleted.")
                            }
                          >
                            Confirm delete
                          </button>
                          <button
                            disabled={busy}
                            onClick={() => setDeleteId(null)}
                          >
                            Cancel delete
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                ))}
              </div>
              {page.next && (
                <button disabled={busy} onClick={() => setAfter(page.next)}>
                  Next entries
                </button>
              )}
              {after && (
                <button disabled={busy} onClick={() => setAfter(null)}>
                  First entries
                </button>
              )}
              {canWrite ? (
                <form
                  className="fields event-entry-form"
                  inert={busy ? true : undefined}
                  onSubmit={(e) => {
                    e.preventDefault();
                    void work(
                      async () => {
                        await platform.saveEventNote(validateEventNote(input));
                        clearEditor();
                      },
                      "Event entry saved.",
                      true,
                    );
                  }}
                >
                  <h3>
                    {input.id
                      ? "Edit your entry"
                      : `Add ${kind === "project" ? "a project" : kind === "reading" ? "a reading or note" : "feedback"}`}
                  </h3>
                  <label>
                    Entry title
                    <input
                      required
                      maxLength={160}
                      value={input.title}
                      onChange={(e) =>
                        setInput({ ...input, title: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    Entry details
                    <textarea
                      aria-label="Entry details"
                      maxLength={4000}
                      rows={5}
                      value={input.body}
                      onChange={(e) =>
                        setInput({ ...input, body: e.target.value })
                      }
                    />
                    <span className="field-hint">
                      {kind === "project"
                        ? "Describe your progress, what works, and where you want help."
                        : kind === "reading"
                          ? "Add a summary, preparation notes, exercises, or discussion questions."
                          : "Describe what helped and what should change next time."}
                    </span>
                  </label>
                  <label>
                    {kind === "project"
                      ? "Project or demo URL"
                      : "Resource URL"}
                    <input
                      type="url"
                      value={input.url}
                      onChange={(e) =>
                        setInput({ ...input, url: e.target.value })
                      }
                    />
                  </label>
                  {kind === "project" && (
                    <label>
                      Repository URL
                      <input
                        type="url"
                        value={input.repositoryUrl}
                        onChange={(e) =>
                          setInput({ ...input, repositoryUrl: e.target.value })
                        }
                      />
                    </label>
                  )}
                  <label>
                    Entry audience
                    <select
                      aria-label="Entry audience"
                      value={input.audience}
                      onChange={(e) =>
                        setInput({
                          ...input,
                          audience: e.target.value as typeof input.audience,
                        })
                      }
                    >
                      {Object.entries(audiences).map(([id, title]) => (
                        <option key={id} value={id}>
                          {title}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className="field-hint">
                    Your display name and entry go to this audience. Only you
                    can read an Only me entry. Public entries appear to visitors
                    only while the event is published and public. The organizer
                    can hide shared entries.
                  </p>
                  <div className="tool-actions">
                    <button className="button" disabled={busy}>
                      Save event entry
                    </button>
                    {(dirty || input.id) && (
                      <button
                        type="button"
                        className="text-button"
                        onClick={clearEditor}
                      >
                        Discard entry changes
                      </button>
                    )}
                  </div>
                </form>
              ) : (
                <p>
                  {kind === "reading"
                    ? "The organizer curates readings and shared notes."
                    : "Sign in and join as an active member to add an entry."}
                </p>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}

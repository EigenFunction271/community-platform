import { EventPlanFields } from "./EventPlanFields.tsx";
import type { EventWorkspaceProps } from "./EventWorkspace.tsx";
import { Outlet, useNavigate } from "react-router";
import { useCommunity } from "./App.tsx";
import { PortableProfiles } from "./PortableProfiles.tsx";
import { useCallback, useEffect, useState } from "react";
import {
  emptyProfile,
  type CommunityConfig,
  type ProfileInput,
} from "@openforum/core";
import { emptyEvent, type EventInput } from "@openforum/events";
import type { ImportPreview } from "@openforum/events/adapters/luma";
import {
  emptyFeatures,
  emptyQuery,
  type FeatureQuery,
  type FeatureState,
} from "./platform/features.ts";
import type { Platform } from "./platform/contracts.ts";

type ToolsView = "profile" | "events" | "members" | "directory";
/** Up to two initials for an avatar circle. */
export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase() || "?";
/** Renders a tools view for a route, with the community layout's state. */
export function ToolsRoute({
  view,
  eventId = null,
}: {
  view: ToolsView;
  eventId?: string | null;
}) {
  const c = useCommunity();
  return (
    <CommunityTools
      key={`${view}.${c.authRevision}`}
      platform={c.platform}
      owner={c.owner}
      signedIn={c.access.signedIn}
      config={c.config}
      view={view}
      workspaceId={eventId}
      onWorkspaceDirty={c.onWorkspaceDirty}
    />
  );
}
export function CommunityTools({
  platform,
  owner,
  signedIn,
  config,
  view,
  workspaceId,
  onWorkspaceDirty,
}: {
  platform: Platform;
  owner: boolean;
  signedIn: boolean;
  config: CommunityConfig;
  view: ToolsView;
  /** The event whose space is open, from /events/:eventId. */
  workspaceId: string | null;
  onWorkspaceDirty: (dirty: boolean) => void;
}) {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [eventFormOpen, setEventFormOpen] = useState<boolean | null>(null);
  const [workspaceDirty, setWorkspaceDirty] = useState(false),
    [workspaceRefresh, setWorkspaceRefresh] = useState(0);
  const updateWorkspaceDirty = useCallback(
    (dirty: boolean) => {
      setWorkspaceDirty(dirty);
      onWorkspaceDirty(dirty);
      if (!dirty)
        setError((current) =>
          current.startsWith("Save or discard your event entry") ? "" : current,
        );
    },
    [onWorkspaceDirty],
  );

  const [data, setData] = useState<FeatureState>(emptyFeatures),
    [query, setQuery] = useState<FeatureQuery>(emptyQuery),
    [profile, setProfile] = useState<ProfileInput>(emptyProfile),
    [event, setEvent] = useState<EventInput>(emptyEvent),
    [sourceId, setSourceId] = useState(""),
    [csv, setCsv] = useState(""),
    [complete, setComplete] = useState(false),
    [preview, setPreview] = useState<ImportPreview | null>(null),
    [email, setEmail] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  async function load(q = query) {
    const result = await platform.features(q);
    setData(result);
    setProfile(
      result.profile
        ? (({ id: _, ...p }) => p)(result.profile)
        : emptyProfile(),
    );
  }
  useEffect(() => {
    let active = true;
    setLoading(true);
    platform
      .features(query)
      .then((result) => {
        if (active) {
          setLoading(false);
          setData(result);
          setProfile(
            result.profile
              ? (({ id: _, ...p }) => p)(result.profile)
              : emptyProfile(),
          );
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
  }, [platform, query, signedIn]);
  function canChangeEvent() {
    if (workspaceDirty) {
      setError(
        "Save or discard your event entry before leaving this workspace.",
      );
      return false;
    }
    return true;
  }
  function changeQuery(next: FeatureQuery) {
    if (!canChangeEvent()) return;
    setError("");
    setQuery(next);
  }
  function openWorkspace(id: string | null) {
    if (!canChangeEvent()) return;
    setError("");
    setWorkspaceRefresh((n) => n + 1);
    void navigate(id ? `/events/${encodeURIComponent(id)}` : "/events");
  }
  async function work(fn: () => Promise<unknown>, message = "Saved.") {
    if (!canChangeEvent()) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
      await load();
      setNotice(message);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The operation failed.");
    } finally {
      setBusy(false);
    }
  }
  async function applyPreview() {
    if (!canChangeEvent()) return;
    if (!preview) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await platform.applyImport(preview.id);
      const next = {
        ...query,
        eventId: result.eventId,
        registrationAfter: null,
      };
      await load(next);
      changeQuery(next);
      setPreview({ ...preview, applied: true });
      setNotice(
        "Import applied. No emails, subscriptions, membership grants, or public profiles were created.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed.");
    } finally {
      setBusy(false);
    }
  }
  if (loading)
    return (
      <main className="community-tools">
        <p role="status">Loading community records…</p>
      </main>
    );
  const savedProfile = data.profile
    ? (({ id: _, ...p }) => p)(data.profile)
    : null;
  const profileDirty =
    JSON.stringify(profile) !== JSON.stringify(savedProfile ?? emptyProfile());
  const selected = data.events.find((e) => e.id === query.eventId);
  return (
    <main className="community-tools">
      <div className="section-kicker">YOUR COMMUNITY</div>
      <h1>
        {
          {
            profile: "Your member profile",
            events: "Events and participation",
            members: "Membership",
            directory: "Meet the members",
          }[view]
        }
      </h1>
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
      {signedIn && !data.me && (
        <section className="tool-panel">
          <h2>Join this community</h2>
          <p>
            Your verified account does not grant membership automatically.{" "}
            {config.membership === "approval"
              ? "The organizer will review your request."
              : config.membership === "invite"
                ? "An organizer must allow your email first."
                : "You can join with your verified account."}
          </p>
          <button
            className="button"
            disabled={busy}
            onClick={() =>
              void work(
                () => platform.command({ type: "join" }),
                "Membership updated.",
              )
            }
          >
            Join community
          </button>
        </section>
      )}
      {data.me && data.me.status !== "active" && (
        <p role="status" className="principle-note">
          Membership status: {data.me.status}. Your draft profile stays private.
        </p>
      )}
      {view === "profile" && (
        <>
          {!config.modules.includes("profiles") ? (
            <p>This community has disabled member profiles.</p>
          ) : data.me ? (
            <form
              inert={busy ? true : undefined}
              className="tool-panel fields"
              onSubmit={(e) => {
                e.preventDefault();
                void work(
                  () => platform.command({ type: "profile", profile }),
                  "Profile saved.",
                );
              }}
            >
              <label>
                Display name
                <input
                  required
                  maxLength={80}
                  value={profile.displayName}
                  onChange={(e) =>
                    setProfile({ ...profile, displayName: e.target.value })
                  }
                />
              </label>
              <label>
                About you
                <textarea
                  aria-label="About you"
                  maxLength={2000}
                  value={profile.bio}
                  onChange={(e) =>
                    setProfile({ ...profile, bio: e.target.value })
                  }
                />
              </label>
              <div className="field-row">
                <label>
                  Website
                  <input
                    type="url"
                    value={profile.website}
                    onChange={(e) =>
                      setProfile({ ...profile, website: e.target.value })
                    }
                  />
                </label>
                <label>
                  GitHub profile
                  <input
                    type="url"
                    value={profile.github}
                    onChange={(e) =>
                      setProfile({ ...profile, github: e.target.value })
                    }
                  />
                </label>
              </div>
              {[
                ...new Set([
                  ...config.profileQuestions,
                  ...profile.answers.map((a) => a.question),
                ]),
              ].map((q) => (
                <label key={q}>
                  {q}
                  {!config.profileQuestions.includes(q) && (
                    <span className="field-hint">
                      Earlier question. Your answer remains private.
                    </span>
                  )}
                  <textarea
                    maxLength={1000}
                    value={
                      profile.answers.find((a) => a.question === q)?.value ?? ""
                    }
                    onChange={(e) => {
                      const answers = profile.answers.filter(
                        (a) => a.question !== q,
                      );
                      if (e.target.value)
                        answers.push({ question: q, value: e.target.value });
                      setProfile({ ...profile, answers });
                    }}
                  />
                  <span className="field-hint">
                    Private answer. It will not appear on your public profile.
                  </span>
                </label>
              ))}
              <fieldset>
                <legend>Choose your public profile fields</legend>
                {(["bio", "links", "attendance"] as const).map((field) => (
                  <label className="check-label" key={field}>
                    <input
                      type="checkbox"
                      checked={profile.publicFields.includes(field)}
                      onChange={(e) =>
                        setProfile({
                          ...profile,
                          publicFields: e.target.checked
                            ? [...profile.publicFields, field]
                            : profile.publicFields.filter((f) => f !== field),
                        })
                      }
                    />
                    {
                      {
                        bio: "Biography",
                        links: "Website and GitHub links",
                        attendance:
                          "Organizer-confirmed attendance at public events",
                      }[field]
                    }
                  </label>
                ))}
                <label className="check-label">
                  <input
                    type="checkbox"
                    checked={profile.published}
                    onChange={(e) =>
                      setProfile({ ...profile, published: e.target.checked })
                    }
                  />
                  Publish my selected profile fields and display name
                </label>
              </fieldset>
              <button
                className="button"
                disabled={busy || data.me.status === "declined"}
              >
                Save profile
              </button>
            </form>
          ) : (
            <p>Sign in and join to create your profile.</p>
          )}
          <button
            className="text-button"
            disabled={busy || data.me?.status !== "active"}
            onClick={() =>
              void work(
                () => platform.command({ type: "claimHistory" }),
                "Matching imported history linked. No attendance was added or confirmed.",
              )
            }
          >
            Claim imported history for my verified email
          </button>
          {config.modules.includes("profiles") &&
            config.modules.includes("profile-exchange") &&
            data.me &&
            data.me.status !== "declined" && (
              <PortableProfiles
                platform={platform}
                config={config}
                profile={savedProfile}
                disabled={busy || profileDirty}
                unsavedChanges={profileDirty}
                onBusyChange={setBusy}
                onImported={async () => {
                  setNotice("");
                  setError("");
                  await load();
                }}
              />
            )}
        </>
      )}
      {view === "directory" && (
        <>
          <p>
            Members choose what to publish. Private answers and guest contact
            details stay private.
          </p>
          <div className="directory-grid">
            {data.profiles.map((p) => (
              <article className="tool-panel member-card" key={p.id}>
                <header className="member-head">
                  <span className="avatar" aria-hidden="true">
                    {initials(p.displayName)}
                  </span>
                  <h2>{p.displayName}</h2>
                </header>
                {p.bio && <p>{p.bio}</p>}
                {p.website && (
                  <p>
                    <a
                      href={p.website}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Website
                    </a>
                  </p>
                )}
                {p.github && (
                  <p>
                    <a
                      href={p.github}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      GitHub
                    </a>
                  </p>
                )}
                {p.attendance.length > 0 && (
                  <>
                    <h3>Shared confirmed attendance</h3>
                    <ul>
                      {p.attendance.map((a) => (
                        <li key={a.eventId}>{a.title}</li>
                      ))}
                    </ul>
                  </>
                )}
              </article>
            ))}
          </div>
          {data.profiles.length === 0 && <p>No public member profiles yet.</p>}
          {data.profileNext && (
            <button
              onClick={() =>
                changeQuery({ ...query, profileAfter: data.profileNext })
              }
            >
              Next profiles
            </button>
          )}
        </>
      )}
      {view === "members" && owner && (
        <>
          <form
            className="tool-panel fields"
            onSubmit={(e) => {
              e.preventDefault();
              void work(
                () => platform.command({ type: "invite", email }),
                "Email allowed for invitation-only membership. No email was sent.",
              );
            }}
          >
            <label>
              Allow an email for invitation-only membership
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <button className="button" disabled={busy}>
              Allow email
            </button>
            <p>This does not create an account or send an invitation.</p>
          </form>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Email</th>
                  <th>Status</th>
                  <th>Review</th>
                </tr>
              </thead>
              <tbody>
                {data.members.map((m) => (
                  <tr key={m.id}>
                    <td>{m.displayName}</td>
                    <td>{m.email}</td>
                    <td>{m.status}</td>
                    <td>
                      {m.id !== data.me?.id && (
                        <>
                          <button
                            disabled={busy}
                            onClick={() =>
                              void work(
                                () =>
                                  platform.command({
                                    type: "admit",
                                    memberId: m.id,
                                    status: "active",
                                  }),
                                "Member approved.",
                              )
                            }
                          >
                            Approve
                          </button>{" "}
                          <button
                            disabled={busy}
                            onClick={() =>
                              void work(
                                () =>
                                  platform.command({
                                    type: "admit",
                                    memberId: m.id,
                                    status: "declined",
                                  }),
                                "Member declined.",
                              )
                            }
                          >
                            Decline
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data.memberNext && (
            <button
              onClick={() =>
                changeQuery({ ...query, memberAfter: data.memberNext })
              }
            >
              Next members
            </button>
          )}
        </>
      )}
      {view === "events" && (
        <>
          {!config.modules.includes("events") ? (
            <p>This community has disabled events.</p>
          ) : (
            <>
              {owner && (
                <details
                  className="event-composer"
                  open={
                    !!event.id || (eventFormOpen ?? data.events.length === 0)
                  }
                  onToggle={(e) => setEventFormOpen(e.currentTarget.open)}
                >
                  <summary>
                    {event.id ? "Edit event" : "Create an event"}
                  </summary>
                  <form
                    className="tool-panel fields"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void work(async () => {
                        await platform.command({ type: "event", event });
                        setEvent(emptyEvent());
                        setEventFormOpen(false);
                      }, "Event saved.");
                    }}
                  >
                    <h2>{event.id ? "Edit event" : "Create an event"}</h2>
                    <EventPlanFields
                      event={event}
                      config={config}
                      events={data.events}
                      onChange={setEvent}
                      busy={busy}
                    />
                    <label>
                      Event title
                      <input
                        required
                        maxLength={160}
                        value={event.title}
                        onChange={(e) =>
                          setEvent({ ...event, title: e.target.value })
                        }
                      />
                    </label>
                    <label>
                      Description
                      <textarea
                        maxLength={4000}
                        value={event.description}
                        onChange={(e) =>
                          setEvent({ ...event, description: e.target.value })
                        }
                      />
                    </label>
                    <div className="field-row">
                      <label>
                        Start, UTC
                        <input
                          required
                          type="datetime-local"
                          value={event.startsAt.slice(0, 16)}
                          onChange={(e) =>
                            setEvent({
                              ...event,
                              startsAt: e.target.value
                                ? e.target.value + ":00Z"
                                : "",
                            })
                          }
                        />
                      </label>
                      <label>
                        End, UTC
                        <input
                          required
                          type="datetime-local"
                          value={event.endsAt.slice(0, 16)}
                          onChange={(e) =>
                            setEvent({
                              ...event,
                              endsAt: e.target.value
                                ? e.target.value + ":00Z"
                                : "",
                            })
                          }
                        />
                      </label>
                    </div>
                    <div className="field-row">
                      <label>
                        Display time zone
                        <input
                          value={event.timezone}
                          onChange={(e) =>
                            setEvent({ ...event, timezone: e.target.value })
                          }
                        />
                      </label>
                      <label>
                        Location
                        <input
                          maxLength={500}
                          value={event.location}
                          onChange={(e) =>
                            setEvent({ ...event, location: e.target.value })
                          }
                        />
                      </label>
                    </div>
                    <label>
                      Event registration URL
                      <input
                        type="url"
                        value={event.registrationUrl}
                        onChange={(e) =>
                          setEvent({
                            ...event,
                            registrationUrl: e.target.value,
                          })
                        }
                      />
                      <span className="field-hint">
                        Use the public Luma event link when importing a CSV.
                      </span>
                    </label>
                    <div className="field-row">
                      <label>
                        Audience
                        <select
                          aria-label="Audience"
                          value={event.visibility}
                          onChange={(e) =>
                            setEvent({
                              ...event,
                              visibility: e.target
                                .value as EventInput["visibility"],
                            })
                          }
                        >
                          <option value="public">Public</option>
                          <option value="members">Members only</option>
                        </select>
                      </label>
                      <label>
                        State
                        <select
                          value={event.lifecycle}
                          onChange={(e) =>
                            setEvent({
                              ...event,
                              lifecycle: e.target
                                .value as EventInput["lifecycle"],
                            })
                          }
                        >
                          <option value="scheduled">Scheduled</option>
                          <option value="cancelled">Cancelled</option>
                        </select>
                      </label>
                    </div>
                    <label className="check-label">
                      <input
                        type="checkbox"
                        checked={event.published}
                        onChange={(e) =>
                          setEvent({ ...event, published: e.target.checked })
                        }
                      />
                      Publish this event to the selected audience
                    </label>
                    <button className="button" disabled={busy}>
                      Save event
                    </button>
                    {event.id && (
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => setEvent(emptyEvent())}
                      >
                        Create a different event
                      </button>
                    )}
                  </form>
                </details>
              )}
              <div className="event-list">
                {data.events.map((e) => (
                  <article className="event-card" key={e.id}>
                    <time className="event-date" dateTime={e.startsAt}>
                      <span>
                        {new Intl.DateTimeFormat(config.language, {
                          month: "short",
                          timeZone: e.timezone,
                        }).format(new Date(e.startsAt))}
                      </span>
                      <strong>
                        {new Intl.DateTimeFormat(config.language, {
                          day: "numeric",
                          timeZone: e.timezone,
                        }).format(new Date(e.startsAt))}
                      </strong>
                    </time>
                    <div className="event-body">
                    <p className="event-when">
                      {new Intl.DateTimeFormat(config.language, {
                        dateStyle: "medium",
                        timeStyle: "short",
                        timeZone: e.timezone,
                      }).format(new Date(e.startsAt))}{" "}
                      · {e.timezone}
                    </p>
                    <h2>{e.title}</h2>
                    {e.plan?.topic && <p className="event-topic">{e.plan.topic}</p>}
                    {e.location && <p className="event-where">{e.location}</p>}
                    {e.description && <p>{e.description}</p>}
                    <small className="event-status">
                      <span>{e.lifecycle}</span>
                      <span>{e.visibility}</span>
                      <span>{e.published ? "Published" : "Draft"}</span>
                    </small>
                    <div className="tool-actions">
                      <button
                        className="button secondary"
                        onClick={() => {
                          setNotice("");
                          setError("");
                          openWorkspace(e.id);
                        }}
                      >
                        Open event space
                      </button>
                    </div>
                    {e.sourceEventId ? (
                      <p>
                        {e.registrationUrl ? (
                          <a
                            href={e.registrationUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Open Luma event to register
                          </a>
                        ) : (
                          "Ask the organizer for the original Luma registration link."
                        )}
                        <small>Source ID: {e.sourceEventId}</small>
                      </p>
                    ) : (
                      data.me?.status === "active" &&
                      e.published &&
                      e.lifecycle === "scheduled" && (
                        <div className="tool-actions">
                          <button
                            disabled={busy}
                            onClick={() =>
                              void work(
                                () =>
                                  platform.command({
                                    type: "register",
                                    eventId: e.id,
                                  }),
                                "Registered. Attendance remains unconfirmed.",
                              )
                            }
                          >
                            Register
                          </button>
                          <button
                            disabled={busy}
                            onClick={() =>
                              void work(
                                () =>
                                  platform.command({
                                    type: "checkIn",
                                    eventId: e.id,
                                  }),
                                "Checked in. Organizer confirmation is separate.",
                              )
                            }
                          >
                            Check in
                          </button>
                        </div>
                      )
                    )}
                    {owner && (
                      <div className="tool-actions">
                        <button
                          onClick={() => {
                            const { sourceEventId: _, ...input } = e;
                            setEvent(input);
                          }}
                        >
                          Edit event
                        </button>
                        <button
                          onClick={() => {
                            changeQuery({
                              ...query,
                              eventId: e.id,
                              registrationAfter: null,
                            });
                            setPreview(null);
                            setSourceId(e.sourceEventId ?? "");
                          }}
                        >
                          Guest roster and Luma import
                        </button>
                      </div>
                    )}
                    </div>
                  </article>
                ))}
              </div>
              {data.eventNext && (
                <button
                  onClick={() =>
                    changeQuery({ ...query, eventAfter: data.eventNext })
                  }
                >
                  Next events
                </button>
              )}
              <Outlet
                context={
                  {
                    platform,
                    config,
                    signedIn,
                    eventRevision:
                      data.events.find((e) => e.id === workspaceId)
                        ?.revision ?? 0,
                    refreshKey: workspaceRefresh,
                    onDirtyChange: updateWorkspaceDirty,
                    onOpen: openWorkspace,
                    onClose: () => openWorkspace(null),
                  } satisfies Omit<EventWorkspaceProps, "eventId">
                }
              />
              {owner && (
                <section className="tool-panel fields">
                  <h2>Luma import</h2>
                  <p>
                    {selected
                      ? `Selected local event: ${selected.title}`
                      : "Select a local event for CSV import. API import can create a new draft event."}
                  </p>
                  <button
                    className="text-button"
                    disabled={busy || !query.eventId}
                    onClick={() => {
                      changeQuery({
                        ...query,
                        eventId: null,
                        registrationAfter: null,
                      });
                      setPreview(null);
                      setSourceId("");
                    }}
                  >
                    Clear event selection
                  </button>
                  <label>
                    Luma event ID
                    <input
                      value={sourceId}
                      placeholder="evt-…"
                      onChange={(e) => {
                        setSourceId(e.target.value);
                        setPreview(null);
                      }}
                    />
                  </label>
                  <button
                    className="button secondary"
                    disabled={busy || !sourceId || platform.mode === "preview"}
                    onClick={() =>
                      void work(
                        async () =>
                          setPreview(
                            await platform.previewLumaApi(
                              query.eventId,
                              sourceId,
                            ),
                          ),
                        "Luma API preview ready. Nothing has been applied.",
                      )
                    }
                  >
                    Preview from Luma API
                  </button>
                  <p className="field-hint">
                    The server needs LUMA_API_KEY and LUMA_CALENDAR_ID. Keys
                    stay off the browser.
                  </p>
                  <label>
                    Guest CSV
                    <input
                      type="file"
                      accept=".csv,text/csv"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          if (f.size > 300000) {
                            setError("CSV exceeds 300 KB.");
                            return;
                          }
                          void f.text().then(setCsv);
                          setPreview(null);
                        }
                      }}
                    />
                  </label>
                  <label>
                    CSV text
                    <textarea
                      rows={5}
                      value={csv}
                      placeholder={
                        "guest_id,name,email,status,checked_in\nguest-1,Example member,member@example.test,approved,false"
                      }
                      onChange={(e) => {
                        setCsv(e.target.value);
                        setPreview(null);
                      }}
                    />
                  </label>
                  <label className="check-label">
                    <input
                      type="checkbox"
                      checked={complete}
                      onChange={(e) => {
                        setComplete(e.target.checked);
                        setPreview(null);
                      }}
                    />
                    This is the complete roster. Missing imported guests will be
                    marked removed.
                  </label>
                  <button
                    className="button secondary"
                    disabled={busy || !query.eventId || !csv}
                    onClick={() =>
                      void work(
                        async () =>
                          setPreview(
                            await platform.previewCsv(
                              query.eventId!,
                              sourceId,
                              csv,
                              complete,
                            ),
                          ),
                        "CSV preview ready. Nothing has been applied.",
                      )
                    }
                  >
                    Preview CSV import
                  </button>
                  {preview && (
                    <div className="import-preview">
                      <h3>Review {preview.count} private guest records</h3>
                      <p>
                        {preview.complete
                          ? "Complete roster"
                          : "Partial import"}
                        . Registration and source check-in will stay separate
                        from confirmed attendance.
                      </p>
                      <ul>
                        {preview.guests.slice(0, 10).map((g) => (
                          <li key={g.sourceGuestId}>
                            {g.name} · {g.email ?? "No email"} · {g.status} ·
                            Source check-in: {g.sourceCheckedIn ? "yes" : "no"}
                          </li>
                        ))}
                      </ul>
                      {preview.count > 10 && (
                        <details>
                          <summary>
                            Review the remaining {preview.count - 10} guest
                            records
                          </summary>
                          <ul>
                            {preview.guests.slice(10).map((g) => (
                              <li key={g.sourceGuestId}>
                                {g.name} · {g.email ?? "No email"} · {g.status}{" "}
                                · Source check-in:{" "}
                                {g.sourceCheckedIn ? "yes" : "no"}
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}
                      <button
                        className="button"
                        disabled={busy || preview.applied}
                        onClick={() => void applyPreview()}
                      >
                        Apply reviewed import
                      </button>
                    </div>
                  )}
                </section>
              )}
              {data.registrations.length > 0 && (
                <section className="tool-panel">
                  <h2>
                    {owner ? "Selected event roster" : "Your event history"}
                  </h2>
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Person</th>
                          <th>Source / status</th>
                          <th>Check-in</th>
                          <th>Confirmation</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.registrations.map((r) => (
                          <tr key={r.id}>
                            <td>
                              {r.name}
                              {owner && r.email && <small>{r.email}</small>}
                            </td>
                            <td>
                              {r.source} / {r.status}
                              {r.removed ? " / Removed" : ""}
                            </td>
                            <td>
                              {r.sourceCheckedIn
                                ? "Source checked in"
                                : r.checkedIn
                                  ? "Local check-in"
                                  : "Not checked in"}
                            </td>
                            <td>
                              {r.confirmed
                                ? "Organizer confirmed"
                                : "Unconfirmed"}
                              {owner && !r.removed && (
                                <button
                                  disabled={busy}
                                  onClick={() =>
                                    void work(
                                      () =>
                                        platform.command({
                                          type: "confirm",
                                          registrationId: r.id,
                                          confirmed: !r.confirmed,
                                        }),
                                      "Attendance confirmation updated.",
                                    )
                                  }
                                >
                                  {r.confirmed
                                    ? "Withdraw confirmation"
                                    : "Confirm attendance"}
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {data.registrationNext && (
                    <button
                      onClick={() =>
                        changeQuery({
                          ...query,
                          registrationAfter: data.registrationNext,
                        })
                      }
                    >
                      Next registrations
                    </button>
                  )}
                </section>
              )}
            </>
          )}
        </>
      )}
    </main>
  );
}

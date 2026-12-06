import { eventTemplateIds, eventTemplates } from "../shared/event-templates.ts";
import { appearanceIds, appearances } from "../shared/appearance.ts";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  defaultConfig,
  moduleIds,
  modules,
  selectTemplate,
  templates,
  toggleModule,
  validateConfig,
  type CommunityConfig,
} from "../shared/community.ts";
import type { Access, Platform, SiteState } from "./platform/contracts.ts";
import { CommunityTools } from "./CommunityTools.tsx";

const steps = [
  "Starting template",
  "Your community",
  "Choose modules",
  "Connections",
  "Review and launch",
];
const connectorInfo = [
  {
    name: "Luma",
    kind: "Events and guest records",
    detail:
      "Review a CSV or fetch an event from your Luma calendar. Apply the private guest records in Events. Source check-in stays separate from confirmed attendance.",
  },
  {
    name: "AISEA",
    kind: "Member-selected profiles",
    detail:
      "Members can export a version 1 snapshot from an updated AISEA installation, then choose fields to import into their private profile.",
  },
  {
    name: "Malaysian.AI",
    kind: "Projects and contributions",
    detail:
      "Members can export a version 1 snapshot from an updated Malaysian.AI installation, then choose fields to import into their private profile.",
  },
];
export function App({
  platform,
  initial,
}: {
  platform: Platform;
  initial: CommunityConfig;
}) {
  const [config, setConfig] = useState(initial);
  const [saved, setSaved] = useState<SiteState | null>(null);
  const [access, setAccess] = useState<Access | null>(null);
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [showSite, setShowSite] = useState(false);
  const [email, setEmail] = useState("");
  const [secret, setSecret] = useState("");
  const [toolsView, setToolsView] = useState<
    "profile" | "events" | "members" | "directory" | null
  >(null);
  const [authRevision, setAuthRevision] = useState(0);
  const [workspaceDirty, setWorkspaceDirty] = useState(false);
  const updateWorkspaceDirty = useCallback((dirty: boolean) => {
    setWorkspaceDirty(dirty);
    if (!dirty)
      setError((current) =>
        current.startsWith("Save or discard your event entry") ? "" : current,
      );
  }, []);
  useEffect(() => {
    if (!workspaceDirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [workspaceDirty]);
  function canNavigate() {
    if (workspaceDirty) {
      setError(
        "Save or discard your event entry before leaving this workspace.",
      );
      return false;
    }
    setError("");
    return true;
  }
  function navigate(view: typeof toolsView, site = showSite) {
    if (!canNavigate()) return;
    setToolsView(view);
    setShowSite(site);
  }

  useEffect(() => {
    setNotice("");
    setError("");
  }, [toolsView]);
  useEffect(
    () =>
      platform.onAuthChange?.(() => {
        updateWorkspaceDirty(false);
        setAuthRevision((n) => n + 1);
      }),
    [platform],
  );
  const heading = useRef<HTMLHeadingElement>(null);
  const draftKey = `community-platform.draft.${platform.mode}.${platform.preset}.${location.host}`;
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const permissions = await platform.access();
        const state = await platform.load();
        if (!active) return;
        setAccess(permissions);
        if (permissions.authError) setError(permissions.authError);
        setSaved(state);
        if (state) setConfig(validateConfig(state.config, platform.preset));
        if (permissions.owner) {
          const draft = localStorage.getItem(draftKey);
          if (draft) {
            try {
              const local = JSON.parse(draft);
              if (local.baseRevision === (state?.revision ?? 0))
                setConfig(validateConfig(local.config, platform.preset));
              else
                setNotice(
                  "Newer backend settings were loaded. The older local draft was not applied.",
                );
            } catch {
              setNotice(
                "The old local draft could not be read. Your backend settings are unchanged.",
              );
            }
          }
        }
        if (platform.mode === "connected" && !permissions.owner)
          setShowSite(true);
      } catch (e) {
        if (active) setError(message(e));
      }
    })();
    return () => {
      active = false;
    };
  }, [platform, draftKey, authRevision]);
  function edit(next: CommunityConfig) {
    setConfig(next);
    setNotice("");
    try {
      localStorage.setItem(
        draftKey,
        JSON.stringify({ config: next, baseRevision: saved?.revision ?? 0 }),
      );
    } catch {
      setNotice(
        "Browser storage is unavailable. Use Save draft to keep your settings.",
      );
    }
  }
  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await work();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  function go(next: number) {
    setError("");
    setStep(next);
    requestAnimationFrame(() => heading.current?.focus());
  }
  async function save(publish: boolean) {
    await run(async () => {
      const state = await platform.save(
        validateConfig(config, platform.preset),
        saved?.revision ?? 0,
        publish,
      );
      setSaved(state);
      setConfig(state.config);
      try {
        localStorage.removeItem(draftKey);
      } catch {
        /* Backend save already completed. */
      }
      setNotice(
        publish
          ? platform.mode === "preview"
            ? "Preview saved on this browser. No site was deployed."
            : "Your community settings are published."
          : "Draft saved. Existing published settings stay unchanged.",
      );
    });
  }
  function download() {
    try {
      const blob = new Blob(
        [
          JSON.stringify(validateConfig(config, platform.preset), null, 2) +
            "\n",
        ],
        { type: "application/json" },
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "community.config.json";
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(message(e));
    }
  }
  const owner = access?.owner ?? false;
  return (
    <div
      className="shell"
      style={{ "--community-accent": config.accent } as React.CSSProperties}
    >
      <header className="topbar">
        <a
          href="#"
          className="wordmark"
          onClick={(e) => {
            e.preventDefault();
            navigate(null, false);
          }}
        >
          <span className="brandmark" aria-hidden="true">
            c
          </span>
          community<span className="wordmark-light"> / platform</span>
        </a>
        <div className="top-actions">
          <span className="preset-badge">
            {platform.preset === "supabase" ? "Supabase" : "Convex + Clerk"}
          </span>
          <span className="mode-badge">
            {platform.mode === "preview"
              ? "Local preview"
              : "Connected backend"}
          </span>
          {owner && (
            <button
              className="text-button"
              onClick={() => {
                navigate(null, !showSite);
              }}
            >
              {showSite ? "Back to setup" : "Preview site"}{" "}
              <span aria-hidden="true">↗</span>
            </button>
          )}
        </div>
      </header>
      {access && access.initialized && (
        <nav className="community-nav" aria-label="Community tools">
          <button
            onClick={() => {
              navigate(null, true);
            }}
          >
            Community home
          </button>
          {config.modules.includes("profiles") && (
            <>
              <button onClick={() => navigate("directory")}>Members</button>
              <button onClick={() => navigate("profile")}>My profile</button>
            </>
          )}
          {config.modules.includes("events") && (
            <button onClick={() => navigate("events")}>Events</button>
          )}
          {owner && (
            <>
              <button onClick={() => navigate("members")}>
                Membership review
              </button>
              <button
                onClick={() => {
                  navigate(null, false);
                }}
              >
                Site setup
              </button>
            </>
          )}
          {access.signedIn && platform.mode === "connected" && (
            <button
              onClick={() =>
                void run(async () => {
                  if (!canNavigate()) return;
                  await platform.signOut();
                  setToolsView(null);
                  setShowSite(true);
                })
              }
            >
              Sign out
            </button>
          )}
        </nav>
      )}
      {platform.mode === "preview" && (
        <div className="preview-note">
          Try the setup on this browser. No accounts, emails, or external
          connections are created.
        </div>
      )}
      {error && (
        <div role="alert" className="alert error">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="alert notice">
          {notice}
        </div>
      )}
      {!access && !error && (
        <main className="loading" role="status">
          Loading your community…
        </main>
      )}
      {access && !owner && (
        <section
          className="access-panel"
          aria-label="Member and organizer access"
        >
          <div>
            <span className="eyebrow">Member and organizer access</span>
            <h2>
              {access.initialized
                ? access.signedIn
                  ? "You are signed in"
                  : "Sign in to your community"
                : "Connect your owner account"}
            </h2>
            <p>
              {access.initialized && access.signedIn
                ? "Membership and public profile sharing remain your choice."
                : access.initialized
                  ? "Use your email to join or manage your member profile."
                  : "A verified account and the installation secret are needed for first-time owner setup."}
            </p>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                const info = await platform.signIn(email);
                if (info) setNotice(info);
              });
            }}
          >
            {!access.signedIn && platform.preset === "supabase" && (
              <label>
                Email
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  required
                />
              </label>
            )}
            {!access.signedIn && (
              <button disabled={busy} className="button secondary">
                Sign in
              </button>
            )}
          </form>
          {access.signedIn && !access.initialized && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => {
                  await platform.bootstrap(secret);
                  setSecret("");
                  setAccess(await platform.access());
                  setShowSite(false);
                });
              }}
            >
              <label>
                Installation secret
                <input
                  type="password"
                  value={secret}
                  onChange={(e) => setSecret(e.target.value)}
                  autoComplete="off"
                  required
                />
              </label>
              <button disabled={busy} className="button">
                Set up owner access
              </button>
            </form>
          )}
          {access.signedIn && !access.initialized && (
            <button
              className="text-button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  if (!canNavigate()) return;
                  await platform.signOut();
                  location.reload();
                })
              }
            >
              Sign out
            </button>
          )}
        </section>
      )}
      {access && toolsView ? (
        <CommunityTools
          key={`${toolsView}.${authRevision}`}
          platform={platform}
          owner={owner}
          signedIn={access.signedIn}
          config={config}
          view={toolsView}
          onWorkspaceDirty={updateWorkspaceDirty}
        />
      ) : access && (showSite || !owner) ? (
        <SitePreview
          config={config}
          example={owner && platform.mode === "preview"}
          published={saved?.published ?? false}
        />
      ) : (
        owner && (
          <div className="workspace">
            <aside className="sidebar">
              <span className="eyebrow">Make it your own</span>
              <h1>
                A home for
                <br />
                your community.
              </h1>
              <p>
                Start with what you need.
                <br />
                Keep control as you grow.
              </p>
              <ol className="steps">
                {steps.map((title, i) => (
                  <li key={title}>
                    <button
                      aria-current={i === step ? "step" : undefined}
                      onClick={() => go(i)}
                    >
                      <span className="step-number">
                        {i < step ? "✓" : i + 1}
                      </span>
                      {title}
                    </button>
                  </li>
                ))}
              </ol>
              <div className="sidebar-footer">
                <span className="status-dot" />
                {platform.mode === "preview"
                  ? "Saved drafts stay on this browser"
                  : "Your own database. Your own settings."}
              </div>
            </aside>
            <main className="wizard">
              <div className="section-kicker">SETUP / 0{step + 1}</div>
              <h2 ref={heading} tabIndex={-1}>
                {
                  [
                    "Choose your community's look.",
                    "Tell us about your community.",
                    "Choose what belongs here.",
                    "Bring your history with you.",
                    "Make yourself at home.",
                  ][step]
                }
              </h2>
              <p className="lead">
                {
                  [
                    "Choose a look. Then choose how your community comes together.",
                    "These details appear on your site. Set the rules that fit your members.",
                    "Modules shape the site. Your settings stay in place when a module is off.",
                    "Your community can launch without an external connection.",
                    "Review your choices. Save a draft or publish your community settings.",
                  ][step]
                }
              </p>
              {step === 0 && (
                <div className="starting-choices">
                  <div
                    className="appearance-grid"
                    role="group"
                    aria-label="Visual style"
                  >
                    {appearanceIds.map((id) => (
                      <button
                        key={id}
                        className={`appearance-card ${(config.appearance ?? "studio") === id ? "selected" : ""}`}
                        aria-pressed={(config.appearance ?? "studio") === id}
                        aria-label={`Use ${appearances[id].title} style`}
                        onClick={() =>
                          edit({
                            ...config,
                            appearance: id,
                            accent: appearances[id].accent,
                          })
                        }
                      >
                        <img
                          src={appearances[id].image}
                          alt=""
                          width="960"
                          height="540"
                        />
                        <span className="appearance-copy">
                          <strong>{appearances[id].title}</strong>
                          <span className="radio-dot" aria-hidden="true" />
                        </span>
                        <small>{appearances[id].description}</small>
                      </button>
                    ))}
                  </div>
                  <div className="choice-heading">
                    <h3>A starting structure</h3>
                    <p>You can change these modules later.</p>
                  </div>
                  <div className="template-grid">
                    {Object.entries(templates).map(([id, template]) => (
                      <button
                        key={id}
                        className={`template-card ${config.template === id ? "selected" : ""}`}
                        aria-pressed={config.template === id}
                        onClick={() =>
                          edit(
                            selectTemplate(
                              config,
                              id as CommunityConfig["template"],
                            ),
                          )
                        }
                      >
                        <div className="template-copy">
                          <div className="card-top">
                            <span className="eyebrow">
                              {id === "build-group"
                                ? "Build together"
                                : "Meet and share"}
                            </span>
                            <span className="radio-dot" />
                          </div>
                          <h3>{template.title}</h3>
                          <p>{template.description}</p>
                          <div className="tag-row">
                            {template.modules.map((m) => (
                              <span key={m}>{modules[m].title}</span>
                            ))}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {step === 1 && (
                <div className="fields">
                  <label>
                    Community name
                    <input
                      value={config.name}
                      maxLength={80}
                      onChange={(e) =>
                        edit({ ...config, name: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    What brings your members together?
                    <textarea
                      rows={3}
                      maxLength={1000}
                      value={config.description}
                      onChange={(e) =>
                        edit({ ...config, description: e.target.value })
                      }
                    />
                  </label>
                  <div className="field-row">
                    <label>
                      Language for dates
                      <select
                        value={config.language}
                        onChange={(e) =>
                          edit({ ...config, language: e.target.value })
                        }
                      >
                        <option value="en">English</option>
                        <option value="ms">Bahasa Melayu</option>
                      </select>
                    </label>
                    <label>
                      Time zone
                      <input
                        value={config.timezone}
                        onChange={(e) =>
                          edit({ ...config, timezone: e.target.value })
                        }
                        list="timezones"
                      />
                      <datalist id="timezones">
                        <option value="Asia/Kuala_Lumpur" />
                        <option value="Asia/Singapore" />
                        <option value="Asia/Bangkok" />
                        <option value="Asia/Jakarta" />
                        <option value="UTC" />
                      </datalist>
                    </label>
                  </div>
                  <div className="field-row">
                    <label>
                      Accent colour
                      <input
                        type="color"
                        value={config.accent}
                        onChange={(e) =>
                          edit({ ...config, accent: e.target.value })
                        }
                      />
                    </label>
                    <label>
                      Membership rule
                      <select
                        value={config.membership}
                        onChange={(e) =>
                          edit({
                            ...config,
                            membership: e.target
                              .value as CommunityConfig["membership"],
                          })
                        }
                      >
                        <option value="open">Open to verified members</option>
                        <option value="approval">Organizer approval</option>
                        <option value="invite">By invitation</option>
                      </select>
                    </label>
                  </div>
                  <label>
                    Profile questions
                    <span className="field-hint">
                      One question per line. These are your community's starting
                      questions.
                    </span>
                    <textarea
                      rows={4}
                      value={config.profileQuestions.join("\n")}
                      onChange={(e) =>
                        edit({
                          ...config,
                          profileQuestions: e.target.value.split("\n"),
                        })
                      }
                    />
                  </label>
                </div>
              )}
              {step === 2 && (
                <div className="module-list">
                  {moduleIds.map((id) => (
                    <label className="module-card" key={id}>
                      <div>
                        <h3>{modules[id].title}</h3>
                        <p>{modules[id].description}</p>
                        <small>
                          {modules[id].stage}
                          {modules[id].dependsOn.length > 0
                            ? ` · Needs ${modules[id].dependsOn.map((d) => modules[d].title).join(", ")}`
                            : ""}
                        </small>
                      </div>
                      <input
                        type="checkbox"
                        role="switch"
                        checked={config.modules.includes(id)}
                        onChange={(e) =>
                          edit(toggleModule(config, id, e.target.checked))
                        }
                        aria-label={modules[id].title}
                      />
                    </label>
                  ))}
                  {config.modules.includes("events") && (
                    <fieldset className="event-template-options">
                      <legend>Event templates available to organizers</legend>
                      <p>
                        Choose starting formats. Custom events stay available.
                        Enable the optional modules above to use their tools.
                      </p>
                      {eventTemplateIds.map((id) => (
                        <label className="module-option" key={id}>
                          <div>
                            <strong>{eventTemplates[id].title}</strong>
                            <small>{eventTemplates[id].description}</small>
                          </div>
                          <input
                            type="checkbox"
                            checked={(
                              config.eventTemplates ?? eventTemplateIds
                            ).includes(id)}
                            onChange={(e) =>
                              edit({
                                ...config,
                                eventTemplates: e.target.checked
                                  ? [
                                      ...(config.eventTemplates ??
                                        eventTemplateIds),
                                      id,
                                    ]
                                  : (
                                      config.eventTemplates ?? eventTemplateIds
                                    ).filter((t) => t !== id),
                              })
                            }
                            aria-label={`Offer ${eventTemplates[id].title}`}
                          />
                        </label>
                      ))}
                    </fieldset>
                  )}
                  {config.modules.includes("projects") &&
                    !config.modules.includes("events") && (
                      <p className="fine-print">
                        Project records currently live in event spaces. Enable
                        Events to add or view them.
                      </p>
                    )}
                  <p className="fine-print">
                    Profiles, events, and profile exchange now have member
                    tools. Email delivery is still planned.
                  </p>
                </div>
              )}
              {step === 3 && (
                <div className="connector-list">
                  {connectorInfo.map((c, i) => (
                    <article className="connector-card" key={c.name}>
                      <span className="connector-icon" aria-hidden="true">
                        {["L", "A", "M"][i]}
                      </span>
                      <div>
                        <h3>{c.name}</h3>
                        <span className="eyebrow">{c.kind}</span>
                        <p>{c.detail}</p>
                      </div>
                      <span className="planned-badge">
                        {c.name === "Luma"
                          ? "Available in Events"
                          : "Snapshot files"}
                      </span>
                    </article>
                  ))}
                  <div className="principle-note">
                    <h3>You choose what moves.</h3>
                    <p>
                      Imports do not publish profiles, subscribe guests, or send
                      email. Members will choose the profile fields they share.
                    </p>
                  </div>
                </div>
              )}
              {step === 4 && (
                <div className="review">
                  <dl>
                    <div>
                      <dt>Community</dt>
                      <dd>{config.name}</dd>
                    </div>
                    <div>
                      <dt>Starting template</dt>
                      <dd>{templates[config.template].title}</dd>
                    </div>
                    <div>
                      <dt>Backend</dt>
                      <dd>
                        {platform.preset === "supabase"
                          ? "Supabase + Supabase Auth"
                          : "Convex + Clerk"}
                      </dd>
                    </div>
                    <div>
                      <dt>Membership</dt>
                      <dd>
                        {
                          {
                            open: "Open to verified members",
                            approval: "Organizer approval",
                            invite: "By invitation",
                          }[config.membership]
                        }
                      </dd>
                    </div>
                    <div>
                      <dt>Selected modules</dt>
                      <dd>
                        {config.modules
                          .map((m) => modules[m].title)
                          .join(", ") || "Core only"}
                      </dd>
                    </div>
                    <div>
                      <dt>Visual style</dt>
                      <dd>
                        {appearances[config.appearance ?? "studio"].title}
                      </dd>
                    </div>
                    <div>
                      <dt>External connections</dt>
                      <dd>None</dd>
                    </div>
                  </dl>
                  <p className="principle-note">
                    {platform.mode === "preview"
                      ? "You are in local preview. Publishing here saves a preview on this browser. Connect your backend before opening a real site."
                      : "Publishing opens the community site with the selected membership rules and modules."}
                  </p>
                  <button
                    className="button"
                    disabled={busy}
                    onClick={() => void save(true)}
                  >
                    {busy
                      ? "Saving…"
                      : platform.mode === "preview"
                        ? "Save local preview"
                        : "Publish community settings"}{" "}
                    <span aria-hidden="true">↗</span>
                  </button>
                  <button className="text-button" onClick={download}>
                    Download settings
                  </button>
                </div>
              )}
              <footer className="wizard-footer">
                <button
                  className="text-button"
                  disabled={step === 0 || busy}
                  onClick={() => go(step - 1)}
                >
                  ← Back
                </button>
                <span className="footer-spacer" />
                <button
                  className="text-button"
                  disabled={busy}
                  onClick={() => void save(false)}
                >
                  Save draft
                </button>
                {step < steps.length - 1 && (
                  <button
                    className="button"
                    disabled={busy}
                    onClick={() => {
                      try {
                        validateConfig(config);
                        go(step + 1);
                      } catch (e) {
                        setError(message(e));
                      }
                    }}
                  >
                    Continue <span aria-hidden="true">→</span>
                  </button>
                )}
              </footer>
            </main>
            <aside className="live-panel">
              <span className="eyebrow">Your community, taking shape</span>
              <div className="mini-browser">
                <div className="browser-bar">
                  <i />
                  <i />
                  <i />
                  <span>your-community</span>
                </div>
                <SitePreview
                  config={config}
                  example
                  compact
                  published={false}
                />
              </div>
              <p className="live-caption">
                Example content. Your real site starts empty.
              </p>
              <div className="local-first">
                <span aria-hidden="true">◌</span>
                <div>
                  <h3>Locally led. Open by design.</h3>
                  <p>
                    Your community keeps its own settings and records.
                    Connections stay optional.
                  </p>
                </div>
              </div>
            </aside>
          </div>
        )
      )}
      <footer className="page-footer">
        Built for communities that build things.
        <span>Setup foundation · v0.1.0-dev</span>
      </footer>
    </div>
  );
}
function message(e: unknown) {
  return e instanceof Error ? e.message : "The operation failed. Try again.";
}
function SitePreview({
  config,
  example,
  compact = false,
  published,
}: {
  config: CommunityConfig;
  example: boolean;
  compact?: boolean;
  published: boolean;
}) {
  if (!example && !published)
    return (
      <main className="site-home">
        <span className="eyebrow">Community platform</span>
        <h1>This community is getting ready.</h1>
        <p>The organizers have not published the site yet.</p>
      </main>
    );
  return (
    <div
      className={`site-home ${compact ? "compact" : ""}`}
      data-appearance={config.appearance ?? "studio"}
    >
      <nav className="site-nav">
        <strong>{config.name}</strong>
        <span>Community home</span>
      </nav>
      <img
        className="community-cover"
        src={appearances[config.appearance ?? "studio"].image}
        alt=""
        width="960"
        height="540"
      />
      <div className="site-hero">
        <span className="eyebrow">A place to build, together</span>
        <h1>{config.name}</h1>
        <p>{config.description}</p>
        <span className="community-rule">
          {
            {
              open: "Open to verified members",
              approval: "Join with organizer approval",
              invite: "Membership by invitation",
            }[config.membership]
          }
        </span>
      </div>
      {config.modules.includes("events") && (
        <section className="site-section">
          <div className="section-title">
            <h2>Meet and share</h2>
            <span>Events</span>
          </div>
          {example ? (
            <div className="sample-event">
              <div className="date-tile">
                NEXT<span>01</span>
              </div>
              <div>
                <h3>Monthly build night</h3>
                <p>
                  Bring your work. Ask a question. Meet your next collaborator.
                </p>
                <small>Example event</small>
              </div>
            </div>
          ) : (
            <p>Open Events in the community menu to see published sessions.</p>
          )}
        </section>
      )}
      {config.modules.includes("projects") && (
        <section className="site-section">
          <div className="section-title">
            <h2>Made by members</h2>
            <span>Projects</span>
          </div>
          <div className="sample-project">
            <span className="project-symbol" aria-hidden="true">
              ✳
            </span>
            <h3>
              {example
                ? "What are you working on?"
                : "Projects start with your members."}
            </h3>
            <p>
              {example
                ? "Share a project and find people who can help."
                : "Member projects will appear here."}
            </p>
            {example && <small>Example content</small>}
          </div>
        </section>
      )}
      {config.modules.includes("profiles") && (
        <section className="site-section">
          <h2>Get to know each other</h2>
          <p>
            {config.profileQuestions[0] ??
              "Share what you would like to build."}
          </p>
        </section>
      )}
    </div>
  );
}

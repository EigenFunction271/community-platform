import { useCallback, useEffect, useState } from "react";
import {
  Link,
  NavLink,
  Outlet,
  useBlocker,
  useLocation,
  useNavigate,
  useOutletContext,
} from "react-router";
import type { CommunityConfig } from "@openforum/core";
import fileConfig from "../../../community.config.json" with { type: "json" };
import { moduleIds, modules, registry, validateConfig } from "./modules.ts";
import type { Access, Platform, SiteState } from "./platform/contracts.ts";

const connectorInfo = [
  {
    name: "Luma",
    kind: "Events and guest records",
    detail:
      "Review a CSV or fetch an event from your Luma calendar. Apply the private guest records in Events. Source check-in stays separate from confirmed attendance.",
    badge: "Available in Events",
  },
  {
    name: "AISEA",
    kind: "Member-selected profiles",
    detail:
      "Members can export a version 1 snapshot from an updated AISEA installation, then choose fields to import into their private profile.",
    badge: "Snapshot files",
  },
  {
    name: "Malaysian.AI",
    kind: "Projects and contributions",
    detail:
      "Members can export a version 1 snapshot from an updated Malaysian.AI installation, then choose fields to import into their private profile.",
    badge: "Snapshot files",
  },
  {
    name: "Telegram",
    kind: "Group chat, linked members only",
    detail:
      "A bot in your group reads messages from members who linked their account and takes /working_on updates. Needs a bot token and the telegram Edge Function.",
    badge: "Telegram module",
  },
  {
    name: "Discord",
    kind: "Slash command",
    detail:
      "Members post with /working-on. No message reading. Needs a Discord application and the discord Edge Function.",
    badge: "Discord module",
  },
  {
    name: "WhatsApp",
    kind: "Weekly check-in and group exports",
    detail:
      "The Cloud API sends linked members a weekly template message and replies become updates. Group history comes from .txt exports. Needs a Meta business number.",
    badge: "WhatsApp modules",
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
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [secret, setSecret] = useState("");
  const { pathname } = useLocation();
  const routerNavigate = useNavigate();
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
  const dirtyMessage =
    "Save or discard your event entry before leaving this workspace.";
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      workspaceDirty && currentLocation.pathname !== nextLocation.pathname,
  );
  useEffect(() => {
    if (blocker.state !== "blocked") return;
    setError(dirtyMessage);
    blocker.reset();
  }, [blocker]);
  function canNavigate() {
    if (workspaceDirty) {
      setError(dirtyMessage);
      return false;
    }
    setError("");
    return true;
  }

  useEffect(() => {
    setNotice("");
    setError((current) =>
      current === dirtyMessage || current === access?.authError ? current : "",
    );
  }, [pathname]);
  useEffect(
    () =>
      platform.onAuthChange?.(() => {
        updateWorkspaceDirty(false);
        setAuthRevision((n) => n + 1);
      }),
    [platform],
  );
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
        if (state) setConfig(validateConfig(state.config));
      } catch (e) {
        if (active) setError(message(e));
      }
    })();
    return () => {
      active = false;
    };
  }, [platform, authRevision]);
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
  const owner = access?.owner ?? false;
  return (
    <div
      className="shell"
      style={
        {
          "--community-accent": config.accent,
          "--accent": config.accent,
        } as React.CSSProperties
      }
    >
      <header className="topbar">
        <div className="topbar-row">
          <Link to={owner ? "/setup" : "/"} className="wordmark">
            <span className="brandmark" aria-hidden="true">
              {(config.name.trim()[0] ?? "c").toUpperCase()}
            </span>
            <span className="wordmark-name">
              {config.name.trim() || "community"}
            </span>
          </Link>
          <div className="top-actions">
            <span className="preset-badge">Supabase</span>
            <span className="mode-badge">
              {platform.mode === "preview"
                ? "Local preview"
                : "Connected backend"}
            </span>
            {owner && (
              <Link
                className="pill-link"
                to={pathname === "/setup" ? "/" : "/setup"}
              >
                {pathname === "/setup" ? "Open community" : "Back to setup"}{" "}
                <span aria-hidden="true">↗</span>
              </Link>
            )}
          </div>
        </div>
        {access && access.initialized && (
          <nav className="community-nav" aria-label="Community tools">
            {config.modules.includes("profiles") && (
              <>
                <NavLink to="/members">Members</NavLink>
                <NavLink to="/profile">My profile</NavLink>
              </>
            )}
            {config.modules.includes("events") && (
              <NavLink to="/events">Events</NavLink>
            )}
            {config.modules.includes("engagement") && (
              <NavLink to="/engagement">Working on</NavLink>
            )}
            {owner && (
              <>
                <NavLink to="/membership">Membership review</NavLink>
                <NavLink to="/setup">Site setup</NavLink>
              </>
            )}
            {access.signedIn && platform.mode === "connected" && (
              <button
                onClick={() =>
                  void run(async () => {
                    if (!canNavigate()) return;
                    await platform.signOut();
                    void routerNavigate("/");
                  })
                }
              >
                Sign out
              </button>
            )}
          </nav>
        )}
      </header>
      {platform.mode === "preview" && (
        <div className="preview-note">
          Local preview of community.config.json. No accounts, emails, or
          external connections are created.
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
            {!access.signedIn && (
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
                  void routerNavigate("/setup");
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
      {access && (
        <Outlet
          context={
            {
              platform,
              config,
              saved,
              access,
              owner,
              authRevision,
              onWorkspaceDirty: updateWorkspaceDirty,
            } satisfies CommunityContext
          }
        />
      )}
      <footer className="page-footer">
        Built for communities that build things.
        <span>Setup foundation · v0.1.0-dev</span>
      </footer>
    </div>
  );
}
export type CommunityContext = {
  platform: Platform;
  config: CommunityConfig;
  saved: SiteState | null;
  access: Access;
  owner: boolean;
  authRevision: number;
  onWorkspaceDirty: (dirty: boolean) => void;
};
export const useCommunity = () => useOutletContext<CommunityContext>();

// Settings live in community.config.json. Agents change the file and publish it with
// `npm run config:apply`; this page only shows what is on.
export function SetupOverview() {
  const { platform, config, saved } = useCommunity();
  let fileError = "";
  let drift = false;
  try {
    const file = validateConfig(fileConfig);
    const same = (a: CommunityConfig, b: CommunityConfig) =>
      JSON.stringify(a, Object.keys(a).sort()) ===
      JSON.stringify(b, Object.keys(b).sort());
    drift = !saved || !same(file, validateConfig(saved.config));
  } catch (e) {
    fileError = message(e);
  }
  const on = new Set(registry.enabled(config).map((m) => m.id));
  return (
    <main className="wizard overview">
      <div className="section-kicker">SITE SETUP</div>
      <h2>Modules and integrations</h2>
      <p className="lead">
        Settings live in <code>community.config.json</code>. To change them,
        have your coding agent edit the file and run{" "}
        <code>npm run config:check</code>, then{" "}
        <code>npm run config:apply</code>. The agent guide is{" "}
        <code>docs/quickstart/agent.md</code>.
      </p>
      {fileError ? (
        <p className="alert error">
          community.config.json is invalid: {fileError}
        </p>
      ) : (
        drift &&
        platform.mode === "connected" && (
          <p className="alert notice">
            {saved
              ? "This deploy’s community.config.json differs from the published settings. Run npm run config:apply."
              : "No settings are published yet. Run npm run config:apply to open the community."}
          </p>
        )
      )}
      <div className="review">
        <dl>
          <div>
            <dt>Community</dt>
            <dd>{config.name}</dd>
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
            <dt>Backend</dt>
            <dd>
              {platform.mode === "preview"
                ? "Local preview. Nothing is deployed"
                : "Supabase + Supabase Auth"}
            </dd>
          </div>
        </dl>
      </div>
      <h3 className="overview-heading">Modules</h3>
      <div className="module-list">
        {moduleIds.map((id) => (
          <div className={`module-card ${on.has(id) ? "on" : ""}`} key={id}>
            <div>
              <h3>{modules[id].title}</h3>
              <p>{modules[id].description}</p>
              <small>
                <code>{id}</code>
                {modules[id].dependsOn.length > 0
                  ? ` · Needs ${modules[id].dependsOn.map((d) => modules[d].title).join(", ")}`
                  : ""}
              </small>
            </div>
            <span className="planned-badge">{on.has(id) ? "On" : "Off"}</span>
          </div>
        ))}
      </div>
      <h3 className="overview-heading">Integrations</h3>
      <div className="connector-list">
        {connectorInfo.map((c) => (
          <article className="connector-card" key={c.name}>
            <span className="connector-icon" aria-hidden="true">
              {c.name[0]}
            </span>
            <div>
              <h3>{c.name}</h3>
              <span className="eyebrow">{c.kind}</span>
              <p>{c.detail}</p>
            </div>
            <span className="planned-badge">{c.badge}</span>
          </article>
        ))}
      </div>
    </main>
  );
}
function message(e: unknown) {
  return e instanceof Error ? e.message : "The operation failed. Try again.";
}

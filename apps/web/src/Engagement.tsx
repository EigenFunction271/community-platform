import { useCallback, useEffect, useState } from "react";
import {
  exportSenders,
  parseWhatsAppExport,
  similarMembers,
  type ChatLink,
  type EngagementCommand,
  type EngagementState,
  type ExportMessage,
  type Signal,
} from "@openforum/engagement";
import { useCommunity } from "./App.tsx";
import { initials } from "./CommunityTools.tsx";

const sourceName: Record<Signal["source"], string> = {
  web: "Website",
  telegram: "Telegram",
  discord: "Discord",
  whatsapp: "WhatsApp",
  "whatsapp-export": "WhatsApp export",
};
const kindName: Record<Signal["kind"], string> = {
  self_reported: "Self-reported",
  inferred: "Summarised from chat",
  verified: "Verified",
};
const chats = [
  {
    source: "telegram",
    module: "telegram",
    how: "Send /link CODE to the community bot in a private chat.",
  },
  {
    source: "discord",
    module: "discord",
    how: "Run /link CODE in any channel the bot is in. Only you see the reply.",
  },
  {
    source: "whatsapp",
    module: "whatsapp-checkin",
    how: "Send LINK CODE to the community WhatsApp number.",
  },
] as const;
const when = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
  });

export function Engagement() {
  const { platform, config, owner } = useCommunity();
  const [state, setState] = useState<EngagementState | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState("");
  const [visibility, setVisibility] = useState<"members" | "private">(
    "members",
  );
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [claim, setClaim] = useState("");
  const [upload, setUpload] = useState<ExportMessage[] | null>(null);
  const on = (id: string) => config.modules.includes(id);

  const reload = useCallback(
    () =>
      platform.engagement().then(setState, (e: Error) => setError(e.message)),
    [platform],
  );
  useEffect(() => void reload(), [reload]);

  async function work(fn: () => Promise<string | void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const message = await fn();
      if (message) setNotice(message);
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "That did not work.");
    } finally {
      setBusy(false);
    }
  }
  const send = (c: EngagementCommand, message?: string) =>
    work(async () => {
      await platform.engagementCommand(c);
      return message;
    });

  if (!state)
    return (
      <main className="community-tools">
        {error ? (
          <p className="alert error">{error}</p>
        ) : (
          <p role="status">Loading…</p>
        )}
      </main>
    );
  const similar = similarMembers(state.mine, state.community);
  const linked = (source: ChatLink["source"]) =>
    state.links.find((l) => l.source === source);
  const claimed = new Set(
    state.owner?.exportNames.map((n) => n.name.toLowerCase()),
  );

  return (
    <main
      className="community-tools engagement"
      inert={busy ? true : undefined}
    >
      <div className="section-kicker">YOUR COMMUNITY</div>
      <h1>Who’s working on what</h1>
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
      {!state.joined && (
        <section className="tool-panel">
          <h2>Join to share what you’re working on</h2>
          <p>Updates are for members. Nothing is shared until you post it.</p>
          <button
            className="button"
            onClick={() =>
              void work(async () => {
                await platform.command({ type: "join" });
              })
            }
          >
            Join community
          </button>
        </section>
      )}
      {state.joined && (
        <div className="engagement-grid">
          <div>
            <form
              className="tool-panel fields"
              onSubmit={(e) => {
                e.preventDefault();
                void work(async () => {
                  await platform.engagementCommand({
                    type: "post",
                    summary,
                    visibility,
                  });
                  setSummary("");
                  return "Update posted.";
                });
              }}
            >
              <label>
                What are you working on?
                <textarea
                  required
                  maxLength={500}
                  value={summary}
                  placeholder="e.g. Fine-tuning a Malay speech model; looking for a clean dataset"
                  onChange={(e) => setSummary(e.target.value)}
                />
              </label>
              <div className="tool-actions">
                <select
                  aria-label="Who sees this"
                  value={visibility}
                  onChange={(e) =>
                    setVisibility(e.target.value as typeof visibility)
                  }
                >
                  <option value="members">Members can see this</option>
                  <option value="private">Only me</option>
                </select>
                <button className="button" disabled={busy}>
                  Post update
                </button>
              </div>
            </form>

            <section className="tool-panel">
              <h2>This month in the community</h2>
              {state.community.length === 0 && (
                <p>No shared updates yet. Yours can be the first.</p>
              )}
              <ul className="signal-list">
                {state.community.map((s) => (
                  <li key={s.id} className="signal">
                    <span className="avatar" aria-hidden="true">
                      {initials(s.memberName)}
                    </span>
                    <div>
                      <strong>{s.mine ? "You" : s.memberName}</strong>
                      <p>{s.summary}</p>
                      <small className="provenance">
                        {when(s.createdAt)} · {sourceName[s.source]} ·{" "}
                        <span className={`badge kind-${s.kind}`}>
                          {kindName[s.kind]}
                        </span>
                      </small>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          <div>
            <section className="tool-panel">
              <h2>People working on similar things</h2>
              {similar.length === 0 ? (
                <p>Post an update to see who overlaps with you.</p>
              ) : (
                <ul className="signal-list">
                  {similar.map((m) => (
                    <li key={m.key} className="signal">
                      <span className="avatar" aria-hidden="true">
                        {initials(m.memberName)}
                      </span>
                      <div>
                        <strong>{m.memberName}</strong>
                        <span className="chips">
                          {m.shared.slice(0, 4).map((w) => (
                            <span key={w}>{w}</span>
                          ))}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="tool-panel">
              <h2>Your updates</h2>
              {state.mine.length === 0 && <p>Nothing yet.</p>}
              <ul className="signal-list">
                {state.mine.map((s) => (
                  <li key={s.id}>
                    <p>{s.summary}</p>
                    <small className="provenance">
                      {when(s.createdAt)} · {sourceName[s.source]} ·{" "}
                      <span className={`badge kind-${s.kind}`}>
                        {kindName[s.kind]}
                      </span>{" "}
                      ·{" "}
                      {s.visibility === "members"
                        ? "Members can see this"
                        : "Only you can see this"}
                    </small>
                    <span className="tool-actions">
                      <button
                        className="text-button"
                        onClick={() =>
                          void send({
                            type: "share",
                            id: s.id,
                            visibility:
                              s.visibility === "members"
                                ? "private"
                                : "members",
                          })
                        }
                      >
                        {s.visibility === "members"
                          ? "Make private"
                          : "Share with members"}
                      </button>
                      <button
                        className="text-button"
                        onClick={() =>
                          void send(
                            { type: "retract", id: s.id },
                            "Update removed.",
                          )
                        }
                      >
                        Remove
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            </section>

            {(chats.some((c) => on(c.module)) || on("whatsapp-export")) && (
              <section className="tool-panel">
                <h2>Linked chat accounts</h2>
                <p>
                  Only linked accounts are read. Chat summaries stay private to
                  you until you share them. Explicit /working_on updates and
                  WhatsApp text replies are shared with members. Unlink any time
                  and waiting messages are deleted.
                </p>
                {chats
                  .filter((c) => on(c.module))
                  .map((c) => {
                    const l = linked(c.source);
                    return (
                      <div className="link-row" key={c.source}>
                        <strong>{sourceName[c.source]}</strong>
                        {l ? (
                          <>
                            <span>Linked as {l.name}</span>
                            <button
                              className="text-button"
                              onClick={() =>
                                void work(async () => {
                                  await platform.engagementCommand({
                                    type: "unlink",
                                    source: c.source,
                                  });
                                  setCodes((current) => ({
                                    ...current,
                                    [c.source]: "",
                                  }));
                                  return "Unlinked.";
                                })
                              }
                            >
                              Unlink
                            </button>
                          </>
                        ) : (
                          <>
                            {codes[c.source] && (
                              <span>
                                Code <code>{codes[c.source]}</code> (15
                                minutes). {c.how}
                              </span>
                            )}
                            <button
                              className="button secondary"
                              onClick={() =>
                                void work(async () => {
                                  const { code } =
                                    await platform.engagementCommand({
                                      type: "link-code",
                                      source: c.source,
                                    });
                                  setCodes({ ...codes, [c.source]: code! });
                                })
                              }
                            >
                              {codes[c.source]
                                ? "Get a new link code"
                                : "Get a link code"}
                            </button>
                          </>
                        )}
                      </div>
                    );
                  })}
                {on("whatsapp-export") && (
                  <form
                    className="link-row"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void send(
                        { type: "claim-export-name", name: claim },
                        "Name claimed. Organizers will see it at import.",
                      );
                    }}
                  >
                    <strong>WhatsApp group</strong>
                    {linked("whatsapp-export") ? (
                      <>
                        <span>
                          Your messages from “{linked("whatsapp-export")!.name}”
                          are included in imports
                        </span>
                        <button
                          type="button"
                          className="text-button"
                          onClick={() =>
                            void send(
                              { type: "unlink", source: "whatsapp-export" },
                              "Removed.",
                            )
                          }
                        >
                          Stop
                        </button>
                      </>
                    ) : (
                      <>
                        <input
                          aria-label="Your name in the WhatsApp group"
                          placeholder="Your name in the group"
                          maxLength={80}
                          required
                          value={claim}
                          onChange={(e) => setClaim(e.target.value)}
                        />
                        <button className="button secondary">
                          Include my messages
                        </button>
                      </>
                    )}
                  </form>
                )}
              </section>
            )}
          </div>
        </div>
      )}

      {owner && state.owner && (
        <section className="tool-panel organizer-panel">
          <h2>Organizer tools</h2>
          <p>
            {state.owner.inbox} chat message{state.owner.inbox === 1 ? "" : "s"}{" "}
            waiting to be summarised
            {on("whatsapp-checkin") &&
              ` · ${state.owner.recipients} member${state.owner.recipients === 1 ? "" : "s"} linked on WhatsApp`}
            . Messages are deleted once summarised.
          </p>
          <div className="tool-actions">
            <button
              className="button"
              disabled={!state.owner.inbox}
              onClick={() =>
                void work(
                  async () =>
                    (await platform.engagementAdmin("summarize")).message,
                )
              }
            >
              Summarise chat now
            </button>
            {on("whatsapp-checkin") && (
              <button
                className="button secondary"
                onClick={() =>
                  void work(
                    async () =>
                      (await platform.engagementAdmin("send-checkin")).message,
                  )
                }
              >
                Send WhatsApp check-in
              </button>
            )}
          </div>
          {on("whatsapp-export") && (
            <>
              <h3>Import a WhatsApp group export</h3>
              <p>
                In WhatsApp, open the group, choose Export chat, Without media.
                Only members who claimed their name are kept. Everyone else is
                dropped before upload.
              </p>
              <input
                type="file"
                accept=".txt,text/plain"
                aria-label="WhatsApp export file"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  setUpload(null);
                  if (!file) return;
                  if (file.size > 10_000_000) {
                    setError("Use an export smaller than 10 MB.");
                    return;
                  }
                  void file
                    .text()
                    .then((text) => setUpload(parseWhatsAppExport(text)))
                    .catch((e: Error) => setError(e.message));
                }}
              />
              {upload && (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Sender</th>
                        <th>Messages</th>
                        <th>Result</th>
                      </tr>
                    </thead>
                    <tbody>
                      {exportSenders(upload).map((s) => (
                        <tr key={s.name}>
                          <td>{s.name}</td>
                          <td>{s.messages}</td>
                          <td>
                            {claimed.has(s.name.trim().toLowerCase())
                              ? `Kept for ${state.owner!.exportNames.find((n) => n.name.toLowerCase() === s.name.trim().toLowerCase())!.memberName}`
                              : "Dropped: not claimed"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <button
                    className="button"
                    onClick={() =>
                      void work(async () => {
                        const kept = upload.filter((m) =>
                          claimed.has(m.sender.trim().toLowerCase()),
                        );
                        if (kept.length > 5000)
                          throw new Error(
                            "Import at most 5000 claimed messages. Use a smaller export; nothing was uploaded.",
                          );
                        const r = await platform.engagementCommand({
                          type: "whatsapp-export",
                          messages: kept,
                        });
                        setUpload(null);
                        return `Imported ${r.stored} message${r.stored === 1 ? "" : "s"}. ${upload.length - kept.length} from unclaimed senders were not uploaded.`;
                      })
                    }
                  >
                    Import claimed messages
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      )}
    </main>
  );
}
